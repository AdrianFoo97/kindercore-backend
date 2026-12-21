import { describe, it, expect, beforeAll, beforeEach, afterAll } from 'vitest';
import { eq } from 'drizzle-orm';
import { db, pool } from '../../db/client.js';
import { pointsEarningRules, pointsRequests, positions, systemSettings, teachers, userAuthRoles, users } from '../../db/schema.js';
import { requestOptions, sendRequest } from '../../services/pointsRequests.service.js';
import { resetTables } from './testDb.js';
import { anonymous, signIn, startLiveServer, type Caller, type LiveServer } from './liveServer.js';
import { PASSWORD, activeUser } from '../fixtures/users.js';

// Asking for points for a colleague (ADR 0045 piece 2; points-rewards.md §6.14, BR-PTS-164 to 175; AC-PTS-183, 184, 190,
// 191 — the asking side), over real HTTP and the real login, on the real test database. Nobody decides yet (piece 3) and
// nobody is told yet (piece 4).
//
//   Priya Prakash (t-priya, HR Manager: whole-school HR, "Grant points"; no Reports-to, so the admins decide for her)
//     ← Siti Rahman (t-siti, Team Lead: "Grant points") ← Nurul Aisyah, Mei Ling (who asks), Tan Li (two of them), Farah.
//     ← Ravi Kumar (t-ravi, asks too) and a second "nurul  AISYAH" (t-ai2), in Petaling Jaya.
//   Nora Ismail has no Reports-to. Lee has left; Ola's record is switched off. Ada is the admin (no staff record).

const NOW = new Date('2026-01-01T00:00:00Z');
const GONE = new Date('2025-06-30T00:00:00Z');
const KL = 'b-kl';
const PJ = 'b-pj';
const LOVE = { id: 'rule-love', icon: 'heart', label: 'Love children', amount: 20, coreValues: [{ id: 'cv-1', name: 'Kindness' }] };
// Its id sorts after Love's, its name before: the form lists by name.
const HELP = { id: 'rule-zhelp', icon: 'star', label: 'Helped a colleague', amount: 10, coreValues: [] };
const NOTE = 'Stayed with a crying child at pick-up until the parent came.';
/** This Malaysian month, as the server counts once a month. */
const thisMonth = () => new Date(Date.now() + 8 * 3_600_000).toISOString().slice(0, 7);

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
  it('offers only the active rules that staff may ask for, A to Z, with their points and core values and nothing else (AC-PTS-183)', async () => {
    const { rules } = await options();
    expect(rules).toEqual([HELP, LOVE]);
    for (const r of rules) expect(Object.keys(r).sort()).toEqual(['amount', 'coreValues', 'icon', 'id', 'label']);
  });

  it('offers every other current colleague in any branch, by name only — never the asker, a leaver or a switched-off record — and their branch, or branch and position, only for two with the same name (AC-PTS-184)', async () => {
    const { colleagues } = await options();
    const byId = Object.fromEntries(colleagues.map((c: { teacherId: string }) => [c.teacherId, c]));
    expect(Object.keys(byId).sort()).toEqual(['t-ai', 't-ai2', 't-farah', 't-nora', 't-priya', 't-ravi', 't-siti', 't-tan1', 't-tan2']);
    expect(byId).toEqual({
      't-ai': { teacherId: 't-ai', name: 'Nurul Aisyah', branch: 'Kuala Lumpur', blocked: null },
      't-ai2': { teacherId: 't-ai2', name: 'nurul  AISYAH', branch: 'Petaling Jaya', blocked: null },
      't-tan1': { teacherId: 't-tan1', name: 'Tan Li', branch: 'Kuala Lumpur', position: 'Teacher', blocked: null },
      't-tan2': { teacherId: 't-tan2', name: 'Tan Li', branch: 'Kuala Lumpur', position: 'Assistant', blocked: null },
      // The name colleagues already see: her display name.
      't-farah': { teacherId: 't-farah', name: 'Farah', blocked: null },
      't-nora': { teacherId: 't-nora', name: 'Nora Ismail', blocked: null },
      't-priya': { teacherId: 't-priya', name: 'Priya Prakash', blocked: null },
      't-ravi': { teacherId: 't-ravi', name: 'Ravi Kumar', blocked: null },
      't-siti': { teacherId: 't-siti', name: 'Siti Rahman', blocked: null },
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
        status: 409, body: { code: 'NO_DECIDER', message: 'Nobody can decide points for Nora at the moment.' },
      });
    } finally {
      await db.update(users).set({ activated: true }).where(eq(users.id, 'u-ada'));
    }
    expect(blockedOf(await options())['t-nora']).toBeNull();
    expect((await send(mei, { teacherId: 't-nora' })).status).toBe(201);
  });

  it('lists what the asker already asked for this month — waiting or declined, not withdrawn, not anyone else’s — and never what they wrote', async () => {
    const love = (await send(mei, {})).body.id;
    const help = (await send(mei, { ruleId: 'rule-zhelp', teacherId: 't-siti' })).body.id;
    await db.update(pointsRequests).set({ status: 'DECLINED', reason: 'Not enough detail' }).where(eq(pointsRequests.id, help));
    const gone = (await send(mei, { teacherId: 't-ravi' })).body.id;
    expect((await withdraw(mei, gone)).status).toBe(200);
    expect((await send(ravi, { note: 'Ravi’s own words' }, 't-ravi')).status).toBe(201);
    const body = await options();
    expect([...body.askedThisMonth].sort((a: { teacherId: string }, b: { teacherId: string }) => a.teacherId.localeCompare(b.teacherId)))
      .toEqual([{ teacherId: 't-ai', ruleId: 'rule-love' }, { teacherId: 't-siti', ruleId: 'rule-zhelp' }]);
    expect(love).toBeTruthy();
    for (const words of [NOTE, 'Ravi’s own words', 'Not enough detail']) expect(JSON.stringify(body)).not.toContain(words);
  });
});

describe('Asking for points for a colleague — sending', () => {
  it('saves what was asked, by whom and what they saw, waiting, for this Malaysian month — and answers with its id only', async () => {
    const r = await send(mei, { note: `  ${NOTE}  ` });
    expect(r.status).toBe(201);
    expect(Object.keys(r.body)).toEqual(['id']);
    expect(await stored(r.body.id)).toMatchObject({
      requesterUserId: 'u-mei', requesterTeacherId: 't-mei', requesterName: 'Mei Ling', teacherId: 't-ai', ruleId: 'rule-love',
      ruleLabel: 'Love children', note: NOTE, status: 'WAITING', onceMonth: thisMonth(), endedAt: null,
      decidedByUserId: null, decidedByName: null, reason: null, amount: null, transactionId: null,
    });
  });

  it('lets a staff member ask about their own superior, in another branch too (BR-PTS-170)', async () => {
    expect((await send(mei, { teacherId: 't-siti' })).status).toBe(201);
    expect((await send(mei, { teacherId: 't-ravi' })).status).toBe(201);
  });

  it('refuses asking for yourself (400)', async () => {
    expect(await send(mei, { teacherId: 't-mei' })).toEqual({ status: 400, body: { message: 'You can’t ask for points for yourself.' } });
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
      expect(await send(mei, {})).toEqual({ status: 403, body: { message: 'Only current staff can ask for points for a colleague.' } });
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
        status: 409, body: { code: 'RULE_OFF', message: 'This earning rule can’t be asked for any more.' },
      });
    }
    expect(await everyRequest()).toEqual([]);
  });

  it('sends a manager who may grant that colleague herself to Grant points (409 CAN_GRANT), and lets her ask for someone outside her line (AC-PTS-190)', async () => {
    expect(await send(siti, {}, 't-siti')).toEqual({
      status: 409, body: { code: 'CAN_GRANT', message: 'You can grant Nurul points yourself, in Grant points.' },
    });
    expect(await everyRequest()).toEqual([]);
    expect((await send(siti, { teacherId: 't-ravi' }, 't-siti')).status).toBe(201);
  });

  it('refuses the same colleague and rule twice in a month (409 ONCE_A_MONTH), but takes another rule, another colleague, and another person asking for the same (AC-PTS-191)', async () => {
    expect((await send(mei, {})).status).toBe(201);
    expect(await send(mei, { note: 'Again' })).toEqual({
      status: 409, body: { code: 'ONCE_A_MONTH', message: 'You’ve already asked for “Love children” for Nurul this month.' },
    });
    expect((await send(mei, { ruleId: 'rule-zhelp' })).status).toBe(201);
    expect((await send(mei, { teacherId: 't-farah' })).status).toBe(201);
    expect((await send(ravi, {}, 't-ravi')).status).toBe(201);
    expect((await everyRequest()).map(r => [r.requesterTeacherId, r.teacherId, r.ruleId, r.note]).sort()).toEqual([
      ['t-mei', 't-ai', 'rule-love', NOTE], ['t-mei', 't-ai', 'rule-zhelp', NOTE], ['t-mei', 't-farah', 'rule-love', NOTE],
      ['t-ravi', 't-ai', 'rule-love', NOTE],
    ]);
  });

  it('counts once a month by the Malaysian month: a declined one still counts until midnight on the 1st in Malaysia, then a new one is taken (AC-PTS-191)', async () => {
    const asker = { id: 'u-mei', role: 'USER', teacherId: 't-mei' };
    const input = { teacherId: 't-ai', ruleId: 'rule-love', note: NOTE };
    // 30 November, 23:58 in Malaysia (15:58 UTC).
    const first = await sendRequest(asker, input, new Date('2026-11-30T15:58:00Z'));
    expect(first).toEqual({ id: expect.any(String) });
    expect((await stored((first as { id: string }).id)).onceMonth).toBe('2026-11');
    await db.update(pointsRequests).set({ status: 'DECLINED', reason: 'Not enough detail' }).where(eq(pointsRequests.id, (first as { id: string }).id));
    expect(await sendRequest(asker, input, new Date('2026-11-30T15:59:59.999Z'))).toMatchObject({ status: 409, extra: { code: 'ONCE_A_MONTH' } });
    expect((await requestOptions(asker, new Date('2026-11-30T15:59:59.999Z'))).askedThisMonth).toEqual([{ teacherId: 't-ai', ruleId: 'rule-love' }]);
    // 1 December, midnight in Malaysia — still 30 November in UTC.
    expect((await requestOptions(asker, new Date('2026-11-30T16:00:00Z'))).askedThisMonth).toEqual([]);
    const next = await sendRequest(asker, input, new Date('2026-11-30T16:00:00Z'));
    expect(next).toEqual({ id: expect.any(String) });
    expect((await stored((next as { id: string }).id)).onceMonth).toBe('2026-12');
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
      expect(Object.keys(row).sort()).toEqual(['amount', 'colleagueName', 'createdAt', 'endedAt', 'id', 'note', 'reason', 'ruleId', 'ruleLabel', 'status', 'teacherId']);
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

  it('withdraws one that waits: it ends, no longer counts this month, and the same can be sent again — and again after a second withdraw (AC-PTS-191)', async () => {
    const first = (await send(mei, {})).body.id;
    expect(await withdraw(mei, first)).toEqual({ status: 200, body: { ok: true } });
    expect(await stored(first)).toMatchObject({ status: 'WITHDRAWN', onceMonth: null, endedAt: expect.any(Date) });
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
      status: 409, body: { code: 'ALREADY_DECIDED', status: 'WITHDRAWN', message: 'This request has already been decided.' },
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
