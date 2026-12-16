'use client';

import { useRouter, useSearchParams } from 'next/navigation';
import { useEffect, useMemo } from 'react';

import { useCurrentDateInfo } from '@/hooks/useCurrentDateTime';
import { useDeviceScreenInfo } from '@/hooks/useDeviceScreenInfo';
import {
  buildDashboardViewSwitchHref,
  getLegacyViewModeRedirectHref,
} from '@/lib/dashboard/dashboardUrlParams';

const DashboardRedirectPage = () => {
  const router = useRouter();
  const searchParams = useSearchParams();
  const { isMobile } = useDeviceScreenInfo();
  const currentDate = useCurrentDateInfo();

  const navigationDefaults = useMemo(
    () => ({
      year: currentDate.weekYear,
      quarter: currentDate.weekQuarter,
      week: currentDate.weekNumber,
      day: currentDate.weekday,
    }),
    [currentDate.weekYear, currentDate.weekQuarter, currentDate.weekNumber, currentDate.weekday]
  );

  useEffect(() => {
    const legacy = getLegacyViewModeRedirectHref(searchParams, navigationDefaults);
    if (legacy) {
      router.replace(legacy);
      return;
    }

    const defaultViewMode = isMobile ? 'focused' : 'quarterly';
    router.replace(
      buildDashboardViewSwitchHref(searchParams, 'focused', defaultViewMode, navigationDefaults)
    );
  }, [router, searchParams, isMobile, navigationDefaults]);

  return null;
};

export default DashboardRedirectPage;
