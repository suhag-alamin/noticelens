import type { PlanCode, UserSummary, WorkspaceRole } from './common';

export interface WorkspaceDto {
  id: string;
  name: string;
  plan: PlanCode;
  country: string;
}

export interface WorkspaceDetailDto extends WorkspaceDto {
  slug: string;
  teamSize: string | null;
  role: WorkspaceRole;
  createdAt: string;
}

export interface MemberDto extends UserSummary {
  role: WorkspaceRole;
  status: 'active' | 'invited';
  lastActiveAt: string | null;
}

export interface InviteDto {
  id: string;
  email: string;
  role: WorkspaceRole;
  invitedByName: string;
  createdAt: string;
  expiresAt: string;
}

export interface InvitePreviewDto {
  workspaceName: string;
  inviterName: string;
  email: string;
  role: WorkspaceRole;
  expiresAt: string;
}

export interface UsageDto {
  label: string;
  used: number;
  limit: number | null;
  period: string;
}

export interface BillingDto {
  plan: PlanCode;
  status: 'active' | 'trialing' | 'past_due';
  renewsAt: string;
  usage: UsageDto[];
  invoices: { id: string; date: string; amountEur: number; status: 'paid' | 'open' }[];
}

export interface NotificationDto {
  id: string;
  kind: 'match' | 'deadline' | 'assigned' | 'mention';
  title: string;
  body: string;
  href: string;
  at: string;
  isRead: boolean;
}

export interface AlertDto {
  id: string;
  name: string;
  profileId: string;
  minScore: number;
  countries: string[];
  frequency: 'daily' | 'weekly' | 'instant';
  channel: 'email' | 'in-app';
  isActive: boolean;
  lastSentAt: string | null;
}

export interface SessionDto {
  id: string;
  device: string;
  location: string;
  lastActiveAt: string;
  isCurrent: boolean;
}
