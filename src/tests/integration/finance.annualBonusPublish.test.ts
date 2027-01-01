import { describe, it, expect, beforeAll, beforeEach, afterAll, vi } from 'vitest';
import { and, asc, eq } from 'drizzle-orm';
import { db, pool } from '../../db/client.js';
import {
  authRoleModules, authRoles, authRoleViews, careerRecords, notificationMutes, notifications, positions, profitSharePublications, sensitiveAccessLogs, teachers,
  userAuthRoles, users,
} from '../../db/schema.js';
import { resetAccessDedupe } from '../../services/accessLog.service.js';
import { resetTables } from './testDb.js';
import { signIn, startLiveServer, type Caller, type LiveServer } from './liveServer.js';
import { PASSWORD, activeUser } from '../fixtures/users.js';

// Analysis → Annual Bonus → publish a month, on its own (ADR 0090; pay-pools.md BR-POOL-42 to 46, 49, 50; AC-POOL-32 to 40),
// over real HTTP: only holders of "Publish the annual bonus" may publish or take back — the Finance Manager, not the
// Principal, not a teacher, and not a role that only publishes profit sharing; the same rules as the team pool's publish
// (the suggestion, a reason for any change, RM 0 to 1,000,000.00, a missed month at RM 0, one publish at a time); and
// publishing or taking back the bonus never touches the month's team pool, nor the other way round. Made-up people.

const NOW = new Date('2026-01-01T00:00:00Z');
const PAST_YEAR = 2025; // every month finished
// The clock runs from mid-December 2025 (shouldAdvanceTime), and each publish or take-back moves it a second on (aSecondLater).
const TODAY = new Date('2025-12-15T02:00:00Z');
const FUTURE_YEAR = 2099; // no month finished
const TINA_TEACHER = 't-tina';

let server: LiveServer;
let fiona: Caller; // Finance Manager — both publishes
let pat: Caller; // Principal — neither
let tina: Caller; // Teacher
let polly: Caller; // a custom role: Analysis, "Publish profit sharing" only
let bea: Caller; // a custom role: Analysis, "Publish the annual bonus" only

/** The bonus table — raw SQL, so these tests don't lean on how the schema names it. */
const bonusRows = async (month?: number) => (await pool.query(
  `SELECT * FROM \`AnnualBonusPublication\` WHERE \`year\` = ?${month === undefined ? '' : ' AND `month` = ?'} ORDER BY \`createdAt\``,
  month === undefined ? [PAST_YEAR] : [PAST_YEAR, month]))[0] as Record<string, unknown>[];
const poolRows = (month: number) => db.select().from(profitSharePublications)
  .where(and(eq(profitSharePublications.year, PAST_YEAR), eq(profitSharePublications.month, month)))
  .orderBy(asc(profitSharePublications.createdAt));

/** A custom access role with the Analysis module and the given functions, held by a new account. */
async function customRole(roleId: string, user: { id: string; email: string; name: string }, views: string[]) {
  await db.insert(authRoles).values({ id: roleId, name: roleId, sortOrder: 0, createdAt: NOW, updatedAt: NOW } as never);
  await db.insert(authRoleModules).values({ id: `${roleId}-analysis`, authRoleId: roleId, module: 'ANALYSIS', createdAt: NOW } as never);
  for (const [i, view] of views.entries()) await db.insert(authRoleViews).values({ id: `${roleId}-view-${i}`, authRoleId: roleId, view, createdAt: NOW } as never);
  await db.insert(users).values(await activeUser({ ...user, role: 'USER' }));
  await db.insert(userAuthRoles).values({ id: `uar-${user.id}`, userId: user.id, authRoleId: roleId, createdAt: NOW });
}

beforeAll(async () => {
  vi.useFakeTimers({ toFake: ['Date'], shouldAdvanceTime: true });
  vi.setSystemTime(TODAY);
  await resetTables(notifications, notificationMutes, profitSharePublications, sensitiveAccessLogs, userAuthRoles, users, careerRecords, teachers, positions,
    authRoleViews, authRoleModules, authRoles);
  await pool.query('DELETE FROM `AnnualBonusPublication`');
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
  await customRole('role-pool-only', { id: 'u-polly', email: 'polly@kindertech.test', name: 'Polly Pool' }, ['ANALYSIS_PROFIT_PUBLISH']);
  await customRole('role-bonus-only', { id: 'u-bea', email: 'bea@kindertech.test', name: 'Bea Bonus' }, ['ANALYSIS_BONUS_PUBLISH']);
  server = await startLiveServer();
  [fiona, pat, tina, polly, bea] = await Promise.all(['fiona', 'pat', 'tina', 'polly', 'bea'].map(n => signIn(server.base, `${n}@kindertech.test`, PASSWORD)));
}, 120_000);
afterAll(async () => {
  vi.useRealTimers();
  await pool.query('DELETE FROM `AnnualBonusPublication`'); // the notice board reads it: leave none behind
  await server?.close();
  await pool.end();
});

type Figures = { hit: boolean; amount: number };
/** Each write a second after the one before. The fake clock only steps every 20 ms of real time (shouldAdvanceTime), so a
 *  publish and a quick take-back could get the same time — and the history, read in time order, couldn't tell which came last. */
const aSecondLater = () => { vi.setSystemTime(Date.now() + 1000); };
const overview = async (year: number, who: Caller = fiona) => (await who.call('GET', `/api/annual-bonus/publications?year=${year}`)).body;
/** The month's suggestion as the Annual Bonus panel shows it. */
const suggestionFor = async (year: number, month: number): Promise<Figures> => {
  const m = (await overview(year)).months[month];
  return { hit: m.liveHit, amount: m.liveAmount };
};
/** Publish as the panel does: the suggestion it showed as `seen`, and what was chosen (the suggestion unless changed). */
const publish = async (who: Caller, year: number, month: number, choice: Partial<Figures> & { reason?: string | null; seen?: Figures } = {}) => {
  const seen = choice.seen ?? (year === PAST_YEAR && month < 12 ? await suggestionFor(year, month) : { hit: false, amount: 0 });
  const { seen: _seen, ...rest } = choice;
  aSecondLater();
  return who.call('POST', `/api/annual-bonus/publications/${year}/${month}/publish`, { ...seen, ...rest, seen });
};
const unpublish = (who: Caller, year: number, month: number, reason: string) => {
  aSecondLater();
  return who.call('POST', `/api/annual-bonus/publications/${year}/${month}/unpublish`, { reason });
};
/** The team pool's publish, as its panel sends it after the split: no bonus in it. */
const publishPool = async (who: Caller, month: number) => {
  const m = (await who.call('GET', `/api/profit-sharing/publications?year=${PAST_YEAR}`)).body.months[month];
  const seen = { hit: m.liveHit, pool: m.livePool };
  aSecondLater();
  return who.call('POST', `/api/profit-sharing/publications/${PAST_YEAR}/${month}/publish`, { ...seen, seen });
};
const unpublishPool = (who: Caller, month: number, reason: string) => {
  aSecondLater();
  return who.call('POST', `/api/profit-sharing/publications/${PAST_YEAR}/${month}/unpublish`, { reason });
};
// With no money recorded for 2025, every month's suggestion is a miss at RM 0.
const MISSED = { hit: false, amount: 0 };

describe('Annual bonus — who may publish it (BR-POOL-44)', () => {
  it('lets only holders of “Publish the annual bonus” publish or take back — not the Principal, a teacher, or a role that only publishes profit sharing', async () => {
    for (const who of [pat, tina, polly]) {
      expect((await publish(who, PAST_YEAR, 0, { seen: MISSED })).status).toBe(403);
      expect((await unpublish(who, PAST_YEAR, 0, 'x')).status).toBe(403);
    }
    expect(await bonusRows()).toHaveLength(0);
    // A role with only the bonus function publishes the bonus, and can't publish the team pool.
    expect((await publish(bea, PAST_YEAR, 0)).status).toBe(200);
    expect((await bea.call('POST', `/api/profit-sharing/publications/${PAST_YEAR}/0/publish`, { hit: false, pool: 0, seen: { hit: false, pool: 0 } })).status).toBe(403);
    expect(await poolRows(0)).toEqual([]);
  });

  it('shows the months to the Analysis module only — a teacher is refused — and writes each read to the access log', async () => {
    expect((await tina.call('GET', `/api/annual-bonus/publications?year=${PAST_YEAR}`)).status).toBe(403);
    await resetTables(sensitiveAccessLogs);
    resetAccessDedupe();
    const read = await fiona.call('GET', `/api/annual-bonus/publications?year=${PAST_YEAR}`);
    expect(read.status).toBe(200);
    expect(read.body.months).toHaveLength(12);
    // The log row is written after the reply goes out.
    await vi.waitFor(async () => {
      const logged = await db.select().from(sensitiveAccessLogs);
      expect(logged.map(l => [l.userId, l.area])).toEqual([['u-fiona', 'FINANCE']]);
    });
  });
});

describe('Annual bonus — publishing a month (BR-POOL-45, 46; AC-POOL-32 to 36)', () => {
  it('publishes exactly the suggestion with no reason — the suggestion kept beside it, not marked changed — in the bonus table only', async () => {
    expect(await suggestionFor(PAST_YEAR, 2)).toEqual(MISSED);
    const r = await publish(fiona, PAST_YEAR, 2);
    expect(r.status).toBe(200);
    expect(r.body.months[2].published).toMatchObject({ amount: 0, hit: false, byName: 'Fiona Finance', reason: null, suggested: MISSED, overridden: false });
    const [row] = await bonusRows(2);
    expect(row).toMatchObject({ action: 'PUBLISHED', amount: '0.00', suggestedAmount: '0.00', reason: null, copiedFromId: null });
    expect([Number(row.hit), Number(row.suggestedHit)]).toEqual([0, 0]);
    // The team pool's month is left as it was: not published.
    expect(await poolRows(2)).toEqual([]);
  });

  it('publishes a missed month as Hit with its own amount and a reason, trimmed', async () => {
    const r = await publish(fiona, PAST_YEAR, 3, { hit: true, amount: 300, reason: '  Bonus agreed with the owner  ' });
    expect(r.status).toBe(200);
    expect(r.body.months[3].published).toMatchObject({
      amount: 300, hit: true, reason: 'Bonus agreed with the owner', suggested: MISSED, overridden: true,
    });
    const [row] = await bonusRows(3);
    expect(row).toMatchObject({ amount: '300.00', suggestedAmount: '0.00', reason: 'Bonus agreed with the owner' });
  });

  it('refuses a change with no reason, a miss with money in it, more than RM 1,000,000.00 and a moved suggestion — saving nothing', async () => {
    for (const reason of [undefined, null, '   ']) {
      const r = await publish(fiona, PAST_YEAR, 4, { hit: true, amount: 100, reason });
      expect([r.status, r.body.message], String(reason)).toEqual([400, 'Give a reason for the change.']);
    }
    const miss = await publish(fiona, PAST_YEAR, 4, { hit: false, amount: 50, reason: 'Owner asked' });
    expect([miss.status, miss.body.message]).toEqual([400, 'A missed month puts nothing in the pool.']);
    const over = await publish(fiona, PAST_YEAR, 4, { hit: true, amount: 1_000_000.01, reason: 'Typo' });
    expect([over.status, over.body.message]).toEqual([400, 'Up to RM 1,000,000.00.']);
    const sen = await publish(fiona, PAST_YEAR, 4, { hit: true, amount: 10.005, reason: 'Typo' });
    expect([sen.status, sen.body.message]).toEqual([400, 'Enter an amount like 1500.00.']);
    const stale = await publish(fiona, PAST_YEAR, 4, { seen: { hit: true, amount: 900 }, ...MISSED });
    expect([stale.status, stale.body]).toEqual([409, { code: 'SUGGESTION_CHANGED', message: 'The figures changed while you were publishing. Check the new suggestion.' }]);
    expect(await bonusRows(4)).toEqual([]);
  });

  it('won’t publish a month that hasn’t finished or is already published (409), nor a month that doesn’t exist (400)', async () => {
    expect((await publish(fiona, FUTURE_YEAR, 0)).status).toBe(409);
    expect((await publish(fiona, PAST_YEAR, 12)).status).toBe(400);
    expect((await publish(fiona, PAST_YEAR, 5)).status).toBe(200);
    const again = await publish(fiona, PAST_YEAR, 5);
    expect([again.status, again.body.message]).toEqual([409, 'This month is already published.']);
  });

  it('publishes a month once when two publishes of it arrive at the same time — the other is told it’s already published (409)', async () => {
    const [a, b] = await Promise.all([
      publish(fiona, PAST_YEAR, 7, { seen: MISSED }),
      publish(fiona, PAST_YEAR, 7, { seen: MISSED, hit: true, amount: 10, reason: 'Second tab' }),
    ]);
    expect([a.status, b.status].sort()).toEqual([200, 409]);
    expect([a, b].find(r => r.status === 409)!.body.message).toBe('This month is already published.');
    expect((await bonusRows(7)).filter(r => r.action === 'PUBLISHED')).toHaveLength(1);
  });
});

describe('Annual bonus — taking a month back, and the history (BR-POOL-49, 50; AC-POOL-37, 38)', () => {
  it('takes a month back only with a reason, and keeps every publish and take-back in the history, newest first', async () => {
    expect((await publish(fiona, PAST_YEAR, 6)).status).toBe(200);
    expect((await unpublish(fiona, PAST_YEAR, 6, '   ')).status).toBe(409);
    expect((await unpublish(fiona, PAST_YEAR, 6, 'Costs were entered twice')).status).toBe(200);
    expect((await overview(PAST_YEAR)).months[6].published).toBeNull();
    expect((await publish(fiona, PAST_YEAR, 6, { hit: true, amount: 120.5, reason: 'Agreed with the owner' })).status).toBe(200);
    const july = (await overview(PAST_YEAR)).history.filter((h: { month: number }) => h.month === 6);
    expect(july.map((h: { action: string; reason: string | null; overridden: boolean; amount: number | null; hit: boolean | null; copied: boolean }) =>
      [h.action, h.reason, h.overridden, h.amount, h.hit, h.copied])).toEqual([
      ['PUBLISHED', 'Agreed with the owner', true, 120.5, true, false],
      ['UNPUBLISHED', 'Costs were entered twice', false, null, null, false],
      ['PUBLISHED', null, false, 0, false, false],
    ]);
  });
});

describe('Annual bonus and team pool — two publishes, one for each (BR-POOL-42; AC-POOL-39)', () => {
  beforeEach(async () => { await resetTables(profitSharePublications); await pool.query('DELETE FROM `AnnualBonusPublication`'); });

  it('taking the bonus back leaves the month’s team pool published, and taking the team pool back leaves the bonus published', async () => {
    expect((await publishPool(fiona, 8)).status).toBe(200);
    expect((await publish(fiona, PAST_YEAR, 8)).status).toBe(200);
    expect((await unpublish(fiona, PAST_YEAR, 8, 'Bonus figure to check')).status).toBe(200);
    expect((await fiona.call('GET', `/api/profit-sharing/publications?year=${PAST_YEAR}`)).body.months[8].published).not.toBeNull();

    expect((await publish(fiona, PAST_YEAR, 8)).status).toBe(200);
    expect((await unpublishPool(fiona, 8, 'Pool figure to check')).status).toBe(200);
    expect((await overview(PAST_YEAR)).months[8].published).not.toBeNull();
    // Each history holds only its own kind's rows.
    expect((await overview(PAST_YEAR)).history.map((h: { action: string }) => h.action)).toEqual(['PUBLISHED', 'UNPUBLISHED', 'PUBLISHED']);
    expect((await poolRows(8)).map(r => r.action)).toEqual(['PUBLISHED', 'UNPUBLISHED']);
  });

  it('writes a team pool published after the split with no bonus in it', async () => {
    expect((await publishPool(fiona, 9)).status).toBe(200);
    const [row] = await poolRows(9);
    expect([row.annualBonusAmount, row.suggestedAnnualBonusAmount]).toEqual([null, null]);
    expect(await bonusRows(9)).toEqual([]);
  });
});

/** A bonus row written straight into the table — as the start-up copy writes one (`copiedFromId`), or a plain publish. */
const bonusRow = (r: { id: string; month: number; amount: string; hit: number; copiedFromId?: string; at: Date }) => pool.query(
  'INSERT INTO `AnnualBonusPublication` (`id`, `year`, `month`, `action`, `amount`, `hit`, `suggestedHit`, `suggestedAmount`, `reason`, `byUserId`, `byName`, `copiedFromId`, `createdAt`) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)',
  [r.id, PAST_YEAR, r.month, 'PUBLISHED', r.amount, r.hit, r.hit, r.amount, null, 'u-fiona', 'Fiona Finance', r.copiedFromId ?? null, r.at]);
/** Tina's Pay → pools for 2025: the quarter (0 = Q1) for the team pool, and the whole year for the annual bonus. */
const tinasPools = async (quarter = 0) => (await tina.call('GET', `/api/teachers/${TINA_TEACHER}/pay-pools?year=${PAST_YEAR}&quarter=${quarter}`)).body;
const tinasBells = () => db.select().from(notifications).where(eq(notifications.userId, 'u-tina'));

describe('Annual bonus — what staff see on Pay, from its own publishes (BR-POOL-47; AC-POOL-32, 34, 39)', () => {
  beforeEach(async () => { await resetTables(profitSharePublications, notifications); await pool.query('DELETE FROM `AnnualBonusPublication`'); });

  it('counts a month on the Annual Bonus Pool only once its bonus is published — at the bonus’s own amount and hit, while the team pool keeps its own', async () => {
    // April: the team pool published as suggested (missed, RM 0) — the bonus not yet: April waits on the Annual Bonus Pool.
    expect((await publishPool(fiona, 3)).status).toBe(200);
    let bonus = (await tinasPools()).annualBonus;
    expect(bonus.months[3]).toMatchObject({ monthIdx: 3, published: false });
    expect([bonus.poolAmount, bonus.elapsedCount]).toEqual([0, 0]);

    // The bonus published as Hit at RM 300.00 with a reason (its own target, BR-POOL-46).
    expect((await publish(fiona, PAST_YEAR, 3, { hit: true, amount: 300, reason: 'Agreed with the owner' })).status).toBe(200);
    bonus = (await tinasPools()).annualBonus;
    expect(bonus.months[3]).toMatchObject({ monthIdx: 3, published: true, hit: true });
    expect([bonus.poolAmount, bonus.hitsCount, bonus.elapsedCount]).toEqual([300, 1, 1]);
    // The team pool keeps April as it was published: missed, RM 0 (April is in Q2).
    const team = (await tinasPools(1)).teamPool;
    expect(team.months[0]).toMatchObject({ monthIdx: 3, published: true, hit: false });
    expect(team.poolAmount).toBe(0);
    // Staff never get the suggestion, the reason or where a row came from (BR-POOL-40).
    expect(JSON.stringify(bonus)).not.toMatch(/Agreed with the owner|suggest|copied|Fiona/i);
  });

  it('shows a month Waiting again on the Annual Bonus Pool once its bonus is taken back — the team pool still counting it', async () => {
    expect((await publishPool(fiona, 4)).status).toBe(200);
    expect((await publish(fiona, PAST_YEAR, 4, { hit: true, amount: 120, reason: 'Agreed with the owner' })).status).toBe(200);
    expect((await unpublish(fiona, PAST_YEAR, 4, 'Bonus figure to check')).status).toBe(200);
    const pools = await tinasPools(1);
    expect(pools.annualBonus.months[4]).toMatchObject({ monthIdx: 4, published: false });
    expect(pools.annualBonus.poolAmount).toBe(0);
    expect(pools.teamPool.months[1]).toMatchObject({ monthIdx: 4, published: true });
  });

  it('no longer reads the bonus from a team-pool row — a month published together before the split counts for the bonus through its copy only', async () => {
    // June, as the joint step wrote it: RM 900.00 pool and RM 450.00 bonus in one row — with no bonus row, the bonus waits.
    await db.insert(profitSharePublications).values({
      id: 'joint-june', year: PAST_YEAR, month: 5, action: 'PUBLISHED', poolAmount: '900.00', annualBonusAmount: '450.00', hit: true,
      reason: null, byUserId: 'u-fiona', byName: 'Fiona Finance', createdAt: new Date('2025-07-03T02:00:00Z'),
    } as never);
    let bonus = (await tinasPools()).annualBonus;
    expect(bonus.months[5]).toMatchObject({ monthIdx: 5, published: false });
    expect(bonus.poolAmount).toBe(0);
    expect((await tinasPools(1)).teamPool.poolAmount).toBe(900);

    // Its copy, as the start-up step made it: now June counts for the bonus, at the same RM 450.00 and hit.
    await bonusRow({ id: 'copy-june', month: 5, amount: '450.00', hit: 1, copiedFromId: 'joint-june', at: new Date('2025-07-03T02:00:00Z') });
    bonus = (await tinasPools()).annualBonus;
    expect(bonus.months[5]).toMatchObject({ monthIdx: 5, published: true, hit: true });
    expect(bonus.poolAmount).toBe(450);
  });
});

describe('Annual bonus — the bell (BR-POOL-48; AC-POOL-38, 39)', () => {
  beforeEach(async () => {
    await resetTables(profitSharePublications, notifications, notificationMutes);
    await pool.query('DELETE FROM `AnnualBonusPublication`');
  });

  it('tells every staff member “Annual bonus for April 2025 is published” — “See the annual bonus pool on Pay.” — opening their Annual Bonus Pool page, never an amount', async () => {
    expect((await publish(fiona, PAST_YEAR, 3, { hit: true, amount: 300, reason: 'Agreed with the owner' })).status).toBe(200);
    // Only accounts with a staff record are told — Tina; not Fiona, Pat, Polly or Bea (no staff record).
    const told = await db.select().from(notifications);
    expect(told.map(n => [n.userId, n.kind, n.title, n.body, n.link])).toEqual([[
      'u-tina', 'ANNUAL_BONUS_PUBLISHED', `Annual bonus for April ${PAST_YEAR} is published`, 'See the annual bonus pool on Pay.',
      `/teachers/${TINA_TEACHER}/my-compensation/annual-bonus?year=${PAST_YEAR}`, // on April’s year (BR-POOL-53)
    ]]);
    // What the bell says — its title, words and link — never the amount or the reason. (Not the whole row: its id and
    // time are random, and a time like 02:00:01.300 holds "300".)
    expect(told.map(n => [n.title, n.body, n.link]).join(' ')).not.toMatch(/300|Agreed/);
  });

  it('sends one bell for each publish — the team pool its own, the bonus its own — and none when either is taken back', async () => {
    expect((await publishPool(fiona, 4)).status).toBe(200);
    expect((await publish(fiona, PAST_YEAR, 4)).status).toBe(200);
    const told = await tinasBells();
    expect(told.map(n => [n.kind, n.title, n.body]).sort()).toEqual([
      ['ANNUAL_BONUS_PUBLISHED', `Annual bonus for May ${PAST_YEAR} is published`, 'See the annual bonus pool on Pay.'],
      ['PROFIT_SHARE_PUBLISHED', `Profit sharing for May ${PAST_YEAR} is published`, 'See the team pool on Pay.'],
    ]);
    expect((await unpublish(fiona, PAST_YEAR, 4, 'Bonus figure to check')).status).toBe(200);
    expect((await unpublishPool(fiona, 4, 'Pool figure to check')).status).toBe(200);
    expect(await tinasBells()).toHaveLength(2);
  });

  it('lets a staff member switch it off in Settings → Notifications, as an “About you” notification — then publishing tells them nothing', async () => {
    const listed = (await tina.call('GET', '/api/notifications/settings')).body.events as { kind: string; category: string; enabled: boolean }[];
    expect(listed.find(e => e.kind === 'ANNUAL_BONUS_PUBLISHED')).toMatchObject({ category: 'About you', enabled: true });
    const muted = await tina.call('PUT', '/api/notifications/settings', { muted: ['ANNUAL_BONUS_PUBLISHED'] });
    expect(muted.status, JSON.stringify(muted.body)).toBe(200);
    expect((await publish(fiona, PAST_YEAR, 5)).status).toBe(200);
    expect(await tinasBells()).toEqual([]);
    // The team pool's bell is a switch of its own: still on.
    expect((await publishPool(fiona, 5)).status).toBe(200);
    expect((await tinasBells()).map(n => n.kind)).toEqual(['PROFIT_SHARE_PUBLISHED']);
  });
});
