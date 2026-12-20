import { describe, it, expect, beforeAll, afterAll } from 'vitest';
import { db, pool } from '../../db/client.js';
import { departments, pointsTransactions, positions, teachers, users } from '../../db/schema.js';
import { getTeacherPoints } from '../../controllers/points.controller.js';
import { standingsFor } from '../../services/pointsStandings.service.js';
import { resetTables } from './testDb.js';
import { reqWith, res } from './http.js';

// The Leaderboard's All time board on the real test database (points-rewards.md BR-PTS-18, 19, 52 to 54; AC-PTS-45, 47,
// 50). `standingsFor` is called with a fixed `now`, so "today" — who has left, which month is This month — is pinned,
// with no faked clock. Over HTTP, and the gate: hr.pointsStandings.
//
// Who is on the board is the tick on each staff record (ADR 0042; BR-PTS-124) — Pat and Max are ticked off. Positions: A1–A4
// (Academic), M1 (Management). Today is 15 December 2026, noon in Malaysia.
//   Amy Tan "Amy" (A1)   Oct 30 + Dec 20 granted; in December also a deduction (−10), a spend (−15) and its refund (+15)
//   Bob Lim (A2)         Dec 40
//   Rio Riser (A3)       15 in June 2025 (before he was on the board) + 10 in November 2026
//   Lia Left (A1)        200 in September + 10 in December; her last working day was 10 December — passed
//   Tia Today (A1)       5 in July; her last working day is today — not passed yet
//   Pat Promoted (A4)    150 in August, granted while on the board; ticked off since
//   Max Manager (M1)     150 in August; ticked off

const NOW = new Date('2026-01-01T00:00:00Z');
const TODAY_NOON = new Date('2026-12-15T04:00:00Z'); // 15 December 2026, noon in Malaysia
const TODAY_LAST_MINUTE = new Date('2026-12-15T15:59:00Z'); // 23:59 on 15 December in Malaysia
const TOMORROW_MIDNIGHT = new Date('2026-12-15T16:00:00Z'); // 00:00 on 16 December in Malaysia (still the 15th in UTC)
const NEW_YEAR_7AM = new Date('2026-12-31T23:00:00Z'); // 1 January 2027, 7 am in Malaysia (still 31 December in UTC)

const teacher = (id: string, name: string, positionId: string, resignedAt: Date | null = null, onLeaderboard = true) =>
  ({ id, name, color: '#7c3aed', positionId, resignedAt, onLeaderboard, createdAt: NOW, updatedAt: NOW });
let n = 0;
const tx = (teacherId: string, date: string, delta: number, kind: 'earned' | 'deducted' | 'refunded' | 'redeemed' = 'earned') =>
  ({ id: `tx-${++n}`, teacherId, kind, label: kind, delta, balanceAfter: 0, date, createdAt: NOW });

beforeAll(async () => {
  await resetTables(pointsTransactions, users, teachers, positions, departments);
  await db.insert(departments).values([
    { departmentId: 'ACADEMIC', name: 'Academic', createdAt: NOW, updatedAt: NOW },
    { departmentId: 'MGMT', name: 'Management', isManagement: true, createdAt: NOW, updatedAt: NOW },
  ]);
  const position = (positionId: string, departmentId: string, titleWeight: number) =>
    ({ positionId, departmentId, name: positionId, titleWeight, inCareerProgression: true, createdAt: NOW, updatedAt: NOW });
  await db.insert(positions).values([
    position('A1', 'ACADEMIC', 1), position('A2', 'ACADEMIC', 2), position('A3', 'ACADEMIC', 3), position('A4', 'ACADEMIC', 4),
    position('M1', 'MGMT', 10),
  ]);
  await db.insert(teachers).values([
    teacher('t-amy', 'Amy Tan', 'A1'), teacher('t-bob', 'Bob Lim', 'A2'), teacher('t-rio', 'Rio Riser', 'A3'),
    teacher('t-lia', 'Lia Left', 'A1', new Date('2026-12-10T00:00:00Z')),
    teacher('t-tia', 'Tia Today', 'A1', new Date('2026-12-14T16:30:00Z')), // 00:30 on 15 December in Malaysia
    teacher('t-pat', 'Pat Promoted', 'A4', null, false), teacher('t-max', 'Max Manager', 'M1', null, false),
  ]);
  await db.insert(users).values({
    id: 'u-amy', email: 'amy@kindertech.test', role: 'USER', teacherId: 't-amy', name: 'Amy Tan', displayName: 'Amy',
    passwordHash: 'x', activated: true, createdAt: NOW, updatedAt: NOW,
  });
  await db.insert(pointsTransactions).values([
    tx('t-amy', '2026-10-10', 30), tx('t-amy', '2026-12-03', 20), tx('t-amy', '2026-12-04', -10, 'deducted'),
    tx('t-amy', '2026-12-05', -15, 'redeemed'), tx('t-amy', '2026-12-06', 15, 'refunded'),
    tx('t-bob', '2026-12-02', 40),
    tx('t-rio', '2025-06-01', 15), tx('t-rio', '2026-11-03', 10),
    tx('t-lia', '2026-09-01', 200), tx('t-lia', '2026-12-05', 10),
    tx('t-tia', '2026-07-01', 5),
    tx('t-pat', '2026-08-01', 150), tx('t-max', '2026-08-01', 150),
  ]);
}, 60_000);
afterAll(async () => { await pool.end(); });

/** Each listed row as 'rank name pts'. */
const listed = (rows: { rank: number; displayName: string; pts: number }[]) => rows.map(r => `${r.rank} ${r.displayName} ${r.pts}`);
async function earnedInTotal(teacherId: string) {
  const r = res();
  // Read by the person themselves: the route always has a signed-in reader (whose rights the reply's viewer flags show, B10).
  await getTeacherPoints(reqWith({ params: { teacherId }, user: { id: 'u-self', email: 'self@kindertech.test', role: 'USER', teacherId } }), r);
  return (r.body.balance as { lifetimeEarned: number }).lifetimeEarned;
}

describe('The Leaderboard — All time against This month', () => {
  it('ranks Amy 1st with 50 and Bob 2nd with 40 on All time, and Bob 1st with 40 and Amy 2nd with 20 on This month (AC-PTS-45)', async () => {
    const all = await standingsFor('t-amy', 'all', true, TODAY_NOON);
    expect(all.period).toEqual({ start: null, end: '2026-12-15', label: 'All time', kind: 'all' });
    expect(listed(all.rows).slice(0, 2)).toEqual(['1 Amy 50', '2 Bob Lim 40']);
    const month = await standingsFor('t-amy', 'current', true, TODAY_NOON);
    expect(month.period.kind).toBe('current');
    expect(listed(month.rows).slice(0, 2)).toEqual(['1 Bob Lim 40', '2 Amy 20']);
  });

  it('gives Amy the same All time figure as “points earned in total” on her Rewards page — her deduction, spend and refund change neither (AC-PTS-45)', async () => {
    const all = await standingsFor('t-amy', 'all', true, TODAY_NOON);
    const amy = all.rows.find(r => r.teacherId === 't-amy')!;
    expect(amy.pts).toBe(50);
    expect(await earnedInTotal('t-amy')).toBe(amy.pts);
  });
});

describe('The Leaderboard — who is on All time (BR-PTS-53)', () => {
  it('leaves out someone whose last working day has passed and anyone ticked off the Leaderboard — and sends no team total (AC-PTS-47, 141, 145, 146)', async () => {
    const all = await standingsFor('t-amy', 'all', true, TODAY_NOON);
    expect(listed(all.rows)).toEqual(['1 Amy 50', '2 Bob Lim 40', '3 Rio Riser 25', '4 Tia Today 5']);
    for (const off of ['t-lia', 't-pat', 't-max']) expect(JSON.stringify(all), off).not.toContain(off);
    expect(all.team).toBeNull();
  });

  it('keeps each of them their own points in their own history (AC-PTS-47)', async () => {
    expect(await earnedInTotal('t-lia')).toBe(210);
    expect(await earnedInTotal('t-pat')).toBe(150);
    expect(await earnedInTotal('t-max')).toBe(150);
  });

  it('counts every point of someone on the board today, also those granted before they were on it (AC-PTS-47)', async () => {
    const all = await standingsFor('t-rio', 'all', true, TODAY_NOON);
    expect(all.rows.find(r => r.teacherId === 't-rio')).toMatchObject({ rank: 3, pts: 25, isMe: true });
  });

  it('keeps a leaver on This month for the month she worked, while All time already leaves her out', async () => {
    const month = await standingsFor('t-lia', 'current', true, TODAY_NOON);
    expect(listed(month.rows)).toEqual(['1 Bob Lim 40', '2 Amy 20', '3 Lia Left 10']);
    const all = await standingsFor('t-lia', 'all', true, TODAY_NOON);
    expect(all).toMatchObject({ onBoard: false, me: null });
  });

  it('keeps someone on All time through their last working day, and drops them at midnight Malaysia time', async () => {
    const lastMinute = await standingsFor('t-amy', 'all', true, TODAY_LAST_MINUTE);
    expect(lastMinute.rows.map(r => r.teacherId)).toContain('t-tia');
    const midnight = await standingsFor('t-amy', 'all', true, TOMORROW_MIDNIGHT);
    expect(midnight.rows.map(r => r.teacherId)).not.toContain('t-tia');
    expect(midnight.period.end).toBe('2026-12-16');
  });
});

describe('The Leaderboard — the new year in Malaysia', () => {
  it('at 7 am on 1 January in Malaysia, This month (January) has no December points and All time still includes them (AC-PTS-50)', async () => {
    const january = await standingsFor('t-amy', 'current', true, NEW_YEAR_7AM);
    expect(january.period).toEqual({ start: '2027-01-01', end: '2027-01-31', label: 'January 2027', kind: 'current' });
    expect(january.rows).toEqual([]);
    expect(january.me).toMatchObject({ teacherId: 't-amy', rank: 0, pts: 0 });
    const all = await standingsFor('t-amy', 'all', true, NEW_YEAR_7AM);
    expect(all.period.end).toBe('2027-01-01');
    // Tia's last working day (15 December) has passed by now.
    expect(listed(all.rows)).toEqual(['1 Amy 50', '2 Bob Lim 40', '3 Rio Riser 25']);
  });
});
