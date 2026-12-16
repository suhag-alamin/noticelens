import { z } from 'zod';

export const CHAT_TASK = 'chat.answer';
export const CHAT_PROMPT_VERSION = 'v1';
export const CHAT_MAX_OUTPUT_TOKENS = 900;
export const CHAT_RETRIEVE_COUNT = 8;
export const CHAT_PROMPT_CHUNKS = 5;
export const CHAT_HISTORY_MESSAGES = 6;
export const CHAT_MESSAGE_MAX_CHARS = 2_000;
export const CHAT_HEARTBEAT_MS = 15_000;
export const CHAT_RRF_K = 60;

export const chatRequestSchema = z.strictObject({
  threadId: z.uuid().optional(),
  message: z
    .string()
    .trim()
    .min(1)
    .max(CHAT_MESSAGE_MAX_CHARS),
});
export type ChatRequest = z.infer<typeof chatRequestSchema>;

export const chatCitationEventSchema = z.strictObject({
  n: z.number().int().min(1),
  chunkId: z.string().min(1),
  quote: z.string(),
  section: z.string(),
});

export const chatSseEventSchema = z.discriminatedUnion('event', [
  z.strictObject({
    event: z.literal('meta'),
    data: z.strictObject({ threadId: z.string().min(1), messageId: z.string().min(1) }),
  }),
  z.strictObject({ event: z.literal('token'), data: z.strictObject({ text: z.string() }) }),
  z.strictObject({ event: z.literal('citation'), data: chatCitationEventSchema }),
  z.strictObject({
    event: z.literal('done'),
    data: z.strictObject({
      refused: z.boolean(),
      usage: z.strictObject({ tokensIn: z.number().int().min(0), tokensOut: z.number().int().min(0) }),
    }),
  }),
  z.strictObject({
    event: z.literal('error'),
    data: z.strictObject({ code: z.string().min(1), message: z.string() }),
  }),
]);
export type ChatSseEvent = z.infer<typeof chatSseEventSchema>;
export type ChatCitationEvent = z.infer<typeof chatCitationEventSchema>;
