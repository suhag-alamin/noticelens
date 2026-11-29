import AxeBuilder from '@axe-core/playwright';
import { expect, test } from '@playwright/test';

const AUTH_PATHS = [
  '/login',
  '/signup',
  '/verify-email',
  '/forgot-password',
  '/reset-password',
  '/2fa',
  '/invite/abc123',
  '/onboarding',
] as const;

const APP_PATHS = [
  '/app',
  '/app/tenders',
  '/app/tenders/t01',
  '/app/pipeline',
  '/app/alerts',
  '/app/insights',
  '/app/profiles',
  '/app/notifications',
  '/app/settings/general',
  '/app/settings/members',
  '/app/settings/billing',
  '/app/settings/notifications',
  '/app/settings/security',
  '/app/settings/data',
] as const;

const ADMIN_PATHS = [
  '/admin',
  '/admin/ingestion',
  '/admin/ai',
  '/admin/eval',
  '/admin/users',
  '/admin/workspaces',
  '/admin/audit',
] as const;

const STATES = ['default', 'loading', 'empty', 'error', 'partial', 'limit', 'denied'] as const;
const BLOCKING_IMPACTS = ['serious', 'critical'];

function urlFor(path: string, state: (typeof STATES)[number]): string {
  return state === 'default' ? path : `${path}?state=${state}`;
}

for (const path of [...AUTH_PATHS, ...APP_PATHS, ...ADMIN_PATHS]) {
  for (const state of STATES) {
    test(`${path} (${state}) renders and has no serious axe violations`, async ({ page }) => {
      const errors: string[] = [];
      page.on('pageerror', (error) => errors.push(error.message));

      await page.goto(urlFor(path, state));
      await expect(page.locator('h1').first()).toBeVisible();

      const results = await new AxeBuilder({ page })
        .withTags(['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa', 'wcag22aa'])
        .analyze();
      const blocking = results.violations.filter(
        (violation) => violation.impact && BLOCKING_IMPACTS.includes(violation.impact),
      );

      expect(blocking, JSON.stringify(blocking, null, 2)).toEqual([]);
      expect(errors).toEqual([]);
    });
  }
}

for (const path of [...APP_PATHS, ...ADMIN_PATHS, ...AUTH_PATHS]) {
  test(`${path} does not scroll horizontally`, async ({ page }) => {
    await page.goto(path);
    await expect(page.locator('h1').first()).toBeVisible();
    const overflow = await page.evaluate(
      () => document.documentElement.scrollWidth - document.documentElement.clientWidth,
    );
    expect(overflow).toBeLessThanOrEqual(0);
  });
}
