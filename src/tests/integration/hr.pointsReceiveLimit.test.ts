import { describe, it, expect, beforeAll, beforeEach, afterAll, afterEach, vi } from 'vitest';
import { randomUUID } from 'node:crypto';
import { and, eq } from 'drizzle-orm';
import { db, pool } from '../../db/client.js';
import {
  notifications, pointsEarningRules, pointsRequests, pointsTransactionChanges, pointsTransactions, positions, systemSettings, teachers,
  userAuthRoles, users,
} from '../../db/schema.js';
import { receivedCounts, receivedThisMonth } from '../../services/pointsGrant.service.js';
import { monthNames } from '../../services/pointsRequests.logic.js';
import { resetTables } from './testDb.js';
import { signIn, startLiveServer, type Caller, type LiveServer } from './liveServer.js';
import { PASSWORD, activeUser } from '../fixtures/users.js';

// An earning rule's monthly limit per person received (ADR 0071; points-rewards.md §6.20, BR-PTS-286 to 294; AC-PTS-325 to
// 332), over real HTTP and the real login, on the real test database: however the points come — a direct grant, an
// approved nomination — once the person has had the rule as often as it allows this Malaysian month, nobody can give it to
// them again that month, a manager or an admin included; the count is taken under the person's ledger lock, so two at
// once can't both take the last place. Nominators are told only who can't receive it, never how often.
//
//   Priya Prakash (t-priya, HR Manager: whole-school HR, "Grant points") ← Siti Rahman (t-siti, Team Lead: "Grant points")
//     ← Nurul Aisyah (t-ai), Mei Ling (t-mei, who nominates). Ravi Kumar (t-ravi) reports to Priya. Lee Chong (t-lee,
//   under Siti) has left. Ada is the admin (no staff record).

const NOW = new Date('2026-01-01T00:00:00Z');
const NOTE = 'Stayed with a crying child at pick-up until the parent came.';
/** This Malaysian month, as the server counts it. */
const thisMonth = () => new Date(Date.now() + 8 * 3_600_000).toISOString().slice(0, 7);
const today = () => new Date(Date.now() + 8 * 3_600_000).toISOString().slice(0, 10);

const teacher = (id: string, name: string, reportsToTeacherId: string | null, more: Record<string, unknown> = {}) =>
  ({ id, name, color: '#7c3aed', reportsToTeacherId, createdAt: NOW, updatedAt: NOW, ...more });
const rule = (id: string, label: string, amount: number, more: Record<string, unknown> = {}) =>
  ({ id, icon: 'star', label, amount, staffCanRequest: true, requestLimit: 10, createdAt: NOW, updatedAt: NOW, ...more });

let server: LiveServer;
let mei: Caller; let siti: Caller; let priya: Caller; let ada: Caller; let ravi: Caller; let nurul: Caller;

beforeAll(async () => {
  await resetTables(notifications, pointsTransactionChanges, pointsTransactions, pointsRequests, pointsEarningRules, userAuthRoles, users, teachers, positions);
  await db.delete(systemSettings);
  await db.insert(teachers).values([
    teacher('t-priya', 'Priya Prakash', null), teacher('t-siti', 'Siti Rahman', 't-priya'),
    teacher('t-ai', 'Nurul Aisyah', 't-siti'), teacher('t-mei', 'Mei Ling', 't-siti'), teacher('t-ravi', 'Ravi Kumar', 't-priya'),
    teacher('t-lee', 'Lee Chong', 't-siti', { isActive: false, resignedAt: new Date('2025-06-30T00:00:00Z') }),
  ]);
  const user = (id: string, name: string, teacherId: string | null, more: Record<string, unknown> = {}) =>
    activeUser({ id, email: `${id.slice(2)}@kindertech.test`, name, role: 'USER', teacherId, ...more });
  await db.insert(users).values([
    await user('u-mei', 'Mei Ling', 't-mei'), await user('u-ai', 'Nurul Aisyah', 't-ai'), await user('u-ravi', 'Ravi Kumar', 't-ravi'),
    await user('u-siti', 'Siti Rahman', 't-siti', { authRoleId: 'builtin:TEAM_LEAD' }),
    await user('u-priya', 'Priya Prakash', 't-priya', { authRoleId: 'builtin:HR_MANAGER' }),
    await user('u-ada', 'Ada Admin', null, { role: 'ADMIN' }),
  ]);
  server = await startLiveServer();
  const as = (who: string) => signIn(server.base, `${who}@kindertech.test`, PASSWORD);
  [mei, siti, priya, ada, ravi, nurul] = [await as('mei'), await as('siti'), await as('priya'), await as('ada'), await as('ravi'), await as('ai')];
}, 120_000);
afterAll(async () => {
  await resetTables(notifications, pointsTransactionChanges, pointsTransactions, pointsRequests, pointsEarningRules, userAuthRoles, users, teachers, positions);
  await db.delete(systemSettings);
  await server?.close();
  await pool.end();
});
beforeEach(async () => {
  await resetTables(notifications, pointsTransactionChanges, pointsTransactions, pointsRequests, pointsEarningRules);
  await db.insert(pointsEarningRules).values([
    // At most 2 a month for each person.
    rule('rule-help', 'Helped a colleague', 10, { receiveLimit: 2 }),
    rule('rule-love', 'Love children', 20),
  ]);
});
afterEach(() => { vi.useRealTimers(); });

const grant = (who: Caller, teacherId = 't-ai', ruleId = 'rule-help', amount = 10, requestId: string = randomUUID()) =>
  who.call('POST', `/api/teachers/${teacherId}/points/grant`, { amount, label: 'Helped', ruleId, note: null, requestId });
const nominate = async (who: Caller, from: string, body: Record<string, unknown> = {}) => {
  const r = await who.call('POST', `/api/teachers/${from}/points/requests`, { teacherId: 't-ai', ruleId: 'rule-help', note: NOTE, ...body });
  expect(r.status, JSON.stringify(r.body)).toBe(201);
  return r.body.id as string;
};
const approve = (who: Caller, id: string, amount = 10) => who.call('POST', `/api/points/requests/${id}/approve`, { amount });
const setLimit = (receiveLimit: number | null, id = 'rule-help') => db.update(pointsEarningRules).set({ receiveLimit }).where(eq(pointsEarningRules.id, id));
/** Earned grants under a rule, as stored, for one person. */
const given = (teacherId = 't-ai', ruleId = 'rule-help') => db.select().from(pointsTransactions)
  .where(and(eq(pointsTransactions.teacherId, teacherId), eq(pointsTransactions.ruleId, ruleId)));
/** An earned grant written straight into the ledger, dated as given. */
const ledgerRow = (id: string, teacherId: string, date: string, ruleId = 'rule-help') => ({
  id, teacherId, kind: 'earned' as 'earned' | 'deducted', label: 'Helped a colleague', delta: 10, balanceAfter: 10, date, ruleId, createdAt: NOW,
});
const [MONTH, NEXT] = monthNames(thisMonth());

describe('The limit per person received — direct grants (BR-PTS-286, 289; AC-PTS-326)', () => {
  it('lets Siti give Nurul “Helped a colleague” twice this month, then refuses a third with the count and when it can be given again — writing nothing', async () => {
    for (let i = 0; i < 2; i++) expect((await grant(siti)).status).toBe(201);
    const r = await grant(siti);
    expect(r).toEqual({
      status: 409,
      body: {
        message: `Nurul has received “Helped a colleague” 2 times in ${MONTH}, the most this rule allows. You can grant it again in ${NEXT}.`,
        code: 'RECEIVE_LIMIT', limit: 2, count: 2, month: thisMonth(),
      },
    });
    expect(await given()).toHaveLength(2);
    expect(await db.select().from(notifications).where(eq(notifications.userId, 'u-ai'))).toHaveLength(2);
  });

  it('holds everyone to it — whole-school HR and an admin too — while another person, another rule and “Other reason” still go through', async () => {
    await db.insert(pointsTransactions).values([ledgerRow('tx-1', 't-ai', today()), ledgerRow('tx-2', 't-ai', today())]);
    for (const who of [siti, priya, ada]) expect((await grant(who)).body.code).toBe('RECEIVE_LIMIT');
    expect((await grant(siti, 't-mei')).status).toBe(201);
    expect((await grant(siti, 't-ai', 'rule-love', 20)).status).toBe(201);
    const other = await siti.call('POST', '/api/teachers/t-ai/points/grant', { amount: 10, label: 'Helped at sports day', ruleId: null, note: null, requestId: randomUUID() });
    expect(other.status).toBe(201);
    expect(await given()).toHaveLength(2);
  });

  it('answers a grant sent again with its request id at the limit with the first one — not refused, and nothing added (ADR 0047)', async () => {
    await setLimit(1);
    const requestId = randomUUID();
    const first = await grant(siti, 't-ai', 'rule-help', 10, requestId);
    expect(first.status).toBe(201);
    const again = await grant(siti, 't-ai', 'rule-help', 10, requestId);
    expect([again.status, again.body.id, again.body.repeated]).toEqual([200, first.body.id, true]);
    expect((await grant(siti)).body.code).toBe('RECEIVE_LIMIT');
    expect(await given()).toHaveLength(1);
  });

  it('lets only one of two grants at the same moment take the last place — the other is refused, and one row is written', async () => {
    await setLimit(1);
    const answers = await Promise.all([grant(siti), grant(priya), grant(ada)]);
    expect(answers.map(a => a.status).sort()).toEqual([201, 409, 409]);
    expect(answers.filter(a => a.status === 409).map(a => a.body.code)).toEqual(['RECEIVE_LIMIT', 'RECEIVE_LIMIT']);
    expect(await given()).toHaveLength(1);
  });

  it('frees a place when a grant is removed, and keeps counting one whose points were corrected (BR-PTS-288; AC-PTS-329)', async () => {
    const first = (await grant(siti)).body.id as string;
    const second = (await grant(siti)).body.id as string;
    const corrected = await priya.call('PATCH', `/api/transactions/${first}`, { amount: 5, reason: 'Half a morning, not a full one.' });
    expect(corrected.status, JSON.stringify(corrected.body)).toBe(200);
    expect((await grant(siti)).body.code).toBe('RECEIVE_LIMIT');
    const removed = await priya.call('POST', `/api/transactions/${second}/remove`, { reason: 'Given twice by mistake.' });
    expect(removed.status, JSON.stringify(removed.body)).toBe(200);
    expect((await grant(siti)).status).toBe(201);
    expect((await given()).map(g => g.delta).sort()).toEqual([10, 5].sort());
  });

  it('applies a changed limit at once: lowered below what Nurul has, says what it now allows and keeps her grants; raised, she can have more (BR-PTS-293; AC-PTS-331)', async () => {
    await db.insert(pointsTransactions).values([ledgerRow('tx-1', 't-ai', today()), ledgerRow('tx-2', 't-ai', today())]);
    await setLimit(1);
    expect((await grant(siti)).body).toEqual({
      message: `Nurul has received “Helped a colleague” 2 times in ${MONTH}; this rule now allows 1. You can grant it again in ${NEXT}.`,
      code: 'RECEIVE_LIMIT', limit: 1, count: 2, month: thisMonth(),
    });
    expect(await given()).toHaveLength(2);
    await setLimit(3);
    expect((await grant(siti)).status).toBe(201);
    await setLimit(null);
    expect((await grant(siti)).status).toBe(201);
  });

  it('counts only this Malaysian month’s grants under the rule — last month’s, a deduction’s and a spent reward’s don’t count', async () => {
    const lastMonth = `${new Date(Date.UTC(Number(thisMonth().slice(0, 4)), Number(thisMonth().slice(5, 7)) - 2, 15)).toISOString().slice(0, 10)}`;
    await db.insert(pointsTransactions).values([
      ledgerRow('tx-old-1', 't-ai', lastMonth), ledgerRow('tx-old-2', 't-ai', lastMonth),
      { ...ledgerRow('tx-ded', 't-ai', today()), kind: 'deducted' as const, delta: -10 },
    ]);
    expect((await grant(siti)).status).toBe(201);
    expect((await grant(siti)).status).toBe(201);
    expect((await grant(siti)).body.code).toBe('RECEIVE_LIMIT');
  });
});

describe('The limit per person received — approving a nomination (BR-PTS-288, 291; AC-PTS-326, 328)', () => {
  it('counts an approved nomination with direct grants, and at the limit keeps the next one waiting — “You can approve it from 1 …” — while Decline still works', async () => {
    const first = await nominate(mei, 't-mei');
    // Sent while Nurul is under the limit; it waits while she reaches it.
    const waiting = await nominate(ravi, 't-ravi');
    expect((await approve(siti, first)).status).toBe(200);
    expect((await grant(siti)).status).toBe(201);
    const r = await approve(siti, waiting);
    expect(r).toEqual({
      status: 409,
      body: {
        message: `Nurul has received “Helped a colleague” 2 times in ${MONTH}, the most this rule allows. You can approve it from 1 ${NEXT}.`,
        code: 'RECEIVE_LIMIT', limit: 2, count: 2, month: thisMonth(),
      },
    });
    expect((await db.select().from(pointsRequests).where(eq(pointsRequests.id, waiting)))[0].status).toBe('WAITING');
    expect(await given()).toHaveLength(2);
    expect((await siti.call('POST', `/api/points/requests/${waiting}/decline`, { reason: 'Already thanked this month.' })).status).toBe(200);
  });

  it('lets only one of two approvals at the same moment take the last place: one is granted, the other stays waiting, and one row is written (BR-PTS-291)', async () => {
    await setLimit(1);
    const fromMei = await nominate(mei, 't-mei');
    const fromRavi = await nominate(ravi, 't-ravi');
    const answers = await Promise.all([approve(siti, fromMei), approve(priya, fromRavi)]);
    expect(answers.map(a => a.status).sort()).toEqual([200, 409]);
    expect(answers.find(a => a.status === 409)!.body.code).toBe('RECEIVE_LIMIT');
    expect(await given()).toHaveLength(1);
    const statuses = (await db.select().from(pointsRequests)).map(q => q.status).sort();
    expect(statuses).toEqual(['APPROVED', 'WAITING']);
  });

  it('counts a nomination approved on 1 January (Malaysian time) in January — not in December, when it was sent — and refuses one approved on 31 December at the limit (BR-PTS-287; AC-PTS-328)', async () => {
    await setLimit(1);
    const waiting = await nominate(mei, 't-mei');
    await db.insert(pointsTransactions).values(ledgerRow('tx-dec', 't-ai', '2026-12-31'));
    vi.useFakeTimers({ toFake: ['Date'] });
    // 23:30 on 31 December in Malaysia: December's one place is taken. (Signed in again at that time, as a session is dated.)
    vi.setSystemTime(new Date('2026-12-31T15:30:00Z'));
    const sitiThen = await signIn(server.base, 'siti@kindertech.test', PASSWORD);
    expect((await approve(sitiThen, waiting)).body).toMatchObject({ code: 'RECEIVE_LIMIT', month: '2026-12' });
    // 00:30 on 1 January in Malaysia (still 31 December in UTC): a new month.
    vi.setSystemTime(new Date('2026-12-31T16:30:00Z'));
    expect((await approve(sitiThen, waiting)).status).toBe(200);
    vi.useRealTimers();
    expect((await given()).map(g => g.date).sort()).toEqual(['2026-12-31', '2027-01-01']);
    expect(await receivedThisMonth('t-ai', new Date('2026-12-31T16:30:00Z'))).toEqual([{ ruleId: 'rule-help', count: 1, limit: 1 }]);
    expect(await receivedCounts(db, { ruleIds: ['rule-help'], month: '2026-12' })).toEqual([{ teacherId: 't-ai', ruleId: 'rule-help', count: 1 }]);
  });
});

describe('The limit per person received — sending a nomination (BR-PTS-290, 292; AC-PTS-327, 330)', () => {
  it('refuses a nomination for someone at the limit with who and the month only — no count, no limit, nobody who gave it — and saves nothing', async () => {
    await db.insert(pointsTransactions).values([ledgerRow('tx-1', 't-ai', today()), ledgerRow('tx-2', 't-ai', today())]);
    const r = await mei.call('POST', '/api/teachers/t-mei/points/requests', { teacherId: 't-ai', ruleId: 'rule-help', note: NOTE });
    expect(r).toEqual({ status: 409, body: { message: `Nurul can’t receive “Helped a colleague” again in ${MONTH}.`, code: 'RECEIVE_LIMIT', month: thisMonth() } });
    expect(Object.keys(r.body).sort()).toEqual(['code', 'message', 'month']);
    expect(await db.select().from(pointsRequests)).toEqual([]);
    // Under another rule, or for someone else, it goes.
    await nominate(mei, 't-mei', { ruleId: 'rule-love' });
    await nominate(mei, 't-mei', { teacherId: 't-ravi' });
  });

  it('says “You can’t receive …” to someone nominating themselves at the limit', async () => {
    await db.update(pointsEarningRules).set({ staffCanRequestSelf: true, selfRequestLimit: 5 }).where(eq(pointsEarningRules.id, 'rule-help'));
    await db.insert(pointsTransactions).values([ledgerRow('tx-1', 't-mei', today()), ledgerRow('tx-2', 't-mei', today())]);
    const r = await mei.call('POST', '/api/teachers/t-mei/points/requests', { teacherId: 't-mei', ruleId: 'rule-help', note: NOTE });
    expect(r).toEqual({ status: 409, body: { message: `You can’t receive “Helped a colleague” again in ${MONTH}.`, code: 'RECEIVE_LIMIT', month: thisMonth() } });
  });

  it('doesn’t count waiting nominations — only what was granted — and keeps the nominator’s own limit apart (BR-PTS-288, 292)', async () => {
    await db.update(pointsEarningRules).set({ requestLimit: 1 }).where(eq(pointsEarningRules.id, 'rule-help'));
    await nominate(mei, 't-mei');
    // Mei's own limit for Nurul is used; Ravi's isn't, and Nurul has received nothing yet.
    expect((await mei.call('POST', '/api/teachers/t-mei/points/requests', { teacherId: 't-ai', ruleId: 'rule-help', note: NOTE })).body.code).toBe('REQUEST_LIMIT');
    await nominate(ravi, 't-ravi');
    expect(await given()).toEqual([]);
  });

  it('lists in the form’s options who can’t be given each rule again this month — current staff only, ids only, never a count — and nothing for a rule with no limit', async () => {
    await db.insert(pointsTransactions).values([
      ledgerRow('tx-ai-1', 't-ai', today()), ledgerRow('tx-ai-2', 't-ai', today()),
      ledgerRow('tx-ravi-1', 't-ravi', today()),
      ledgerRow('tx-lee-1', 't-lee', today()), ledgerRow('tx-lee-2', 't-lee', today()),
      ledgerRow('tx-love-1', 't-ai', today(), 'rule-love'), ledgerRow('tx-love-2', 't-ai', today(), 'rule-love'),
    ]);
    const r = await mei.call('GET', '/api/teachers/t-mei/points/requests/options');
    expect(r.status).toBe(200);
    expect(r.body.receiveFull).toEqual({ 'rule-help': ['t-ai'] });
    expect(r.body.rules.map((x: { id: string; receiveLimit: number | null }) => [x.id, x.receiveLimit])).toEqual([['rule-help', 2], ['rule-love', null]]);
    expect(JSON.stringify(r.body.receiveFull)).not.toMatch(/count|\b2\b/);
  });
});

describe('Where it stands — what the Grant and Review pop-ups read (BR-PTS-289, 294; AC-PTS-332)', () => {
  beforeEach(async () => {
    await db.insert(pointsEarningRules).values([
      rule('rule-star', 'Star of the month', 50, { receiveLimit: 1 }),
      rule('rule-off', 'Old rule', 5, { receiveLimit: 3, active: false }),
    ]);
    await db.insert(pointsTransactions).values([
      ledgerRow('tx-ai-1', 't-ai', today()), ledgerRow('tx-ravi-1', 't-ravi', today()), ledgerRow('tx-ravi-2', 't-ravi', today()),
      ledgerRow('tx-priya-1', 't-priya', today()), ledgerRow('tx-lee-1', 't-lee', today()), ledgerRow('tx-off', 't-ai', today(), 'rule-off'),
    ]);
  });

  it('gives one person’s counts for every switched-on rule with a limit — 0 where none was given — and no rule without one, to whoever may grant them points', async () => {
    for (const who of [siti, priya, ada]) {
      const r = await who.call('GET', '/api/teachers/t-ai/points/received-this-month');
      expect(r.status).toBe(200);
      expect([...r.body].sort((a: { ruleId: string }, b: { ruleId: string }) => a.ruleId.localeCompare(b.ruleId)))
        .toEqual([{ ruleId: 'rule-help', count: 1, limit: 2 }, { ruleId: 'rule-star', count: 0, limit: 1 }]);
    }
  });

  it('refuses one person’s counts to a colleague, to the person themselves and to a manager outside their line', async () => {
    expect((await mei.call('GET', '/api/teachers/t-ai/points/received-this-month')).status).toBe(403);
    expect((await nurul.call('GET', '/api/teachers/t-ai/points/received-this-month')).status).toBe(403);
    expect((await siti.call('GET', '/api/teachers/t-ravi/points/received-this-month')).status).toBe(403);
    expect((await siti.call('GET', '/api/teachers/t-siti/points/received-this-month')).status).toBe(403);
  });

  it('gives one rule’s limit and counts only for people the reader may grant to — Siti sees her team, not Ravi, herself or a leaver', async () => {
    expect((await siti.call('GET', '/api/points/received-this-month?ruleId=rule-help')).body).toEqual({ limit: 2, counts: [{ teacherId: 't-ai', count: 1 }] });
    const all = await priya.call('GET', '/api/points/received-this-month?ruleId=rule-help');
    expect(all.status).toBe(200);
    // Priya can't grant to herself, nor to Lee, who has left.
    expect([...all.body.counts].sort((a: { teacherId: string }, b: { teacherId: string }) => a.teacherId.localeCompare(b.teacherId)))
      .toEqual([{ teacherId: 't-ai', count: 1 }, { teacherId: 't-ravi', count: 2 }]);
    const admin = await ada.call('GET', '/api/points/received-this-month?ruleId=rule-help');
    expect(admin.body.counts.map((c: { teacherId: string }) => c.teacherId).sort()).toEqual(['t-ai', 't-priya', 't-ravi']);
  });

  it('reports a switched-off rule’s limit and counts, no counts for a rule with no limit, and refuses an unknown or missing rule and anyone without “Grant points”', async () => {
    expect((await siti.call('GET', '/api/points/received-this-month?ruleId=rule-off')).body).toEqual({ limit: 3, counts: [{ teacherId: 't-ai', count: 1 }] });
    expect((await siti.call('GET', '/api/points/received-this-month?ruleId=rule-love')).body).toEqual({ limit: null, counts: [] });
    expect((await siti.call('GET', '/api/points/received-this-month?ruleId=rule-star')).body).toEqual({ limit: 1, counts: [] });
    expect(await siti.call('GET', '/api/points/received-this-month?ruleId=nope')).toEqual({ status: 404, body: { message: 'Earning rule not found' } });
    expect((await siti.call('GET', '/api/points/received-this-month')).status).toBe(400);
    expect((await siti.call('GET', `/api/points/received-this-month?ruleId=${'x'.repeat(37)}`)).status).toBe(400);
    for (const who of [mei, nurul]) expect((await who.call('GET', '/api/points/received-this-month?ruleId=rule-help')).status).toBe(403);
  });
});

describe('Saving a rule’s limit per person (BR-PTS-286; AC-PTS-325)', () => {
  const base = { icon: 'star', label: 'Read a story', amount: 5, coreValueIds: [], active: true, staffCanRequest: false, requestLimit: null };
  const saved = async (id: string) => (await db.select().from(pointsEarningRules).where(eq(pointsEarningRules.id, id)))[0].receiveLimit;

  it('starts a new rule on no limit when it’s left out, and saves a whole number from 1 to 31', async () => {
    const plain = await priya.call('POST', '/api/points/rules', base);
    expect(plain.status, JSON.stringify(plain.body)).toBe(201);
    expect(await saved(plain.body.id)).toBeNull();
    for (const limit of [1, 31]) {
      const r = await priya.call('POST', '/api/points/rules', { ...base, label: `Read ${limit}`, receiveLimit: limit });
      expect(r.status, JSON.stringify(r.body)).toBe(201);
      expect(await saved(r.body.id)).toBe(limit);
    }
  });

  it('refuses 0, 32, 2.5 and a word, and changes nothing', async () => {
    for (const receiveLimit of [0, 32, 2.5, 'three']) {
      expect((await priya.call('POST', '/api/points/rules', { ...base, receiveLimit })).status, String(receiveLimit)).toBe(400);
      expect((await priya.call('PATCH', '/api/points/rules/rule-help', { receiveLimit })).status, String(receiveLimit)).toBe(400);
    }
    expect(await saved('rule-help')).toBe(2);
    expect((await db.select().from(pointsEarningRules)).map(r => r.id).sort()).toEqual(['rule-help', 'rule-love']);
  });

  it('keeps the limit when a change leaves it out, and clears it with null', async () => {
    expect((await priya.call('PATCH', '/api/points/rules/rule-help', { amount: 15 })).status).toBe(200);
    expect(await saved('rule-help')).toBe(2);
    expect((await priya.call('PATCH', '/api/points/rules/rule-help', { receiveLimit: 4 })).status).toBe(200);
    expect(await saved('rule-help')).toBe(4);
    expect((await priya.call('PATCH', '/api/points/rules/rule-help', { receiveLimit: null })).status).toBe(200);
    expect(await saved('rule-help')).toBeNull();
  });

  it('shows the limit on HR’s rules list', async () => {
    const r = await priya.call('GET', '/api/points/manage/rules');
    expect(r.body.map((x: { id: string; receiveLimit: number | null }) => [x.id, x.receiveLimit]).sort()).toEqual([['rule-help', 2], ['rule-love', null]]);
  });
});
