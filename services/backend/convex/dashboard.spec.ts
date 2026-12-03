import type { SessionId } from 'convex-helpers/server/sessions';
import { describe, expect, test } from 'vitest';

import { api } from './_generated/api';
import type { Doc, Id } from './_generated/dataModel';
import schema from './schema';
import { convexTest } from '../src/util/test';

/**
 * Helper to create a test session using the template's loginAnon pattern.
 * Each call creates a distinct anonymous user, so sessions model separate accounts.
 */
const createTestSession = async (ctx: ReturnType<typeof convexTest>): Promise<SessionId> => {
  const sessionId = crypto.randomUUID() as SessionId;
  await ctx.mutation(api.auth.loginAnon, { sessionId });
  return sessionId;
};

type TestConvex = ReturnType<typeof convexTest>;

/** Snapshot of the two tables a rejected goal write must leave untouched. */
async function goalTables(t: TestConvex) {
  return t.run(async (ctx) => ({
    goals: await ctx.db.query('goals').collect(),
    goalStateByWeek: await ctx.db.query('goalStateByWeek').collect(),
  }));
}

async function createQuarterly(t: TestConvex, sessionId: SessionId, title = 'Quarter') {
  return t.mutation(api.dashboard.createQuarterlyGoal, {
    sessionId,
    year: 2026,
    quarter: 3,
    title,
    weekNumber: 30,
  });
}

async function createWeekly(
  t: TestConvex,
  sessionId: SessionId,
  parentId: Id<'goals'>,
  title = 'Week'
) {
  return t.mutation(api.dashboard.createWeeklyGoal, {
    sessionId,
    title,
    parentId,
    weekNumber: 30,
  });
}

async function createDaily(
  t: TestConvex,
  sessionId: SessionId,
  parentId: Id<'goals'>,
  title = 'Day'
) {
  return t.mutation(api.dashboard.createDailyGoal, {
    sessionId,
    title,
    parentId,
    weekNumber: 30,
    dayOfWeek: 3,
  });
}

async function createDomain(t: TestConvex, sessionId: SessionId, name = 'Health') {
  return t.mutation(api.domain.createDomain, { sessionId, name });
}

async function createInitiative(t: TestConvex, sessionId: SessionId, title = 'Ship v1') {
  return t.mutation(api.initiative.createInitiative, {
    sessionId,
    title,
    startDate: 1_800_000_000_000,
  });
}

/** Creates a goal through the public mutation, then deletes the real row. */
async function deletedQuarterly(t: TestConvex, sessionId: SessionId): Promise<Id<'goals'>> {
  const id = await createQuarterly(t, sessionId, 'Doomed quarter');
  await t.run((ctx) => ctx.db.delete('goals', id));
  return id;
}

/** Creates a domain through the public mutation, then deletes it with the public mutation. */
async function deletedDomain(t: TestConvex, sessionId: SessionId): Promise<Id<'domains'>> {
  const id = await createDomain(t, sessionId, 'Doomed domain');
  await t.mutation(api.domain.deleteDomain, { sessionId, domainId: id });
  return id;
}

/** Writes raw fields onto a goal, used only to seed legacy invalid references. */
async function seedGoalFields(
  t: TestConvex,
  goalId: Id<'goals'>,
  fields: Partial<Doc<'goals'>>
): Promise<void> {
  await t.run((ctx) => ctx.db.patch('goals', goalId, fields));
}

describe('dashboard', () => {
  test('createQuarterlyGoal should create a goal', async () => {
    const ctx = convexTest(schema);
    const sessionId = await createTestSession(ctx);

    const quarterlyGoalId = await ctx.mutation(api.dashboard.createQuarterlyGoal, {
      sessionId,
      title: 'Test Quarterly Goal',
      year: 2024,
      quarter: 1,
      weekNumber: 1,
    });

    expect(quarterlyGoalId).toBeDefined();
  });

  describe('goal creation rejects parents the caller does not own', () => {
    test('weekly creation rejects a foreign quarterly parent without writing', async () => {
      const t = convexTest(schema);
      const sessionA = await createTestSession(t);
      const sessionB = await createTestSession(t);
      const foreignQuarter = await createQuarterly(t, sessionB, 'B quarter');

      const before = await goalTables(t);
      await expect(createWeekly(t, sessionA, foreignQuarter)).rejects.toMatchObject({
        data: { code: 'NOT_FOUND', message: 'Parent goal not found' },
      });
      expect(await goalTables(t)).toEqual(before);
    });

    test('weekly creation rejects a deleted parent without writing', async () => {
      const t = convexTest(schema);
      const sessionA = await createTestSession(t);
      const deleted = await deletedQuarterly(t, sessionA);

      const before = await goalTables(t);
      await expect(createWeekly(t, sessionA, deleted)).rejects.toMatchObject({
        data: { code: 'NOT_FOUND', message: 'Parent goal not found' },
      });
      expect(await goalTables(t)).toEqual(before);
    });

    test('weekly creation gives NOT_FOUND for a foreign wrong-depth parent, not INVALID_ARGUMENT', async () => {
      const t = convexTest(schema);
      const sessionA = await createTestSession(t);
      const sessionB = await createTestSession(t);
      const foreignQuarter = await createQuarterly(t, sessionB, 'B quarter');
      const foreignWeek = await createWeekly(t, sessionB, foreignQuarter, 'B week');

      const before = await goalTables(t);
      await expect(createWeekly(t, sessionA, foreignWeek)).rejects.toMatchObject({
        data: { code: 'NOT_FOUND', message: 'Parent goal not found' },
      });
      expect(await goalTables(t)).toEqual(before);
    });

    test('weekly creation keeps INVALID_ARGUMENT for an owned wrong-depth parent', async () => {
      const t = convexTest(schema);
      const sessionA = await createTestSession(t);
      const quarter = await createQuarterly(t, sessionA, 'A quarter');
      const week = await createWeekly(t, sessionA, quarter, 'A week');

      const before = await goalTables(t);
      await expect(createWeekly(t, sessionA, week)).rejects.toMatchObject({
        data: {
          code: 'INVALID_ARGUMENT',
          message: 'Parent must be a quarterly goal (depth 0)',
        },
      });
      expect(await goalTables(t)).toEqual(before);
    });

    test('daily creation rejects a foreign weekly parent without writing', async () => {
      const t = convexTest(schema);
      const sessionA = await createTestSession(t);
      const sessionB = await createTestSession(t);
      const foreignQuarter = await createQuarterly(t, sessionB, 'B quarter');
      const foreignWeek = await createWeekly(t, sessionB, foreignQuarter, 'B week');

      const before = await goalTables(t);
      await expect(createDaily(t, sessionA, foreignWeek)).rejects.toMatchObject({
        data: { code: 'NOT_FOUND', message: 'Parent goal not found' },
      });
      expect(await goalTables(t)).toEqual(before);
    });

    test('daily creation rejects a deleted weekly parent without writing', async () => {
      const t = convexTest(schema);
      const sessionA = await createTestSession(t);
      const quarter = await createQuarterly(t, sessionA, 'A quarter');
      const week = await createWeekly(t, sessionA, quarter, 'A week');
      await t.run((ctx) => ctx.db.delete('goals', week));

      const before = await goalTables(t);
      await expect(createDaily(t, sessionA, week)).rejects.toMatchObject({
        data: { code: 'NOT_FOUND', message: 'Parent goal not found' },
      });
      expect(await goalTables(t)).toEqual(before);
    });

    test('daily creation gives NOT_FOUND for a foreign wrong-depth parent, not INVALID_ARGUMENT', async () => {
      const t = convexTest(schema);
      const sessionA = await createTestSession(t);
      const sessionB = await createTestSession(t);
      const foreignQuarter = await createQuarterly(t, sessionB, 'B quarter');

      const before = await goalTables(t);
      await expect(createDaily(t, sessionA, foreignQuarter)).rejects.toMatchObject({
        data: { code: 'NOT_FOUND', message: 'Parent goal not found' },
      });
      expect(await goalTables(t)).toEqual(before);
    });

    test('daily creation keeps INVALID_ARGUMENT for an owned wrong-depth parent', async () => {
      const t = convexTest(schema);
      const sessionA = await createTestSession(t);
      const quarter = await createQuarterly(t, sessionA, 'A quarter');

      const before = await goalTables(t);
      await expect(createDaily(t, sessionA, quarter)).rejects.toMatchObject({
        data: {
          code: 'INVALID_ARGUMENT',
          message: 'Parent must be a weekly goal (depth 1)',
        },
      });
      expect(await goalTables(t)).toEqual(before);
    });

    test('daily creation rejects an owned weekly parent whose quarterly pointer is foreign', async () => {
      const t = convexTest(schema);
      const sessionA = await createTestSession(t);
      const sessionB = await createTestSession(t);
      const ownQuarter = await createQuarterly(t, sessionA, 'A quarter');
      const foreignQuarter = await createQuarterly(t, sessionB, 'B quarter');
      const week = await createWeekly(t, sessionA, ownQuarter, 'A week');
      await seedGoalFields(t, week, { parentId: foreignQuarter });

      const before = await goalTables(t);
      await expect(createDaily(t, sessionA, week)).rejects.toMatchObject({
        data: { code: 'NOT_FOUND', message: 'Parent goal not found' },
      });
      expect(await goalTables(t)).toEqual(before);
    });

    test('daily creation rejects an owned weekly parent whose quarterly pointer is deleted', async () => {
      const t = convexTest(schema);
      const sessionA = await createTestSession(t);
      const ownQuarter = await createQuarterly(t, sessionA, 'A quarter');
      const week = await createWeekly(t, sessionA, ownQuarter, 'A week');
      const deleted = await deletedQuarterly(t, sessionA);
      await seedGoalFields(t, week, { parentId: deleted });

      const before = await goalTables(t);
      await expect(createDaily(t, sessionA, week)).rejects.toMatchObject({
        data: { code: 'NOT_FOUND', message: 'Parent goal not found' },
      });
      expect(await goalTables(t)).toEqual(before);
    });

    test('daily creation keeps INVALID_STATE for an owned weekly parent with no quarterly pointer', async () => {
      const t = convexTest(schema);
      const sessionA = await createTestSession(t);
      const ownQuarter = await createQuarterly(t, sessionA, 'A quarter');
      const week = await createWeekly(t, sessionA, ownQuarter, 'A week');
      await seedGoalFields(t, week, { parentId: undefined });

      const before = await goalTables(t);
      await expect(createDaily(t, sessionA, week)).rejects.toMatchObject({
        data: { code: 'INVALID_STATE', message: 'Weekly goal has no quarterly parent' },
      });
      expect(await goalTables(t)).toEqual(before);
    });
  });

  describe('owned weekly and daily creation', () => {
    test('weekly goal inherits the quarter period, path and initial week state', async () => {
      const t = convexTest(schema);
      const sessionA = await createTestSession(t);
      const quarter = await createQuarterly(t, sessionA, 'A quarter');
      const week = await createWeekly(t, sessionA, quarter, 'A week');

      const quarterRow = await t.run((ctx) => ctx.db.get('goals', quarter));
      const weekRow = await t.run((ctx) => ctx.db.get('goals', week));
      expect(weekRow).toMatchObject({
        userId: quarterRow?.userId,
        year: 2026,
        quarter: 3,
        title: 'A week',
        parentId: quarter,
        inPath: `/${quarter}`,
        depth: 1,
        isComplete: false,
      });

      const states = await t.run(async (ctx) =>
        (await ctx.db.query('goalStateByWeek').collect()).filter((s) => s.goalId === week)
      );
      expect(states).toHaveLength(1);
      expect(states[0]).toMatchObject({
        year: 2026,
        quarter: 3,
        weekNumber: 30,
        isStarred: false,
        isPinned: false,
      });
      expect(states[0]).not.toHaveProperty('daily');
    });

    test('daily goal records the weekly parent, both path ids and a daily schedule', async () => {
      const t = convexTest(schema);
      const sessionA = await createTestSession(t);
      const quarter = await createQuarterly(t, sessionA, 'A quarter');
      const week = await createWeekly(t, sessionA, quarter, 'A week');
      const day = await createDaily(t, sessionA, week, 'A day');

      const dayRow = await t.run((ctx) => ctx.db.get('goals', day));
      expect(dayRow).toMatchObject({
        year: 2026,
        quarter: 3,
        title: 'A day',
        parentId: week,
        inPath: `/${quarter}/${week}`,
        depth: 2,
      });

      const states = await t.run(async (ctx) =>
        (await ctx.db.query('goalStateByWeek').collect()).filter((s) => s.goalId === day)
      );
      expect(states).toHaveLength(1);
      expect(states[0]).toMatchObject({
        year: 2026,
        quarter: 3,
        weekNumber: 30,
        isStarred: false,
        isPinned: false,
        daily: { dayOfWeek: 3 },
      });
    });

    test('goal detail breadcrumb, children and owned domain are projected for owned goals', async () => {
      const t = convexTest(schema);
      const sessionA = await createTestSession(t);
      const quarter = await createQuarterly(t, sessionA, 'A quarter');
      const week = await createWeekly(t, sessionA, quarter, 'A week');
      const day = await createDaily(t, sessionA, week, 'A day');
      const domain = await createDomain(t, sessionA, 'Health');
      await t.mutation(api.dashboard.updateGoalTitle, {
        sessionId: sessionA,
        goalId: day,
        title: 'A day',
        domainId: domain,
      });

      const detail = await t.query(api.dashboard.getGoalDetails, {
        sessionId: sessionA,
        goalId: day,
      });
      expect(detail).toMatchObject({
        _id: day,
        title: 'A day',
        depth: 2,
        parentId: week,
        parentTitle: 'A week',
        grandParentId: quarter,
        grandParentTitle: 'A quarter',
        domainId: domain,
        domain: { _id: domain, name: 'Health' },
      });

      const weekDetail = await t.query(api.dashboard.getGoalDetails, {
        sessionId: sessionA,
        goalId: week,
      });
      expect(weekDetail?.children).toEqual([{ _id: day, title: 'A day', isComplete: false }]);
    });
  });

  describe.each(['updateQuarterlyGoalTitle', 'updateGoalTitle'] as const)('%s', (mutationName) => {
    test('rejects a foreign domain and leaves the focal goal and its descendants unchanged', async () => {
      const t = convexTest(schema);
      const sessionA = await createTestSession(t);
      const sessionB = await createTestSession(t);
      const quarter = await createQuarterly(t, sessionA, 'A quarter');
      await createWeekly(t, sessionA, quarter, 'A week');
      const initiative = await createInitiative(t, sessionA);
      const foreignDomain = await createDomain(t, sessionB, 'B domain');

      const before = await goalTables(t);
      await expect(
        t.mutation(api.dashboard[mutationName], {
          sessionId: sessionA,
          goalId: quarter,
          title: 'Renamed',
          details: 'New details',
          dueDate: 1_800_000_000_000,
          domainId: foreignDomain,
          initiativeId: initiative,
        })
      ).rejects.toMatchObject({
        data: {
          code: 'NOT_FOUND',
          message: 'Domain not found or you do not have permission to use it',
        },
      });
      expect(await goalTables(t)).toEqual(before);
    });

    test('rejects a deleted domain and leaves the focal goal unchanged', async () => {
      const t = convexTest(schema);
      const sessionA = await createTestSession(t);
      const quarter = await createQuarterly(t, sessionA, 'A quarter');
      await createWeekly(t, sessionA, quarter, 'A week');
      const doomed = await deletedDomain(t, sessionA);

      const before = await goalTables(t);
      await expect(
        t.mutation(api.dashboard[mutationName], {
          sessionId: sessionA,
          goalId: quarter,
          title: 'Renamed',
          domainId: doomed,
        })
      ).rejects.toMatchObject({
        data: {
          code: 'NOT_FOUND',
          message: 'Domain not found or you do not have permission to use it',
        },
      });
      expect(await goalTables(t)).toEqual(before);
    });

    test('gives the same Goal not found error for a foreign and a deleted target, even with a bad domain', async () => {
      const t = convexTest(schema);
      const sessionA = await createTestSession(t);
      const sessionB = await createTestSession(t);
      const foreignQuarter = await createQuarterly(t, sessionB, 'B quarter');
      const deletedQuarter = await deletedQuarterly(t, sessionA);
      const foreignDomain = await createDomain(t, sessionB, 'B domain');

      const before = await goalTables(t);
      for (const goalId of [foreignQuarter, deletedQuarter]) {
        await expect(
          t.mutation(api.dashboard[mutationName], {
            sessionId: sessionA,
            goalId,
            title: 'Hijacked',
            domainId: foreignDomain,
          })
        ).rejects.toMatchObject({ data: { code: 'NOT_FOUND', message: 'Goal not found' } });
      }
      expect(await goalTables(t)).toEqual(before);
    });

    test('assigns an owned domain, returns the goal id, and keeps it when the domain is omitted', async () => {
      const t = convexTest(schema);
      const sessionA = await createTestSession(t);
      const quarter = await createQuarterly(t, sessionA, 'A quarter');
      const ownDomain = await createDomain(t, sessionA, 'Health');

      const returned = await t.mutation(api.dashboard[mutationName], {
        sessionId: sessionA,
        goalId: quarter,
        title: 'Renamed',
        domainId: ownDomain,
      });
      expect(returned).toBe(quarter);
      expect(await t.run((ctx) => ctx.db.get('goals', quarter))).toMatchObject({
        title: 'Renamed',
        domainId: ownDomain,
      });

      const omitted = await t.mutation(api.dashboard[mutationName], {
        sessionId: sessionA,
        goalId: quarter,
        title: 'Renamed again',
      });
      expect(omitted).toBe(quarter);
      expect(await t.run((ctx) => ctx.db.get('goals', quarter))).toMatchObject({
        title: 'Renamed again',
        domainId: ownDomain,
      });
    });

    test('blocks deleting a domain after it is assigned', async () => {
      const t = convexTest(schema);
      const sessionA = await createTestSession(t);
      const quarter = await createQuarterly(t, sessionA, 'A quarter');
      const ownDomain = await createDomain(t, sessionA, 'Health');
      await t.mutation(api.dashboard[mutationName], {
        sessionId: sessionA,
        goalId: quarter,
        title: 'Renamed',
        domainId: ownDomain,
      });

      await expect(
        t.mutation(api.domain.deleteDomain, { sessionId: sessionA, domainId: ownDomain })
      ).rejects.toMatchObject({ data: { code: 'RESOURCE_IN_USE' } });
    });

    test('keeps a legacy foreign domain stored on the goal when the domainId is omitted', async () => {
      const t = convexTest(schema);
      const sessionA = await createTestSession(t);
      const sessionB = await createTestSession(t);
      const quarter = await createQuarterly(t, sessionA, 'A quarter');
      const foreignDomain = await createDomain(t, sessionB, 'B domain');
      // Legacy link: an owned goal that already stores another account's domain.
      await seedGoalFields(t, quarter, { domainId: foreignDomain });

      await expect(
        t.mutation(api.dashboard[mutationName], {
          sessionId: sessionA,
          goalId: quarter,
          title: 'Renamed',
        })
      ).resolves.toBe(quarter);
      expect(await t.run((ctx) => ctx.db.get('goals', quarter))).toMatchObject({
        title: 'Renamed',
        domainId: foreignDomain,
      });
    });
  });

  describe('goal details projection over legacy links', () => {
    test('a foreign immediate parent hides both ancestors even when an owned ancestor sits behind it', async () => {
      const t = convexTest(schema);
      const sessionA = await createTestSession(t);
      const sessionB = await createTestSession(t);
      const ownQuarter = await createQuarterly(t, sessionA, 'A quarter');
      const foreignQuarter = await createQuarterly(t, sessionB, 'B quarter');
      const foreignWeek = await createWeekly(t, sessionB, foreignQuarter, 'B week');
      // Legacy link: the foreign week hangs under an owned quarter.
      await seedGoalFields(t, foreignWeek, { parentId: ownQuarter });
      const focal = await createWeekly(t, sessionA, ownQuarter, 'Focal');
      await seedGoalFields(t, focal, { parentId: foreignWeek });

      const detail = await t.query(api.dashboard.getGoalDetails, {
        sessionId: sessionA,
        goalId: focal,
      });
      expect(detail).toMatchObject({ _id: focal, title: 'Focal' });
      expect(detail).not.toHaveProperty('parentId');
      expect(detail).not.toHaveProperty('parentTitle');
      expect(detail).not.toHaveProperty('grandParentId');
      expect(detail).not.toHaveProperty('grandParentTitle');
    });

    test('a deleted immediate parent hides both ancestors', async () => {
      const t = convexTest(schema);
      const sessionA = await createTestSession(t);
      const ownQuarter = await createQuarterly(t, sessionA, 'A quarter');
      const deletedWeek = await createWeekly(t, sessionA, ownQuarter, 'Doomed week');
      await t.run((ctx) => ctx.db.delete('goals', deletedWeek));
      const focal = await createWeekly(t, sessionA, ownQuarter, 'Focal');
      await seedGoalFields(t, focal, { parentId: deletedWeek });

      const detail = await t.query(api.dashboard.getGoalDetails, {
        sessionId: sessionA,
        goalId: focal,
      });
      expect(detail).toMatchObject({ _id: focal, title: 'Focal' });
      expect(detail).not.toHaveProperty('parentId');
      expect(detail).not.toHaveProperty('parentTitle');
      expect(detail).not.toHaveProperty('grandParentId');
      expect(detail).not.toHaveProperty('grandParentTitle');
    });

    test('an owned parent with a foreign grandparent keeps only the parent pair', async () => {
      const t = convexTest(schema);
      const sessionA = await createTestSession(t);
      const sessionB = await createTestSession(t);
      const ownQuarter = await createQuarterly(t, sessionA, 'A quarter');
      const foreignQuarter = await createQuarterly(t, sessionB, 'B quarter');
      const ownWeek = await createWeekly(t, sessionA, ownQuarter, 'A week');
      const focal = await createDaily(t, sessionA, ownWeek, 'Focal');
      // Legacy link added after creation: the owned week now points at a foreign quarter.
      await seedGoalFields(t, ownWeek, { parentId: foreignQuarter });

      const detail = await t.query(api.dashboard.getGoalDetails, {
        sessionId: sessionA,
        goalId: focal,
      });
      expect(detail).toMatchObject({ parentId: ownWeek, parentTitle: 'A week' });
      expect(detail).not.toHaveProperty('grandParentId');
      expect(detail).not.toHaveProperty('grandParentTitle');
    });

    test('an owned parent with a deleted grandparent keeps only the parent pair', async () => {
      const t = convexTest(schema);
      const sessionA = await createTestSession(t);
      const ownQuarter = await createQuarterly(t, sessionA, 'A quarter');
      const deletedQuarter = await deletedQuarterly(t, sessionA);
      const ownWeek = await createWeekly(t, sessionA, ownQuarter, 'A week');
      const focal = await createDaily(t, sessionA, ownWeek, 'Focal');
      // Legacy link added after creation: the owned week now points at a deleted quarter.
      await seedGoalFields(t, ownWeek, { parentId: deletedQuarter });

      const detail = await t.query(api.dashboard.getGoalDetails, {
        sessionId: sessionA,
        goalId: focal,
      });
      expect(detail).toMatchObject({ parentId: ownWeek, parentTitle: 'A week' });
      expect(detail).not.toHaveProperty('grandParentId');
      expect(detail).not.toHaveProperty('grandParentTitle');
    });

    test('a valid owned chain keeps the full breadcrumb', async () => {
      const t = convexTest(schema);
      const sessionA = await createTestSession(t);
      const ownQuarter = await createQuarterly(t, sessionA, 'A quarter');
      const ownWeek = await createWeekly(t, sessionA, ownQuarter, 'A week');
      const focal = await createDaily(t, sessionA, ownWeek, 'Focal');

      const detail = await t.query(api.dashboard.getGoalDetails, {
        sessionId: sessionA,
        goalId: focal,
      });
      expect(detail).toMatchObject({
        parentId: ownWeek,
        parentTitle: 'A week',
        grandParentId: ownQuarter,
        grandParentTitle: 'A quarter',
      });
    });

    test('a foreign domain on an owned goal projects domain null with no domainId', async () => {
      const t = convexTest(schema);
      const sessionA = await createTestSession(t);
      const sessionB = await createTestSession(t);
      const quarter = await createQuarterly(t, sessionA, 'A quarter');
      const foreignDomain = await createDomain(t, sessionB, 'B domain');
      await seedGoalFields(t, quarter, { domainId: foreignDomain });

      const detail = await t.query(api.dashboard.getGoalDetails, {
        sessionId: sessionA,
        goalId: quarter,
      });
      expect(detail).toMatchObject({ _id: quarter, domain: null });
      expect(detail).not.toHaveProperty('domainId');
    });

    test('a deleted domain on an owned goal projects domain null with no domainId', async () => {
      const t = convexTest(schema);
      const sessionA = await createTestSession(t);
      const quarter = await createQuarterly(t, sessionA, 'A quarter');
      const doomed = await deletedDomain(t, sessionA);
      await seedGoalFields(t, quarter, { domainId: doomed });

      const detail = await t.query(api.dashboard.getGoalDetails, {
        sessionId: sessionA,
        goalId: quarter,
      });
      expect(detail).toMatchObject({ _id: quarter, domain: null });
      expect(detail).not.toHaveProperty('domainId');
    });

    test('a foreign or deleted focal goal returns null', async () => {
      const t = convexTest(schema);
      const sessionA = await createTestSession(t);
      const sessionB = await createTestSession(t);
      const foreignQuarter = await createQuarterly(t, sessionB, 'B quarter');
      const deletedQuarter = await deletedQuarterly(t, sessionA);

      for (const goalId of [foreignQuarter, deletedQuarter]) {
        expect(await t.query(api.dashboard.getGoalDetails, { sessionId: sessionA, goalId })).toBe(
          null
        );
      }
    });
  });

  describe('adhoc goal lists', () => {
    /** Seeds caller A's week 30 with own, shared, foreign, deleted and absent domains. */
    async function seedAdhocWeek(t: TestConvex) {
      const sessionA = await createTestSession(t);
      const sessionB = await createTestSession(t);
      const ownDomain = await createDomain(t, sessionA, 'Own');
      const foreignDomain = await createDomain(t, sessionB, 'Foreign');
      const doomedDomain = await deletedDomain(t, sessionA);

      const ownOne = await t.mutation(api.adhocGoal.createAdhocGoal, {
        sessionId: sessionA,
        title: 'Own one',
        domainId: ownDomain,
        year: 2026,
        weekNumber: 30,
      });
      const ownTwo = await t.mutation(api.adhocGoal.createAdhocGoal, {
        sessionId: sessionA,
        title: 'Own two',
        domainId: ownDomain,
        year: 2026,
        weekNumber: 30,
      });
      const foreignLink = await t.mutation(api.adhocGoal.createAdhocGoal, {
        sessionId: sessionA,
        title: 'Foreign link',
        year: 2026,
        weekNumber: 30,
      });
      const deletedLink = await t.mutation(api.adhocGoal.createAdhocGoal, {
        sessionId: sessionA,
        title: 'Deleted link',
        year: 2026,
        weekNumber: 30,
      });
      const absent = await t.mutation(api.adhocGoal.createAdhocGoal, {
        sessionId: sessionA,
        title: 'No domain',
        year: 2026,
        weekNumber: 30,
      });
      await seedGoalFields(t, foreignLink, { domainId: foreignDomain });
      await seedGoalFields(t, deletedLink, { domainId: doomedDomain });

      // Same period, different owner: must never appear in A's lists.
      await t.mutation(api.adhocGoal.createAdhocGoal, {
        sessionId: sessionB,
        title: 'B row',
        domainId: foreignDomain,
        year: 2026,
        weekNumber: 30,
      });
      // Owned row in another week: must not appear in the week 30 flat list.
      const otherWeek = await t.mutation(api.adhocGoal.createAdhocGoal, {
        sessionId: sessionA,
        title: 'Week 31',
        domainId: ownDomain,
        year: 2026,
        weekNumber: 31,
      });

      return {
        sessionA,
        ownDomain,
        inWeek: [ownOne, ownTwo, foreignLink, deletedLink, absent],
        otherWeek,
      };
    }

    test('getAdhocGoalsForWeekFlat returns exact membership, owned domains and omits inaccessible ones', async () => {
      const t = convexTest(schema);
      const { sessionA, ownDomain, inWeek } = await seedAdhocWeek(t);

      const before = await goalTables(t);
      const rows = await t.query(api.adhocGoal.getAdhocGoalsForWeekFlat, {
        sessionId: sessionA,
        year: 2026,
        weekNumber: 30,
      });
      expect(await goalTables(t)).toEqual(before);

      expect(rows.map((row) => row._id)).toEqual(inWeek);
      expect(rows[0].domain).toEqual(rows[1].domain);
      expect(rows[0].domain).toMatchObject({ _id: ownDomain, name: 'Own' });
      expect(rows[0]).toMatchObject({ domainId: ownDomain });
      expect(rows[1]).toMatchObject({ domainId: ownDomain });
      for (const row of [rows[2], rows[3], rows[4]]) {
        expect(row).not.toHaveProperty('domain');
        expect(row).not.toHaveProperty('domainId');
      }
    });

    test('getAllAdhocGoals returns exact membership, owned domains and omits inaccessible ones', async () => {
      const t = convexTest(schema);
      const { sessionA, ownDomain, inWeek, otherWeek } = await seedAdhocWeek(t);

      const before = await goalTables(t);
      const rows = await t.query(api.adhocGoal.getAllAdhocGoals, { sessionId: sessionA });
      expect(await goalTables(t)).toEqual(before);

      expect(rows.map((row) => row._id)).toEqual([...inWeek, otherWeek]);
      expect(rows[0].domain).toEqual(rows[1].domain);
      expect(rows[0].domain).toMatchObject({ _id: ownDomain, name: 'Own' });
      expect(rows[0]).toMatchObject({ domainId: ownDomain });
      for (const row of [rows[2], rows[3], rows[4]]) {
        expect(row).not.toHaveProperty('domain');
        expect(row).not.toHaveProperty('domainId');
      }
    });
  });
});
