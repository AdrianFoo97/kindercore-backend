import { describe, it, expect, beforeAll, beforeEach, afterAll, vi } from 'vitest';
import { eq, inArray } from 'drizzle-orm';
import { db, pool } from '../../db/client.js';
import {
  authRoleModules, authRoles, authRoleViews, departments, leads, notificationMutes, notifications, positions, profitSharePublications, schoolEvents,
  schoolNews, staffNoticeDeletions, staffNoticeEvents, staffNoticeSeen, staffNotices, students, systemSettings, teachers, userAuthRoles, users,
} from '../../db/schema.js';
import { BOARD_SWITCH_KEYS } from '../../services/noticeKinds.logic.js';
import { SHOW_DAYS_SETTING } from '../../services/staffNotices.logic.js';
import { resetTables } from './testDb.js';
import { jsonWithoutMoments } from './jsonWithoutMoments.js';
import { signIn, startLiveServer, type Caller, type LiveServer } from './liveServer.js';
import { NB, NB_PASSWORD, nbRows } from '../fixtures/staffNotices.js';

// The Annual bonus row on the notice board (staff-noticeboard.md §21.1, BR-NB-151 to 155, AC-NB-148 to 151; ADR 0090),
// over real HTTP: when a month's annual bonus is published on its own, every staff member's board says so — the month
// only, "See My Pay.", never an amount — worked out from the bonus's own publish history on every load, as the Team pool
// row is from the team pool's. It has its own switch in Settings → Staff notices ("Annual bonus published", on unless
// saved off). It stays in Latest for "Keep in Latest for", then in Past notices whatever the year, named with its year
// once that isn't this Malaysian year (ADR 0092; BR-NB-153, 156). Made-up people.

const SWITCH = 'notice_board_annual_bonus';
const DAY = 24 * 60 * 60 * 1000;
// 5 August 2026, noon in Malaysia — July has ended (AC-NB-148).
const AUG_5 = new Date('2026-08-05T04:00:00Z');

let server: LiveServer;
let anna: Caller; // a teacher at branch A
let ben: Caller; // a teacher at branch B
let hana: Caller; // HR Manager — may post notices, so may change the switch
let seq = 0;

/** Sets the clock (Malaysia's day follows) and signs everyone in again, so their sessions are of that moment. */
async function clockAt(when: Date) {
  vi.setSystemTime(when);
  [anna, ben, hana] = await Promise.all([NB.anna, NB.ben, NB.hana].map(p => signIn(server.base, p.email, NB_PASSWORD)));
}
const ago = (days: number) => new Date(Date.now() - days * DAY);

/** Finance publishes (or takes back) a month's annual bonus at `at` — RM 450.00, target hit — in the bonus's own table. */
async function bonus(year: number, month: number, action: 'PUBLISHED' | 'UNPUBLISHED', at: Date): Promise<string> {
  seq += 1;
  const id = `ab-pub-${seq}`;
  const published = action === 'PUBLISHED';
  await pool.query(
    'INSERT INTO `AnnualBonusPublication` (`id`, `year`, `month`, `action`, `amount`, `hit`, `suggestedHit`, `suggestedAmount`, `reason`, `byUserId`, `byName`, `copiedFromId`, `createdAt`) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)',
    [id, year, month, action, published ? '450.00' : null, published ? 1 : null, published ? 1 : null, published ? '450.00' : null,
      published ? 'Moved stock secret-reason' : 'Wrong costs secret-reason', NB.hana.userId, 'Fiona Finance', null, at]);
  return id;
}
/** Finance publishes a month's team pool at `at` (after the split: no bonus in it). */
async function teamPool(year: number, month: number, action: 'PUBLISHED' | 'UNPUBLISHED', at: Date): Promise<string> {
  seq += 1;
  const id = `tp-pub-${seq}`;
  await db.insert(profitSharePublications).values({
    id, year, month, action, poolAmount: action === 'PUBLISHED' ? '900.00' : null, annualBonusAmount: null, hit: action === 'PUBLISHED' ? true : null,
    reason: action === 'UNPUBLISHED' ? 'Wrong costs secret-reason' : null, byUserId: NB.hana.userId, byName: 'Fiona Finance', createdAt: at,
  } as never);
  return id;
}

const boardOf = async (who: Caller) => (await who.call('GET', '/api/staff-notices')).body as any[];
const pastOf = async (who: Caller) => (await who.call('GET', '/api/staff-notices/past')).body as any[];
const unreadOf = async (who: Caller) => (await who.call('GET', '/api/staff-notices/summary')).body.unread as number;
const ofType = (items: any[], type: string) => items.filter(i => i.type === type);
const bonusRowsOn = async (who: Caller) => ofType(await boardOf(who), 'ANNUAL_BONUS');
const setSwitch = (who: Caller, value: unknown) => who.call('PATCH', `/api/settings/${SWITCH}`, { value });
const SETTINGS = [...Object.values(BOARD_SWITCH_KEYS), SWITCH, SHOW_DAYS_SETTING];

beforeAll(async () => {
  vi.useFakeTimers({ toFake: ['Date'], shouldAdvanceTime: true });
  vi.setSystemTime(AUG_5);
  await resetTables(staffNotices, staffNoticeSeen, staffNoticeEvents, staffNoticeDeletions, schoolNews, notifications, notificationMutes, schoolEvents,
    profitSharePublications, userAuthRoles, users, teachers, positions, departments, authRoleViews, authRoleModules, authRoles);
  const rows = await nbRows();
  await db.insert(departments).values(rows.departments);
  await db.insert(positions).values(rows.positions);
  await db.insert(teachers).values(rows.teachers);
  await db.insert(users).values(rows.users);
  await db.insert(userAuthRoles).values(rows.userAuthRoles);
  await db.insert(authRoles).values(rows.authRoles);
  await db.insert(authRoleModules).values(rows.authRoleModules);
  await db.insert(authRoleViews).values(rows.authRoleViews);
  server = await startLiveServer();
  await clockAt(AUG_5);
}, 120_000);
beforeEach(async () => {
  // Only this kind's rows on the board: no notices, news, events, visits or team pool left behind (students before leads).
  await resetTables(staffNotices, staffNoticeSeen, staffNoticeEvents, staffNoticeDeletions, schoolNews, notifications, schoolEvents,
    profitSharePublications, students, leads);
  await pool.query('DELETE FROM `AnnualBonusPublication`');
  await db.delete(systemSettings).where(inArray(systemSettings.key, SETTINGS));
  await clockAt(AUG_5);
});
afterAll(async () => {
  vi.useRealTimers();
  await pool.query('DELETE FROM `AnnualBonusPublication`');
  await db.delete(systemSettings).where(inArray(systemSettings.key, SETTINGS));
  await server?.close();
  await pool.end();
});

describe('The Annual bonus row — what it says, and to whom (BR-NB-152 to 154; AC-NB-148)', () => {
  it('tells every staff member “July’s annual bonus is published” — “See My Pay.” — with the switch never saved, and never an amount, the target, the reason or who published it', async () => {
    const id = await bonus(2026, 6, 'PUBLISHED', ago(0.1));
    for (const [who, caller] of [['anna', anna], ['ben', ben], ['hana', hana]] as const) {
      const rows = await bonusRowsOn(caller);
      expect(rows, who).toHaveLength(1);
      expect(rows[0], who).toMatchObject({
        type: 'ANNUAL_BONUS', id, year: 2026, month: 6, title: 'July’s annual bonus is published', body: 'See My Pay.',
        category: { id: 'ANNUAL_BONUS' }, pinned: false, waiting: false, seen: true,
      });
      expect(jsonWithoutMoments({ ...rows[0], category: undefined }), who).not.toMatch(/450|secret-reason|Fiona|hit/i);
    }
  });

  it('never counts as unread, and sits in Latest — not pinned', async () => {
    await bonus(2026, 6, 'PUBLISHED', ago(0.1));
    expect(await unreadOf(anna)).toBe(0);
    expect((await boardOf(anna)).map(i => i.type)).toEqual(['ANNUAL_BONUS']);
  });
});

describe('The Annual bonus row follows the bonus’s publishes only (BR-NB-152, 155; AC-NB-149)', () => {
  it('shows July’s Team pool row and no Annual bonus row while only the team pool is published — both once the bonus is — and taking the bonus back removes only its own row', async () => {
    const poolRow = await teamPool(2026, 6, 'PUBLISHED', ago(1));
    expect(ofType(await boardOf(anna), 'TEAM_POOL').map(i => i.id)).toEqual([poolRow]);
    expect(await bonusRowsOn(anna)).toEqual([]);

    const july = await bonus(2026, 6, 'PUBLISHED', ago(0.5));
    let board = await boardOf(anna);
    expect(ofType(board, 'TEAM_POOL').map(i => i.id)).toEqual([poolRow]);
    expect(ofType(board, 'ANNUAL_BONUS').map(i => i.id)).toEqual([july]);

    await bonus(2026, 6, 'UNPUBLISHED', ago(0.2));
    board = await boardOf(anna);
    expect(ofType(board, 'TEAM_POOL').map(i => i.id)).toEqual([poolRow]);
    expect(ofType(board, 'ANNUAL_BONUS')).toEqual([]);
    expect(ofType(await pastOf(anna), 'ANNUAL_BONUS')).toEqual([]);
  });

  it('shows the latest calendar month whose bonus is published — a take-back brings back the month before, and republishing an earlier month doesn’t put it first', async () => {
    const june = await bonus(2026, 5, 'PUBLISHED', ago(3));
    const july = await bonus(2026, 6, 'PUBLISHED', ago(2));
    await bonus(2026, 5, 'UNPUBLISHED', ago(1.5));
    const juneAgain = await bonus(2026, 5, 'PUBLISHED', ago(1));
    expect((await bonusRowsOn(anna)).map(i => i.id)).toEqual([july]);
    // In Past notices: June, as it was last published — one row per month still published.
    expect(ofType(await pastOf(anna), 'ANNUAL_BONUS').map(i => i.id)).toEqual([juneAgain]);
    expect(juneAgain).not.toBe(june);
    await bonus(2026, 6, 'UNPUBLISHED', ago(0.5));
    expect((await bonusRowsOn(anna)).map(i => i.id)).toEqual([juneAgain]);
  });

  it('moves the row to Past notices once “Keep in Latest for” (7 days) has passed since the month was published', async () => {
    const id = await bonus(2026, 6, 'PUBLISHED', ago(8));
    expect(await bonusRowsOn(anna)).toEqual([]);
    expect(ofType(await pastOf(anna), 'ANNUAL_BONUS').map(i => i.id)).toEqual([id]);
  });
});

describe('The Annual bonus row — its own switch, “Annual bonus published” (BR-NB-151; AC-NB-150)', () => {
  it('hides the row at once with the switch off — on the board and in Past notices, the Team pool row still there — and shows it again when it’s back on', async () => {
    const poolRow = await teamPool(2026, 6, 'PUBLISHED', ago(1));
    const july = await bonus(2026, 6, 'PUBLISHED', ago(1));
    const june = await bonus(2026, 5, 'PUBLISHED', ago(20));
    expect((await setSwitch(hana, false)).status).toBe(200);
    const board = await boardOf(anna);
    expect(ofType(board, 'ANNUAL_BONUS')).toEqual([]);
    expect(ofType(await pastOf(anna), 'ANNUAL_BONUS')).toEqual([]);
    expect(ofType(board, 'TEAM_POOL').map(i => i.id)).toEqual([poolRow]);

    expect((await setSwitch(hana, true)).status).toBe(200);
    expect((await bonusRowsOn(anna)).map(i => i.id)).toEqual([july]);
    expect(ofType(await pastOf(anna), 'ANNUAL_BONUS').map(i => i.id)).toEqual([june]);
  });

  it('lets only those who may post staff notices change it — a teacher is refused and nothing is saved — and keeps it apart from “Team pool published”', async () => {
    expect((await setSwitch(anna, false)).status).toBe(403);
    expect((await db.select().from(systemSettings).where(eq(systemSettings.key, SWITCH)))).toEqual([]);
    await bonus(2026, 6, 'PUBLISHED', ago(1));
    // Team pool published off leaves the Annual bonus row alone.
    expect((await hana.call('PATCH', `/api/settings/${BOARD_SWITCH_KEYS.TEAM_POOL}`, { value: false })).status).toBe(200);
    expect(await bonusRowsOn(anna)).toHaveLength(1);
  });
});

describe('The Annual bonus row — any year, with its year once it isn’t this year (ADR 0092; BR-NB-153, 156; AC-NB-151)', () => {
  it('keeps December 2026’s bonus published on 6 January 2027 — “December 2026’s annual bonus is published” — in Latest for its days, then in Past notices, still there in 2028', async () => {
    const dec = await bonus(2026, 11, 'PUBLISHED', new Date('2027-01-06T02:00:00Z')); // 10 AM, 6 January 2027 in Malaysia
    await clockAt(new Date('2027-01-08T04:00:00Z'));
    const latest = await bonusRowsOn(anna);
    expect(latest.map(i => [i.id, i.year, i.month, i.title])).toEqual([[dec, 2026, 11, 'December 2026’s annual bonus is published']]);
    await clockAt(new Date('2027-01-14T04:00:00Z')); // 8 days on: past the 7 of “Keep in Latest for”
    expect(await bonusRowsOn(anna)).toEqual([]);
    expect(ofType(await pastOf(anna), 'ANNUAL_BONUS').map(i => [i.id, i.title])).toEqual([[dec, 'December 2026’s annual bonus is published']]);
    await clockAt(new Date('2028-03-01T04:00:00Z'));
    expect(ofType(await pastOf(anna), 'ANNUAL_BONUS').map(i => [i.id, i.title])).toEqual([[dec, 'December 2026’s annual bonus is published']]);
  });

  it('names November 2026’s bonus with its year from 00:30 on 1 January in Malaysia, while it is still 31 December in UTC — and has it in Past notices on 10 January 2027', async () => {
    const nov = await bonus(2026, 10, 'PUBLISHED', new Date('2026-12-30T02:00:00Z'));
    await clockAt(new Date('2026-12-31T15:30:00Z')); // 23:30 on 31 December in Malaysia
    expect((await bonusRowsOn(anna)).map(i => [i.id, i.title])).toEqual([[nov, 'November’s annual bonus is published']]);
    await clockAt(new Date('2026-12-31T16:30:00Z')); // 00:30 on 1 January 2027 in Malaysia
    expect((await bonusRowsOn(anna)).map(i => [i.id, i.title])).toEqual([[nov, 'November 2026’s annual bonus is published']]);
    await clockAt(new Date('2027-01-10T04:00:00Z'));
    expect(await bonusRowsOn(anna)).toEqual([]);
    expect(ofType(await pastOf(anna), 'ANNUAL_BONUS').map(i => [i.id, i.title])).toEqual([[nov, 'November 2026’s annual bonus is published']]);
  });

  it('moves last year’s December to Past notices at once when January’s bonus is published — each named as it reads in the new year', async () => {
    const dec = await bonus(2026, 11, 'PUBLISHED', new Date('2027-01-06T02:00:00Z'));
    const jan = await bonus(2027, 0, 'PUBLISHED', new Date('2027-01-08T02:00:00Z')); // the current month may be published (BR-POOL-4)
    await clockAt(new Date('2027-01-09T04:00:00Z')); // December's 7 days aren't over
    expect((await bonusRowsOn(anna)).map(i => [i.id, i.title])).toEqual([[jan, 'January’s annual bonus is published']]);
    expect(ofType(await pastOf(anna), 'ANNUAL_BONUS').map(i => [i.id, i.title])).toEqual([[dec, 'December 2026’s annual bonus is published']]);
  });
});
