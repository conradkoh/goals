import { expect } from '@playwright/test';
import type { SessionId } from 'convex-helpers/server/sessions';

import { test } from '../../fixtures/auth.fixture';
import { AppDashboardPage } from '../../pages/app-dashboard.page';
import { seedWeeklyGoal } from '../../support/dashboard-seed';
import { TAG_DOWNSTREAM, TAG_NAV } from '../../support/tags';

const WEEK_24_WEEKLY_GOAL_TITLE = 'Shared date Q2 week 24 goal';
const WEEK_24_QUARTERLY_GOAL_TITLE = 'Shared date Q2 quarterly goal';

function getTodayIsoWeekday(): string {
  const jsWeekday = new Date().getDay();
  return String(jsWeekday === 0 ? 7 : jsWeekday);
}

// Fork-specific coverage for shared dashboard dates (diverges from upstream dashboard smoke spec).
test.describe('Dashboard shared date', { tag: [TAG_DOWNSTREAM, TAG_NAV] }, () => {
  test('keeps the selected week across daily, focused, weekly, and quarterly views', async ({
    authenticatedPage,
  }) => {
    const sessionId = await authenticatedPage.evaluate(() => localStorage.getItem('sessionId'));
    if (!sessionId) {
      throw new Error('No sessionId in localStorage after anonymous login');
    }
    await seedWeeklyGoal({
      sessionId: sessionId as SessionId,
      year: 2026,
      quarter: 2,
      weekNumber: 24,
      quarterlyTitle: WEEK_24_QUARTERLY_GOAL_TITLE,
      weeklyTitle: WEEK_24_WEEKLY_GOAL_TITLE,
    });

    const dashboard = new AppDashboardPage(authenticatedPage);
    await dashboard.navigate('/app/weekly?year=2026&week=24');

    const weeklyGoal = authenticatedPage.getByRole('button', { name: WEEK_24_WEEKLY_GOAL_TITLE });
    await expect(authenticatedPage.getByRole('button', { name: '2026 · Q2 · W24' })).toBeVisible();
    // Week 24 belongs to Q2, so the provider must load Q2 week-24 data.
    await expect(weeklyGoal).toBeVisible();

    await authenticatedPage.keyboard.press('d');
    await expect(authenticatedPage).toHaveURL(/\/app\/daily\?year=2026&week=24&day=[1-7]$/);
    const dailyUrl = new URL(authenticatedPage.url());
    const selectedDay = dailyUrl.searchParams.get('day');
    if (selectedDay === null) {
      throw new Error('Daily URL is missing the day parameter');
    }
    expect(selectedDay).toBe(getTodayIsoWeekday());
    await expect(
      authenticatedPage.getByRole('button', { name: /^2026 · Q2 · W24 · / })
    ).toBeVisible();

    await authenticatedPage.keyboard.press('f');
    await expect(authenticatedPage).toHaveURL(
      new RegExp(`/app/focused\\?year=2026&week=24&day=${selectedDay}$`)
    );

    await authenticatedPage.keyboard.press('w');
    await expect(authenticatedPage).toHaveURL(
      new RegExp(`/app/weekly\\?year=2026&week=24&day=${selectedDay}$`)
    );
    await expect(authenticatedPage.getByRole('button', { name: '2026 · Q2 · W24' })).toBeVisible();
    await expect(weeklyGoal).toBeVisible();

    await authenticatedPage.keyboard.press('q');
    await expect(authenticatedPage).toHaveURL(/\/app\/quarterly\?year=2026&quarter=2$/);
    await expect(authenticatedPage.getByRole('button', { name: '2026 · Q2' })).toBeVisible();
  });
});
