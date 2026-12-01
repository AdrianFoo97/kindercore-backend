import bcrypt from 'bcryptjs';
import { authRoleModules, authRoles, authRoleViews, departments, positions, teachers, userAuthRoles, users } from '../../db/schema.js';

// The staff for the noticeboard tests (staff-noticeboard.md): two branches, three departments, the built-in posting roles,
// a custom posting role, a Team Lead (HR without the function), a leaver and an admin with no staff record. Made-up people.

export const NB_PASSWORD = 'Notice-Board-42';
const NOW = new Date('2026-01-01T00:00:00Z');

export const BRANCH = { A: 'br-a', B: 'br-b' } as const;
export const DEPT = { ACADEMIC: 'ACADEMIC', SUPPORT: 'SUPPORT', MGMT: 'MGMT', EMPTY: 'EMPTY' } as const;
const POS = { ACAD: 'P-ACAD', SUP: 'P-SUP', MGMT: 'P-MGMT' } as const;
/** A school-made role: the HR module plus "Post staff notices". */
export const CUSTOM_POSTER_ROLE = 'role-notices';

interface Person { userId: string; teacherId: string | null; email: string; name: string; branches: string[]; position: string | null; roles: string[]; resignedAt?: Date; admin?: boolean }

export const NB = {
  pat: { userId: 'u-pat', teacherId: 't-pat', email: 'pat@kindertech.test', name: 'Pat Principal', branches: [BRANCH.A], position: POS.MGMT, roles: ['builtin:PRINCIPAL'] },
  hana: { userId: 'u-hana', teacherId: 't-hana', email: 'hana@kindertech.test', name: 'Hana HR', branches: [BRANCH.B], position: POS.MGMT, roles: ['builtin:HR_MANAGER'] },
  dir: { userId: 'u-dir', teacherId: 't-dir', email: 'dir@kindertech.test', name: 'Dina Director', branches: [], position: POS.MGMT, roles: ['builtin:HR_DIRECTOR'] },
  anna: { userId: 'u-anna', teacherId: 't-anna', email: 'anna@kindertech.test', name: 'Anna Academic', branches: [BRANCH.A], position: POS.ACAD, roles: ['builtin:TEACHER'] },
  sam: { userId: 'u-sam', teacherId: 't-sam', email: 'sam@kindertech.test', name: 'Sam Support', branches: [BRANCH.A], position: POS.SUP, roles: ['builtin:SUPERVISOR'] },
  ben: { userId: 'u-ben', teacherId: 't-ben', email: 'ben@kindertech.test', name: 'Ben Branch-B', branches: [BRANCH.B], position: POS.ACAD, roles: ['builtin:TEACHER'] },
  bo: { userId: 'u-bo', teacherId: 't-bo', email: 'bo@kindertech.test', name: 'Bo Both', branches: [BRANCH.A, BRANCH.B], position: POS.ACAD, roles: ['builtin:TEACHER'] },
  lead: { userId: 'u-lead', teacherId: 't-lead', email: 'lead@kindertech.test', name: 'Lee Lead', branches: [BRANCH.B], position: POS.SUP, roles: ['builtin:TEAM_LEAD'] },
  cus: { userId: 'u-cus', teacherId: 't-cus', email: 'cus@kindertech.test', name: 'Cus Custom', branches: [BRANCH.B], position: POS.SUP, roles: [CUSTOM_POSTER_ROLE] },
  // Left the school a year ago — no longer on the staff.
  gone: { userId: 'u-gone', teacherId: 't-gone', email: 'gone@kindertech.test', name: 'Gina Gone', branches: [BRANCH.A], position: POS.ACAD, roles: ['builtin:TEACHER'], resignedAt: new Date('2025-01-31T00:00:00Z') },
  // An admin login with no staff record.
  admin: { userId: 'u-nbadmin', teacherId: null, email: 'nbadmin@kindertech.test', name: 'Ada Admin', branches: [], position: null, roles: [], admin: true },
} satisfies Record<string, Person>;
export type NbWho = keyof typeof NB;

/** Everyone on the staff now (signed-in staff who haven't left) — who an "Everyone" notice reaches. */
export const NB_STAFF: NbWho[] = ['pat', 'hana', 'dir', 'anna', 'sam', 'ben', 'bo', 'lead', 'cus'];

export const nbTeacherRow = (p: Person): typeof teachers.$inferInsert => ({
  id: p.teacherId!, name: p.name, color: '#7c3aed', branchIds: p.branches, positionId: p.position, resignedAt: p.resignedAt ?? null,
  createdAt: NOW, updatedAt: NOW,
});

/** Every row the noticeboard people need (insert after resetting these tables). */
export async function nbRows() {
  const passwordHash = await bcrypt.hash(NB_PASSWORD, 4);
  const people = Object.values(NB) as Person[];
  return {
    departments: [DEPT.ACADEMIC, DEPT.SUPPORT, DEPT.MGMT, DEPT.EMPTY].map((d, i) => ({ departmentId: d, name: d, sortOrder: i, createdAt: NOW, updatedAt: NOW })) as (typeof departments.$inferInsert)[],
    positions: [
      { positionId: POS.ACAD, departmentId: DEPT.ACADEMIC, name: 'Teacher', createdAt: NOW, updatedAt: NOW },
      { positionId: POS.SUP, departmentId: DEPT.SUPPORT, name: 'Support', createdAt: NOW, updatedAt: NOW },
      { positionId: POS.MGMT, departmentId: DEPT.MGMT, name: 'Manager', createdAt: NOW, updatedAt: NOW },
    ] as (typeof positions.$inferInsert)[],
    teachers: people.filter(p => p.teacherId).map(nbTeacherRow),
    users: people.map(p => ({
      id: p.userId, email: p.email, name: p.name, passwordHash, role: p.admin ? 'ADMIN' : 'USER', activated: true, teacherId: p.teacherId,
      createdAt: NOW, updatedAt: NOW,
    })) as (typeof users.$inferInsert)[],
    userAuthRoles: people.flatMap(p => p.roles.map(r => ({ id: `uar-${p.userId}-${r}`, userId: p.userId, authRoleId: r, createdAt: NOW }))) as (typeof userAuthRoles.$inferInsert)[],
    authRoles: [{ id: CUSTOM_POSTER_ROLE, name: 'Notices only', createdAt: NOW, updatedAt: NOW }] as (typeof authRoles.$inferInsert)[],
    authRoleModules: [{ id: 'arm-notices-hr', authRoleId: CUSTOM_POSTER_ROLE, module: 'HR', createdAt: NOW }] as (typeof authRoleModules.$inferInsert)[],
    authRoleViews: [{ id: 'arv-notices-post', authRoleId: CUSTOM_POSTER_ROLE, view: 'HR_NOTICES_POST', createdAt: NOW }] as (typeof authRoleViews.$inferInsert)[],
  };
}
