import { render, screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';

import { QuarterJumpDialog } from './QuarterJumpDialog';

import { DashboardProvider, useDashboard } from '@/hooks/useDashboard';
import type { Quarter } from '@/lib/date/iso-week';

const navigationMocks = vi.hoisted(() => ({
  replace: vi.fn(),
  pathname: '/app/weekly',
  searchParams: new URLSearchParams('year=2025&week=10'),
}));

vi.mock('next/navigation', () => ({
  useRouter: () => ({ replace: navigationMocks.replace }),
  usePathname: () => navigationMocks.pathname,
  useSearchParams: () => navigationMocks.searchParams,
}));

beforeAll(() => {
  Element.prototype.scrollIntoView = vi.fn();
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
  vi.setSystemTime(new Date('2027-01-01T12:00:00'));
  navigationMocks.replace.mockClear();
});

afterEach(() => {
  vi.useRealTimers();
});

function renderDialog(selectedYear = 2026, selectedQuarter: Quarter = 4) {
  const onQuarterSelect = vi.fn();
  const onOpenChange = vi.fn();
  render(
    <QuarterJumpDialog
      open
      onOpenChange={onOpenChange}
      selectedYear={selectedYear}
      selectedQuarter={selectedQuarter}
      onQuarterSelect={onQuarterSelect}
    />
  );
  return { onQuarterSelect, onOpenChange };
}

function getQuickJumpOptions() {
  const group = screen.getByText('Quick Jump').closest('[data-slot="command-group"]');
  if (!group) {
    throw new Error('Quick Jump group not found');
  }
  return within(group as HTMLElement).getAllByRole('option');
}

function DashboardQuarterJumpHarness() {
  const { selectedYear, selectedQuarter, handleYearQuarterChange } = useDashboard();
  return (
    <QuarterJumpDialog
      open
      onOpenChange={vi.fn()}
      selectedYear={selectedYear}
      selectedQuarter={selectedQuarter}
      onQuarterSelect={handleYearQuarterChange}
    />
  );
}

describe('QuarterJumpDialog on a boundary date', () => {
  it('uses the ISO week year and week-based quarter for the current option', () => {
    renderDialog();

    const options = getQuickJumpOptions();

    expect(options[0]).toHaveTextContent('Q4 2026');
    expect(options[0]).toHaveTextContent('(current)');
    expect(options[1]).toHaveTextContent('Q1 2027');
    expect(options[1]).not.toHaveTextContent('(current)');
    expect(options[2]).toHaveTextContent('Q3 2026');

    const thisYearGroup = screen.getByText('This Year').closest('[data-slot="command-group"]');
    if (!thisYearGroup) {
      throw new Error('This Year group not found');
    }
    const thisYearOptions = within(thisYearGroup as HTMLElement).getAllByRole('option');
    expect(thisYearOptions[0]).toHaveTextContent('Q1 2026');
    expect(thisYearOptions[3]).toHaveTextContent('Q4 2026');
  });

  it('passes the ISO week year and week-based quarter when the current option is selected', async () => {
    const user = userEvent.setup();
    const { onQuarterSelect, onOpenChange } = renderDialog();

    await user.click(getQuickJumpOptions()[0]);

    expect(onQuarterSelect).toHaveBeenCalledWith(2026, 4);
    expect(onOpenChange).toHaveBeenCalledWith(false);
  });

  it('keeps the shared dashboard date in the current week and quarter when selected', async () => {
    const user = userEvent.setup();
    render(
      <DashboardProvider>
        <DashboardQuarterJumpHarness />
      </DashboardProvider>
    );

    await user.click(getQuickJumpOptions()[0]);

    expect(navigationMocks.replace).toHaveBeenCalledWith('/app/weekly?year=2026&week=53', {
      scroll: false,
    });
  });
});
