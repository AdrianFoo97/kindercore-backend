import { describe, it, expect, beforeAll, beforeEach, afterAll, vi } from 'vitest';
import { db, pool } from '../../db/client.js';
import { inArray } from 'drizzle-orm';
import { positions, profitSharePublications, sensitiveAccessLogs, systemSettings, teacherAppraisals, teachers, userAuthRoles, users } from '../../db/schema.js';
import { lastQuarters } from '../../services/payPools.service.js';
import { resetTables } from './testDb.js';
import { signIn, startLiveServer, type Caller, type LiveServer } from './liveServer.js';
import { PASSWORD, activeUser } from '../fixtures/users.js';

// Staff app → Profit Sharing Pool: which quarters a staff member may look at (ADR 0064; pay-pools.md). The server sends
// the last four quarters (Malaysia time), oldest first, and refuses any other — so an old or future quarter's team
// figures can't be read by changing the address. With no quarter asked for, it answers the latest of the four with a
// month Finance has published, else this quarter. The clock is fixed in Malaysia's 10 February 2027 (Q1 2027), so the
// four run over the year's end: Q2 2026 to Q1 2027. Over real HTTP; only the publications are written straight in.

const TODAY = new Date('2027-02-10T02:00:00Z'); // 10 AM, 10 February 2027 in Malaysia
const NOW = new Date('2026-01-01T00:00:00Z');
const TINA = 't-tina';
const REFUSAL = 'Pick one of the last four quarters.';
const MIN_KEYS = ['profit_share_min_appraisal', 'annual_bonus_min_appraisal'];

let server: LiveServer;
let tina: Caller;
let ada: Caller; // an admin, who may change the pools' settings

beforeAll(async () => {
  vi.useFakeTimers({ toFake: ['Date'] });
  vi.setSystemTime(TODAY);
  await resetTables(profitSharePublications, teacherAppraisals, sensitiveAccessLogs, userAuthRoles, users, teachers, positions);
  await db.delete(systemSettings).where(inArray(systemSettings.key, MIN_KEYS));
  await db.insert(positions).values({ positionId: 'P-T', name: 'Teacher', createdAt: NOW, updatedAt: NOW } as never);
  await db.insert(teachers).values({ id: TINA, name: 'Tina Teacher', color: '#7c3aed', positionId: 'P-T', createdAt: NOW, updatedAt: NOW } as never);
  await db.insert(users).values([
    await activeUser({ id: 'u-tina', email: 'tina@kindertech.test', name: 'Tina Teacher', role: 'USER', teacherId: TINA }),
    await activeUser({ id: 'u-ada', email: 'ada@kindertech.test', name: 'Ada Admin', role: 'ADMIN' }),
  ]);
  await db.insert(userAuthRoles).values([{ id: 'uar-tina', userId: 'u-tina', authRoleId: 'builtin:TEACHER', createdAt: NOW }]);
  server = await startLiveServer();
  [tina, ada] = await Promise.all(['tina', 'ada'].map(n => signIn(server.base, `${n}@kindertech.test`, PASSWORD)));
}, 120_000);
beforeEach(async () => {
  await resetTables(profitSharePublications, teacherAppraisals);
  await db.delete(systemSettings).where(inArray(systemSettings.key, MIN_KEYS));
});
afterAll(async () => { await db.delete(systemSettings).where(inArray(systemSettings.key, MIN_KEYS)); vi.useRealTimers(); await server?.close(); await pool.end(); });

const pools = (query = '') => tina.call('GET', `/api/teachers/${TINA}/pay-pools${query}`);
let seq = 0;
/** Finance's publish (or take-back) of a month, as the publish endpoint stores it. */
const record = (year: number, month: number, action: 'PUBLISHED' | 'UNPUBLISHED' = 'PUBLISHED') => db.insert(profitSharePublications).values({
  id: `pub-${++seq}`, year, month, action, poolAmount: action === 'PUBLISHED' ? '1000.00' : null, annualBonusAmount: action === 'PUBLISHED' ? '400.00' : null,
  hit: action === 'PUBLISHED' ? true : null, reason: action === 'UNPUBLISHED' ? 'Entered twice' : null, byUserId: 'u-fiona', byName: 'Fiona Finance',
  createdAt: new Date(NOW.getTime() + seq * 1000),
} as never);
const FOUR = [{ year: 2026, quarterIdx: 1 }, { year: 2026, quarterIdx: 2 }, { year: 2026, quarterIdx: 3 }, { year: 2027, quarterIdx: 0 }];

describe('Pay pools — which quarters staff may see (ADR 0064)', () => {
  it('refuses a quarter outside the last four — the one before, one ahead, last year’s same quarter, nonsense — with “Pick one of the last four quarters.” and no figures', async () => {
    for (const q of ['?year=2026&quarter=0', '?year=2027&quarter=1', '?year=2026&quarter=4', '?year=2025&quarter=3', '?year=abc&quarter=1', '?year=2027', '?quarter=0']) {
      const r = await pools(q);
      expect([q, r.status, r.body.message]).toEqual([q, 400, REFUSAL]);
      expect(r.body).not.toHaveProperty('teamPool');
    }
  });

  it('answers each of the last four quarters asked for — the oldest and this one included', async () => {
    for (const q of FOUR) {
      const r = await pools(`?year=${q.year}&quarter=${q.quarterIdx}`);
      expect(r.status).toBe(200);
      expect([r.body.year, r.body.quarterIdx]).toEqual([q.year, q.quarterIdx]);
    }
  });

  it('sends the last four quarters, oldest first, over the year’s end — Q2 2026 to Q1 2027', async () => {
    expect((await pools()).body.quarters).toEqual(FOUR);
    expect(lastQuarters(2026, 3)).toEqual([{ year: 2026, quarterIdx: 0 }, { year: 2026, quarterIdx: 1 }, { year: 2026, quarterIdx: 2 }, { year: 2026, quarterIdx: 3 }]);
    expect(lastQuarters(2027, 1)).toEqual([{ year: 2026, quarterIdx: 2 }, { year: 2026, quarterIdx: 3 }, { year: 2027, quarterIdx: 0 }, { year: 2027, quarterIdx: 1 }]);
  });

  it('opens on this quarter while nothing in the four is published', async () => {
    await record(2026, 0); // January 2026: Q1, before the four
    const r = await pools();
    expect([r.status, r.body.year, r.body.quarterIdx]).toEqual([200, 2027, 0]);
  });

  it('opens on the latest of the four with a published month — Q3 2026 when August is the last published, Q4 when October is', async () => {
    await record(2026, 4); // May: Q2
    await record(2026, 7); // August: Q3
    expect([(await pools()).body.year, (await pools()).body.quarterIdx]).toEqual([2026, 2]);
    await record(2026, 9); // October: Q4
    expect([(await pools()).body.year, (await pools()).body.quarterIdx]).toEqual([2026, 3]);
  });

  it('doesn’t count a month Finance took back — it opens on the quarter before', async () => {
    await record(2026, 7); // August: Q3
    await record(2026, 9); // October: Q4…
    await record(2026, 9, 'UNPUBLISHED'); // …taken back
    expect([(await pools()).body.year, (await pools()).body.quarterIdx]).toEqual([2026, 2]);
  });
});

// ADR 0066 (FB-145): each pool page shows the person's own average appraisal against a minimum the school sets — display
// only, the split doesn't change. The quarter's average runs to its last month, or this month if earlier; the year's is
// year to date. No score = not met.
describe('Pay pools — her own average appraisal against the school’s minimum (ADR 0066)', () => {
  const score = (year: number, month: number, value: number) => db.insert(teacherAppraisals).values({
    id: `ap-${year}-${month}`, teacherId: TINA, year, month, score: value, createdAt: NOW, updatedAt: NOW,
  } as never);
  const setMin = (key: string, value: unknown) => ada.call('PATCH', `/api/settings/${key}`, { value });

  it('gives a past quarter the average of its three months and the year all of it — 67 against the default 60, met', async () => {
    await score(2026, 9, 70); await score(2026, 10, 50); await score(2026, 11, 80); // Q4 2026: 66.7
    await score(2026, 3, 40); // April: in the year, not the quarter
    const r = (await pools('?year=2026&quarter=3')).body;
    expect(r.teamPool.appraisal).toEqual({ min: 60, average: 67, met: true });
    expect(r.annualBonus.appraisal).toEqual({ min: 60, average: 60, met: true }); // (70 + 50 + 80 + 40) / 4
  });

  it('counts this quarter only up to this month — a score already entered for March doesn’t count on 10 February', async () => {
    await score(2027, 0, 55); await score(2027, 2, 100);
    const r = (await pools('?year=2027&quarter=0')).body;
    expect(r.teamPool.appraisal).toEqual({ min: 60, average: 55, met: false });
    expect(r.annualBonus.appraisal).toEqual({ min: 60, average: 55, met: false });
  });

  it('says not met with no score yet in the period — a new joiner isn’t treated as meeting it', async () => {
    expect((await pools('?year=2026&quarter=1')).body.teamPool.appraisal).toEqual({ min: 60, average: null, met: false });
  });

  it('follows the minimum the school saves for each pool, and reads one it can’t understand as 60', async () => {
    await score(2026, 9, 70);
    expect((await setMin('profit_share_min_appraisal', 75)).status).toBe(200);
    expect((await setMin('annual_bonus_min_appraisal', '65')).status).toBe(200);
    let r = (await pools('?year=2026&quarter=3')).body;
    expect([r.teamPool.appraisal, r.annualBonus.appraisal]).toEqual([{ min: 75, average: 70, met: false }, { min: 65, average: 70, met: true }]);
    await db.update(systemSettings).set({ value: 'abc' as never }).where(inArray(systemSettings.key, ['profit_share_min_appraisal']));
    r = (await pools('?year=2026&quarter=3')).body;
    expect(r.teamPool.appraisal.min).toBe(60);
  });

  it('refuses a minimum that isn’t a whole number from 1 to 100 with “Use a whole number from 1 to 100.” and keeps the one saved', async () => {
    expect((await setMin('profit_share_min_appraisal', 70)).status).toBe(200);
    for (const bad of [0, 101, 60.5, -5, 'sixty', '']) {
      const r = await setMin('profit_share_min_appraisal', bad);
      expect([bad, r.status, r.body.message]).toEqual([bad, 400, 'Use a whole number from 1 to 100.']);
    }
    expect((await pools('?year=2026&quarter=3')).body.teamPool.appraisal.min).toBe(70);
  });

  it('lets only those who keep the pools’ settings change the minimum — not a teacher', async () => {
    expect((await tina.call('PATCH', '/api/settings/profit_share_min_appraisal', { value: 1 })).status).toBe(403);
    expect((await pools('?year=2026&quarter=3')).body.teamPool.appraisal.min).toBe(60);
  });
});
