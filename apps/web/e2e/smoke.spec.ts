import { expect, test } from '@playwright/test';

test.describe('TokenLift smoke flows', () => {
  test('landing page renders the showcase and Exports tab', async ({ page }) => {
    await page.goto('/');

    await expect(
      page.getByRole('heading', { name: /Reference spec sheets/i })
    ).toBeVisible();

    await expect(
      page.getByRole('heading', { name: /Frequently asked questions/i })
    ).toBeVisible();
    await expect(page.locator('script[type="application/ld+json"]')).toHaveCount(1);

    await page.getByRole('tab', { name: 'Exports' }).click();
    await expect(page.getByRole('button', { name: 'W3C DTCG (.json)' })).toBeVisible();
  });

  test('dashboard renders the extraction workspace', async ({ page }) => {
    await page.goto('/dashboard');

    await expect(
      page.getByRole('heading', { name: /Extract a live design system/i })
    ).toBeVisible();
    await expect(page.getByLabel(/Website URL/i).first()).toBeVisible();
  });

  test('legal pages are statically reachable', async ({ page }) => {
    await page.goto('/privacy');
    await expect(page.getByRole('heading', { level: 1 }).first()).toBeVisible();
  });
});
