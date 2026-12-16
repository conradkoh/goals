import { expect } from '@playwright/test';

import { test } from '../../fixtures/auth.fixture';
import { AppDashboardPage } from '../../pages/app-dashboard.page';
import { TAG_DOWNSTREAM, TAG_NAV } from '../../support/tags';

// Fork-specific coverage for shared dashboard dates (diverges from upstream dashboard smoke spec).
test.describe('Dashboard shared date', { tag: [TAG_DOWNSTREAM, TAG_NAV] }, () => {
  test('keeps the selected week across daily, focused, weekly, and quarterly views', async ({
    authenticatedPage,
  }) => {
    const dashboard = new AppDashboardPage(authenticatedPage);
    await dashboard.navigate('/app/weekly?year=2026&week=24');

    await expect(authenticatedPage.getByRole('button', { name: '2026 · Q2 · W24' })).toBeVisible();

    await authenticatedPage.keyboard.press('d');
    await expect(authenticatedPage).toHaveURL(/\/app\/daily\?year=2026&week=24&day=\d$/);
    await expect(
      authenticatedPage.getByRole('button', { name: /^2026 · Q2 · W24 · / })
    ).toBeVisible();

    await authenticatedPage.keyboard.press('f');
    await expect(authenticatedPage).toHaveURL(/\/app\/focused\?year=2026&week=24&day=\d$/);

    await authenticatedPage.keyboard.press('w');
    await expect(authenticatedPage).toHaveURL(/\/app\/weekly\?year=2026&week=24&day=\d$/);
    await expect(authenticatedPage.getByRole('button', { name: '2026 · Q2 · W24' })).toBeVisible();

    await authenticatedPage.keyboard.press('q');
    await expect(authenticatedPage).toHaveURL(/\/app\/quarterly\?year=2026&quarter=2$/);
    await expect(authenticatedPage.getByRole('button', { name: '2026 · Q2' })).toBeVisible();
  });
});
