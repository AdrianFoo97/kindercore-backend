import { describe, it, expect, beforeAll, afterAll } from 'vitest';
import { db, pool } from '../../db/client.js';
import { authRoleModules, authRoles, authRoleViews, positions, teachers, users } from '../../db/schema.js';
import { ARCHITECTURE } from '../../architecture/architecture.generated.js';
import { APPROVED_ANY_SIGNED_IN, APPROVED_PUBLIC } from '../securityPolicy.js';
import { resetTables } from './testDb.js';
import { anonymous, signIn, startLiveServer, type Caller, type LiveServer } from './liveServer.js';
import { APP_REQUEST_HEADER, APP_REQUEST_VALUE } from '../../services/session.service.js';
import { OWNER_TEACHER_ID, PERSONA_PASSWORD, PERSONAS, personaRows } from '../fixtures/personas.js';

// Deny by default, proven over real HTTP. Every API route in the backend
// (from the generated route map) is called on the running app:
//   • by nobody — it must answer 401, unless it's an approved public endpoint;
//   • by a plain teacher with no modules, aimed at a COLLEAGUE's record — it
//     must answer 403, unless it's approved for every signed-in person.
// The static checks read the route files; this proves the server actually
// refuses — catching wrong middleware order, shadowed routes or a broken
// permission lookup. A route that should refuse but doesn't fails here.

const MIN_ROUTES = 200; // guards against a vacuous pass if the route map ever came back empty

const endpoints = ARCHITECTURE.routeGroups.flatMap(g => g.endpoints);
const key = (e: { method: string; path: string }) => `${e.method} ${e.path}`;
/** Fill route parameters: a colleague's teacher id, otherwise a made-up id. */
// A teacher in the address is a real colleague (any other id is 404 after sign-in, before any gate: ADR 0093).
const fill = (path: string) => path.replace(/:(\w+)/g, (_m, name: string) => (name === 'teacherId' || (name === 'id' && /\/planner\/teachers\/:id$/.test(path)) ? OWNER_TEACHER_ID : 'probe-id'));

/** Every route that answers the caller differently from `expected`. */
async function sweep(caller: Caller, routes: typeof endpoints, expected: number): Promise<string[]> {
  const wrong: string[] = [];
  for (const e of routes) {
    const { status } = await caller.call(e.method, fill(e.path));
    if (status !== expected) wrong.push(`${key(e)} → ${status}`);
  }
  return wrong;
}

let server: LiveServer;
beforeAll(async () => {
  await resetTables(users, teachers, positions, authRoleViews, authRoleModules, authRoles);
  const rows = await personaRows();
  await db.insert(authRoles).values(rows.authRoles);
  await db.insert(authRoleModules).values(rows.authRoleModules);
  await db.insert(authRoleViews).values(rows.authRoleViews);
  await db.insert(positions).values(rows.positions);
  await db.insert(teachers).values(rows.teachers);
  await db.insert(users).values(rows.users);
  server = await startLiveServer();
}, 30_000);
afterAll(async () => {
  await server?.close();
  await pool.end();
});

describe('Security — every route refuses the wrong person (live HTTP)', () => {
  it('refuses every non-public route to someone who isn\'t signed in', async () => {
    const routes = endpoints.filter(e => !(key(e) in APPROVED_PUBLIC));
    expect(routes.length).toBeGreaterThan(MIN_ROUTES);
    const wrong = await sweep(anonymous(server.base), routes, 401);
    expect(wrong, 'These answered someone who isn\'t signed in without a 401').toEqual([]);
  }, 120_000);

  it('refuses every role-restricted route — including a colleague\'s pay, appraisals and records — to a teacher with no modules', async () => {
    const teacher = await signIn(server.base, PERSONAS.teacher.email, PERSONA_PASSWORD);
    // Your favourite guides are for every staff member by design (guidesReader; ADR 0068) — this teacher has a staff record,
    // so they're let in. security.httpMatrix proves who gets in there; security.accessRules that only those three use the rule.
    const everyStaffMember = (e: { middleware: string[] }) => e.middleware.includes('guidesReader()');
    expect(endpoints.filter(everyStaffMember).map(key).sort()).toEqual(['DELETE /api/sop-favorites/:sopTemplateId', 'GET /api/sop-favorites', 'PUT /api/sop-favorites/:sopTemplateId']);
    // A reward receipt's file (selfOrWholeSchoolHr; ADR 0073) answers everyone it refuses with the same 404 as a missing
    // file, so a receipt can't be probed — swept below for that 404, never let through.
    const notFoundToOthers = (e: { middleware: string[] }) => e.middleware.includes('selfOrWholeSchoolHr()');
    expect(endpoints.filter(notFoundToOthers).map(key)).toEqual(['GET /api/teachers/:teacherId/rewards/:id/receipts/:receiptId/files/:fileId']);
    const routes = endpoints.filter(e => !(key(e) in APPROVED_PUBLIC) && !(key(e) in APPROVED_ANY_SIGNED_IN) && !everyStaffMember(e) && !notFoundToOthers(e));
    expect(routes.length).toBeGreaterThan(MIN_ROUTES);
    const wrong = await sweep(teacher, routes, 403);
    expect(wrong, 'These let a teacher with no access through (or failed in another way)').toEqual([]);
    expect(await sweep(teacher, endpoints.filter(notFoundToOthers), 404), 'A colleague opened a reward receipt').toEqual([]);
  }, 120_000);

  it('refuses every change on every route from a View Staff App window — even an admin’s, even a public form — before the route runs (ADR 0067)', async () => {
    const admin = await signIn(server.base, PERSONAS.admin.email, PERSONA_PASSWORD);
    // Every route the map lists that isn't a GET (it lists no HEAD routes).
    const changes = endpoints.filter(e => e.method !== 'GET');
    expect(changes.length).toBeGreaterThan(MIN_ROUTES / 2);
    const wrong: string[] = [];
    for (const e of changes) {
      for (const [who, headers] of [
        ['admin', { cookie: admin.cookie!, [APP_REQUEST_HEADER]: APP_REQUEST_VALUE }],
        ['nobody', {}],
      ] as [string, Record<string, string>][]) {
        const r = await fetch(`${server.base}${fill(e.path)}`, {
          method: e.method, headers: { 'Content-Type': 'application/json', 'X-View-As': OWNER_TEACHER_ID, ...headers }, body: '{}',
        });
        const body = await r.json().catch(() => null) as { code?: string } | null;
        if (r.status !== 403 || body?.code !== 'VIEW_AS_READ_ONLY') wrong.push(`${key(e)} as ${who} → ${r.status} ${body?.code ?? ''}`);
      }
    }
    expect(wrong, 'These let a change from a View Staff App window through').toEqual([]);
  }, 120_000);

  it('refuses the live new-lead stream to anyone outside Marketing', async () => {
    expect((await anonymous(server.base).call('GET', '/api/events')).status).toBe(401);
    const teacher = await signIn(server.base, PERSONAS.teacher.email, PERSONA_PASSWORD);
    expect((await teacher.call('GET', '/api/events')).status).toBe(403);
  });
});
