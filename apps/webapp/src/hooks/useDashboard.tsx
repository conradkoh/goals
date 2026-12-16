'use client';

import { usePathname, useRouter, useSearchParams } from 'next/navigation';
import type React from 'react';
import { createContext, useCallback, useContext, useMemo } from 'react';

import { useCurrentDateInfo } from './useCurrentDateTime';
import { useQuarterWeekInfo } from './useQuarterWeekInfo';

import type { ViewMode } from '@/components/molecules/focus/constants';
import { useDeviceScreenInfo } from '@/hooks/useDeviceScreenInfo';
import type { DayOfWeek } from '@/lib/constants';
import {
  buildDashboardEventHref,
  getViewModeFromPathname,
  resolveDashboardDate,
  type DashboardDateEvent,
  type DashboardUrlUpdates,
} from '@/lib/dashboard/dashboardUrlParams';
import type { Quarter } from '@/lib/date/iso-week';

export const useDashboard = () => {
  const val = useContext(DashboardContext);
  if (val === 'not-found') {
    throw new Error('DashboardProvider not found');
  }
  return val;
};

interface DashboardContextValue {
  // Current date values (raw from useCurrentDateInfo)
  currentDate: {
    year: number;
    weekYear: number;
    month: number;
    monthLong: string;
    day: number;
    weekdayLong: string;
    weekday: DayOfWeek;
    quarter: Quarter;
    weekQuarter: Quarter;
    weekNumber: number;
  };
  /** ISO week year for the current date (use this for week-based navigation) */
  currentYear: number;
  /** ISO week-based quarter for the current date (1-4, determined by week number) */
  currentQuarter: Quarter;
  currentWeekNumber: number;
  currentMonth: number;
  currentMonthName: string;
  currentDayOfMonth: number;
  currentDayName: string;

  // Selected values from URL (year is always ISO week year)
  selectedYear: number;
  selectedQuarter: Quarter;
  selectedWeek: number;
  selectedDayOfWeek: DayOfWeek;
  viewMode: ViewMode;
  isFocusModeEnabled: boolean;

  // URL update functions
  updateUrlParams: (params: DashboardUrlUpdates) => void;
  handleViewModeChange: (newViewMode: ViewMode) => void;
  handleYearQuarterChange: (year: number, quarter: Quarter) => void;
  handlePrevious: () => void;
  handleNext: () => void;
  toggleFocusMode: () => void;
}

const DashboardContext = createContext<DashboardContextValue | 'not-found'>('not-found');

export const DashboardProvider = ({ children }: { children: React.ReactNode }) => {
  const searchParams = useSearchParams();
  const router = useRouter();
  const pathname = usePathname();
  const { isMobile } = useDeviceScreenInfo();

  // Use reactive current date - already optimized to update daily
  const currentDate = useCurrentDateInfo();

  // Derive all date-related values from currentDate
  // Use ISO week year and week-based quarter for consistency across the app
  const currentYear = currentDate.weekYear; // ISO week year
  const currentQuarter = currentDate.weekQuarter; // Quarter determined by week number
  const currentMonth = currentDate.month;
  const currentMonthName = currentDate.monthLong;
  const currentDayOfMonth = currentDate.day;
  const currentDayName = currentDate.weekdayLong;

  // Get view mode from pathname or use default based on screen size
  const defaultViewMode: ViewMode = isMobile ? 'focused' : 'quarterly';
  const pathViewMode = getViewModeFromPathname(pathname);
  const viewMode = pathViewMode ?? defaultViewMode;

  const navigationDefaults = useMemo(
    () => ({
      year: currentYear,
      quarter: currentQuarter,
      week: currentDate.weekNumber,
      day: currentDate.weekday,
    }),
    [currentYear, currentQuarter, currentDate.weekNumber, currentDate.weekday]
  );

  // Resolve every selected value from the single canonical date state.
  const dateResolution = useMemo(
    () => resolveDashboardDate(searchParams, viewMode, navigationDefaults),
    [searchParams, viewMode, navigationDefaults]
  );
  const selectedYear = dateResolution.state.year;
  const selectedQuarter = dateResolution.state.quarter;
  const selectedWeek = dateResolution.state.week;
  const selectedDayOfWeek = dateResolution.state.day;

  // Get quarter week info
  const { currentWeekNumber } = useQuarterWeekInfo(selectedYear, selectedQuarter);

  // Single navigation path for every date event.
  const navigateDateEvent = useCallback(
    (event: DashboardDateEvent) => {
      const href = buildDashboardEventHref(searchParams, viewMode, event, navigationDefaults);
      router.replace(href, { scroll: false });
    },
    [router, searchParams, viewMode, navigationDefaults]
  );

  const updateUrlParams = useCallback(
    (params: DashboardUrlUpdates) => {
      navigateDateEvent({ type: 'update-params', updates: params });
    },
    [navigateDateEvent]
  );

  // Handle view mode changes — carry the shared desired date across views
  const handleViewModeChange = useCallback(
    (newViewMode: ViewMode) => {
      const href = buildDashboardEventHref(
        searchParams,
        viewMode,
        { type: 'view-mode', viewMode: newViewMode },
        navigationDefaults
      );
      const query = searchParams.toString();
      const currentHref = query ? `${pathname}?${query}` : pathname;
      if (href === currentHref) {
        return;
      }

      router.replace(href, { scroll: false });
    },
    [router, searchParams, viewMode, pathname, navigationDefaults]
  );

  // Handle year and quarter changes from the quarter jump dialog and selector.
  const handleYearQuarterChange = useCallback(
    (year: number, quarter: Quarter) => {
      navigateDateEvent({ type: 'select-quarter', year, quarter });
    },
    [navigateDateEvent]
  );

  // Handle previous navigation
  const handlePrevious = useCallback(() => {
    navigateDateEvent({ type: 'previous' });
  }, [navigateDateEvent]);

  // Handle next navigation
  const handleNext = useCallback(() => {
    navigateDateEvent({ type: 'next' });
  }, [navigateDateEvent]);

  // Handle toggle focus mode
  const toggleFocusMode = useCallback(() => {
    navigateDateEvent({
      type: 'focus-mode',
      enabled: !(searchParams.get('focus-mode') === 'true'),
    });
  }, [navigateDateEvent, searchParams]);

  const value = useMemo(
    () => ({
      // Current date values
      currentDate: currentDate,
      currentYear,
      currentQuarter,
      currentWeekNumber,
      currentMonth,
      currentMonthName,
      currentDayOfMonth,
      currentDayName,

      // Selected values from URL (year is always ISO week year)
      selectedYear,
      selectedQuarter,
      selectedWeek,
      selectedDayOfWeek,
      viewMode,
      isFocusModeEnabled: searchParams.get('focus-mode') === 'true',

      // URL update functions
      updateUrlParams,
      handleViewModeChange,
      handleYearQuarterChange,
      handlePrevious,
      handleNext,
      toggleFocusMode,
    }),
    [
      currentDate,
      currentYear,
      currentQuarter,
      currentWeekNumber,
      currentMonth,
      currentMonthName,
      currentDayOfMonth,
      currentDayName,
      selectedYear,
      selectedQuarter,
      selectedWeek,
      selectedDayOfWeek,
      viewMode,
      searchParams,
      updateUrlParams,
      handleViewModeChange,
      handleYearQuarterChange,
      handlePrevious,
      handleNext,
      toggleFocusMode,
    ]
  );

  return <DashboardContext.Provider value={value}>{children}</DashboardContext.Provider>;
};
