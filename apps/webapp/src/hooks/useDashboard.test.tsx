import { act, renderHook } from '@testing-library/react';
import { afterEach, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';

import { DashboardProvider, useDashboard } from './useDashboard';

import type { ViewMode } from '@/components/molecules/focus/constants';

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
