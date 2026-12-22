import { describe, it, expect, beforeAll, afterAll } from 'vitest';
import { eq } from 'drizzle-orm';
import { db, pool } from '../../db/client.js';
import {
  candidates, careerRecords, departments, positions, staffJoinRequests, systemSettings, teacherAllowances, teachers, userAuthRoles, users,
} from '../../db/schema.js';
import { ARCHITECTURE } from '../../architecture/architecture.generated.js';
import { APPROVED_PUBLIC } from '../securityPolicy.js';
import { resetTables } from './testDb.js';
import { signIn, startLiveServer, type Caller, type LiveServer } from './liveServer.js';
import { PASSWORD, activeUser } from '../fixtures/users.js';
import { positionRows } from '../fixtures/permissions.js';

// A new joiner never receives HR's onboarding tasks about them (staff-onboarding.md, first non-negotiable; ADR 0043), over
// real HTTP and the real login. Both lists are kept on the staff record, and every reply that sent the record used to
// carry them, to the joiner's own browser too. Now no staff record does; the lists have their own requests. HR's checklist as
// set up in Settings (the tasks every new joiner gets) goes only to those who may change it: whole-school HR and admins.

const NOW = new Date('2026-01-01T00:00:00Z');
const JOINER = 't-joy';
const HR_LIST = [{ task: 'Check Joy’s references again', done: true }, { task: 'Decide on Joy’s probation', done: false }];
const OWN_LIST = [{ task: 'Read the staff handbook', done: false }, { task: 'Meet your buddy', done: true }];
/** HR's checklist in Settings, and the rest of the settings everyone signed in is sent. */
const HR_CHECKLIST = ['Sign contract', 'Check references with the last employer'];
const OTHER_SETTINGS = { staff_self_onboarding_tasks: ['Read the How-To Guides'], kinder_address: '1 Jalan Contoh', school_news_show_days: 14 };
/** What HR chooses for someone joining through Recruitment or the New staff form. */
const JOIN_DETAILS = {
  phone: '0123456789', positionId: 'P-CT', level: 0, employmentType: 'full-time', joinDate: '2026-02-01', salaryType: 'fixed',
  fixedSalaryAmount: 2800, hasEpf: true, hasSocso: true, hasEis: true, allowances: [], reportsToTeacherId: null,
};

let server: LiveServer;
let joiner: Caller;
let hr: Caller;
let finance: Caller;
let lead: Caller;
let hrManager: Caller;
let admin: Caller;
let colleague: Caller;

beforeAll(async () => {
  await resetTables(staffJoinRequests, teacherAllowances, careerRecords, userAuthRoles, users, teachers, candidates, positions, departments, systemSettings);
  await db.insert(positions).values(positionRows);
  // Class Teacher in a Management department, so a new hire may report to nobody (Reports to is required on add).
  await db.insert(departments).values({ departmentId: 'D-MGT', name: 'Management', isManagement: true, createdAt: NOW, updatedAt: NOW });
  await db.update(positions).set({ departmentId: 'D-MGT' }).where(eq(positions.positionId, 'P-CT'));
  await db.insert(systemSettings).values([
    { id: 's-hr', key: 'staff_onboarding_tasks', value: HR_CHECKLIST, updatedAt: NOW },
    ...Object.entries(OTHER_SETTINGS).map(([key, value], i) => ({ id: `s-${i}`, key, value, updatedAt: NOW })),
  ]);
  await db.insert(teachers).values([
    { id: 't-boss', name: 'Bea Boss', color: '#7c3aed', createdAt: NOW, updatedAt: NOW },
    { id: 't-col', name: 'Cole Colleague', color: '#0ea5e9', createdAt: NOW, updatedAt: NOW },
    {
      id: JOINER, name: 'Joy Joiner', color: '#22c55e', reportsToTeacherId: 't-boss', onboardingCompleted: false,
      onboardingProgress: HR_LIST, selfOnboardingProgress: OWN_LIST, createdAt: NOW, updatedAt: NOW,
    },
  ]);
  await db.insert(candidates).values({ id: 'c-ben', submittedAt: NOW, fullName: 'Ben Lim', phone: '0198765432', status: 'OFFER_SENT' });
  await db.insert(staffJoinRequests).values({
    id: 'j-mei', fullName: 'Mei Ong', phone: '0171234567', dob: '1998-04-12', email: 'mei@example.test', status: 'PENDING', createdAt: NOW,
  });
  await db.insert(users).values([
    await activeUser({ id: 'u-joy', email: 'joy@kindertech.test', role: 'USER', teacherId: JOINER, authRoleId: 'builtin:TEACHER' }),
    await activeUser({ id: 'u-hr', email: 'hr@kindertech.test', role: 'USER', authRoleId: 'builtin:HR_DIRECTOR' }),
    await activeUser({ id: 'u-lead', email: 'lead@kindertech.test', role: 'USER', teacherId: 't-boss', authRoleId: 'builtin:TEAM_LEAD' }),
    await activeUser({ id: 'u-mgr', email: 'mgr@kindertech.test', role: 'USER', authRoleId: 'builtin:HR_MANAGER' }),
    await activeUser({ id: 'u-fin', email: 'fin@kindertech.test', role: 'USER', authRoleId: 'builtin:FINANCE_MANAGER' }),
    await activeUser({ id: 'u-ada', email: 'ada@kindertech.test' }),
    await activeUser({ id: 'u-col', email: 'col@kindertech.test', role: 'USER', teacherId: 't-col', authRoleId: 'builtin:TEACHER' }),
  ]);
  server = await startLiveServer();
  [joiner, hr, finance, admin, lead, hrManager, colleague] = await Promise.all(['joy', 'hr', 'fin', 'ada', 'lead', 'mgr', 'col'].map(n => signIn(server.base, `${n}@kindertech.test`, PASSWORD)));
}, 120_000);
afterAll(async () => { await server?.close(); await pool.end(); });

type Row = { id: string; name: string; onboardingCompleted?: boolean };
async function get(who: Caller, path: string) {
  const r = await who.call('GET', path);
  expect(r.status, path).toBe(200);
  return r.body;
}
/** Neither list by name, nor a word of one, anywhere in the reply. */
function expectNoLists(reply: unknown, what: string) {
  const text = JSON.stringify(reply);
  for (const leak of ['onboardingProgress', 'selfOnboardingProgress', ...HR_LIST.map(t => t.task), ...OWN_LIST.map(t => t.task)]) {
    expect(text.includes(leak), `${what} carries “${leak}”`).toBe(false);
  }
}

describe('Onboarding lists — what the new joiner receives', () => {
  it('leaves both lists out of the staff list and their own pay record, and still says whether onboarding is finished', async () => {
    const staff = await get(joiner, '/api/planner/teachers') as Row[];
    expectNoLists(staff, 'the staff list');
    // Their own row is the full one (it has their pay settings), not a colleague's name and colour.
    expect(staff.find(t => t.id === JOINER)).toMatchObject({ name: 'Joy Joiner', hasEpf: expect.any(Boolean), onboardingCompleted: false });

    const pay = await get(joiner, `/api/salary/teachers/${JOINER}`) as Row;
    expectNoLists(pay, 'their pay record');
    expect(pay).toMatchObject({ id: JOINER, activeThisMonth: true, onboardingCompleted: false });
  });

  it('never sends them a word of HR’s list about them, whatever page they open', async () => {
    const pages = ARCHITECTURE.routeGroups.flatMap(g => g.endpoints).filter(e => e.method === 'GET' && !(`GET ${e.path}` in APPROVED_PUBLIC));
    const told: string[] = [];
    let opened = 0;
    for (const { path } of pages) {
      const r = await joiner.call('GET', path.replace(/:(\w+)/g, (_m, p: string) => (p === 'teacherId' ? JOINER : 'probe-id')));
      if (r.status === 200) opened += 1;
      const text = JSON.stringify(r.body);
      if ([...HR_LIST.map(t => t.task), ...HR_CHECKLIST].some(task => text.includes(task))) told.push(path);
    }
    expect(told, 'These sent the joiner HR’s tasks').toEqual([]);
    expect(opened).toBeGreaterThan(30); // they really did get in: not a pass because everything was refused
  }, 120_000);
});

describe('Onboarding lists — every other staff record', () => {
  it('leaves both lists out for HR, Finance and an admin too — the staff list, everyone’s pay and one person’s', async () => {
    for (const [who, caller] of Object.entries({ hr, finance, admin })) {
      for (const path of ['/api/planner/teachers', '/api/salary/teachers']) {
        const rows = await get(caller, path) as Row[];
        expectNoLists(rows, `${who}: ${path}`);
        expect(rows.find(t => t.id === JOINER), `${who}: ${path}`).toMatchObject({ name: 'Joy Joiner', onboardingCompleted: false });
      }
    }
    for (const [who, caller] of Object.entries({ hr, admin })) {
      const one = await get(caller, `/api/salary/teachers/${JOINER}`);
      expectNoLists(one, `${who}: one person’s pay`);
      expect(one, who).toMatchObject({ id: JOINER, onboardingCompleted: false });
    }
  });

  it('leaves both lists out of the reply to adding, editing, hiring and approving someone — who still gets both lists', async () => {
    const added = await hr.call('POST', '/api/planner/teachers', { name: 'Nia New', color: '#22c55e', reportsToTeacherId: 't-boss', createdAt: '2026-01-06' });
    const hired = await hr.call('POST', '/api/candidates/c-ben/hire', JOIN_DETAILS);
    const approved = await hr.call('POST', '/api/staff-joins/j-mei/approve', JOIN_DETAILS);
    const replies = { add: [added, added.body, 'Nia New'], hire: [hired, hired.body.teacher, 'Ben Lim'], approve: [approved, approved.body.teacher, 'Mei Ong'] } as const;
    for (const [what, [reply, row, name]] of Object.entries(replies)) {
      expect(reply.status, `${what}: ${JSON.stringify(reply.body)}`).toBe(201);
      expectNoLists(reply.body, what);
      expect(row, what).toMatchObject({ name, onboardingCompleted: false });
      const [saved] = await db.select().from(teachers).where(eq(teachers.id, row.id));
      expect([saved.onboardingProgress, saved.selfOnboardingProgress], what)
        .toEqual([HR_CHECKLIST.map(task => ({ task, done: false })), [{ task: 'Read the How-To Guides', done: false }]]);
    }

    const edited = await hr.call('PUT', `/api/planner/teachers/${JOINER}`, { phone: '0111111111' });
    expect(edited.status).toBe(200);
    expectNoLists(edited.body, 'edit');
    expect(edited.body).toMatchObject({ id: JOINER, phone: '0111111111', onboardingCompleted: false });
    // Editing the record left both lists, ticks included, as they were.
    const [joy] = await db.select().from(teachers).where(eq(teachers.id, JOINER));
    expect([joy.onboardingProgress, joy.selfOnboardingProgress]).toEqual([HR_LIST, OWN_LIST]);
  });
});

describe('Onboarding lists — HR’s checklist in Settings', () => {
  it('isn’t sent to the new joiner, or to a Team Lead who has HR only for their team — who still get every other setting', async () => {
    for (const [who, caller] of Object.entries({ joiner, 'Team Lead': lead, 'Finance Manager': finance })) {
      const settings = await get(caller, '/api/settings');
      expect(settings, who).not.toHaveProperty('staff_onboarding_tasks');
      expect(JSON.stringify(settings), who).not.toContain(HR_CHECKLIST[0]);
      // Nothing else went with it: the joiner's own checklist, and the same settings as an admin.
      expect(settings, who).toMatchObject(OTHER_SETTINGS);
      const { staff_onboarding_tasks: _hrOnly, ...rest } = await get(admin, '/api/settings');
      expect(settings, who).toEqual(rest);
    }
  });

  it('is still sent to those who may change it: whole-school HR — with or without pay — and an admin', async () => {
    for (const [who, caller] of Object.entries({ 'HR Manager': hrManager, 'HR Director': hr, admin })) {
      expect(await get(caller, '/api/settings'), who).toMatchObject({ staff_onboarding_tasks: HR_CHECKLIST, ...OTHER_SETTINGS });
    }
  });
});

describe('Onboarding lists — the requests that are for them', () => {
  const tasksOf = (page: { groups: { tasks: { task: string; done: boolean; list: string }[] }[] }) =>
    page.groups.flatMap(g => g.tasks.map(t => ({ task: t.task, done: t.done, list: t.list })));

  it('gives HR both lists on the joiner’s page, never on HR → Onboarding’s list, and the joiner can open neither', async () => {
    const rows = await get(hr, '/api/staff-onboarding') as Row[];
    expect(rows.find(r => r.id === JOINER)).toMatchObject({ name: 'Joy Joiner' });
    expectNoLists(rows, 'HR’s onboarding list');
    const page = await get(hr, `/api/staff-onboarding/${JOINER}`);
    expect(tasksOf(page).sort((a, b) => a.task.localeCompare(b.task))).toEqual([
      ...HR_LIST.map(t => ({ ...t, list: 'hr' })), ...OWN_LIST.map(t => ({ ...t, list: 'own' })),
    ].sort((a, b) => a.task.localeCompare(b.task)));
    expect((await joiner.call('GET', '/api/staff-onboarding')).status).toBe(403);
    expect((await joiner.call('GET', `/api/staff-onboarding/${JOINER}`)).status).toBe(403);
  });

  it('gives the joiner their own list on My onboarding, and only that, also after a tick or when HR opens it (AC-ONB-14)', async () => {
    const path = `/api/teachers/${JOINER}/my-onboarding`;
    const mine = await get(joiner, path);
    expect(tasksOf(mine)).toEqual(expect.arrayContaining(OWN_LIST.map(t => ({ ...t, list: 'own' }))));
    expect(tasksOf(mine)).toHaveLength(OWN_LIST.length);
    expectNoLists({ ...mine, groups: [] }, 'My onboarding apart from its tasks');
    expect(JSON.stringify(mine)).not.toContain(HR_LIST[0].task);
    expect(tasksOf(await get(hr, path))).toEqual(tasksOf(mine));
    const index = OWN_LIST.findIndex(t => !t.done);
    const ticked = await joiner.call('PUT', `${path}/tick`, { index, done: true, stepsKey: mine.stepsKey });
    expect(ticked).toEqual({ status: 200, body: { ok: true } });
    const after = await get(joiner, path);
    expect(tasksOf(after).every(t => t.done)).toBe(true);
    expect(JSON.stringify(after)).not.toContain(HR_LIST[0].task);
  });
});

describe('Onboarding lists — who may do what (staff-onboarding.md BR-ONB-21, 22, 25)', () => {
  it('refuses the joiner and a Team Lead (HR for their team only) HR’s page and every HR action, and changes nothing (AC-ONB-13, 17)', async () => {
    const [before] = await db.select().from(teachers).where(eq(teachers.id, JOINER));
    const hrOnly: [string, string, unknown?][] = [
      ['GET', `/api/staff-onboarding/${JOINER}`],
      ['PUT', `/api/teachers/${JOINER}/onboarding/tick`, { index: 0, done: true, stepsKey: 'x' }],
      ['POST', `/api/teachers/${JOINER}/onboarding/mark-all`, { list: 'own' }],
      ['POST', `/api/teachers/${JOINER}/onboarding/update-steps`, { lists: ['own'] }],
      ['POST', `/api/teachers/${JOINER}/onboarding/complete?force=true`],
      ['POST', `/api/teachers/${JOINER}/onboarding/start`],
    ];
    for (const [who, caller] of Object.entries({ joiner, 'Team Lead': lead })) {
      for (const [method, path, body] of hrOnly) {
        const r = await caller.call(method, path, body);
        expect(r.status, `${who}: ${method} ${path}`).toBe(403);
        expect(JSON.stringify(r.body), `${who}: ${path}`).not.toContain(HR_LIST[0].task);
      }
    }
    const [after] = await db.select().from(teachers).where(eq(teachers.id, JOINER));
    expect([after.onboardingProgress, after.selfOnboardingProgress, after.onboardingCompleted]).toEqual([before.onboardingProgress, before.selfOnboardingProgress, before.onboardingCompleted]);
  });

  it('refuses a colleague the joiner’s own list and its ticks, while the joiner and whole-school HR may open it', async () => {
    const path = `/api/teachers/${JOINER}/my-onboarding`;
    expect((await colleague.call('GET', path)).status).toBe(403);
    expect((await colleague.call('PUT', `${path}/tick`, { index: 0, done: true, stepsKey: 'x' })).status).toBe(403);
    for (const caller of [joiner, hrManager]) expect((await caller.call('GET', path)).status).toBe(200);
  });
});
