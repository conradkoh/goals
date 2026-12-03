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

/**
 * Replaces each period placeholder only where it is the value of its own flag, written as
 * `--year <year>` or `--year=<year>`. A placeholder under any other flag, such as `--week <quarter>`,
 * stays in the command, so the parser rejects it rather than accepting a value the skill never gave.
 */
export function fillPeriodPlaceholders(commandLine: string): string {
  let filled = commandLine;
  for (const [name, value] of Object.entries(PERIOD_VALUES)) {
    const placeholderAfterOwnFlag = new RegExp(`((?:^|\\s)--${name}(?:=|\\s+))<${name}>`, 'g');
    filled = filled.replace(placeholderAfterOwnFlag, (_match, flagPrefix: string) => {
      return `${flagPrefix}${value}`;
    });
  }
  return filled;
}
