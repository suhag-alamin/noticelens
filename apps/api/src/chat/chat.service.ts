import { randomUUID } from 'node:crypto';
import { Inject, Injectable } from '@nestjs/common';
import type { TenantTx } from '@noticelens/db';
import { LlmAborted, type StreamResult } from '@noticelens/llm';
import {
  CHAT_MAX_OUTPUT_TOKENS,
  CHAT_PROMPT_CHUNKS,
  CHAT_PROMPT_VERSION,
  CHAT_REFUSAL_TEXT,
  CHAT_RETRIEVE_COUNT,
  CHAT_TASK,
  buildChatHistory,
  isRefusalAnswer,
  mapCitations,
  type ChatChunk,
  type ChatMessageDto,
  type ChatRequest,
  type ChatSseEvent,
  type ChatThreadDto,
  type ChatTurn,
  type CitationDto,
} from '@noticelens/shared';
import type { Logger } from 'pino';
import { z } from 'zod';
import type { IpRateLimiter } from '../auth/ip-rate-limiter';
import { EntitlementService } from '../billing/entitlement.service';
import { requireWorkspaceContext } from '../common/workspace-context';
import type { Env } from '../config/env';
import { ApiError } from '../errors/api-error';
import type { QueryEmbedder } from '../tenders/query-embedder';
import { CHAT_LLM, ENV, IP_RATE_LIMITER, LOGGER, QUERY_EMBEDDER } from '../tokens';
import { TenantPrismaService } from '../workspaces/tenant-prisma.service';
import { toChatError, type ChatLlm } from './chat-llm';
import { chatRetrievalQuery, type ChatChunkRow } from './chat-sql';

const SECONDS_PER_MINUTE = 60;
const CHARS_PER_TOKEN = 4;

const storedCitationsSchema = z.array(
  z.object({
    n: z.number(),
    chunk_id: z.string(),
    quote: z.string(),
    section: z.string().default(''),
  }),
);

interface Resolved {
  threadId: string | null;
  tenderVersionId: string;
  history: ChatTurn[];
}

export interface ChatRun {
  threadId: string;
  events(): AsyncGenerator<ChatSseEvent>;
  cancel(): Promise<void>;
}

function toChunks(rows: readonly ChatChunkRow[]): ChatChunk[] {
  return rows.slice(0, CHAT_PROMPT_CHUNKS).map((row) => ({
    id: row.id,
    section: row.section,
    content: row.content,
  }));
}

function bestSimilarity(rows: readonly ChatChunkRow[]): number {
  return rows.reduce((best, row) => Math.max(best, row.similarity ?? -1), -1);
}

@Injectable()
export class ChatService {
  constructor(
    @Inject(TenantPrismaService) private readonly tenantPrisma: TenantPrismaService,
    @Inject(QUERY_EMBEDDER) private readonly embedder: QueryEmbedder,
    @Inject(CHAT_LLM) private readonly llm: ChatLlm,
    @Inject(EntitlementService) private readonly entitlements: EntitlementService,
    @Inject(IP_RATE_LIMITER) private readonly limiter: IpRateLimiter,
    @Inject(ENV) private readonly env: Env,
    @Inject(LOGGER) private readonly logger: Logger,
  ) {}

  async begin(tenderId: string, request: ChatRequest, signal: AbortSignal): Promise<ChatRun> {
    const { workspaceId, userId } = requireWorkspaceContext();
    const resolved = await this.tenantPrisma.run((tx) =>
      this.resolve(tx, tenderId, request.threadId, userId),
    );
    await this.consumeRate(workspaceId, userId);
    await this.entitlements.check({ workspaceId, userId }, 'chat_questions');

    const rows = await this.retrieve(resolved.tenderVersionId, request.message);
    const chunks = toChunks(rows);
    const isRefused = chunks.length === 0 || bestSimilarity(rows) < this.env.CHAT_MIN_SIMILARITY;
    const upstream = isRefused
      ? null
      : await this.open(request.message, resolved.history, chunks, workspaceId, signal);

    let threadId: string;
    try {
      threadId = await this.tenantPrisma.run((tx) =>
        this.saveQuestion(tx, workspaceId, userId, resolved, request.message),
      );
    } catch (error) {
      await upstream?.chunks[Symbol.asyncIterator]().return?.();
      throw error;
    }
    const assistantMessageId = randomUUID();
    const prompted = { question: request.message, chunks };
    return {
      threadId,
      events: () => this.events({ threadId, assistantMessageId, upstream, ...prompted }),
      cancel: async () => {
        await upstream?.chunks[Symbol.asyncIterator]().return?.();
      },
    };
  }

  async thread(threadId: string): Promise<ChatThreadDto> {
    const { userId } = requireWorkspaceContext();
    const found = await this.tenantPrisma.run(async (tx) => {
      const thread = await tx.chatThread.findFirst({
        where: { id: threadId, userId },
        select: { id: true, tenderVersion: { select: { tenderId: true } } },
      });
      if (!thread) return null;
      const messages = await tx.chatMessage.findMany({
        where: { threadId },
        orderBy: { createdAt: 'asc' },
        select: { id: true, role: true, content: true, citations: true, refused: true },
      });
      return { thread, messages };
    });
    if (!found) throw new ApiError('NOT_FOUND', 'Conversation not found.');
    const messages: ChatMessageDto[] = found.messages.map((message) => ({
      id: message.id,
      role: message.role === 'assistant' ? 'assistant' : 'user',
      text: message.content,
      citations: this.parseCitations(message.citations),
      refused: message.refused,
    }));
    return { id: found.thread.id, tenderId: found.thread.tenderVersion.tenderId, messages };
  }

  private parseCitations(raw: unknown): CitationDto[] {
    const parsed = storedCitationsSchema.safeParse(raw);
    if (!parsed.success) return [];
    return parsed.data.map((item) => ({
      n: item.n,
      passageId: item.chunk_id,
      quote: item.quote,
      section: item.section,
    }));
  }

  private async resolve(
    tx: TenantTx,
    tenderId: string,
    threadId: string | undefined,
    userId: string,
  ): Promise<Resolved> {
    if (threadId === undefined) {
      const version = await tx.tenderVersion.findFirst({
        where: { tenderId, isCurrent: true },
        select: { id: true },
      });
      if (!version) throw new ApiError('NOT_FOUND', 'Tender not found.');
      return { threadId: null, tenderVersionId: version.id, history: [] };
    }
    const thread = await tx.chatThread.findFirst({
      where: { id: threadId, userId },
      select: { id: true, tenderVersionId: true, tenderVersion: { select: { tenderId: true } } },
    });
    if (!thread || thread.tenderVersion.tenderId !== tenderId) {
      throw new ApiError('NOT_FOUND', 'Conversation not found.');
    }
    const recent = await tx.chatMessage.findMany({
      where: { threadId },
      orderBy: { createdAt: 'desc' },
      take: 6,
      select: { role: true, content: true },
    });
    const ordered: ChatTurn[] = recent
      .reverse()
      .map((message) => ({
        role: message.role === 'assistant' ? 'assistant' : 'user',
        text: message.content,
      }));
    const history = ordered.filter(
      (turn, index) => !(turn.role === 'user' && ordered[index + 1]?.role === 'user'),
    );
    return { threadId: thread.id, tenderVersionId: thread.tenderVersionId, history };
  }

  private async consumeRate(workspaceId: string, userId: string): Promise<void> {
    const result = await this.limiter.consume(
      `chat-${workspaceId}-${userId}`,
      'chat',
      this.env.CHAT_QUESTIONS_PER_MINUTE,
      SECONDS_PER_MINUTE,
    );
    if (!result.allowed) {
      throw new ApiError('RATE_LIMITED', 'You are asking too fast. Try again shortly.', {
        retryAfterSeconds: result.retryAfterSeconds,
      });
    }
  }

  private async retrieve(tenderVersionId: string, question: string): Promise<ChatChunkRow[]> {
    const embedding = await this.embedder.embed(question);
    const query = chatRetrievalQuery({
      embedding,
      question,
      tenderVersionId,
      legLimit: CHAT_RETRIEVE_COUNT,
      keep: CHAT_PROMPT_CHUNKS,
    });
    return this.tenantPrisma.run((tx) => tx.$queryRaw<ChatChunkRow[]>(query));
  }

  private async open(
    question: string,
    history: readonly ChatTurn[],
    chunks: readonly ChatChunk[],
    workspaceId: string,
    signal: AbortSignal,
  ): Promise<StreamResult> {
    try {
      return await this.llm.stream({
        task: CHAT_TASK,
        promptVersion: CHAT_PROMPT_VERSION,
        input: {
          variables: { question, history: buildChatHistory(history) },
          documents: chunks.map((chunk, index) => ({ id: String(index + 1), text: chunk.content })),
        },
        maxOutputTokens: CHAT_MAX_OUTPUT_TOKENS,
        priority: 'interactive',
        workspaceId,
        signal,
      });
    } catch (error) {
      throw toChatError(error);
    }
  }

  private async saveQuestion(
    tx: TenantTx,
    workspaceId: string,
    userId: string,
    resolved: Resolved,
    message: string,
  ): Promise<string> {
    const threadId =
      resolved.threadId ??
      (
        await tx.chatThread.create({
          data: { workspaceId, userId, tenderVersionId: resolved.tenderVersionId },
          select: { id: true },
        })
      ).id;
    await tx.chatMessage.create({
      data: { workspaceId, threadId, role: 'user', content: message },
    });
    return threadId;
  }

  private async saveAnswer(
    messageId: string,
    threadId: string,
    text: string,
    citations: readonly CitationDto[],
    isRefused: boolean,
  ): Promise<void> {
    const { workspaceId } = requireWorkspaceContext();
    await this.tenantPrisma.run((tx) =>
      tx.chatMessage.create({
        data: {
          id: messageId,
          workspaceId,
          threadId,
          role: 'assistant',
          content: text,
          refused: isRefused,
          citations: citations.map((c) => ({
            n: c.n,
            chunk_id: c.passageId,
            quote: c.quote,
            section: c.section,
          })),
        },
      }),
    );
  }

  private async *events(turn: {
    threadId: string;
    assistantMessageId: string;
    upstream: StreamResult | null;
    question: string;
    chunks: readonly ChatChunk[];
  }): AsyncGenerator<ChatSseEvent> {
    const { threadId, assistantMessageId, upstream, chunks } = turn;
    yield { event: 'meta', data: { threadId, messageId: assistantMessageId } };
    const promptChars =
      turn.question.length + chunks.reduce((sum, chunk) => sum + chunk.content.length, 0);
    const tokensIn = Math.ceil(promptChars / CHARS_PER_TOKEN);

    if (!upstream) {
      yield { event: 'token', data: { text: CHAT_REFUSAL_TEXT } };
      await this.saveAnswer(assistantMessageId, threadId, CHAT_REFUSAL_TEXT, [], true);
      yield { event: 'done', data: { refused: true, usage: { tokensIn: 0, tokensOut: 0 } } };
      return;
    }

    let text = '';
    try {
      for await (const part of upstream.chunks) {
        text += part;
        yield { event: 'token', data: { text: part } };
      }
    } catch (error) {
      if (error instanceof LlmAborted) return;
      const mapped = toChatError(error);
      this.logger.warn({ err: mapped, threadId }, 'chat stream failed');
      const code = mapped instanceof ApiError ? mapped.code : 'INTERNAL';
      const message =
        mapped instanceof ApiError ? mapped.message : 'Something went wrong. Try again.';
      yield { event: 'error', data: { code, message } };
      return;
    }

    const citations = mapCitations(text, chunks);
    const isRefused = isRefusalAnswer(text) || citations.length === 0;
    const kept = isRefused ? [] : citations;
    await this.saveAnswer(
      assistantMessageId,
      threadId,
      isRefused ? CHAT_REFUSAL_TEXT : text,
      kept,
      isRefused,
    );
    for (const citation of kept) {
      yield {
        event: 'citation',
        data: {
          n: citation.n,
          chunkId: citation.passageId,
          quote: citation.quote,
          section: citation.section,
        },
      };
    }
    yield {
      event: 'done',
      data: {
        refused: isRefused,
        usage: { tokensIn, tokensOut: Math.ceil(text.length / CHARS_PER_TOKEN) },
      },
    };
  }
}
