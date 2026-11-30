import { expect, test } from '@playwright/test';
import { E2E_PASSWORD, totpFor, uniqueEmail } from './support/accounts';
import { waitForLink } from './support/mailpit';
import { SIGNED_OUT } from './support/paths';

test.use({ storageState: SIGNED_OUT });
test.describe.configure({ mode: 'serial' });

test.beforeEach(({ baseURL }, testInfo) => {
  test.skip(
    !baseURL || testInfo.project.name !== 'desktop',
    'the account flow runs once, on desktop',
  );
});

test('protected pages send visitors to log in and back again', async ({ page }) => {
  await page.goto('/app/pipeline?view=board');

  await expect(page).toHaveURL(/\/login\?returnTo=%2Fapp%2Fpipeline%3Fview%3Dboard$/);
});

test('an unsafe return target is ignored after login', async ({ page }) => {
  await page.goto('/login?returnTo=https%3A%2F%2Fevil.example.com');
  await page.getByLabel('Email').fill('nobody@example.com');
  await page.getByLabel('Password', { exact: true }).fill(E2E_PASSWORD);
  await page.getByRole('button', { name: 'Log in' }).click();

  await expect(page.getByText('Email or password is incorrect.')).toBeVisible();
  await expect(page).toHaveURL(/\/login/);
});

test('a visitor signs up, verifies by email, logs in and turns on two-factor', async ({ page }) => {
  const email = uniqueEmail('flow');

  await page.goto('/signup');
  await page.getByLabel('Full name').fill('Flow Tester');
  await page.getByLabel('Work email').fill(email);
  await page.getByLabel('Password', { exact: true }).fill(E2E_PASSWORD);
  await page.getByRole('checkbox').click();
  await page.getByRole('button', { name: 'Create account' }).click();
  await expect(page).toHaveURL(/\/verify-email/);

  const link = await waitForLink(email, 'Verify your TenderLens email', '/api/auth/verify-email');
  await page.goto(link);
  await expect(page).toHaveURL(/\/login\?verified=1/);
  await expect(page.getByRole('status')).toContainText('Email verified');

  await page.getByLabel('Email').fill(email);
  await page.getByLabel('Password', { exact: true }).fill(E2E_PASSWORD);
  await page.getByRole('button', { name: 'Log in' }).click();
  await expect(page).toHaveURL(/\/app/);

  await page.goto('/app/settings/security');
  await page.getByRole('button', { name: 'Set up' }).click();
  await page.getByLabel('Confirm your password').fill(E2E_PASSWORD);
  await page.getByRole('button', { name: 'Continue' }).click();
  const secret = (
    await page.locator('p:has-text("enter this key by hand") span.font-mono').innerText()
  ).trim();
  await page.getByLabel('6-digit code').fill(totpFor(secret));
  await page.getByRole('button', { name: 'Turn on' }).click();
  await expect(page.locator('p:has-text("Status:")')).toContainText('On');

  await page.getByRole('button', { name: 'Sign out everywhere' }).click();
  await expect(page).toHaveURL(/\/login/);

  await page.getByLabel('Email').fill(email);
  await page.getByLabel('Password', { exact: true }).fill(E2E_PASSWORD);
  await page.getByRole('button', { name: 'Log in' }).click();
  await expect(page).toHaveURL(/\/2fa/);
  await page.getByLabel('Authentication code').fill(totpFor(secret));
  await page.getByRole('button', { name: 'Verify and continue' }).click();
  await expect(page).toHaveURL(/\/app/);

  const me = await page.request.get('/api/v1/me');
  expect(((await me.json()) as { user: { twoFactorEnabled: boolean } }).user.twoFactorEnabled).toBe(
    true,
  );
});

test('an anonymous visitor cannot open admin pages', async ({ page }) => {
  await page.goto('/admin');

  await expect(page).toHaveURL(/\/login\?returnTo=%2Fadmin/);
});
