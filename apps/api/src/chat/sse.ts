import type { ChatSseEvent } from '@noticelens/shared';

export function formatSseEvent(event: ChatSseEvent): string {
  return `event: ${event.event}\ndata: ${JSON.stringify(event.data)}\n\n`;
}

export const SSE_HEARTBEAT = ': ping\n\n';
