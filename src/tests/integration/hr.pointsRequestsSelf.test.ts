import { describe, it, expect, beforeAll, beforeEach, afterAll } from 'vitest';
import { eq } from 'drizzle-orm';
import { db, pool } from '../../db/client.js';
import {
  notifications, pointsEarningRules, pointsRequestFiles, pointsRequests, pointsTransactions, systemSettings, teachers, userAuthRoles, users,
} from '../../db/schema.js';
import { resetTables } from './testDb.js';
import { signIn, startLiveServer, type Caller, type LiveServer } from './liveServer.js';
import { PASSWORD, activeUser } from '../fixtures/users.js';

// Staff nominating themselves (ADR 0055; points-rewards.md §6.18, BR-PTS-243 to 259; AC-PTS-277 to 288), over real HTTP and
// the real login, on the real test database: who decides one, that nobody decides their own — admins included — the grant
// it makes, its bells, and its own limit.
//
//   Priya Prakash (t-priya, HR Manager: whole-school HR, "Grant points"; no Reports-to, so the admins decide for her)
//     ← Siti Rahman (t-siti, Team Lead: "Grant points") ← Mei Ling (t-mei), Nurul Aisyah (t-ai).
//   Zara Zain (t-zara) is an admin with a staff record and no Reports-to; Ada is an admin without one.

const NOW = new Date('2026-01-01T00:00:00Z');
const NOTE = 'Ran the reading corner on my own all week.';
/** This Malaysian month, as the server counts it, and its name and the next one's. */
const thisMonth = () => new Date(Date.now() + 8 * 3_600_000).toISOString().slice(0, 7);
const MONTHS = ['January', 'February', 'March', 'April', 'May', 'June', 'July', 'August', 'September', 'October', 'November', 'December'];
const monthName = (offset = 0) => MONTHS[(Number(thisMonth().slice(5, 7)) - 1 + offset) % 12];

const teacher = (id: string, name: string, reportsToTeacherId: string | null) =>
  ({ id, name, color: '#7c3aed', reportsToTeacherId, branchIds: ['b-kl'] as never, createdAt: NOW, updatedAt: NOW });

let server: LiveServer;
let mei: Caller; let siti: Caller; let priya: Caller; let zara: Caller; let ada: Caller;

beforeAll(async () => {
  await resetTables(notifications, pointsRequestFiles, pointsTransactions, pointsRequests, pointsEarningRules, userAuthRoles, users, teachers);
  await db.delete(systemSettings);
  await db.insert(systemSettings).values({ id: 's-values', key: 'company_core_values', value: [{ id: 'cv-1', name: 'Kindness', icon: 'hand-heart' }] as never, updatedAt: NOW });
  await db.insert(teachers).values([
    teacher('t-priya', 'Priya Prakash', null), teacher('t-siti', 'Siti Rahman', 't-priya'),
    teacher('t-mei', 'Mei Ling', 't-siti'), teacher('t-ai', 'Nurul Aisyah', 't-siti'), teacher('t-zara', 'Zara Zain', null),
  ]);
  const user = (id: string, name: string, teacherId: string | null, more: Record<string, unknown> = {}) =>
    activeUser({ id, email: `${id.slice(2)}@kindertech.test`, name, role: 'USER', teacherId, ...more });
  await db.insert(users).values([
    await user('u-mei', 'Mei Ling', 't-mei'), await user('u-ai', 'Nurul Aisyah', 't-ai'),
    await user('u-siti', 'Siti Rahman', 't-siti', { authRoleId: 'builtin:TEAM_LEAD' }),
    await user('u-priya', 'Priya Prakash', 't-priya', { authRoleId: 'builtin:HR_MANAGER' }),
    await user('u-zara', 'Zara Zain', 't-zara', { role: 'ADMIN' }), await user('u-ada', 'Ada Admin', null, { role: 'ADMIN' }),
  ]);
  server = await startLiveServer();
  const as = (who: string) => signIn(server.base, `${who}@kindertech.test`, PASSWORD);
  [mei, siti, priya, zara, ada] = [await as('mei'), await as('siti'), await as('priya'), await as('zara'), await as('ada')];
}, 120_000);
afterAll(async () => {
  await resetTables(notifications, pointsRequestFiles, pointsTransactions, pointsRequests, pointsEarningRules, userAuthRoles, users, teachers);
  await db.delete(systemSettings);
  await server?.close();
  await pool.end();
});
beforeEach(async () => {
  await resetTables(notifications, pointsRequestFiles, pointsTransactions, pointsRequests, pointsEarningRules);
  await db.update(users).set({ role: 'ADMIN' }).where(eq(users.id, 'u-ada'));
  await db.insert(pointsEarningRules).values({
    id: 'rule-love', icon: 'heart', label: 'Love children', amount: 20, coreValueIds: ['cv-1'] as never,
    staffCanRequest: true, staffCanRequestSelf: true, requestLimit: null, selfRequestLimit: null, createdAt: NOW, updatedAt: NOW,
  });
});

/** `who` (staff record `teacherId`) nominates themselves under Love children. */
const nominateSelf = (who: Caller, teacherId: string, more: Record<string, unknown> = {}) =>
  who.call('POST', `/api/teachers/${teacherId}/points/requests`, { teacherId, ruleId: 'rule-love', note: NOTE, ...more });
const sentSelf = async (who: Caller, teacherId: string) => {
  const r = await nominateSelf(who, teacherId);
  expect(r.status, JSON.stringify(r.body)).toBe(201);
  return r.body.id as string;
};
const list = async (who: Caller) => (await who.call('GET', '/api/points/requests')).body as Record<string, any>[];
const approve = (who: Caller, id: string) => who.call('POST', `/api/points/requests/${id}/approve`, { amount: 20 });
const decline = (who: Caller, id: string) => who.call('POST', `/api/points/requests/${id}/decline`, { reason: 'Please say what the children did.' });
const stored = async (id: string) => (await db.select().from(pointsRequests).where(eq(pointsRequests.id, id)))[0];
const bells = async () => (await db.select().from(notifications)).map(n => ({ userId: n.userId, kind: n.kind, title: n.title, body: n.body }));
const grants = () => db.select().from(pointsTransactions);
const SELF_DECIDES = { status: 403, body: expect.objectContaining({ message: 'Someone else decides a nomination for yourself.' }) };

describe('Nominating yourself — sending one (ADR 0055; BR-PTS-243 to 247)', () => {
  it('sends a nomination for yourself, kept as one for yourself, and rings the one above who may decide with “self-nominated” — never with what was written', async () => {
    const id = await sentSelf(mei, 't-mei');
    expect(await stored(id)).toMatchObject({ requesterTeacherId: 't-mei', teacherId: 't-mei', status: 'WAITING', note: NOTE });
    expect(await bells()).toEqual([{ userId: 'u-siti', kind: 'POINTS_REQUESTED', title: 'Nomination: Mei Ling', body: 'Love children · self-nominated' }]);
    const [mine] = (await mei.call('GET', '/api/teachers/t-mei/points/requests')).body as Record<string, any>[];
    expect(mine).toMatchObject({ id, self: true, status: 'WAITING' });
  });

  it('lets a manager who may grant points nominate herself — she never grants them herself — and rings the one above her', async () => {
    await sentSelf(siti, 't-siti');
    expect((await bells()).map(b => [b.userId, b.title])).toEqual([['u-priya', 'Nomination: Siti Rahman']]);
  });

  it('rings the admins for someone with nobody above, and for an admin with a staff record, the other admins only', async () => {
    await sentSelf(priya, 't-priya');
    expect((await bells()).map(b => b.userId).sort()).toEqual(['u-ada', 'u-zara']);
    await resetTables(notifications);
    await sentSelf(zara, 't-zara');
    expect((await bells()).map(b => b.userId)).toEqual(['u-ada']);
  });

  it('says nobody can decide points for you when nobody else could, and the form is told before sending (AC-PTS-282)', async () => {
    await db.update(users).set({ role: 'USER' }).where(eq(users.id, 'u-ada'));
    const r = await nominateSelf(zara, 't-zara');
    expect([r.status, r.body.code, r.body.message]).toEqual([409, 'NO_DECIDER', 'Nobody can decide happiness points for you at the moment.']);
    expect(await db.select().from(pointsRequests)).toEqual([]);
    expect((await zara.call('GET', '/api/teachers/t-zara/points/requests/options')).body.self).toEqual({ blocked: 'noDecider' });
    expect((await mei.call('GET', '/api/teachers/t-mei/points/requests/options')).body.self).toEqual({ blocked: null });
  });

  it('counts the limit for yourself on its own: a second one in the month is refused, worded “yourself”, while a colleague can still be nominated (AC-PTS-279, 280)', async () => {
    await db.update(pointsEarningRules).set({ requestLimit: 1, selfRequestLimit: 1 }).where(eq(pointsEarningRules.id, 'rule-love'));
    await sentSelf(mei, 't-mei');
    const again = await nominateSelf(mei, 't-mei');
    expect([again.status, again.body.code, again.body.message]).toEqual([409, 'REQUEST_LIMIT',
      `You’ve already nominated yourself under “Love children” in ${monthName()}. You can nominate again in ${monthName(1)}.`]);
    const colleague = await mei.call('POST', '/api/teachers/t-mei/points/requests', { teacherId: 't-ai', ruleId: 'rule-love', note: NOTE });
    expect(colleague.status, JSON.stringify(colleague.body)).toBe(201);
  });

  it('has no limit for yourself when the rule has none for yourself, however low the colleague limit', async () => {
    await db.update(pointsEarningRules).set({ requestLimit: 1, selfRequestLimit: null }).where(eq(pointsEarningRules.id, 'rule-love'));
    for (let i = 0; i < 3; i++) await sentSelf(mei, 't-mei');
    expect(await db.select().from(pointsRequests)).toHaveLength(3);
  });
});

describe('Nominating yourself — nobody decides their own, admins included (ADR 0055; BR-PTS-248)', () => {
  it('refuses approving or declining your own nomination for yourself — a manager, whole-school HR and an admin alike — and nothing is granted', async () => {
    const own = { siti: await sentSelf(siti, 't-siti'), priya: await sentSelf(priya, 't-priya'), zara: await sentSelf(zara, 't-zara') };
    for (const [who, id] of [[siti, own.siti], [priya, own.priya], [zara, own.zara]] as const) {
      expect(await approve(who, id)).toEqual(SELF_DECIDES);
      expect(await decline(who, id)).toEqual(SELF_DECIDES);
      expect((await stored(id)).status).toBe('WAITING');
    }
    expect(await grants()).toEqual([]);
  });

  it('never lists your own nomination for yourself in your To approve — it is the one above’s, or the admins’', async () => {
    const own = { siti: await sentSelf(siti, 't-siti'), priya: await sentSelf(priya, 't-priya'), zara: await sentSelf(zara, 't-zara') };
    const decidable = async (who: Caller) => (await list(who)).filter(r => r.canDecide).map(r => r.id).sort();
    expect((await list(siti)).map(r => r.id)).toEqual([]);
    // Whole-school HR also sees the rest view only — never her own.
    expect((await list(priya)).map(r => r.id)).not.toContain(own.priya);
    expect(await decidable(priya)).toEqual([own.siti]);
    expect((await list(zara)).map(r => r.id).sort()).toEqual([own.priya, own.siti].sort());
    expect((await list(ada)).map(r => r.id).sort()).toEqual([own.priya, own.siti, own.zara].sort());
  });

  it('lists one for yourself as such: no “approved between the two” counts, and how often they were given points under the rule this month (BR-PTS-251)', async () => {
    const first = await sentSelf(mei, 't-mei');
    expect((await approve(siti, first)).status).toBe(200);
    const second = await sentSelf(mei, 't-mei');
    const [row] = (await list(siti)).filter(r => r.id === second);
    expect(row).toMatchObject({ self: true, approvedThisYear: null, givenThisMonth: 1, requesterName: 'Mei Ling', colleague: expect.objectContaining({ teacherId: 't-mei' }) });
  });
});

describe('Nominating yourself — deciding it (ADR 0055; BR-PTS-250, 253, 259)', () => {
  it('approved by the one above, grants the rule’s points marked as your own nomination with nobody as “Suggested by”, and rings only the one “Your nomination.” bell', async () => {
    const id = await sentSelf(siti, 't-siti');
    await resetTables(notifications);
    const r = await approve(priya, id);
    expect(r).toEqual({ status: 200, body: { ok: true, transactionId: expect.any(String) } });
    const [grant] = await grants();
    expect(grant).toMatchObject({
      id: r.body.transactionId, teacherId: 't-siti', delta: 20, ruleId: 'rule-love', note: NOTE, createdByUserId: 'u-priya',
      selfRequested: true, suggestedByUserId: null, suggestedByName: null, coreValues: [{ id: 'cv-1', name: 'Kindness' }],
    });
    expect(await stored(id)).toMatchObject({ status: 'APPROVED', decidedByUserId: 'u-priya', transactionId: r.body.transactionId });
    expect(await bells()).toEqual([{ userId: 'u-siti', kind: 'MY_POINTS', title: 'You received 20 happiness points', body: 'Love children · Kindness. Your nomination.' }]);
    // Her history says it was her own nomination, and names nobody as having suggested it.
    const [own] = (await siti.call('GET', '/api/teachers/t-siti/points/transactions')).body as Record<string, any>[];
    expect(own).toMatchObject({ id: r.body.transactionId, selfRequested: true, suggestedByName: null });
  });

  it('lets an admin decide an admin’s own nomination — never the admin it is for', async () => {
    const id = await sentSelf(zara, 't-zara');
    expect(await approve(zara, id)).toEqual(SELF_DECIDES);
    expect((await approve(ada, id)).status).toBe(200);
    expect((await grants()).map(g => [g.teacherId, g.createdByUserId, g.selfRequested])).toEqual([['t-zara', 'u-ada', true]]);
  });

  it('declined, tells only the person, naming “yourself”, with the reason — and their list shows it declined for themselves', async () => {
    const id = await sentSelf(mei, 't-mei');
    await resetTables(notifications);
    expect((await decline(siti, id)).status).toBe(200);
    expect(await bells()).toEqual([{ userId: 'u-mei', kind: 'MY_POINTS_REQUEST', title: 'Nomination declined: yourself', body: 'Why: Please say what the children did.' }]);
    const [mine] = (await mei.call('GET', '/api/teachers/t-mei/points/requests')).body as Record<string, any>[];
    expect(mine).toMatchObject({ id, self: true, status: 'DECLINED', reason: 'Please say what the children did.' });
  });
});
