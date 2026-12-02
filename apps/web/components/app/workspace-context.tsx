'use client';

import * as React from 'react';
import type { SessionUser } from '@/lib/api/auth';
import type { SessionMembership } from '@/lib/auth/session-status';

interface WorkspaceContextValue {
  user: SessionUser;
  current: SessionMembership;
  memberships: readonly SessionMembership[];
}

const WorkspaceContext = React.createContext<WorkspaceContextValue | null>(null);

export function WorkspaceProvider({
  value,
  children,
}: {
  value: WorkspaceContextValue;
  children: React.ReactNode;
}) {
  return <WorkspaceContext.Provider value={value}>{children}</WorkspaceContext.Provider>;
}

export function useWorkspace(): WorkspaceContextValue {
  const value = React.useContext(WorkspaceContext);
  if (!value) throw new Error('useWorkspace must be used inside WorkspaceProvider.');
  return value;
}
