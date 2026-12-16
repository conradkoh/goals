import { describe, expect, it } from 'vitest';

import {
  buildDashboardHref,
  buildDashboardViewHref,
  buildDashboardViewSwitchHref,
  getLegacyViewModeRedirectHref,
  getViewModeFromPathname,
  isViewMode,
  type DashboardNavigationDefaults,
} from './dashboardUrlParams';

import type { ViewMode } from '@/components/molecules/focus/constants';
import { DayOfWeek } from '@/lib/constants';

const defaults: DashboardNavigationDefaults = {
  year: 2026,
  quarter: 4,
  week: 51,
  day: DayOfWeek.WEDNESDAY,
};

function switchHref(
  query: string,
  sourceViewMode: ViewMode,
  newViewMode: ViewMode,
  navigationDefaults: DashboardNavigationDefaults = defaults
): string {
  return buildDashboardViewSwitchHref(
    new URLSearchParams(query),
    sourceViewMode,
    newViewMode,
    navigationDefaults
  );
}

describe('isViewMode', () => {
  it('returns true for valid view modes', () => {
    expect(isViewMode('daily')).toBe(true);
    expect(isViewMode('weekly')).toBe(true);
    expect(isViewMode('quarterly')).toBe(true);
    expect(isViewMode('focused')).toBe(true);
  });

  it('returns false for invalid values', () => {
    expect(isViewMode('invalid')).toBe(false);
    expect(isViewMode('')).toBe(false);
  });
});

describe('getViewModeFromPathname', () => {
  it('extracts view mode from pathname', () => {
    expect(getViewModeFromPathname('/app/quarterly')).toBe('quarterly');
    expect(getViewModeFromPathname('/app/weekly')).toBe('weekly');
    expect(getViewModeFromPathname('/app/daily')).toBe('daily');
    expect(getViewModeFromPathname('/app/focused')).toBe('focused');
  });

  it('extracts view mode from pathname with trailing slash', () => {
    expect(getViewModeFromPathname('/app/quarterly/')).toBe('quarterly');
  });

  it('returns null for non-view routes', () => {
    expect(getViewModeFromPathname('/app')).toBeNull();
    expect(getViewModeFromPathname('/app/')).toBeNull();
    expect(getViewModeFromPathname('/app/admin')).toBeNull();
    expect(getViewModeFromPathname('/app/documents')).toBeNull();
    expect(getViewModeFromPathname('/app/goals')).toBeNull();
    expect(getViewModeFromPathname('/app/profile')).toBeNull();
  });
});

describe('buildDashboardViewHref', () => {
  it('builds canonical view hrefs', () => {
    expect(buildDashboardViewHref('focused')).toBe('/app/focused');
    expect(buildDashboardViewHref('daily')).toBe('/app/daily');
    expect(buildDashboardViewHref('weekly')).toBe('/app/weekly');
    expect(buildDashboardViewHref('quarterly')).toBe('/app/quarterly');
  });
});

describe('buildDashboardHref', () => {
  it('merges week updates and never emits view-mode', () => {
    const current = new URLSearchParams('year=2026&view-mode=weekly');
    const href = buildDashboardHref('weekly', current, { week: 11 });

    expect(href).toBe('/app/weekly?year=2026&week=11');
    expect(href).not.toContain('view-mode');
  });

  it('merges quarter updates and never emits view-mode', () => {
    const current = new URLSearchParams('year=2026&view-mode=quarterly');
    const href = buildDashboardHref('quarterly', current, { quarter: 3 });

    expect(href).toBe('/app/quarterly?year=2026&quarter=3');
    expect(href).not.toContain('view-mode');
  });

  it('returns clean path when no params', () => {
    const current = new URLSearchParams();
    const href = buildDashboardHref('weekly', current, {});

    expect(href).toBe('/app/weekly');
  });

  it('handles focus-mode toggle', () => {
    const current = new URLSearchParams('year=2026');
    const href = buildDashboardHref('focused', current, { focusMode: true });

    expect(href).toBe('/app/focused?year=2026&focus-mode=true');
    expect(href).not.toContain('view-mode');
  });

  it('merges day update', () => {
    const current = new URLSearchParams('year=2026&week=24');
    const href = buildDashboardHref('daily', current, { day: DayOfWeek.WEDNESDAY });

    expect(href).toBe('/app/daily?year=2026&week=24&day=3');
    expect(href).not.toContain('view-mode');
  });

  it('strips legacy view-mode when applying empty updates', () => {
    const current = new URLSearchParams('view-mode=weekly&week=10&year=2026');
    const href = buildDashboardHref('weekly', current, {});

    expect(href).toBe('/app/weekly?week=10&year=2026');
    expect(href).not.toContain('view-mode');
  });
});

describe('buildDashboardViewSwitchHref', () => {
  describe('daily and weekly mapping', () => {
    it('maps weekly to daily and fills today weekday when day is absent', () => {
      expect(switchHref('year=2026&week=24', 'weekly', 'daily')).toBe(
        '/app/daily?year=2026&week=24&day=3'
      );
    });

    it('maps weekly to daily and keeps an explicit day', () => {
      expect(switchHref('year=2026&week=24&day=5', 'weekly', 'daily')).toBe(
        '/app/daily?year=2026&week=24&day=5'
      );
    });

    it('maps daily to weekly and carries year, week, and explicit day', () => {
      expect(switchHref('year=2026&week=24&day=3', 'daily', 'weekly')).toBe(
        '/app/weekly?year=2026&week=24&day=3'
      );
    });

    it('maps daily to weekly without adding a fallback day', () => {
      expect(switchHref('year=2026&week=24', 'daily', 'weekly')).toBe(
        '/app/weekly?year=2026&week=24'
      );
    });

    it('maps daily to quarterly using the week-based quarter', () => {
      expect(switchHref('year=2026&week=24&day=3', 'daily', 'quarterly')).toBe(
        '/app/quarterly?year=2026&quarter=2'
      );
    });

    it('maps weekly to quarterly using the selected week over stale quarter and day', () => {
      expect(switchHref('year=2026&week=27&quarter=2&day=3', 'weekly', 'quarterly')).toBe(
        '/app/quarterly?year=2026&quarter=3'
      );
    });
  });

  describe('quarterly mapping', () => {
    it('maps quarterly to weekly with first week of a non-current quarter', () => {
      expect(switchHref('year=2026&quarter=2', 'quarterly', 'weekly')).toBe(
        '/app/weekly?year=2026&week=14'
      );
    });

    it('maps quarterly to weekly with today week for the current quarter', () => {
      expect(switchHref('year=2026&quarter=4', 'quarterly', 'weekly')).toBe(
        '/app/weekly?year=2026&week=51'
      );
    });

    it('does not treat the same quarter number in another year as current', () => {
      expect(switchHref('year=2025&quarter=4', 'quarterly', 'weekly')).toBe(
        '/app/weekly?year=2025&week=40'
      );
    });

    it('maps quarterly to daily with first week of a non-current quarter and today weekday', () => {
      expect(switchHref('year=2026&quarter=2', 'quarterly', 'daily')).toBe(
        '/app/daily?year=2026&week=14&day=3'
      );
    });

    it('maps quarterly to daily with today week for the current quarter', () => {
      expect(switchHref('year=2026&quarter=4', 'quarterly', 'daily')).toBe(
        '/app/daily?year=2026&week=51&day=3'
      );
    });

    it('ignores stale week and day on a quarterly source', () => {
      expect(switchHref('year=2026&quarter=2&week=51&day=5', 'quarterly', 'daily')).toBe(
        '/app/daily?year=2026&week=14&day=3'
      );
    });
  });

  describe('focused mapping', () => {
    it('keeps every date parameter unchanged when switching to focused', () => {
      expect(switchHref('year=2026&quarter=2&week=24&day=3', 'daily', 'focused')).toBe(
        '/app/focused?year=2026&quarter=2&week=24&day=3'
      );
    });

    it('keeps partial date parameters unchanged when switching to focused', () => {
      expect(switchHref('year=2026&quarter=2', 'quarterly', 'focused')).toBe(
        '/app/focused?year=2026&quarter=2'
      );
    });

    it('maps focused quarterly parameters to weekly with the quarterly rule', () => {
      expect(switchHref('year=2026&quarter=2', 'focused', 'weekly')).toBe(
        '/app/weekly?year=2026&week=14'
      );
    });

    it('maps focused weekly parameters with explicit day to weekly', () => {
      expect(switchHref('year=2026&week=24&day=3', 'focused', 'weekly')).toBe(
        '/app/weekly?year=2026&week=24&day=3'
      );
    });

    it('maps focused quarter with stale day by quarterly rules and drops the day', () => {
      expect(switchHref('year=2026&quarter=2&day=4', 'focused', 'weekly')).toBe(
        '/app/weekly?year=2026&week=14'
      );
      expect(switchHref('year=2026&quarter=2&day=4', 'focused', 'daily')).toBe(
        '/app/daily?year=2026&week=14&day=3'
      );
      expect(switchHref('year=2026&quarter=2&day=4', 'focused', 'quarterly')).toBe(
        '/app/quarterly?year=2026&quarter=2'
      );
    });

    it('derives quarter from the week when focused has a stale quarter', () => {
      expect(switchHref('year=2026&week=27&quarter=2', 'focused', 'quarterly')).toBe(
        '/app/quarterly?year=2026&quarter=3'
      );
    });

    it('maps focused weekly parameters to daily', () => {
      expect(switchHref('year=2026&week=24&day=3', 'focused', 'daily')).toBe(
        '/app/daily?year=2026&week=24&day=3'
      );
    });

    it('maps focused quarterly parameters to daily with the quarterly rule', () => {
      expect(switchHref('year=2026&quarter=2', 'focused', 'daily')).toBe(
        '/app/daily?year=2026&week=14&day=3'
      );
    });

    it('keeps focused quarterly parameters when switching to quarterly', () => {
      expect(switchHref('year=2026&quarter=2', 'focused', 'quarterly')).toBe(
        '/app/quarterly?year=2026&quarter=2'
      );
    });
  });

  describe('default /app redirect', () => {
    it('keeps clean default redirects clean', () => {
      expect(switchHref('', 'focused', 'quarterly')).toBe('/app/quarterly');
      expect(switchHref('', 'focused', 'focused')).toBe('/app/focused');
    });

    it('maps date parameters to the default view', () => {
      expect(switchHref('year=2026&week=24', 'focused', 'quarterly')).toBe(
        '/app/quarterly?year=2026&quarter=2'
      );
      expect(switchHref('year=2026&week=24', 'focused', 'focused')).toBe(
        '/app/focused?year=2026&week=24'
      );
    });
  });

  describe('clean and partial URLs', () => {
    it('keeps clean source URLs clean', () => {
      expect(switchHref('', 'daily', 'weekly')).toBe('/app/weekly');
      expect(switchHref('focus-mode=true', 'weekly', 'quarterly')).toBe('/app/quarterly');
    });

    it('completes partial weekly URLs for daily with current week and weekday', () => {
      expect(switchHref('year=2026', 'weekly', 'daily')).toBe('/app/daily?year=2026&week=51&day=3');
    });

    it('completes partial daily URLs for weekly and keeps explicit day', () => {
      expect(switchHref('day=5', 'daily', 'weekly')).toBe('/app/weekly?year=2026&week=51&day=5');
    });

    it('completes partial weekly URLs for quarterly with the resolved quarter', () => {
      expect(switchHref('year=2026', 'weekly', 'quarterly')).toBe(
        '/app/quarterly?year=2026&quarter=4'
      );
    });

    it('treats non-digit parameter values as absent and uses fallbacks', () => {
      expect(switchHref('year=2026&week=24abc', 'weekly', 'daily')).toBe(
        '/app/daily?year=2026&week=51&day=3'
      );
      expect(switchHref('year=2026&week=24&day=5abc', 'weekly', 'daily')).toBe(
        '/app/daily?year=2026&week=24&day=3'
      );
      expect(switchHref('year=2026&quarter=2abc', 'quarterly', 'weekly')).toBe(
        '/app/weekly?year=2026&week=51'
      );
    });
  });
});

describe('getLegacyViewModeRedirectHref', () => {
  it('maps view-mode=daily with date parameters to /app/daily', () => {
    const params = new URLSearchParams('view-mode=daily&week=10');
    expect(getLegacyViewModeRedirectHref(params, defaults)).toBe(
      '/app/daily?year=2026&week=10&day=3'
    );
  });

  it('preserves weekly date parameters on legacy redirect', () => {
    const params = new URLSearchParams('view-mode=weekly&year=2026&week=24');
    expect(getLegacyViewModeRedirectHref(params, defaults)).toBe('/app/weekly?year=2026&week=24');
  });

  it('preserves explicit day on legacy weekly redirect', () => {
    const params = new URLSearchParams('view-mode=weekly&year=2026&week=24&day=3');
    expect(getLegacyViewModeRedirectHref(params, defaults)).toBe(
      '/app/weekly?year=2026&week=24&day=3'
    );
  });

  it('maps legacy weekly date parameters to quarterly', () => {
    const params = new URLSearchParams('view-mode=quarterly&year=2026&week=24');
    expect(getLegacyViewModeRedirectHref(params, defaults)).toBe(
      '/app/quarterly?year=2026&quarter=2'
    );
  });

  it('maps legacy quarterly quarter with stale day to the same quarter and drops the day', () => {
    const params = new URLSearchParams('view-mode=quarterly&year=2026&quarter=2&day=4');
    expect(getLegacyViewModeRedirectHref(params, defaults)).toBe(
      '/app/quarterly?year=2026&quarter=2'
    );
  });

  it('maps legacy daily date parameters without changing them', () => {
    const params = new URLSearchParams('view-mode=daily&year=2026&week=24&day=3');
    expect(getLegacyViewModeRedirectHref(params, defaults)).toBe(
      '/app/daily?year=2026&week=24&day=3'
    );
  });

  it('maps legacy focused date parameters without changing them', () => {
    const params = new URLSearchParams('view-mode=focused&year=2026&week=24&day=3');
    expect(getLegacyViewModeRedirectHref(params, defaults)).toBe(
      '/app/focused?year=2026&week=24&day=3'
    );
  });

  it('maps view-mode=weekly to /app/weekly', () => {
    const params = new URLSearchParams('view-mode=weekly');
    expect(getLegacyViewModeRedirectHref(params, defaults)).toBe('/app/weekly');
  });

  it('maps view-mode=quarterly to /app/quarterly', () => {
    const params = new URLSearchParams('view-mode=quarterly');
    expect(getLegacyViewModeRedirectHref(params, defaults)).toBe('/app/quarterly');
  });

  it('maps view-mode=focused to /app/focused', () => {
    const params = new URLSearchParams('view-mode=focused');
    expect(getLegacyViewModeRedirectHref(params, defaults)).toBe('/app/focused');
  });

  it('never emits view-mode', () => {
    const params = new URLSearchParams('view-mode=quarterly&year=2026&quarter=2');
    const href = getLegacyViewModeRedirectHref(params, defaults);
    expect(href).toBe('/app/quarterly?year=2026&quarter=2');
    expect(href).not.toContain('view-mode');
  });

  it('returns null when no view-mode param', () => {
    const params = new URLSearchParams('week=10&year=2026');
    expect(getLegacyViewModeRedirectHref(params, defaults)).toBeNull();
  });

  it('returns null for invalid view-mode', () => {
    const params = new URLSearchParams('view-mode=invalid');
    expect(getLegacyViewModeRedirectHref(params, defaults)).toBeNull();
  });
});
