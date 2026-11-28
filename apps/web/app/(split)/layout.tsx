import { AuthSplit } from '@/components/auth/auth-shell';

export default function SplitLayout({ children }: { children: React.ReactNode }) {
  return <AuthSplit>{children}</AuthSplit>;
}
