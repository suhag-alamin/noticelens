import { Layout } from './layout';
import { ActionButton, Paragraph, Title } from './parts';

export interface ResetPasswordProps {
  name: string;
  url: string;
}

export const RESET_PASSWORD_SUBJECT = 'Reset your TenderLens password';

export function ResetPassword({ name, url }: ResetPasswordProps) {
  return (
    <Layout preview="Use this link to choose a new password.">
      <Title>Reset your password</Title>
      <Paragraph>Hi {name}, we received a request to reset your password.</Paragraph>
      <ActionButton href={url}>Choose a new password</ActionButton>
      <Paragraph>
        This link expires in 30 minutes and can be used once. If you did not ask for it, you can
        ignore this email and your password stays the same.
      </Paragraph>
    </Layout>
  );
}
