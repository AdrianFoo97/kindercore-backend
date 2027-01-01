import { describe, it, expect, beforeAll, afterAll, vi } from 'vitest';
import { and, eq, inArray } from 'drizzle-orm';
import { db, pool } from '../../db/client.js';
import { careerRecords, leads, notifications, operatingCosts, packages, positions, profitSharePublications, sensitiveAccessLogs, studentEnrollments, students, systemSettings, teachers, userAuthRoles, users } from '../../db/schema.js';
import { BOARD_SWITCH_KEYS } from '../../services/noticeKinds.logic.js';
import { SHOW_DAYS_SETTING } from '../../services/staffNotices.logic.js';
import { resetTables } from './testDb.js';
import { signIn, startLiveServer, type Caller, type LiveServer } from './liveServer.js';
import { PASSWORD, activeUser } from '../fixtures/users.js';

// Analysis → Profit Sharing → publish a month's team pool, over real HTTP: only the
// Finance Manager may publish or take back (not even the Principal); staff
// see a month on Pay only once it's published, and are told when it is.
// Since the annual bonus is published on its own (ADR 0090; BR-POOL-42, 52) this publishes
// the target and the team pool only: a body still carrying the bonus is refused, and the
// annual bonus on Pay follows its own publish (finance.annualBonusPublish), not this one.

const NOW = new Date('2026-01-01T00:00:00Z');
const PAST_YEAR = 2025; // every month finished
// Staff may look at the last four quarters only (ADR 0064): the clock starts in December 2025, so Q1 2025 is one of them.
// It keeps running (shouldAdvanceTime), and each publish or take-back moves it a second on (aSecondLater): a publish and its
// take-back must get different times, or which came last is a guess.
const TODAY = new Date('2025-12-15T02:00:00Z');
const FUTURE_YEAR = 2099; // no month finished
const TINA_TEACHER = 't-tina';

let server: LiveServer;
let fiona: Caller; // Finance Manager
let pat: Caller; // Principal
let tina: Caller; // Teacher

beforeAll(async () => {
  vi.useFakeTimers({ toFake: ['Date'], shouldAdvanceTime: true });
  vi.setSystemTime(TODAY);
  // A finished month with no revenue misses its target (MISSED below): clear the children, fees and costs other files
  // leave behind, or their 2025 revenue turns this file's suggestions into a hit.
  await resetTables(studentEnrollments, students, leads, packages, operatingCosts);
  await resetTables(notifications, profitSharePublications, sensitiveAccessLogs, userAuthRoles, users, careerRecords, teachers, positions);
  await db.insert(positions).values({ positionId: 'P-T', name: 'Teacher', createdAt: NOW, updatedAt: NOW } as never);
  await db.insert(teachers).values({ id: TINA_TEACHER, name: 'Tina Teacher', color: '#7c3aed', positionId: 'P-T', createdAt: NOW, updatedAt: NOW } as never);
  await db.insert(users).values([
    await activeUser({ id: 'u-fiona', email: 'fiona@kindertech.test', name: 'Fiona Finance', role: 'USER' }),
    await activeUser({ id: 'u-pat', email: 'pat@kindertech.test', name: 'Pat Principal', role: 'USER' }),
    await activeUser({ id: 'u-tina', email: 'tina@kindertech.test', name: 'Tina Teacher', role: 'USER', teacherId: TINA_TEACHER }),
  ]);
  await db.insert(userAuthRoles).values([
    { id: 'uar-fiona', userId: 'u-fiona', authRoleId: 'builtin:FINANCE_MANAGER', createdAt: NOW },
    { id: 'uar-pat', userId: 'u-pat', authRoleId: 'builtin:PRINCIPAL', createdAt: NOW },
    { id: 'uar-tina', userId: 'u-tina', authRoleId: 'builtin:TEACHER', createdAt: NOW },
  ]);
  server = await startLiveServer();
  [fiona, pat, tina] = await Promise.all(['fiona', 'pat', 'tina'].map(n => signIn(server.base, `${n}@kindertech.test`, PASSWORD)));
}, 120_000);
afterAll(async () => {
  vi.useRealTimers();
  // The staff notice board reads the publications, of any year (ADR 0092): leave none behind for the next file.
  await resetTables(notifications, profitSharePublications);
  await server?.close();
  await pool.end();
});

type Figures = { hit: boolean; pool: number };
const overview = async (year: number) => (await fiona.call('GET', `/api/profit-sharing/publications?year=${year}`)).body;
/** The month's suggestion as the Finance panel shows it (ADR 0069). */
const suggestionFor = async (year: number, month: number): Promise<Figures> => {
  const m = (await overview(year)).months[month];
  return m ? { hit: m.liveHit, pool: m.livePool } : { hit: false, pool: 0 };
};
/** Each write a second after the one before. The fake clock only steps every 20 ms of real time (shouldAdvanceTime), so a
 *  publish and a quick take-back could get the same time — and the history, read in time order, couldn't tell which came last. */
const aSecondLater = () => { vi.setSystemTime(Date.now() + 1000); };
/** Publish as the panel does: the suggestion it showed as `seen`, and what was chosen (the suggestion unless changed). */
const publish = async (who: Caller, year: number, month: number, choice: Partial<Figures> & { reason?: string | null; seen?: Figures } = {}) => {
  const seen = choice.seen ?? await suggestionFor(year, month);
  const { seen: _seen, ...rest } = choice;
  aSecondLater();
  return who.call('POST', `/api/profit-sharing/publications/${year}/${month}/publish`, { ...seen, ...rest, seen });
};
const monthRows = (month: number) => db.select().from(profitSharePublications)
  .where(and(eq(profitSharePublications.year, PAST_YEAR), eq(profitSharePublications.month, month)));
const unpublish = (who: Caller, year: number, month: number, reason: string) => {
  aSecondLater();
  return who.call('POST', `/api/profit-sharing/publications/${year}/${month}/unpublish`, { reason });
};
const tinasPools = async () => (await tina.call('GET', `/api/teachers/${TINA_TEACHER}/pay-pools?year=${PAST_YEAR}&quarter=0`)).body;
const tinasQuarter = async () => (await tinasPools()).teamPool;
const publishedFlags = (months: { published: boolean }[]) => months.map(m => m.published);

describe('Profit sharing — publishing a month', () => {
  it('lets only the Finance Manager publish or take back — not the Principal, not a teacher', async () => {
    for (const who of [pat, tina]) {
      expect((await publish(who, PAST_YEAR, 0)).status).toBe(403);
      expect((await unpublish(who, PAST_YEAR, 0, 'x')).status).toBe(403);
    }
    expect((await tina.call('GET', `/api/profit-sharing/publications?year=${PAST_YEAR}`)).status).toBe(403);
    expect(await db.select().from(profitSharePublications)).toHaveLength(0);
  });

  it('shows staff a month’s team pool only once it’s published — the annual bonus not with it — tells them, and hides it again when taken back', async () => {
    expect((await tinasQuarter()).months.map((m: { published: boolean }) => m.published)).toEqual([false, false, false]);

    const r = await publish(fiona, PAST_YEAR, 0);
    expect(r.status).toBe(200);
    expect(r.body.months[0].published).toMatchObject({ byName: 'Fiona Finance' });
    expect((await publish(fiona, PAST_YEAR, 0)).status).toBe(409); // already published
    expect((await tinasQuarter()).months.map((m: { published: boolean }) => m.published)).toEqual([true, false, false]);
    // The annual bonus has a publish of its own (BR-POOL-42, 47): publishing the team pool doesn't publish it.
    expect(publishedFlags((await tinasPools()).annualBonus.months).some(Boolean)).toBe(false);

    const told = await db.select().from(notifications).where(eq(notifications.userId, 'u-tina'));
    expect(told.map(n => ({ kind: n.kind, link: n.link }))).toEqual([{ kind: 'PROFIT_SHARE_PUBLISHED', link: `/teachers/${TINA_TEACHER}/my-compensation/pools?quarter=${PAST_YEAR}-Q1` }]); // January's quarter (BR-POOL-53)
    expect(told[0].title).toBe(`Profit sharing for January ${PAST_YEAR} is published`);
    // No personal share is promised (BR-POOL-17): just where to look.
    expect(told[0].body).toBe('See the team pool on Pay.');

    expect((await unpublish(fiona, PAST_YEAR, 0, '   ')).status).toBe(409); // a reason is needed
    expect((await unpublish(fiona, PAST_YEAR, 0, 'Costs were entered twice')).status).toBe(200);
    expect((await tinasQuarter()).months[0].published).toBe(false);
    expect(publishedFlags((await tinasPools()).annualBonus.months).some(Boolean)).toBe(false);

    const history = (await fiona.call('GET', `/api/profit-sharing/publications?year=${PAST_YEAR}`)).body.history;
    expect(history.map((h: { action: string; reason: string | null }) => [h.action, h.reason])).toEqual([['UNPUBLISHED', 'Costs were entered twice'], ['PUBLISHED', null]]);
  });

  it('tells a teacher on Pay whether they’re in the split — eligible, not working here that year, or left out by HR — never their share', async () => {
    const eligibility = async () => { const p = await tinasPools(); return [p.teamPool.eligibility, p.annualBonus.eligibility]; };
    // Tina joined in 2026, so in 2025 she has no weight: not eligible, though she still sees the pools.
    expect(await eligibility()).toEqual(['notThisPeriod', 'notThisPeriod']);
    try {
      await db.update(teachers).set({ createdAt: new Date('2024-01-01T00:00:00Z') }).where(eq(teachers.id, TINA_TEACHER));
      await db.update(positions).set({ titleWeight: 1 }).where(eq(positions.positionId, 'P-T'));
      expect(await eligibility()).toEqual(['eligible', 'eligible']);
      // HR leaves her out of profit sharing: both pools say so, rather than "no weight".
      await db.update(teachers).set({ excludeFromProfitShare: true }).where(eq(teachers.id, TINA_TEACHER));
      const pools = await tinasPools();
      expect([pools.teamPool.eligibility, pools.annualBonus.eligibility]).toEqual(['excluded', 'excluded']);
      expect(pools.teamPool).toMatchObject({ poolAmount: 0, months: expect.any(Array) });
      const sent = JSON.stringify(pools);
      for (const secret of ['myShare', 'mySharePct', 'share', 'weight']) expect(sent, secret).not.toContain(secret);
    } finally {
      await db.update(teachers).set({ createdAt: NOW, excludeFromProfitShare: false }).where(eq(teachers.id, TINA_TEACHER));
      await db.update(positions).set({ titleWeight: 0 }).where(eq(positions.positionId, 'P-T'));
    }
  });

  it('won’t publish a month that hasn’t finished', async () => {
    expect((await publish(fiona, FUTURE_YEAR, 0)).status).toBe(409);
    expect((await publish(fiona, PAST_YEAR, 12)).status).toBe(400);
  });
});

describe('Profit sharing — publishing with a chosen target and amounts (ADR 0069; AC-POOL-26 to 31)', () => {
  // With no money recorded for ${PAST_YEAR}, every month's suggestion is a miss at RM 0 (and RM 0 if Hit is picked).
  const MISSED = { hit: false, pool: 0 };

  it('publishes exactly the suggestion with no reason — the suggestion saved beside it, the same figures, not marked changed', async () => {
    expect(await suggestionFor(PAST_YEAR, 2)).toEqual(MISSED);
    const r = await publish(fiona, PAST_YEAR, 2);
    expect(r.status).toBe(200);
    expect(r.body.months[2].published).toMatchObject({ hit: false, poolAmount: 0, reason: null, suggested: MISSED, overridden: false });
    const [row] = await monthRows(2);
    // No bonus is written on a team pool published after the split (ADR 0090).
    expect(row).toMatchObject({
      action: 'PUBLISHED', hit: false, poolAmount: '0.00', annualBonusAmount: null,
      suggestedHit: false, suggestedPoolAmount: '0.00', suggestedAnnualBonusAmount: null, reason: null,
    });
  });

  it('publishes a missed month as Hit with Finance’s own amounts and a reason — and staff see that hit and amount on Pay (AC-POOL-27, 29)', async () => {
    const r = await publish(fiona, PAST_YEAR, 3, { hit: true, pool: 1500, reason: '  Late invoice counted in the wrong month  ' });
    expect(r.status).toBe(200);
    expect(r.body.months[3].published).toMatchObject({
      hit: true, poolAmount: 1500, reason: 'Late invoice counted in the wrong month', suggested: MISSED, overridden: true,
    });
    const [row] = await monthRows(3);
    expect(row).toMatchObject({ hit: true, poolAmount: '1500.00', annualBonusAmount: null, suggestedHit: false, suggestedPoolAmount: '0.00' });
    // April is in Q2: Tina sees it hit, with Finance's pool — never the suggestion.
    const q2 = (await tina.call('GET', `/api/teachers/${TINA_TEACHER}/pay-pools?year=${PAST_YEAR}&quarter=1`)).body.teamPool;
    expect(q2.months[0]).toMatchObject({ monthIdx: 3, hit: true, published: true });
    expect(q2.poolAmount).toBe(1500);
  });

  it('refuses a change from the suggestion with no reason — 400, and nothing is saved (AC-POOL-28)', async () => {
    for (const reason of [undefined, null, '   ']) {
      const r = await publish(fiona, PAST_YEAR, 4, { hit: true, pool: 100, reason });
      expect([r.status, r.body.message], String(reason)).toEqual([400, 'Give a reason for the change.']);
    }
    expect(await monthRows(4)).toEqual([]);
  });

  it('refuses with SUGGESTION_CHANGED when the suggestion moved since the panel showed it — and a miss with money in it (409, 400)', async () => {
    const stale = await publish(fiona, PAST_YEAR, 4, { seen: { hit: true, pool: 900 }, ...MISSED });
    expect([stale.status, stale.body]).toEqual([409, { code: 'SUGGESTION_CHANGED', message: 'The figures changed while you were publishing. Check the new suggestion.' }]);
    const miss = await publish(fiona, PAST_YEAR, 4, { hit: false, pool: 50, reason: 'Owner asked' });
    expect([miss.status, miss.body.message]).toEqual([400, 'A missed month puts nothing in the pool.']);
    const over = await publish(fiona, PAST_YEAR, 4, { hit: true, pool: 1_000_000.01, reason: 'Typo' });
    expect([over.status, over.body.message]).toEqual([400, 'Up to RM 1,000,000.00.']);
    expect(await monthRows(4)).toEqual([]);
  });

  it('keeps every publish and take-back in the history, each with its reason and whether it differed from the suggestion (AC-POOL-30)', async () => {
    expect((await publish(fiona, PAST_YEAR, 6)).status).toBe(200);
    expect((await unpublish(fiona, PAST_YEAR, 6, 'Costs were entered twice')).status).toBe(200);
    expect((await publish(fiona, PAST_YEAR, 6, { hit: true, pool: 800.5, reason: 'Agreed with the owner' })).status).toBe(200);
    const july = (await overview(PAST_YEAR)).history.filter((h: { month: number }) => h.month === 6);
    expect(july.map((h: { action: string; reason: string | null; overridden: boolean; poolAmount: number | null; hit: boolean | null }) =>
      [h.action, h.reason, h.overridden, h.poolAmount, h.hit])).toEqual([
      ['PUBLISHED', 'Agreed with the owner', true, 800.5, true],
      ['UNPUBLISHED', 'Costs were entered twice', false, null, null],
      ['PUBLISHED', null, false, 0, false],
    ]);
  });

  it('publishes a month once when two publishes of it arrive at the same time — the other is told it’s already published (409)', async () => {
    const [a, b] = await Promise.all([
      publish(fiona, PAST_YEAR, 7, { seen: MISSED }),
      publish(fiona, PAST_YEAR, 7, { seen: MISSED, hit: true, pool: 10, reason: 'Second tab' }),
    ]);
    expect([a.status, b.status].sort()).toEqual([200, 409]);
    expect([a, b].find(r => r.status === 409)!.body.message).toBe('This month is already published.');
    expect((await monthRows(7)).filter(r => r.action === 'PUBLISHED')).toHaveLength(1);
  });

  it('refuses a publish that still carries the annual bonus — a tab open from before the split — with “Reload…”, saving nothing (409)', async () => {
    const seen = await suggestionFor(PAST_YEAR, 9);
    for (const body of [
      { ...seen, bonus: 0, seen: { ...seen, bonus: 0 } },
      { ...seen, seen: { ...seen, bonus: 0 } },
      { ...seen, bonus: 0, seen },
    ]) {
      const r = await fiona.call('POST', `/api/profit-sharing/publications/${PAST_YEAR}/9/publish`, body);
      expect([r.status, r.body.message], JSON.stringify(body)).toEqual([409, 'Reload: the annual bonus is now published on its own page']);
    }
    expect(await monthRows(9)).toEqual([]);
  });
});

// The Team pool row of an older year (ADR 0092; staff-noticeboard.md BR-NB-119, 136; AC-NB-153): Past notices keeps it
// whatever the year, named with its year, and the quarter it opens answers — no longer only the last four quarters.
describe('Profit sharing — an older month on the notice board, and the quarter it opens (ADR 0092; AC-NB-153)', () => {
  const BOARD_SETTINGS = [BOARD_SWITCH_KEYS.TEAM_POOL, SHOW_DAYS_SETTING];
  const poolRows = (items: any[]) => items.filter(i => i.type === 'TEAM_POOL').map(i => ({ year: i.year, month: i.month, quarter: i.quarter, title: i.title }));
  afterAll(async () => {
    vi.setSystemTime(TODAY);
    await db.delete(systemSettings).where(inArray(systemSettings.key, BOARD_SETTINGS));
    await resetTables(notifications, profitSharePublications); // May 2025 would stay in everyone's Past notices
  });

  it('keeps May 2025’s team pool in Past notices on 10 February 2027 — “May 2025’s team pool is published”, opening Q2 2025 — and that quarter answers with only the months published', async () => {
    await resetTables(notifications, profitSharePublications);
    await db.delete(systemSettings).where(inArray(systemSettings.key, BOARD_SETTINGS));
    expect((await publish(fiona, PAST_YEAR, 4)).status).toBe(200); // May 2025, published in December 2025

    vi.setSystemTime(new Date('2027-02-10T02:00:00Z')); // 10 AM, 10 February 2027 in Malaysia: the last four are Q2 2026 to Q1 2027
    tina = await signIn(server.base, 'tina@kindertech.test', PASSWORD);
    const board = await tina.call('GET', '/api/staff-notices');
    const past = await tina.call('GET', '/api/staff-notices/past');
    expect([board.status, past.status]).toEqual([200, 200]);
    expect(poolRows(board.body)).toEqual([]);
    expect(poolRows(past.body)).toEqual([{ year: 2025, month: 4, quarter: '2025-Q2', title: 'May 2025’s team pool is published' }]);

    const q2 = await tina.call('GET', `/api/teachers/${TINA_TEACHER}/pay-pools?year=2025&quarter=1`);
    expect([q2.status, q2.body.year, q2.body.quarterIdx]).toEqual([200, 2025, 1]);
    expect(publishedFlags(q2.body.teamPool.months)).toEqual([false, true, false]);
  });
});
