'use client';

import * as React from 'react';
import { useWorkspace } from '@/components/app/workspace-context';
import { streamChat } from '@/lib/api/chat';
import { toChatFailure } from '@/lib/chat-failure';
import { INITIAL_CHAT_STATE, chatReducer } from '@/lib/chat-state';

export function useChat(tenderId: string) {
  const { current } = useWorkspace();
  const workspaceId = current.workspaceId;
  const [state, dispatch] = React.useReducer(chatReducer, INITIAL_CHAT_STATE);
  const controllerRef = React.useRef<AbortController | null>(null);
  const threadIdRef = React.useRef<string | null>(null);
  React.useEffect(() => {
    threadIdRef.current = state.threadId;
  }, [state.threadId]);
  React.useEffect(() => {
    controllerRef.current?.abort();
    dispatch({ type: 'reset' });
  }, [workspaceId, tenderId]);
  const isStreaming = state.items.at(-1)?.status === 'streaming';

  React.useEffect(() => () => controllerRef.current?.abort(), []);

  const send = React.useCallback(
    async (message: string) => {
      const controller = new AbortController();
      controllerRef.current = controller;
      dispatch({ type: 'ask', key: crypto.randomUUID(), question: message });
      let isFinished = false;
      try {
        for await (const event of streamChat({
          workspaceId,
          tenderId,
          message,
          threadId: threadIdRef.current,
          signal: controller.signal,
        })) {
          if (controller.signal.aborted) return;
          if (event.event === 'done' || event.event === 'error') isFinished = true;
          dispatch({ type: 'event', event });
        }
        if (!isFinished && !controller.signal.aborted) {
          dispatch({ type: 'fail', failure: toChatFailure(new Error('stream ended')) });
        }
      } catch (error) {
        if (!controller.signal.aborted && !isFinished)
          dispatch({ type: 'fail', failure: toChatFailure(error) });
      }
    },
    [workspaceId, tenderId],
  );

  const stop = React.useCallback(() => {
    controllerRef.current?.abort();
    dispatch({ type: 'stop' });
  }, []);

  return { items: state.items, isStreaming, send, stop };
}
