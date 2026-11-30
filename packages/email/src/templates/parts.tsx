import { Button, Heading, Text } from '@react-email/components';
import type { CSSProperties, ReactNode } from 'react';
import { EMAIL_COLORS } from '../tokens';

const heading: CSSProperties = { fontSize: '22px', lineHeight: '30px', margin: '0 0 16px' };
const paragraph: CSSProperties = {
  color: EMAIL_COLORS.inkMuted,
  fontSize: '15px',
  lineHeight: '24px',
  margin: '0 0 16px',
};
const button: CSSProperties = {
  backgroundColor: EMAIL_COLORS.accent,
  borderRadius: '8px',
  color: EMAIL_COLORS.accentInk,
  display: 'inline-block',
  fontSize: '15px',
  fontWeight: 600,
  padding: '12px 20px',
  textDecoration: 'none',
};
const fallback: CSSProperties = {
  color: EMAIL_COLORS.inkMuted,
  fontSize: '12px',
  margin: '16px 0 0',
  wordBreak: 'break-all',
};

export function Title({ children }: { children: ReactNode }) {
  return <Heading style={heading}>{children}</Heading>;
}

export function Paragraph({ children }: { children: ReactNode }) {
  return <Text style={paragraph}>{children}</Text>;
}

export function ActionButton({ href, children }: { href: string; children: ReactNode }) {
  return (
    <>
      <Button href={href} style={button}>
        {children}
      </Button>
      <Text style={fallback}>
        If the button does not work, copy this link into your browser: {href}
      </Text>
    </>
  );
}
