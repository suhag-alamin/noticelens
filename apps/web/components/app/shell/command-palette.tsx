'use client';

import * as React from 'react';
import { useRouter } from 'next/navigation';
import { Command } from 'cmdk';
import { Dialog as DialogPrimitive } from 'radix-ui';
import { FileText, Search } from 'lucide-react';
import { APP_NAV, APP_SETTINGS_NAV } from '@/lib/nav';
import { TENDERS } from '@/lib/mock/tenders';
import { Button } from '@/components/ui/button';

const SETTINGS_PAGES = [
  { href: '/app/settings/general', label: 'Settings: General' },
  { href: '/app/settings/members', label: 'Settings: Members' },
  { href: '/app/settings/billing', label: 'Settings: Billing' },
  { href: '/app/settings/notifications', label: 'Settings: Notifications' },
  { href: '/app/settings/security', label: 'Settings: Security' },
  { href: '/app/settings/data', label: 'Settings: Data' },
] as const;

const itemClasses =
  'flex min-h-11 cursor-default items-center gap-3 rounded px-3 py-2 text-base data-[selected=true]:bg-accent-soft data-[selected=true]:text-ink';

export function CommandPalette() {
  const router = useRouter();
  const [isOpen, setIsOpen] = React.useState(false);

  React.useEffect(() => {
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key.toLowerCase() === 'k' && (event.metaKey || event.ctrlKey)) {
        event.preventDefault();
        setIsOpen((current) => !current);
      }
    };
    document.addEventListener('keydown', onKeyDown);
    return () => document.removeEventListener('keydown', onKeyDown);
  }, []);

  const go = (href: string) => {
    setIsOpen(false);
    router.push(href);
  };

  return (
    <>
      <Button
        variant="secondary"
        onClick={() => setIsOpen(true)}
        className="w-full justify-start gap-3 font-normal text-ink-muted md:w-80"
      >
        <Search aria-hidden />
        <span className="flex-1 truncate text-left">Search tenders and pages</span>
        <kbd className="hidden rounded-sm border border-border bg-surface-sunken px-1.5 font-mono text-xs md:inline">
          Ctrl K
        </kbd>
      </Button>
      <DialogPrimitive.Root open={isOpen} onOpenChange={setIsOpen}>
        <DialogPrimitive.Portal>
          <DialogPrimitive.Overlay className="fixed inset-0 z-50 bg-ink/50" />
          <DialogPrimitive.Content
            aria-describedby={undefined}
            className="fixed top-[12vh] left-1/2 z-50 w-[calc(100%-2rem)] max-w-xl -translate-x-1/2 overflow-hidden rounded-lg border border-border bg-popover shadow-overlay"
          >
            <DialogPrimitive.Title className="sr-only">Command palette</DialogPrimitive.Title>
            <Command label="Command palette">
              <div className="flex items-center gap-3 border-b border-border px-4">
                <Search className="size-4 text-ink-muted" aria-hidden />
                <Command.Input
                  placeholder="Jump to a page or search tenders"
                  aria-label="Search"
                  className="h-12 flex-1 bg-transparent text-base outline-none placeholder:text-ink-muted"
                />
              </div>
              <Command.List className="max-h-[60vh] overflow-y-auto p-2">
                <Command.Empty className="px-3 py-6 text-center text-sm text-ink-muted">
                  Nothing found. Try a buyer name or a title word.
                </Command.Empty>
                <Command.Group
                  heading="Pages"
                  className="text-xs font-medium text-ink-muted [&_[cmdk-group-heading]]:px-3 [&_[cmdk-group-heading]]:py-1.5"
                >
                  {[...APP_NAV, APP_SETTINGS_NAV].map((item) => (
                    <Command.Item
                      key={item.href}
                      value={`page ${item.label}`}
                      onSelect={() => go(item.href)}
                      className={itemClasses}
                    >
                      <item.icon className="size-4 text-ink-muted" aria-hidden />
                      {item.label}
                    </Command.Item>
                  ))}
                  {SETTINGS_PAGES.map((page) => (
                    <Command.Item
                      key={page.href}
                      value={`page ${page.label}`}
                      onSelect={() => go(page.href)}
                      className={itemClasses}
                    >
                      <FileText className="size-4 text-ink-muted" aria-hidden />
                      {page.label}
                    </Command.Item>
                  ))}
                </Command.Group>
                <Command.Group
                  heading="Tenders"
                  className="text-xs font-medium text-ink-muted [&_[cmdk-group-heading]]:px-3 [&_[cmdk-group-heading]]:py-1.5"
                >
                  {TENDERS.map((tender) => (
                    <Command.Item
                      key={tender.id}
                      value={`tender ${tender.title} ${tender.titleOriginal} ${tender.buyer.name}`}
                      onSelect={() => go(`/app/tenders/${tender.id}`)}
                      className={itemClasses}
                    >
                      <FileText className="size-4 shrink-0 text-ink-muted" aria-hidden />
                      <span className="min-w-0">
                        <span className="block truncate">{tender.title}</span>
                        <span className="block truncate text-xs text-ink-muted">
                          {tender.buyer.name}
                        </span>
                      </span>
                    </Command.Item>
                  ))}
                </Command.Group>
              </Command.List>
            </Command>
          </DialogPrimitive.Content>
        </DialogPrimitive.Portal>
      </DialogPrimitive.Root>
    </>
  );
}
