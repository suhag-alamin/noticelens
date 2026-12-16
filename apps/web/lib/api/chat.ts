import { chatSseEventSchema, type ChatSseEvent, type ChatThreadDto } from '@noticelens/shared';
import { createSseParser } from '../sse';
import { apiClient } from './client';
import { required } from './required';

const workspacePath = (workspaceId: string) => `/api/v1/w/${encodeURIComponent(workspaceId)}`;

export interface StreamChatInput {
  workspaceId: string;
  tenderId: string;
  message: string;
  threadId: string | null;
  signal: AbortSignal;
}

export function parseChatEvent(event: string, data: string): ChatSseEvent | null {
  try {
    const parsed = chatSseEventSchema.safeParse({ event, data: JSON.parse(data) });
    return parsed.success ? parsed.data : null;
  } catch {
    return null;
  }
}

export async function* streamChat(input: StreamChatInput): AsyncGenerator<ChatSseEvent> {
  const path = `${workspacePath(input.workspaceId)}/tenders/${encodeURIComponent(input.tenderId)}/chat`;
  const response = await apiClient.postStream(
    path,
    { message: input.message, ...(input.threadId ? { threadId: input.threadId } : {}) },
    input.signal,
  );
  const reader = response.body?.getReader();
  if (!reader) throw new Error('The response has no body');
  const decoder = new TextDecoder();
  const parse = createSseParser();
  try {
    for (;;) {
      const { done, value } = await reader.read();
      if (done) break;
      for (const message of parse(decoder.decode(value, { stream: true }))) {
        const event = parseChatEvent(message.event, message.data);
        if (event) yield event;
      }
    }
  } finally {
    await reader.cancel().catch(() => undefined);
  }
}

export const chatApi = {
  thread: (workspaceId: string, threadId: string) =>
    required(
      apiClient.get<ChatThreadDto>(
        `${workspacePath(workspaceId)}/chat/threads/${encodeURIComponent(threadId)}`,
      ),
    ),
};
