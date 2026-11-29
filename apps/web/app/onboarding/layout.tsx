import type { Metadata } from 'next';
import Link from 'next/link';
import { AppStoreProvider } from '@/components/app/app-store';
import { Logo } from '@/components/brand/logo';

export const metadata: Metadata = {
  title: 'Set up your workspace',
  robots: { index: false, follow: false },
};

export default function OnboardingLayout({ children }: { children: React.ReactNode }) {
  return (
    <AppStoreProvider>
      <header className="border-b border-border bg-surface-raised">
        <div className="mx-auto flex h-16 max-w-5xl items-center justify-between px-4 sm:px-6">
          <Link href="/" aria-label="TenderLens home" className="rounded-sm">
            <Logo variant="lockup" size={28} />
          </Link>
        </div>
      </header>
      <main id="main" className="px-4 py-8 sm:px-6">
        {children}
      </main>
    </AppStoreProvider>
  );
}
