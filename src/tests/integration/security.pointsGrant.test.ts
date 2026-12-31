import { describe, it, expect, beforeAll, beforeEach, afterAll } from 'vitest';
import { eq } from 'drizzle-orm';
import { db, pool } from '../../db/client.js';
import {
  authRoleModules, authRoleViews, authRoles, notifications, pointsTransactionChanges, pointsTransactions, teachers, userAuthRoles, users,
} from '../../db/schema.js';
import { resetTables } from './testDb.js';
import { signIn, startLiveServer, type Caller, type LiveServer } from './liveServer.js';
import { PASSWORD, activeUser } from '../fixtures/users.js';

// Who may grant points — or take them off — over real HTTP, through the real login (points-rewards.md §6.10, BR-PTS-113 to
// 118, 123; AC-PTS-131 to 137, 140; ADR 0042). Only from above: a holder of "Grant points" (with the HR module) who is
// above the person in their Reports-to chain — directly or further up — or an admin for anyone. Whole-school HR doesn't
// widen it. Never your own points — admins included — and never someone who has left. A superior who has left grants
// nothing; a manager who has left still links the line.
//
// The requirement's example (made up), plus the cases around it:
//   Pauline Tan (t-p, Team Lead role, reports to nobody)
//     ← Siti Aminah (t-s1, Team Lead) ← Tan Mei Ling (t-t1, no access role, signs in); Lea Leaver (t-left, left in January)
//     ← Sam Lee (t-s2, Team Lead) ← Tina Wong (t-t2)
//     ← Hope Hassan (t-h, built-in HR Manager: whole-school HR + "Grant points"; nobody below her)
//     ← Lou Gone (t-lm, left in January) ← Tom Lim (t-t3)
//     ← Rita Ramli (t-r, Team Lead) ← Uma Tan (t-t4)
//   Nora Nobody (t-n, reports to nobody), Ada Admin (t-ada, an admin on the staff list)
//   Cleo Clerk (t-clerk, school-built HR role without "Grant points") ← Hana Helper (t-helper)
//   Gil Giver (t-giver, "Grant points" without the HR module)          ← Gus Junior (t-gus)

const NOW = new Date('2026-01-01T00:00:00Z');
const LEFT_IN_JANUARY = new Date('2026-01-31T00:00:00Z');
const teacher = (id: string, name: string, reportsToTeacherId: string | null = null, resignedAt: Date | null = null) =>
  ({ id, name, color: '#7c3aed', reportsToTeacherId, resignedAt, createdAt: NOW, updatedAt: NOW });
const refused = (message: string) => ({ status: 403, body: { message } });
const NO_FUNCTION = refused('Granting happiness points isn’t part of your access.');
const OWN = refused('You can’t change your own happiness points.');
/** "⟨first name⟩ isn't in your team …" (BR-PTS-121 (5), the server's words). */
const notInTeam = (first: string) =>
  refused(`${first} isn’t in your team. Only ${first}’s managers or an admin can change ${first}’s happiness points.`);
/** "Nobody is set above ⟨first name⟩ …" (BR-PTS-121 (4), the server's words). */
const adminOnly = (first: string) => refused(`Nobody is set above ${first}, so only an admin can change ${first}’s happiness points.`);

type Who = 'p' | 's1' | 's2' | 't1' | 'h' | 'r' | 'ada' | 'clerk' | 'giver';
let server: LiveServer;
const as = {} as Record<Who, Caller>;

beforeAll(async () => {
  await resetTables(
    pointsTransactionChanges, pointsTransactions, notifications, userAuthRoles, authRoleViews, authRoleModules, authRoles, users, teachers,
  );
  await db.insert(teachers).values([
    teacher('t-p', 'Pauline Tan'), teacher('t-n', 'Nora Nobody'), teacher('t-ada', 'Ada Admin'),
    teacher('t-s1', 'Siti Aminah', 't-p'), teacher('t-s2', 'Sam Lee', 't-p'), teacher('t-h', 'Hope Hassan', 't-p'),
    teacher('t-lm', 'Lou Gone', 't-p', LEFT_IN_JANUARY), teacher('t-r', 'Rita Ramli', 't-p'),
    teacher('t-t1', 'Tan Mei Ling', 't-s1'), teacher('t-left', 'Lea Leaver', 't-s1', LEFT_IN_JANUARY),
    teacher('t-t2', 'Tina Wong', 't-s2'), teacher('t-t3', 'Tom Lim', 't-lm'), teacher('t-t4', 'Uma Tan', 't-r'),
    teacher('t-clerk', 'Cleo Clerk'), teacher('t-helper', 'Hana Helper', 't-clerk'),
    teacher('t-giver', 'Gil Giver'), teacher('t-gus', 'Gus Junior', 't-giver'),
  ]);
  // A role the school built with the HR module but without "Grant points" — and one with the function but no HR module.
  await db.insert(authRoles).values([
    { id: 'role-hr-clerk', name: 'HR Clerk', createdAt: NOW, updatedAt: NOW },
    { id: 'role-points-only', name: 'Points only', createdAt: NOW, updatedAt: NOW },
  ]);
  await db.insert(authRoleModules).values({ id: 'arm-clerk-hr', authRoleId: 'role-hr-clerk', module: 'HR', createdAt: NOW });
  await db.insert(authRoleViews).values({ id: 'arv-points-only', authRoleId: 'role-points-only', view: 'HR_POINTS_GRANT', createdAt: NOW });
  const accounts: [Who, string, string, Partial<typeof users.$inferInsert>][] = [
    ['p', 't-p', 'Pauline Tan', { authRoleId: 'builtin:TEAM_LEAD' }], ['s1', 't-s1', 'Siti Aminah', { authRoleId: 'builtin:TEAM_LEAD' }],
    ['s2', 't-s2', 'Sam Lee', { authRoleId: 'builtin:TEAM_LEAD' }], ['t1', 't-t1', 'Tan Mei Ling', {}],
    ['h', 't-h', 'Hope Hassan', { authRoleId: 'builtin:HR_MANAGER' }], ['r', 't-r', 'Rita Ramli', { authRoleId: 'builtin:TEAM_LEAD' }],
    ['ada', 't-ada', 'Ada Admin', { role: 'ADMIN' }], ['clerk', 't-clerk', 'Cleo Clerk', { authRoleId: 'role-hr-clerk' }],
    ['giver', 't-giver', 'Gil Giver', { authRoleId: 'role-points-only' }],
  ];
  for (const [who, teacherId, name, extra] of accounts) {
    await db.insert(users).values(await activeUser({ id: `u-${who}`, email: `${who}@kindertech.test`, name, role: 'USER', teacherId, ...extra }));
  }
  server = await startLiveServer();
  for (const [who] of accounts) as[who] = await signIn(server.base, `${who}@kindertech.test`, PASSWORD);
}, 120_000);
beforeEach(async () => { await resetTables(pointsTransactionChanges, pointsTransactions, notifications); });
afterAll(async () => { await server?.close(); await pool.end(); });

const grant = (who: Caller, teacherId: string, amount: number) =>
  who.call('POST', `/api/teachers/${teacherId}/points/grant`, { amount, label: amount > 0 ? 'Great week' : 'Granted twice by mistake' });
/** What is on someone's ledger: each row's kind and amount. */
const ledger = async (teacherId: string) => (await db.select().from(pointsTransactions).where(eq(pointsTransactions.teacherId, teacherId)))
  .map(r => `${r.kind} ${r.delta}`).sort();
/** One grant already on someone's points, written by `createdByName`. */
const existingGrant = (id: string, teacherId: string, delta: number, createdByName: string | null = null) => db.insert(pointsTransactions).values({
  id, teacherId, kind: 'earned', label: 'Earlier grant', delta, balanceAfter: delta, date: '2026-01-05', createdByName, createdAt: NOW,
});

describe('Granting points — from above in the reporting line (ADR 0042)', () => {
  it('lets a superior holding “Grant points” grant to someone directly below them and two levels down — P to S1 and T1, S1 to T1 (AC-PTS-131)', async () => {
    expect((await grant(as.p, 't-s1', 20)).status).toBe(201);
    expect((await grant(as.p, 't-t1', 20)).status).toBe(201);
    expect((await grant(as.s1, 't-t1', 20)).status).toBe(201);
    // Taking points off follows the same rule.
    expect((await grant(as.p, 't-t1', -5)).status).toBe(201);
    expect(await ledger('t-s1')).toEqual(['earned 20']);
    expect(await ledger('t-t1')).toEqual(['deducted -5', 'earned 20', 'earned 20']);
  });

  it('lets a Team Lead grant points to someone below them, and refuses someone outside their line or themselves', async () => {
    expect((await grant(as.s1, 't-t1', 10)).status).toBe(201);
    expect(await grant(as.s1, 't-gus', 10)).toEqual(notInTeam('Gus'));
    expect(await grant(as.s1, 't-s1', 10)).toEqual(OWN);
    expect(await ledger('t-t1')).toEqual(['earned 10']);
    expect(await ledger('t-gus')).toEqual([]);
    expect(await ledger('t-s1')).toEqual([]);
  });

  it('refuses a peer and a peer’s team — S1 granting to S2 or to T2 — with the person’s “isn’t in your team” reason, and nothing changes (AC-PTS-131, 140)', async () => {
    for (const amount of [10, -10]) {
      expect(await grant(as.s1, 't-s2', amount), String(amount)).toEqual(notInTeam('Sam'));
      expect(await grant(as.s1, 't-t2', amount), String(amount)).toEqual(notInTeam('Tina'));
    }
    expect(await ledger('t-s2')).toEqual([]);
    expect(await ledger('t-t2')).toEqual([]);
  });

  it('refuses granting points to your own manager — S1 to P, who reports to nobody, so only an admin may (AC-PTS-131)', async () => {
    expect(await grant(as.s1, 't-p', 10)).toEqual(adminOnly('Pauline'));
    expect(await grant(as.t1, 't-s1', 10)).toEqual(NO_FUNCTION);
    expect(await ledger('t-p')).toEqual([]);
    expect(await ledger('t-s1')).toEqual([]);
  });

  it('refuses someone without “Grant points” — T1 granting anyone, even someone with nobody above them (AC-PTS-131)', async () => {
    for (const target of ['t-t2', 't-s2', 't-n']) expect(await grant(as.t1, target, 10), target).toEqual(NO_FUNCTION);
  });

  it('refuses an HR Manager (whole-school HR with “Grant points”) granting to, or taking points off, anyone outside their own line — and never themselves (AC-PTS-132)', async () => {
    await existingGrant('t1-old', 't-t1', 40, 'Pauline Tan');
    for (const amount of [20, -5]) expect(await grant(as.h, 't-t1', amount), String(amount)).toEqual(notInTeam('Tan'));
    expect(await grant(as.h, 't-h', 10)).toEqual(OWN);
    expect(await ledger('t-t1')).toEqual(['earned 40']);
    expect(await ledger('t-h')).toEqual([]);
    // Hope still opens T1's points and full history, with who wrote each row.
    expect((await as.h.call('GET', '/api/teachers/t-t1/points')).status).toBe(200);
    const history = await as.h.call('GET', '/api/teachers/t-t1/points/transactions');
    expect(history.status).toBe(200);
    expect(history.body).toMatchObject([{ id: 't1-old', createdByName: 'Pauline Tan' }]);
  });

  it('leaves someone with no Reports-to to admins only — P, S1 and H are refused with the “only an admin” reason; admin Z is allowed (AC-PTS-135)', async () => {
    for (const [name, who] of [['P', as.p], ['S1', as.s1], ['H', as.h]] as const) {
      expect(await grant(who, 't-n', 10), name).toEqual(adminOnly('Nora'));
    }
    expect((await grant(as.ada, 't-n', 10)).status).toBe(201);
    expect(await ledger('t-n')).toEqual(['earned 10']);
  });

  it('lets P grant to T3 through a manager who has left — someone who has left stays a link in the line (BR-PTS-113, AC-PTS-136)', async () => {
    expect((await grant(as.p, 't-t3', 15)).status).toBe(201);
    // Sam is no link to T3.
    expect(await grant(as.s2, 't-t3', 15)).toEqual(notInTeam('Tom'));
    expect(await ledger('t-t3')).toEqual(['earned 15']);
  });

  it('refuses a superior whose staff record was removed while they are still signed in — granting or deducting their own team (BR-PTS-118, AC-PTS-136)', async () => {
    expect((await grant(as.r, 't-t4', 10)).status).toBe(201);
    await db.update(teachers).set({ isActive: false }).where(eq(teachers.id, 't-r'));
    try {
      for (const amount of [10, -5]) expect(await grant(as.r, 't-t4', amount), String(amount)).toEqual(notInTeam('Uma'));
      // Her own manager still may.
      expect((await grant(as.p, 't-t4', 5)).status).toBe(201);
    } finally {
      await db.update(teachers).set({ isActive: true }).where(eq(teachers.id, 't-r'));
    }
    expect(await ledger('t-t4')).toEqual(['earned 10', 'earned 5']);
  });

  it('signs out a superior whose Last Working Day has passed before they can grant anything', async () => {
    await db.update(teachers).set({ resignedAt: LEFT_IN_JANUARY }).where(eq(teachers.id, 't-r'));
    try {
      expect((await grant(as.r, 't-t4', 10)).status).toBe(401);
    } finally {
      await db.update(teachers).set({ resignedAt: null }).where(eq(teachers.id, 't-r'));
    }
    expect(await ledger('t-t4')).toEqual([]);
  });

  it('follows the line as it is now: once T1 reports to S2, S1 can no longer grant, deduct, correct or remove T1’s points and S2 can; P can throughout; S1’s row still names S1 (AC-PTS-134)', async () => {
    const before = await grant(as.s1, 't-t1', 30);
    expect(before.status).toBe(201);
    expect((await grant(as.p, 't-t1', 5)).status).toBe(201);
    await db.update(teachers).set({ reportsToTeacherId: 't-s2' }).where(eq(teachers.id, 't-t1'));
    try {
      const correct = (who: Caller) => who.call('PATCH', `/api/transactions/${before.body.id}`, { amount: 20, reason: 'Half day' });
      const remove = (who: Caller) => who.call('POST', `/api/transactions/${before.body.id}/remove`, { reason: 'Entered twice' });
      expect(await grant(as.s1, 't-t1', 10)).toEqual(notInTeam('Tan'));
      expect(await grant(as.s1, 't-t1', -10)).toEqual(notInTeam('Tan'));
      expect(await correct(as.s1)).toEqual(notInTeam('Tan'));
      expect(await remove(as.s1)).toEqual(notInTeam('Tan'));
      expect((await db.select().from(pointsTransactionChanges)).length).toBe(0);
      // S1 no longer lists T1 on Staff points.
      const s1List = (await as.s1.call('GET', '/api/points/staff')).body.staff as { teacherId: string }[];
      expect(s1List.map(r => r.teacherId)).not.toContain('t-t1');
      // S2 and P may.
      expect((await grant(as.s2, 't-t1', 7)).status).toBe(201);
      expect((await grant(as.p, 't-t1', 3)).status).toBe(201);
      expect((await correct(as.s2)).status).toBe(200);
      const [row] = await db.select().from(pointsTransactions).where(eq(pointsTransactions.id, before.body.id));
      expect(row).toMatchObject({ delta: 20, createdByName: 'Siti Aminah' });
    } finally {
      await db.update(teachers).set({ reportsToTeacherId: 't-s1' }).where(eq(teachers.id, 't-t1'));
    }
  });

  it('answers “This staff member is no longer there.” for a grant to someone not on the staff list — and writes nothing', async () => {
    expect(await grant(as.ada, 't-nobody', 10)).toEqual({ status: 404, body: { message: 'This staff member is no longer there.' } });
    expect(await grant(as.p, 't-nobody', 10)).toEqual({ status: 404, body: { message: 'This staff member is no longer there.' } });
    expect((await db.select().from(pointsTransactions)).length).toBe(0);
  });
});

describe('Granting points — needs “Grant points” with the HR module', () => {
  it('refuses a school-built role with the HR module but not “Grant points”, even for its own team — who can still see that person’s points', async () => {
    expect((await as.clerk.call('GET', '/api/teachers/t-helper/points')).status).toBe(200);
    for (const amount of [10, -10]) {
      expect(await grant(as.clerk, 't-helper', amount), String(amount)).toEqual(NO_FUNCTION);
    }
    expect(await ledger('t-helper')).toEqual([]);
  });

  it('refuses “Grant points” without the HR module, even for someone below them', async () => {
    expect(await grant(as.giver, 't-gus', 10)).toEqual(NO_FUNCTION);
    expect(await ledger('t-gus')).toEqual([]);
  });
});

describe('Granting points — admins, and people who have left', () => {
  it('refuses an admin who is also on the staff list a grant or a deduction on their own points', async () => {
    await existingGrant('ada-1', 't-ada', 50);
    for (const amount of [10, -10]) {
      expect(await grant(as.ada, 't-ada', amount), String(amount)).toEqual(OWN);
    }
    expect(await ledger('t-ada')).toEqual(['earned 50']);
  });

  it('refuses an admin who is also on the staff list granting themselves points when the address spells their id in capitals or with a trailing space — and nothing is added', async () => {
    await existingGrant('ada-1', 't-ada', 50);
    const answers: string[] = [];
    for (const spelled of ['T-ADA', 't-ada ', 'T-Ada ']) {
      for (const amount of [10, -10]) {
        const r = await grant(as.ada, encodeURIComponent(spelled), amount);
        answers.push(`"${spelled}" ${amount}: ${r.status} ${JSON.stringify(r.body).slice(0, 80)}`);
        const refusedAsOwn = r.status === 403 && (r.body as { message?: string }).message === OWN.body.message;
        expect(refusedAsOwn || r.status === 404, answers.join('\n')).toBe(true);
      }
    }
    // The ledger compares ids case-blind, so a row filed under "T-ADA" would show here too.
    expect(await ledger('t-ada')).toEqual(['earned 50']);
    expect(await db.select().from(notifications)).toEqual([]);
  });

  it('lets an admin grant points to, or take points off, anyone else — whoever they report to (AC-PTS-137)', async () => {
    for (const target of ['t-t1', 't-p', 't-h']) expect((await grant(as.ada, target, 20)).status, target).toBe(201);
    const off = await grant(as.ada, 't-t1', -5);
    expect(off.status).toBe(201);
    expect(off.body).toMatchObject({ kind: 'deducted', delta: -5, balanceAfter: 15 });
    expect(await ledger('t-t1')).toEqual(['deducted -5', 'earned 20']);
  });

  it('refuses a grant or a deduction for someone whose Last Working Day has passed — even from an admin or their own manager', async () => {
    await existingGrant('lea-1', 't-left', 40);
    const left = refused('Lea Leaver has left, so their happiness points can’t change.');
    for (const who of [as.ada, as.s1, as.p, as.h]) {
      expect(await grant(who, 't-left', 10)).toEqual(left);
      expect(await grant(who, 't-left', -10)).toEqual(left);
    }
    expect(await ledger('t-left')).toEqual(['earned 40']);
  });
});
