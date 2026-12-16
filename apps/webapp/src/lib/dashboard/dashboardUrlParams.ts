import type { ViewMode } from '@/components/molecules/focus/constants';
import { DayOfWeek } from '@/lib/constants';
import { type Quarter, getQuarterFromWeek, getWeeksInYear, isQuarter } from '@/lib/date/iso-week';

const VIEW_MODES: readonly ViewMode[] = ['daily', 'weekly', 'quarterly', 'focused'];
const DATE_PARAM_KEYS = ['year', 'quarter', 'week', 'day'] as const;
const FIRST_WEEK_BY_QUARTER: Record<Quarter, number> = {
  1: 1,
  2: 14,
  3: 27,
  4: 40,
};
const PREVIOUS_QUARTER: Record<Quarter, Quarter> = { 1: 4, 2: 1, 3: 2, 4: 3 };
const NEXT_QUARTER: Record<Quarter, Quarter> = { 1: 2, 2: 3, 3: 4, 4: 1 };
const QUARTER_YEAR_DELTA: Record<'previous' | 'next', Record<Quarter, -1 | 0 | 1>> = {
  previous: { 1: -1, 2: 0, 3: 0, 4: 0 },
  next: { 1: 0, 2: 0, 3: 0, 4: 1 },
};

export interface DashboardNavigationDefaults {
  year: number;
  quarter: Quarter;
  week: number;
  day: DayOfWeek;
}

export interface DashboardUrlUpdates {
  week?: number;
  day?: DayOfWeek;
  year?: number;
  quarter?: Quarter;
  focusMode?: boolean;
}

/**
 * Canonical shared dashboard date. Every field is present and consistent:
 * `quarter` always matches `week` through the week-based quarter rules.
 */
export interface DashboardDateState {
  year: number;
  quarter: Quarter;
  week: number;
  day: DayOfWeek;
  /** True when the date includes an explicit weekday that weekly URLs keep. */
  explicitDay: boolean;
}

type DashboardDateKind = 'quarter' | 'weeks';

export interface DashboardDateResolution {
  state: DashboardDateState;
  kind: DashboardDateKind;
  /** True when the source URL has at least one date parameter. */
  hasDateParams: boolean;
  /** Raw date parameters kept unchanged when focused view passes the date through. */
  rawDateParams: URLSearchParams;
}

/**
 * Events that change the shared dashboard date or navigate between dashboard views.
 * Every date transition resolves, updates, and serializes through this union.
 */
export type DashboardDateEvent =
  | { type: 'view-mode'; viewMode: ViewMode }
  | { type: 'update-params'; updates: DashboardUrlUpdates }
  | { type: 'select-quarter'; year: number; quarter: Quarter }
  | { type: 'previous' }
  | { type: 'next' }
  | { type: 'focus-mode'; enabled: boolean };

export function isViewMode(value: string): value is ViewMode {
  return (VIEW_MODES as readonly string[]).includes(value);
}

export function getViewModeFromPathname(pathname: string): ViewMode | null {
  const match = pathname.match(/^\/app\/(daily|weekly|quarterly|focused)(?:\/|$)/);
  if (match && isViewMode(match[1])) {
    return match[1];
  }
  return null;
}

// fallow-ignore-next-line unused-export
export function buildDashboardViewHref(viewMode: ViewMode): string {
  return `/app/${viewMode}`;
}

function parsePositiveInt(value: string | null): number | undefined {
  if (value === null) {
    return undefined;
  }

  if (!/^\d{1,15}$/.test(value)) {
    return undefined;
  }

  const parsed = Number.parseInt(value, 10);
  if (parsed < 1) {
    return undefined;
  }

  return parsed;
}

function parseQuarter(value: string | null): Quarter | undefined {
  const parsed = parsePositiveInt(value);
  return isQuarter(parsed) ? parsed : undefined;
}

function isDayOfWeek(value: number | undefined): value is DayOfWeek {
  return value !== undefined && value >= DayOfWeek.MONDAY && value <= DayOfWeek.SUNDAY;
}

function parseDay(value: string | null): DayOfWeek | undefined {
  const parsed = parsePositiveInt(value);
  return isDayOfWeek(parsed) ? parsed : undefined;
}

function offsetDay(day: DayOfWeek, delta: -1 | 1): DayOfWeek {
  const next = day + delta;
  return isDayOfWeek(next) ? next : day;
}

function hasDashboardDateParams(searchParams: URLSearchParams): boolean {
  return DATE_PARAM_KEYS.some((key) => searchParams.has(key));
}

interface ParsedDateParams {
  year: number;
  week?: number;
  day?: DayOfWeek;
  quarter?: Quarter;
}

function parseDateParams(
  current: URLSearchParams,
  defaults: DashboardNavigationDefaults
): ParsedDateParams {
  return {
    year: parsePositiveInt(current.get('year')) ?? defaults.year,
    week: parsePositiveInt(current.get('week')),
    day: parseDay(current.get('day')),
    quarter: parseQuarter(current.get('quarter')),
  };
}

function resolveWeekFromQuarter(
  year: number,
  quarter: Quarter,
  defaults: DashboardNavigationDefaults
): number {
  if (year === defaults.year && quarter === defaults.quarter) {
    return defaults.week;
  }

  return FIRST_WEEK_BY_QUARTER[quarter];
}

function buildQuarterSelectionState(
  year: number,
  quarter: Quarter,
  defaults: DashboardNavigationDefaults
): DashboardDateState {
  return {
    year,
    quarter,
    week: resolveWeekFromQuarter(year, quarter, defaults),
    day: defaults.day,
    explicitDay: false,
  };
}

function resolveQuarterResolution(
  parsed: ParsedDateParams,
  quarter: Quarter,
  defaults: DashboardNavigationDefaults,
  hasDateParams: boolean,
  rawDateParams: URLSearchParams
): DashboardDateResolution {
  return {
    kind: 'quarter',
    hasDateParams,
    rawDateParams,
    state: buildQuarterSelectionState(parsed.year, quarter, defaults),
  };
}

// fallow-ignore-next-line complexity
export function resolveDashboardDate(
  current: URLSearchParams,
  viewMode: ViewMode,
  defaults: DashboardNavigationDefaults
): DashboardDateResolution {
  const parsed = parseDateParams(current, defaults);
  const hasDateParams = hasDashboardDateParams(current);
  const rawDateParams = copyDateParams(current);

  if (viewMode === 'quarterly') {
    return resolveQuarterResolution(
      parsed,
      parsed.quarter ?? defaults.quarter,
      defaults,
      hasDateParams,
      rawDateParams
    );
  }

  if (viewMode === 'focused' && parsed.quarter !== undefined && parsed.week === undefined) {
    return resolveQuarterResolution(parsed, parsed.quarter, defaults, hasDateParams, rawDateParams);
  }

  const week = parsed.week ?? defaults.week;
  return {
    kind: 'weeks',
    hasDateParams,
    rawDateParams,
    state: {
      year: parsed.year,
      quarter: getQuarterFromWeek(week),
      week,
      day: parsed.day ?? defaults.day,
      explicitDay: parsed.day !== undefined,
    },
  };
}

function buildDateStateParams(state: DashboardDateState): URLSearchParams {
  const next = new URLSearchParams();
  next.set('year', state.year.toString());
  next.set('quarter', state.quarter.toString());
  return next;
}

function buildWeekParams(state: DashboardDateState, viewMode: ViewMode): URLSearchParams {
  const next = new URLSearchParams();
  next.set('year', state.year.toString());
  next.set('week', state.week.toString());

  if (state.explicitDay) {
    next.set('day', state.day.toString());
  } else if (viewMode === 'daily') {
    next.set('day', state.day.toString());
  }

  return next;
}

function serializeDateState(
  state: DashboardDateState,
  viewMode: ViewMode,
  kind: DashboardDateKind
): URLSearchParams {
  if (viewMode === 'quarterly') {
    return buildDateStateParams(state);
  }

  if (viewMode === 'focused' && kind === 'quarter') {
    return buildDateStateParams(state);
  }

  return buildWeekParams(state, viewMode);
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

function copyNonDateParams(current: URLSearchParams): URLSearchParams {
  const next = new URLSearchParams();
  current.forEach((value, key) => {
    if (key === 'view-mode' || (DATE_PARAM_KEYS as readonly string[]).includes(key)) {
      return;
    }
    next.set(key, value);
  });
  return next;
}

function mergeParams(dateParams: URLSearchParams, extraParams: URLSearchParams): URLSearchParams {
  const next = new URLSearchParams();
  dateParams.forEach((value, key) => next.set(key, value));
  extraParams.forEach((value, key) => next.set(key, value));
  return next;
}

type DashboardDateChangeEvent = Exclude<
  DashboardDateEvent,
  { type: 'view-mode' } | { type: 'focus-mode' }
>;

type DashboardDateUpdate = { state: DashboardDateState; kind: DashboardDateKind };

function buildWeeksUpdate(
  year: number,
  week: number,
  day: DayOfWeek,
  explicitDay: boolean
): DashboardDateUpdate {
  return {
    kind: 'weeks',
    state: {
      year,
      quarter: getQuarterFromWeek(week),
      week,
      day,
      explicitDay,
    },
  };
}

// fallow-ignore-next-line complexity
function applyUrlUpdates(
  current: DashboardDateState,
  kind: DashboardDateKind,
  updates: DashboardUrlUpdates,
  defaults: DashboardNavigationDefaults
): DashboardDateUpdate {
  if (updates.week !== undefined) {
    const year = updates.year ?? current.year;
    if (updates.day !== undefined) {
      return buildWeeksUpdate(year, updates.week, updates.day, true);
    }
    return buildWeeksUpdate(year, updates.week, current.day, current.explicitDay);
  }

  if (updates.day !== undefined) {
    return {
      kind: 'weeks',
      state: {
        year: updates.year ?? current.year,
        quarter: current.quarter,
        week: current.week,
        day: updates.day,
        explicitDay: true,
      },
    };
  }

  if (updates.quarter !== undefined) {
    return {
      kind: 'quarter',
      state: buildQuarterSelectionState(updates.year ?? current.year, updates.quarter, defaults),
    };
  }

  if (updates.year !== undefined) {
    return {
      kind,
      state: {
        ...current,
        year: updates.year,
        quarter: getQuarterFromWeek(current.week),
      },
    };
  }

  return { kind, state: current };
}

function applyDateEvent(
  resolution: DashboardDateResolution,
  event: DashboardDateChangeEvent,
  viewMode: ViewMode,
  defaults: DashboardNavigationDefaults
): DashboardDateUpdate {
  const current = resolution.state;

  if (event.type === 'select-quarter') {
    return {
      kind: 'quarter',
      state: buildQuarterSelectionState(event.year, event.quarter, defaults),
    };
  }

  if (event.type === 'previous' || event.type === 'next') {
    return navigateDate(current, resolution.kind, event.type, viewMode, defaults);
  }

  return applyUrlUpdates(current, resolution.kind, event.updates, defaults);
}

function stepWeek(
  year: number,
  week: number,
  direction: 'previous' | 'next'
): { year: number; week: number } {
  if (direction === 'previous') {
    if (week > 1) {
      return { year, week: week - 1 };
    }
    const previousYear = year - 1;
    return { year: previousYear, week: getWeeksInYear(previousYear) };
  }

  if (week < getWeeksInYear(year)) {
    return { year, week: week + 1 };
  }
  return { year: year + 1, week: 1 };
}

function navigateQuarter(
  current: DashboardDateState,
  direction: 'previous' | 'next',
  defaults: DashboardNavigationDefaults
): DashboardDateUpdate {
  const quarter =
    direction === 'previous' ? PREVIOUS_QUARTER[current.quarter] : NEXT_QUARTER[current.quarter];
  const year = current.year + QUARTER_YEAR_DELTA[direction][current.quarter];

  return {
    kind: 'quarter',
    state: buildQuarterSelectionState(year, quarter, defaults),
  };
}

function usesQuarterNavigation(kind: DashboardDateKind, viewMode: ViewMode): boolean {
  return viewMode === 'quarterly' || (viewMode === 'focused' && kind === 'quarter');
}

function navigateDate(
  current: DashboardDateState,
  kind: DashboardDateKind,
  direction: 'previous' | 'next',
  viewMode: ViewMode,
  defaults: DashboardNavigationDefaults
): DashboardDateUpdate {
  if (usesQuarterNavigation(kind, viewMode)) {
    return navigateQuarter(current, direction, defaults);
  }

  if (viewMode === 'daily') {
    return navigateDay(current, direction);
  }

  const { year, week } = stepWeek(current.year, current.week, direction);
  return buildWeeksUpdate(year, week, current.day, current.explicitDay);
}

function navigateDay(
  current: DashboardDateState,
  direction: 'previous' | 'next'
): DashboardDateUpdate {
  if (direction === 'previous') {
    if (current.day !== DayOfWeek.MONDAY) {
      return buildWeeksUpdate(current.year, current.week, offsetDay(current.day, -1), true);
    }
    const { year, week } = stepWeek(current.year, current.week, 'previous');
    return buildWeeksUpdate(year, week, DayOfWeek.SUNDAY, true);
  }

  if (current.day !== DayOfWeek.SUNDAY) {
    return buildWeeksUpdate(current.year, current.week, offsetDay(current.day, 1), true);
  }
  const { year, week } = stepWeek(current.year, current.week, 'next');
  return buildWeeksUpdate(year, week, DayOfWeek.MONDAY, true);
}

function buildEventPath(viewMode: ViewMode, params: URLSearchParams): string {
  const qs = params.toString();
  return qs ? `/app/${viewMode}?${qs}` : `/app/${viewMode}`;
}

function buildPreservedDateParams(
  resolution: DashboardDateResolution,
  viewMode: ViewMode
): URLSearchParams {
  if (viewMode === 'focused') {
    return resolution.rawDateParams;
  }
  if (!resolution.hasDateParams) {
    return new URLSearchParams();
  }
  return serializeDateState(resolution.state, viewMode, resolution.kind);
}

function buildViewModeHref(resolution: DashboardDateResolution, targetViewMode: ViewMode): string {
  if (!resolution.hasDateParams) {
    return buildDashboardViewHref(targetViewMode);
  }

  const dateParams =
    targetViewMode === 'focused'
      ? resolution.rawDateParams
      : serializeDateState(resolution.state, targetViewMode, resolution.kind);
  return buildEventPath(targetViewMode, dateParams);
}

function buildFocusModeHref(
  resolution: DashboardDateResolution,
  current: URLSearchParams,
  viewMode: ViewMode,
  enabled: boolean
): string {
  const extraParams = copyNonDateParams(current);
  extraParams.set('focus-mode', enabled.toString());
  const dateParams = buildPreservedDateParams(resolution, viewMode);
  return buildEventPath(viewMode, mergeParams(dateParams, extraParams));
}

// fallow-ignore-next-line complexity
function buildUpdateParamsHref(
  resolution: DashboardDateResolution,
  current: URLSearchParams,
  viewMode: ViewMode,
  updates: DashboardUrlUpdates,
  defaults: DashboardNavigationDefaults
): string {
  const extraParams = copyNonDateParams(current);
  if (updates.focusMode !== undefined) {
    extraParams.set('focus-mode', updates.focusMode.toString());
  }

  const hasDateUpdate =
    updates.year !== undefined ||
    updates.week !== undefined ||
    updates.day !== undefined ||
    updates.quarter !== undefined;

  if (!hasDateUpdate) {
    const dateParams = buildPreservedDateParams(resolution, viewMode);
    return buildEventPath(viewMode, mergeParams(dateParams, extraParams));
  }

  const next = applyDateEvent(resolution, { type: 'update-params', updates }, viewMode, defaults);
  const dateParams = serializeDateState(next.state, viewMode, next.kind);
  return buildEventPath(viewMode, mergeParams(dateParams, extraParams));
}

function buildDateEventHref(
  resolution: DashboardDateResolution,
  current: URLSearchParams,
  event: DashboardDateChangeEvent,
  viewMode: ViewMode,
  defaults: DashboardNavigationDefaults
): string {
  const next = applyDateEvent(resolution, event, viewMode, defaults);
  const dateParams = serializeDateState(next.state, viewMode, next.kind);
  const extraParams = copyNonDateParams(current);
  return buildEventPath(viewMode, mergeParams(dateParams, extraParams));
}

/**
 * Resolves the current URL date, applies one dashboard date event, and builds
 * the destination href. This is the single stateful date layer for every event.
 */
export function buildDashboardEventHref(
  current: URLSearchParams,
  viewMode: ViewMode,
  event: DashboardDateEvent,
  defaults: DashboardNavigationDefaults
): string {
  const resolution = resolveDashboardDate(current, viewMode, defaults);

  if (event.type === 'view-mode') {
    return buildViewModeHref(resolution, event.viewMode);
  }

  if (event.type === 'focus-mode') {
    return buildFocusModeHref(resolution, current, viewMode, event.enabled);
  }

  if (event.type === 'update-params') {
    return buildUpdateParamsHref(resolution, current, viewMode, event.updates, defaults);
  }

  return buildDateEventHref(resolution, current, event, viewMode, defaults);
}

export function buildDashboardHref(
  viewMode: ViewMode,
  current: URLSearchParams,
  updates: DashboardUrlUpdates,
  defaults: DashboardNavigationDefaults
): string {
  return buildDashboardEventHref(current, viewMode, { type: 'update-params', updates }, defaults);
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
  return buildDashboardEventHref(
    current,
    sourceViewMode,
    { type: 'view-mode', viewMode: newViewMode },
    defaults
  );
}

export function getLegacyViewModeRedirectHref(
  searchParams: URLSearchParams,
  defaults: DashboardNavigationDefaults
): string | null {
  const raw = searchParams.get('view-mode');
  if (raw != null && isViewMode(raw)) {
    // Legacy URLs can carry stale target-view parameters, so infer the date
    // state from the preserved parameters like focused view does.
    return buildDashboardViewSwitchHref(searchParams, 'focused', raw, defaults);
  }
  return null;
}
