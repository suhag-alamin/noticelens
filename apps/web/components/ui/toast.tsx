'use client';

import * as React from 'react';
import { Toast as ToastPrimitive } from 'radix-ui';
import { X } from 'lucide-react';
import { cn } from '@/lib/utils';

export type ToastTone = 'neutral' | 'success' | 'danger';

export interface ToastMessage {
  id: number;
  title: string;
  description?: string;
  tone?: ToastTone;
}

interface ToastContextValue {
  toast: (message: Omit<ToastMessage, 'id'>) => void;
}

const ToastContext = React.createContext<ToastContextValue | null>(null);

const toneClasses: Record<ToastTone, string> = {
  neutral: 'border-border',
  success: 'border-success',
  danger: 'border-danger',
};

export function ToastProvider({ children }: { children: React.ReactNode }) {
  const [messages, setMessages] = React.useState<readonly ToastMessage[]>([]);
  const nextId = React.useRef(0);

  const toast = React.useCallback((message: Omit<ToastMessage, 'id'>) => {
    nextId.current += 1;
    const entry: ToastMessage = { ...message, id: nextId.current };
    setMessages((current) => [...current, entry]);
  }, []);

  const dismiss = (id: number) => setMessages((current) => current.filter((m) => m.id !== id));

  const value = React.useMemo(() => ({ toast }), [toast]);

  return (
    <ToastContext.Provider value={value}>
      <ToastPrimitive.Provider swipeDirection="right" duration={5000}>
        {children}
        {messages.map((message) => (
          <ToastPrimitive.Root
            key={message.id}
            onOpenChange={(open) => {
              if (!open) dismiss(message.id);
            }}
            className={cn(
              'relative flex flex-col gap-1 rounded-lg border bg-popover p-4 pr-12 shadow-overlay',
              toneClasses[message.tone ?? 'neutral'],
            )}
          >
            <ToastPrimitive.Title className="text-base font-semibold">
              {message.title}
            </ToastPrimitive.Title>
            {message.description ? (
              <ToastPrimitive.Description className="text-sm text-ink-muted">
                {message.description}
              </ToastPrimitive.Description>
            ) : null}
            <ToastPrimitive.Close
              aria-label="Dismiss"
              className="absolute top-1 right-1 inline-flex size-11 items-center justify-center rounded text-ink-muted hover:bg-surface-sunken"
            >
              <X className="size-4" aria-hidden />
            </ToastPrimitive.Close>
          </ToastPrimitive.Root>
        ))}
        <ToastPrimitive.Viewport className="fixed right-4 bottom-4 z-[60] flex w-[min(22rem,calc(100%-2rem))] flex-col gap-2 outline-none" />
      </ToastPrimitive.Provider>
    </ToastContext.Provider>
  );
}

export function useToast(): ToastContextValue {
  const context = React.useContext(ToastContext);
  if (!context) throw new Error('useToast must be used inside ToastProvider');
  return context;
}
