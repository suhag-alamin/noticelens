import { expect, test, type Page } from '@playwright/test';
import { E2E_PASSWORD, registerVerified, setWorkspacePlan, uniqueEmail } from './support/accounts';
import { waitForLink } from './support/mailpit';
import { SIGNED_OUT } from './support/paths';

test.use({ storageState: SIGNED_OUT });

test.beforeEach(({ baseURL }, testInfo) => {
  test.skip(
    !baseURL || testInfo.project.name !== 'desktop',
    'the collaboration flow runs once, on desktop',
  );
});

async function logIn(page: Page, email: string, returnTo?: string): Promise<void> {
  await page.goto(returnTo ? `/login?returnTo=${encodeURIComponent(returnTo)}` : '/login');
  await page.getByLabel('Email').fill(email);
  await page.getByLabel('Password', { exact: true }).fill(E2E_PASSWORD);
  await page.getByRole('button', { name: 'Log in' }).click();
}

test('two users in separate browsers invite, accept and collaborate', async ({
  browser,
  baseURL,
}) => {
  const origin = baseURL ?? '';
  const ownerEmail = uniqueEmail('owner');
  const inviteeEmail = uniqueEmail('invitee');
  const ownerContext = await browser.newContext({ baseURL: origin });
  const inviteeContext = await browser.newContext({ baseURL: origin });
  const ownerPage = await ownerContext.newPage();
  const inviteePage = await inviteeContext.newPage();

  try {
    await registerVerified(ownerPage.request, origin, ownerEmail, 'Olivia Owner');
    await registerVerified(inviteePage.request, origin, inviteeEmail, 'Ivan Invitee');

    await logIn(ownerPage, ownerEmail);
    await expect(ownerPage).toHaveURL(/\/app/);
    await setWorkspacePlan(ownerEmail, 'team');
    await ownerPage.goto('/app/settings/members');
    await ownerPage.getByRole('button', { name: 'Invite' }).click();
    await ownerPage.getByLabel('Email address').fill(inviteeEmail);
    await ownerPage.getByRole('button', { name: 'Send invitation' }).click();
    await expect(ownerPage.getByText('Invitation sent', { exact: true })).toBeVisible();
    await expect(ownerPage.getByRole('row', { name: new RegExp(inviteeEmail) })).toContainText(
      'Invited',
    );

    const inviteLink = await waitForLink(inviteeEmail, 'invited you to NoticeLens', '/invite/');
    const invitePath = new URL(inviteLink).pathname;

    await inviteePage.goto(invitePath);
    await expect(inviteePage.getByText(ownerEmail.split('@')[0] ?? '')).toHaveCount(0);
    await inviteePage.getByRole('link', { name: 'Log in to accept' }).click();
    await inviteePage.getByLabel('Email').fill(inviteeEmail);
    await inviteePage.getByLabel('Password', { exact: true }).fill(E2E_PASSWORD);
    await inviteePage.getByRole('button', { name: 'Log in' }).click();
    await expect(inviteePage).toHaveURL(new RegExp(`${invitePath}$`));
    await inviteePage.getByRole('button', { name: /^Join / }).click();
    await expect(inviteePage).toHaveURL(/\/app$/);

    await inviteePage.goto('/app/settings/members');
    await expect(inviteePage.getByRole('row', { name: new RegExp(ownerEmail) })).toBeVisible();
    await expect(inviteePage.getByRole('button', { name: 'Invite' })).toHaveCount(0);

    await ownerPage.reload();
    const inviteeRow = ownerPage.getByRole('row', { name: new RegExp(inviteeEmail) });
    await expect(inviteeRow).toContainText('Active');

    await inviteePage.goto(invitePath);
    await expect(
      inviteePage.getByRole('heading', { name: 'This invitation is no longer valid' }),
    ).toBeVisible();
  } finally {
    await ownerContext.close();
    await inviteeContext.close();
  }
});

test('a signed-in user with a different email cannot accept an invite', async ({
  browser,
  baseURL,
}) => {
  const origin = baseURL ?? '';
  const ownerEmail = uniqueEmail('owner2');
  const intendedEmail = uniqueEmail('intended');
  const strangerEmail = uniqueEmail('stranger');
  const ownerContext = await browser.newContext({ baseURL: origin });
  const strangerContext = await browser.newContext({ baseURL: origin });
  const ownerPage = await ownerContext.newPage();
  const strangerPage = await strangerContext.newPage();

  try {
    await registerVerified(ownerPage.request, origin, ownerEmail, 'Olga Owner');
    await registerVerified(strangerPage.request, origin, strangerEmail, 'Sam Stranger');
    await logIn(ownerPage, ownerEmail);
    await expect(ownerPage).toHaveURL(/\/app/);
    await setWorkspacePlan(ownerEmail, 'team');
    await ownerPage.goto('/app/settings/members');
    await ownerPage.getByRole('button', { name: 'Invite' }).click();
    await ownerPage.getByLabel('Email address').fill(intendedEmail);
    await ownerPage.getByRole('button', { name: 'Send invitation' }).click();
    await expect(ownerPage.getByText('Invitation sent', { exact: true })).toBeVisible();
    const invitePath = new URL(
      await waitForLink(intendedEmail, 'invited you to NoticeLens', '/invite/'),
    ).pathname;

    await logIn(strangerPage, strangerEmail, invitePath);
    await expect(strangerPage).toHaveURL(new RegExp(`${invitePath}$`));

    await expect(strangerPage.getByText(`sent to ${intendedEmail}`)).toBeVisible();
    await expect(strangerPage.getByRole('button', { name: /^Join / })).toHaveCount(0);
  } finally {
    await ownerContext.close();
    await strangerContext.close();
  }
});
