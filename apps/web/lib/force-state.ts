export const SCREEN_STATES = ['loading', 'empty', 'error', 'partial', 'limit', 'denied'] as const;
export type ScreenState = (typeof SCREEN_STATES)[number];

const IS_ENABLED =
  process.env['NODE_ENV'] !== 'production' || process.env['NEXT_PUBLIC_FORCE_STATES'] === '1';

export interface StateSearchParams {
  state?: string | string[] | undefined;
}

export function resolveScreenState(params: StateSearchParams | undefined): ScreenState | null {
  if (!IS_ENABLED) return null;
  const raw = Array.isArray(params?.state) ? params.state[0] : params?.state;
  return SCREEN_STATES.find((state) => state === raw) ?? null;
}
