'use client';

import * as React from 'react';
import {
  PIPELINE_STAGES,
  type MatchStatus,
  type PipelineItemDto,
  type PipelineStage,
} from '@tenderlens/shared';
import { PIPELINE_ITEMS } from '@/lib/mock/pipeline';
import { NOTIFICATIONS } from '@/lib/mock/workspace';
import { useToast } from '@/components/ui/toast';

interface StoreState {
  profileId: string;
  pipeline: readonly PipelineItemDto[];
  matchStatus: Readonly<Record<string, MatchStatus>>;
  readNotifications: readonly string[];
}

type Action =
  | { type: 'profile'; profileId: string }
  | { type: 'match-status'; tenderId: string; status: MatchStatus }
  | { type: 'save'; tenderId: string }
  | { type: 'move'; itemId: string; stage: PipelineStage; index: number }
  | { type: 'assign'; itemId: string; assigneeId: string | null }
  | { type: 'decide'; itemId: string; decision: PipelineItemDto['decision']; reason: string }
  | { type: 'read-all' }
  | { type: 'read'; id: string };

function renumber(items: readonly PipelineItemDto[]): PipelineItemDto[] {
  return PIPELINE_STAGES.flatMap((stage) =>
    items.filter((item) => item.stage === stage).map((item, position) => ({ ...item, position })),
  );
}

function reducer(state: StoreState, action: Action): StoreState {
  switch (action.type) {
    case 'profile':
      return { ...state, profileId: action.profileId };
    case 'match-status':
      return { ...state, matchStatus: { ...state.matchStatus, [action.tenderId]: action.status } };
    case 'save': {
      if (state.pipeline.some((item) => item.tenderId === action.tenderId)) return state;
      const item: PipelineItemDto = {
        id: `pi-${action.tenderId}`,
        tenderId: action.tenderId,
        profileId: state.profileId,
        stage: 'watching',
        position: Number.MAX_SAFE_INTEGER,
        assigneeId: null,
        version: 1,
        decision: 'undecided',
        decisionReason: '',
        noteCount: 0,
      };
      return {
        ...state,
        pipeline: renumber([...state.pipeline, item]),
        matchStatus: { ...state.matchStatus, [action.tenderId]: 'saved' },
      };
    }
    case 'move': {
      const moving = state.pipeline.find((item) => item.id === action.itemId);
      if (!moving) return state;
      const rest = state.pipeline.filter((item) => item.id !== action.itemId);
      const target = rest.filter((item) => item.stage === action.stage);
      const insertAt = Math.max(0, Math.min(action.index, target.length));
      const updated: PipelineItemDto = {
        ...moving,
        stage: action.stage,
        version: moving.version + 1,
      };
      const reordered = [...target.slice(0, insertAt), updated, ...target.slice(insertAt)];
      const others = rest.filter((item) => item.stage !== action.stage);
      return { ...state, pipeline: renumber([...others, ...reordered]) };
    }
    case 'assign':
      return {
        ...state,
        pipeline: state.pipeline.map((item) =>
          item.id === action.itemId
            ? { ...item, assigneeId: action.assigneeId, version: item.version + 1 }
            : item,
        ),
      };
    case 'decide':
      return {
        ...state,
        pipeline: state.pipeline.map((item) =>
          item.id === action.itemId
            ? {
                ...item,
                decision: action.decision,
                decisionReason: action.reason,
                version: item.version + 1,
              }
            : item,
        ),
      };
    case 'read-all':
      return { ...state, readNotifications: NOTIFICATIONS.map((entry) => entry.id) };
    case 'read':
      return state.readNotifications.includes(action.id)
        ? state
        : { ...state, readNotifications: [...state.readNotifications, action.id] };
  }
}

const INITIAL_STATE: StoreState = {
  profileId: 'p1',
  pipeline: PIPELINE_ITEMS,
  matchStatus: {},
  readNotifications: NOTIFICATIONS.filter((entry) => entry.isRead).map((entry) => entry.id),
};

interface AppStore {
  state: StoreState;
  setProfile: (profileId: string) => void;
  setMatchStatus: (tenderId: string, status: MatchStatus) => void;
  saveToPipeline: (tenderId: string) => void;
  moveItem: (itemId: string, stage: PipelineStage, index: number) => void;
  assign: (itemId: string, assigneeId: string | null) => void;
  decide: (itemId: string, decision: PipelineItemDto['decision'], reason: string) => void;
  markNotificationRead: (id: string) => void;
  markAllRead: () => void;
  unreadCount: number;
}

const StoreContext = React.createContext<AppStore | null>(null);

export function AppStoreProvider({ children }: { children: React.ReactNode }) {
  const [state, dispatch] = React.useReducer(reducer, INITIAL_STATE);
  const { toast } = useToast();

  const value = React.useMemo<AppStore>(
    () => ({
      state,
      setProfile: (profileId) => dispatch({ type: 'profile', profileId }),
      setMatchStatus: (tenderId, status) => dispatch({ type: 'match-status', tenderId, status }),
      saveToPipeline: (tenderId) => {
        dispatch({ type: 'save', tenderId });
        toast({ title: 'Saved to pipeline', description: 'Find it in Watching.', tone: 'success' });
      },
      moveItem: (itemId, stage, index) => dispatch({ type: 'move', itemId, stage, index }),
      assign: (itemId, assigneeId) => dispatch({ type: 'assign', itemId, assigneeId }),
      decide: (itemId, decision, reason) => dispatch({ type: 'decide', itemId, decision, reason }),
      markNotificationRead: (id) => dispatch({ type: 'read', id }),
      markAllRead: () => dispatch({ type: 'read-all' }),
      unreadCount: NOTIFICATIONS.filter((entry) => !state.readNotifications.includes(entry.id))
        .length,
    }),
    [state, toast],
  );

  return <StoreContext.Provider value={value}>{children}</StoreContext.Provider>;
}

export function useAppStore(): AppStore {
  const context = React.useContext(StoreContext);
  if (!context) throw new Error('useAppStore must be used inside AppStoreProvider');
  return context;
}
