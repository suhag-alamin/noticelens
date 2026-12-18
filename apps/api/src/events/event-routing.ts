const KNOWN_EVENTS: ReadonlySet<string> = new Set(['job', 'tender', 'pipeline', 'notification']);
const DEFAULT_EVENT = 'job';

export function routeEvent(payload: string, userId: string): string | null {
  let parsed: { type?: unknown; userId?: unknown };
  try {
    const value: unknown = JSON.parse(payload);
    if (typeof value !== 'object' || value === null) return DEFAULT_EVENT;
    parsed = value as { type?: unknown; userId?: unknown };
  } catch {
    return DEFAULT_EVENT;
  }
  if (parsed.type === 'notification') return parsed.userId === userId ? 'notification' : null;
  return typeof parsed.type === 'string' && KNOWN_EVENTS.has(parsed.type)
    ? parsed.type
    : DEFAULT_EVENT;
}
