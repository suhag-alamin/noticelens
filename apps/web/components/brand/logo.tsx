import Image from 'next/image';
import { cn } from '@/lib/utils';

const LOCKUP_RATIO = 231.8 / 48;

interface LogoProps {
  variant?: 'mark' | 'lockup';
  size?: number;
  decorative?: boolean;
  className?: string;
}

export function Logo({ variant = 'lockup', size = 32, decorative = false, className }: LogoProps) {
  const alt = decorative ? '' : 'TenderLens';
  const isMark = variant === 'mark';
  const width = isMark ? size : Math.round(size * LOCKUP_RATIO);
  const lightSrc = isMark ? '/brand/mark.svg' : '/brand/lockup-light.svg';
  const darkSrc = isMark ? '/brand/mark-dark.svg' : '/brand/lockup-dark.svg';

  return (
    <span className={cn('inline-flex shrink-0', className)}>
      <Image
        src={lightSrc}
        alt={alt}
        width={width}
        height={size}
        unoptimized
        priority
        className="dark:hidden"
      />
      <Image
        src={darkSrc}
        alt={alt}
        width={width}
        height={size}
        unoptimized
        priority
        className="hidden dark:block"
      />
    </span>
  );
}
