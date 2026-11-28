'use client';

import * as React from 'react';
import { TooltipProvider } from '@/components/ui/tooltip';
import { ToastProvider } from '@/components/ui/toast';

export function Providers({ children }: { children: React.ReactNode }) {
  return (
    <TooltipProvider delayDuration={150}>
      <ToastProvider>{children}</ToastProvider>
    </TooltipProvider>
  );
}
