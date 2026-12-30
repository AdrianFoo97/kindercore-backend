import { describe, it, expect, beforeEach, afterAll } from 'vitest';
import { eq } from 'drizzle-orm';
import { db, pool } from '../../db/client.js';
import { leads, packages, students, studentEnrollments, systemSettings } from '../../db/schema.js';
import { updateOnboardingProgress } from '../../controllers/students.controller.js';
import { resetTables } from './testDb.js';
import { seedPackages, seedStudent, PKG } from '../fixtures/students.js';
import { reqWith, res } from './http.js';

// A student's onboarding ticks (updateOnboardingProgress; checklist.logic): a link button already on their copy, or on the
// list in Settings, is kept as it is when the ticks are saved — even an http one saved before links had to be https.
// A new or changed http link is refused, and nothing is saved. On the real test database.

const ADMIN = { id: 'u-admin', email: 'admin@kindertech.test', role: 'ADMIN' };
const OLD = 'http://kindertech.example/app';
const ON_COPY = { task: 'Parent app', done: false, linkLabel: 'Download', linkUrl: OLD };

let studentId: string;
beforeEach(async () => {
  await resetTables(studentEnrollments, students, leads, packages, systemSettings);
  await seedPackages();
  studentId = await seedStudent({ enrollments: [{ start: '2025-01-02', pkg: PKG.standard, fee: 1000 }] });
  await db.update(students).set({ onboardingProgress: [ON_COPY] }).where(eq(students.id, studentId));
});
afterAll(async () => {
  await resetTables(studentEnrollments, students, leads, packages, systemSettings);
  await pool.end();
});

const saveTicks = async (progress: unknown[]) => {
  const r = res();
  await updateOnboardingProgress(reqWith({ params: { id: studentId }, body: { progress }, user: ADMIN }), r);
  return r;
};
const stored = async () => (await db.select().from(students).where(eq(students.id, studentId)))[0].onboardingProgress;

describe('Student onboarding ticks — an old http link button', () => {
  it('reads back with the student, and is kept when a tick is saved', async () => {
    const r = await saveTicks([{ ...ON_COPY, done: true }]);
    expect(r.statusCode, JSON.stringify(r.body)).toBe(200);
    expect(r.body.onboardingProgress).toEqual([{ ...ON_COPY, done: true }]);
    expect(await stored()).toEqual([{ ...ON_COPY, done: true }]);
  });

  it('is kept when the copy is brought up to the list in Settings, whose button it came from', async () => {
    await db.insert(systemSettings).values({ id: 'set-list', key: 'onboarding_tasks', updatedAt: new Date(), value: [{ task: 'Form', linkLabel: 'Open', linkUrl: 'http://forms.example/x' }] });
    const r = await saveTicks([ON_COPY, { task: 'Form', done: false, linkLabel: 'Open', linkUrl: 'http://forms.example/x' }]);
    expect(r.statusCode, JSON.stringify(r.body)).toBe(200);
  });

  it('refuses a new or changed http link with the https reason, and saves nothing', async () => {
    for (const linkUrl of ['http://kindertech.example/other', 'javascript:alert(1)']) {
      const r = await saveTicks([{ ...ON_COPY, done: true, linkUrl }]);
      expect(r.statusCode, linkUrl).toBe(400);
    }
    const changed = await saveTicks([{ ...ON_COPY, linkUrl: 'http://kindertech.example/other' }]);
    expect(changed.body.message).toMatch(/https:\/\//);
    expect(await stored()).toEqual([ON_COPY]);
  });
});
