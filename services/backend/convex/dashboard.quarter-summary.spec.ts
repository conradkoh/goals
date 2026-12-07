import type { SessionId } from 'convex-helpers/server/sessions';
import { convexTest as rawConvexTest, type TestConvex } from 'convex-test';
import { describe, expect, test } from 'vitest';

import { api } from './_generated/api';
import type { Id } from './_generated/dataModel';
import schema from './schema';
import type { MultipleQuarterlyGoalsSummary } from '../src/usecase/getWeekDetails';
import { modules } from '../src/util/test';

const YEAR = 2026;
const QUARTER = 3;
/** ISO week numbers of Q3 2026, taken from a calendar, not from the code under test. */
const QUARTER_WEEKS = [27, 28, 29, 30, 31, 32, 33, 34, 35, 36, 37, 38, 39];

/** Uses the concrete generated schema so session index lookups keep their fields. */
type TestConvexHarness = TestConvex<typeof schema>;

/** Builds the same harness as the project's `convexTest(schema)` helper. */
const createConvex = () => rawConvexTest(schema, modules);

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
 * Seeds one quarterly goal with a weekly and a daily goal in weeks 27 and 28,
 * and one log on the quarterly goal, the first weekly goal and the first daily
 * goal. Weeks 29 to 39 have no state row, so they must not appear.
 */
async function seedContractQuarter(t: TestConvexHarness, userId: Id<'users'>) {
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

    const quarterlyGoalId = await ctx.db.insert('goals', {
      userId,
      year: YEAR,
      quarter: QUARTER,
      title: 'Ship quarterly summary',
      details: 'Quarterly details',
      inPath: '/',
      depth: 0,
      isComplete: false,
    });

    const weeklyGoalIds: Id<'goals'>[] = [];
    const dailyGoalIds: Id<'goals'>[] = [];
    for (const weekNumber of [QUARTER_WEEKS[0], QUARTER_WEEKS[1]]) {
      await insertState(quarterlyGoalId, weekNumber);

      const weeklyGoalId = await ctx.db.insert('goals', {
        userId,
        year: YEAR,
        quarter: QUARTER,
        title: `Week ${weekNumber} goal`,
        details: 'Weekly details',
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
        title: `Day ${weekNumber} goal`,
        details: 'Daily details',
        parentId: weeklyGoalId,
        inPath: `/${quarterlyGoalId}/${weeklyGoalId}`,
        depth: 2,
        isComplete: false,
      });
      await insertState(dailyGoalId, weekNumber);

      weeklyGoalIds.push(weeklyGoalId);
      dailyGoalIds.push(dailyGoalId);
    }

    await ctx.db.insert('goalLogs', {
      userId,
      goalId: quarterlyGoalId,
      rootGoalId: quarterlyGoalId,
      logDate: Date.UTC(2026, 6, 1),
      content: 'Quarterly kickoff',
      createdAt: Date.UTC(2026, 6, 1),
    });
    await ctx.db.insert('goalLogs', {
      userId,
      goalId: weeklyGoalIds[0],
      rootGoalId: weeklyGoalIds[0],
      logDate: Date.UTC(2026, 6, 3),
      content: 'Week 27 review',
      createdAt: Date.UTC(2026, 6, 3),
    });
    await ctx.db.insert('goalLogs', {
      userId,
      goalId: dailyGoalIds[0],
      rootGoalId: dailyGoalIds[0],
      logDate: Date.UTC(2026, 6, 4),
      content: 'Day 27 note',
      createdAt: Date.UTC(2026, 6, 4),
    });

    return { quarterlyGoalId, weeklyGoalIds, dailyGoalIds };
  });
}

/** Seeds two weekly adhoc goals: one owned domain, one uncategorized. */
async function seedAdhocGoals(t: TestConvexHarness, userId: Id<'users'>) {
  return await t.run(async (ctx) => {
    const domainId = await ctx.db.insert('domains', { userId, name: 'Health' });
    const healthGoalId = await ctx.db.insert('goals', {
      userId,
      year: YEAR,
      quarter: QUARTER,
      title: 'Run 5k',
      domainId,
      adhoc: { weekNumber: QUARTER_WEEKS[0] },
      inPath: '/',
      depth: -1,
      isComplete: false,
    });
    const plainGoalId = await ctx.db.insert('goals', {
      userId,
      year: YEAR,
      quarter: QUARTER,
      title: 'Read book',
      adhoc: { weekNumber: QUARTER_WEEKS[1] },
      inPath: '/',
      depth: -1,
      isComplete: false,
    });
    await ctx.db.insert('goalLogs', {
      userId,
      goalId: healthGoalId,
      rootGoalId: healthGoalId,
      logDate: Date.UTC(2026, 6, 5),
      content: 'Ran 5k',
      createdAt: Date.UTC(2026, 6, 5),
    });
    return { domainId, healthGoalId, plainGoalId };
  });
}

type QuarterSummary = MultipleQuarterlyGoalsSummary;

const logContents = (logs?: { content: string }[]) => logs?.map((log) => log.content);

/** Projects a summary to the fields the screen and the CLI export read. */
function projectSummary(summary: QuarterSummary) {
  return {
    year: summary.year,
    quarter: summary.quarter,
    weekRange: summary.weekRange,
    adhocGoals: summary.adhocGoals?.map((goal) => ({
      title: goal.title,
      logs: logContents(goal.logs),
    })),
    quarterlyGoals: summary.quarterlyGoals.map((goal) => ({
      title: goal.quarterlyGoal.title,
      details: goal.quarterlyGoal.details,
      isComplete: goal.quarterlyGoal.isComplete,
      stateWeekNumber: goal.quarterlyGoal.state?.weekNumber,
      logs: logContents(goal.quarterlyGoal.logs),
      quarter: goal.quarter,
      year: goal.year,
      weekRange: goal.weekRange,
      weeks: Object.entries(goal.weeklyGoalsByWeek).map(([weekNumber, weeklyGoals]) => ({
        weekNumber: Number(weekNumber),
        weeklyGoals: weeklyGoals.map((weeklyGoal) => ({
          title: weeklyGoal.title,
          weekNumber: weeklyGoal.weekNumber,
          logs: logContents(weeklyGoal.logs),
          dailyGoals: weeklyGoal.children.map((dailyGoal) => ({
            title: dailyGoal.title,
            logs: logContents(dailyGoal.logs),
          })),
        })),
      })),
    })),
  };
}

describe('getQuarterSummary output contract', () => {
  test('returns the quarterly, weekly and daily goals with their logs and week range', async () => {
    const t = createConvex();
    const { sessionId, userId } = await loginAnon(t);
    const { quarterlyGoalId } = await seedContractQuarter(t, userId);

    const summary = await t.query(api.dashboard.getQuarterSummary, {
      sessionId,
      year: YEAR,
      quarter: QUARTER,
      selectedQuarterlyGoalIds: [quarterlyGoalId],
      includeAdhocGoals: false,
    });

    expect(projectSummary(summary)).toEqual({
      year: 2026,
      quarter: 3,
      weekRange: { startWeek: 27, endWeek: 39 },
      adhocGoals: undefined,
      quarterlyGoals: [
        {
          title: 'Ship quarterly summary',
          details: 'Quarterly details',
          isComplete: false,
          stateWeekNumber: 27,
          logs: ['Quarterly kickoff'],
          quarter: 3,
          year: 2026,
          weekRange: { startWeek: 27, endWeek: 39 },
          weeks: [
            {
              weekNumber: 27,
              weeklyGoals: [
                {
                  title: 'Week 27 goal',
                  weekNumber: 27,
                  logs: ['Week 27 review'],
                  dailyGoals: [{ title: 'Day 27 goal', logs: ['Day 27 note'] }],
                },
              ],
            },
            {
              weekNumber: 28,
              weeklyGoals: [
                {
                  title: 'Week 28 goal',
                  weekNumber: 28,
                  logs: [],
                  dailyGoals: [{ title: 'Day 28 goal', logs: [] }],
                },
              ],
            },
          ],
        },
      ],
    });
  });

  test('filters adhoc goals by domain and omits them when the flag is off', async () => {
    const t = createConvex();
    const { sessionId, userId } = await loginAnon(t);
    const { domainId } = await seedAdhocGoals(t, userId);

    const off = await t.query(api.dashboard.getQuarterSummary, {
      sessionId,
      year: YEAR,
      quarter: QUARTER,
      selectedQuarterlyGoalIds: [],
      includeAdhocGoals: false,
    });
    expect(projectSummary(off).adhocGoals).toBeUndefined();
    expect(off.quarterlyGoals).toEqual([]);
    expect(off.weekRange).toEqual({ startWeek: 27, endWeek: 39 });

    const all = await t.query(api.dashboard.getQuarterSummary, {
      sessionId,
      year: YEAR,
      quarter: QUARTER,
      selectedQuarterlyGoalIds: [],
      includeAdhocGoals: true,
    });
    expect(projectSummary(all).adhocGoals).toEqual([
      { title: 'Run 5k', logs: ['Ran 5k'] },
      { title: 'Read book', logs: [] },
    ]);

    const uncategorized = await t.query(api.dashboard.getQuarterSummary, {
      sessionId,
      year: YEAR,
      quarter: QUARTER,
      selectedQuarterlyGoalIds: [],
      includeAdhocGoals: true,
      adhocDomainIds: ['UNCATEGORIZED'],
    });
    expect(projectSummary(uncategorized).adhocGoals).toEqual([{ title: 'Read book', logs: [] }]);

    const ownedDomain = await t.query(api.dashboard.getQuarterSummary, {
      sessionId,
      year: YEAR,
      quarter: QUARTER,
      selectedQuarterlyGoalIds: [],
      includeAdhocGoals: true,
      adhocDomainIds: [domainId, 'UNCATEGORIZED'],
    });
    expect(projectSummary(ownedDomain).adhocGoals).toEqual([
      { title: 'Run 5k', logs: ['Ran 5k'] },
      { title: 'Read book', logs: [] },
    ]);
  });
});

describe('getQuarterSummary selected goal guards', () => {
  test('rejects a foreign goal with NOT_FOUND before it reads the quarter', async () => {
    const t = createConvex();
    const owner = await loginAnon(t);
    const stranger = await loginAnon(t);
    const foreignGoalId = await t.run((ctx) =>
      ctx.db.insert('goals', {
        userId: stranger.userId,
        year: YEAR,
        quarter: QUARTER,
        title: 'Stranger quarter',
        inPath: '/',
        depth: 0,
        isComplete: false,
      })
    );

    await expect(
      t.query(api.dashboard.getQuarterSummary, {
        sessionId: owner.sessionId,
        year: YEAR,
        quarter: QUARTER,
        selectedQuarterlyGoalIds: [foreignGoalId],
      })
    ).rejects.toMatchObject({
      data: { code: 'NOT_FOUND', message: `Quarterly goal ${foreignGoalId} not found` },
    });
  });

  test('rejects a deleted goal with NOT_FOUND', async () => {
    const t = createConvex();
    const { sessionId, userId } = await loginAnon(t);
    const deletedGoalId = await t.run(async (ctx) => {
      const goalId = await ctx.db.insert('goals', {
        userId,
        year: YEAR,
        quarter: QUARTER,
        title: 'Deleted quarter',
        inPath: '/',
        depth: 0,
        isComplete: false,
      });
      await ctx.db.delete('goals', goalId);
      return goalId;
    });

    await expect(
      t.query(api.dashboard.getQuarterSummary, {
        sessionId,
        year: YEAR,
        quarter: QUARTER,
        selectedQuarterlyGoalIds: [deletedGoalId],
      })
    ).rejects.toMatchObject({
      data: { code: 'NOT_FOUND', message: `Quarterly goal ${deletedGoalId} not found` },
    });
  });

  test('rejects an owned goal that is not at depth 0 with INVALID_STATE', async () => {
    const t = createConvex();
    const { sessionId, userId } = await loginAnon(t);
    const { weeklyGoalIds } = await seedContractQuarter(t, userId);

    await expect(
      t.query(api.dashboard.getQuarterSummary, {
        sessionId,
        year: YEAR,
        quarter: QUARTER,
        selectedQuarterlyGoalIds: [weeklyGoalIds[0]],
      })
    ).rejects.toMatchObject({
      data: { code: 'INVALID_STATE', message: `Goal ${weeklyGoalIds[0]} is not a quarterly goal` },
    });
  });
});
