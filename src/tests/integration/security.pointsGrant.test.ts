import { describe, it, expect, beforeAll, beforeEach, afterAll } from 'vitest';
import { eq } from 'drizzle-orm';
import { db, pool } from '../../db/client.js';
import {
  authRoleModules, authRoleViews, authRoles, notifications, pointsTransactions, teachers, userAuthRoles, users,
} from '../../db/schema.js';
import { OUTSIDE_TEAM } from '../../services/performanceScope.service.js';
import { resetTables } from './testDb.js';
import { signIn, startLiveServer, type Caller, type LiveServer } from './liveServer.js';
import { PASSWORD, activeUser } from '../fixtures/users.js';

// Who may grant points — or take them off — over real HTTP, through the real login (points-rewards.md BR-PTS-4, 5, 31,
// 50; ADR 0037). Granting is the "Grant points" function on top of the HR module, for the people in your staff scope
// (below you in the reporting line; everyone with Whole-school HR); admins for anyone. Never your own points — admins
// included — and never someone whose Last Working Day has passed.
//
//   Lee Lead (t-lead, built-in Team Lead)        ← Mia Member (t-member)
//   Cleo Clerk (t-clerk, school-built HR role)  ← Hana Helper (t-helper)
//   Gil Giver (t-giver, "Grant points" only)    ← Gus Junior (t-gus)
//   Hope HR (t-hope, built-in HR Manager), Ada Admin (t-ada, an admin on the staff list),
//   Otto Outsider (t-out, nobody's team), Lea Leaver (t-left, left in January).

const NOW = new Date('2026-01-01T00:00:00Z');
const teacher = (id: string, name: string, reportsToTeacherId: string | null = null, resignedAt: Date | null = null) =>
  ({ id, name, color: '#7c3aed', reportsToTeacherId, resignedAt, createdAt: NOW, updatedAt: NOW });
const NO_FUNCTION = 'Granting points isn’t part of your access.';
const NOT_YOURSELF = 'You can’t grant points to yourself.';

let server: LiveServer;
let lead: Caller;
let clerk: Caller;
let giver: Caller;
let hope: Caller;
let ada: Caller;

beforeAll(async () => {
  await resetTables(pointsTransactions, notifications, userAuthRoles, authRoleViews, authRoleModules, authRoles, users, teachers);
  await db.insert(teachers).values([
    teacher('t-lead', 'Lee Lead'), teacher('t-member', 'Mia Member', 't-lead'),
    teacher('t-clerk', 'Cleo Clerk'), teacher('t-helper', 'Hana Helper', 't-clerk'),
    teacher('t-giver', 'Gil Giver'), teacher('t-gus', 'Gus Junior', 't-giver'),
    teacher('t-hope', 'Hope HR'), teacher('t-ada', 'Ada Admin'), teacher('t-out', 'Otto Outsider'),
    teacher('t-left', 'Lea Leaver', null, new Date('2026-01-31T00:00:00Z')),
  ]);
  // A role the school built with the HR module but without "Grant points" — and one with the function but no HR module.
  await db.insert(authRoles).values([
    { id: 'role-hr-clerk', name: 'HR Clerk', createdAt: NOW, updatedAt: NOW },
    { id: 'role-points-only', name: 'Points only', createdAt: NOW, updatedAt: NOW },
  ]);
  await db.insert(authRoleModules).values({ id: 'arm-clerk-hr', authRoleId: 'role-hr-clerk', module: 'HR', createdAt: NOW });
  await db.insert(authRoleViews).values({ id: 'arv-points-only', authRoleId: 'role-points-only', view: 'HR_POINTS_GRANT', createdAt: NOW });
  await db.insert(users).values([
    await activeUser({ id: 'u-lead', email: 'lead@kindertech.test', role: 'USER', teacherId: 't-lead', authRoleId: 'builtin:TEAM_LEAD' }),
    await activeUser({ id: 'u-clerk', email: 'clerk@kindertech.test', role: 'USER', teacherId: 't-clerk', authRoleId: 'role-hr-clerk' }),
    await activeUser({ id: 'u-giver', email: 'giver@kindertech.test', role: 'USER', teacherId: 't-giver', authRoleId: 'role-points-only' }),
    await activeUser({ id: 'u-hope', email: 'hope@kindertech.test', role: 'USER', teacherId: 't-hope', authRoleId: 'builtin:HR_MANAGER' }),
    await activeUser({ id: 'u-ada', email: 'ada@kindertech.test', role: 'ADMIN', teacherId: 't-ada' }),
  ]);
  server = await startLiveServer();
  lead = await signIn(server.base, 'lead@kindertech.test', PASSWORD);
  clerk = await signIn(server.base, 'clerk@kindertech.test', PASSWORD);
  giver = await signIn(server.base, 'giver@kindertech.test', PASSWORD);
  hope = await signIn(server.base, 'hope@kindertech.test', PASSWORD);
  ada = await signIn(server.base, 'ada@kindertech.test', PASSWORD);
}, 120_000);
beforeEach(async () => { await resetTables(pointsTransactions); });
afterAll(async () => { await server?.close(); await pool.end(); });

const grant = (who: Caller, teacherId: string, amount: number) =>
  who.call('POST', `/api/teachers/${teacherId}/points/grant`, { amount, label: amount > 0 ? 'Great week' : 'Granted twice by mistake' });
/** What is on someone's ledger: each row's kind and amount. */
const ledger = async (teacherId: string) => (await db.select().from(pointsTransactions).where(eq(pointsTransactions.teacherId, teacherId)))
  .map(r => `${r.kind} ${r.delta}`).sort();

describe('Granting points — needs “Grant points”, for your own team', () => {
  it('lets a Team Lead grant points to someone below them, and refuses someone outside their line or themselves', async () => {
    expect((await grant(lead, 't-member', 10)).status).toBe(201);
    const outside = await grant(lead, 't-out', 10);
    expect(outside).toEqual({ status: 403, body: { message: OUTSIDE_TEAM } });
    const self = await grant(lead, 't-lead', 10);
    expect(self).toEqual({ status: 403, body: { message: NOT_YOURSELF } });
    expect(await ledger('t-member')).toEqual(['earned 10']);
    expect(await ledger('t-out')).toEqual([]);
    expect(await ledger('t-lead')).toEqual([]);
  });

  it('refuses a school-built role with the HR module but not “Grant points”, even for its own team — who can still see that person’s points', async () => {
    expect((await clerk.call('GET', '/api/teachers/t-helper/points')).status).toBe(200);
    for (const amount of [10, -10]) {
      expect(await grant(clerk, 't-helper', amount), String(amount)).toEqual({ status: 403, body: { message: NO_FUNCTION } });
    }
    expect(await ledger('t-helper')).toEqual([]);
  });

  it('refuses “Grant points” without the HR module, even for someone below them', async () => {
    expect(await grant(giver, 't-gus', 10)).toEqual({ status: 403, body: { message: NO_FUNCTION } });
    expect(await ledger('t-gus')).toEqual([]);
  });

  it('lets an HR Manager (whole-school HR) grant to, or take points off, anyone outside any reporting line — but never themselves', async () => {
    expect((await grant(hope, 't-out', 30)).status).toBe(201);
    expect((await grant(hope, 't-out', -5)).status).toBe(201);
    expect((await grant(hope, 't-member', 10)).status).toBe(201);
    expect(await grant(hope, 't-hope', 10)).toEqual({ status: 403, body: { message: NOT_YOURSELF } });
    expect(await ledger('t-out')).toEqual(['deducted -5', 'earned 30']);
    expect(await ledger('t-member')).toEqual(['earned 10']);
    expect(await ledger('t-hope')).toEqual([]);
  });
});

describe('Granting points — admins, and people who have left', () => {
  it('refuses an admin who is also on the staff list a grant or a deduction on their own points', async () => {
    await db.insert(pointsTransactions).values({
      id: 'ada-1', teacherId: 't-ada', kind: 'earned', label: 'Earlier grant', delta: 50, balanceAfter: 50, date: '2026-01-05', createdAt: NOW,
    });
    for (const amount of [10, -10]) {
      expect(await grant(ada, 't-ada', amount), String(amount)).toEqual({ status: 403, body: { message: NOT_YOURSELF } });
    }
    expect(await ledger('t-ada')).toEqual(['earned 50']);
  });

  it('lets an admin grant points to, or take points off, anyone else', async () => {
    expect((await grant(ada, 't-out', 20)).status).toBe(201);
    const off = await grant(ada, 't-out', -5);
    expect(off.status).toBe(201);
    expect(off.body).toMatchObject({ kind: 'deducted', delta: -5, balanceAfter: 15 });
    expect(await ledger('t-out')).toEqual(['deducted -5', 'earned 20']);
  });

  it('refuses a grant or a deduction for someone whose Last Working Day has passed — even from an admin or whole-school HR', async () => {
    await db.insert(pointsTransactions).values({
      id: 'lea-1', teacherId: 't-left', kind: 'earned', label: 'Before leaving', delta: 40, balanceAfter: 40, date: '2026-01-05', createdAt: NOW,
    });
    const left = { status: 403, body: { message: 'Lea Leaver has left, so their points can’t change.' } };
    expect(await grant(ada, 't-left', 10)).toEqual(left);
    expect(await grant(ada, 't-left', -10)).toEqual(left);
    expect(await grant(hope, 't-left', 10)).toEqual(left);
    expect(await grant(hope, 't-left', -10)).toEqual(left);
    expect(await ledger('t-left')).toEqual(['earned 40']);
  });
});
