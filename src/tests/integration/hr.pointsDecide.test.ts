import { describe, it, expect, beforeAll, beforeEach, afterAll, afterEach, vi } from 'vitest';
import { eq } from 'drizzle-orm';
import { db, pool } from '../../db/client.js';
import {
  notifications, pointsEarningRules, pointsRequests, pointsTransactions, positions, systemSettings, teachers, userAuthRoles, users,
} from '../../db/schema.js';
import { sendRequest } from '../../services/pointsRequests.service.js';
import { waitingRequests } from '../../services/pointsDecide.service.js';
import { closeLeaversRequests, purgeEndedRequests } from '../../services/pointsRequestsJob.service.js';
import { resetTables } from './testDb.js';
import { signIn, startLiveServer, type Caller, type LiveServer } from './liveServer.js';
import { PASSWORD, activeUser } from '../fixtures/users.js';

// Deciding a colleague's points request, its bells and the hourly tidy-up (ADR 0045 pieces 3 and 4; points-rewards.md
// §6.14, BR-PTS-168 to 172, 175 to 180, 205, 206, 222, 226), over real HTTP and the real login, on the real test database.
//
//   Priya Prakash (t-priya, HR Manager: whole-school HR, "Grant points"; no Reports-to, so the admins decide for her)
//     ← Siti Rahman (t-siti, Team Lead: "Grant points") ← Nurul Aisyah (t-ai), Mei Ling (t-mei, who asks), Farah.
//     ← Ravi Kumar (t-ravi). Nora Ismail has no Reports-to: only an admin decides for her.
//   Lee Chong (t-lee, under Siti) has left. Ada is the admin (no staff record).

const NOW = new Date('2026-01-01T00:00:00Z');
const KL = 'b-kl';
const NOTE = 'Stayed with a crying child at pick-up until the parent came.';
/** This Malaysian month, as the server counts it. */
const thisMonth = () => new Date(Date.now() + 8 * 3_600_000).toISOString().slice(0, 7);

const teacher = (id: string, name: string, reportsToTeacherId: string | null, more: Record<string, unknown> = {}) =>
  ({ id, name, color: '#7c3aed', reportsToTeacherId, branchIds: [KL] as never, createdAt: NOW, updatedAt: NOW, ...more });
const rule = (id: string, label: string, amount: number, more: Record<string, unknown> = {}) =>
  ({ id, icon: 'star', label, amount, staffCanRequest: true, requestLimit: 5, createdAt: NOW, updatedAt: NOW, ...more });

let server: LiveServer;
let mei: Caller; let siti: Caller; let priya: Caller; let ada: Caller; let nurul: Caller; let ravi: Caller;

beforeAll(async () => {
  await resetTables(notifications, pointsTransactions, pointsRequests, pointsEarningRules, userAuthRoles, users, teachers, positions);
  await db.delete(systemSettings);
  await db.insert(systemSettings).values([
    { id: 's-branches', key: 'company_branches', value: [{ id: KL, name: 'Kuala Lumpur' }] as never, updatedAt: NOW },
    { id: 's-values', key: 'company_core_values', value: [{ id: 'cv-1', name: 'Kindness' }] as never, updatedAt: NOW },
  ]);
  await db.insert(positions).values({ positionId: 'P-T', name: 'Teacher', createdAt: NOW, updatedAt: NOW } as never);
  await db.insert(teachers).values([
    teacher('t-priya', 'Priya Prakash', null), teacher('t-siti', 'Siti Rahman', 't-priya'),
    teacher('t-ai', 'Nurul Aisyah', 't-siti', { positionId: 'P-T' }), teacher('t-mei', 'Mei Ling', 't-siti'),
    teacher('t-farah', 'Farah binti Ahmad', 't-siti'), teacher('t-ravi', 'Ravi Kumar', 't-priya'), teacher('t-nora', 'Nora Ismail', null),
    teacher('t-lee', 'Lee Chong', 't-siti'),
  ]);
  const user = (id: string, name: string, teacherId: string | null, more: Record<string, unknown> = {}) =>
    activeUser({ id, email: `${id.slice(2)}@kindertech.test`, name, role: 'USER', teacherId, ...more });
  await db.insert(users).values([
    await user('u-mei', 'Mei Ling', 't-mei'), await user('u-ai', 'Nurul Aisyah', 't-ai'), await user('u-ravi', 'Ravi Kumar', 't-ravi'),
    await user('u-lee', 'Lee Chong', 't-lee'),
    await user('u-siti', 'Siti Rahman', 't-siti', { authRoleId: 'builtin:TEAM_LEAD' }),
    await user('u-priya', 'Priya Prakash', 't-priya', { authRoleId: 'builtin:HR_MANAGER' }),
    await user('u-ada', 'Ada Admin', null, { role: 'ADMIN' }),
  ]);
  server = await startLiveServer();
  const as = (who: string) => signIn(server.base, `${who}@kindertech.test`, PASSWORD);
  [mei, siti, priya, ada, nurul, ravi] = [await as('mei'), await as('siti'), await as('priya'), await as('ada'), await as('ai'), await as('ravi')];
}, 120_000);
afterAll(async () => {
  await resetTables(notifications, pointsTransactions, pointsRequests, pointsEarningRules, userAuthRoles, users, teachers, positions);
  await db.delete(systemSettings);
  await server?.close();
  await pool.end();
});
beforeEach(async () => {
  await resetTables(notifications, pointsTransactions, pointsRequests, pointsEarningRules);
  await db.update(teachers).set({ resignedAt: null, isActive: true }).where(eq(teachers.id, 't-lee'));
  await db.insert(pointsEarningRules).values([
    rule('rule-love', 'Love children', 20, { icon: 'heart', coreValueIds: ['cv-1'] as never }), rule('rule-help', 'Helped a colleague', 10),
  ]);
});
afterEach(() => { vi.restoreAllMocks(); });

const send = async (who: Caller, body: Record<string, unknown> = {}, requester = 't-mei') => {
  const r = await who.call('POST', `/api/teachers/${requester}/points/requests`, { teacherId: 't-ai', ruleId: 'rule-love', note: NOTE, ...body });
  expect(r.status, JSON.stringify(r.body)).toBe(201);
  return r.body.id as string;
};
const list = async (who: Caller) => (await who.call('GET', '/api/points/requests')).body as Record<string, any>[];
const approve = (who: Caller, id: string, amount = 20) => who.call('POST', `/api/points/requests/${id}/approve`, { amount });
const decline = (who: Caller, id: string, reason = 'Please say what she did.') => who.call('POST', `/api/points/requests/${id}/decline`, { reason });
const stored = async (id: string) => (await db.select().from(pointsRequests).where(eq(pointsRequests.id, id)))[0];
const bells = async (userId?: string) => (await db.select().from(notifications)).filter(n => !userId || n.userId === userId)
  .map(n => ({ userId: n.userId, kind: n.kind, title: n.title, body: n.body, link: n.link }));
const grants = () => db.select().from(pointsTransactions);
/** A request row as stored, for counts made in other months or years. */
const row = (id: string, more: Record<string, unknown>) => ({
  id, requesterUserId: 'u-mei', requesterTeacherId: 't-mei', requesterName: 'Mei Ling', teacherId: 't-ai', ruleId: 'rule-love',
  ruleLabel: 'Love children', note: NOTE, status: 'WAITING' as const, sentMonth: thisMonth(), createdAt: new Date(), updatedAt: new Date(), ...more,
});

describe('Colleagues’ requests — who sees which (BR-PTS-205)', () => {
  it('lists the waiting requests a manager may decide, oldest first, with the rule as it is now and the facts to decide by', async () => {
    const first = await send(mei);
    // For Ravi, who is under Priya, not Siti: Siti sees only the one for Nurul.
    const second = await send(mei, { teacherId: 't-ravi', ruleId: 'rule-help', note: 'Covered my class.' });
    expect(await list(siti)).toEqual([{
      id: first, colleague: { teacherId: 't-ai', name: 'Nurul Aisyah', position: 'Teacher' }, requesterName: 'Mei Ling',
      ruleId: 'rule-love', ruleLabel: 'Love children', note: NOTE, createdAt: expect.any(String),
      rule: { amount: 20, active: true, coreValues: [{ id: 'cv-1', name: 'Kindness', icon: 'heart', nameZh: null }] },
      othersWaiting: 0, self: false, approvedThisYear: { toThem: 0, fromThem: 0 }, ordinal: 1, sentMonth: thisMonth(), canDecide: true, why: null,
      // No files sent with it; only whole-school HR may take one down.
      files: [], canRemoveFiles: false,
    }]);
    // Priya is above both, so she may decide both, oldest first.
    expect((await list(priya)).map(r => [r.id, r.canDecide])).toEqual([[first, true], [second, true]]);
  });

  it('shows whole-school HR the ones it can’t decide, view only with why; a manager without whole-school HR never sees them', async () => {
    const forNora = await send(mei, { teacherId: 't-nora' });
    const [mine] = await list(priya);
    expect(mine).toMatchObject({ id: forNora, canDecide: false, why: expect.any(String) });
    expect(mine.why.length).toBeGreaterThan(0);
    expect(await list(siti)).toEqual([]);
    // The admin decides for Nora.
    expect((await list(ada)).map(r => [r.id, r.canDecide])).toEqual([[forNora, true]]);
  });

  it('never shows anyone a request about themselves, or one they sent — admins and whole-school HR included', async () => {
    const aboutSiti = await send(mei, { teacherId: 't-siti' });
    const aboutPriya = await send(mei, { teacherId: 't-priya' });
    const sitiSent = await send(siti, { teacherId: 't-ravi' }, 't-siti');
    expect((await list(siti)).map(r => r.id)).toEqual([]);
    expect((await list(priya)).map(r => r.id).sort()).toEqual([aboutSiti, sitiSent].sort());
    expect((await list(ada)).map(r => r.id).sort()).toEqual([aboutSiti, aboutPriya, sitiSent].sort());
  });

  it('refuses the list, approve and decline to staff who neither grant points nor read staff points', async () => {
    const id = await send(mei);
    for (const r of [await mei.call('GET', '/api/points/requests'), await approve(mei, id), await decline(nurul, id), await approve(ravi, id)]) expect(r.status).toBe(403);
    expect((await stored(id)).status).toBe('WAITING');
  });
});

describe('Colleagues’ requests — the facts beside each', () => {
  it('counts which of this requester’s requests it is for this colleague and rule in the month it was sent — not other months, rules or requesters, nor withdrawn or closed ones (BR-PTS-226)', async () => {
    const month = thisMonth();
    const t = (s: number) => new Date(Date.now() - (100 - s) * 1000);
    await db.insert(pointsRequests).values([
      row('r-old-month', { sentMonth: '2020-01', status: 'APPROVED', createdAt: t(1) }),
      row('r-1', { status: 'DECLINED', createdAt: t(2) }),
      row('r-withdrawn', { status: 'WITHDRAWN', createdAt: t(3) }),
      row('r-2', { createdAt: t(4) }),
      row('r-help', { ruleId: 'rule-help', ruleLabel: 'Helped a colleague', createdAt: t(5) }),
      row('r-ravi', { requesterUserId: 'u-ravi', requesterTeacherId: 't-ravi', requesterName: 'Ravi Kumar', createdAt: t(6) }),
      row('r-3', { createdAt: t(7) }),
    ]);
    const byId = Object.fromEntries((await list(siti)).map(r => [r.id, r]));
    expect([byId['r-2'].ordinal, byId['r-3'].ordinal, byId['r-help'].ordinal, byId['r-ravi'].ordinal]).toEqual([2, 3, 1, 1]);
    expect(byId['r-2'].sentMonth).toBe(month);
    // Two others wait for Nurul under Love children besides each (r-2, r-3 and Ravi's).
    expect([byId['r-2'].othersWaiting, byId['r-help'].othersWaiting]).toEqual([2, 0]);
  });

  it('keeps its count in the month it was sent, also when decided later, and two sent at the same moment never share one', async () => {
    const at = new Date();
    await db.insert(pointsRequests).values([
      row('r-a', { sentMonth: '2025-11', createdAt: at }), row('r-b', { sentMonth: '2025-11', createdAt: at }),
      row('r-c', { sentMonth: '2025-12', createdAt: at }),
    ]);
    const byId = Object.fromEntries((await list(siti)).map(r => [r.id, r]));
    expect([byId['r-a'].ordinal, byId['r-b'].ordinal].sort()).toEqual([1, 2]);
    expect([byId['r-c'].ordinal, byId['r-c'].sentMonth]).toEqual([1, '2025-12']);
  });

  it('counts the requests approved between the two this Malaysian year, each way — not last year’s, nor declined ones (BR-PTS-176)', async () => {
    const thisYear = new Date();
    const lastYear = new Date(Date.UTC(thisYear.getUTCFullYear() - 1, 5, 1));
    await db.insert(pointsRequests).values([
      row('a-1', { status: 'APPROVED', endedAt: thisYear }), row('a-2', { status: 'APPROVED', endedAt: thisYear }),
      row('a-old', { status: 'APPROVED', endedAt: lastYear }), row('d-1', { status: 'DECLINED', endedAt: thisYear }),
      row('back', { requesterUserId: 'u-ai', requesterTeacherId: 't-ai', requesterName: 'Nurul Aisyah', teacherId: 't-mei', status: 'APPROVED', endedAt: thisYear }),
      row('waiting', {}),
    ]);
    const [r] = await list(siti);
    expect(r.id).toBe('waiting');
    expect(r.approvedThisYear).toEqual({ toThem: 2, fromThem: 1 });
  });

  it('starts “approved this year” at midnight on 1 January in Malaysia — 12:30 AM there counts, 11:30 PM the night before doesn’t', async () => {
    await db.insert(pointsRequests).values([
      // 1 January 2026, 12:30 AM in Malaysia (still 31 December in UTC).
      row('new-year', { status: 'APPROVED', endedAt: new Date('2025-12-31T16:30:00Z') }),
      // 31 December 2025, 11:30 PM in Malaysia.
      row('old-year', { status: 'APPROVED', endedAt: new Date('2025-12-31T15:30:00Z') }),
      row('waiting', {}),
    ]);
    const reader = { id: 'u-siti', role: 'USER', email: 'siti@kindertech.test', teacherId: 't-siti' };
    const [r] = await waitingRequests(reader, false, new Date('2026-06-01T04:00:00Z'));
    expect(r.id).toBe('waiting');
    expect(r.approvedThisYear).toEqual({ toThem: 1, fromThem: 0 });
  });
});

describe('Colleagues’ requests — approving (BR-PTS-171)', () => {
  it('grants the rule’s points as an ordinary grant: the request’s words as its note, the approver as “By”, the requester as “Suggested by” — and the request approved', async () => {
    const id = await send(mei);
    const r = await approve(siti, id);
    expect(r).toEqual({ status: 200, body: { ok: true, transactionId: expect.any(String) } });
    const [grant] = await grants();
    expect(grant).toMatchObject({
      id: r.body.transactionId, teacherId: 't-ai', delta: 20, label: 'Love children', ruleId: 'rule-love', note: NOTE,
      createdByUserId: 'u-siti', createdByName: 'Siti Rahman', suggestedByUserId: 'u-mei', suggestedByName: 'Mei Ling',
      coreValues: [{ id: 'cv-1', name: 'Kindness' }],
    });
    expect(await stored(id)).toMatchObject({
      status: 'APPROVED', decidedByUserId: 'u-siti', decidedByName: 'Siti Rahman', amount: 20, transactionId: r.body.transactionId, endedAt: expect.any(Date),
    });
    // The requester gets no points.
    expect((await grants()).filter(g => g.teacherId === 't-mei')).toEqual([]);
  });

  it('shows the receiver who suggested it, never who approved it nor what was written; a manager sees all three — and the suggester’s account id goes to nobody', async () => {
    const id = await send(mei);
    await approve(siti, id);
    const [own] = (await nurul.call('GET', '/api/teachers/t-ai/points/transactions')).body;
    expect(own).toMatchObject({ suggestedByName: 'Mei Ling', note: null, createdByName: null });
    const [seen] = (await siti.call('GET', '/api/teachers/t-ai/points/transactions')).body;
    expect(seen).toMatchObject({ suggestedByName: 'Mei Ling', note: NOTE, createdByName: 'Siti Rahman' });
    for (const r of [own, seen]) expect(Object.keys(r)).not.toContain('suggestedByUserId');
    // My requests never says who decided (BR-PTS-172).
    expect(JSON.stringify((await mei.call('GET', '/api/teachers/t-mei/points/requests')).body)).not.toContain('Siti');
  });

  it('refuses points that aren’t the rule’s now, granting nothing — the screen shows the new points (RULE_CHANGED)', async () => {
    const id = await send(mei);
    await db.update(pointsEarningRules).set({ amount: 30 }).where(eq(pointsEarningRules.id, 'rule-love'));
    const r = await approve(siti, id, 20);
    expect(r.status).toBe(409);
    expect(r.body).toMatchObject({ code: 'RULE_CHANGED', rule: { amount: 30 } });
    expect(await grants()).toEqual([]);
    expect((await stored(id)).status).toBe('WAITING');
    expect((await approve(siti, id, 30)).status).toBe(200);
  });

  it('refuses approving once the rule is switched off or deleted — Decline still works (RULE_OFF, BR-PTS-177)', async () => {
    const off = await send(mei);
    const gone = await send(mei, { ruleId: 'rule-help' });
    await db.update(pointsEarningRules).set({ active: false }).where(eq(pointsEarningRules.id, 'rule-love'));
    await db.delete(pointsEarningRules).where(eq(pointsEarningRules.id, 'rule-help'));
    for (const [id, amount] of [[off, 20], [gone, 10]] as const) {
      const r = await approve(siti, id, amount);
      expect(r.status).toBe(409);
      expect(r.body.code).toBe('RULE_OFF');
    }
    expect(await grants()).toEqual([]);
    // The list says so: the rule inactive, or gone.
    const byId = Object.fromEntries((await list(siti)).map(r => [r.id, r.rule]));
    expect([byId[off]?.active, byId[gone]]).toEqual([false, null]);
    expect((await decline(siti, gone)).status).toBe(200);
  });

  it('only switching requests off on the rule stops new ones, not those already waiting', async () => {
    const id = await send(mei);
    await db.update(pointsEarningRules).set({ staffCanRequest: false }).where(eq(pointsEarningRules.id, 'rule-love'));
    expect((await approve(siti, id)).status).toBe(200);
  });

  it('refuses approve and decline as not found to the person it’s about, an admin or whole-school HR too — they never learn of it', async () => {
    const aboutSiti = await send(mei, { teacherId: 't-siti' });
    const aboutPriya = await send(mei, { teacherId: 't-priya' });
    expect((await approve(siti, aboutSiti)).status).toBe(404);
    expect((await decline(siti, aboutSiti)).status).toBe(404);
    expect((await approve(priya, aboutPriya)).status).toBe(404);
    expect((await approve(siti, 'no-such-request')).status).toBe(404);
    expect([(await stored(aboutSiti)).status, (await stored(aboutPriya)).status]).toEqual(['WAITING', 'WAITING']);
  });

  it('refuses the one who sent it, and anyone who may not grant that colleague points — with the reason', async () => {
    // Siti asks for Ravi (under Priya): Siti can't decide her own request.
    const sitiSent = await send(siti, { teacherId: 't-ravi' }, 't-siti');
    expect(await approve(siti, sitiSent, 20)).toEqual({ status: 403, body: { message: 'Someone else decides a nomination you sent.' } });
    // Mei asks for Ravi: Siti isn't above him.
    const forRavi = await send(mei, { teacherId: 't-ravi' });
    const r = await decline(siti, forRavi);
    expect(r.status).toBe(403);
    expect(r.body.message).toEqual(expect.any(String));
    expect((await stored(forRavi)).status).toBe('WAITING');
    // Priya, above both, may.
    expect((await approve(priya, sitiSent)).status).toBe(200);
  });

  it('knows a request was sent by this staff member even from an account since replaced — it isn’t listed to them, and they can’t decide it', async () => {
    // Siti asked for Nurul from a sign-in that was later removed and invited again (a new account id, the same staff record).
    await db.insert(pointsRequests).values(row('from-old-account', { requesterUserId: 'u-siti-old', requesterTeacherId: 't-siti', requesterName: 'Siti Rahman' }));
    expect(await list(siti)).toEqual([]);
    expect(await approve(siti, 'from-old-account')).toEqual({ status: 403, body: { message: 'Someone else decides a nomination you sent.' } });
    expect((await stored('from-old-account')).status).toBe('WAITING');
    // Priya, above Siti, sees it and may decide it.
    expect((await list(priya)).map(r => r.id)).toEqual(['from-old-account']);
  });

  it('lets the requester’s request be decided after the requester has left (BR-PTS-178)', async () => {
    const id = await send(mei);
    await db.update(teachers).set({ resignedAt: new Date('2020-01-01T00:00:00Z') }).where(eq(teachers.id, 't-mei'));
    try {
      expect((await closeLeaversRequests())).toBe(0);
      expect((await approve(siti, id)).status).toBe(200);
    } finally {
      await db.update(teachers).set({ resignedAt: null }).where(eq(teachers.id, 't-mei'));
    }
  });
});

describe('Colleagues’ requests — decided once (BR-PTS-179)', () => {
  it('tells a second approver who decided it and when, and that it wasn’t them — and points are given once', async () => {
    const id = await send(mei);
    expect((await approve(siti, id)).status).toBe(200);
    const again = await approve(priya, id);
    expect(again.status).toBe(409);
    expect(again.body).toMatchObject({ code: 'ALREADY_DECIDED', status: 'APPROVED', decidedByName: 'Siti Rahman', endedAt: expect.any(String), byYou: false });
    expect(await grants()).toHaveLength(1);
  });

  it('tells the one who decided it that it was them, so a retry after a lost answer counts as done — approve after their own decline too', async () => {
    const id = await send(mei);
    expect((await decline(siti, id)).status).toBe(200);
    const retry = await approve(siti, id);
    expect(retry.status).toBe(409);
    expect(retry.body).toMatchObject({ code: 'ALREADY_DECIDED', status: 'DECLINED', byYou: true });
    expect((await decline(siti, id)).body).toMatchObject({ code: 'ALREADY_DECIDED', status: 'DECLINED', byYou: true });
    expect(await grants()).toEqual([]);
  });

  it('gives the points once when two approve at the same moment: one is granted, the other told it was decided', async () => {
    const id = await send(mei);
    const answers = await Promise.all([approve(siti, id), approve(priya, id), approve(ada, id)]);
    expect(answers.map(a => a.status).sort()).toEqual([200, 409, 409]);
    expect(answers.filter(a => a.status === 409).every(a => a.body.code === 'ALREADY_DECIDED')).toBe(true);
    expect(await grants()).toHaveLength(1);
  });
});

describe('Colleagues’ requests — declining (BR-PTS-172)', () => {
  it('needs a reason, which the requester sees; the colleague is told nothing — and it still counts towards the rule’s limit (BR-PTS-222)', async () => {
    await db.update(pointsEarningRules).set({ requestLimit: 1 }).where(eq(pointsEarningRules.id, 'rule-love'));
    const id = await send(mei);
    for (const reason of ['', '   ']) expect((await decline(siti, id, reason)).status).toBe(400);
    expect((await stored(id)).status).toBe('WAITING');
    expect((await decline(siti, id, 'Please say what she did.')).status).toBe(200);
    expect(await stored(id)).toMatchObject({ status: 'DECLINED', reason: 'Please say what she did.', decidedByName: 'Siti Rahman', endedAt: expect.any(Date) });
    expect(await bells('u-ai')).toEqual([]);
    const again = await mei.call('POST', '/api/teachers/t-mei/points/requests', { teacherId: 't-ai', ruleId: 'rule-love', note: NOTE });
    expect([again.status, again.body.code]).toEqual([409, 'REQUEST_LIMIT']);
  });
});

describe('Colleagues’ requests — the bells (ADR 0045 piece 4)', () => {
  it('rings the nearest one above who may decide when a request is sent — never the receiver, never with what was written', async () => {
    const id = await send(mei);
    expect(await bells()).toEqual([{
      userId: 'u-siti', kind: 'POINTS_REQUESTED', title: 'Nomination: Nurul Aisyah', body: 'Love children · nominated by Mei Ling',
      link: `/hr/points/requests?r=${id}`,
    }]);
  });

  it('rings the admins when nobody above may decide', async () => {
    await send(mei, { teacherId: 't-nora' });
    expect((await bells()).map(b => [b.userId, b.kind])).toEqual([['u-ada', 'POINTS_REQUESTED']]);
  });

  it('rings nobody for a send that’s refused', async () => {
    await db.update(pointsEarningRules).set({ requestLimit: 1 }).where(eq(pointsEarningRules.id, 'rule-love'));
    await send(mei);
    await resetTables(notifications);
    expect((await mei.call('POST', '/api/teachers/t-mei/points/requests', { teacherId: 't-ai', ruleId: 'rule-love', note: NOTE })).status).toBe(409);
    expect(await bells()).toEqual([]);
  });

  it('rings once for a send that ran again after a deadlock — one request, one bell', async () => {
    const real = db.transaction.bind(db);
    // The first try writes the request, then is picked as a deadlock victim and rolled back; the second goes through.
    vi.spyOn(db, 'transaction').mockImplementationOnce((async (fn: (tx: unknown) => Promise<unknown>) => real(async tx => {
      await fn(tx);
      throw Object.assign(new Error('Deadlock found when trying to get lock'), { code: 'ER_LOCK_DEADLOCK' });
    })) as never);
    const r = await sendRequest({ id: 'u-mei', role: 'USER', teacherId: 't-mei' }, { teacherId: 't-ai', ruleId: 'rule-love', note: NOTE });
    expect(r).toEqual({ id: expect.any(String) });
    expect(await db.select().from(pointsRequests)).toHaveLength(1);
    expect((await bells()).map(b => [b.userId, b.kind])).toEqual([['u-siti', 'POINTS_REQUESTED']]);
  });

  it('tells the receiver they got points and who suggested them, and the requester that it was approved — the note in neither', async () => {
    const id = await send(mei);
    await resetTables(notifications);
    await approve(siti, id);
    expect(await bells()).toEqual(expect.arrayContaining([
      { userId: 'u-ai', kind: 'MY_POINTS', title: 'You received 20 happiness points', body: 'Love children · Kindness. Nominated by Mei Ling.', link: expect.any(String) },
      { userId: 'u-mei', kind: 'MY_POINTS_REQUEST', title: 'Nomination approved: Nurul Aisyah', body: 'Love children · 20 happiness points', link: expect.stringContaining('rewards/requests') },
    ]));
    expect(await bells()).toHaveLength(2);
    expect(JSON.stringify(await bells())).not.toContain(NOTE);
    expect(JSON.stringify(await bells())).not.toContain('Siti');
  });

  it('tells the requester a decline with its reason, never who declined it', async () => {
    const id = await send(mei);
    await resetTables(notifications);
    await decline(siti, id, 'Please say what she did.');
    expect(await bells()).toEqual([{
      userId: 'u-mei', kind: 'MY_POINTS_REQUEST', title: 'Nomination declined: Nurul Aisyah', body: 'Why: Please say what she did.', link: expect.any(String),
    }]);
  });
});

describe('Colleagues’ requests — the hourly tidy-up (BR-PTS-178, 206)', () => {
  it('closes the waiting requests for someone who has left, tells the requester, and leaves the rest — a second run changes nothing', async () => {
    const forLee = await send(mei, { teacherId: 't-lee' });
    const forNurul = await send(mei);
    const decided = await send(mei, { teacherId: 't-lee', ruleId: 'rule-help' });
    await decline(siti, decided);
    await db.update(teachers).set({ resignedAt: new Date('2026-01-02T00:00:00Z') }).where(eq(teachers.id, 't-lee'));
    await resetTables(notifications);
    expect(await closeLeaversRequests()).toBe(1);
    expect((await stored(forLee)).status).toBe('CLOSED');
    expect((await stored(forLee)).endedAt).toBeInstanceOf(Date);
    expect([(await stored(forNurul)).status, (await stored(decided)).status]).toEqual(['WAITING', 'DECLINED']);
    expect(await bells()).toEqual([{
      userId: 'u-mei', kind: 'MY_POINTS_REQUEST', title: 'Nomination closed: Lee Chong', body: 'Lee Chong has left.', link: expect.any(String),
    }]);
    expect(await closeLeaversRequests()).toBe(0);
    expect(await bells()).toHaveLength(1);
    // A closed one doesn't count towards the limit: Mei may ask again (the rule is 5 a month).
    expect((await list(siti)).map(r => r.id)).toEqual([forNurul]);
  });

  it('closes them for a staff record switched off too', async () => {
    const id = await send(mei, { teacherId: 't-lee' });
    await db.update(teachers).set({ isActive: false }).where(eq(teachers.id, 't-lee'));
    expect(await closeLeaversRequests()).toBe(1);
    expect((await stored(id)).status).toBe('CLOSED');
  });

  it('deletes declined, withdrawn and closed requests 12 months after they ended, by the Malaysian day — never approved or waiting ones', async () => {
    // Today 21 Dec 2026, noon in Malaysia: "a year ago" starts at midnight on 21 Dec 2025, Malaysian time (16:00 UTC the day before).
    const now = new Date('2026-12-21T04:00:00Z');
    const justBefore = new Date('2025-12-20T15:59:00Z');
    const justAfter = new Date('2025-12-20T16:00:00Z');
    const longAgo = new Date('2022-01-01T00:00:00Z');
    await db.insert(pointsRequests).values([
      row('declined-old', { status: 'DECLINED', endedAt: justBefore }), row('withdrawn-old', { status: 'WITHDRAWN', endedAt: longAgo }),
      row('closed-old', { status: 'CLOSED', endedAt: justBefore }), row('declined-new', { status: 'DECLINED', endedAt: justAfter }),
      row('approved-old', { status: 'APPROVED', endedAt: longAgo }), row('waiting-old', { createdAt: longAgo, sentMonth: '2022-01' }),
    ]);
    expect(await purgeEndedRequests(now)).toBe(3);
    expect((await db.select({ id: pointsRequests.id }).from(pointsRequests)).map(r => r.id).sort()).toEqual(['approved-old', 'declined-new', 'waiting-old']);
    expect(await purgeEndedRequests(now)).toBe(0);
  });
});

