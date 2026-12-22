import { describe, it, expect, beforeEach, afterAll } from 'vitest';
import { eq } from 'drizzle-orm';
import { db, pool } from '../../db/client.js';
import { leads, packages, students, studentEnrollments } from '../../db/schema.js';
import { updateStudent } from '../../controllers/students.controller.js';
import { resetTables } from './testDb.js';
import { seedPackages, seedStudent, PKG } from '../fixtures/students.js';
import { reqWith, res } from './http.js';

// The Student page's Save (EditStudentPage) sends the package, its year and its fee together, or none of them when no
// package is held — the year left on one with no packages (the reviewer's case, 2026-12-21). With none of them sent, the
// student keeps their package and fee, and so does their current enrolment period: a Save of other details never writes
// a fee that belongs to another package. On the real test database.

const ADMIN = { id: 'u-admin', email: 'admin@kindertech.test', role: 'ADMIN' };
/** What the page sends from Personal when no package is held: everything but the package, its year and its fee. */
const OTHER_DETAILS = {
  childName: 'Aiman', parentPhone: '0123456789', childDob: '2021-06-01', enrolledAt: '2025-01-01T00:00:00.000Z',
  startDate: '2025-01-02', notes: 'Allergic to peanuts', ageOffset: 0, rfid: null,
};

let studentId: string;
beforeEach(async () => {
  await resetTables(studentEnrollments, students, leads, packages);
  await seedPackages();
  studentId = await seedStudent({ enrollments: [{ start: '2025-01-02', pkg: PKG.standard, fee: 1000 }] });
  await db.update(students).set({ monthlyFee: 1000, feeOverridden: false }).where(eq(students.id, studentId));
});
afterAll(async () => {
  await resetTables(studentEnrollments, students, leads, packages);
  await pool.end();
});

const save = async (body: Record<string, unknown>) => {
  const r = res();
  await updateStudent(reqWith({ params: { id: studentId }, body, user: ADMIN }), r);
  expect(r.statusCode, JSON.stringify(r.body)).toBe(200);
};
const record = async () => (await db.select().from(students).where(eq(students.id, studentId)))[0];
const openPeriod = async () => (await db.select().from(studentEnrollments).where(eq(studentEnrollments.studentId, studentId)))[0];

describe('Student page Save — the package and its fee stay when none is sent', () => {
  it('keeps the student’s package and RM 1,000 fee, and the current period’s, when other details are saved without a package', async () => {
    await save(OTHER_DETAILS);
    expect(await record()).toMatchObject({ packageId: PKG.standard, monthlyFee: 1000, feeOverridden: false, notes: 'Allergic to peanuts' });
    expect(await openPeriod()).toMatchObject({ packageId: PKG.standard, monthlyFee: 1000, feeOverridden: false });
  });

  it('writes the package and its fee onto the student and the current period together when they are sent', async () => {
    await save({ ...OTHER_DETAILS, packageId: PKG.premium, enrolmentYear: 2025, enrolmentMonth: 1, monthlyFee: 1500, feeOverridden: false });
    expect(await record()).toMatchObject({ packageId: PKG.premium, monthlyFee: 1500 });
    expect(await openPeriod()).toMatchObject({ packageId: PKG.premium, monthlyFee: 1500 });
  });
});
