import { describe, it, expect, beforeAll, beforeEach, afterAll } from 'vitest';
import { eq } from 'drizzle-orm';
import { db, pool } from '../../db/client.js';
import {
  authRoleModules, authRoleViews, authRoles, notifications, pointsRewardItems, pointsTransactionChanges, pointsTransactions, positions,
  rewardRedemptions, systemSettings, teachers, userAuthRoles, users,
} from '../../db/schema.js';
import { BRANCHES_SETTING } from '../../services/branches.logic.js';
import { staffPointsFor } from '../../services/pointsStaff.service.js';
import { pointsActorOf } from '../../services/pointsAccess.service.js';
import { malaysiaDate } from '../../services/staffAccess.service.js';
import { resetTables } from './testDb.js';
import { anonymous, signIn, startLiveServer, type Caller, type LiveServer } from './liveServer.js';
import { PASSWORD, activeUser } from '../fixtures/users.js';

// HR's staff points list and HR's page of one person (FB-102 B10), over real HTTP through the real login: who may open the
// list, whose points are on it (their staff scope, never themselves), current staff or those who have left, what each row
// adds up to (the same balance and "earned this month" the person's own points show; the last grant from grants only), and
// what the reader may do (whether they hold "Grant points", and on each row and page why they may not change those points —
// ADR 0042: only from above in the reporting line, or an admin).
//
//   Lee Lead (t-lead, built-in Team Lead)   ← Mia Member (signs in; display name "Mimi"; two branches), Nia New (no points yet),
//                                             Sol Soon (leaving in a month), Max Moved-on (left 10 days ago)
//   Cleo Clerk (t-clerk, school-built HR role without "Grant points")  ← Hana Helper
//   Gil Giver (t-giver, "Grant points" without the HR module)          ← Gus Junior
//   Wendy Wide (t-wendy, whole-school HR without "Grant points"), Hope HR (t-hope, built-in HR Manager),
//   Ada Admin (t-ada, an admin on the staff list), Bea Boss (an admin with no staff record), Tina Teacher (t-tina, no access
//   role), Otto Outsider (t-out, nobody's team), Tia Today (t-tia, today is her Last Working Day), Rex Removed (t-rex, removed).

const STAMP = new Date('2026-01-01T00:00:00Z');
const DAY_MS = 86_400_000;
/** Today on the Malaysian calendar, and a Malaysian day `n` days from it, as the date picker saves it (midnight UTC). */
const TODAY = malaysiaDate(new Date());
const dayFromToday = (n: number) => new Date(Date.parse(`${TODAY}T00:00:00Z`) + n * DAY_MS);
/** The 15th of the month before this Malaysian month (December when it is January), and of the month before that. */
const [YEAR, MONTH] = TODAY.split('-').map(Number);
const LAST_MONTH = new Date(Date.UTC(YEAR, MONTH - 2, 15)).toISOString().slice(0, 10);
const TWO_MONTHS_AGO = new Date(Date.UTC(YEAR, MONTH - 3, 15)).toISOString().slice(0, 10);

const teacher = (id: string, name: string, over: Partial<typeof teachers.$inferInsert> = {}) =>
  ({ id, name, color: '#7c3aed', createdAt: STAMP, updatedAt: STAMP, ...over });
const READER_ONLY = { status: 403, body: { message: 'Staff happiness points are for HR with “Grant happiness points” or whole-school HR.' } };

type Who = 'lead' | 'clerk' | 'giver' | 'wendy' | 'hope' | 'ada' | 'boss' | 'tina' | 'mia';
let server: LiveServer;
const by = {} as Record<Who, Caller>;

beforeAll(async () => {
  await resetTables(
    notifications, rewardRedemptions, pointsTransactionChanges, pointsTransactions, pointsRewardItems,
    userAuthRoles, authRoleViews, authRoleModules, authRoles, users, teachers, positions,
  );
  await db.delete(systemSettings).where(eq(systemSettings.key, BRANCHES_SETTING));
  await db.insert(systemSettings).values({
    id: 'set-pts-branches', key: BRANCHES_SETTING, value: [{ id: 'br-a', name: 'Bukit Indah' }, { id: 'br-b', name: 'Skudai' }] as never, updatedAt: STAMP,
  });
  await db.insert(positions).values({ positionId: 'P-SENIOR', name: 'Senior Teacher', authRoleId: null, createdAt: STAMP, updatedAt: STAMP });
  await db.insert(teachers).values([
    teacher('t-lead', 'Lee Lead'),
    // Mia works at both branches (listed out of order) and one that no longer exists.
    teacher('t-member', 'Mia Member', { reportsToTeacherId: 't-lead', positionId: 'P-SENIOR', branchIds: ['br-b', 'br-gone', 'br-a'] as never }),
    teacher('t-nia', 'Nia New', { reportsToTeacherId: 't-lead' }),
    teacher('t-sol', 'Sol Soon', { reportsToTeacherId: 't-lead', resignedAt: dayFromToday(30) }),
    teacher('t-max', 'Max Moved-on', { reportsToTeacherId: 't-lead', resignedAt: dayFromToday(-10) }),
    teacher('t-clerk', 'Cleo Clerk'), teacher('t-helper', 'Hana Helper', { reportsToTeacherId: 't-clerk' }),
    teacher('t-giver', 'Gil Giver'), teacher('t-gus', 'Gus Junior', { reportsToTeacherId: 't-giver' }),
    teacher('t-wendy', 'Wendy Wide'), teacher('t-hope', 'Hope HR'), teacher('t-ada', 'Ada Admin'), teacher('t-tina', 'Tina Teacher'),
    teacher('t-out', 'Otto Outsider'), teacher('t-tia', 'Tia Today', { resignedAt: dayFromToday(0) }),
    teacher('t-rex', 'Rex Removed', { isActive: false }),
  ]);
  // Roles the school built: the HR module without "Grant points"; "Grant points" without the HR module; whole-school HR alone.
  await db.insert(authRoles).values([
    { id: 'role-hr-clerk', name: 'HR Clerk', createdAt: STAMP, updatedAt: STAMP },
    { id: 'role-points-only', name: 'Points only', createdAt: STAMP, updatedAt: STAMP },
    { id: 'role-hr-wide', name: 'Whole-school HR, no points', createdAt: STAMP, updatedAt: STAMP },
  ]);
  await db.insert(authRoleModules).values([
    { id: 'arm-clerk-hr', authRoleId: 'role-hr-clerk', module: 'HR', createdAt: STAMP },
    { id: 'arm-wide-hr', authRoleId: 'role-hr-wide', module: 'HR', createdAt: STAMP },
  ]);
  await db.insert(authRoleViews).values([
    { id: 'arv-points-only', authRoleId: 'role-points-only', view: 'HR_POINTS_GRANT', createdAt: STAMP },
    { id: 'arv-wide-all', authRoleId: 'role-hr-wide', view: 'HR_SEE_ALL_STAFF', createdAt: STAMP },
  ]);
  const accounts: [Who, string | null, Partial<typeof users.$inferInsert>][] = [
    ['lead', 't-lead', { authRoleId: 'builtin:TEAM_LEAD' }], ['clerk', 't-clerk', { authRoleId: 'role-hr-clerk' }],
    ['giver', 't-giver', { authRoleId: 'role-points-only' }], ['wendy', 't-wendy', { authRoleId: 'role-hr-wide' }],
    ['hope', 't-hope', { authRoleId: 'builtin:HR_MANAGER' }], ['ada', 't-ada', { role: 'ADMIN' }], ['boss', null, { role: 'ADMIN' }],
    ['tina', 't-tina', {}], ['mia', 't-member', { displayName: 'Mimi' }],
  ];
  for (const [who, teacherId, extra] of accounts) {
    await db.insert(users).values(await activeUser({ id: `u-${who}`, email: `${who}@kindertech.test`, name: who, role: 'USER', teacherId, ...extra }));
  }
  await db.insert(pointsRewardItems).values([
    { id: 'r-coffee', icon: 'mug', label: 'Coffee treat', cost: 80, createdAt: STAMP, updatedAt: STAMP },
    { id: 'r-tea', icon: 'mug', label: 'Tea set', cost: 40, createdAt: STAMP, updatedAt: STAMP },
  ]);
  server = await startLiveServer();
  for (const [who] of accounts) by[who] = await signIn(server.base, `${who}@kindertech.test`, PASSWORD);
}, 120_000);
beforeEach(async () => { await resetTables(notifications, rewardRedemptions, pointsTransactionChanges, pointsTransactions); });
afterAll(async () => {
  await db.delete(systemSettings).where(eq(systemSettings.key, BRANCHES_SETTING));
  await server?.close();
  await pool.end();
});

interface Row {
  teacherId: string; name: string; positionName: string | null; balance: number; earnedThisMonth: number;
  lastGrant: { date: string; label: string } | null; lastWorkingDay: string | null; hasLeft: boolean; changeRefusal: string | null;
}
interface StaffList { staff: Row[]; leftCount: number; viewer: { canGrant: boolean; scope: 'team' | 'all'; onStaff: boolean } }
const list = async (who: Caller, left = false) => {
  const r = await who.call('GET', `/api/points/staff${left ? '?left=1' : ''}`);
  expect(r.status).toBe(200);
  return r.body as StaffList;
};
const ids = (l: { staff: Row[] }) => l.staff.map(s => s.teacherId);
const rowOf = async (teacherId: string, left = false) => (await list(by.hope, left)).staff.find(s => s.teacherId === teacherId)!;
/** A ledger row written straight to the table, on a given Malaysian day; its label is its id. */
const ledgerRow = (
  id: string, teacherId: string, kind: typeof pointsTransactions.$inferInsert['kind'], delta: number, date: string, createdAt = new Date(),
) => db.insert(pointsTransactions).values({ id, teacherId, kind, label: id, delta, balanceAfter: 0, date, createdAt });
const pointsPage = async (who: Caller, teacherId: string) => {
  const r = await who.call('GET', `/api/teachers/${teacherId}/points`);
  expect(r.status).toBe(200);
  return r.body;
};

const CURRENT = ['t-ada', 't-clerk', 't-giver', 't-gus', 't-helper', 't-hope', 't-lead', 't-member', 't-nia', 't-out', 't-sol', 't-tia', 't-tina', 't-wendy'];

describe('HR’s staff points list — who may open it (B10)', () => {
  it('lets in a Team Lead with “Grant points”, whole-school HR with or without “Grant points”, and an admin — both the current list and those who have left', async () => {
    for (const who of ['lead', 'wendy', 'hope', 'ada', 'boss'] as const) {
      for (const path of ['/api/points/staff', '/api/points/staff?left=1']) {
        expect((await by[who].call('GET', path)).status, `${who} ${path}`).toBe(200);
      }
    }
  });

  it('refuses a plain teacher, a Team Lead whose role has the HR module but not “Grant points” (even for their own team), and “Grant points” without the HR module, saying who it is for', async () => {
    for (const who of ['tina', 'clerk', 'giver', 'mia'] as const) {
      for (const path of ['/api/points/staff', '/api/points/staff?left=1']) {
        expect(await by[who].call('GET', path), `${who} ${path}`).toEqual(READER_ONLY);
      }
    }
    expect((await anonymous(server.base).call('GET', '/api/points/staff')).status).toBe(401);
  });

  it('tells each reader whether they hold “Grant points”, whether they see their team or everyone, and whether they are on the staff list', async () => {
    const viewers = Object.fromEntries(await Promise.all(
      (['lead', 'wendy', 'hope', 'ada', 'boss'] as const).map(async who => [who, (await list(by[who])).viewer]),
    ));
    expect(viewers).toEqual({
      lead: { canGrant: true, scope: 'team', onStaff: true },
      wendy: { canGrant: false, scope: 'all', onStaff: true },
      hope: { canGrant: true, scope: 'all', onStaff: true },
      ada: { canGrant: true, scope: 'all', onStaff: true },
      // An admin with no staff record of their own.
      boss: { canGrant: true, scope: 'all', onStaff: false },
    });
    // The left list says the same.
    expect((await list(by.lead, true)).viewer).toEqual(viewers.lead);
  });
});

describe('HR’s staff points list — whose points are on it (B10)', () => {
  it('shows a Team Lead only the people below them in the reporting line, sorted by name — never themselves, nor anyone outside their line', async () => {
    const current = await list(by.lead);
    expect(current.staff.map(s => s.name)).toEqual(['Mia Member', 'Nia New', 'Sol Soon']);
    const left = await list(by.lead, true);
    expect(ids(left)).toEqual(['t-max']);
    // Only the leavers in their own line are counted — Rex, outside it, isn't.
    expect(current.leftCount).toBe(1);
    expect(left.leftCount).toBe(1);
  });

  it('shows whole-school HR (with or without “Grant points”) and an admin every current member of staff — except themselves when they are on the staff list', async () => {
    const everyoneBut = (me: string | null) => CURRENT.filter(id => id !== me).sort();
    expect(ids(await list(by.hope)).sort()).toEqual(everyoneBut('t-hope'));
    expect(ids(await list(by.wendy)).sort()).toEqual(everyoneBut('t-wendy'));
    expect(ids(await list(by.ada)).sort()).toEqual(everyoneBut('t-ada'));
    expect(ids(await list(by.boss)).sort()).toEqual(everyoneBut(null));
  });

  it('lists current staff by default and, with ?left=1, those who have left — a Last Working Day that has passed, or a removed record — counting the leavers either way', async () => {
    const current = await list(by.hope);
    const left = await list(by.hope, true);
    expect(ids(left)).toEqual(['t-max', 't-rex']);
    expect(left.staff.every(s => s.hasLeft)).toBe(true);
    expect(current.staff.some(s => s.hasLeft)).toBe(false);
    expect(current.leftCount).toBe(2);
    expect(left.leftCount).toBe(2);
    // Anything but "1" is the current list.
    expect(ids((await by.hope.call('GET', '/api/points/staff?left=0')).body)).toEqual(ids(current));
  });

  it('keeps someone on the current list on their Last Working Day and before it, showing that day; a leaver shows the day they left', async () => {
    const current = await list(by.hope);
    expect(current.staff.find(s => s.teacherId === 't-tia')).toMatchObject({ lastWorkingDay: TODAY, hasLeft: false });
    expect(current.staff.find(s => s.teacherId === 't-sol')).toMatchObject({ lastWorkingDay: malaysiaDate(dayFromToday(30)), hasLeft: false });
    expect(current.staff.find(s => s.teacherId === 't-member')).toMatchObject({ lastWorkingDay: null });
    expect(await rowOf('t-max', true)).toMatchObject({ lastWorkingDay: malaysiaDate(dayFromToday(-10)), hasLeft: true });
  });

  it('sends the list, the count of leavers and what the reader may do; for each person their id, name, position, balance, this month’s earned points, last grant, Last Working Day, whether they have left and why the reader may not change their points — nothing else', async () => {
    const body = await list(by.hope);
    expect(Object.keys(body).sort()).toEqual(['leftCount', 'staff', 'viewer']);
    expect(Object.keys(body.staff[0]).sort()).toEqual(['balance', 'changeRefusal', 'earnedThisMonth', 'hasLeft', 'lastGrant', 'lastWorkingDay', 'name', 'positionName', 'teacherId']);
    // The list names people by their staff record, not their display name.
    expect(body.staff.find(s => s.teacherId === 't-member')).toMatchObject({ name: 'Mia Member', positionName: 'Senior Teacher' });
    expect(body.staff.find(s => s.teacherId === 't-nia')).toMatchObject({ positionName: null });
  });
});

describe('HR’s staff points list — who may change whose points (ADR 0042; AC-PTS-138, 140)', () => {
  const reasons = async (who: Who, left = false) => Object.fromEntries((await list(by[who], left)).staff.map(r => [r.teacherId, r.changeRefusal]));

  it('tells whole-school HR with “Grant points” but nobody below them that they may change nobody’s points — though everyone is listed', async () => {
    const hope = await reasons('hope');
    expect(Object.keys(hope).sort()).toEqual(CURRENT.filter(id => id !== 't-hope'));
    // Otto has no Reports-to; everyone else reports to someone who isn't Hope.
    const expected = Object.fromEntries(Object.keys(hope).map(id => [id, ['t-out', 't-lead', 't-clerk', 't-giver', 't-wendy', 't-ada', 't-tina', 't-tia'].includes(id) ? 'noManager' : 'notInLine']));
    expect(hope).toEqual(expected);
    expect(Object.values(hope)).not.toContain(null);
  });

  it('lets a Team Lead change the points of his own line only — and says so on every row', async () => {
    expect(await reasons('lead')).toEqual({ 't-member': null, 't-nia': null, 't-sol': null });
    expect(await reasons('lead', true)).toEqual({ 't-max': 'left' });
  });

  it('lets an admin change everyone’s points but their own and those who have left; whole-school HR without “Grant points” no one’s', async () => {
    expect(new Set(Object.values(await reasons('ada')))).toEqual(new Set([null]));
    expect(new Set(Object.values(await reasons('boss')))).toEqual(new Set([null]));
    expect(new Set(Object.values(await reasons('boss', true)))).toEqual(new Set(['left']));
    expect(new Set(Object.values(await reasons('wendy')))).toEqual(new Set(['noGrant']));
  });
});

describe('HR’s staff points list — what each row adds up to (B10)', () => {
  it('shows the same balance and this month’s earned points as the person’s own points, after grants, a deduction, a redemption and a refund', async () => {
    // Lee grants: Mia reports to him (ADR 0042).
    expect((await by.lead.call('POST', '/api/teachers/t-member/points/grant', { amount: 100, label: 'Great term' })).status).toBe(201);
    expect((await by.lead.call('POST', '/api/teachers/t-member/points/grant', { amount: 50, label: 'Open day help' })).status).toBe(201);
    expect((await by.lead.call('POST', '/api/teachers/t-member/points/grant', { amount: -20, label: 'Granted twice' })).status).toBe(201);
    await ledgerRow('last-month', 't-member', 'earned', 25, LAST_MONTH);
    expect((await by.mia.call('POST', '/api/teachers/t-member/rewards/redeem', { rewardId: 'r-coffee', cost: 80 })).status).toBe(201);
    const tea = await by.mia.call('POST', '/api/teachers/t-member/rewards/redeem', { rewardId: 'r-tea', cost: 40 });
    expect(tea.status).toBe(201);
    expect((await by.hope.call('POST', `/api/redemptions/${tea.body.id}/cancel`, { reason: 'Out of stock' })).status).toBe(200);
    // Every kind of row the person can have so far is on their ledger.
    const kinds = (await db.select().from(pointsTransactions).where(eq(pointsTransactions.teacherId, 't-member'))).map(r => r.kind).sort();
    expect(kinds).toEqual(['deducted', 'earned', 'earned', 'earned', 'redeemed', 'redeemed', 'refunded']);

    const own = (await pointsPage(by.hope, 't-member')).balance;
    const row = await rowOf('t-member');
    expect(row).toMatchObject({
      balance: 100 + 50 - 20 + 25 - 80 - 40 + 40, earnedThisMonth: 150, lastGrant: { date: TODAY, label: 'Open day help' },
    });
    expect({ balance: row.balance, earnedThisMonth: row.earnedThisMonth }).toEqual({ balance: own.current, earnedThisMonth: own.earnedThisMonth });
    // The leader's list reads the same figures — and Lee, above Mia, may change them while Hope may not.
    expect(row.changeRefusal).toBe('notInLine');
    expect((await list(by.lead)).staff.find(s => s.teacherId === 't-member')).toEqual({ ...row, changeRefusal: null });
  });

  it('takes the last grant from grants only — a later deduction, spend or refund doesn’t move it — and the latest day, whatever order the rows were written in', async () => {
    await ledgerRow('g-last-month', 't-member', 'earned', 40, LAST_MONTH);
    await ledgerRow('g-older', 't-member', 'earned', 30, TWO_MONTHS_AGO);
    await ledgerRow('d-today', 't-member', 'deducted', -5, TODAY);
    await ledgerRow('s-today', 't-member', 'redeemed', -10, TODAY);
    await ledgerRow('r-today', 't-member', 'refunded', 10, TODAY);
    expect(await rowOf('t-member')).toMatchObject({ lastGrant: { date: LAST_MONTH, label: 'g-last-month' }, balance: 65, earnedThisMonth: 0 });
  });

  it('takes the grant written last when there were several on the latest grant day', async () => {
    const at = (minute: number) => new Date(Date.parse(`${TODAY}T01:00:00Z`) + minute * 60_000);
    await ledgerRow('morning', 't-member', 'earned', 10, TODAY, at(0));
    await ledgerRow('afternoon', 't-member', 'earned', 10, TODAY, at(300));
    await ledgerRow('lunch', 't-member', 'earned', 10, TODAY, at(180));
    await ledgerRow('evening-deduction', 't-member', 'deducted', -5, TODAY, at(500));
    await ledgerRow('older-but-written-last', 't-member', 'earned', 10, LAST_MONTH, at(600));
    expect((await rowOf('t-member')).lastGrant).toEqual({ date: TODAY, label: 'afternoon' });
  });

  it('counts only grants dated this Malaysian month as earned this month — not last month’s, and not a deduction or refund this month', async () => {
    await ledgerRow('g-last', 't-member', 'earned', 25, LAST_MONTH);
    await ledgerRow('g-now', 't-member', 'earned', 10, TODAY);
    await ledgerRow('d-now', 't-member', 'deducted', -5, TODAY);
    await ledgerRow('r-now', 't-member', 'refunded', 7, TODAY);
    expect(await rowOf('t-member')).toMatchObject({ earnedThisMonth: 10, balance: 37, lastGrant: { date: TODAY, label: 'g-now' } });
  });

  it('turns to the new month at midnight in Malaysia: just after midnight on 1 January, a grant dated 1 January counts and one dated 31 December doesn’t', async () => {
    await ledgerRow('dec-31', 't-member', 'earned', 30, '2026-12-31');
    await ledgerRow('jan-1', 't-member', 'earned', 12, '2027-01-01');
    const admin = { id: 'u-boss', role: 'ADMIN', teacherId: null };
    const actor = await pointsActorOf(admin);
    const mia = async (now: Date) => (await staffPointsFor(admin, { left: false, actor, now })).staff.find(s => s.teacherId === 't-member')!;
    // 12:30am on 1 January 2027 in Malaysia — still 31 December in UTC.
    expect(await mia(new Date('2026-12-31T16:30:00Z'))).toMatchObject({ earnedThisMonth: 12, balance: 42 });
    // 11:59pm on 31 December in Malaysia.
    expect(await mia(new Date('2026-12-31T15:59:00Z'))).toMatchObject({ earnedThisMonth: 30, balance: 42 });
  });

  it('reads 0, 0 and no last grant for someone with no points history', async () => {
    await ledgerRow('someone-else', 't-member', 'earned', 10, TODAY);
    expect(await rowOf('t-nia')).toMatchObject({ balance: 0, earnedThisMonth: 0, lastGrant: null });
  });

  it('keeps a leaver’s balance and last grant on the left list', async () => {
    await ledgerRow('max-grant', 't-max', 'earned', 60, LAST_MONTH);
    expect(await rowOf('t-max', true)).toMatchObject({ balance: 60, earnedThisMonth: 0, lastGrant: { date: LAST_MONTH, label: 'max-grant' } });
  });
});

describe('HR’s page of one person’s points (B10)', () => {
  it('names their real name beside the name the app calls them, their position, their branches and their Last Working Day', async () => {
    expect(await pointsPage(by.hope, 't-member')).toMatchObject({
      name: 'Mimi', fullName: 'Mia Member', positionName: 'Senior Teacher', lastWorkingDay: null, hasLeft: false,
      // In the school's branch order; a branch that no longer exists is left out.
      branchNames: ['Bukit Indah', 'Skudai'],
    });
    expect(await pointsPage(by.hope, 't-sol')).toMatchObject({
      name: 'Sol Soon', fullName: 'Sol Soon', positionName: null, branchNames: [], lastWorkingDay: malaysiaDate(dayFromToday(30)), hasLeft: false,
    });
    // Today is Tia's Last Working Day: she hasn't left yet.
    expect(await pointsPage(by.hope, 't-tia')).toMatchObject({ lastWorkingDay: TODAY, hasLeft: false });
    expect(await pointsPage(by.hope, 't-max')).toMatchObject({ lastWorkingDay: malaysiaDate(dayFromToday(-10)), hasLeft: true });
  });

  it('lets the person’s manager change their points on the page, and says why not for anyone else — whole-school HR outside the line, no “Grant points” (AC-PTS-139, 140)', async () => {
    const reason = async (who: Who, teacherId = 't-member') => (await pointsPage(by[who], teacherId)).viewer;
    // Mia reports to Lee.
    expect(await reason('lead')).toEqual({ changeRefusal: null });
    expect(await reason('ada')).toEqual({ changeRefusal: null });
    expect(await reason('boss')).toEqual({ changeRefusal: null });
    // Hope (whole-school HR with “Grant points”) has nobody below her; Wendy (whole-school HR) lacks the function.
    expect(await reason('hope')).toEqual({ changeRefusal: 'notInLine' });
    expect(await reason('wendy')).toEqual({ changeRefusal: 'noGrant' });
    // Otto reports to nobody: only an admin.
    expect(await reason('hope', 't-out')).toEqual({ changeRefusal: 'noManager' });
    expect(await reason('ada', 't-out')).toEqual({ changeRefusal: null });
  });

  it('lets nobody change their own points on their page — HR Manager, admin or the staff member — nor the points of someone who has left (AC-PTS-139)', async () => {
    expect((await pointsPage(by.hope, 't-hope')).viewer).toEqual({ changeRefusal: 'own' });
    expect((await pointsPage(by.ada, 't-ada')).viewer).toEqual({ changeRefusal: 'own' });
    expect((await pointsPage(by.mia, 't-member')).viewer).toEqual({ changeRefusal: 'own' });
    for (const who of ['hope', 'ada', 'boss', 'lead', 'wendy'] as const) {
      expect((await pointsPage(by[who], 't-max')).viewer, who).toEqual({ changeRefusal: 'left' });
    }
  });

  it('counts a removed staff record as left on their page, as the list does — so nobody may change their points there', async () => {
    expect(await rowOf('t-rex', true)).toMatchObject({ hasLeft: true, changeRefusal: 'left' });
    expect(await pointsPage(by.hope, 't-rex')).toMatchObject({ hasLeft: true, viewer: { changeRefusal: 'left' } });
  });

  it('refuses a grant, a deduction, a correction or a removal on a removed staff record — even from an HR Manager or an admin — as the page says', async () => {
    await ledgerRow('rex-grant', 't-rex', 'earned', 20, LAST_MONTH);
    const left = { status: 403, body: { message: 'Rex Removed has left, so their happiness points can’t change.' } };
    for (const who of ['hope', 'boss'] as const) {
      for (const amount of [10, -5]) {
        expect(await by[who].call('POST', '/api/teachers/t-rex/points/grant', { amount, label: 'Late thanks' }), `${who} ${amount}`).toEqual(left);
      }
      expect(await by[who].call('PATCH', '/api/transactions/rex-grant', { amount: 40, reason: 'Entered wrongly' }), who).toEqual(left);
      expect(await by[who].call('POST', '/api/transactions/rex-grant/remove', { reason: 'Entered wrongly' }), who).toEqual(left);
    }
    const ledger = (await db.select().from(pointsTransactions).where(eq(pointsTransactions.teacherId, 't-rex'))).map(r => `${r.kind} ${r.delta}`);
    expect(ledger).toEqual(['earned 20']);
  });
});
