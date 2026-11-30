import { expect, test } from '@playwright/test';
import { ADMIN_STATE, USER_STATE } from './support/paths';

test.use({ storageState: USER_STATE });

test('a bid manager finds a tender, asks a question, saves it and moves it', async ({ page }) => {
  await page.goto('/app/tenders');
  await page.getByRole('searchbox', { name: 'Search tenders' }).fill('accessibility');
  const firstResult = page.getByRole('list', { name: 'Tender results' }).getByRole('link').first();
  await expect(firstResult).toBeVisible();
  await firstResult.click();

  await expect(page.getByRole('heading', { level: 1 })).toBeVisible();
  await page.getByRole('tab', { name: 'Ask' }).click();
  await page
    .getByRole('button', { name: 'Do they require references from public sector clients?' })
    .click();
  await expect(page.getByRole('link', { name: 'Source 1' })).toBeVisible({ timeout: 10_000 });
  await page.getByRole('link', { name: 'Source 1' }).click();
  await expect(page.locator('[aria-current="true"]')).toBeVisible();

  await page.getByRole('button', { name: 'Save to pipeline' }).click();
  await expect(page.getByRole('link', { name: /In pipeline: Watching/ })).toBeVisible();

  await page.getByRole('link', { name: /In pipeline: Watching/ }).click();
  await expect(
    page
      .getByRole('region', { name: 'Watching tenders' })
      .or(page.getByRole('list', { name: 'Watching tenders' })),
  ).toBeVisible();
});

test('the command palette opens with the keyboard and jumps to a tender', async ({ page }) => {
  await page.goto('/app');
  await page.keyboard.press('Control+k');
  await page.getByPlaceholder('Jump to a page or search tenders').fill('Leipzig');
  await page.keyboard.press('Enter');
  await expect(page).toHaveURL(/\/app\/tenders\/t01/);
});

test.describe('admin', () => {
  test.use({ storageState: ADMIN_STATE });

  test('the labeling tool accepts keyboard shortcuts', async ({ page }) => {
    await page.goto('/admin/eval');
    const progress = page.getByRole('progressbar', { name: 'Labeling progress' });
    await expect(progress).toHaveAttribute('aria-valuenow', '69');
    await page.keyboard.press('1');
    await expect(page.getByText('412 / 600')).toHaveCount(0);
    await expect(page.getByText('413 / 600')).toBeVisible();
  });
});
