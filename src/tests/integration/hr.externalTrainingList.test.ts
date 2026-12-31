import { describe, it, expect, vi, beforeAll, beforeEach, afterAll } from 'vitest';
import { eq } from 'drizzle-orm';
import { db, pool } from '../../db/client.js';
import { authRoleModules, authRoleViews, authRoles, systemSettings, teachers, users } from '../../db/schema.js';
import { REQUIRED_TRAINING_SETTING } from '../../services/payIncentives.logic.js';
import { readRequiredTraining } from '../../services/payIncentives.service.js';
import { resetTables } from './testDb.js';
import { signIn, startLiveServer, type Caller, type LiveServer } from './liveServer.js';
import { PASSWORD, activeUser } from '../fixtures/users.js';

// External training, slice 1 — who may change which part of the training list, over real HTTP (external-training.md
// BR-TRN-10, AC-TRN-2; ADR 0095 §5). One save, `PUT /api/training/courses`, checked part by part:
//   • the courses themselves (names, order, removal, positions, how often, mandatory or optional) need "Manage the training
//     list" (HR module), or an admin;
//   • the allowance amount, the minimum of optional courses and each course's "Counts toward the training allowance" tick
//     need "See pay & salaries", or an admin. A keeper without pay doesn't send them: the courses they keep keep their
//     stored tick, and a course they add doesn't count toward the allowance.
//
// Kim: HR with "Manage the training list", no pay. Hana: HR with "See pay & salaries", without the list function.
// The list is stored as the release before stored it (no frequency, positions or tick), so it reads as Once a semester,
// All positions and counted.

const NOW = new Date('2026-01-01T00:00:00Z');
const PAY_REFUSAL = { status: 403, body: { message: 'Pay isn’t part of your access.' } };
const LIST_REFUSAL = { status: 403, body: { message: 'Changing the training list isn’t part of your access.' } };

const LEGACY = {
  allowanceSen: 10000, minOptional: 1, courses: [
    { id: 'c-first-aid', name: 'First aid & CPR', mandatory: true },
    { id: 'c-phonics', name: 'Phonics', mandatory: false },
  ],
};
/** What a keeper without pay sends for the list unchanged: no tick, amount or minimum. */
const UNCHANGED = [
  { id: 'c-first-aid', name: 'First aid & CPR', mandatory: true, frequency: 'SEMESTER', positionIds: 'ALL' },
  { id: 'c-phonics', name: 'Phonics', mandatory: false, frequency: 'SEMESTER', positionIds: 'ALL' },
];
const AS_STORED = {
  allowanceSen: 10000, minOptional: 1, courses: [
    { id: 'c-first-aid', name: 'First aid & CPR', mandatory: true, removed: false, frequency: 'SEMESTER', positionIds: 'ALL', countsToAllowance: true },
    { id: 'c-phonics', name: 'Phonics', mandatory: false, removed: false, frequency: 'SEMESTER', positionIds: 'ALL', countsToAllowance: true },
  ],
};

vi.setConfig({ testTimeout: 30_000 });

let server: LiveServer;
let kim: Caller, hana: Caller;

beforeAll(async () => {
  await resetTables(users, teachers, authRoleViews, authRoleModules, authRoles);
  await db.insert(authRoles).values(['keeper', 'hr-pay'].map(id => ({ id: `role-${id}`, name: id, createdAt: NOW, updatedAt: NOW })) as never);
  await db.insert(authRoleModules).values([
    { id: 'arm-1', authRoleId: 'role-keeper', module: 'HR', createdAt: NOW },
    { id: 'arm-2', authRoleId: 'role-hr-pay', module: 'HR', createdAt: NOW },
  ] as never);
  await db.insert(authRoleViews).values([
    { id: 'arv-1', authRoleId: 'role-keeper', view: 'HR_TRAINING_LIST_MANAGE', createdAt: NOW },
    { id: 'arv-2', authRoleId: 'role-keeper', view: 'HR_SEE_ALL_STAFF', createdAt: NOW },
    { id: 'arv-3', authRoleId: 'role-hr-pay', view: 'HR_SEE_PAY', createdAt: NOW },
    { id: 'arv-4', authRoleId: 'role-hr-pay', view: 'HR_SEE_ALL_STAFF', createdAt: NOW },
  ] as never);
  await db.insert(users).values([
    await activeUser({ id: 'u-kim', email: 'kim@kindertech.test', name: 'Kim Koh', role: 'USER', authRoleId: 'role-keeper' }),
    await activeUser({ id: 'u-hana', email: 'hana@kindertech.test', name: 'Hana Hassan', role: 'USER', authRoleId: 'role-hr-pay' }),
  ] as never);
  server = await startLiveServer();
  [kim, hana] = await Promise.all(['kim', 'hana'].map(n => signIn(server.base, `${n}@kindertech.test`, PASSWORD)));
}, 120_000);

const clearList = () => db.delete(systemSettings).where(eq(systemSettings.key, REQUIRED_TRAINING_SETTING));
beforeEach(async () => {
  await clearList();
  await db.insert(systemSettings).values({ id: 'ss-training', key: REQUIRED_TRAINING_SETTING, value: LEGACY, updatedAt: NOW });
});
afterAll(async () => {
  await clearList();
  await server?.close();
  await pool.end();
});

const save = (who: Caller, body: unknown) => who.call('PUT', '/api/training/courses', body);
const statusBody = (r: { status: number; body: unknown }) => ({ status: r.status, body: r.body });

describe('External training — who may change which part of the training list (AC-TRN-2)', () => {
  it('refuses a training list keeper without pay a change to the allowance amount, the minimum or a “Counts toward the training allowance” tick, with the reason — and saves nothing', async () => {
    const refused = [
      { courses: UNCHANGED, allowanceSen: 20000 },
      { courses: UNCHANGED, minOptional: 0 },
      { courses: [UNCHANGED[0], { ...UNCHANGED[1], countsToAllowance: false }] },
      { courses: [...UNCHANGED, { name: 'Child protection', mandatory: true, frequency: 'ONCE', positionIds: 'ALL', countsToAllowance: true }] },
    ];
    for (const body of refused) expect(statusBody(await save(kim, body)), JSON.stringify(body)).toEqual(PAY_REFUSAL);
    expect(await readRequiredTraining()).toEqual(AS_STORED);
  });

  it('refuses someone with pay but not the list function a renamed course, with the reason — and saves nothing', async () => {
    const renamed = {
      allowanceSen: 10000, minOptional: 1, courses: [
        { ...UNCHANGED[0], name: 'First aid', countsToAllowance: true }, { ...UNCHANGED[1], countsToAllowance: true },
      ],
    };
    expect(statusBody(await save(hana, renamed))).toEqual(LIST_REFUSAL);
    expect(await readRequiredTraining()).toEqual(AS_STORED);
  });

  it('refuses a training list keeper without pay who sends the stored allowance amount, minimum or ticks back unchanged, with the reason — they mustn’t send them at all, and nothing is saved', async () => {
    const sent = [
      { courses: UNCHANGED, allowanceSen: 10000 },
      { courses: UNCHANGED, minOptional: 1 },
      { courses: UNCHANGED.map(c => ({ ...c, countsToAllowance: true })) },
    ];
    for (const body of sent) expect(statusBody(await save(kim, body)), JSON.stringify(body)).toEqual(PAY_REFUSAL);
    expect(await readRequiredTraining()).toEqual(AS_STORED);
  });

  it('lowers the stored minimum of optional courses when a keeper without pay removes the optional course it needed — never above the counted optional courses left', async () => {
    expect((await save(kim, { courses: [UNCHANGED[0]] })).status).toBe(200);
    const [row] = await db.select({ value: systemSettings.value }).from(systemSettings).where(eq(systemSettings.key, REQUIRED_TRAINING_SETTING));
    const stored = (typeof row.value === 'string' ? JSON.parse(row.value) : row.value) as { allowanceSen: number; minOptional: number; courses: { id: string; removed: boolean }[] };
    expect({ allowanceSen: stored.allowanceSen, minOptional: stored.minOptional, courses: stored.courses.map(c => [c.id, c.removed]) })
      .toEqual({ allowanceSen: 10000, minOptional: 0, courses: [['c-first-aid', false], ['c-phonics', true]] });
  });

  it('saves a course a keeper without pay adds as not counting toward the allowance, and keeps the stored tick, amount and minimum on everything they didn’t send', async () => {
    const res = await save(kim, {
      courses: [
        { id: 'c-first-aid', name: 'First aid & CPR', mandatory: true, frequency: 'YEAR', positionIds: 'ALL' },
        UNCHANGED[1],
        { name: 'Child protection', mandatory: true, frequency: 'ONCE', positionIds: 'ALL' },
      ],
    });
    expect(res.status).toBe(200);
    expect(await readRequiredTraining()).toEqual({
      allowanceSen: 10000, minOptional: 1, courses: [
        { id: 'c-first-aid', name: 'First aid & CPR', mandatory: true, removed: false, frequency: 'YEAR', positionIds: 'ALL', countsToAllowance: true },
        { id: 'c-phonics', name: 'Phonics', mandatory: false, removed: false, frequency: 'SEMESTER', positionIds: 'ALL', countsToAllowance: true },
        { id: expect.any(String), name: 'Child protection', mandatory: true, removed: false, frequency: 'ONCE', positionIds: 'ALL', countsToAllowance: false },
      ],
    });
  });
});
