'use client';

import * as React from 'react';
import Link from 'next/link';
import { Menu } from 'lucide-react';
import { Button, buttonVariants } from '@/components/ui/button';
import {
  Sheet,
  SheetClose,
  SheetContent,
  SheetDescription,
  SheetHeader,
  SheetTitle,
  SheetTrigger,
} from '@/components/ui/sheet';
import { MAIN_NAV } from '@/lib/site';
import { cn } from '@/lib/utils';

export function MobileNav() {
  return (
    <Sheet>
      <SheetTrigger asChild>
        <Button variant="ghost" size="icon" className="lg:hidden" aria-label="Open menu">
          <Menu aria-hidden />
        </Button>
      </SheetTrigger>
      <SheetContent side="right">
        <SheetHeader>
          <SheetTitle>Menu</SheetTitle>
          <SheetDescription className="sr-only">Site navigation</SheetDescription>
        </SheetHeader>
        <nav aria-label="Mobile navigation">
          <ul className="flex flex-col">
            {MAIN_NAV.map((item) => (
              <li key={item.href}>
                <SheetClose asChild>
                  <Link
                    href={item.href}
                    className="flex h-12 items-center border-b border-border text-md text-ink"
                  >
                    {item.label}
                  </Link>
                </SheetClose>
              </li>
            ))}
          </ul>
        </nav>
        <div className="mt-2 flex flex-col gap-2">
          <SheetClose asChild>
            <Link href="/signup" className={cn(buttonVariants({ size: 'lg' }))}>
              Start free
            </Link>
          </SheetClose>
          <SheetClose asChild>
            <Link
              href="/login"
              className={cn(buttonVariants({ variant: 'secondary', size: 'lg' }))}
            >
              Log in
            </Link>
          </SheetClose>
        </div>
      </SheetContent>
    </Sheet>
  );
}
