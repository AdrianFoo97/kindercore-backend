import { describe, it, expect, vi, beforeAll, beforeEach, afterAll } from 'vitest';
import { eq } from 'drizzle-orm';
import { db, pool } from '../../db/client.js';
import { pointsTransactions, systemSettings, teachers } from '../../db/schema.js';
import type { LiveServer } from './liveServer.js';
import { NOW, emptyPointsSettings, startPointsSettings, type People } from './pointsSettingsPeople.js';

// My strengths and the Leaderboard's "Known for" badge (FB-116; ADR 0052; points-rewards.md BR-PTS-183 to 199), over real
// HTTP and the real login. Counted on read from each person's grants; the replies carry no points, no granter, no note
// and no account ids. Who may read someone's strengths: the person; view-only, anyone above them in the reporting line,
// whole-school HR and admins — never a colleague. A leaver keeps their place on this month's board, without a badge.
//
// Lee Lead manages Mia Member; Hope and Hana are whole-school HR; Ada is an admin. The clock is mid-December 2026.

const MID_DECEMBER = new Date('2026-12-15T04:00:00Z');
const CARE = { id: 'cv-care', name: 'Care' };
const GROW = { id: 'cv-grow', name: 'Growth' };
let n = 0;
const grant = (teacherId: string, date: string, coreValues: object[] | null, over: Record<string, unknown> = {}) => ({
  id: `tx-${++n}`, teacherId, kind: 'earned' as const, label: 'Helped a parent', delta: 20, balanceAfter: 0, date, coreValues: coreValues as never,
  createdByUserId: 'u-lead', createdByName: 'Lee Lead', note: 'Stayed late for pick-up', createdAt: new Date(`${date}T02:00:00Z`), ...over,
});

let server: LiveServer;
let who: People;
beforeAll(async () => {
  vi.useFakeTimers({ toFake: ['Date'] });
  vi.setSystemTime(MID_DECEMBER);
  ({ server, people: who } = await startPointsSettings());
}, 120_000);
afterAll(async () => {
  await emptyPointsSettings();
  await db.update(teachers).set({ resignedAt: null });
  await server?.close();
  await pool.end();
  vi.useRealTimers();
});

// Mia: Care on 3 days, Growth once. Lee: Care twice. Hana (left on 10 December): Growth on 3 days.
beforeEach(async () => {
  await emptyPointsSettings();
  await db.update(teachers).set({ resignedAt: null });
  await db.insert(systemSettings).values({ id: 's-values', key: 'company_core_values', value: [CARE, GROW] as never, updatedAt: NOW });
  await db.insert(pointsTransactions).values([
    grant('t-member', '2026-12-01', [CARE]), grant('t-member', '2026-12-02', [CARE, GROW]), grant('t-member', '2026-12-03', [CARE], { label: 'Calmed a child' }),
    grant('t-member', '2026-12-04', null, { label: 'Other reason' }), grant('t-member', '2026-12-05', null, { kind: 'deducted', delta: -5, label: 'Late' }),
    grant('t-lead', '2026-12-01', [CARE]), grant('t-lead', '2026-12-02', [CARE]),
    grant('t-hana', '2026-12-01', [GROW]), grant('t-hana', '2026-12-02', [GROW]), grant('t-hana', '2026-12-03', [GROW]),
  ]);
  await db.update(teachers).set({ resignedAt: new Date('2026-12-10T00:00:00Z') }).where(eq(teachers.id, 't-hana'));
});

const strengths = (teacherId: string, by = who.mia) => by.call('GET', `/api/teachers/${teacherId}/strengths`);
const moments = (teacherId: string, by = who.mia) => by.call('GET', `/api/teachers/${teacherId}/strengths/moments`);

describe('My strengths — what the person sees', () => {
  it('counts the values Mia was recognised for, with her top value and each level, from her grants only', async () => {
    const r = await strengths('t-member');
    expect(r.status, JSON.stringify(r.body)).toBe(200);
    expect(r.body).toMatchObject({ name: 'Mia Member', coreValuesSetUp: true, top: { id: 'cv-care', name: 'Care', count: 3, level: 'Starter' } });
    expect(r.body.values.map((v: { id: string; count: number }) => [v.id, v.count])).toEqual([['cv-care', 3], ['cv-grow', 1]]);
  });

  it('lists her moments newest first, with the values as named now — never the points, the note or who granted it', async () => {
    const r = await moments('t-member');
    expect(r.status).toBe(200);
    // Each value with its icon (ADR 0056): the heart, as these were saved before icons.
    const names = (vs: { name: string; icon: string }[]) => vs.map(v => `${v.name}/${v.icon}`);
    expect(r.body.map((m: { date: string; rule: string; values: { name: string; icon: string }[] }) => [m.date, m.rule, names(m.values)])).toEqual([
      ['2026-12-03', 'Calmed a child', ['Care/heart']], ['2026-12-02', 'Helped a parent', ['Care/heart', 'Growth/heart']], ['2026-12-01', 'Helped a parent', ['Care/heart']],
    ]);
    const text = JSON.stringify([r.body, (await strengths('t-member')).body]);
    for (const leak of ['Lee Lead', 'u-lead', 'Stayed late', 'delta', 'balanceAfter']) expect(text.includes(leak), leak).toBe(false);
  });

  it('says when the company has no core values yet', async () => {
    await db.delete(systemSettings).where(eq(systemSettings.key, 'company_core_values'));
    expect((await strengths('t-member')).body).toMatchObject({ coreValuesSetUp: false, top: null });
  });
});

describe('My values in action — every school value (§6.28a; BR-PTS-372 to 377)', () => {
  it('lists every school value for Mia — “Not yet” ones too, each with its place in Settings, a removed one she was recognised for last — and her manager, HR and an admin get the very same list (AC-PTS-426 to 429)', async () => {
    const TEAM = { id: 'cv-team', name: 'Teamwork', icon: 'people' };
    const KIND = { id: 'cv-kind', name: 'Kindness' };
    await db.update(systemSettings).set({ value: [CARE, GROW, TEAM, KIND] as never }).where(eq(systemSettings.key, 'company_core_values'));
    // Patience is no longer one of the school's values, but she was recognised for it once.
    await db.insert(pointsTransactions).values([grant('t-member', '2026-12-06', [{ id: 'cv-patience', name: 'Patience' }])]);
    const mine = await strengths('t-member');
    expect(mine.status, JSON.stringify(mine.body)).toBe(200);
    const listed = (body: { values: { id: string; count: number; place: number | null; removed: boolean }[] }) =>
      body.values.map(v => [v.id, v.count, v.place, v.removed]);
    expect(listed(mine.body)).toEqual([
      ['cv-care', 3, 0, false], ['cv-grow', 1, 1, false], ['cv-team', 0, 2, false], ['cv-kind', 0, 3, false], ['cv-patience', 1, null, true],
    ]);
    expect(mine.body.top).toMatchObject({ id: 'cv-care', place: 0 });
    for (const [name, by] of Object.entries({ lead: who.lead, hope: who.hope, ada: who.ada })) {
      const theirs = await strengths('t-member', by);
      expect(theirs.status, name).toBe(200);
      expect([theirs.body.top, theirs.body.values], name).toEqual([mine.body.top, mine.body.values]);
    }
  });
});

describe('My strengths — who may read them (BR-PTS-195)', () => {
  it('lets the person, their manager above them, whole-school HR and an admin read them', async () => {
    for (const [name, by] of Object.entries({ mia: who.mia, lead: who.lead, hope: who.hope, ada: who.ada })) {
      expect((await strengths('t-member', by)).status, name).toBe(200);
      expect((await moments('t-member', by)).status, name).toBe(200);
    }
  });

  it('refuses someone below or beside them in the line, and changes nothing', async () => {
    expect((await strengths('t-lead', who.mia)).status).toBe(403);
    expect((await moments('t-lead', who.mia)).status).toBe(403);
    expect((await strengths('t-hope', who.lead)).status).toBe(403);
  });

  it('answers 404 for someone who isn’t on the staff list', async () => {
    expect((await strengths('t-nobody', who.hope)).status).toBe(404);
  });
});

describe('The Leaderboard’s “Known for” badge (BR-PTS-196 to 198)', () => {
  it('names each person’s top value on their row and Your place — none below Starter, none for a leaver still on this month’s board', async () => {
    const r = await who.mia.call('GET', '/api/teachers/t-member/points/standings');
    expect(r.status, JSON.stringify(r.body)).toBe(200);
    const byId = Object.fromEntries((r.body.rows as { teacherId: string; knownFor: { name: string; icon: string } | null }[]).map(p => [p.teacherId, p.knownFor]));
    // The value's name, its icon (ADR 0056) and its Chinese name — none here (ADR 0070).
    expect(byId['t-member']).toEqual({ name: 'Care', icon: 'heart', nameZh: null });
    expect(byId['t-lead']).toBeNull();
    expect('t-hana' in byId).toBe(true);
    expect(byId['t-hana']).toBeNull();
    if (r.body.me) expect(r.body.me.knownFor).toEqual({ name: 'Care', icon: 'heart', nameZh: null });
  });

  it('gives the badge, My strengths and the moments the value’s Chinese name as it is today (ADR 0070; BR-PTS-282)', async () => {
    await db.update(systemSettings).set({ value: [{ ...CARE, icon: 'hand-heart', nameZh: '关怀' }, GROW] as never }).where(eq(systemSettings.key, 'company_core_values'));
    const board = await who.mia.call('GET', '/api/teachers/t-member/points/standings');
    const mine = (board.body.rows as { teacherId: string; knownFor: unknown }[]).find(p => p.teacherId === 't-member');
    expect(mine?.knownFor).toEqual({ name: 'Care', icon: 'hand-heart', nameZh: '关怀' });
    const mineNow = (await strengths('t-member')).body;
    expect([mineNow.top.nameZh, mineNow.values.map((v: { nameZh: unknown }) => v.nameZh)]).toEqual(['关怀', ['关怀', null]]);
    expect((await moments('t-member')).body[0].values).toEqual([{ name: 'Care', icon: 'hand-heart', nameZh: '关怀' }]);
  });
});
