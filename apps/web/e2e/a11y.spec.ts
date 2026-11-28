import AxeBuilder from '@axe-core/playwright';
import { expect, test } from '@playwright/test';

const PUBLIC_PATHS = [
  '/',
  '/features',
  '/pricing',
  '/quality',
  '/explore',
  '/about',
  '/blog',
  '/blog/how-tenderlens-works',
  '/docs',
  '/contact',
  '/legal/privacy',
  '/legal/terms',
  '/legal/imprint',
] as const;

const BLOCKING_IMPACTS = ['serious', 'critical'];

for (const path of PUBLIC_PATHS) {
  test(`${path} has no serious or critical axe violations`, async ({ page }) => {
    await page.goto(path);
    await expect(page.locator('h1')).toBeVisible();

    const results = await new AxeBuilder({ page })
      .withTags(['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa', 'wcag22aa'])
      .analyze();

    const blocking = results.violations.filter(
      (v) => v.impact && BLOCKING_IMPACTS.includes(v.impact),
    );
    expect(blocking, JSON.stringify(blocking, null, 2)).toEqual([]);
  });

  test(`${path} does not scroll horizontally`, async ({ page }) => {
    await page.goto(path);
    const overflow = await page.evaluate(
      () => document.documentElement.scrollWidth - document.documentElement.clientWidth,
    );
    expect(overflow).toBeLessThanOrEqual(0);
  });
}
