import { expect, test } from '@playwright/test';
import { E2E_PASSWORD, registerVerified, setWorkspacePlan, uniqueEmail } from './support/accounts';
import { SIGNED_OUT } from './support/paths';

test.use({ storageState: SIGNED_OUT });

test.beforeEach(({ baseURL }, testInfo) => {
  test.skip(
    !baseURL || testInfo.project.name !== 'desktop',
    'the billing flow runs once, on desktop',
  );
});

test('the owner sees the free plan, upgrade options and the paid view after a plan change', async ({
  page,
  baseURL,
}) => {
  const email = uniqueEmail('billing');
  await registerVerified(page.request, baseURL ?? '', email, 'Bea Billing');
  await page.goto('/login');
  await page.getByLabel('Email').fill(email);
  await page.getByLabel('Password', { exact: true }).fill(E2E_PASSWORD);
  await page.getByRole('button', { name: 'Log in' }).click();
  await expect(page).toHaveURL(/\/app/);

  await page.goto('/app/settings/billing');
  await expect(page.getByRole('note')).toContainText('4242 4242 4242 4242');
  await expect(page.getByText('Free plan')).toBeVisible();
  await expect(page.getByRole('button', { name: 'Upgrade to Pro' })).toBeVisible();
  await expect(page.getByRole('button', { name: 'Upgrade to Team' })).toBeVisible();
  await expect(page.getByLabel('Seats used')).toBeVisible();

  await setWorkspacePlan(email, 'team');
  await page.reload();

  await expect(page.getByText('Team plan')).toBeVisible();
  await expect(page.getByRole('button', { name: 'Manage billing' })).toBeVisible();
  await expect(page.getByRole('button', { name: 'Upgrade to Pro' })).toHaveCount(0);
});

test('returning from checkout waits for the webhook, then shows the upgraded plan', async ({
  page,
  baseURL,
}) => {
  const email = uniqueEmail('billing-poll');
  await registerVerified(page.request, baseURL ?? '', email, 'Pia Polling');
  await page.goto('/login');
  await page.getByLabel('Email').fill(email);
  await page.getByLabel('Password', { exact: true }).fill(E2E_PASSWORD);
  await page.getByRole('button', { name: 'Log in' }).click();
  await expect(page).toHaveURL(/\/app/);

  const summary = (plan: 'free' | 'pro') => ({
    plan,
    planName: plan === 'free' ? 'Free' : 'Pro',
    priceCents: plan === 'free' ? 0 : 2900,
    status: 'active',
    currentPeriodEnd: plan === 'free' ? null : '2027-01-15T00:00:00.000Z',
    cancelAtPeriodEnd: false,
    hasCustomer: plan !== 'free',
    seats: { used: 1, limit: plan === 'free' ? 1 : 3 },
    usage: [],
  });
  let calls = 0;
  await page.route('**/api/v1/w/*/billing', async (route) => {
    calls += 1;
    await route.fulfill({ json: summary(calls <= 2 ? 'free' : 'pro') });
  });

  await page.goto('/app/settings/billing?checkout=success');

  await expect(page.getByRole('status')).toContainText('Confirming your upgrade');
  await expect(page.getByText('Pro plan')).toBeVisible({ timeout: 15_000 });
  await expect(page.getByText('Plan upgraded', { exact: true })).toBeVisible();
  await expect(page).not.toHaveURL(/checkout=success/);
});
