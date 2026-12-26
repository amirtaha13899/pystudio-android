import { test, expect } from '@playwright/test';

test('shows a loading indicator and disables Run while the Python runtime initializes', async ({ page }) => {
  // Hold the worker script briefly so the loading state stays visible.
  await page.route('**/python.worker-*.js', async (route) => {
    await new Promise((resolve) => setTimeout(resolve, 1600));
    await route.continue();
  });

  await page.goto('/');

  const overlay = page.locator('#runtimeOverlay');
  await expect(overlay).toBeVisible();
  await expect(overlay).toContainText('در حال آماده‌سازی پایتون');
  await expect(page.getByTestId('run-button')).toBeDisabled();
  await expect(page.locator('#runLabel')).toHaveText('در حال آماده‌سازی پایتون…');
  await expect(page.getByTestId('terminal-status')).toContainText('در حال آماده‌سازی');
  await expect(page.locator('.runtime-overlay .spinner')).toBeVisible();

  await expect(overlay).toBeHidden({ timeout: 90_000 });
  await expect(page.getByTestId('run-button')).toBeEnabled();
  await expect(page.locator('#runLabel')).toHaveText('اجرای کد');
  await expect(page.getByTestId('terminal-status')).toContainText('آماده');
});
