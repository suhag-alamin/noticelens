import { Layout } from './layout';
import { ActionButton, Paragraph, Title } from './parts';

export interface VerifyEmailProps {
  name: string;
  url: string;
}

export const VERIFY_EMAIL_SUBJECT = 'Verify your TenderLens email';

export function VerifyEmail({ name, url }: VerifyEmailProps) {
  return (
    <Layout preview="Confirm your email address to start using TenderLens.">
      <Title>Confirm your email</Title>
      <Paragraph>
        Hi {name}, confirm your email address to finish setting up your TenderLens account.
      </Paragraph>
      <ActionButton href={url}>Verify email</ActionButton>
      <Paragraph>This link expires in 24 hours and can be used once.</Paragraph>
    </Layout>
  );
}
