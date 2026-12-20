import { describe, it, expect, beforeAll, beforeEach, afterAll } from 'vitest';
import { eq } from 'drizzle-orm';
import { db, pool } from '../../db/client.js';
import {
  authRoleModules, authRoleViews, authRoles, careerRecords, departments, pointsTransactions, positions, teachers, userAuthRoles, users,
} from '../../db/schema.js';
import { malaysiaDate } from '../../services/staffAccess.service.js';
import { resetTables } from './testDb.js';
import { signIn, startLiveServer, type Caller, type LiveServer } from './liveServer.js';
import { PASSWORD, activeUser } from '../fixtures/users.js';

// "On the Leaderboard" — a tick on each staff record (points-rewards.md BR-PTS-124 to 131; AC-PTS-141, 143, 144; ADR 0042),
// over real HTTP through the real login. Who may change it (PUT /api/planner/teachers/:id): whole-school HR and admins,
// never on their own record; HR for a team only, and a planner, are refused. The staff list (GET /api/planner/teachers)
// says on each full row why the reader may not change it (`onLeaderboardRefusal`). Only the tick decides who is on the
// board, on both periods; off the board changes nothing else.
//
//   Hope HR (t-hope, built-in HR Manager — whole-school HR), Ada Admin (t-ada, an admin on the staff list)
//   Lee Lead (t-lead, built-in Team Lead: HR for his team) ← Amy Tan (t-amy, A1), Ben Lim (t-ben, A1)
//   Pia Planner (t-pia, "Plan the timetable", no HR)
// Positions: A1 (Academic), M1 (Management).

const STAMP = new Date('2026-01-01T00:00:00Z');
const TODAY = malaysiaDate(new Date());
const OWN = { status: 403, body: { message: 'You can’t change whether you’re on the Leaderboard.' } };
const NOT_WHOLE_SCHOOL = { status: 403, body: { message: 'Only whole-school HR can change who’s on the Leaderboard.' } };
const teacher = (id: string, name: string, over: Partial<typeof teachers.$inferInsert> = {}) =>
  ({ id, name, color: '#7c3aed', createdAt: STAMP, updatedAt: STAMP, ...over });

type Who = 'hope' | 'ada' | 'lead' | 'pia' | 'amy';
let server: LiveServer;
const as = {} as Record<Who, Caller>;

beforeAll(async () => {
  await resetTables(
    pointsTransactions, careerRecords, userAuthRoles, authRoleViews, authRoleModules, authRoles, users, teachers, positions, departments,
  );
  await db.insert(departments).values([
    { departmentId: 'ACADEMIC', name: 'Academic', createdAt: STAMP, updatedAt: STAMP },
    { departmentId: 'MGMT', name: 'Management', isManagement: true, createdAt: STAMP, updatedAt: STAMP },
  ]);
  await db.insert(positions).values([
    { positionId: 'A1', departmentId: 'ACADEMIC', name: 'Teacher', titleWeight: 1, inCareerProgression: true, createdAt: STAMP, updatedAt: STAMP },
    { positionId: 'M1', departmentId: 'MGMT', name: 'Principal', titleWeight: 10, inCareerProgression: true, createdAt: STAMP, updatedAt: STAMP },
  ]);
  await db.insert(authRoles).values({ id: 'role-plan', name: 'Planner', createdAt: STAMP, updatedAt: STAMP });
  await db.insert(authRoleModules).values({ id: 'arm-plan', authRoleId: 'role-plan', module: 'OPERATION', createdAt: STAMP });
  await db.insert(authRoleViews).values({ id: 'arv-plan', authRoleId: 'role-plan', view: 'OPERATION_TIMETABLE_PLAN', createdAt: STAMP });
  const accounts: [Who, string, Partial<typeof users.$inferInsert>][] = [
    ['hope', 't-hope', { authRoleId: 'builtin:HR_MANAGER' }], ['ada', 't-ada', { role: 'ADMIN' }],
    ['lead', 't-lead', { authRoleId: 'builtin:TEAM_LEAD' }], ['pia', 't-pia', { authRoleId: 'role-plan' }], ['amy', 't-amy', {}],
  ];
  await db.insert(teachers).values([
    teacher('t-hope', 'Hope HR'), teacher('t-ada', 'Ada Admin'), teacher('t-lead', 'Lee Lead'), teacher('t-pia', 'Pia Planner'),
    teacher('t-amy', 'Amy Tan', { reportsToTeacherId: 't-lead', positionId: 'A1' }),
    teacher('t-ben', 'Ben Lim', { reportsToTeacherId: 't-lead', positionId: 'A1' }),
  ]);
  for (const [who, teacherId, extra] of accounts) {
    await db.insert(users).values(await activeUser({ id: `u-${who}`, email: `${who}@kindertech.test`, name: who, role: 'USER', teacherId, ...extra }));
  }
  server = await startLiveServer();
  for (const [who] of accounts) as[who] = await signIn(server.base, `${who}@kindertech.test`, PASSWORD);
}, 120_000);
// Amy and Ben each granted 30 this month; everyone ticked on.
beforeEach(async () => {
  await resetTables(pointsTransactions);
  await db.update(teachers).set({ onLeaderboard: true });
  await db.update(teachers).set({ positionId: 'A1' }).where(eq(teachers.id, 't-amy'));
  await db.insert(pointsTransactions).values(['t-amy', 't-ben'].map(teacherId => ({
    id: `${teacherId}-g1`, teacherId, kind: 'earned' as const, label: 'Great week', delta: 30, balanceAfter: 30, date: TODAY, createdAt: new Date(),
  })));
});
afterAll(async () => { await server?.close(); await pool.end(); });

const tick = (who: Caller, id: string, onLeaderboard: boolean) => who.call('PUT', `/api/planner/teachers/${id}`, { onLeaderboard });
const tickOf = async (id: string) => (await db.select({ on: teachers.onLeaderboard }).from(teachers).where(eq(teachers.id, id)))[0].on;
/** Who is listed on the board (as the admin reads Ben's), and This month's team total. */
async function board(period: '' | 'all' = '') {
  const r = await as.ada.call('GET', `/api/teachers/t-ben/points/standings${period ? `?period=${period}` : ''}`);
  expect(r.status).toBe(200);
  return { listed: (r.body.rows as { teacherId: string }[]).map(x => x.teacherId).sort(), team: r.body.team };
}

describe('On the Leaderboard — only the tick decides (AC-PTS-141, 144)', () => {
  it('lists A ticked on and leaves B ticked off on This month and All time — and counts only A in This month’s team total (AC-PTS-141)', async () => {
    expect((await tick(as.hope, 't-ben', false)).status).toBe(200);
    const month = await board();
    expect(month.listed).toEqual(['t-amy']);
    expect(month.team.totalPts).toBe(30);
    expect((await board('all')).listed).toEqual(['t-amy']);
  });

  it('keeps someone off the board earning and spending as usual — their balance, this month’s and all-time points unchanged (AC-PTS-141, BR-PTS-129)', async () => {
    expect((await tick(as.hope, 't-amy', false)).status).toBe(200);
    const page = await as.amy.call('GET', '/api/teachers/t-amy/points');
    expect(page.body.balance).toMatchObject({ current: 30, earnedThisMonth: 30, lifetimeEarned: 30 });
    // Amy opens her own board: it opens and says she isn't on it.
    const own = await as.amy.call('GET', '/api/teachers/t-amy/points/standings');
    expect(own.status).toBe(200);
    expect(own.body).toMatchObject({ onBoard: false, me: null });
  });

  it('puts someone back on the board with every point counted, the next time it loads (AC-PTS-144)', async () => {
    await tick(as.hope, 't-amy', false);
    expect((await board()).listed).toEqual(['t-ben']);
    const back = await tick(as.hope, 't-amy', true);
    expect(back.status).toBe(200);
    expect(back.body.onLeaderboard).toBe(true);
    expect((await board()).listed).toEqual(['t-amy', 't-ben']);
    expect((await board('all')).listed).toEqual(['t-amy', 't-ben']);
  });

  it('puts anyone ticked on on the board, whatever their position — a Management position too (BR-PTS-124)', async () => {
    await db.update(teachers).set({ positionId: 'M1' }).where(eq(teachers.id, 't-amy'));
    expect((await board()).listed).toEqual(['t-amy', 't-ben']);
  });
});

describe('On the Leaderboard — who may change the tick (BR-PTS-125; AC-PTS-144)', () => {
  it('lets whole-school HR and an admin change someone else’s tick', async () => {
    expect((await tick(as.hope, 't-amy', false)).status).toBe(200);
    expect(await tickOf('t-amy')).toBe(false);
    expect((await tick(as.ada, 't-amy', true)).status).toBe(200);
    expect(await tickOf('t-amy')).toBe(true);
  });

  it('refuses whole-school HR and an admin changing their own tick — it stays as it was', async () => {
    expect(await tick(as.hope, 't-hope', false)).toEqual(OWN);
    expect(await tick(as.ada, 't-ada', false)).toEqual(OWN);
    expect(await tickOf('t-hope')).toBe(true);
    expect(await tickOf('t-ada')).toBe(true);
  });

  it('refuses HR for a team only — a Team Lead on his own team member’s record — and a planner', async () => {
    expect(await tick(as.lead, 't-amy', false)).toEqual(NOT_WHOLE_SCHOOL);
    expect(await tick(as.pia, 't-amy', false)).toEqual({ status: 403, body: { message: 'Only HR can change: onLeaderboard' } });
    expect(await tickOf('t-amy')).toBe(true);
  });

  it('accepts the tick re-sent unchanged by someone who may edit the rest of the record — a form sends every field', async () => {
    const r = await as.lead.call('PUT', '/api/planner/teachers/t-amy', { onLeaderboard: true, phone: '012-3456789' });
    expect(r.status).toBe(200);
    expect(await tickOf('t-amy')).toBe(true);
  });

  it('never changes the tick by itself — a promotion into a Management position leaves it on (AC-PTS-143, BR-PTS-127)', async () => {
    const r = await as.ada.call('PUT', '/api/planner/teachers/t-amy', { positionId: 'M1' });
    expect(r.status).toBe(200);
    expect(await tickOf('t-amy')).toBe(true);
    await tick(as.hope, 't-ben', false);
    await as.ada.call('PUT', '/api/planner/teachers/t-ben', { positionId: 'A1', phone: '011-1111111' });
    expect(await tickOf('t-ben')).toBe(false);
  });

  it('starts a new staff member on the board, even in a Management position, unless HR adds them ticked off (AC-PTS-143, BR-PTS-126)', async () => {
    const added = await as.hope.call('POST', '/api/planner/teachers', { name: 'Nina New', color: '#2563eb', positionId: 'M1', reportsToTeacherId: null });
    expect(added.status).toBe(201);
    expect(added.body.onLeaderboard).toBe(true);
    const off = await as.hope.call('POST', '/api/planner/teachers', { name: 'Oli Off', color: '#2563eb', positionId: 'M1', reportsToTeacherId: null, onLeaderboard: false });
    expect(off.status).toBe(201);
    expect(off.body.onLeaderboard).toBe(false);
    for (const id of [added.body.id, off.body.id]) {
      await db.delete(careerRecords).where(eq(careerRecords.teacherId, id));
      await db.delete(teachers).where(eq(teachers.id, id));
    }
  });
});

describe('On the Leaderboard — what the staff list says about the tick', () => {
  type Row = { id: string; onLeaderboard?: boolean; onLeaderboardRefusal?: string | null };
  const rows = async (who: Caller) => {
    const r = await who.call('GET', '/api/planner/teachers');
    expect(r.status).toBe(200);
    return new Map((r.body as Row[]).map(x => [x.id, x]));
  };

  it('tells an admin and whole-school HR they may change everyone’s tick but their own', async () => {
    for (const [who, own] of [['ada', 't-ada'], ['hope', 't-hope']] as const) {
      const list = await rows(as[who]);
      for (const [id, row] of list) expect(row.onLeaderboardRefusal, `${who} on ${id}`).toBe(id === own ? 'own' : null);
    }
  });

  it('shows a Team Lead the tick on his team’s records, read only — “not whole-school” — and his own as his own', async () => {
    const list = await rows(as.lead);
    for (const id of ['t-amy', 't-ben']) expect(list.get(id), id).toMatchObject({ onLeaderboard: true, onLeaderboardRefusal: 'notWholeSchool' });
    expect(list.get('t-lead')).toMatchObject({ onLeaderboardRefusal: 'own' });
    // Outside his team he sees a name only — no tick and no reason.
    expect(list.get('t-hope')).not.toHaveProperty('onLeaderboardRefusal');
    expect(list.get('t-hope')).not.toHaveProperty('onLeaderboard');
  });

  it('sends a planner’s planning rows neither the tick nor a reason', async () => {
    const list = await rows(as.pia);
    for (const id of ['t-amy', 't-ben', 't-hope']) {
      expect(list.get(id), id).not.toHaveProperty('onLeaderboard');
      expect(list.get(id), id).not.toHaveProperty('onLeaderboardRefusal');
    }
  });
});
