import { AuthCentered } from '@/components/auth/auth-shell';

export default function CenteredLayout({ children }: { children: React.ReactNode }) {
  return <AuthCentered>{children}</AuthCentered>;
}
