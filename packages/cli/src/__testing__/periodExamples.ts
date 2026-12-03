/**
 * The ISO-week boundary example. On 2027-01-01 the calendar year is 2027, but `date +%G` prints
 * 2026 and `date +%V` prints 53, so the current period is 2026 Q4 week 53. Pinned by the goal
 * list help and the skill reference; the parser check must accept it.
 */
export const ISO_BOUNDARY_COMMAND =
  'goals goal list --scope weekly --year 2026 --quarter 4 --week 53';

/**
 * Values the parser check substitutes for the `<year>`, `<quarter>` and `<week>` placeholders the
 * skill reference uses for the current period. The reader derives the real values; these only
 * need to be valid integers.
 */
const PERIOD_VALUES = { year: '2026', quarter: '4', week: '49' } as const;

/** A command line with every period placeholder replaced by a valid value, for the parser check. */
export function fillPeriodPlaceholders(commandLine: string): string {
  return commandLine
    .replaceAll('<year>', PERIOD_VALUES.year)
    .replaceAll('<quarter>', PERIOD_VALUES.quarter)
    .replaceAll('<week>', PERIOD_VALUES.week);
}
