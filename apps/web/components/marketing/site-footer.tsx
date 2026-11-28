import Link from 'next/link';
import { Logo } from '@/components/brand/logo';
import { FOOTER_COMPANY, FOOTER_LEGAL, FOOTER_PRODUCT, type NavItem } from '@/lib/site';

function FooterColumn({ title, items }: { title: string; items: readonly NavItem[] }) {
  return (
    <nav aria-label={title}>
      <h2 className="mb-3 text-sm font-semibold text-ink">{title}</h2>
      <ul className="flex flex-col">
        {items.map((item) => (
          <li key={item.href}>
            <Link
              href={item.href}
              className="inline-flex min-h-11 items-center text-sm text-ink-muted underline-offset-4 hover:text-ink hover:underline"
            >
              {item.label}
            </Link>
          </li>
        ))}
      </ul>
    </nav>
  );
}

export function SiteFooter() {
  return (
    <footer className="border-t border-border bg-surface-raised">
      <div className="mx-auto grid max-w-[1200px] gap-10 px-4 py-12 sm:px-6 md:grid-cols-[1.5fr_1fr_1fr_1fr]">
        <div className="flex flex-col gap-3">
          <Logo variant="lockup" size={28} />
          <p className="max-w-xs text-sm text-ink-muted">
            Find the EU public contracts your company can actually win.
          </p>
        </div>
        <FooterColumn title="Product" items={FOOTER_PRODUCT} />
        <FooterColumn title="Company" items={FOOTER_COMPANY} />
        <FooterColumn title="Legal" items={FOOTER_LEGAL} />
      </div>
      <div className="border-t border-border">
        <p className="mx-auto max-w-[1200px] px-4 py-5 text-sm text-ink-muted sm:px-6">
          TenderLens. Data source: TED, Publications Office of the EU.
        </p>
      </div>
    </footer>
  );
}
