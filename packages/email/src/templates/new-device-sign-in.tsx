import { Layout } from './layout';
import { Paragraph, Title } from './parts';

export interface NewDeviceSignInProps {
  name: string;
  device: string;
  ip?: string | undefined;
  time: string;
}

export const NEW_DEVICE_SUBJECT = 'New sign-in to your NoticeLens account';

export function NewDeviceSignIn({ name, device, ip, time }: NewDeviceSignInProps) {
  return (
    <Layout preview="We noticed a sign-in from a new device.">
      <Title>New sign-in</Title>
      <Paragraph>
        Hi {name}, your account was just accessed from a device we have not seen before.
      </Paragraph>
      <Paragraph>
        Device: {device}
        {ip ? ` (IP ${ip})` : ''}. Time: {time}.
      </Paragraph>
      <Paragraph>
        If this was you, no action is needed. If not, reset your password and sign out everywhere
        from Settings, Security.
      </Paragraph>
    </Layout>
  );
}
