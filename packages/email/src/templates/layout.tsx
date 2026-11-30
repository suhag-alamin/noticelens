import { Body, Container, Head, Html, Preview, Section, Text } from '@react-email/components';
import type { CSSProperties, ReactNode } from 'react';
import { EMAIL_COLORS, EMAIL_FONT_STACK } from '../tokens';

const body: CSSProperties = {
  backgroundColor: EMAIL_COLORS.surface,
  color: EMAIL_COLORS.ink,
  fontFamily: EMAIL_FONT_STACK,
  margin: 0,
  padding: '32px 0',
};

const card: CSSProperties = {
  backgroundColor: EMAIL_COLORS.surfaceRaised,
  border: `1px solid ${EMAIL_COLORS.border}`,
  borderRadius: '12px',
  maxWidth: '520px',
  padding: '32px',
};

const brand: CSSProperties = {
  fontSize: '14px',
  fontWeight: 700,
  letterSpacing: '0.04em',
  margin: '0 0 24px',
};
const footer: CSSProperties = {
  color: EMAIL_COLORS.inkMuted,
  fontSize: '12px',
  margin: '24px 0 0',
};

interface LayoutProps {
  preview: string;
  children: ReactNode;
}

export function Layout({ preview, children }: LayoutProps) {
  return (
    <Html lang="en">
      <Head />
      <Preview>{preview}</Preview>
      <Body style={body}>
        <Container style={card}>
          <Text style={brand}>TENDERLENS</Text>
          <Section>{children}</Section>
          <Text style={footer}>
            You received this email because of activity on your TenderLens account. If this was not
            you, you can ignore it.
          </Text>
        </Container>
      </Body>
    </Html>
  );
}
