'use client';

import * as React from 'react';
import { Menu } from 'lucide-react';
import {
  Sheet,
  SheetContent,
  SheetDescription,
  SheetHeader,
  SheetTitle,
  SheetTrigger,
} from '@/components/ui/sheet';
import { Button } from '@/components/ui/button';
import { APP_NAV, APP_SETTINGS_NAV, type NavItem } from '@/lib/nav';
import { SideNav } from './side-nav';
import { WorkspaceSwitcher } from './workspace-switcher';
import { ProfileSelector } from './profile-selector';
import { PlanBadge } from './user-menu';

interface MobileNavProps {
  items?: readonly NavItem[];
  isAdmin?: boolean;
}

export function MobileNav({
  items = [...APP_NAV, APP_SETTINGS_NAV],
  isAdmin = false,
}: MobileNavProps) {
  const [isOpen, setIsOpen] = React.useState(false);
  return (
    <Sheet open={isOpen} onOpenChange={setIsOpen}>
      <SheetTrigger asChild>
        <Button variant="secondary" size="icon" aria-label="Open menu" className="lg:hidden">
          <Menu aria-hidden />
        </Button>
      </SheetTrigger>
      <SheetContent side="bottom">
        <SheetHeader>
          <SheetTitle>Menu</SheetTitle>
          <SheetDescription className="sr-only">Navigate NoticeLens</SheetDescription>
        </SheetHeader>
        <div className="flex flex-col gap-4 overflow-y-auto">
          {isAdmin ? null : (
            <>
              <WorkspaceSwitcher />
              <ProfileSelector />
            </>
          )}
          <SideNav items={items} label="Mobile navigation" onNavigate={() => setIsOpen(false)} />
          {isAdmin ? null : <PlanBadge />}
        </div>
      </SheetContent>
    </Sheet>
  );
}
