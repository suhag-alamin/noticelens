const MAILPIT_URL = process.env['MAILPIT_URL'] ?? 'http://127.0.0.1:8025';
const POLL_INTERVAL_MS = 250;
const POLL_TIMEOUT_MS = 15_000;

interface MailpitSearch {
  messages: Array<{ ID: string }>;
}

interface MailpitMessage {
  Text: string;
}

async function newestMessageText(address: string, subject: string): Promise<string | null> {
  const query = encodeURIComponent(`to:${address} subject:"${subject}"`);
  const search = (await (
    await fetch(`${MAILPIT_URL}/api/v1/search?query=${query}`)
  ).json()) as MailpitSearch;
  const id = search.messages[0]?.ID;
  if (!id) return null;
  const message = (await (
    await fetch(`${MAILPIT_URL}/api/v1/message/${id}`)
  ).json()) as MailpitMessage;
  return message.Text;
}

export async function waitForLink(
  address: string,
  subject: string,
  pathPart: string,
): Promise<string> {
  const deadline = Date.now() + POLL_TIMEOUT_MS;
  while (Date.now() < deadline) {
    const text = await newestMessageText(address, subject);
    const link = text?.match(new RegExp(`https?://\\S*${pathPart}\\S*`))?.[0];
    if (link) return link;
    await new Promise((resolve) => setTimeout(resolve, POLL_INTERVAL_MS));
  }
  throw new Error(`No "${subject}" email with a ${pathPart} link arrived for ${address}`);
}
