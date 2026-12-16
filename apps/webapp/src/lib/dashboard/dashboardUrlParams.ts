import type { ViewMode } from '@/components/molecules/focus/constants';
import type { DayOfWeek } from '@/lib/constants';
import { getQuarterFromWeek } from '@/lib/date/iso-week';

const VIEW_MODES: readonly ViewMode[] = ['daily', 'weekly', 'quarterly', 'focused'];
const DATE_PARAM_KEYS = ['year', 'quarter', 'week', 'day'] as const;
const FIRST_WEEK_BY_QUARTER: Record<1 | 2 | 3 | 4, number> = {
  1: 1,
  2: 14,
  3: 27,
  4: 40,
};

export interface DashboardNavigationDefaults {
  year: number;
  quarter: 1 | 2 | 3 | 4;
  week: number;
  day: DayOfWeek;
}

export interface DashboardUrlUpdates {
  week?: number;
  day?: DayOfWeek;
  year?: number;
  quarter?: number;
  focusMode?: boolean;
}

type DashboardDateState =
  | { kind: 'weeks'; year: number; week: number; explicitDay?: DayOfWeek }
  | { kind: 'quarter'; year: number; quarter: 1 | 2 | 3 | 4 };

export function isViewMode(value: string): value is ViewMode {
  return (VIEW_MODES as readonly string[]).includes(value);
}

export function getViewModeFromPathname(pathname: string): ViewMode | null {
  const match = pathname.match(/^\/app\/(daily|weekly|quarterly|focused)(?:\/|$)/);
  if (match) {
    return match[1] as ViewMode;
  }
  return null;
}

// fallow-ignore-next-line unused-export
export function buildDashboardViewHref(viewMode: ViewMode): string {
  return `/app/${viewMode}`;
}

export function buildDashboardHref(
  viewMode: ViewMode,
  current: URLSearchParams,
  updates: DashboardUrlUpdates
): string {
  const next = applyDashboardUrlUpdates(current, updates);
  const qs = next.toString();
  return qs ? `/app/${viewMode}?${qs}` : `/app/${viewMode}`;
}

function parsePositiveInt(value: string | null): number | undefined {
  if (value === null) {
    return undefined;
  }

  const parsed = Number.parseInt(value, 10);
  if (!Number.isFinite(parsed) || parsed < 1) {
    return undefined;
  }

  return parsed;
}

function parseQuarter(value: string | null): 1 | 2 | 3 | 4 | undefined {
  const parsed = parsePositiveInt(value);
  if (parsed === undefined || parsed > 4) {
    return undefined;
  }

  return parsed as 1 | 2 | 3 | 4;
}

function parseDay(value: string | null): DayOfWeek | undefined {
  const parsed = parsePositiveInt(value);
  if (parsed === undefined || parsed > 7) {
    return undefined;
  }

  return parsed as DayOfWeek;
}

function hasDashboardDateParams(searchParams: URLSearchParams): boolean {
  return DATE_PARAM_KEYS.some((key) => searchParams.has(key));
}

interface ParsedDateParams {
  year: number;
  week: number;
  hasWeek: boolean;
  day?: DayOfWeek;
  quarter?: 1 | 2 | 3 | 4;
}

function parseDateParams(
  current: URLSearchParams,
  defaults: DashboardNavigationDefaults
): ParsedDateParams {
  const week = parsePositiveInt(current.get('week'));
  return {
    year: parsePositiveInt(current.get('year')) ?? defaults.year,
    week: week ?? defaults.week,
    hasWeek: week !== undefined,
    day: parseDay(current.get('day')),
    quarter: parseQuarter(current.get('quarter')),
  };
}

// fallow-ignore-next-line complexity
function resolveDateState(
  current: URLSearchParams,
  sourceViewMode: ViewMode,
  defaults: DashboardNavigationDefaults
): DashboardDateState {
  const parsed = parseDateParams(current, defaults);

  if (sourceViewMode === 'quarterly') {
    return { kind: 'quarter', year: parsed.year, quarter: parsed.quarter ?? defaults.quarter };
  }

  const inferQuarter =
    sourceViewMode === 'focused' && parsed.quarter !== undefined && !parsed.hasWeek;
  if (inferQuarter && parsed.day === undefined) {
    return { kind: 'quarter', year: parsed.year, quarter: parsed.quarter as 1 | 2 | 3 | 4 };
  }

  return { kind: 'weeks', year: parsed.year, week: parsed.week, explicitDay: parsed.day };
}

function resolveWeekFromQuarter(
  year: number,
  quarter: 1 | 2 | 3 | 4,
  defaults: DashboardNavigationDefaults
): number {
  if (year === defaults.year && quarter === defaults.quarter) {
    return defaults.week;
  }

  return FIRST_WEEK_BY_QUARTER[quarter];
}

function buildQuarterParams(state: DashboardDateState): URLSearchParams {
  const next = new URLSearchParams();
  next.set('year', state.year.toString());
  const quarter = state.kind === 'weeks' ? getQuarterFromWeek(state.week) : state.quarter;
  next.set('quarter', quarter.toString());
  return next;
}

// fallow-ignore-next-line complexity
function buildWeekParams(
  state: DashboardDateState,
  newViewMode: ViewMode,
  defaults: DashboardNavigationDefaults
): URLSearchParams {
  const next = new URLSearchParams();
  next.set('year', state.year.toString());
  const week =
    state.kind === 'weeks'
      ? state.week
      : resolveWeekFromQuarter(state.year, state.quarter, defaults);
  next.set('week', week.toString());

  if (state.kind === 'weeks' && state.explicitDay !== undefined) {
    next.set('day', state.explicitDay.toString());
  } else if (newViewMode === 'daily') {
    next.set('day', defaults.day.toString());
  }

  return next;
}

function buildDateStateParams(
  state: DashboardDateState,
  newViewMode: ViewMode,
  defaults: DashboardNavigationDefaults
): URLSearchParams {
  return newViewMode === 'quarterly'
    ? buildQuarterParams(state)
    : buildWeekParams(state, newViewMode, defaults);
}

function copyDateParams(current: URLSearchParams): URLSearchParams {
  const next = new URLSearchParams();
  for (const key of DATE_PARAM_KEYS) {
    const value = current.get(key);
    if (value !== null) {
      next.set(key, value);
    }
  }
  return next;
}

/**
 * Builds the destination href for a dashboard view switch, preserving the shared
 * desired date and mapping it across view granularities.
 *
 * Clean source URLs stay clean. Date parameters are preserved while focused view
 * is active and mapped again when leaving focused view.
 */
export function buildDashboardViewSwitchHref(
  current: URLSearchParams,
  sourceViewMode: ViewMode,
  newViewMode: ViewMode,
  defaults: DashboardNavigationDefaults
): string {
  if (!hasDashboardDateParams(current)) {
    return buildDashboardViewHref(newViewMode);
  }

  const next =
    newViewMode === 'focused'
      ? copyDateParams(current)
      : buildDateStateParams(
          resolveDateState(current, sourceViewMode, defaults),
          newViewMode,
          defaults
        );

  return `/app/${newViewMode}?${next.toString()}`;
}

export function getLegacyViewModeRedirectHref(
  searchParams: URLSearchParams,
  defaults: DashboardNavigationDefaults
): string | null {
  const raw = searchParams.get('view-mode');
  if (raw != null && isViewMode(raw)) {
    return buildDashboardViewSwitchHref(searchParams, 'focused', raw, defaults);
  }
  return null;
}

// fallow-ignore-next-line complexity
function applyDashboardUrlUpdates(
  current: URLSearchParams,
  updates: DashboardUrlUpdates
): URLSearchParams {
  const next = new URLSearchParams(current.toString());

  next.delete('view-mode');

  if (updates.week !== undefined) {
    next.set('week', updates.week.toString());
  }

  if (updates.day !== undefined) {
    next.set('day', updates.day.toString());
  }

  if (updates.year !== undefined) {
    next.set('year', updates.year.toString());
  }

  if (updates.quarter !== undefined) {
    next.set('quarter', updates.quarter.toString());
  }

  if (updates.focusMode !== undefined) {
    next.set('focus-mode', updates.focusMode.toString());
  }

  return next;
}
