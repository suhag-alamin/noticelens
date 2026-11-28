import Link from 'next/link';
import { Logo } from '@/components/brand/logo';
import { buttonVariants } from '@/components/ui/button';
import { MAIN_NAV } from '@/lib/site';
import { cn } from '@/lib/utils';
import { MobileNav } from './mobile-nav';

export function SiteHeader() {
  return (
    <header className="sticky top-0 z-40 border-b border-border bg-surface-raised">
      <div className="mx-auto flex h-[76px] max-w-[1200px] items-center justify-between gap-6 px-4 sm:px-6">
        <Link href="/" aria-label="TenderLens home" className="rounded-sm">
          <Logo variant="lockup" size={32} />
        </Link>
        <nav aria-label="Main navigation" className="hidden lg:block">
          <ul className="flex items-center gap-1">
            {MAIN_NAV.map((item) => (
              <li key={item.href}>
                <Link
                  href={item.href}
                  className="inline-flex h-11 items-center rounded px-3 text-sm text-ink hover:bg-surface-sunken"
                >
                  {item.label}
                </Link>
              </li>
            ))}
          </ul>
        </nav>
        <div className="flex items-center gap-2">
          <Link
            href="/login"
            className="hidden h-11 items-center rounded px-3 text-sm text-ink hover:bg-surface-sunken sm:inline-flex"
          >
            Log in
          </Link>
          <Link
            href="/signup"
            className={cn(buttonVariants({ size: 'md' }), 'hidden sm:inline-flex')}
          >
            Start free
          </Link>
          <MobileNav />
        </div>
      </div>
    </header>
  );
}
