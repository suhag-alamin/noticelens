import { Layout } from './layout';
import { ActionButton, Paragraph, Title } from './parts';

export interface InviteProps {
  inviterName: string;
  workspaceName: string;
  url: string;
}

export function inviteSubject(workspaceName: string): string {
  return `${workspaceName} invited you to NoticeLens`;
}

export function Invite({ inviterName, workspaceName, url }: InviteProps) {
  return (
    <Layout preview={`Join ${workspaceName} on NoticeLens.`}>
      <Title>You are invited</Title>
      <Paragraph>
        {inviterName} invited you to join {workspaceName} on NoticeLens.
      </Paragraph>
      <ActionButton href={url}>Accept invite</ActionButton>
      <Paragraph>
        This invite is bound to your email address, expires in 7 days and can be used once.
      </Paragraph>
    </Layout>
  );
}
