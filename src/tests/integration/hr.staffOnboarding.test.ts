import { describe, it, expect, beforeEach, afterAll } from 'vitest';
import { eq } from 'drizzle-orm';
import { db, pool } from '../../db/client.js';
import { careerRecords, departments, positions, systemSettings, teacherAllowances, teachers } from '../../db/schema.js';
import {
  completeStaffOnboarding, getMyOnboardingPage, getStaffOnboardingPage, listStaffOnboarding, markAllDone, startStaffOnboarding, tickHrTask,
  tickOwnTask, updateToLatestSteps,
} from '../../controllers/staff-onboarding.controller.js';
import { createStaffRecord } from '../../services/staffRecord.service.js';
import { malaysiaDate } from '../../services/staffAccess.service.js';
import { resetTables } from './testDb.js';
import { reqWith, res } from './http.js';
import { positionRows } from '../fixtures/permissions.js';

// HR → Onboarding, by week and month (FB-109; ADR 0043; staff-onboarding.md BR-ONB-20 to 38). Every new staff member gets
// two lists copied from Settings: HR's tasks about them, and their own. Each tick saves one task under a row lock, and is
// refused when the steps changed since the page loaded (STEPS_CHANGED), once onboarding is complete (COMPLETED) or once
// they've left (LEFT). Only "Complete onboarding" finishes it.

const NOW = new Date('2026-01-01T00:00:00Z');
const TASKS = [
  { task: 'Collect IC copy', when: 'beforeStart' }, { task: 'Sign contract', when: 'firstDay' }, { task: 'Register EPF', when: 'week1' },
];
const OWN_TASKS = [{ task: 'Read the staff handbook', when: 'week1' }, { task: 'Read the How-To Guides' }];
const NEW_JOINER = {
  name: 'Aisyah Rahman', phone: '0123456789', positionId: 'P-CT', level: 0, employmentType: 'full-time' as const,
  joinDate: '2026-02-01', salaryType: 'formula' as const, hasEpf: true, hasSocso: true, hasEis: true, reportsToTeacherId: null,
};
const unticked = (list: object[]) => list.map(t => ({ ...t, done: false }));

beforeEach(async () => {
  await resetTables(teacherAllowances, careerRecords, teachers, positions, departments, systemSettings);
  await db.insert(positions).values(positionRows);
  // Class Teacher in a Management department — so a new hire may report to nobody (Reports to is required on add).
  await db.insert(departments).values({ departmentId: 'D-MGT', name: 'Management', isManagement: true, createdAt: NOW, updatedAt: NOW });
  await db.update(positions).set({ departmentId: 'D-MGT' }).where(eq(positions.positionId, 'P-CT'));
  await db.insert(systemSettings).values([
    { id: 's-1', key: 'staff_onboarding_tasks', value: TASKS, updatedAt: NOW },
    { id: 's-2', key: 'staff_self_onboarding_tasks', value: OWN_TASKS, updatedAt: NOW },
  ]);
});
afterAll(async () => { await pool.end(); });

const hire = () => db.transaction(tx => createStaffRecord(tx, NEW_JOINER));
const row = async (id: string) => (await db.select().from(teachers).where(eq(teachers.id, id)))[0];
type Page = {
  status: string; dayOne: string; started: boolean; stepsKey: { hr: string; own: string } | string;
  groups: { key: string | number; tasks: { task: string; done: boolean; list: 'hr' | 'own'; index: number }[] }[];
  update: { hr: unknown; own: unknown }; summary: unknown; teacher: { id: string; name: string }; name: string;
};
async function call(handler: (req: never, res: never) => Promise<void>, teacherId: string, body: unknown = {}, query: Record<string, string> = {}) {
  const r = res();
  const request = reqWith({ params: { teacherId }, body, user: { id: 'u-hr', email: 'hr@kindertech.test', role: 'USER' } });
  (request as unknown as { query: Record<string, string> }).query = query;
  await handler(request as never, r as never);
  return r;
}
const page = async (id: string) => (await call(getStaffOnboardingPage, id)).body as Page;
const mine = async (id: string) => (await call(getMyOnboardingPage, id)).body as Page;
const tasksOf = (p: Page) => p.groups.flatMap(g => g.tasks).map(t => [t.list, t.task, t.done]).sort((a, b) => String(a[1]).localeCompare(String(b[1])));
async function tick(list: 'hr' | 'own', id: string, index: number, done = true, stepsKey?: string) {
  const key = stepsKey ?? ((await page(id)).stepsKey as { hr: string; own: string })[list];
  return call(list === 'hr' ? tickHrTask : tickOwnTask, id, { index, done, stepsKey: key });
}
const complete = (id: string, force = false) => call(completeStaffOnboarding, id, {}, force ? { force: 'true' } : {});
async function list() {
  const r = res();
  await listStaffOnboarding(reqWith({}), r);
  return r.body as Record<string, unknown>[];
}

describe('HR — staff onboarding list and pages', () => {
  it('puts every new staff member on the list with their period, next due date and overdue counts — never the lists themselves', async () => {
    const id = await hire();
    const [entry] = await list();
    expect(entry).toMatchObject({ id, name: 'Aisyah Rahman', positionName: 'Class Teacher', dayOne: '2026-02-01' });
    expect(entry.summary).toMatchObject({ total: { hr: 3, own: 2 }, done: { hr: 0, own: 0 } });
    expect(entry).not.toHaveProperty('onboardingProgress');
    expect(entry).not.toHaveProperty('selfOnboardingProgress');
  });

  it('leaves staff who were here before onboarding existed off the list', async () => {
    await db.insert(teachers).values({ id: 't-old', name: 'Long-time Lim', color: '#7c3aed', positionId: 'P-CT', createdAt: NOW, updatedAt: NOW });
    expect(await list()).toEqual([]);
  });

  it('drops someone from the list once they have left', async () => {
    const id = await hire();
    await db.update(teachers).set({ resignedAt: NOW }).where(eq(teachers.id, id));
    expect(await list()).toEqual([]);
  });

  it('gives HR’s page both lists by period, each task keeping its When — and the joiner’s page only their own, with their name (AC-ONB-13, 14)', async () => {
    const id = await hire();
    const hr = await page(id);
    expect(hr).toMatchObject({ teacher: { id, name: 'Aisyah Rahman' }, status: 'onboarding', dayOne: '2026-02-01', started: true });
    expect(tasksOf(hr)).toEqual([
      ['hr', 'Collect IC copy', false], ['own', 'Read the How-To Guides', false], ['own', 'Read the staff handbook', false],
      ['hr', 'Register EPF', false], ['hr', 'Sign contract', false],
    ]);
    // First day is grouped as Day 1 (FB-141, BR-ONB-52), its stored value kept.
    expect(hr.groups.map(g => g.key)).toEqual(expect.arrayContaining(['beforeStart', 'day1', 'week1', 'any']));
    const own = await mine(id);
    expect(own.name).toBe('Aisyah Rahman');
    expect(tasksOf(own)).toEqual([['own', 'Read the How-To Guides', false], ['own', 'Read the staff handbook', false]]);
    expect(JSON.stringify(own)).not.toContain('Collect IC copy');
    expect(own.stepsKey).toBe((hr.stepsKey as { own: string }).own);
  });

  it('answers 404 for someone who isn’t on the staff list, on every onboarding request', async () => {
    for (const handler of [getStaffOnboardingPage, getMyOnboardingPage, completeStaffOnboarding, startStaffOnboarding]) {
      expect((await call(handler, 'nobody')).statusCode).toBe(404);
    }
    expect((await call(tickHrTask, 'nobody', { index: 0, done: true, stepsKey: 'k' })).statusCode).toBe(404);
    expect((await call(markAllDone, 'nobody', { list: 'hr' })).statusCode).toBe(404);
    expect((await call(updateToLatestSteps, 'nobody', { lists: ['hr'] })).statusCode).toBe(404);
  });
});

describe('HR — ticking one task at a time (BR-ONB-23, 24)', () => {
  it('saves a tick with no Save, keeps it after reloading, and saves an untick the same way (AC-ONB-15)', async () => {
    const id = await hire();
    expect((await tick('hr', id, 1)).body).toEqual({ ok: true });
    expect(tasksOf(await page(id))).toContainEqual(['hr', 'Sign contract', true]);
    expect((await row(id)).onboardingProgress).toEqual([{ ...TASKS[0], done: false }, { ...TASKS[1], done: true }, { ...TASKS[2], done: false }]);
    expect((await tick('hr', id, 1, false)).statusCode).toBe(200);
    expect((await row(id)).onboardingProgress).toEqual(unticked(TASKS));
  });

  it('keeps both ticks when HR and the joiner tick different tasks at the same moment, and two HR ticks at once', async () => {
    const id = await hire();
    const keys = (await page(id)).stepsKey as { hr: string; own: string };
    const results = await Promise.all([
      call(tickHrTask, id, { index: 0, done: true, stepsKey: keys.hr }),
      call(tickHrTask, id, { index: 2, done: true, stepsKey: keys.hr }),
      call(tickOwnTask, id, { index: 1, done: true, stepsKey: keys.own }),
    ]);
    expect(results.map(r => r.statusCode)).toEqual([200, 200, 200]);
    const t = await row(id);
    expect((t.onboardingProgress as { done: boolean }[]).map(x => x.done)).toEqual([true, false, true]);
    expect((t.selfOnboardingProgress as { done: boolean }[]).map(x => x.done)).toEqual([false, true]);
  });

  it('refuses a tick sent from a page whose steps changed meanwhile, saving nothing, so no other task is ticked by mistake (AC-ONB-16)', async () => {
    const id = await hire();
    const stale = ((await page(id)).stepsKey as { own: string }).own;
    // HR brings the joiner's own list up to new steps in Settings: a step goes in at the top.
    await db.update(systemSettings).set({ value: [{ task: 'Meet your buddy', when: 'firstDay' }, ...OWN_TASKS] }).where(eq(systemSettings.key, 'staff_self_onboarding_tasks'));
    expect((await call(updateToLatestSteps, id, { lists: ['own'] })).statusCode).toBe(200);
    const before = (await row(id)).selfOnboardingProgress;
    const r = await tick('own', id, 0, true, stale);
    expect([r.statusCode, r.body]).toEqual([409, { code: 'STEPS_CHANGED', message: 'The steps were changed meanwhile — here’s the latest list. Tick again.' }]);
    expect((await row(id)).selfOnboardingProgress).toEqual(before);
    // With the latest key, the same press saves the task it was pressed on.
    expect((await tick('own', id, 0)).statusCode).toBe(200);
    expect((await row(id)).selfOnboardingProgress).toEqual([{ task: 'Meet your buddy', when: 'firstDay', done: true }, ...unticked(OWN_TASKS)]);
  });

  it('saves a tick sent with the steps key a page worked out before flexible due times — First day and all — and keeps the stored Whens (AC-ONB-47)', async () => {
    const id = await hire();
    // The keys the release before gave these two lists (its own code, run on 2026-12-24).
    const before = { hr: '9b0fb00b4e7137c3828bd656468b09d3', own: 'c408f6782cee66e6a17696d9847c2a06' };
    expect((await page(id)).stepsKey).toEqual(before);
    expect((await tick('hr', id, 1, true, before.hr)).body).toEqual({ ok: true });
    expect((await tick('own', id, 0, true, before.own)).body).toEqual({ ok: true });
    expect((await row(id)).onboardingProgress).toEqual([{ ...TASKS[0], done: false }, { ...TASKS[1], done: true }, { ...TASKS[2], done: false }]);
    // Nothing about the release alone offers an update.
    expect((await page(id)).update).toEqual({ hr: null, own: null });
  });

  it('refuses a tick past the end of the list as a changed list, and a body without a steps key', async () => {
    const id = await hire();
    expect((await tick('own', id, 2)).body.code).toBe('STEPS_CHANGED');
    expect((await call(tickOwnTask, id, { index: 0, done: true })).statusCode).toBe(400);
    expect((await row(id)).selfOnboardingProgress).toEqual(unticked(OWN_TASKS));
  });

  it('refuses ticks, Mark all done and Update to latest steps once onboarding is complete, in words, and doesn’t put them back on the list (AC-ONB-25)', async () => {
    const id = await hire();
    const keys = (await page(id)).stepsKey as { hr: string; own: string };
    await db.update(teachers).set({ onboardingCompleted: true }).where(eq(teachers.id, id));
    const refusal = { code: 'COMPLETED', message: 'Aisyah Rahman’s onboarding is complete.' };
    expect([(await tick('hr', id, 0, true, keys.hr)).body, (await tick('own', id, 0, true, keys.own)).body]).toEqual([refusal, refusal]);
    expect((await call(markAllDone, id, { list: 'hr' })).body).toEqual(refusal);
    expect((await call(updateToLatestSteps, id, { lists: ['hr', 'own'] })).body).toEqual(refusal);
    expect((await page(id)).status).toBe('completed');
    expect(await list()).toEqual([]);
    expect((await row(id)).onboardingProgress).toEqual(unticked(TASKS));
  });

  it('refuses ticks for someone who has left, been removed, or has a Last Working Day saved — even one still ahead (AC-ONB-25)', async () => {
    const id = await hire();
    const keys = (await page(id)).stepsKey as { hr: string; own: string };
    const refusal = { code: 'LEFT', message: 'Aisyah Rahman is no longer onboarding.' };
    for (const gone of [{ resignedAt: new Date(Date.now() + 30 * 86_400_000) }, { resignedAt: NOW }, { isActive: false }]) {
      await db.update(teachers).set({ resignedAt: null, isActive: true, ...gone }).where(eq(teachers.id, id));
      const r = await tick('own', id, 0, true, keys.own);
      expect([r.statusCode, r.body], JSON.stringify(gone)).toEqual([409, refusal]);
      expect((await call(markAllDone, id, { list: 'own' })).body).toEqual(refusal);
      expect((await page(id)).status).toBe('left');
    }
    expect((await row(id)).selfOnboardingProgress).toEqual(unticked(OWN_TASKS));
  });
});

describe('HR — Mark all done and Update to latest steps (BR-ONB-26 to 28)', () => {
  it('ticks every task of the list HR chose and leaves the other list as it was (AC-ONB-18)', async () => {
    const id = await hire();
    expect((await call(markAllDone, id, { list: 'hr' })).statusCode).toBe(200);
    const t = await row(id);
    expect(t.onboardingProgress).toEqual(TASKS.map(x => ({ ...x, done: true })));
    expect(t.selfOnboardingProgress).toEqual(unticked(OWN_TASKS));
    expect((await call(markAllDone, id, { list: 'everything' })).statusCode).toBe(400);
  });

  it('says what an update would change, then brings in the new steps and timings and keeps the ticks on the same wording (AC-ONB-19)', async () => {
    // Aisyah's HR list was copied before timings were set: three plain steps, two ticked.
    const id = await hire();
    await db.update(teachers).set({ onboardingProgress: [{ task: 'Collect IC copy', done: true }, { task: 'Sign contract', done: true }, { task: 'Old step', done: false }] })
      .where(eq(teachers.id, id));
    const before = await page(id);
    expect(before.update.hr).toEqual({ added: 1, removed: 1, overdue: expect.any(Number) });
    expect(before.update.own).toBeNull();
    expect((await call(updateToLatestSteps, id, { lists: ['hr'] })).statusCode).toBe(200);
    expect((await row(id)).onboardingProgress).toEqual([{ ...TASKS[0], done: true }, { ...TASKS[1], done: true }, { ...TASKS[2], done: false }]);
    expect((await page(id)).update.hr).toBeNull();
    expect((await call(updateToLatestSteps, id, { lists: [] })).statusCode).toBe(400);
  });
});

describe('HR — completing onboarding (BR-ONB-31 to 34)', () => {
  it('won’t complete while either list has a task left, naming what’s left (AC-ONB-22, 23)', async () => {
    const id = await hire();
    await tick('hr', id, 0);
    await tick('own', id, 0);
    const r = await complete(id);
    expect([r.statusCode, r.body]).toEqual([400, { code: 'TASKS_LEFT', message: '2 HR tasks and 1 of their own left.' }]);
    await call(markAllDone, id, { list: 'hr' });
    expect((await complete(id)).body.message).toBe('1 of their own left.');
    // Both lists fully ticked: still on the list until HR completes.
    await tick('own', id, 1);
    expect(await list()).toHaveLength(1);
    expect((await complete(id)).body).toEqual({ ok: true });
    expect(await list()).toEqual([]);
    expect((await row(id)).onboardingCompleted).toBe(true);
  });

  it('won’t complete someone with an empty HR list, but “Complete All Tasks” fills it from Settings and ticks both lists (AC-ONB-23, 24)', async () => {
    const id = await hire();
    await db.update(teachers).set({ onboardingProgress: [] }).where(eq(teachers.id, id));
    await call(markAllDone, id, { list: 'own' });
    const r = await complete(id);
    expect([r.statusCode, r.body]).toEqual([400, { code: 'HR_LIST_EMPTY', message: 'Set up their HR tasks first.' }]);
    expect((await complete(id, true)).statusCode).toBe(200);
    const t = await row(id);
    expect(t.onboardingCompleted).toBe(true);
    expect(t.onboardingProgress).toEqual(TASKS.map(x => ({ ...x, done: true })));
    expect(t.selfOnboardingProgress).toEqual(OWN_TASKS.map(x => ({ ...x, done: true })));
  });

  it('answers OK and writes nothing for someone already completed, and refuses someone who has left', async () => {
    const id = await hire();
    await db.update(teachers).set({ onboardingCompleted: true }).where(eq(teachers.id, id));
    const before = await row(id);
    expect((await complete(id, true)).body).toEqual({ ok: true });
    expect(await row(id)).toEqual(before);
    await db.insert(teachers).values({ id: 't-left', name: 'Gone Goh', color: '#7c3aed', resignedAt: NOW, onboardingCompleted: false, onboardingProgress: [], createdAt: NOW, updatedAt: NOW });
    expect((await complete('t-left', true)).body).toEqual({ code: 'LEFT', message: 'Gone Goh is no longer onboarding.' });
    expect((await row('t-left')).onboardingCompleted).toBe(false);
  });

  it('never lets a tick finish onboarding: ticking every task leaves it for HR to complete', async () => {
    const id = await hire();
    await call(markAllDone, id, { list: 'hr' });
    await call(markAllDone, id, { list: 'own' });
    expect((await row(id)).onboardingCompleted).toBe(false);
    expect((await page(id)).status).toBe('onboarding');
  });
});

describe('HR — Create Onboarding Tasks for someone already on the staff', () => {
  it('gives them fresh copies of both lists and counts their due dates from today, with Before start as Any time (AC-ONB-10, 37)', async () => {
    await db.insert(teachers).values({ id: 't-old', name: 'Long-time Lim', color: '#7c3aed', positionId: 'P-CT', createdAt: NOW, updatedAt: NOW, onboardingRemindedOn: '2026-01-05' });
    const r = await call(startStaffOnboarding, 't-old');
    expect([r.statusCode, r.body]).toEqual([201, { hrTasks: 3, ownTasks: 2 }]);
    const today = malaysiaDate(new Date());
    const t = await row('t-old');
    expect(t).toMatchObject({ onboardingCompleted: false, onboardingTasksCreatedOn: today, onboardingRemindedOn: null });
    expect([t.onboardingProgress, t.selfOnboardingProgress]).toEqual([unticked(TASKS), unticked(OWN_TASKS)]);
    const p = await page('t-old');
    expect(p.dayOne).toBe(today);
    const collect = p.groups.find(g => g.tasks.some(x => x.task === 'Collect IC copy'));
    expect(collect?.key).toBe('any');
    expect((await list()).map(e => e.id)).toEqual(['t-old']);
  });

  it('refuses to start onboarding twice, for someone who has left — saying so even when their onboarding was never finished — or with an empty HR checklist', async () => {
    const start = async (teacherId: string) => {
      const r = await call(startStaffOnboarding, teacherId);
      return [r.statusCode, r.body?.message];
    };
    const inProgress = await hire();
    expect(await start(inProgress)).toEqual([409, 'Onboarding is already in progress']);
    await db.insert(teachers).values({ id: 't-left', name: 'Gone Goh', color: '#7c3aed', resignedAt: NOW, onboardingCompleted: false, createdAt: NOW, updatedAt: NOW });
    expect(await start('t-left')).toEqual([409, 'They are no longer on the staff list']);
    await db.insert(teachers).values({ id: 't-old', name: 'Long-time Lim', color: '#7c3aed', createdAt: NOW, updatedAt: NOW });
    await db.update(systemSettings).set({ value: [] }).where(eq(systemSettings.key, 'staff_onboarding_tasks'));
    expect((await start('t-old'))[0]).toBe(400);
    expect((await row('t-old')).onboardingTasksCreatedOn).toBeNull();
  });
});
