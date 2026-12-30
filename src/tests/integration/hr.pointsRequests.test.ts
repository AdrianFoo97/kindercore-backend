import { describe, it, expect, beforeAll, beforeEach, afterAll } from 'vitest';
import { and, eq, sql } from 'drizzle-orm';
import { db, pool } from '../../db/client.js';
import { pointsEarningRules, pointsRequests, pointsTransactions, positions, storedImages, systemSettings, teachers, userAuthRoles, users } from '../../db/schema.js';
import { APP_REQUEST_HEADER, APP_REQUEST_VALUE } from '../../services/session.service.js';
import { requestOptions, sendRequest } from '../../services/pointsRequests.service.js';
import { resetTables } from './testDb.js';
import { anonymous, signIn, startLiveServer, type Caller, type LiveServer } from './liveServer.js';
import { PASSWORD, activeUser } from '../fixtures/users.js';

// Asking for points for a colleague (ADR 0045 piece 2, ADR 0049; points-rewards.md §6.14, BR-PTS-164 to 175, 220 to 225;
// AC-PTS-183, 184, 190, 191, 250 to 257, 259 — the asking side), over real HTTP and the real login, on the real test database.
// Nobody decides yet (piece 3) and nobody is told yet (piece 4).
//
//   Priya Prakash (t-priya, HR Manager: whole-school HR, "Grant points"; no Reports-to, so the admins decide for her)
//     ← Siti Rahman (t-siti, Team Lead: "Grant points") ← Nurul Aisyah, Mei Ling (who asks), Tan Li (two of them), Farah.
//     ← Ravi Kumar (t-ravi, asks too) and a second "nurul  AISYAH" (t-ai2), in Petaling Jaya.
//   Nora Ismail has no Reports-to. Lee has left; Ola's record is switched off. Ada is the admin (no staff record).

const NOW = new Date('2026-01-01T00:00:00Z');
const GONE = new Date('2025-06-30T00:00:00Z');
const KL = 'b-kl';
const PJ = 'b-pj';
// Each value with its icon — the heart for one saved before icons (ADR 0056); for a colleague only, each kind's limit (ADR 0055);
// and the rule's own limit per person received, none here (ADR 0071).
const LOVE = {
  id: 'rule-love', icon: 'heart', label: 'Love children', amount: 20, coreValues: [{ id: 'cv-1', name: 'Kindness', icon: 'heart', nameZh: null }],
  forColleague: true, forSelf: false, requestLimit: 1, selfRequestLimit: 1, receiveLimit: null, evidenceRequired: false,
};
// Its id sorts after Love's, its name before: the form lists by name.
const HELP = { id: 'rule-zhelp', icon: 'star', label: 'Helped a colleague', amount: 10, coreValues: [], forColleague: true, forSelf: false, requestLimit: 1, selfRequestLimit: 1, receiveLimit: null, evidenceRequired: false };
const NOTE = 'Stayed with a crying child at pick-up until the parent came.';
/** This Malaysian month, as the server counts a rule's request limit. */
const thisMonth = () => new Date(Date.now() + 8 * 3_600_000).toISOString().slice(0, 7);
const MONTHS = ['January', 'February', 'March', 'April', 'May', 'June', 'July', 'August', 'September', 'October', 'November', 'December'];
/** This Malaysian month's name and the next one's, written out here rather than taken from the code under test. */
const monthWords = () => { const m = Number(thisMonth().slice(5, 7)) - 1; return [MONTHS[m], MONTHS[(m + 1) % 12]]; };

const teacher = (id: string, name: string, reportsToTeacherId: string | null, branch: string, more: Record<string, unknown> = {}) =>
  ({ id, name, color: '#7c3aed', reportsToTeacherId, branchIds: [branch] as never, createdAt: NOW, updatedAt: NOW, ...more });
const rule = (id: string, label: string, amount: number, more: Record<string, unknown> = {}) =>
  ({ id, icon: 'star', label, amount, staffCanRequest: true, createdAt: NOW, updatedAt: NOW, ...more });

let server: LiveServer;
let mei: Caller; let ravi: Caller; let siti: Caller; let priya: Caller; let ada: Caller;

beforeAll(async () => {
  await resetTables(pointsRequests, pointsEarningRules, userAuthRoles, users, teachers, positions);
  await db.delete(systemSettings);
  await db.insert(systemSettings).values([
    { id: 's-branches', key: 'company_branches', value: [{ id: KL, name: 'Kuala Lumpur' }, { id: PJ, name: 'Petaling Jaya' }] as never, updatedAt: NOW },
    { id: 's-values', key: 'company_core_values', value: [{ id: 'cv-1', name: 'Kindness' }] as never, updatedAt: NOW },
  ]);
  await db.insert(positions).values([
    { positionId: 'P-T', name: 'Teacher', createdAt: NOW, updatedAt: NOW }, { positionId: 'P-A', name: 'Assistant', createdAt: NOW, updatedAt: NOW },
  ] as never);
  await db.insert(teachers).values([
    teacher('t-priya', 'Priya Prakash', null, KL), teacher('t-siti', 'Siti Rahman', 't-priya', KL),
    teacher('t-ai', 'Nurul Aisyah', 't-siti', KL, { positionId: 'P-T' }), teacher('t-ai2', 'nurul  AISYAH', 't-priya', PJ, { positionId: 'P-T' }),
    teacher('t-tan1', 'Tan Li', 't-siti', KL, { positionId: 'P-T' }), teacher('t-tan2', 'Tan Li', 't-siti', KL, { positionId: 'P-A' }),
    teacher('t-mei', 'Mei Ling', 't-siti', KL), teacher('t-farah', 'Farah binti Ahmad', 't-siti', KL),
    teacher('t-ravi', 'Ravi Kumar', 't-priya', PJ), teacher('t-nora', 'Nora Ismail', null, PJ),
    teacher('t-lee', 'Lee Chong', 't-siti', KL, { resignedAt: GONE }), teacher('t-ola', 'Ola Off', 't-siti', KL, { isActive: false }),
  ]);
  const user = (id: string, name: string, teacherId: string | null, more: Record<string, unknown> = {}) =>
    activeUser({ id, email: `${id.slice(2)}@kindertech.test`, name, role: 'USER', teacherId, ...more });
  await db.insert(users).values([
    await user('u-mei', 'Mei Ling', 't-mei'), await user('u-ravi', 'Ravi Kumar', 't-ravi'),
    await user('u-siti', 'Siti Rahman', 't-siti', { authRoleId: 'builtin:TEAM_LEAD' }),
    await user('u-priya', 'Priya Prakash', 't-priya', { authRoleId: 'builtin:HR_MANAGER' }),
    await user('u-farah', 'Farah binti Ahmad', 't-farah', { displayName: 'Farah' }),
    await user('u-ada', 'Ada Admin', null, { role: 'ADMIN' }),
  ]);
  server = await startLiveServer();
  const as = (who: string) => signIn(server.base, `${who}@kindertech.test`, PASSWORD);
  [mei, ravi, siti, priya, ada] = [await as('mei'), await as('ravi'), await as('siti'), await as('priya'), await as('ada')];
}, 120_000);
afterAll(async () => {
  await resetTables(pointsRequests, pointsEarningRules, userAuthRoles, users, teachers, positions);
  await db.delete(systemSettings);
  await server?.close();
  await pool.end();
});
beforeEach(async () => {
  await resetTables(pointsRequests, pointsEarningRules);
  await db.insert(pointsEarningRules).values([
    rule('rule-love', 'Love children', 20, { icon: 'heart', coreValueIds: ['cv-1'] as never }), rule('rule-zhelp', 'Helped a colleague', 10),
    rule('rule-train', 'Attend approved training', 50, { staffCanRequest: false }), rule('rule-old', 'Old rule', 5, { active: false }),
  ]);
});

const base = (teacherId = 't-mei') => `/api/teachers/${teacherId}/points/requests`;
const send = (who: Caller, body: Record<string, unknown>, teacherId = 't-mei') =>
  who.call('POST', base(teacherId), { teacherId: 't-ai', ruleId: 'rule-love', note: NOTE, ...body });
const withdraw = (who: Caller, id: string, teacherId = 't-mei') => who.call('POST', `${base(teacherId)}/${id}/withdraw`);
const options = async (who: Caller = mei, teacherId = 't-mei') => (await who.call('GET', `${base(teacherId)}/options`)).body;
const stored = async (id: string) => (await db.select().from(pointsRequests).where(eq(pointsRequests.id, id)))[0];
const everyRequest = () => db.select().from(pointsRequests).orderBy(pointsRequests.createdAt);
const blockedOf = (body: { colleagues: { teacherId: string; blocked: unknown }[] }) =>
  Object.fromEntries(body.colleagues.map(c => [c.teacherId, c.blocked]));

describe('Asking for points for a colleague — what the form offers', () => {
  it('offers only the active rules that staff may nominate under, A to Z, with their points, core values, which kinds they allow, each kind’s limit, the rule’s limit per person received and whether evidence is required, and nothing else (AC-PTS-183, 254, 277, 409; ADR 0071)', async () => {
    const { rules } = await options();
    expect(rules).toEqual([HELP, LOVE]);
    for (const r of rules) {
      expect(Object.keys(r).sort()).toEqual(['amount', 'coreValues', 'evidenceRequired', 'forColleague', 'forSelf', 'icon', 'id', 'label', 'receiveLimit', 'requestLimit', 'selfRequestLimit']);
    }
  });

  it('offers every other current colleague in any branch, by name only — never the asker, a leaver or a switched-off record — and their branch, or branch and position, only for two with the same name (AC-PTS-184)', async () => {
    const { colleagues } = await options();
    const byId = Object.fromEntries(colleagues.map((c: { teacherId: string }) => [c.teacherId, c]));
    expect(Object.keys(byId).sort()).toEqual(['t-ai', 't-ai2', 't-farah', 't-nora', 't-priya', 't-ravi', 't-siti', 't-tan1', 't-tan2']);
    // Each with their staff colour (the column's default here) and no photo, as none is uploaded (ADR 0074).
    const LOOK = { color: '#7c3aed', photo: null };
    expect(byId).toEqual({
      't-ai': { teacherId: 't-ai', name: 'Nurul Aisyah', branch: 'Kuala Lumpur', blocked: null, ...LOOK },
      't-ai2': { teacherId: 't-ai2', name: 'nurul  AISYAH', branch: 'Petaling Jaya', blocked: null, ...LOOK },
      't-tan1': { teacherId: 't-tan1', name: 'Tan Li', branch: 'Kuala Lumpur', position: 'Teacher', blocked: null, ...LOOK },
      't-tan2': { teacherId: 't-tan2', name: 'Tan Li', branch: 'Kuala Lumpur', position: 'Assistant', blocked: null, ...LOOK },
      // The name colleagues already see: her display name.
      't-farah': { teacherId: 't-farah', name: 'Farah', blocked: null, ...LOOK },
      't-nora': { teacherId: 't-nora', name: 'Nora Ismail', blocked: null, ...LOOK },
      't-priya': { teacherId: 't-priya', name: 'Priya Prakash', blocked: null, ...LOOK },
      't-ravi': { teacherId: 't-ravi', name: 'Ravi Kumar', blocked: null, ...LOOK },
      't-siti': { teacherId: 't-siti', name: 'Siti Rahman', blocked: null, ...LOOK },
    });
    for (const c of colleagues) {
      const twin = ['t-ai', 't-ai2', 't-tan1', 't-tan2'].includes(c.teacherId);
      expect('branch' in c, c.teacherId).toBe(twin);
    }
    expect(colleagues.map((c: { name: string }) => c.name.split(' ')[0].toLowerCase()))
      .toEqual(['farah', 'nora', 'nurul', 'nurul', 'priya', 'ravi', 'siti', 'tan', 'tan']);
  });

  it('marks the colleagues a manager may grant points to herself, so she is sent to Grant points, and nobody else (AC-PTS-190)', async () => {
    expect(blockedOf(await options(siti, 't-siti'))).toEqual({
      't-ai': 'canGrant', 't-tan1': 'canGrant', 't-tan2': 'canGrant', 't-mei': 'canGrant', 't-farah': 'canGrant',
      't-ai2': null, 't-ravi': null, 't-nora': null, 't-priya': null,
    });
  });

  it('marks a colleague nobody could decide for — no manager who may grant, and no admin who can sign in — and offers them again once an admin can (BR-PTS-169)', async () => {
    await db.update(users).set({ activated: false }).where(eq(users.id, 'u-ada'));
    try {
      const blocked = blockedOf(await options());
      expect([blocked['t-nora'], blocked['t-priya'], blocked['t-ai']]).toEqual(['noDecider', 'noDecider', null]);
      expect(await send(mei, { teacherId: 't-nora' })).toEqual({
        status: 409, body: { code: 'NO_DECIDER', message: 'Nobody can decide happiness points for Nora at the moment.' },
      });
    } finally {
      await db.update(users).set({ activated: true }).where(eq(users.id, 'u-ada'));
    }
    expect(blockedOf(await options())['t-nora']).toBeNull();
    expect((await send(mei, { teacherId: 't-nora' })).status).toBe(201);
  });

  it('counts what the asker asked this month for each colleague and rule — waiting, approved or declined, not withdrawn or closed, not anyone else’s — with the Malaysian month, and never what they wrote (BR-PTS-222)', async () => {
    await db.update(pointsEarningRules).set({ requestLimit: 5 }).where(eq(pointsEarningRules.id, 'rule-love'));
    const love = (await send(mei, {})).body.id;
    const approved = (await send(mei, {})).body.id;
    await db.update(pointsRequests).set({ status: 'APPROVED', amount: 20 }).where(eq(pointsRequests.id, approved));
    const closed = (await send(mei, {})).body.id;
    await db.update(pointsRequests).set({ status: 'CLOSED', endedAt: new Date() }).where(eq(pointsRequests.id, closed));
    const help = (await send(mei, { ruleId: 'rule-zhelp', teacherId: 't-siti' })).body.id;
    await db.update(pointsRequests).set({ status: 'DECLINED', reason: 'Not enough detail' }).where(eq(pointsRequests.id, help));
    const gone = (await send(mei, { teacherId: 't-ravi' })).body.id;
    expect((await withdraw(mei, gone)).status).toBe(200);
    expect((await send(ravi, { note: 'Ravi’s own words' }, 't-ravi')).status).toBe(201);
    const body = await options();
    expect([...body.askedThisMonth].sort((a: { teacherId: string }, b: { teacherId: string }) => a.teacherId.localeCompare(b.teacherId)))
      .toEqual([{ teacherId: 't-ai', ruleId: 'rule-love', count: 2 }, { teacherId: 't-siti', ruleId: 'rule-zhelp', count: 1 }]);
    expect(body.month).toBe(thisMonth());
    expect(love).toBeTruthy();
    for (const words of [NOTE, 'Ravi’s own words', 'Not enough detail']) expect(JSON.stringify(body)).not.toContain(words);
  });
});

describe('Asking for points for a colleague — sending', () => {
  it('saves what was asked, by whom and what they saw, waiting, with the Malaysian month it was sent in — and answers with its id only', async () => {
    const r = await send(mei, { note: `  ${NOTE}  ` });
    expect(r.status).toBe(201);
    expect(Object.keys(r.body)).toEqual(['id']);
    expect(await stored(r.body.id)).toMatchObject({
      requesterUserId: 'u-mei', requesterTeacherId: 't-mei', requesterName: 'Mei Ling', teacherId: 't-ai', ruleId: 'rule-love',
      ruleLabel: 'Love children', note: NOTE, status: 'WAITING', sentMonth: thisMonth(), endedAt: null,
      decidedByUserId: null, decidedByName: null, reason: null, amount: null, transactionId: null,
    });
  });

  it('lets a staff member ask about their own superior, in another branch too (BR-PTS-170)', async () => {
    expect((await send(mei, { teacherId: 't-siti' })).status).toBe(201);
    expect((await send(mei, { teacherId: 't-ravi' })).status).toBe(201);
  });

  it('refuses a nomination for yourself under a rule that allows only nominating a colleague, and one for a colleague under a rule only for yourself (409 RULE_OFF) (AC-PTS-278)', async () => {
    expect(await send(mei, { teacherId: 't-mei' })).toEqual({
      status: 409, body: { code: 'RULE_OFF', message: '“Love children” can’t be used to nominate yourself.' },
    });
    await db.update(pointsEarningRules).set({ staffCanRequest: false, staffCanRequestSelf: true }).where(eq(pointsEarningRules.id, 'rule-love'));
    expect(await send(mei, {})).toEqual({
      status: 409, body: { code: 'RULE_OFF', message: '“Love children” can’t be used to nominate a colleague.' },
    });
    expect(await everyRequest()).toEqual([]);
  });

  it('refuses a request without what they saw, or longer than 500 characters, and takes exactly 500 (400)', async () => {
    for (const note of [undefined, '', '   ', 'x'.repeat(501)]) {
      const r = await send(mei, { note });
      expect(r.status, String(note).slice(0, 10)).toBe(400);
      expect(r.body.errors[0].message).toBe(note === undefined || !note.trim() ? 'Describe what your colleague did.' : 'Use 500 characters or fewer.');
    }
    expect(await everyRequest()).toEqual([]);
    expect((await send(mei, { note: 'x'.repeat(500) })).status).toBe(201);
  });

  it('refuses a staff member whose record is switched off (403)', async () => {
    await db.update(teachers).set({ isActive: false }).where(eq(teachers.id, 't-mei'));
    try {
      expect(await send(mei, {})).toEqual({ status: 403, body: { message: 'Only current staff can nominate.' } });
    } finally {
      await db.update(teachers).set({ isActive: true }).where(eq(teachers.id, 't-mei'));
    }
    expect(await everyRequest()).toEqual([]);
  });

  it('refuses a colleague who has left, whose record is switched off, or who doesn’t exist (409 COLLEAGUE_GONE)', async () => {
    for (const teacherId of ['t-lee', 't-ola', 't-nobody']) {
      expect(await send(mei, { teacherId }), teacherId).toEqual({
        status: 409, body: { code: 'COLLEAGUE_GONE', message: 'This colleague has left or can’t be found.' },
      });
    }
    expect(await everyRequest()).toEqual([]);
  });

  it('refuses a rule that is switched off, deleted, or that staff may not ask for (409 RULE_OFF) (AC-PTS-183)', async () => {
    for (const ruleId of ['rule-old', 'rule-train', 'rule-deleted']) {
      expect(await send(mei, { ruleId }), ruleId).toEqual({
        status: 409, body: { code: 'RULE_OFF', message: 'This earning rule no longer allows nominations.' },
      });
    }
    expect(await everyRequest()).toEqual([]);
  });

  it('sends a manager who may grant that colleague herself to Grant points (409 CAN_GRANT), and lets her ask for someone outside her line (AC-PTS-190)', async () => {
    expect(await send(siti, {}, 't-siti')).toEqual({
      status: 409, body: { code: 'CAN_GRANT', message: 'You can grant Nurul happiness points yourself, in Grant happiness points.' },
    });
    expect(await everyRequest()).toEqual([]);
    expect((await send(siti, { teacherId: 't-ravi' }, 't-siti')).status).toBe(201);
  });

  it('with a limit of 1, refuses the same colleague and rule twice in a month in the form’s words (409 REQUEST_LIMIT), but takes another rule, another colleague, and another person asking for the same (AC-PTS-191)', async () => {
    expect((await send(mei, {})).status).toBe(201);
    const [now, next] = monthWords();
    expect(await send(mei, { note: 'Again' })).toEqual({
      status: 409, body: {
        code: 'REQUEST_LIMIT', limit: 1, count: 1, month: thisMonth(),
        message: `You’ve already nominated Nurul under “Love children” in ${now}. You can nominate again in ${next}.`,
      },
    });
    expect((await send(mei, { ruleId: 'rule-zhelp' })).status).toBe(201);
    expect((await send(mei, { teacherId: 't-farah' })).status).toBe(201);
    expect((await send(ravi, {}, 't-ravi')).status).toBe(201);
    expect((await everyRequest()).map(r => [r.requesterTeacherId, r.teacherId, r.ruleId, r.note]).sort()).toEqual([
      ['t-mei', 't-ai', 'rule-love', NOTE], ['t-mei', 't-ai', 'rule-zhelp', NOTE], ['t-mei', 't-farah', 'rule-love', NOTE],
      ['t-ravi', 't-ai', 'rule-love', NOTE],
    ]);
  });

  it('counts by the Malaysian month: a declined one still counts until midnight on the 1st in Malaysia, then a new one is taken (AC-PTS-191)', async () => {
    const asker = { id: 'u-mei', role: 'USER', teacherId: 't-mei' };
    const input = { teacherId: 't-ai', ruleId: 'rule-love', note: NOTE };
    // 30 November, 23:58 in Malaysia (15:58 UTC).
    const first = await sendRequest(asker, input, new Date('2026-11-30T15:58:00Z'));
    expect(first).toEqual({ id: expect.any(String) });
    expect((await stored((first as { id: string }).id)).sentMonth).toBe('2026-11');
    await db.update(pointsRequests).set({ status: 'DECLINED', reason: 'Not enough detail' }).where(eq(pointsRequests.id, (first as { id: string }).id));
    expect(await sendRequest(asker, input, new Date('2026-11-30T15:59:59.999Z'))).toMatchObject({ status: 409, extra: { code: 'REQUEST_LIMIT', month: '2026-11' } });
    expect(await requestOptions(asker, new Date('2026-11-30T15:59:59.999Z'))).toMatchObject({
      askedThisMonth: [{ teacherId: 't-ai', ruleId: 'rule-love', count: 1 }], month: '2026-11',
    });
    // 1 December, midnight in Malaysia — still 30 November in UTC.
    expect(await requestOptions(asker, new Date('2026-11-30T16:00:00Z'))).toMatchObject({ askedThisMonth: [], month: '2026-12' });
    const next = await sendRequest(asker, input, new Date('2026-11-30T16:00:00Z'));
    expect(next).toEqual({ id: expect.any(String) });
    expect((await stored((next as { id: string }).id)).sentMonth).toBe('2026-12');
  });

  it('stops new requests when a rule’s requests are switched off, and leaves one already waiting as it was (BR-PTS-177)', async () => {
    const { id } = (await send(mei, {})).body;
    const before = await stored(id);
    expect((await priya.call('PATCH', '/api/points/rules/rule-love', { staffCanRequest: false })).status).toBe(200);
    expect((await options()).rules).toEqual([HELP]);
    expect((await send(mei, { teacherId: 't-farah' })).body.code).toBe('RULE_OFF');
    expect(await stored(id)).toEqual(before);
  });
});

describe('Asking for points for a colleague — my requests and withdrawing', () => {
  it('lists only the asker’s own requests, newest first, with the colleague’s name, the rule, what they wrote and a decline’s reason — never who decided (BR-PTS-172)', async () => {
    const older = (await send(mei, { teacherId: 't-farah', ruleId: 'rule-zhelp' })).body.id;
    await db.update(pointsRequests).set({
      status: 'DECLINED', reason: 'Not enough detail', decidedByUserId: 'u-siti', decidedByName: 'Siti Rahman', endedAt: new Date(),
      createdAt: new Date(Date.now() - 60_000),
    }).where(eq(pointsRequests.id, older));
    const newer = (await send(mei, {})).body.id;
    expect((await send(ravi, { note: 'Ravi’s own words' }, 't-ravi')).status).toBe(201);
    const r = await mei.call('GET', base());
    expect(r.status).toBe(200);
    expect(r.body).toEqual([
      expect.objectContaining({ id: newer, teacherId: 't-ai', colleagueName: 'Nurul Aisyah', ruleId: 'rule-love', ruleLabel: 'Love children', note: NOTE, status: 'WAITING', reason: null }),
      expect.objectContaining({ id: older, teacherId: 't-farah', colleagueName: 'Farah', ruleLabel: 'Helped a colleague', status: 'DECLINED', reason: 'Not enough detail' }),
    ]);
    for (const row of r.body) {
      // No files on these, so no `files` key; `self` says it was for a colleague (ADR 0054, 0055).
      expect(Object.keys(row).sort()).toEqual(['amount', 'colleagueName', 'createdAt', 'endedAt', 'id', 'note', 'reason', 'ruleId', 'ruleLabel', 'self', 'status', 'teacherId']);
      expect(row.self).toBe(false);
    }
    for (const word of ['Siti', 'u-siti', 'Ravi’s own words', 'decided']) expect(JSON.stringify(r.body), word).not.toContain(word);
  });

  it('never names who decides in any reply: the form, sending, a refusal, my requests or withdrawing', async () => {
    const replies = [
      await mei.call('GET', `${base()}/options`), await send(mei, {}), await send(mei, {}), await send(mei, { teacherId: 't-nora' }),
    ];
    replies.push(await mei.call('GET', base()), await withdraw(mei, replies[1].body.id), await withdraw(mei, replies[1].body.id));
    for (const r of replies) {
      const text = JSON.stringify(r.body);
      for (const word of ['u-siti', 'u-priya', 'u-ada', 'Ada Admin', 'decider', 'userIds', '"via"', 'decidedBy']) expect(text, `${r.status} ${word}`).not.toContain(word);
    }
    // Aisyah's decider is Siti: her name is in no reply but the list of colleagues.
    for (const r of replies.slice(1)) expect(JSON.stringify(r.body)).not.toContain('Siti');
  });

  it('withdraws one that waits: it ends, keeps the month it was sent in, no longer counts, and the same can be sent again — and again after a second withdraw (AC-PTS-191)', async () => {
    const first = (await send(mei, {})).body.id;
    expect(await withdraw(mei, first)).toEqual({ status: 200, body: { ok: true } });
    expect(await stored(first)).toMatchObject({ status: 'WITHDRAWN', sentMonth: thisMonth(), endedAt: expect.any(Date) });
    const second = await send(mei, {});
    expect(second.status).toBe(201);
    expect((await withdraw(mei, second.body.id)).status).toBe(200);
    expect((await send(mei, {})).status).toBe(201);
    expect((await everyRequest()).map(r => r.status).sort()).toEqual(['WAITING', 'WITHDRAWN', 'WITHDRAWN']);
  });

  it('refuses to withdraw one already withdrawn or decided, saying where it stands (409 ALREADY_DECIDED), and changes nothing', async () => {
    const id = (await send(mei, {})).body.id;
    await withdraw(mei, id);
    expect(await withdraw(mei, id)).toEqual({
      status: 409, body: { code: 'ALREADY_DECIDED', status: 'WITHDRAWN', message: 'This nomination has already been decided.' },
    });
    const approved = (await send(mei, { teacherId: 't-farah' })).body.id;
    await db.update(pointsRequests).set({ status: 'APPROVED', amount: 20 }).where(eq(pointsRequests.id, approved));
    const before = await stored(approved);
    expect(await withdraw(mei, approved)).toMatchObject({ status: 409, body: { code: 'ALREADY_DECIDED', status: 'APPROVED' } });
    expect(await stored(approved)).toEqual(before);
  });

  it('answers “not found” to someone withdrawing another person’s request through their own address, or one that doesn’t exist, and leaves it waiting (404)', async () => {
    const id = (await send(mei, {})).body.id;
    const before = await stored(id);
    for (const [who, teacherId] of [[ravi, 't-ravi'], [siti, 't-siti']] as const) {
      expect(await withdraw(who, id, teacherId)).toEqual({ status: 404, body: { message: 'Request not found' } });
    }
    expect(await withdraw(mei, 'no-such-request')).toEqual({ status: 404, body: { message: 'Request not found' } });
    expect(await stored(id)).toEqual(before);
  });

  it('refuses every request route at someone else’s address — another teacher, their manager, whole-school HR and an admin (403) — and signed out (401)', async () => {
    const id = (await send(mei, {})).body.id;
    const routes = [
      ['GET', `${base()}/options`], ['GET', base()], ['POST', base()], ['POST', `${base()}/${id}/withdraw`],
    ] as const;
    for (const [method, path] of routes) {
      for (const [name, who] of [['ravi', ravi], ['siti', siti], ['priya', priya], ['ada', ada]] as const) {
        expect(await who.call(method, path, { teacherId: 't-farah', ruleId: 'rule-love', note: NOTE }), `${name} ${method} ${path}`)
          .toEqual({ status: 403, body: { message: 'Only the person themselves can change this.' } });
      }
      expect((await anonymous(server.base).call(method, path)).status, `nobody ${method} ${path}`).toBe(401);
    }
    expect((await everyRequest()).map(r => [r.requesterTeacherId, r.status])).toEqual([['t-mei', 'WAITING']]);
  });
});

describe('The “staff may request it” switch on an earning rule', () => {
  it('is off for a new rule unless whole-school HR switches it on; it is saved, sent back and listed in Settings and to staff (BR-PTS-164)', async () => {
    const plain = await priya.call('POST', '/api/points/rules', { icon: 'star', label: 'Tidy classroom', amount: 5 });
    expect([plain.status, plain.body.staffCanRequest]).toEqual([201, false]);
    const on = await priya.call('POST', '/api/points/rules', { icon: 'star', label: 'Kind words', amount: 15, staffCanRequest: true });
    expect([on.status, on.body.staffCanRequest]).toEqual([201, true]);
    const off = await priya.call('PATCH', `/api/points/rules/${on.body.id}`, { staffCanRequest: false });
    expect(off.body).toMatchObject({ staffCanRequest: false, label: 'Kind words', amount: 15, active: true });
    const managed = (await priya.call('GET', '/api/points/manage/rules')).body as { id: string; staffCanRequest: boolean }[];
    expect(Object.fromEntries(managed.map(r => [r.id, r.staffCanRequest]))).toMatchObject({
      [plain.body.id]: false, [on.body.id]: false, 'rule-love': true, 'rule-train': false,
    });
    const staff = (await mei.call('GET', '/api/points/rules')).body as { id: string; staffCanRequest: boolean }[];
    expect(staff.find(r => r.id === 'rule-love')?.staffCanRequest).toBe(true);
  });

  it('refuses a switch that isn’t on or off (400), and anyone but whole-school HR and admins (403)', async () => {
    expect((await priya.call('PATCH', '/api/points/rules/rule-train', { staffCanRequest: 'yes' })).status).toBe(400);
    for (const [name, who] of [['mei', mei], ['siti', siti]] as const) {
      expect((await who.call('PATCH', '/api/points/rules/rule-train', { staffCanRequest: true })).status, name).toBe(403);
    }
    expect((await db.select().from(pointsEarningRules).where(eq(pointsEarningRules.id, 'rule-train')))[0].staffCanRequest).toBe(false);
    expect((await ada.call('PATCH', '/api/points/rules/rule-train', { staffCanRequest: true })).body.staffCanRequest).toBe(true);
  });
});

describe('The request limit on each rule (ADR 0049; BR-PTS-220 to 225)', () => {
  const MEI = { id: 'u-mei', role: 'USER', teacherId: 't-mei' };
  const RAVI = { id: 'u-ravi', role: 'USER', teacherId: 't-ravi' };
  /** 10 December 2026, noon in Malaysia. */
  const DEC = new Date('2026-12-10T04:00:00Z');
  /** 1 January 2027, just after midnight in Malaysia — still 31 December in UTC. */
  const JAN = new Date('2026-12-31T16:00:00Z');
  const ask = (who = MEI, over: Partial<{ teacherId: string; ruleId: string }> = {}, now = DEC) =>
    sendRequest(who, { teacherId: 't-ai', ruleId: 'rule-love', note: NOTE, ...over }, now);
  const setLimit = (requestLimit: number | null, id = 'rule-love') =>
    db.update(pointsEarningRules).set({ requestLimit }).where(eq(pointsEarningRules.id, id));
  async function askTimes(n: number) {
    for (let i = 1; i <= n; i++) expect(await ask(), `request ${i}`).toEqual({ id: expect.any(String) });
  }
  /** Mei's requests for Aisyah under "Love children" in December, the range a send locks. */
  const MEI_FOR_AISYAH = and(
    eq(pointsRequests.requesterTeacherId, 't-mei'), eq(pointsRequests.teacherId, 't-ai'),
    eq(pointsRequests.ruleId, 'rule-love'), eq(pointsRequests.sentMonth, '2026-12'),
  );
  const meiForAisyah = () => db.select().from(pointsRequests).where(MEI_FOR_AISYAH);
  const refused = (message: string, limit: number, count: number, month = '2026-12') =>
    ({ status: 409, message, extra: { code: 'REQUEST_LIMIT', limit, count, month } });

  /** Resolves once `n` requests wait for a lock in the test database. */
  async function waitingFor(n: number) {
    for (let i = 0; i < 400; i++) {
      const [rows] = await db.execute(sql`
        SELECT COUNT(*) AS n FROM performance_schema.data_locks WHERE OBJECT_SCHEMA = DATABASE() AND LOCK_STATUS = 'WAITING'`) as unknown as [{ n: number }[]];
      if (Number(rows[0].n) >= n) return;
      await new Promise(r => setTimeout(r, 25));
    }
    throw new Error(`${n} requests never waited for the lock.`);
  }
  /** Holds Mei's range for Aisyah, sends, runs `meanwhile` once every send is waiting, then lets go. */
  async function whileRangeHeld<T>(sends: () => Promise<T>[], meanwhile: () => Promise<unknown> = async () => {}): Promise<T[]> {
    let pending: Promise<T>[] = [];
    let answered = 0;
    await db.transaction(async tx => {
      await tx.select({ id: pointsRequests.id }).from(pointsRequests).where(MEI_FOR_AISYAH).for('update');
      pending = sends();
      for (const p of pending) p.then(() => { answered += 1; }, () => { answered += 1; });
      await waitingFor(pending.length);
      expect(answered, 'answered without waiting for the lock').toBe(0);
      await meanwhile();
    });
    return Promise.all(pending);
  }

  it('with a limit of 10, takes Mei’s 10th request for Aisyah in December and refuses her 11th in the form’s words with the limit, the count and the month, sending nothing — and takes one again on 1 January (AC-PTS-250)', async () => {
    await setLimit(10);
    await askTimes(10);
    expect(await ask()).toEqual(refused('You’ve nominated Nurul under “Love children” 10 times in December, the most this rule allows. You can nominate again in January.', 10, 10));
    expect(await meiForAisyah()).toHaveLength(10);
    const next = await ask(MEI, {}, JAN);
    expect(next).toEqual({ id: expect.any(String) });
    expect((await stored((next as { id: string }).id)).sentMonth).toBe('2027-01');
  });

  it('refuses the one over a limit above 1 sent straight to the server in the same words, with the numbers (AC-PTS-250)', async () => {
    await setLimit(2, 'rule-zhelp');
    for (let i = 0; i < 2; i++) expect((await send(mei, { ruleId: 'rule-zhelp' })).status).toBe(201);
    const [now, next] = monthWords();
    expect(await send(mei, { ruleId: 'rule-zhelp' })).toEqual({
      status: 409, body: {
        code: 'REQUEST_LIMIT', limit: 2, count: 2, month: thisMonth(),
        message: `You’ve nominated Nurul under “Helped a colleague” 2 times in ${now}, the most this rule allows. You can nominate again in ${next}.`,
      },
    });
    expect(await everyRequest()).toHaveLength(2);
  });

  it('counts each requester, colleague and rule on its own: at Mei’s limit for Aisyah, Ravi can still ask for her, Mei for Siti, and Mei for Aisyah under another rule (AC-PTS-251)', async () => {
    await setLimit(10);
    await askTimes(10);
    expect(await ask()).toMatchObject({ status: 409, extra: { code: 'REQUEST_LIMIT' } });
    expect(await ask(RAVI)).toEqual({ id: expect.any(String) });
    expect(await ask(MEI, { teacherId: 't-siti' })).toEqual({ id: expect.any(String) });
    expect(await ask(MEI, { ruleId: 'rule-zhelp' })).toEqual({ id: expect.any(String) });
  });

  it('counts waiting, approved and declined requests but not withdrawn or closed ones: 3 of 5 count, so a limit of 3 refuses and a limit of 4 takes one, though one still waits (AC-PTS-252)', async () => {
    await setLimit(3);
    const statuses = ['WAITING', 'APPROVED', 'DECLINED', 'WITHDRAWN', 'CLOSED'] as const;
    await db.insert(pointsRequests).values(statuses.map((status, i) => ({
      id: `req-${i}`, requesterUserId: 'u-mei', requesterTeacherId: 't-mei', requesterName: 'Mei Ling', teacherId: 't-ai',
      ruleId: 'rule-love', ruleLabel: 'Love children', note: NOTE, status, sentMonth: '2026-12', createdAt: DEC, updatedAt: DEC,
    })));
    expect(await ask()).toEqual(refused('You’ve nominated Nurul under “Love children” 3 times in December, the most this rule allows. You can nominate again in January.', 3, 3));
    expect((await requestOptions(MEI, DEC)).askedThisMonth).toEqual([{ teacherId: 't-ai', ruleId: 'rule-love', count: 3 }]);
    await setLimit(4);
    expect(await ask()).toEqual({ id: expect.any(String) });
    expect((await requestOptions(MEI, DEC)).askedThisMonth).toEqual([{ teacherId: 't-ai', ruleId: 'rule-love', count: 4 }]);
  });

  // 40 sends: more time than one send's test needs.
  it('never refuses with no limit — Mei’s 40th request for Aisyah in December is taken, and more straight to the server — and once HR sets a limit of 10, refuses her next until January, keeping her 40 (AC-PTS-259)', { timeout: 30_000 }, async () => {
    await setLimit(null);
    await askTimes(40);
    const opts = await requestOptions(MEI, DEC);
    expect(opts.rules.find(r => r.id === 'rule-love')?.requestLimit).toBeNull();
    expect(opts.askedThisMonth).toEqual([{ teacherId: 't-ai', ruleId: 'rule-love', count: 40 }]);
    // Over HTTP the server's own clock counts, so these go to another colleague: they mustn't add to the 40.
    for (let i = 0; i < 3; i++) expect((await send(mei, { teacherId: 't-farah' })).status).toBe(201);
    expect((await priya.call('PATCH', '/api/points/rules/rule-love', { requestLimit: 10 })).body.requestLimit).toBe(10);
    expect(await ask()).toEqual(refused('You’ve nominated Nurul under “Love children” 40 times in December; this rule now allows 10. You can nominate again in January.', 10, 40));
    expect((await meiForAisyah()).map(r => r.status)).toEqual(Array(40).fill('WAITING'));
    expect(await ask(MEI, {}, JAN)).toEqual({ id: expect.any(String) });
  });

  it('lowered below what was asked, refuses the next with the real count in the form’s words and keeps the 5 already sent; lowered to 1 says “already asked”; raised again, takes one at once (AC-PTS-256)', async () => {
    await setLimit(10);
    await askTimes(5);
    const before = await meiForAisyah();
    expect((await priya.call('PATCH', '/api/points/rules/rule-love', { requestLimit: 3 })).status).toBe(200);
    expect(await ask()).toEqual(refused('You’ve nominated Nurul under “Love children” 5 times in December; this rule now allows 3. You can nominate again in January.', 3, 5));
    expect((await priya.call('PATCH', '/api/points/rules/rule-love', { requestLimit: 1 })).status).toBe(200);
    expect(await ask()).toEqual(refused('You’ve already nominated Nurul under “Love children” in December. You can nominate again in January.', 1, 5));
    expect(await meiForAisyah()).toEqual(before);
    expect((await priya.call('PATCH', '/api/points/rules/rule-love', { requestLimit: 10 })).status).toBe(200);
    expect(await ask()).toEqual({ id: expect.any(String) });
  });

  it('counts a request sent at 11:50 PM on 31 December in December and one at 12:10 AM on 1 January in January, so with a limit of 1 both are taken (AC-PTS-253)', async () => {
    const late = await ask(MEI, {}, new Date('2026-12-31T15:50:00Z'));
    const early = await ask(MEI, {}, new Date('2026-12-31T16:10:00Z'));
    expect([late, early]).toEqual([{ id: expect.any(String) }, { id: expect.any(String) }]);
    expect([(await stored((late as { id: string }).id)).sentMonth, (await stored((early as { id: string }).id)).sentMonth]).toEqual(['2026-12', '2027-01']);
    expect(await ask(MEI, {}, new Date('2026-12-31T16:20:00Z'))).toEqual(refused('You’ve already nominated Nurul under “Love children” in January. You can nominate again in February.', 1, 1, '2027-01'));
  });

  it('with one left, two sends at the same moment give exactly one request and one refusal — never one too many (ADR 0049)', async () => {
    await setLimit(2);
    await askTimes(1);
    const answers = await whileRangeHeld(() => [ask(), ask()]);
    const sent = answers.filter(a => 'id' in a);
    expect(sent).toHaveLength(1);
    expect(answers.filter(a => !('id' in a))).toEqual([refused('You’ve nominated Nurul under “Love children” 2 times in December, the most this rule allows. You can nominate again in January.', 2, 2)]);
    expect(await meiForAisyah()).toHaveLength(2);
  });

  it('uses the limit as it is once it’s the send’s turn: lowered by HR while the send waits, it refuses with the new limit and sends nothing (ADR 0049)', async () => {
    await setLimit(3);
    await askTimes(1);
    const [answer] = await whileRangeHeld(() => [ask()], () => priya.call('PATCH', '/api/points/rules/rule-love', { requestLimit: 1 }));
    expect(answer).toEqual(refused('You’ve already nominated Nurul under “Love children” in December. You can nominate again in January.', 1, 1));
    expect(await meiForAisyah()).toHaveLength(1);
  });
});

describe('The request limit on a rule’s save (ADR 0049; BR-PTS-223; AC-PTS-254, 255)', () => {
  const limitOf = async (id: string) => (await db.select().from(pointsEarningRules).where(eq(pointsEarningRules.id, id)))[0].requestLimit;
  const setLimitTo = (requestLimit: number) => db.update(pointsEarningRules).set({ requestLimit }).where(eq(pointsEarningRules.id, 'rule-love'));

  it('starts a new rule at 1, saves any whole number from 1 to 31 or no limit, and keeps it when a save leaves it out', async () => {
    const plain = await priya.call('POST', '/api/points/rules', { icon: 'star', label: 'Tidy classroom', amount: 5 });
    expect([plain.status, plain.body.requestLimit]).toEqual([201, 1]);
    const open = await priya.call('POST', '/api/points/rules', { icon: 'star', label: 'Kind words', amount: 5, staffCanRequest: true, requestLimit: null });
    expect([open.status, open.body.requestLimit, await limitOf(open.body.id)]).toEqual([201, null, null]);
    for (const requestLimit of [31, 1, 10, null]) {
      const r = await priya.call('PATCH', '/api/points/rules/rule-love', { requestLimit });
      expect([r.status, r.body.requestLimit, await limitOf('rule-love')], String(requestLimit)).toEqual([200, requestLimit, requestLimit]);
    }
    expect((await priya.call('PATCH', '/api/points/rules/rule-love', { amount: 25 })).body).toMatchObject({ amount: 25, requestLimit: null });
    await priya.call('PATCH', '/api/points/rules/rule-love', { requestLimit: 7 });
    expect((await priya.call('PATCH', '/api/points/rules/rule-love', { staffCanRequest: false })).body).toMatchObject({ staffCanRequest: false, requestLimit: 7 });
  });

  it('refuses 0, 32, 2.5, 1.5, a negative number and words as a limit, on that field, and changes nothing (400)', async () => {
    await setLimitTo(10);
    for (const requestLimit of [0, 32, 2.5, 1.5, -1, '3', '']) {
      for (const [method, path] of [['PATCH', '/api/points/rules/rule-love'], ['POST', '/api/points/rules']] as const) {
        const r = await priya.call(method, path, { icon: 'star', label: 'Love children', amount: 20, requestLimit });
        expect(r.status, `${method} ${JSON.stringify(requestLimit)}`).toBe(400);
        expect(r.body.errors.map((e: { path: string[] }) => e.path[0]), `${method} ${JSON.stringify(requestLimit)}`).toEqual(['requestLimit']);
      }
    }
    expect(await limitOf('rule-love')).toBe(10);
    expect(await db.select().from(pointsEarningRules)).toHaveLength(4);
  });

  it('refuses a limit sent by a teacher or a Team Lead who grants points (403), and lets an admin set one', async () => {
    for (const [name, who] of [['mei', mei], ['siti', siti]] as const) {
      expect((await who.call('PATCH', '/api/points/rules/rule-love', { requestLimit: 31 })).status, name).toBe(403);
    }
    expect(await limitOf('rule-love')).toBe(1);
    expect((await ada.call('PATCH', '/api/points/rules/rule-love', { requestLimit: null })).body.requestLimit).toBeNull();
  });

  it('lists the limit in HR’s Settings, and never in the staff How to earn list', async () => {
    await setLimitTo(10);
    const managed = (await priya.call('GET', '/api/points/manage/rules')).body as { id: string; requestLimit?: number | null }[];
    expect(Object.fromEntries(managed.map(r => [r.id, r.requestLimit]))).toEqual({ 'rule-love': 10, 'rule-zhelp': 1, 'rule-train': 1, 'rule-old': 1 });
    for (const who of [mei, priya, ada]) {
      const staff = (await who.call('GET', '/api/points/rules')).body as Record<string, unknown>[];
      expect(staff.length).toBeGreaterThan(0);
      for (const r of staff) expect(r).not.toHaveProperty('requestLimit');
    }
  });
});

// Colleague photos on Nominate (ADR 0074; points-rewards.md BR-PTS-346, 347): each colleague she could pick there comes with a
// photo link signed for her, as the Leaderboard's (ADR 0038); nobody else's photo, none at all while no rule allows
// nominating a colleague, and none to someone viewing her staff app. Ravi, Nora, Nurul and Ola get an account with a photo here.
describe('Nominate — whose photos the colleague list gives (BR-PTS-346; ADR 0074)', () => {
  const WITH_PHOTO = ['ravi', 'nora', 'ai', 'ola'];
  type Listed = { teacherId: string; photo: { id: string; url: string } | null };
  const photosOf = (body: { colleagues: Listed[] }) => Object.fromEntries(body.colleagues.map(c => [c.teacherId, c.photo?.id ?? null]));
  const load = (url: string, who: Caller) => fetch(`${server.base}${url}`, { headers: { cookie: who.cookie! } });
  /** The options as an admin's View Staff App window for Mei asks for them (ADR 0067). */
  const optionsInWindow = async () => {
    const r = await fetch(`${server.base}${base('t-mei')}/options`, { headers: { cookie: ada.cookie!, [APP_REQUEST_HEADER]: APP_REQUEST_VALUE, 'X-View-As': 't-mei' } });
    return { status: r.status, body: await r.json() as { colleagues: Listed[] } };
  };

  beforeAll(async () => {
    await resetTables(storedImages, pointsTransactions);
    await db.insert(storedImages).values(WITH_PHOTO.map(who => ({ id: `photo-${who}`, kind: 'profile', mimeType: 'image/jpeg', data: Buffer.from(`jpeg of ${who}`), createdAt: NOW })));
    await db.update(users).set({ photoImageId: 'photo-ravi' }).where(eq(users.id, 'u-ravi'));
    await db.insert(users).values(await Promise.all(['nora', 'ai', 'ola'].map(who =>
      activeUser({ id: `u-${who}`, email: `${who}@kindertech.test`, role: 'USER', teacherId: `t-${who}`, photoImageId: `photo-${who}` }))));
    // On the Leaderboard this month: Ravi and Ola.
    await db.insert(pointsTransactions).values(['ravi', 'ola'].map((who, i) => ({
      id: `tx-photo-${i}`, teacherId: `t-${who}`, kind: 'earned' as const, label: 'Grant', delta: 10 - i, balanceAfter: 0, date: `${thisMonth()}-01`, createdAt: NOW,
    })));
  });
  afterAll(async () => {
    await db.delete(users).where(sql`${users.id} in ('u-nora', 'u-ai', 'u-ola')`);
    await db.update(users).set({ photoImageId: null }).where(eq(users.id, 'u-ravi'));
    await resetTables(storedImages, pointsTransactions);
  });

  it('gives each colleague she could nominate their photo, by a link signed for her that loads it — and null for one with no photo', async () => {
    const body = await options();
    const photos = photosOf(body);
    expect([photos['t-ravi'], photos['t-ai'], photos['t-nora'], photos['t-siti']]).toEqual(['photo-ravi', 'photo-ai', 'photo-nora', null]);
    // A switched-off record is never listed, so neither is her photo.
    expect('t-ola' in photos).toBe(false);
    const ravi = body.colleagues.find((c: Listed) => c.teacherId === 't-ravi')!.photo!;
    const r = await load(ravi.url, mei);
    expect([r.status, Buffer.from(await r.arrayBuffer()).toString()]).toEqual([200, 'jpeg of ravi']);
    // Signed for Mei: not a link anyone else can use.
    expect((await load(ravi.url, siti)).status).toBe(403);
  });

  it('gives no photo for a colleague nobody can approve happiness points for — the others keep theirs', async () => {
    await db.update(users).set({ activated: false }).where(eq(users.id, 'u-ada'));
    try {
      const body = await options();
      expect(blockedOf(body)['t-nora']).toBe('noDecider');
      expect(photosOf(body)['t-nora']).toBeNull();
      expect(photosOf(body)['t-ravi']).toBe('photo-ravi');
    } finally {
      await db.update(users).set({ activated: true }).where(eq(users.id, 'u-ada'));
    }
  });

  it('gives no photos at all while no active rule allows nominating a colleague — only nominating yourself', async () => {
    await db.update(pointsEarningRules).set({ staffCanRequest: false, staffCanRequestSelf: true }).where(eq(pointsEarningRules.id, 'rule-love'));
    await db.update(pointsEarningRules).set({ staffCanRequest: false }).where(eq(pointsEarningRules.id, 'rule-zhelp'));
    const body = await options();
    expect(body.rules.map((r: { id: string; forColleague: boolean }) => [r.id, r.forColleague])).toEqual([['rule-love', false]]);
    expect(Object.values(photosOf(body)).every(p => p === null)).toBe(true);
    expect(body.colleagues.length).toBeGreaterThan(0);
  });

  it('gives no photos to an admin viewing her staff app (View Staff App), though she herself gets them', async () => {
    const seen = await optionsInWindow();
    expect(seen.status).toBe(200);
    expect(seen.body.colleagues.map(c => c.teacherId)).toContain('t-ravi');
    expect(Object.values(photosOf(seen.body)).every(p => p === null)).toBe(true);
    expect(photosOf(await options())['t-ravi']).toBe('photo-ravi');
  });

  it('stops a photo once the staff record is switched off: the links Nominate and the Leaderboard gave no longer load, and neither gives it again (BR-PTS-60, 347)', async () => {
    const nominateLink = (await options()).colleagues.find((c: Listed) => c.teacherId === 't-ravi').photo.url as string;
    const board = async () => (await mei.call('GET', '/api/teachers/t-mei/points/standings?period=current')).body as { rows: Listed[] };
    const boardRow = (await board()).rows.find(r => r.teacherId === 't-ravi')!;
    expect(boardRow.photo?.id).toBe('photo-ravi');
    for (const url of [nominateLink, boardRow.photo!.url]) expect((await load(url, mei)).status).toBe(200);
    await db.update(teachers).set({ isActive: false }).where(eq(teachers.id, 't-ravi'));
    try {
      for (const url of [nominateLink, boardRow.photo!.url]) expect((await load(url, mei)).status).toBe(404);
      expect('t-ravi' in photosOf(await options())).toBe(false);
      expect((await board()).rows.find(r => r.teacherId === 't-ravi')?.photo ?? null).toBeNull();
      // Ola's record was switched off all along: the board never gives hers either.
      expect((await board()).rows.find(r => r.teacherId === 't-ola')?.photo ?? null).toBeNull();
    } finally {
      await db.update(teachers).set({ isActive: true }).where(eq(teachers.id, 't-ravi'));
    }
  });
});
