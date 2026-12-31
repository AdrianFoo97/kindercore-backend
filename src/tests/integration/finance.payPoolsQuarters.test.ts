import { describe, it, expect, beforeAll, beforeEach, afterAll, vi } from 'vitest';
import { db, pool } from '../../db/client.js';
import { inArray } from 'drizzle-orm';
import { positions, profitSharePublications, sensitiveAccessLogs, systemSettings, teacherAppraisals, teachers, userAuthRoles, users } from '../../db/schema.js';
import { lastQuarters } from '../../services/payPools.service.js';
import { resetTables } from './testDb.js';
import { signIn, startLiveServer, type Caller, type LiveServer } from './liveServer.js';
import { PASSWORD, activeUser } from '../fixtures/users.js';

// Staff app → Profit Sharing Pool: which quarters a staff member may look at (ADR 0064, 0092; pay-pools.md BR-POOL-19, 53).
// The server sends the last four quarters (Malaysia time), oldest first. It answers those four, and any quarter from the
// first year anything was published (team pool or annual bonus) up to this one — the period a bell or board line opens —
// adding an older one first to the list; it refuses a later quarter or an earlier year, so a future or empty period can't
// be read by changing the address. A year alone opens that year (its last quarter, or this one), for the Annual Bonus
// page. With nothing asked for, it answers this quarter and year in Malaysia (BR-POOL-14; ADR 0092), published or not. The clock is fixed in Malaysia's 10 February 2027 (Q1 2027), so the
// four run over the year's end: Q2 2026 to Q1 2027. Over real HTTP; only the publications are written straight in.

const TODAY = new Date('2027-02-10T02:00:00Z'); // 10 AM, 10 February 2027 in Malaysia
const NOW = new Date('2026-01-01T00:00:00Z');
const TINA = 't-tina';
const REFUSAL = 'Nothing is published for that period. Pick another one.';
const UNREADABLE = 'Pick a valid year and quarter.';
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
  await pool.query('DELETE FROM `AnnualBonusPublication`');
  await db.delete(systemSettings).where(inArray(systemSettings.key, MIN_KEYS));
});
afterAll(async () => { await pool.query('DELETE FROM `AnnualBonusPublication`'); await db.delete(systemSettings).where(inArray(systemSettings.key, MIN_KEYS)); vi.useRealTimers(); await server?.close(); await pool.end(); });

const pools = (query = '') => tina.call('GET', `/api/teachers/${TINA}/pay-pools${query}`);
let seq = 0;
/** Finance's publish (or take-back) of a month, as the publish endpoint stores it. */
const record = (year: number, month: number, action: 'PUBLISHED' | 'UNPUBLISHED' = 'PUBLISHED') => db.insert(profitSharePublications).values({
  id: `pub-${++seq}`, year, month, action, poolAmount: action === 'PUBLISHED' ? '1000.00' : null, annualBonusAmount: action === 'PUBLISHED' ? '400.00' : null,
  hit: action === 'PUBLISHED' ? true : null, reason: action === 'UNPUBLISHED' ? 'Entered twice' : null, byUserId: 'u-fiona', byName: 'Fiona Finance',
  createdAt: new Date(NOW.getTime() + seq * 1000),
} as never);
/** Finance's publish of a month's annual bonus, in the bonus's own table (ADR 0090). */
const recordBonus = (year: number, month: number) => pool.query(
  'INSERT INTO `AnnualBonusPublication` (`id`, `year`, `month`, `action`, `amount`, `hit`, `suggestedHit`, `suggestedAmount`, `reason`, `byUserId`, `byName`, `copiedFromId`, `createdAt`) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)',
  [`ab-${++seq}`, year, month, 'PUBLISHED', '400.00', 1, 1, '400.00', null, 'u-fiona', 'Fiona Finance', null, new Date(NOW.getTime() + seq * 1000)]);
const FOUR = [{ year: 2026, quarterIdx: 1 }, { year: 2026, quarterIdx: 2 }, { year: 2026, quarterIdx: 3 }, { year: 2027, quarterIdx: 0 }];
const publishedFlags = (months: { published: boolean }[]) => months.map(m => m.published);

describe('Pay pools — which quarters staff may see (ADR 0064, 0092)', () => {
  it('refuses a quarter after this one, a later year — ?year=2030 — and, with nothing published, a quarter before the last four, with “Nothing is published for that period. Pick another one.” and no figures', async () => {
    for (const q of ['?year=2026&quarter=0', '?year=2027&quarter=1', '?year=2025&quarter=3', '?year=2030', '?year=2030&quarter=0', '?year=2028']) {
      const r = await pools(q);
      expect([q, r.status, r.body.message]).toEqual([q, 400, REFUSAL]);
      expect(r.body).not.toHaveProperty('teamPool');
    }
  });

  it('refuses a year or quarter it can’t read — a quarter of 4, a year of “abc”, a quarter with no year, a year sent twice — with “Pick a valid year and quarter.” and no figures', async () => {
    for (const q of ['?year=2026&quarter=4', '?year=abc&quarter=1', '?quarter=0', '?year=2026&year=2027&quarter=1', '?year=2026&quarter=1.5']) {
      const r = await pools(q);
      expect([q, r.status, r.body.message]).toEqual([q, 400, UNREADABLE]);
      expect(r.body).not.toHaveProperty('teamPool');
    }
  });

  it('answers an older quarter once something was published in its year — Q2 2025 with May 2025’s team pool, only the months published — listing it first before the last four (BR-POOL-53; AC-POOL-41)', async () => {
    await record(2025, 4); // May 2025: Q2 2025, long before the four
    const r = await pools('?year=2025&quarter=1');
    expect([r.status, r.body.year, r.body.quarterIdx]).toEqual([200, 2025, 1]);
    expect(publishedFlags(r.body.teamPool.months)).toEqual([false, true, false]);
    expect(r.body.teamPool.poolAmount).toBe(1000);
    expect(r.body.quarters).toEqual([{ year: 2025, quarterIdx: 1 }, ...FOUR]);
    // Any quarter of that year opens, with nothing in it; the year before it doesn't.
    expect([(await pools('?year=2025&quarter=0')).status, (await pools('?year=2024&quarter=3')).status]).toEqual([200, 400]);
    // Opened any other way, the list is the last four as before.
    expect((await pools()).body.quarters).toEqual(FOUR);
  });

  it('counts a year with only the annual bonus published as the first year — December 2024’s bonus lets Q4 2024 open (ADR 0092)', async () => {
    await recordBonus(2024, 11);
    const r = await pools('?year=2024&quarter=3');
    expect([r.status, r.body.year, r.body.quarterIdx]).toEqual([200, 2024, 3]);
    expect(publishedFlags(r.body.annualBonus.months)[11]).toBe(true);
    expect(publishedFlags(r.body.teamPool.months)).toEqual([false, false, false]);
    expect((await pools('?year=2023&quarter=3')).status).toBe(400);
  });

  it('opens a year on its own — ?year=2026 is Q4 2026 with 2026’s annual bonus, ?year=2027 this quarter — so the Annual Bonus page needn’t trust the phone’s clock (BR-POOL-53)', async () => {
    await recordBonus(2026, 11); // December 2026's bonus, published in the new year
    let r = await pools('?year=2026');
    expect([r.status, r.body.year, r.body.quarterIdx]).toEqual([200, 2026, 3]);
    expect(publishedFlags(r.body.annualBonus.months)[11]).toBe(true);
    expect(r.body.quarters).toEqual(FOUR);
    r = await pools('?year=2027');
    expect([r.status, r.body.year, r.body.quarterIdx]).toEqual([200, 2027, 0]);
    expect(publishedFlags(r.body.annualBonus.months).some(Boolean)).toBe(false);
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

  it('opens on this quarter even when earlier quarters of the four have published months — Q1 2027 with May, August and October 2026 published (BR-POOL-14)', async () => {
    await record(2026, 4); // May: Q2
    await record(2026, 7); // August: Q3
    await record(2026, 9); // October: Q4
    const r = await pools();
    expect([r.status, r.body.year, r.body.quarterIdx]).toEqual([200, 2027, 0]);
    expect(publishedFlags(r.body.teamPool.months)).toEqual([false, false, false]);
  });

  it('doesn’t count a month Finance took back — Q4 2026 asked for shows October as not published', async () => {
    await record(2026, 7); // August: Q3
    await record(2026, 9); // October: Q4…
    await record(2026, 9, 'UNPUBLISHED'); // …taken back
    const r = await pools('?year=2026&quarter=3');
    expect([r.status, r.body.year, r.body.quarterIdx]).toEqual([200, 2026, 3]);
    expect(publishedFlags(r.body.teamPool.months)).toEqual([false, false, false]);
  });

  it('on 6 January 2027, with December 2026’s team pool and bonus published and nothing yet in 2027, opens on Q1 2027 with both pools showing nothing published — and ?year=2026 still shows Q4 2026 with December counted (AC-POOL-41; BR-POOL-14)', async () => {
    await record(2026, 11); // December 2026's team pool
    await recordBonus(2026, 11); // and its annual bonus
    vi.setSystemTime(new Date('2027-01-06T02:00:00Z')); // 10 AM, 6 January 2027 in Malaysia
    try {
      const signedIn = await signIn(server.base, 'tina@kindertech.test', PASSWORD);
      const now = await signedIn.call('GET', `/api/teachers/${TINA}/pay-pools`);
      expect([now.status, now.body.year, now.body.quarterIdx], JSON.stringify(now.body).slice(0, 200)).toEqual([200, 2027, 0]);
      expect(publishedFlags(now.body.teamPool.months), 'the team pool: nothing published yet').toEqual([false, false, false]);
      expect(publishedFlags(now.body.annualBonus.months).some(Boolean), 'the annual bonus: nothing published yet').toBe(false);
      const lastYear = await signedIn.call('GET', `/api/teachers/${TINA}/pay-pools?year=2026`);
      expect([lastYear.status, lastYear.body.year, lastYear.body.quarterIdx]).toEqual([200, 2026, 3]);
      expect(publishedFlags(lastYear.body.teamPool.months)).toEqual([false, false, true]);
      expect(publishedFlags(lastYear.body.annualBonus.months)[11], 'December 2026 counted').toBe(true);
    } finally {
      vi.setSystemTime(TODAY);
    }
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
