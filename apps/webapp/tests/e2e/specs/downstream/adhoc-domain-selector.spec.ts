import { expect, type Locator, type Page } from '@playwright/test';
import { api } from '@workspace/backend/convex/_generated/api';
import { ConvexHttpClient } from 'convex/browser';
import type { SessionId } from 'convex-helpers/server/sessions';

import { test } from '../../fixtures/auth.fixture';
import { AppDashboardPage } from '../../pages/app-dashboard.page';
import { getConvexUrl } from '../../support/env';
import { TAG_DOWNSTREAM, TAG_NAV } from '../../support/tags';

const LONG_DOMAIN_NAME = 'Quarterly Planning, Budgeting, and Cross-Team Operations Reviews';
const DOMAIN_NAMES = ['Home Maintenance', 'Health & Fitness', LONG_DOMAIN_NAME];

type ElementBox = {
  x: number;
  y: number;
  width: number;
  height: number;
};

async function getRequiredBox(locator: Locator): Promise<ElementBox> {
  const box = await locator.boundingBox();
  if (!box) {
    throw new Error('Expected element to have a bounding box');
  }
  return box;
}

function expectWithin(actual: number, expected: number, tolerance = 1): void {
  expect(Math.abs(actual - expected)).toBeLessThanOrEqual(tolerance);
}

async function settleAnimations(locator: Locator): Promise<void> {
  await locator.evaluate(async (element) => {
    let stableFrames = 0;
    while (stableFrames < 3) {
      const running = element
        .getAnimations({ subtree: true })
        .filter((animation) => animation.playState === 'running');
      if (running.length > 0) {
        stableFrames = 0;
        await Promise.all(running.map((animation) => animation.finished.catch(() => undefined)));
      } else {
        stableFrames += 1;
        await new Promise<void>((resolve) => {
          requestAnimationFrame(() => resolve());
        });
      }
    }
  });
}

async function getSessionId(page: Page): Promise<SessionId> {
  const sessionId = await page.evaluate(() => localStorage.getItem('sessionId'));
  if (!sessionId) {
    throw new Error('No sessionId in localStorage after anonymous login');
  }
  return sessionId as SessionId;
}

async function seedDomains(sessionId: SessionId, names: string[] = DOMAIN_NAMES): Promise<void> {
  const client = new ConvexHttpClient(getConvexUrl());
  for (const name of names) {
    await client.mutation(api.domain.createDomain, { sessionId, name });
  }
}

// Fork-specific coverage for the shared adhoc domain selector (upstream has no equivalent spec).
test.describe('Adhoc task domain selector', { tag: [TAG_DOWNSTREAM, TAG_NAV] }, () => {
  test('opens a wide searchable picker in inline adhoc creation and preserves Escape and Enter behavior', async ({
    authenticatedPage: page,
  }) => {
    await page.setViewportSize({ width: 320, height: 720 });
    const sessionId = await getSessionId(page);
    await seedDomains(sessionId);

    const dashboard = new AppDashboardPage(page);
    await dashboard.navigate('/app/weekly?year=2026&week=24');

    const titleInput = page.getByPlaceholder('Add an adhoc task...');
    await titleInput.click();

    const trigger = page.getByRole('combobox', { name: 'Domain' });
    await expect(trigger).toBeVisible();
    const triggerBox = await getRequiredBox(trigger);
    expectWithin(triggerBox.height, 36);
    // Card content is 286px (320px viewport - 2px border - 32px padding); row remaining width is 286 - 36 - 8 = 242px.
    const rowWidth = await trigger.evaluate(
      (element) => element.parentElement?.parentElement?.getBoundingClientRect().width ?? 0
    );
    expectWithin(rowWidth, 286);
    expectWithin(triggerBox.width, rowWidth - 44);

    await trigger.click();
    const search = page.getByPlaceholder('Search domains...');
    await expect(search).toBeVisible();
    await expect(search).toBeFocused();

    const popup = page.locator('[data-slot="popover-content"]');
    await expect(popup).toBeVisible();
    await settleAnimations(popup);
    const popupBox = await getRequiredBox(popup);
    expectWithin(popupBox.width, 304);
    expect(popupBox.x).toBeGreaterThanOrEqual(0);
    expect(popupBox.x + popupBox.width).toBeLessThanOrEqual(320);

    await page.keyboard.press('ArrowDown');
    await search.fill('zzzz');
    await expect(popup.getByText('No domains found.')).toBeVisible();
    await page.keyboard.press('Enter');
    await expect(popup).toBeVisible();
    await expect(trigger).toContainText('Uncategorized');

    await search.fill('planning');
    const homeRow = popup
      .locator('[data-slot="command-item"]')
      .filter({ hasText: 'Home Maintenance' });
    await expect(homeRow).toBeHidden();

    const longRow = popup
      .locator('[data-slot="command-item"]')
      .filter({ hasText: LONG_DOMAIN_NAME });
    await expect(longRow).toBeVisible();
    const longRowBox = await getRequiredBox(longRow);
    expect(longRowBox.height).toBeGreaterThanOrEqual(40);
    const longLabelMetrics = await longRow.getByText(LONG_DOMAIN_NAME).evaluate((element) => ({
      scrollWidth: element.scrollWidth,
      clientWidth: element.clientWidth,
    }));
    expect(longLabelMetrics.scrollWidth).toBeLessThanOrEqual(longLabelMetrics.clientWidth);

    await page.keyboard.press('Enter');
    await expect(popup).toBeVisible();
    await expect(trigger).toContainText('Uncategorized');

    await page.keyboard.press('ArrowDown');
    await page.keyboard.press(process.platform === 'darwin' ? 'Meta+Enter' : 'Control+Enter');
    await expect(popup).toBeVisible();
    await expect(trigger).toContainText('Uncategorized');

    await page.keyboard.press('Enter');
    await expect(popup).toBeHidden();
    await expect(trigger).toContainText('Quarterly Planning');
    await expect(trigger).toBeFocused();
    await expect(titleInput).toHaveValue('');

    await titleInput.fill('Buy filters');
    await titleInput.press('Enter');
    await expect(page.getByText('Buy filters')).toBeVisible();

    await trigger.click();
    await expect(search).toBeVisible();
    await search.fill('zzzz');
    await expect(popup.getByText('No domains found.')).toBeVisible();
    await page.keyboard.press('Escape');
    await expect(popup).toBeHidden();

    await titleInput.fill('Keep me');
    await trigger.click();
    await expect(search).toBeVisible();
    await search.fill('zzz');
    await page.keyboard.press('Escape');
    await expect(popup).toBeHidden();
    await expect(titleInput).toHaveValue('Keep me');
  });

  test('wider than the multi-week card and escapes the horizontal scroll container at 1280px', async ({
    authenticatedPage: page,
  }) => {
    await page.setViewportSize({ width: 1280, height: 800 });
    const sessionId = await getSessionId(page);
    await seedDomains(sessionId);

    const dashboard = new AppDashboardPage(page);
    await dashboard.navigate('/app/quarterly?year=2026&quarter=2');

    const firstTitleInput = page.getByPlaceholder('Add an adhoc task...').first();
    await expect(firstTitleInput).toBeVisible();
    await firstTitleInput.click();

    const trigger = page.getByRole('combobox', { name: 'Domain' }).first();
    await expect(trigger).toBeVisible();
    const triggerBox = await getRequiredBox(trigger);
    // At 1280px MultiWeekGrid fits three cards into the 1280px container: card 400px, row 374px, trigger 330px.
    const rowWidth = await trigger.evaluate(
      (element) => element.parentElement?.parentElement?.getBoundingClientRect().width ?? 0
    );
    expectWithin(rowWidth, 374);
    expectWithin(triggerBox.width, rowWidth - 44);

    await trigger.click();
    const popup = page.locator('[data-slot="popover-content"]');
    await expect(popup).toBeVisible();
    await expect(page.getByPlaceholder('Search domains...')).toBeFocused();
    await settleAnimations(popup);

    const popupBox = await getRequiredBox(popup);
    expectWithin(popupBox.width, 448);
    expect(popupBox.x).toBeGreaterThanOrEqual(0);
    expect(popupBox.x + popupBox.width).toBeLessThanOrEqual(1280);
    const isInsideHorizontalScroller = await popup.evaluate((element) =>
      Boolean(element.closest('#multi-week-grid-content'))
    );
    expect(isInsideHorizontalScroller).toBe(false);

    const longRow = popup
      .locator('[data-slot="command-item"]')
      .filter({ hasText: LONG_DOMAIN_NAME });
    await expect(longRow).toBeVisible();
    const longRowBox = await getRequiredBox(longRow);
    expect(longRowBox.height).toBeGreaterThanOrEqual(40);
  });

  test('keeps the dialog-hosted popup inside the dialog DOM and closes only the popup on Escape', async ({
    authenticatedPage: page,
  }) => {
    await page.setViewportSize({ width: 320, height: 720 });
    const sessionId = await getSessionId(page);
    await seedDomains(sessionId);

    const dashboard = new AppDashboardPage(page);
    await dashboard.navigate('/app/weekly?year=2026&week=24');

    await page.keyboard.press(process.platform === 'darwin' ? 'Meta+k' : 'Control+k');
    await expect(page.getByPlaceholder('Search goals or jump to quarter...')).toBeVisible();
    await page.getByRole('option', { name: 'New Adhoc Goal' }).click();

    const dialog = page.getByRole('dialog');
    await expect(dialog).toBeVisible();
    await settleAnimations(dialog);
    const trigger = dialog.getByRole('combobox', { name: 'Domain' });
    await expect(trigger).toBeVisible();
    const triggerBox = await getRequiredBox(trigger);
    expectWithin(triggerBox.width, 196);

    await trigger.click();
    const search = dialog.getByPlaceholder('Search domains...');
    await expect(search).toBeVisible();
    await expect(search).toBeFocused();

    const popup = dialog.locator('[data-slot="popover-content"]');
    await expect(popup).toBeVisible();
    await settleAnimations(popup);
    const popupBox = await getRequiredBox(popup);
    expectWithin(popupBox.width, triggerBox.width);

    await page.keyboard.press('Escape');
    await expect(popup).toBeHidden();
    await expect(dialog).toBeVisible();
    await expect(dialog.getByText('New Adhoc Goal')).toBeVisible();
    await expect(trigger).toBeFocused();
  });
});
