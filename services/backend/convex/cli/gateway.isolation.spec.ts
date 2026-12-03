/**
 * Gateway isolation spec: the cross-user matrix.
 *
 * Every op that accepts an id must answer 404 with a byte-identical body for a
 * foreign id, a deleted id, a malformed id and a wrong-table id, and no
 * attempted write may change either user's goals table.
 */

import { afterEach, beforeEach, describe, expect, test, vi } from 'vitest';

import { CLI_LIST_MAX_LIMIT } from '../../modules/cli/constants';
import { makeGateway, NOW, type Gateway, type HttpResult } from '../../modules/cli/gateway/testKit';
import { internal } from '../_generated/api';
import type { Id } from '../_generated/dataModel';

let g: Gateway;

beforeEach(() => {
  g = makeGateway();
  vi.useFakeTimers({ toFake: ['Date'] });
  vi.setSystemTime(NOW);
});

afterEach(() => {
  vi.useRealTimers();
  vi.restoreAllMocks();
});

/** Inserts a goal and deletes it, leaving a well-formed id with no row. */
async function deletedGoal(userId: Id<'users'>): Promise<string> {
  return g.t.run(async (ctx) => {
    const id = await ctx.db.insert('goals', {
      userId,
      year: 2026,
      quarter: 3,
      title: 'Deleted goal',
      inPath: '/',
      depth: 0,
      isComplete: false,
    });
    await ctx.db.delete('goals', id);
    return id as string;
  });
}

/** Inserts an initiative and deletes it, leaving a well-formed id with no row. */
async function deletedInitiative(userId: Id<'users'>): Promise<string> {
  return g.t.run(async (ctx) => {
    const id = await ctx.db.insert('initiatives', { userId, title: 'Deleted', startDate: NOW });
    await ctx.db.delete('initiatives', id);
    return id as string;
  });
}

/** Inserts a domain and deletes it, leaving a well-formed id with no row. */
async function deletedDomain(userId: Id<'users'>): Promise<string> {
  return g.t.run(async (ctx) => {
    const id = await ctx.db.insert('domains', { userId, name: 'Deleted' });
    await ctx.db.delete('domains', id);
    return id as string;
  });
}

/** Asserts all four probing ids produce the identical fixed 404 body. */
async function expectIndistinguishable(
  run: (id: string) => Promise<HttpResult>,
  ids: string[]
): Promise<void> {
  const results: HttpResult[] = [];
  for (const id of ids) results.push(await run(id));
  for (const result of results) expect(result.status).toBe(404);
  expect(new Set(results.map((result) => result.text)).size).toBe(1);
  expect(results[0].text).toBe('{"ok":false,"error":{"code":"not_found","message":"Not found"}}');
}

/** Stable snapshot of the whole goals table. */
async function goalsSnapshot(): Promise<string> {
  const rows = await g.t.run((ctx) => ctx.db.query('goals').collect());
  return JSON.stringify([...rows].sort((a, b) => a._id.localeCompare(b._id)));
}

describe('cross-user id matrix', () => {
  test('every id-taking op is indistinguishable for foreign, deleted, malformed and wrong-table ids', async () => {
    const userA = await g.seedUser('Alice', 'alice@example.com');
    const userB = await g.seedUser('Bob', 'bob@example.com');
    const sessionA = await g.login(userA);
    const sessionB = await g.login(userB);

    await g.seedQuarterlyGoal(sessionA.handle, {
      title: 'A quarterly',
      year: 2026,
      quarter: 3,
    });
    await g.seedAdhocGoal(sessionA.handle, { title: 'A adhoc', year: 2026, week: 30 });

    const quarterlyB = await g.seedQuarterlyGoal(sessionB.handle, {
      title: 'B quarterly',
      year: 2026,
      quarter: 3,
    });
    const initiativeB = await g.seedInitiative(sessionB.handle, 'B initiative');
    const domainB = await g.seedDomain(sessionB.handle, 'B domain');

    const deletedGoalId = await deletedGoal(userA);
    const deletedInitiativeId = await deletedInitiative(userA);
    const deletedDomainId = await deletedDomain(userA);
    const wrongTableId = userB as string;
    const malformed = 'not-an-id';

    // Read ops and goal writes.
    const goalIds = [quarterlyB, deletedGoalId, malformed, wrongTableId];
    await expectIndistinguishable((id) => g.call(sessionA.token, 'goal.get', { id }), goalIds);
    await expectIndistinguishable(
      (id) => g.call(sessionA.token, 'goal.rename', { id, title: 'Hijacked' }),
      goalIds
    );
    await expectIndistinguishable(
      (id) => g.call(sessionA.token, 'goal.setComplete', { id, isComplete: true }),
      goalIds
    );
    await expectIndistinguishable((id) => g.call(sessionA.token, 'goal.delete', { id }), goalIds);
    await expectIndistinguishable(
      (id) =>
        g.call(sessionA.token, 'goal.create', {
          scope: 'weekly',
          title: 'Hijacked child',
          parentId: id,
          week: 30,
        }),
      goalIds
    );

    // Initiative-bearing ops.
    const initiativeIds = [initiativeB, deletedInitiativeId, malformed, wrongTableId];
    await expectIndistinguishable(
      (id) => g.call(sessionA.token, 'initiative.get', { id }),
      initiativeIds
    );
    await expectIndistinguishable(
      (id) =>
        g.call(sessionA.token, 'goal.list', {
          scope: 'quarterly',
          year: 2026,
          quarter: 3,
          initiativeId: id,
        }),
      initiativeIds
    );
    await expectIndistinguishable(
      (id) =>
        g.call(sessionA.token, 'goal.create', {
          scope: 'quarterly',
          title: 'Hijacked',
          year: 2026,
          quarter: 3,
          initiativeId: id,
        }),
      initiativeIds
    );

    // Domain-bearing ops.
    const domainIds = [domainB, deletedDomainId, malformed, wrongTableId];
    await expectIndistinguishable(
      (id) =>
        g.call(sessionA.token, 'goal.create', {
          scope: 'adhoc',
          title: 'Hijacked',
          year: 2026,
          week: 30,
          domainId: id,
        }),
      domainIds
    );
    await expectIndistinguishable(
      (id) =>
        g.call(sessionA.token, 'export.quarterSummary', {
          year: 2026,
          quarter: 3,
          adhocDomainIds: [id],
        }),
      domainIds
    );

    // Export by goal id.
    await expectIndistinguishable(
      (id) =>
        g.call(sessionA.token, 'export.quarterSummary', {
          year: 2026,
          quarter: 3,
          goalIds: [id],
        }),
      goalIds
    );

    // No attempted write touched either user's goals.
    const goals = await goalsSnapshot();
    expect(goals).toContain('A quarterly');
    expect(goals).toContain('B quarterly');
    expect(goals).not.toContain('Hijacked');
    expect(goals).not.toContain('Hijacked child');

    // The credential only sees its own goals.
    const listed = await g.call(sessionA.token, 'goal.list', {
      scope: 'quarterly',
      year: 2026,
      quarter: 3,
    });
    expect(listed.json.data.items.map((row: { title: string }) => row.title)).toEqual([
      'A quarterly',
    ]);
    expect(listed.json.data.items.map((row: { id: string }) => row.id)).not.toContain(quarterlyB);
  });

  test('a failed foreign write leaves both goal tables unchanged', async () => {
    const userA = await g.seedUser('Alice', 'alice@example.com');
    const userB = await g.seedUser('Bob', 'bob@example.com');
    const sessionA = await g.login(userA);
    const sessionB = await g.login(userB);
    const quarterlyB = await g.seedQuarterlyGoal(sessionB.handle, {
      title: 'B quarterly',
      year: 2026,
      quarter: 3,
    });
    await g.seedQuarterlyGoal(sessionA.handle, { title: 'A quarterly', year: 2026, quarter: 3 });

    const before = await goalsSnapshot();
    for (const op of ['goal.rename', 'goal.setComplete', 'goal.delete'] as const) {
      const args =
        op === 'goal.rename'
          ? { id: quarterlyB, title: 'Hijacked' }
          : op === 'goal.setComplete'
            ? { id: quarterlyB, isComplete: true }
            : { id: quarterlyB };
      const result = await g.call(sessionA.token, op, args);
      expect(result.status).toBe(404);
      expect(await goalsSnapshot()).toBe(before);
    }
  });
});

describe('legacy foreign references on CLI reads', () => {
  test('Keeps owned goal rows while omitting legacy foreign references from CLI reads', async () => {
    const userA = await g.seedUser('Alice', 'alice@example.com');
    const userB = await g.seedUser('Bob', 'bob@example.com');
    const sessionA = await g.login(userA);
    const sessionB = await g.login(userB);

    const quarterlyA = await g.seedQuarterlyGoal(sessionA.handle, {
      title: 'A quarterly',
      year: 2026,
      quarter: 3,
    });
    const quarterlyB = await g.seedQuarterlyGoal(sessionB.handle, {
      title: 'B quarterly',
      year: 2026,
      quarter: 3,
    });
    const weeklyA = await g.seedWeeklyGoal(sessionA.handle, {
      title: 'A weekly',
      parentId: quarterlyA,
      week: 30,
    });
    // Legacy row: an owned weekly goal whose stored parent belongs to another account.
    await g.t.run((ctx) => ctx.db.patch('goals', weeklyA, { parentId: quarterlyB }));

    const domainB = await g.seedDomain(sessionB.handle, 'B domain');
    const adhocA = await g.seedAdhocGoal(sessionA.handle, {
      title: 'A adhoc',
      year: 2026,
      week: 30,
    });
    // Legacy row: an owned adhoc goal whose stored domain belongs to another account.
    await g.t.run((ctx) => ctx.db.patch('goals', adhocA, { domainId: domainB }));

    const detail = await g.call(sessionA.token, 'goal.get', { id: weeklyA });
    expect(detail.status).toBe(200);
    expect(detail.json.data).toMatchObject({ id: weeklyA, scope: 'weekly', title: 'A weekly' });
    expect(detail.json.data).not.toHaveProperty('parentId');
    expect(detail.json.data).not.toHaveProperty('parentTitle');

    const adhocRow = (items: { id: string }[]) => items.find((item) => item.id === adhocA);

    const yearOnly = await g.call(sessionA.token, 'goal.list', { scope: 'adhoc', year: 2026 });
    expect(yearOnly.status).toBe(200);
    const yearRow = adhocRow(yearOnly.json.data.items);
    expect(yearRow).toMatchObject({ id: adhocA, scope: 'adhoc', title: 'A adhoc' });
    expect(yearRow).not.toHaveProperty('domainId');
    expect(yearRow).not.toHaveProperty('domainName');

    const withWeek = await g.call(sessionA.token, 'goal.list', {
      scope: 'adhoc',
      year: 2026,
      week: 30,
    });
    expect(withWeek.status).toBe(200);
    const weekRow = adhocRow(withWeek.json.data.items);
    expect(weekRow).toMatchObject({ id: adhocA, scope: 'adhoc', title: 'A adhoc' });
    expect(weekRow).not.toHaveProperty('domainId');
    expect(weekRow).not.toHaveProperty('domainName');

    const adhocDetail = await g.call(sessionA.token, 'goal.get', { id: adhocA });
    expect(adhocDetail.status).toBe(200);
    expect(adhocDetail.json.data).toMatchObject({ id: adhocA, scope: 'adhoc', title: 'A adhoc' });
    expect(adhocDetail.json.data).not.toHaveProperty('domainId');
    expect(adhocDetail.json.data).not.toHaveProperty('domainName');
  });
});

/** Seeds one initiative for account A with owned, legacy-linked, deleted-link and foreign members. */
async function seedInitiativeFixture() {
  const userA = await g.seedUser('Alice', 'alice@example.com');
  const userB = await g.seedUser('Bob', 'bob@example.com');
  const sessionA = await g.login(userA);
  const sessionB = await g.login(userB);
  const initiative = await g.seedInitiative(sessionA.handle, 'A initiative');
  const parentA = await g.seedQuarterlyGoal(sessionA.handle, {
    title: 'A parent',
    year: 2026,
    quarter: 3,
  });
  const parentB = await g.seedQuarterlyGoal(sessionB.handle, {
    title: 'B parent',
    year: 2026,
    quarter: 3,
  });
  const domainA = await g.seedDomain(sessionA.handle, 'A domain');
  const domainB = await g.seedDomain(sessionB.handle, 'B domain');
  const linked = await g.seedQuarterlyGoal(sessionA.handle, {
    title: 'Alpha linked',
    year: 2026,
    quarter: 3,
  });
  const legacy = await g.seedQuarterlyGoal(sessionA.handle, {
    title: 'Beta legacy',
    year: 2026,
    quarter: 3,
  });
  const deletedLink = await g.seedQuarterlyGoal(sessionA.handle, {
    title: 'Gamma deleted',
    year: 2026,
    quarter: 3,
  });
  const foreignMember = await g.seedQuarterlyGoal(sessionB.handle, {
    title: 'Delta foreign',
    year: 2026,
    quarter: 3,
  });
  const deletedParent = (await deletedGoal(userA)) as Id<'goals'>;
  const deletedDomainId = (await deletedDomain(userA)) as Id<'domains'>;
  await g.t.run(async (ctx) => {
    await ctx.db.patch('goals', linked, {
      parentId: parentA,
      domainId: domainA,
      initiativeId: initiative,
    });
    await ctx.db.patch('goals', legacy, {
      parentId: parentB,
      domainId: domainB,
      initiativeId: initiative,
    });
    await ctx.db.patch('goals', deletedLink, {
      parentId: deletedParent,
      domainId: deletedDomainId,
      initiativeId: initiative,
    });
    // Another account's goal carrying this initiative id: the owner filter must exclude it.
    await ctx.db.patch('goals', foreignMember, { initiativeId: initiative });
  });
  return {
    token: sessionA.token,
    initiative,
    parentA,
    domainA,
    linked,
    legacy,
    deletedLink,
    foreignMember,
  };
}

/** `goal.list` arguments for the quarterly rows of the fixture initiative. */
function initiativeQuarterlyList(initiative: Id<'initiatives'>) {
  return { scope: 'quarterly', year: 2026, quarter: 3, initiativeId: initiative };
}

describe('initiative-filtered goal.list and initiative.get mask foreign links', () => {
  test('keeps owned links and omits legacy foreign and deleted link ids on goal.list', async () => {
    const f = await seedInitiativeFixture();
    const before = await goalsSnapshot();

    const listed = await g.call(f.token, 'goal.list', initiativeQuarterlyList(f.initiative));

    expect(listed.status).toBe(200);
    expect(listed.json.data.items.map((row: { id: string }) => row.id)).toEqual([
      f.linked,
      f.legacy,
      f.deletedLink,
    ]);
    expect(listed.json.data.items[0]).toMatchObject({ parentId: f.parentA, domainId: f.domainA });
    expect(listed.json.data.items[1]).not.toHaveProperty('parentId');
    expect(listed.json.data.items[1]).not.toHaveProperty('domainId');
    expect(listed.json.data.items[2]).not.toHaveProperty('parentId');
    expect(listed.json.data.items[2]).not.toHaveProperty('domainId');
    expect(await goalsSnapshot()).toBe(before);
  });

  test('omits a linked domain deleted between two requests and keeps the owned parent', async () => {
    const f = await seedInitiativeFixture();
    const first = await g.call(f.token, 'goal.list', initiativeQuarterlyList(f.initiative));
    expect(first.json.data.items[0]).toMatchObject({
      id: f.linked,
      parentId: f.parentA,
      domainId: f.domainA,
    });

    await g.t.run((ctx) => ctx.db.delete('domains', f.domainA));
    const before = await goalsSnapshot();

    const second = await g.call(f.token, 'goal.list', initiativeQuarterlyList(f.initiative));
    expect(second.status).toBe(200);
    expect(second.json.data.items[0]).toMatchObject({ id: f.linked, parentId: f.parentA });
    expect(second.json.data.items[0]).not.toHaveProperty('domainId');
    expect(await goalsSnapshot()).toBe(before);
  });

  test('initiative.get omits legacy foreign links and keeps the owned row', async () => {
    const f = await seedInitiativeFixture();

    const detail = await g.call(f.token, 'initiative.get', { id: f.initiative });

    expect(detail.status).toBe(200);
    expect(detail.json.data.goals.truncated).toBe(false);
    expect(detail.json.data.goals.items.map((row: { id: string }) => row.id)).toEqual([
      f.linked,
      f.legacy,
      f.deletedLink,
    ]);
    expect(detail.json.data.goals.items[0]).toMatchObject({
      parentId: f.parentA,
      domainId: f.domainA,
    });
    expect(detail.json.data.goals.items[1]).not.toHaveProperty('parentId');
    expect(detail.json.data.goals.items[1]).not.toHaveProperty('domainId');
    expect(detail.json.data.goals.items[2]).not.toHaveProperty('parentId');
    expect(detail.json.data.goals.items[2]).not.toHaveProperty('domainId');
  });

  test('a page with no linked ids is returned unchanged', async () => {
    const user = await g.seedUser();
    const { token, handle } = await g.login(user);
    const initiative = await g.seedInitiative(handle, 'Plain initiative');
    const plain = await g.seedQuarterlyGoal(handle, { title: 'Plain', year: 2026, quarter: 3 });
    await g.t.run((ctx) => ctx.db.patch('goals', plain, { initiativeId: initiative }));

    const listed = await g.call(token, 'goal.list', initiativeQuarterlyList(initiative));

    expect(listed.status).toBe(200);
    expect(listed.json.data).toEqual({
      items: [
        {
          id: plain,
          scope: 'quarterly',
          title: 'Plain',
          isComplete: false,
          year: 2026,
          quarter: 3,
          initiativeId: initiative,
        },
      ],
      truncated: false,
    });
  });
});

describe.each(['weekly', 'daily'] as const)(
  '%s goal.list masks foreign domains on one week',
  (scope) => {
    test('keeps the owned hierarchy and owned domains, and omits the foreign domain', async () => {
      const userA = await g.seedUser('Alice', 'alice@example.com');
      const userB = await g.seedUser('Bob', 'bob@example.com');
      const sessionA = await g.login(userA);
      const sessionB = await g.login(userB);
      const quarterly = await g.seedQuarterlyGoal(sessionA.handle, {
        title: 'Quarterly',
        year: 2026,
        quarter: 3,
      });
      const domainA = await g.seedDomain(sessionA.handle, 'A domain');
      const domainB = await g.seedDomain(sessionB.handle, 'B domain');
      const controlWeek = await g.seedWeeklyGoal(sessionA.handle, {
        title: 'Week control',
        parentId: quarterly,
        week: 30,
      });
      const legacyWeek = await g.seedWeeklyGoal(sessionA.handle, {
        title: 'Week legacy',
        parentId: quarterly,
        week: 30,
      });
      const controlDay = await g.seedDailyGoal(sessionA.handle, {
        title: 'Day control',
        parentId: controlWeek,
        week: 30,
        dayOfWeek: 3,
      });
      const legacyDay = await g.seedDailyGoal(sessionA.handle, {
        title: 'Day legacy',
        parentId: legacyWeek,
        week: 30,
        dayOfWeek: 3,
      });
      await g.t.run(async (ctx) => {
        await ctx.db.patch('goals', controlWeek, { domainId: domainA });
        await ctx.db.patch('goals', controlDay, { domainId: domainA });
        await ctx.db.patch('goals', legacyWeek, { domainId: domainB });
        await ctx.db.patch('goals', legacyDay, { domainId: domainB });
      });
      const [controlId, legacyId] =
        scope === 'weekly' ? [controlWeek, legacyWeek] : [controlDay, legacyDay];
      const [controlParent, legacyParent] =
        scope === 'weekly' ? [quarterly, quarterly] : [controlWeek, legacyWeek];

      const listed = await g.call(sessionA.token, 'goal.list', {
        scope,
        year: 2026,
        quarter: 3,
        week: 30,
      });

      expect(listed.status).toBe(200);
      expect(listed.json.data.items.map((row: { id: string }) => row.id)).toEqual([
        controlId,
        legacyId,
      ]);
      expect(listed.json.data.items[0]).toMatchObject({
        id: controlId,
        scope,
        title: scope === 'weekly' ? 'Week control' : 'Day control',
        week: 30,
        parentId: controlParent,
        domainId: domainA,
        ...(scope === 'daily' ? { dayOfWeek: 3 } : {}),
      });
      expect(listed.json.data.items[1]).toMatchObject({
        id: legacyId,
        scope,
        title: scope === 'weekly' ? 'Week legacy' : 'Day legacy',
        week: 30,
        parentId: legacyParent,
        ...(scope === 'daily' ? { dayOfWeek: 3 } : {}),
      });
      expect(listed.json.data.items[1]).not.toHaveProperty('domainId');
      expect(JSON.stringify(listed.json)).not.toContain(domainB);
    });
  }
);

describe('initiative goal.list page bounds with masking', () => {
  test('masks the first 200 and first 500 rows, and reports truncation until one row is removed', async () => {
    const userA = await g.seedUser('Alice', 'alice@example.com');
    const userB = await g.seedUser('Bob', 'bob@example.com');
    const sessionA = await g.login(userA);
    const sessionB = await g.login(userB);
    const initiative = await g.seedInitiative(sessionA.handle, 'Big initiative');
    const parentOwned = await g.seedQuarterlyGoal(sessionA.handle, {
      title: 'Owned parent',
      year: 2026,
      quarter: 3,
    });
    const parentForeign = await g.seedQuarterlyGoal(sessionB.handle, {
      title: 'Foreign parent',
      year: 2026,
      quarter: 3,
    });
    const domainOwned = await g.seedDomain(sessionA.handle, 'A domain');
    const domainForeign = await g.seedDomain(sessionB.handle, 'B domain');

    // Row i links an owned parent when i is even, and an owned domain when i % 3 is 0;
    // odd rows link the foreign parent, and i % 3 === 1 rows link the foreign domain.
    const ids = await g.t.run(async (ctx) => {
      const inserted: Id<'goals'>[] = [];
      for (let index = 0; index <= CLI_LIST_MAX_LIMIT; index += 1) {
        const id = await ctx.db.insert('goals', {
          userId: userA,
          year: 2026,
          quarter: 3,
          title: `Goal ${String(index).padStart(3, '0')}`,
          inPath: '/',
          depth: 0,
          isComplete: false,
          initiativeId: initiative,
          parentId: index % 2 === 0 ? parentOwned : parentForeign,
          ...(index % 3 === 0 ? { domainId: domainOwned } : {}),
          ...(index % 3 === 1 ? { domainId: domainForeign } : {}),
        });
        inserted.push(id);
      }
      return inserted;
    });
    expect(ids).toHaveLength(CLI_LIST_MAX_LIMIT + 1);

    const defaulted = await g.call(
      sessionA.token,
      'goal.list',
      initiativeQuarterlyList(initiative)
    );
    expect(defaulted.status).toBe(200);
    expect(defaulted.json.data.items).toHaveLength(200);
    expect(defaulted.json.data.truncated).toBe(true);
    expect(defaulted.json.data.items[0]).toMatchObject({
      title: 'Goal 000',
      parentId: parentOwned,
      domainId: domainOwned,
    });
    expect(defaulted.json.data.items[1]).toMatchObject({ title: 'Goal 001' });
    expect(defaulted.json.data.items[1]).not.toHaveProperty('parentId');
    expect(defaulted.json.data.items[1]).not.toHaveProperty('domainId');
    expect(defaulted.json.data.items[2]).toMatchObject({
      title: 'Goal 002',
      parentId: parentOwned,
    });
    expect(defaulted.json.data.items[2]).not.toHaveProperty('domainId');
    expect(defaulted.json.data.items[199]).toMatchObject({ title: 'Goal 199' });
    expect(defaulted.json.data.items[199]).not.toHaveProperty('parentId');
    expect(defaulted.json.data.items[199]).not.toHaveProperty('domainId');
    expect(JSON.stringify(defaulted.json)).not.toContain(parentForeign);
    expect(JSON.stringify(defaulted.json)).not.toContain(domainForeign);

    const maximum = await g.call(sessionA.token, 'goal.list', {
      ...initiativeQuarterlyList(initiative),
      limit: CLI_LIST_MAX_LIMIT,
    });
    expect(maximum.status).toBe(200);
    expect(maximum.json.data.items).toHaveLength(CLI_LIST_MAX_LIMIT);
    expect(maximum.json.data.truncated).toBe(true);
    expect(maximum.json.data.items[498]).toMatchObject({
      title: 'Goal 498',
      parentId: parentOwned,
      domainId: domainOwned,
    });
    expect(maximum.json.data.items[499]).toMatchObject({ title: 'Goal 499' });
    expect(maximum.json.data.items[499]).not.toHaveProperty('parentId');
    expect(maximum.json.data.items[499]).not.toHaveProperty('domainId');

    await g.t.run((ctx) => ctx.db.delete('goals', ids[CLI_LIST_MAX_LIMIT] as Id<'goals'>));
    const exact = await g.call(sessionA.token, 'goal.list', {
      ...initiativeQuarterlyList(initiative),
      limit: CLI_LIST_MAX_LIMIT,
    });
    expect(exact.status).toBe(200);
    expect(exact.json.data.items).toHaveLength(CLI_LIST_MAX_LIMIT);
    expect(exact.json.data.truncated).toBe(false);
    expect(exact.json.data.items[499]).toMatchObject({ title: 'Goal 499' });

    const overLimit = await g.call(sessionA.token, 'goal.list', {
      ...initiativeQuarterlyList(initiative),
      limit: CLI_LIST_MAX_LIMIT + 1,
    });
    expect(overLimit.status).toBe(400);
  });
});

describe('getOwnedGoalListReferences', () => {
  test('returns only owned, normalised ids and omits foreign, deleted, malformed and wrong-table strings', async () => {
    const userA = await g.seedUser('Alice', 'alice@example.com');
    const userB = await g.seedUser('Bob', 'bob@example.com');
    const sessionA = await g.login(userA);
    const sessionB = await g.login(userB);
    const ownedGoal = await g.seedQuarterlyGoal(sessionA.handle, {
      title: 'A quarterly',
      year: 2026,
      quarter: 3,
    });
    const foreignGoal = await g.seedQuarterlyGoal(sessionB.handle, {
      title: 'B quarterly',
      year: 2026,
      quarter: 3,
    });
    const deletedGoalId = await deletedGoal(userA);
    const ownedDomain = await g.seedDomain(sessionA.handle, 'A domain');
    const foreignDomain = await g.seedDomain(sessionB.handle, 'B domain');
    const deletedDomainId = await deletedDomain(userA);

    const result = await g.t.query(internal.cli.ops.getOwnedGoalListReferences, {
      userId: userA,
      parentIds: [ownedGoal, foreignGoal, deletedGoalId, 'not-an-id', ownedDomain, userA as string],
      domainIds: [
        ownedDomain,
        foreignDomain,
        deletedDomainId,
        'not-an-id',
        ownedGoal,
        userA as string,
      ],
    });

    expect(result).toEqual({ parentIds: [ownedGoal], domainIds: [ownedDomain] });
  });

  test('rejects a batch larger than the list limit before any lookup', async () => {
    const userA = await g.seedUser('Alice', 'alice@example.com');
    const oversized = Array.from({ length: CLI_LIST_MAX_LIMIT + 1 }, () => 'not-an-id');

    await expect(
      g.t.query(internal.cli.ops.getOwnedGoalListReferences, {
        userId: userA,
        parentIds: oversized,
        domainIds: [],
      })
    ).rejects.toThrow('Goal list reference batch exceeds the list limit');
    await expect(
      g.t.query(internal.cli.ops.getOwnedGoalListReferences, {
        userId: userA,
        parentIds: [],
        domainIds: oversized,
      })
    ).rejects.toThrow('Goal list reference batch exceeds the list limit');
  });
});
