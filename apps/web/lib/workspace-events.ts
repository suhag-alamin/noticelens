import {
  notificationEventSchema,
  pipelineChangeEventSchema,
  type WorkspaceEventDto,
} from '@noticelens/shared';

export type LiveEvent = WorkspaceEventDto | { type: 'reconnected' };
type Listener = (event: LiveEvent) => void;

const RECONNECT_DELAY_MS = 5_000;
const EVENT_NAMES = ['job', 'tender', 'pipeline', 'notification'] as const;

interface Connection {
  source: EventSource;
  listeners: Set<Listener>;
}

function parseEvent(name: string, data: string): WorkspaceEventDto | null {
  let value: unknown;
  try {
    value = JSON.parse(data);
  } catch {
    return null;
  }
  if (name === 'pipeline') {
    const parsed = pipelineChangeEventSchema.safeParse(value);
    return parsed.success ? parsed.data : null;
  }
  if (name === 'notification') {
    const parsed = notificationEventSchema.safeParse(value);
    return parsed.success ? parsed.data : null;
  }
  return typeof value === 'object' && value !== null ? (value as WorkspaceEventDto) : null;
}

const connections = new Map<string, Connection>();

function connect(workspaceId: string): Connection {
  const source = new EventSource(`/api/v1/w/${encodeURIComponent(workspaceId)}/events`);
  const connection: Connection = { source, listeners: new Set() };
  const emit = (event: LiveEvent) => {
    for (const listener of connection.listeners) listener(event);
  };
  for (const name of EVENT_NAMES) {
    source.addEventListener(name, (message) => {
      const event = parseEvent(name, (message as MessageEvent<string>).data);
      if (event) emit(event);
    });
  }
  source.addEventListener('error', () => {
    if (source.readyState !== EventSource.CLOSED) return;
    if (connections.get(workspaceId) === connection) connections.delete(workspaceId);
    setTimeout(() => {
      if (connection.listeners.size === 0 || connections.has(workspaceId)) return;
      const fresh = connect(workspaceId);
      for (const listener of connection.listeners) fresh.listeners.add(listener);
      connections.set(workspaceId, fresh);
      for (const listener of fresh.listeners) listener({ type: 'reconnected' });
    }, RECONNECT_DELAY_MS);
  });
  let hasOpened = false;
  source.addEventListener('open', () => {
    if (hasOpened) emit({ type: 'reconnected' });
    hasOpened = true;
  });
  return connection;
}

export function subscribeToWorkspaceEvents(workspaceId: string, listener: Listener): () => void {
  if (typeof EventSource === 'undefined') return () => undefined;
  const connection = connections.get(workspaceId) ?? connect(workspaceId);
  connections.set(workspaceId, connection);
  connection.listeners.add(listener);
  return () => {
    connection.listeners.delete(listener);
    const live = connections.get(workspaceId);
    live?.listeners.delete(listener);
    if (!live || live.listeners.size > 0) return;
    live.source.close();
    connections.delete(workspaceId);
  };
}
