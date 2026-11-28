import * as React from 'react';
import { cn } from '@/lib/utils';

const REGIONAL_INDICATOR_OFFSET = 0x1f1e6 - 'A'.charCodeAt(0);
const COUNTRY_CODE_PATTERN = /^[A-Z]{2}$/;
const regionNames = new Intl.DisplayNames(['en'], { type: 'region' });

function toFlagEmoji(code: string): string {
  return String.fromCodePoint(
    ...[...code].map((char) => char.charCodeAt(0) + REGIONAL_INDICATOR_OFFSET),
  );
}

interface CountryFlagProps {
  code: string;
  showCode?: boolean;
  className?: string;
}

export function CountryFlag({ code, showCode = true, className }: CountryFlagProps) {
  const normalized = code.toUpperCase();
  if (!COUNTRY_CODE_PATTERN.test(normalized)) return null;
  const name = regionNames.of(normalized) ?? normalized;
  return (
    <span className={cn('inline-flex items-center gap-1.5 text-sm text-ink-muted', className)}>
      <span role="img" aria-label={name}>
        {toFlagEmoji(normalized)}
      </span>
      {showCode ? <span className="font-mono text-xs">{normalized}</span> : null}
    </span>
  );
}
