import type { FlagSpec, ParsedArgs } from '../args.js';
import { booleanFlag, parseFlags, usageFailure } from '../args.js';
import { callAsIdentity, callAsIdentityWithLabel } from '../auth/select.js';
import type { CommandContext } from '../deps.js';
import { toJson } from '../output.js';
import { intFlag, omitUndefined, optionalText, requiredInt, scopeFlag } from './goal-flags.js';
import { formatGoalDetail, formatGoalTable, truncationNote } from './goal-format.js';
import { writeBoundedList } from './list-output.js';
import type { CliGoalDetail, CliGoalListArgs, CliScope } from '../vendor/cli-contract/index.js';

const LIST_HINT = 'goals goal list --help';
const GET_HINT = 'goals goal get --help';

const LIST_FLAGS: FlagSpec = {
  scope: { type: 'string' },
  year: { type: 'string' },
  quarter: { type: 'string' },
  week: { type: 'string' },
  initiative: { type: 'string' },
  limit: { type: 'string' },
  json: { type: 'boolean' },
  as: { type: 'string' },
};

const GET_FLAGS: FlagSpec = {
  json: { type: 'boolean' },
  as: { type: 'string' },
};

const ONE_ID = { min: 1, max: 1, name: '<id>' } as const;

interface ListPeriod {
  year: number;
  quarter?: number;
  week?: number;
}

/** Rejects a flag the scope does not accept; the value itself is still range-checked. */
function rejectFlag(parsed: ParsedArgs, name: 'week' | 'quarter', message: string): void {
  if (intFlag(parsed, name, LIST_HINT) !== undefined) throw usageFailure(message, LIST_HINT);
}

function quarterlyPeriod(parsed: ParsedArgs): ListPeriod {
  const year = requiredInt(parsed, 'year', 'for quarterly goals', LIST_HINT);
  const quarter = requiredInt(parsed, 'quarter', 'for quarterly goals', LIST_HINT);
  rejectFlag(parsed, 'week', '--week is not supported for quarterly goals');
  return { year, quarter };
}

function adhocPeriod(parsed: ParsedArgs): ListPeriod {
  const year = requiredInt(parsed, 'year', 'for adhoc goals', LIST_HINT);
  rejectFlag(parsed, 'quarter', '--quarter is not supported for adhoc goals');
  return { year, week: intFlag(parsed, 'week', LIST_HINT) };
}

function weekPeriod(parsed: ParsedArgs): ListPeriod {
  return {
    year: requiredInt(parsed, 'year', 'for weekly and daily goals', LIST_HINT),
    quarter: requiredInt(parsed, 'quarter', 'for weekly and daily goals', LIST_HINT),
    week: requiredInt(parsed, 'week', 'for weekly and daily goals', LIST_HINT),
  };
}

/** `--year` plus the per-scope quarter/week rules from `goalRead.ts`; runs before any I/O. */
function listPeriod(parsed: ParsedArgs, scope: CliScope): ListPeriod {
  if (scope === 'quarterly') return quarterlyPeriod(parsed);
  if (scope === 'adhoc') return adhocPeriod(parsed);
  return weekPeriod(parsed);
}

function writeTruncation(ctx: CommandContext, truncated: boolean, shown: number): void {
  if (truncated) ctx.deps.stderr.write(truncationNote('goals', shown));
}

/**
 * With `--initiative`, the gateway filters weekly and daily goals by year and quarter only, so
 * `--week` is not applied to them. Adhoc goals still honour `--week` under `--initiative`.
 */
function weekIgnoredByInitiative(
  scope: CliScope,
  period: ListPeriod,
  initiativeId: string | undefined
): boolean {
  return initiativeId !== undefined && period.week !== undefined && scope !== 'adhoc';
}

/** The year, quarter and week (only when the gateway applies it) that a note names. */
function periodParts(period: ListPeriod, weekApplied: boolean): string[] {
  const parts = [`year ${period.year}`];
  if (period.quarter !== undefined) parts.push(`Q${period.quarter}`);
  if (period.week !== undefined && weekApplied) parts.push(`week ${period.week}`);
  return parts;
}

/**
 * The stderr line for an empty list. It names the scope, the filters, and the identity that was
 * read, then asks the reader to verify those before reporting that no goals exist. When the
 * gateway ignored `--week` under `--initiative`, the note says so rather than naming a week it did
 * not use.
 */
function emptyListNote(
  scope: CliScope,
  period: ListPeriod,
  label: string,
  initiativeId?: string
): string {
  const weekIgnored = weekIgnoredByInitiative(scope, period, initiativeId);
  const filters = periodParts(period, !weekIgnored);
  if (initiativeId !== undefined) filters.push(`initiative ${initiativeId}`);
  const ignored = weekIgnored
    ? ` --week ${period.week} was not applied because --initiative filters by year and quarter only.`
    : '';
  return `No ${scope} goals matched ${filters.join(', ')} under identity '${label}'.${ignored} An empty result means no goals matched these filters; verify the intended period and identity before reporting no goals, and run \`goals auth status --as=${label}\`.\n`;
}

/** `goals goal list` — a bounded list of goals in one scope. */
export async function runGoalList(args: readonly string[], ctx: CommandContext): Promise<void> {
  const parsed = parseFlags(args, LIST_FLAGS, LIST_HINT);
  const scope = scopeFlag(parsed, LIST_HINT, 'quarterly');
  const period = listPeriod(parsed, scope);
  const initiativeId = optionalText(parsed, 'initiative', LIST_HINT);
  const request = omitUndefined<CliGoalListArgs>({
    scope,
    ...period,
    initiativeId,
    limit: intFlag(parsed, 'limit', LIST_HINT),
  });
  const { result, label } = await callAsIdentityWithLabel(ctx, parsed, 'goal.list', request);

  writeTruncation(ctx, result.truncated, result.items.length);
  if (result.items.length === 0) {
    ctx.deps.stderr.write(emptyListNote(scope, period, label, initiativeId));
  }
  writeBoundedList(ctx, parsed, result, 'No goals found.\n', formatGoalTable);
}

/** `goals goal get` — one goal with parent, children, details and due date. */
export async function runGoalGet(args: readonly string[], ctx: CommandContext): Promise<void> {
  const parsed = parseFlags(args, GET_FLAGS, GET_HINT, ONE_ID);
  const [id = ''] = parsed.positionals;
  const detail: CliGoalDetail = await callAsIdentity(ctx, parsed, 'goal.get', { id });
  ctx.deps.stdout.write(booleanFlag(parsed, 'json') ? toJson(detail) : formatGoalDetail(detail));
}
