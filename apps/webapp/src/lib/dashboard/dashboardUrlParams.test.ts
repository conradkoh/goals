import { describe, expect, it } from 'vitest';

import {
  buildDashboardEventHref,
  buildDashboardHref,
  buildDashboardViewHref,
  buildDashboardViewSwitchHref,
  getLegacyViewModeRedirectHref,
  getViewModeFromPathname,
  isViewMode,
  type DashboardDateEvent,
  type DashboardNavigationDefaults,
  type DashboardUrlUpdates,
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
    const href = buildDashboardHref('weekly', current, { week: 11 }, defaults);

    expect(href).toBe('/app/weekly?year=2026&week=11');
    expect(href).not.toContain('view-mode');
  });

  it('merges quarter updates and never emits view-mode', () => {
    const current = new URLSearchParams('year=2026&view-mode=quarterly');
    const href = buildDashboardHref('quarterly', current, { quarter: 3 }, defaults);

    expect(href).toBe('/app/quarterly?year=2026&quarter=3');
    expect(href).not.toContain('view-mode');
  });

  it('returns clean path when no params', () => {
    const current = new URLSearchParams();
    const href = buildDashboardHref('weekly', current, {}, defaults);

    expect(href).toBe('/app/weekly');
  });

  it('handles focus-mode toggle', () => {
    const current = new URLSearchParams('year=2026');
    const href = buildDashboardHref('focused', current, { focusMode: true }, defaults);

    expect(href).toBe('/app/focused?year=2026&focus-mode=true');
    expect(href).not.toContain('view-mode');
  });

  it('merges day update', () => {
    const current = new URLSearchParams('year=2026&week=24');
    const href = buildDashboardHref('daily', current, { day: DayOfWeek.WEDNESDAY }, defaults);

    expect(href).toBe('/app/daily?year=2026&week=24&day=3');
    expect(href).not.toContain('view-mode');
  });

  it('strips legacy view-mode and canonicalizes date params when applying empty updates', () => {
    const current = new URLSearchParams('view-mode=weekly&week=10&year=2026');
    const href = buildDashboardHref('weekly', current, {}, defaults);

    expect(href).toBe('/app/weekly?year=2026&week=10');
    expect(href).not.toContain('view-mode');
  });

  it('builds clean goal links from an empty current URL', () => {
    const href = buildDashboardHref(
      'weekly',
      new URLSearchParams(),
      { year: 2026, week: 10 },
      defaults
    );

    expect(href).toBe('/app/weekly?year=2026&week=10');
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

describe('buildDashboardEventHref quarter selection', () => {
  function eventHref(query: string, viewMode: ViewMode, event: DashboardDateEvent): string {
    return buildDashboardEventHref(new URLSearchParams(query), viewMode, event, defaults);
  }

  it('updates the selected week when a quarter is chosen in weekly view', () => {
    expect(
      eventHref('year=2026&week=24&quarter=2&day=5', 'weekly', {
        type: 'select-quarter',
        year: 2025,
        quarter: 1,
      })
    ).toBe('/app/weekly?year=2025&week=1');
  });

  it('uses today week when the current quarter is chosen in weekly view', () => {
    expect(
      eventHref('year=2026&week=24', 'weekly', {
        type: 'select-quarter',
        year: 2026,
        quarter: 4,
      })
    ).toBe('/app/weekly?year=2026&week=51');
  });

  it('updates week and falls back to today weekday when a quarter is chosen in daily view', () => {
    expect(
      eventHref('year=2026&week=24&day=5', 'daily', {
        type: 'select-quarter',
        year: 2025,
        quarter: 2,
      })
    ).toBe('/app/daily?year=2025&week=14&day=3');
  });

  it('uses today week and today weekday for the current quarter in daily view', () => {
    expect(
      eventHref('year=2026&week=24&day=5', 'daily', {
        type: 'select-quarter',
        year: 2026,
        quarter: 4,
      })
    ).toBe('/app/daily?year=2026&week=51&day=3');
  });

  it('drops stale week and day when a quarter is chosen in quarterly view', () => {
    expect(
      eventHref('year=2026&quarter=2&week=51&day=5', 'quarterly', {
        type: 'select-quarter',
        year: 2026,
        quarter: 3,
      })
    ).toBe('/app/quarterly?year=2026&quarter=3');
  });

  it('writes a complete quarter state when a quarter is chosen in focused view', () => {
    expect(
      eventHref('year=2026&week=24&day=3', 'focused', {
        type: 'select-quarter',
        year: 2025,
        quarter: 2,
      })
    ).toBe('/app/focused?year=2025&quarter=2');
  });

  it('keeps an explicit weekly day while dropping a stale quarter on selector updates', () => {
    const href = buildDashboardHref(
      'weekly',
      new URLSearchParams('year=2026&week=24&quarter=4&day=5'),
      { year: 2025, week: 10 },
      defaults
    );

    expect(href).toBe('/app/weekly?year=2025&week=10&day=5');
  });
});

describe('buildDashboardEventHref previous and next navigation', () => {
  function eventHref(query: string, viewMode: ViewMode, event: DashboardDateEvent): string {
    return buildDashboardEventHref(new URLSearchParams(query), viewMode, event, defaults);
  }

  it('navigates quarters within a year in quarterly view', () => {
    expect(eventHref('year=2026&quarter=2', 'quarterly', { type: 'next' })).toBe(
      '/app/quarterly?year=2026&quarter=3'
    );
    expect(eventHref('year=2026&quarter=2', 'quarterly', { type: 'previous' })).toBe(
      '/app/quarterly?year=2026&quarter=1'
    );
  });

  it('wraps the year when navigating across quarter boundaries in quarterly view', () => {
    expect(eventHref('year=2026&quarter=4', 'quarterly', { type: 'next' })).toBe(
      '/app/quarterly?year=2027&quarter=1'
    );
    expect(eventHref('year=2026&quarter=1', 'quarterly', { type: 'previous' })).toBe(
      '/app/quarterly?year=2025&quarter=4'
    );
  });

  it('drops stale week and day in quarterly navigation', () => {
    expect(eventHref('year=2026&quarter=2&week=51&day=5', 'quarterly', { type: 'next' })).toBe(
      '/app/quarterly?year=2026&quarter=3'
    );
  });

  it('navigates weeks, drops a stale quarter, and keeps an explicit day in weekly view', () => {
    expect(eventHref('year=2026&week=24&quarter=4&day=5', 'weekly', { type: 'next' })).toBe(
      '/app/weekly?year=2026&week=25&day=5'
    );
    expect(eventHref('year=2026&week=24', 'weekly', { type: 'previous' })).toBe(
      '/app/weekly?year=2026&week=23'
    );
  });

  it('wraps the ISO week year in weekly view', () => {
    expect(eventHref('year=2026&week=1', 'weekly', { type: 'previous' })).toBe(
      '/app/weekly?year=2025&week=52'
    );
    expect(eventHref('year=2026&week=53', 'weekly', { type: 'next' })).toBe(
      '/app/weekly?year=2027&week=1'
    );
  });

  it('navigates days and wraps weeks in daily view', () => {
    expect(eventHref('year=2026&week=24&day=3&quarter=4', 'daily', { type: 'next' })).toBe(
      '/app/daily?year=2026&week=24&day=4'
    );
    expect(eventHref('year=2026&week=24&day=7', 'daily', { type: 'next' })).toBe(
      '/app/daily?year=2026&week=25&day=1'
    );
    expect(eventHref('year=2026&week=24&day=1', 'daily', { type: 'previous' })).toBe(
      '/app/daily?year=2026&week=23&day=7'
    );
  });

  it('wraps the ISO week year in daily view', () => {
    expect(eventHref('year=2026&week=1&day=1', 'daily', { type: 'previous' })).toBe(
      '/app/daily?year=2025&week=52&day=7'
    );
    expect(eventHref('year=2026&week=53&day=7', 'daily', { type: 'next' })).toBe(
      '/app/daily?year=2027&week=1&day=1'
    );
  });

  it('completes clean URLs with canonical date params on navigation', () => {
    expect(eventHref('', 'weekly', { type: 'next' })).toBe('/app/weekly?year=2026&week=52');
    expect(eventHref('', 'daily', { type: 'next' })).toBe('/app/daily?year=2026&week=51&day=4');
    expect(eventHref('', 'quarterly', { type: 'previous' })).toBe(
      '/app/quarterly?year=2026&quarter=3'
    );
  });
});

describe('buildDashboardEventHref selectors and jump to today', () => {
  function updateHref(query: string, viewMode: ViewMode, updates: DashboardUrlUpdates): string {
    return buildDashboardHref(viewMode, new URLSearchParams(query), updates, defaults);
  }

  it('applies the quarterly selector and drops stale week and day', () => {
    expect(
      updateHref('year=2026&quarter=4&week=51&day=5', 'quarterly', { year: 2025, quarter: 2 })
    ).toBe('/app/quarterly?year=2025&quarter=2');
  });

  it('applies the daily selector and canonicalizes the quarter from the week', () => {
    expect(
      updateHref('year=2026&week=24&day=3&quarter=4', 'daily', {
        year: 2025,
        week: 10,
        day: DayOfWeek.THURSDAY,
      })
    ).toBe('/app/daily?year=2025&week=10&day=4');
  });

  it('jumps to today from daily and weekly views and keeps all date fields in sync', () => {
    const today = {
      year: 2026,
      quarter: 4 as const,
      week: 51,
      day: DayOfWeek.WEDNESDAY,
    };

    expect(updateHref('year=2025&week=10&day=2&quarter=1', 'daily', today)).toBe(
      '/app/daily?year=2026&week=51&day=3'
    );
    expect(updateHref('year=2025&week=10&quarter=1', 'weekly', today)).toBe(
      '/app/weekly?year=2026&week=51&day=3'
    );
  });

  it('keeps clean URLs clean on a focus-mode toggle and canonicalizes partial URLs', () => {
    expect(updateHref('', 'weekly', { focusMode: true })).toBe('/app/weekly?focus-mode=true');
    expect(updateHref('year=2026&week=24&quarter=4', 'daily', { focusMode: true })).toBe(
      '/app/daily?year=2026&week=24&day=3&focus-mode=true'
    );
    expect(updateHref('year=2026', 'focused', { focusMode: true })).toBe(
      '/app/focused?year=2026&focus-mode=true'
    );
  });
});

describe('shared date round trips through events', () => {
  function eventHref(query: string, viewMode: ViewMode, event: DashboardDateEvent): string {
    return buildDashboardEventHref(new URLSearchParams(query), viewMode, event, defaults);
  }

  it('keeps a quarter selection when moving weekly to daily and back through quarterly', () => {
    const weekly = eventHref('year=2026&week=24', 'weekly', {
      type: 'select-quarter',
      year: 2025,
      quarter: 2,
    });
    expect(weekly).toBe('/app/weekly?year=2025&week=14');

    const query = new URLSearchParams(weekly.split('?')[1]);
    const daily = buildDashboardViewSwitchHref(query, 'weekly', 'daily', defaults);
    expect(daily).toBe('/app/daily?year=2025&week=14&day=3');

    const dailyQuery = new URLSearchParams(daily.split('?')[1]);
    const quarterly = buildDashboardViewSwitchHref(dailyQuery, 'daily', 'quarterly', defaults);
    expect(quarterly).toBe('/app/quarterly?year=2025&quarter=2');

    const quarterlyQuery = new URLSearchParams(quarterly.split('?')[1]);
    expect(buildDashboardViewSwitchHref(quarterlyQuery, 'quarterly', 'weekly', defaults)).toBe(
      '/app/weekly?year=2025&week=14'
    );
  });

  it('keeps an explicit daily day across daily, weekly, and focused round trips', () => {
    expect(
      buildDashboardViewSwitchHref(
        new URLSearchParams('year=2026&week=24&day=4'),
        'daily',
        'focused',
        defaults
      )
    ).toBe('/app/focused?year=2026&week=24&day=4');
    expect(
      buildDashboardViewSwitchHref(
        new URLSearchParams('year=2026&week=24&day=4'),
        'focused',
        'weekly',
        defaults
      )
    ).toBe('/app/weekly?year=2026&week=24&day=4');
    expect(
      buildDashboardViewSwitchHref(
        new URLSearchParams('year=2026&week=24&day=4'),
        'weekly',
        'daily',
        defaults
      )
    ).toBe('/app/daily?year=2026&week=24&day=4');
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
