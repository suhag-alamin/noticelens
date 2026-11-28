import {
  BarChart3,
  Bell,
  Building2,
  ClipboardCheck,
  Database,
  FileSearch,
  Gauge,
  KanbanSquare,
  LayoutDashboard,
  ScrollText,
  Settings,
  Sparkles,
  Users,
  type LucideIcon,
} from 'lucide-react';

export interface NavItem {
  href: string;
  label: string;
  icon: LucideIcon;
}

export const APP_NAV: readonly NavItem[] = [
  { href: '/app', label: 'Dashboard', icon: LayoutDashboard },
  { href: '/app/tenders', label: 'Tenders', icon: FileSearch },
  { href: '/app/pipeline', label: 'Pipeline', icon: KanbanSquare },
  { href: '/app/alerts', label: 'Alerts', icon: Bell },
  { href: '/app/insights', label: 'Insights', icon: BarChart3 },
  { href: '/app/profiles', label: 'Profiles', icon: Building2 },
];

export const APP_SETTINGS_NAV: NavItem = {
  href: '/app/settings/general',
  label: 'Settings',
  icon: Settings,
};

export const ADMIN_NAV: readonly NavItem[] = [
  { href: '/admin', label: 'Overview', icon: Gauge },
  { href: '/admin/ingestion', label: 'Ingestion', icon: Database },
  { href: '/admin/ai', label: 'AI usage', icon: Sparkles },
  { href: '/admin/eval', label: 'Eval and labeling', icon: ClipboardCheck },
  { href: '/admin/users', label: 'Users', icon: Users },
  { href: '/admin/workspaces', label: 'Workspaces', icon: Building2 },
  { href: '/admin/audit', label: 'Audit log', icon: ScrollText },
];


export function isNavActive(pathname: string, href: string): boolean {
  if (href === '/app' || href === '/admin') return pathname === href;
  const base = href.startsWith('/app/settings') ? '/app/settings' : href;
  return pathname === base || pathname.startsWith(`${base}/`);
}
