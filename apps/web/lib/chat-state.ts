import { CITATION_MARKER, type ChatSseEvent, type CitationDto } from '@noticelens/shared';

export type ChatFailureKind = 'plan_limit' | 'rate_limited' | 'unavailable' | 'other';

export interface ChatFailure {
  kind: ChatFailureKind;
  message: string;
  retryAfterSeconds?: number;
}

export interface ChatItem {
  key: string;
  role: 'user' | 'assistant';
  text: string;
  citations: CitationDto[];
  refused: boolean;
  status: 'streaming' | 'done' | 'failed' | 'stopped';
  failure: ChatFailure | null;
}

export interface ChatState {
  threadId: string | null;
  items: ChatItem[];
}

export type ChatAction =
  | { type: 'ask'; key: string; question: string }
  | { type: 'event'; event: ChatSseEvent }
  | { type: 'fail'; failure: ChatFailure }
  | { type: 'stop' }
  | { type: 'reset' };

export const INITIAL_CHAT_STATE: ChatState = { threadId: null, items: [] };

function updateLast(items: readonly ChatItem[], change: (item: ChatItem) => ChatItem): ChatItem[] {
  const last = items.at(-1);
  if (!last || last.role !== 'assistant') return [...items];
  return [...items.slice(0, -1), change(last)];
}

function applyEvent(state: ChatState, event: ChatSseEvent): ChatState {
  switch (event.event) {
    case 'meta':
      return { ...state, threadId: event.data.threadId };
    case 'token':
      return {
        ...state,
        items: updateLast(state.items, (item) => ({ ...item, text: item.text + event.data.text })),
      };
    case 'citation': {
      const citation: CitationDto = {
        n: event.data.n,
        passageId: event.data.chunkId,
        quote: event.data.quote,
        section: event.data.section,
      };
      return {
        ...state,
        items: updateLast(state.items, (item) => ({
          ...item,
          citations: [...item.citations, citation],
        })),
      };
    }
    case 'done':
      return {
        ...state,
        items: updateLast(state.items, (item) => ({
          ...item,
          status: 'done',
          refused: event.data.refused,
        })),
      };
    case 'error':
      return {
        ...state,
        items: updateLast(state.items, (item) => ({
          ...item,
          status: 'failed',
          failure: {
            kind: event.data.code === 'LLM_UNAVAILABLE' ? 'unavailable' : 'other',
            message: event.data.message,
          },
        })),
      };
  }
}

export function chatReducer(state: ChatState, action: ChatAction): ChatState {
  switch (action.type) {
    case 'ask':
      return {
        ...state,
        items: [
          ...state.items,
          {
            key: `${action.key}-q`,
            role: 'user',
            text: action.question,
            citations: [],
            refused: false,
            status: 'done',
            failure: null,
          },
          {
            key: `${action.key}-a`,
            role: 'assistant',
            text: '',
            citations: [],
            refused: false,
            status: 'streaming',
            failure: null,
          },
        ],
      };
    case 'event':
      return applyEvent(state, action.event);
    case 'fail':
      return {
        ...state,
        items: updateLast(state.items, (item) =>
          item.status === 'streaming'
            ? { ...item, status: 'failed', failure: action.failure }
            : item,
        ),
      };
    case 'stop':
      return {
        ...state,
        items: updateLast(state.items, (item) =>
          item.status === 'streaming' ? { ...item, status: 'stopped' } : item,
        ),
      };
    case 'reset':
      return INITIAL_CHAT_STATE;
  }
}

export type AnswerSegment =
  { kind: 'text'; text: string } | { kind: 'cite'; citation: CitationDto };

export function splitAnswer(
  text: string,
  citations: readonly CitationDto[],
  isFinal: boolean,
): AnswerSegment[] {
  const byN = new Map(citations.map((citation) => [citation.n, citation]));
  const segments: AnswerSegment[] = [];
  let cursor = 0;
  for (const match of text.matchAll(CITATION_MARKER)) {
    const start = match.index ?? 0;
    const known = (match[1] ?? '')
      .split(',')
      .map((part) => byN.get(Number(part.trim())))
      .filter((citation): citation is CitationDto => citation !== undefined);
    if (known.length === 0 && !isFinal) continue;
    if (start > cursor) segments.push({ kind: 'text', text: text.slice(cursor, start) });
    for (const citation of known) segments.push({ kind: 'cite', citation });
    cursor = start + match[0].length;
  }
  if (cursor < text.length) segments.push({ kind: 'text', text: text.slice(cursor) });
  return segments;
}
