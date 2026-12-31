import { describe, it, expect } from 'vitest';
import { ARCHITECTURE } from '../../architecture/architecture.generated.js';

// A teacher id in the address must be the stored id (ADR 0093). The database compares Teacher ids without regard to
// case or trailing spaces, JavaScript's === does not — so "/api/teachers/<OWN-ID-IN-CAPITALS>/…" finds the caller's own
// record while every "is it their own?" check says no. One check, storedTeacherParam, straight after sign-in on every
// route whose address names a teacher, answers 404 for any other spelling. This reads the architecture generated from
// the route files, so a new teacher route added without it fails here (run `npm run arch:gen` after changing routes).

const endpoints = ARCHITECTURE.routeGroups.flatMap(g => g.endpoints);
const key = (e: { method: string; path: string }) => `${e.method} ${e.path}`;
/** Addresses that name a teacher: any `:teacherId`, and the planner's staff record `/planner/teachers/:id`. */
const namesATeacher = (path: string) => /\/:teacherId(\/|$)/.test(path) || /\/planner\/teachers\/:id$/.test(path);
const paramOf = (path: string) => (/\/:teacherId(\/|$)/.test(path) ? 'teacherId' : 'id');
/** storedTeacherParam() (teacherId is its default) or storedTeacherParam('teacherId') / ('id'). */
const checks = (m: string, param: string) =>
  param === 'teacherId' ? /^storedTeacherParam\((\s*['"]teacherId['"]\s*)?\)$/.test(m) : /^storedTeacherParam\(\s*['"]id['"]\s*\)$/.test(m);

describe('Security — a teacher id in the address must be spelled as stored (ADR 0093)', () => {
  it('finds every route that names a teacher in its address — the 66 with :teacherId and the planner’s two staff-record routes', () => {
    const teacherRoutes = endpoints.filter(e => namesATeacher(e.path));
    expect(teacherRoutes.filter(e => paramOf(e.path) === 'id').map(key).sort())
      .toEqual(['DELETE /api/planner/teachers/:id', 'PUT /api/planner/teachers/:id']);
    expect(teacherRoutes.length).toBeGreaterThanOrEqual(68);
  });

  it('checks the teacher id is the stored one straight after sign-in on every route that names a teacher — so a new one can’t skip it', () => {
    const missing = endpoints.filter(e => namesATeacher(e.path)).filter(e => {
      const auth = e.middleware.indexOf('authMiddleware');
      return auth === -1 || !checks(e.middleware[auth + 1] ?? '', paramOf(e.path));
    }).map(e => `${key(e)}  [${e.middleware.join(', ')}]`);
    expect(missing, 'Put storedTeacherParam() right after authMiddleware (storedTeacherParam(\'id\') for /planner/teachers/:id)').toEqual([]);
  });
});
