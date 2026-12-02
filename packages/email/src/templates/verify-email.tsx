import { Layout } from './layout';
import { ActionButton, Paragraph, Title } from './parts';

export interface VerifyEmailProps {
  name: string;
  url: string;
}

export const VERIFY_EMAIL_SUBJECT = 'Verify your NoticeLens email';

export function VerifyEmail({ name, url }: VerifyEmailProps) {
  return (
    <Layout preview="Confirm your email address to start using NoticeLens.">
      <Title>Confirm your email</Title>
      <Paragraph>
        Hi {name}, confirm your email address to finish setting up your NoticeLens account.
      </Paragraph>
      <ActionButton href={url}>Verify email</ActionButton>
      <Paragraph>This link expires in 24 hours and can be used once.</Paragraph>
    </Layout>
  );
}
