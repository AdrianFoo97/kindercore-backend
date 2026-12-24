import { describe, it, expect, vi, beforeAll, afterAll } from 'vitest';
import { eq } from 'drizzle-orm';
import { db, pool } from '../../db/client.js';
import { departments, pointsTransactions, positions, teachers, users } from '../../db/schema.js';
import { resetTables } from './testDb.js';
import { signIn, startLiveServer, type Caller, type LiveServer } from './liveServer.js';
import { PASSWORD, activeUser } from '../fixtures/users.js';

// The Leaderboard over real HTTP, through the real login (`GET /api/teachers/:id/points/standings`; points-rewards.md
// §6.5, BR-PTS-18, 19, 22, 42 to 49, 52 to 54; AC-PTS-12 to 14, 40, 41, 45, 48 to 50; ADR 0037). Two periods: This month
// (the default) and All time (`?period=all`). The clock is faked: mid-December 2026 in Malaysia, then 7 am on 1 January 2027.
// More All time cases (leavers, promotions, the Rewards total) with a fixed `now`: hr.pointsStandingsAllTime.
//
// Who is on the board is the tick on each staff record (ADR 0042; BR-PTS-124): the positions below no longer decide it —
// the people off the board are those ticked off. December (this month) and November (last month):
//   Ann Tan "Annie" (A1)  Dec 50 granted — plus a deduction, a refund, a lapse and a spend, none of which count
//   Ben Lim (A2)          Dec 25 + 15 = 40; Nov 90 (1st last month) — reports to Lee Lead
//   Cal Ng (A3)           Dec 30
//   Dee Day (A1)          nothing — on the board with 0 points
//   Lea Leaver (A1)       Nov 60; her last working day was 20 November
//   Sen Senior (A4), Sue Support (STAFF), Noel (no position), Bo Boss (M1): Dec 500 each — ticked off the board
//   Lee Lead (A4, built-in Team Lead), Otto Outsider (no position): viewers, ticked off.

const NOW = new Date('2026-01-01T00:00:00Z');
const MID_DECEMBER = new Date('2026-12-15T04:00:00Z'); // 15 December, noon in Malaysia
const NEW_YEAR_7AM = new Date('2026-12-31T23:00:00Z'); // 1 January 2027, 7 am in Malaysia (still 31 December in UTC)
const teacher = (id: string, name: string, positionId: string | null, extra: Partial<typeof teachers.$inferInsert> = {}) =>
  ({ id, name, color: '#7c3aed', positionId, createdAt: NOW, updatedAt: NOW, ...extra });
const OFF_BOARD = { onLeaderboard: false };
let n = 0;
const grant = (teacherId: string, date: string, delta: number, kind: 'earned' | 'deducted' | 'refunded' | 'lapsed' | 'redeemed' = 'earned') =>
  ({ id: `tx-${++n}`, teacherId, kind, label: kind, delta, balanceAfter: 0, date, createdAt: NOW });

let server: LiveServer;
const WHO = ['ann', 'ben', 'dee', 'sue', 'lead', 'otto'] as const;
const as = {} as Record<(typeof WHO)[number], Caller>;

/** Moves the clock and signs everyone in again under it (a session is checked against the faked time). */
async function at(time: Date) {
  vi.setSystemTime(time);
  for (const who of WHO) as[who] = await signIn(server.base, `${who}@kindertech.test`, PASSWORD);
}

beforeAll(async () => {
  vi.useFakeTimers({ toFake: ['Date'] });
  vi.setSystemTime(MID_DECEMBER);
  await resetTables(pointsTransactions, users, teachers, positions, departments);
  await db.insert(departments).values([
    { departmentId: 'ACADEMIC', name: 'Academic', createdAt: NOW, updatedAt: NOW },
    { departmentId: 'MGMT', name: 'Management', isManagement: true, createdAt: NOW, updatedAt: NOW },
  ]);
  const position = (positionId: string, departmentId: string, titleWeight: number, inCareerProgression = true) =>
    ({ positionId, departmentId, name: positionId, titleWeight, inCareerProgression, createdAt: NOW, updatedAt: NOW });
  await db.insert(positions).values([
    position('A1', 'ACADEMIC', 1), position('A2', 'ACADEMIC', 2), position('A3', 'ACADEMIC', 3), position('A4', 'ACADEMIC', 4),
    position('STAFF', 'ACADEMIC', 0.5, false), position('M1', 'MGMT', 10),
  ]);
  await db.insert(teachers).values([
    teacher('t-ann', 'Ann Tan', 'A1'), teacher('t-lead', 'Lee Lead', 'A4', OFF_BOARD), teacher('t-ben', 'Ben Lim', 'A2', { reportsToTeacherId: 't-lead' }),
    teacher('t-cal', 'Cal Ng', 'A3'), teacher('t-dee', 'Dee Day', 'A1'),
    teacher('t-left', 'Lea Leaver', 'A1', { resignedAt: new Date('2026-11-20T00:00:00Z') }),
    teacher('t-sen', 'Sen Senior', 'A4', OFF_BOARD), teacher('t-sup', 'Sue Support', 'STAFF', OFF_BOARD), teacher('t-nopos', 'Noel', null, OFF_BOARD),
    teacher('t-boss', 'Bo Boss', 'M1', OFF_BOARD), teacher('t-otto', 'Otto Outsider', null, OFF_BOARD),
  ]);
  await db.insert(pointsTransactions).values([
    grant('t-ann', '2026-12-03', 50), grant('t-ann', '2026-12-04', -30, 'deducted'), grant('t-ann', '2026-12-05', 200, 'refunded'),
    grant('t-ann', '2026-12-06', -10, 'lapsed'), grant('t-ann', '2026-12-07', -20, 'redeemed'),
    grant('t-ben', '2026-12-01', 25), grant('t-ben', '2026-12-31', 15), grant('t-ben', '2026-11-10', 90),
    grant('t-cal', '2026-12-10', 30), grant('t-left', '2026-11-05', 60),
    ...['t-sen', 't-sup', 't-nopos', 't-boss'].map(id => grant(id, '2026-12-02', 500)),
  ]);
  await db.insert(users).values([
    await activeUser({ id: 'u-ann', email: 'ann@kindertech.test', role: 'USER', teacherId: 't-ann', displayName: 'Annie' }),
    await activeUser({ id: 'u-ben', email: 'ben@kindertech.test', role: 'USER', teacherId: 't-ben' }),
    await activeUser({ id: 'u-dee', email: 'dee@kindertech.test', role: 'USER', teacherId: 't-dee' }),
    await activeUser({ id: 'u-sue', email: 'sue@kindertech.test', role: 'USER', teacherId: 't-sup' }),
    await activeUser({ id: 'u-lead', email: 'lead@kindertech.test', role: 'USER', teacherId: 't-lead', authRoleId: 'builtin:TEAM_LEAD' }),
    await activeUser({ id: 'u-otto', email: 'otto@kindertech.test', role: 'USER', teacherId: 't-otto' }),
  ]);
  server = await startLiveServer();
  await at(MID_DECEMBER);
}, 120_000);
afterAll(async () => { vi.useRealTimers(); await server?.close(); await pool.end(); });

const board = (who: Caller, teacherId: string, period = '') =>
  who.call('GET', `/api/teachers/${teacherId}/points/standings${period ? `?period=${period}` : ''}`);
/** Each listed row as 'rank name pts'. */
const listed = (rows: { rank: number; displayName: string; pts: number }[]) => rows.map(r => `${r.rank} ${r.displayName} ${r.pts}`);

describe('The Leaderboard — who is on it and how they rank', () => {
  it('ranks by the points granted this month — a deduction, a refund, a lapse or a spend doesn’t count (AC-PTS-12)', async () => {
    const r = await board(as.ann, 't-ann');
    expect(r.status).toBe(200);
    expect(r.body.period).toEqual({ start: '2026-12-01', end: '2026-12-31', label: 'December 2026', kind: 'current' });
    expect(listed(r.body.rows)).toEqual(['1 Annie 50', '2 Ben Lim 40', '3 Cal Ng 30']);
  });

  it('leaves off staff ticked off the Leaderboard — and their points out of the team total (AC-PTS-40, 141)', async () => {
    const r = await board(as.ann, 't-ann');
    const named = JSON.stringify(r.body);
    for (const off of ['t-sen', 't-sup', 't-nopos', 't-boss']) expect(named, off).not.toContain(off);
    // 50 + 40 + 30 on the board this month, against November's own board: Ben's 90 and the leaver Lea's 60.
    expect(r.body.team).toEqual({ totalPts: 120, vsPrevious: -30 });
    // Someone not on it can still open it: it says they aren't on it.
    const sue = await board(as.sue, 't-sup');
    expect(sue.status).toBe(200);
    expect(sue.body).toMatchObject({ onBoard: false, me: null });
    expect(listed(sue.body.rows)).toEqual(['1 Annie 50', '2 Ben Lim 40', '3 Cal Ng 30']);
  });

  it('names staff by their display name, else their full name (AC-PTS-41)', async () => {
    const r = await board(as.ben, 't-ben');
    expect(r.body.rows.map((x: { teacherId: string; displayName: string }) => [x.teacherId, x.displayName]))
      .toEqual([['t-ann', 'Annie'], ['t-ben', 'Ben Lim'], ['t-cal', 'Cal Ng']]);
  });

  it('sends each listed person’s real name with their display name (AC-PTS-41)', async () => {
    const r = await board(as.ben, 't-ben');
    expect(r.body.rows.map((x: { displayName: string; realName: string }) => [x.displayName, x.realName]))
      .toEqual([['Annie', 'Ann Tan'], ['Ben Lim', 'Ben Lim'], ['Cal Ng', 'Cal Ng']]);
  });

  it('keeps someone who left on last month’s board for the comparison, and off This month and All time', async () => {
    // Lea's 60 in November is in the team comparison (see above); she is on neither board shown in December.
    for (const period of ['', 'all']) expect(JSON.stringify((await board(as.ann, 't-ann', period)).body), period).not.toContain('t-left');
  });

  it('offers only This month and All time — Last month, or any other period asked for, answers with This month (AC-PTS-12)', async () => {
    const thisMonth = (await board(as.ann, 't-ann')).body;
    for (const period of ['previous', 'last', 'ALL', 'overall', 'current']) {
      const r = await board(as.ann, 't-ann', period);
      expect(r.status, period).toBe(200);
      expect(r.body, period).toEqual(thisMonth);
    }
    expect(thisMonth.period.kind).toBe('current');
  });
});

describe('The Leaderboard — All time', () => {
  it('ranks today’s board by every point ever granted — grants only — with no start date, no movement, no climbers and no team total (AC-PTS-45, 48, 146)', async () => {
    const r = await board(as.ann, 't-ann', 'all');
    expect(r.status).toBe(200);
    expect(r.body.period).toEqual({ start: null, end: '2026-12-15', label: 'All time', kind: 'all' });
    // Ben: November's 90 + December's 40. Annie: 50 granted, her deduction, refund, lapse and spend not counted.
    expect(listed(r.body.rows)).toEqual(['1 Ben Lim 130', '2 Annie 50', '3 Cal Ng 30']);
    expect(r.body.rows.map((x: { movement: unknown; isNew: unknown }) => [x.movement, x.isNew])).toEqual([[null, false], [null, false], [null, false]]);
    expect(r.body.climbers).toEqual([]);
    // Today's board only: Lea (left) and the four off the board with 500 each aren't listed; All time has no team total.
    for (const off of ['t-left', 't-sen', 't-sup', 't-nopos', 't-boss']) expect(JSON.stringify(r.body), off).not.toContain(off);
    expect(r.body.team).toBeNull();
  });

  it('shows no drop on All time even to the person themselves (AC-PTS-48)', async () => {
    // Ben dropped from 1st in November to 2nd this month: his own This month row says so; All time doesn't compare.
    expect((await board(as.ben, 't-ben')).body.rows.find((x: { teacherId: string }) => x.teacherId === 't-ben').movement).toBe(-1);
    const all = await board(as.ben, 't-ben', 'all');
    expect(all.body.rows.find((x: { teacherId: string }) => x.teacherId === 't-ben')).toMatchObject({ rank: 1, pts: 130, isMe: true, movement: null });
  });

  it('gives someone on the board with 0 points ever their own place with no rank, and tells someone off the board so (AC-PTS-49, 47)', async () => {
    const dee = await board(as.dee, 't-dee', 'all');
    expect(dee.body).toMatchObject({ onBoard: true, me: { teacherId: 't-dee', rank: 0, pts: 0, movement: null } });
    expect(JSON.stringify((await board(as.ann, 't-ann', 'all')).body)).not.toContain('t-dee');
    const sue = await board(as.sue, 't-sup', 'all');
    expect(sue.body).toMatchObject({ onBoard: false, me: null });
  });

  it('lets only the person, or HR for someone in their team, open All time too (selfOrTeam)', async () => {
    expect((await board(as.otto, 't-ben', 'all')).status).toBe(403);
    expect((await board(as.lead, 't-ann', 'all')).status).toBe(403);
    expect((await board(as.lead, 't-ben', 'all')).status).toBe(200);
  });
});

describe('The Leaderboard — what each person is sent', () => {
  it('sends only the listed rows, the person’s own place and the climbers — no one else’s 0 points or drop', async () => {
    const r = await board(as.ann, 't-ann');
    expect(Object.keys(r.body).sort()).toEqual(['climbers', 'me', 'onBoard', 'period', 'rows', 'team', 'toNext']);
    expect(JSON.stringify(r.body)).not.toContain('t-dee'); // on the board with 0 points: never sent to anyone else
    expect(r.body.rows.find((x: { teacherId: string }) => x.teacherId === 't-ben').movement).toBeNull(); // Ben dropped from 1st
    expect(r.body.me).toBeNull(); // Annie is in the list
    expect(r.body.climbers).toEqual([]);
  });

  it('tells each person how many more points move them up a place, and which place — nothing for 1st, for 0 points or off the board (user, 2026-12-24)', async () => {
    // This month: Annie 50, Ben 40, Cal 30, Dee 0.
    expect((await board(as.ann, 't-ann')).body.toNext).toBeNull();
    expect((await board(as.ben, 't-ben')).body.toNext).toEqual({ pts: 11, rank: 1 });
    expect((await board(as.dee, 't-dee')).body.toNext).toBeNull();
    expect((await board(as.sue, 't-sup')).body.toNext).toBeNull();
    // Only the gap is sent: nobody's points outside the list, and no one else's name with it.
    expect(Object.keys((await board(as.ben, 't-ben')).body.toNext).sort()).toEqual(['pts', 'rank']);
    // Their manager looking at Ben's board sees Ben's gap, not their own.
    expect((await board(as.lead, 't-ben')).body.toNext).toEqual({ pts: 11, rank: 1 });
  });

  it('shows someone on the board with 0 points their own place, with no rank or movement', async () => {
    const r = await board(as.dee, 't-dee');
    expect(r.body).toMatchObject({ onBoard: true, me: { teacherId: 't-dee', rank: 0, pts: 0, movement: null, isMe: true } });
    expect(listed(r.body.rows)).toEqual(['1 Annie 50', '2 Ben Lim 40', '3 Cal Ng 30']);
  });

  it('shows the person their own drop, and hides it from their manager looking at their board', async () => {
    const own = await board(as.ben, 't-ben');
    expect(own.body.rows.find((x: { teacherId: string }) => x.teacherId === 't-ben')).toMatchObject({ isMe: true, rank: 2, movement: -1 });
    const manager = await board(as.lead, 't-ben');
    expect(manager.status).toBe(200);
    expect(manager.body.rows.find((x: { teacherId: string }) => x.teacherId === 't-ben')).toMatchObject({ isMe: true, rank: 2, movement: null });
  });

  it('lets only the person, or HR for someone in their team, open their board — as before (selfOrTeam)', async () => {
    expect((await board(as.otto, 't-ben')).status).toBe(403);
    expect((await board(as.lead, 't-ann')).status).toBe(403);
    expect((await board(as.otto, 't-otto')).status).toBe(200);
  });
});

describe('The Leaderboard — Malaysian months', () => {
  it('at 7 am on 1 January in Malaysia, “This month” is January without December’s points, and All time still has them (AC-PTS-14, 50)', async () => {
    const jan = grant('t-cal', '2027-01-01', 70);
    await db.insert(pointsTransactions).values(jan);
    await at(NEW_YEAR_7AM);
    try {
      const january = await board(as.ann, 't-ann');
      expect(january.body.period).toEqual({ start: '2027-01-01', end: '2027-01-31', label: 'January 2027', kind: 'current' });
      expect(listed(january.body.rows)).toEqual(['1 Cal Ng 70']);
      // January compares with December's own board: 70 against December's 120.
      expect(january.body.team).toEqual({ totalPts: 70, vsPrevious: -50 });
      const allTime = await board(as.ann, 't-ann', 'all');
      expect(allTime.body.period).toEqual({ start: null, end: '2027-01-01', label: 'All time', kind: 'all' });
      expect(listed(allTime.body.rows)).toEqual(['1 Ben Lim 130', '2 Cal Ng 100', '3 Annie 50']);
    } finally {
      await db.delete(pointsTransactions).where(eq(pointsTransactions.id, jan.id));
      await at(MID_DECEMBER);
    }
  });
});
