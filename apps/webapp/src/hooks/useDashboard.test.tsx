import { act, renderHook } from '@testing-library/react';
import { afterEach, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';

import { DashboardProvider, useDashboard } from './useDashboard';

import type { ViewMode } from '@/components/molecules/focus/constants';
import { DayOfWeek } from '@/lib/constants';

const navigationMocks = vi.hoisted(() => ({
  replace: vi.fn(),
  pathname: '/app/weekly',
  searchParams: new URLSearchParams(),
}));

vi.mock('next/navigation', () => ({
  useRouter: () => ({ replace: navigationMocks.replace }),
  usePathname: () => navigationMocks.pathname,
  useSearchParams: () => navigationMocks.searchParams,
}));

function renderDashboardAt(pathname: string, query = '') {
  navigationMocks.pathname = pathname;
  navigationMocks.searchParams = new URLSearchParams(query);
  return renderHook(() => useDashboard(), { wrapper: DashboardProvider });
}

function triggerViewSwitch(pathname: string, query: string, target: ViewMode) {
  const { result } = renderDashboardAt(pathname, query);
  act(() => {
    result.current.handleViewModeChange(target);
  });
}

function triggerEvent(
  pathname: string,
  query: string,
  action: (dashboard: ReturnType<typeof useDashboard>) => void
) {
  const { result } = renderDashboardAt(pathname, query);
  act(() => {
    action(result.current);
  });
}

function applyHref(href: string) {
  const url = new URL(href, 'http://localhost');
  navigationMocks.pathname = url.pathname;
  navigationMocks.searchParams = new URLSearchParams(url.searchParams.toString());
}

function createDashboardSession(pathname: string, query = '') {
  const hook = renderDashboardAt(pathname, query);

  const dispatch = (action: (dashboard: ReturnType<typeof useDashboard>) => void) => {
    navigationMocks.replace.mockClear();
    act(() => {
      action(hook.result.current);
    });
    const href = navigationMocks.replace.mock.calls.at(-1)?.[0];
    if (typeof href !== 'string') {
      throw new Error('Expected a navigation replace call');
    }
    applyHref(href);
    hook.rerender();
    return href;
  };

  return { hook, dispatch };
}

beforeAll(() => {
  Object.defineProperty(window, 'matchMedia', {
    writable: true,
    value: vi.fn().mockImplementation((query: string) => ({
      matches: false,
      media: query,
      onchange: null,
      addListener: vi.fn(),
      removeListener: vi.fn(),
      addEventListener: vi.fn(),
      removeEventListener: vi.fn(),
      dispatchEvent: vi.fn(),
    })),
  });
});

beforeEach(() => {
  vi.useFakeTimers({ toFake: ['Date'] });
  vi.setSystemTime(new Date('2026-12-16T12:00:00'));
  navigationMocks.replace.mockClear();
});

afterEach(() => {
  vi.useRealTimers();
});

describe('DashboardProvider view switches', () => {
  it('keeps the selected week when switching from weekly to daily', () => {
    triggerViewSwitch('/app/weekly', 'year=2026&week=24', 'daily');

    expect(navigationMocks.replace).toHaveBeenCalledWith('/app/daily?year=2026&week=24&day=3', {
      scroll: false,
    });
  });

  it('keeps the selected week when switching from daily back to weekly', () => {
    triggerViewSwitch('/app/daily', 'year=2026&week=24&day=3', 'weekly');

    expect(navigationMocks.replace).toHaveBeenCalledWith('/app/weekly?year=2026&week=24&day=3', {
      scroll: false,
    });
  });

  it('maps the selected week to its week-based quarter when switching to quarterly', () => {
    triggerViewSwitch('/app/weekly', 'year=2026&week=24', 'quarterly');

    expect(navigationMocks.replace).toHaveBeenCalledWith('/app/quarterly?year=2026&quarter=2', {
      scroll: false,
    });
  });

  it('maps a non-current quarter to its first week when switching to weekly', () => {
    triggerViewSwitch('/app/quarterly', 'year=2026&quarter=2', 'weekly');

    expect(navigationMocks.replace).toHaveBeenCalledWith('/app/weekly?year=2026&week=14', {
      scroll: false,
    });
  });

  it('preserves date parameters while focused and restores them on return', () => {
    triggerViewSwitch('/app/daily', 'year=2026&week=24&day=3', 'focused');

    expect(navigationMocks.replace).toHaveBeenCalledWith('/app/focused?year=2026&week=24&day=3', {
      scroll: false,
    });

    navigationMocks.replace.mockClear();
    triggerViewSwitch('/app/focused', 'year=2026&week=24&day=3', 'daily');

    expect(navigationMocks.replace).toHaveBeenCalledWith('/app/daily?year=2026&week=24&day=3', {
      scroll: false,
    });
  });

  it('applies the quarterly mapping when leaving focused with quarter parameters', () => {
    triggerViewSwitch('/app/focused', 'year=2026&quarter=2', 'weekly');

    expect(navigationMocks.replace).toHaveBeenCalledWith('/app/weekly?year=2026&week=14', {
      scroll: false,
    });
  });

  it('applies the quarterly mapping when leaving focused with quarter and stale day parameters', () => {
    triggerViewSwitch('/app/focused', 'year=2026&quarter=2&day=4', 'weekly');

    expect(navigationMocks.replace).toHaveBeenCalledWith('/app/weekly?year=2026&week=14', {
      scroll: false,
    });
  });

  it('keeps clean URLs clean when switching views', () => {
    triggerViewSwitch('/app/daily', '', 'weekly');

    expect(navigationMocks.replace).toHaveBeenCalledWith('/app/weekly', { scroll: false });
  });

  it('completes partial URLs with current-date fallbacks', () => {
    triggerViewSwitch('/app/weekly', 'year=2026', 'daily');

    expect(navigationMocks.replace).toHaveBeenCalledWith('/app/daily?year=2026&week=51&day=3', {
      scroll: false,
    });
  });

  it('drops a stale quarter when weekly crosses a quarter boundary', () => {
    triggerViewSwitch('/app/weekly', 'year=2026&week=27&quarter=2', 'quarterly');

    expect(navigationMocks.replace).toHaveBeenCalledWith('/app/quarterly?year=2026&quarter=3', {
      scroll: false,
    });
  });

  it('does not navigate when the mapped destination equals the current URL', () => {
    triggerViewSwitch('/app/daily', 'year=2026&week=24&day=3', 'daily');

    expect(navigationMocks.replace).not.toHaveBeenCalled();
  });

  it('does not navigate when a clean URL switches to its current view', () => {
    triggerViewSwitch('/app/weekly', '', 'weekly');

    expect(navigationMocks.replace).not.toHaveBeenCalled();
  });
});

describe('DashboardProvider quarter selection', () => {
  it('updates the week when a quarter is selected from weekly view', () => {
    triggerEvent('/app/weekly', 'year=2026&week=24&quarter=2&day=5', (dashboard) => {
      dashboard.handleYearQuarterChange(2025, 1);
    });

    expect(navigationMocks.replace).toHaveBeenCalledWith('/app/weekly?year=2025&week=1', {
      scroll: false,
    });
  });

  it('uses the current week when the current quarter is selected in weekly view', () => {
    triggerEvent('/app/weekly', 'year=2026&week=24', (dashboard) => {
      dashboard.handleYearQuarterChange(2026, 4);
    });

    expect(navigationMocks.replace).toHaveBeenCalledWith('/app/weekly?year=2026&week=51', {
      scroll: false,
    });
  });

  it('updates the week and day when a quarter is selected from daily view', () => {
    triggerEvent('/app/daily', 'year=2026&week=24&day=5', (dashboard) => {
      dashboard.handleYearQuarterChange(2025, 2);
    });

    expect(navigationMocks.replace).toHaveBeenCalledWith('/app/daily?year=2025&week=14&day=3', {
      scroll: false,
    });
  });

  it('updates the quarter when a quarter is selected from quarterly view', () => {
    triggerEvent('/app/quarterly', 'year=2026&quarter=2&week=51&day=5', (dashboard) => {
      dashboard.handleYearQuarterChange(2025, 1);
    });

    expect(navigationMocks.replace).toHaveBeenCalledWith('/app/quarterly?year=2025&quarter=1', {
      scroll: false,
    });
  });

  it('stores a complete quarter state when a quarter is selected from focused view', () => {
    triggerEvent('/app/focused', 'year=2026&week=24&day=3', (dashboard) => {
      dashboard.handleYearQuarterChange(2025, 2);
    });

    expect(navigationMocks.replace).toHaveBeenCalledWith('/app/focused?year=2025&quarter=2', {
      scroll: false,
    });
  });
});

describe('DashboardProvider navigation, selectors, and jump to today', () => {
  it('navigates previous and next quarters in quarterly view', () => {
    triggerEvent('/app/quarterly', 'year=2026&quarter=2', (dashboard) => {
      dashboard.handlePrevious();
    });
    expect(navigationMocks.replace).toHaveBeenCalledWith('/app/quarterly?year=2026&quarter=1', {
      scroll: false,
    });

    triggerEvent('/app/quarterly', 'year=2026&quarter=4', (dashboard) => {
      dashboard.handleNext();
    });
    expect(navigationMocks.replace).toHaveBeenCalledWith('/app/quarterly?year=2027&quarter=1', {
      scroll: false,
    });
  });

  it('navigates weeks in weekly view and drops stale quarter params', () => {
    triggerEvent('/app/weekly', 'year=2026&week=24&quarter=4', (dashboard) => {
      dashboard.handleNext();
    });

    expect(navigationMocks.replace).toHaveBeenCalledWith('/app/weekly?year=2026&week=25', {
      scroll: false,
    });
  });

  it('navigates days in daily view and wraps to the previous week', () => {
    triggerEvent('/app/daily', 'year=2026&week=24&day=1', (dashboard) => {
      dashboard.handlePrevious();
    });

    expect(navigationMocks.replace).toHaveBeenCalledWith('/app/daily?year=2026&week=23&day=7', {
      scroll: false,
    });
  });

  it('applies the weekly and daily selectors with canonical params', () => {
    triggerEvent('/app/weekly', 'year=2026&week=24&quarter=4&day=5', (dashboard) => {
      dashboard.updateUrlParams({ year: 2025, week: 10 });
    });
    expect(navigationMocks.replace).toHaveBeenCalledWith('/app/weekly?year=2025&week=10&day=5', {
      scroll: false,
    });

    navigationMocks.replace.mockClear();
    triggerEvent('/app/daily', 'year=2026&week=24&day=3', (dashboard) => {
      dashboard.updateUrlParams({ year: 2025, week: 10, day: 4 });
    });
    expect(navigationMocks.replace).toHaveBeenCalledWith('/app/daily?year=2025&week=10&day=4', {
      scroll: false,
    });
  });

  it('jumps to today from daily and weekly views in one canonical update', () => {
    triggerEvent('/app/daily', 'year=2025&week=10&day=2&quarter=1', (dashboard) => {
      dashboard.updateUrlParams({
        year: 2026,
        quarter: 4,
        week: 51,
        day: DayOfWeek.WEDNESDAY,
      });
    });
    expect(navigationMocks.replace).toHaveBeenCalledWith('/app/daily?year=2026&week=51&day=3', {
      scroll: false,
    });

    navigationMocks.replace.mockClear();
    triggerEvent('/app/weekly', 'year=2025&week=10&quarter=1', (dashboard) => {
      dashboard.updateUrlParams({
        year: 2026,
        quarter: 4,
        week: 51,
        day: DayOfWeek.WEDNESDAY,
      });
    });
    expect(navigationMocks.replace).toHaveBeenCalledWith('/app/weekly?year=2026&week=51&day=3', {
      scroll: false,
    });
  });

  it('keeps a clean URL clean when toggling focus mode', () => {
    triggerEvent('/app/weekly', '', (dashboard) => {
      dashboard.toggleFocusMode();
    });

    expect(navigationMocks.replace).toHaveBeenCalledWith('/app/weekly?focus-mode=true', {
      scroll: false,
    });
  });
});

describe('DashboardProvider cross-view round trips', () => {
  it('keeps the selected date in sync through a quarter selection and view switches', () => {
    const session = createDashboardSession('/app/weekly', 'year=2026&week=24&quarter=2&day=5');

    expect(session.dispatch((dashboard) => dashboard.handleViewModeChange('daily'))).toBe(
      '/app/daily?year=2026&week=24&day=5'
    );
    expect(session.dispatch((dashboard) => dashboard.handleYearQuarterChange(2025, 2))).toBe(
      '/app/daily?year=2025&week=14&day=3'
    );
    expect(session.dispatch((dashboard) => dashboard.handleViewModeChange('weekly'))).toBe(
      '/app/weekly?year=2025&week=14&day=3'
    );
    expect(session.dispatch((dashboard) => dashboard.handleViewModeChange('quarterly'))).toBe(
      '/app/quarterly?year=2025&quarter=2'
    );
    expect(session.dispatch((dashboard) => dashboard.handleViewModeChange('daily'))).toBe(
      '/app/daily?year=2025&week=14&day=3'
    );

    expect(session.hook.result.current.selectedYear).toBe(2025);
    expect(session.hook.result.current.selectedQuarter).toBe(2);
    expect(session.hook.result.current.selectedWeek).toBe(14);
    expect(session.hook.result.current.selectedDayOfWeek).toBe(DayOfWeek.WEDNESDAY);
  });

  it('keeps quarterly navigation in sync when switching views', () => {
    const session = createDashboardSession('/app/quarterly', 'year=2026&quarter=2');

    expect(session.dispatch((dashboard) => dashboard.handleNext())).toBe(
      '/app/quarterly?year=2026&quarter=3'
    );
    expect(session.dispatch((dashboard) => dashboard.handleViewModeChange('weekly'))).toBe(
      '/app/weekly?year=2026&week=27'
    );
    expect(session.dispatch((dashboard) => dashboard.handleViewModeChange('daily'))).toBe(
      '/app/daily?year=2026&week=27&day=3'
    );
    expect(session.dispatch((dashboard) => dashboard.handleViewModeChange('quarterly'))).toBe(
      '/app/quarterly?year=2026&quarter=3'
    );
  });
});

describe('DashboardProvider week-based quarter resolution', () => {
  it('uses the selected week quarter in weekly view', () => {
    const { result } = renderDashboardAt('/app/weekly', 'year=2026&week=24');

    expect(result.current.selectedYear).toBe(2026);
    expect(result.current.selectedWeek).toBe(24);
    expect(result.current.selectedQuarter).toBe(2);
  });

  it('uses the selected week quarter in daily view', () => {
    const { result } = renderDashboardAt('/app/daily', 'year=2026&week=24&day=3');

    expect(result.current.selectedYear).toBe(2026);
    expect(result.current.selectedWeek).toBe(24);
    expect(result.current.selectedQuarter).toBe(2);
  });

  it('resolves the first week of a quarter to that quarter', () => {
    const { result } = renderDashboardAt('/app/weekly', 'year=2026&week=14');

    expect(result.current.selectedQuarter).toBe(2);
  });

  it('ignores a stale quarter parameter in weekly and daily views', () => {
    const weekly = renderDashboardAt('/app/weekly', 'year=2026&week=24&quarter=4');
    expect(weekly.result.current.selectedQuarter).toBe(2);

    const daily = renderDashboardAt('/app/daily', 'year=2026&week=24&day=3&quarter=4');
    expect(daily.result.current.selectedQuarter).toBe(2);
  });

  it('keeps the quarter parameter for quarterly view', () => {
    const { result } = renderDashboardAt('/app/quarterly', 'year=2026&quarter=2');

    expect(result.current.selectedQuarter).toBe(2);
  });
});
