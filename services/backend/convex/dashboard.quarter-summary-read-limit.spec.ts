import type { SessionId } from 'convex-helpers/server/sessions';
import { convexTest as rawConvexTest, type TestConvex } from 'convex-test';
import { describe, expect, test } from 'vitest';

import { api } from './_generated/api';
import type { Id } from './_generated/dataModel';
import schema from './schema';
import { modules } from '../src/util/test';

const YEAR = 2026;
const QUARTER = 3;
/** ISO week numbers of Q3 2026, taken from a calendar, not from the code under test. */
const QUARTER_WEEKS = [27, 28, 29, 30, 31, 32, 33, 34, 35, 36, 37, 38, 39];

/** The reporter selected fifteen quarterly goals; the stack failed at index 14. */
const SELECTED_QUARTERLY_GOALS = 15;
/** Goal details size that mirrors a goal description with a few paragraphs. */
const GOAL_DETAILS = 'x'.repeat(2560);
/** Log content size that mirrors a weekly review with a few paragraphs. */
const LOG_CONTENT = 'x'.repeat(5 * 1024);
/** The Convex per-execution read limit named in the report. */
const BYTE_LIMIT = 16 * 1024 * 1024;

type TestConvexHarness = TestConvex<typeof schema>;

/**
 * Enforces the reported byte limit only. The document and index limits are
 * raised, so a failure reports the byte dimension named in the report.
 */
const createReadLimitedHarness = (): TestConvexHarness =>
  rawConvexTest({
    schema,
    modules,
    transactionLimits: {
      bytesRead: BYTE_LIMIT,
      databaseQueries: Number.MAX_SAFE_INTEGER,
      documentsRead: Number.MAX_SAFE_INTEGER,
    },
  });

/** Creates an anonymous user and returns its session and user id. */
async function loginAnon(
  t: TestConvexHarness
): Promise<{ sessionId: SessionId; userId: Id<'users'> }> {
  const sessionId = crypto.randomUUID() as SessionId;
  await t.mutation(api.auth.loginAnon, { sessionId });
  const userId = await t.run(async (ctx) => {
    const session = await ctx.db
      .query('sessions')
      .withIndex('by_sessionId', (q) => q.eq('sessionId', sessionId))
      .first();
    if (!session?.userId) throw new Error('session has no user');
    return session.userId;
  });
  return { sessionId, userId };
}

/**
 * Seeds the reporter's quarter shape: many quarterly goals, thirteen weeks of
 * weekly and daily goals, 2.5 KB goal details, and one 5 KB weekly log.
 *
 * The old code read this whole quarter once per selected goal. Fifteen goals
 * therefore read about 20.3 MB against the 16 MiB limit.
 */
async function seedQuarter(
  t: TestConvexHarness,
  args: { userId: Id<'users'>; initiativeCount?: number }
) {
  const { userId, initiativeCount = 0 } = args;

  return await t.run(async (ctx) => {
    const insertState = async (goalId: Id<'goals'>, weekNumber: number) => {
      await ctx.db.insert('goalStateByWeek', {
        userId,
        year: YEAR,
        quarter: QUARTER,
        goalId,
        weekNumber,
        isStarred: false,
        isPinned: false,
      });
    };

    const initiativeIds: Id<'initiatives'>[] = [];
    for (let index = 0; index < initiativeCount; index += 1) {
      initiativeIds.push(
        await ctx.db.insert('initiatives', {
          userId,
          title: `Initiative ${index}`,
          startDate: Date.UTC(YEAR, 6, 1),
        })
      );
    }

    const quarterlyGoalIds: Id<'goals'>[] = [];
    for (let index = 0; index < SELECTED_QUARTERLY_GOALS; index += 1) {
      const initiativeId =
        initiativeIds.length > 0 ? initiativeIds[index % initiativeIds.length] : undefined;

      const quarterlyGoalId = await ctx.db.insert('goals', {
        userId,
        year: YEAR,
        quarter: QUARTER,
        title: `Quarterly goal ${index}`,
        details: 'Quarterly details',
        inPath: '/',
        depth: 0,
        isComplete: false,
        ...(initiativeId !== undefined ? { initiativeId } : {}),
      });
      quarterlyGoalIds.push(quarterlyGoalId);

      for (const [weekIndex, weekNumber] of QUARTER_WEEKS.entries()) {
        await insertState(quarterlyGoalId, weekNumber);

        const weeklyGoalId = await ctx.db.insert('goals', {
          userId,
          year: YEAR,
          quarter: QUARTER,
          title: `Goal ${index} week ${weekNumber}`,
          details: GOAL_DETAILS,
          parentId: quarterlyGoalId,
          inPath: `/${quarterlyGoalId}`,
          depth: 1,
          isComplete: false,
        });
        await insertState(weeklyGoalId, weekNumber);

        const dailyGoalId = await ctx.db.insert('goals', {
          userId,
          year: YEAR,
          quarter: QUARTER,
          title: `Goal ${index} day ${weekNumber}`,
          details: GOAL_DETAILS,
          parentId: weeklyGoalId,
          inPath: `/${quarterlyGoalId}/${weeklyGoalId}`,
          depth: 2,
          isComplete: false,
        });
        await insertState(dailyGoalId, weekNumber);

        await ctx.db.insert('goalLogs', {
          userId,
          goalId: weeklyGoalId,
          rootGoalId: weeklyGoalId,
          logDate: Date.UTC(YEAR, 6, 1) + weekIndex * 7 * 24 * 3600 * 1000,
          content: LOG_CONTENT,
          createdAt: Date.UTC(YEAR, 6, 1),
        });
      }
    }

    return { quarterlyGoalIds, initiativeIds };
  });
}

/**
 * Regression evidence for the reported read-limit failure.
 *
 * Both tests below fail on the unfixed code with
 * `Read too much data in a single function execution (limit: 16777216 bytes)`
 * at `getWeekGoalsTree` through `buildQuarterlyGoalSummary`.
 */
describe('quarter summary read budget', () => {
  test('getQuarterSummary returns fifteen goals inside the 16 MiB read limit', async () => {
    const t = createReadLimitedHarness();
    const { sessionId, userId } = await loginAnon(t);
    const { quarterlyGoalIds } = await seedQuarter(t, { userId });

    const summary = await t.query(api.dashboard.getQuarterSummary, {
      sessionId,
      year: YEAR,
      quarter: QUARTER,
      selectedQuarterlyGoalIds: quarterlyGoalIds,
      includeAdhocGoals: false,
    });

    expect(summary.quarterlyGoals).toHaveLength(SELECTED_QUARTERLY_GOALS);
    expect(summary.weekRange).toEqual({ startWeek: 27, endWeek: 39 });
    for (const [index, goal] of summary.quarterlyGoals.entries()) {
      expect(goal.quarterlyGoal.title).toBe(`Quarterly goal ${index}`);
      expect(Object.keys(goal.weeklyGoalsByWeek)).toHaveLength(QUARTER_WEEKS.length);
      expect(goal.weeklyGoalsByWeek[QUARTER_WEEKS[0]]).toHaveLength(1);
      expect(goal.weeklyGoalsByWeek[QUARTER_WEEKS[0]][0].logs).toHaveLength(1);
      expect(goal.weeklyGoalsByWeek[QUARTER_WEEKS[0]][0].children).toHaveLength(1);
    }
  });

  test('getInitiativeQuarterSummary returns the same goals inside the 16 MiB read limit', async () => {
    const t = createReadLimitedHarness();
    const { sessionId, userId } = await loginAnon(t);
    const { quarterlyGoalIds, initiativeIds } = await seedQuarter(t, {
      userId,
      initiativeCount: 2,
    });

    const initiativeSummary = await t.query(api.dashboard.getInitiativeQuarterSummary, {
      sessionId,
      year: YEAR,
      quarter: QUARTER,
      selectedInitiativeIds: initiativeIds,
    });

    const flatSummary = await t.query(api.dashboard.getQuarterSummary, {
      sessionId,
      year: YEAR,
      quarter: QUARTER,
      selectedQuarterlyGoalIds: quarterlyGoalIds,
      includeAdhocGoals: false,
    });

    expect(initiativeSummary.initiatives).toHaveLength(2);
    const flatById = new Map(
      flatSummary.quarterlyGoals.map((goal) => [goal.quarterlyGoal._id, goal])
    );
    const seenGoalIds: Id<'goals'>[] = [];
    for (const item of initiativeSummary.initiatives) {
      for (const goal of item.quarterlyGoals) {
        expect(goal).toEqual(flatById.get(goal.quarterlyGoal._id));
        seenGoalIds.push(goal.quarterlyGoal._id);
      }
    }
    expect(seenGoalIds).toHaveLength(SELECTED_QUARTERLY_GOALS);
  });
});
