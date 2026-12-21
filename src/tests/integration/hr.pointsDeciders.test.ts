import { describe, it, expect, beforeAll, afterAll } from 'vitest';
import { db, pool } from '../../db/client.js';
import { teachers, userAuthRoles, users } from '../../db/schema.js';
import { decidersOf } from '../../services/pointsDeciders.service.js';
import { resetTables } from './testDb.js';
import { activeUser } from '../fixtures/users.js';

// Who decides a colleague's points request, read from the real test database (ADR 0045 piece 1; points-rewards.md BR-PTS-168,
// 169; AC-PTS-185, 188, 189): the staff records, the sign-ins and each manager's access role, as decidersOf reads them.
//
//   Aisyah (t-ai) → Siti (t-siti, Team Lead: "Grant points") → Priya (t-priya, HR Manager: "Grant points").
//   Nora (t-nora) has no Reports-to. Lia (t-lia) → Lee (t-lee, Team Lead who has left). Ken (t-ken) → Kim (t-kim, no role).
//   Ola (t-ola) → Otto (t-otto, Team Lead whose account isn't activated). Mei (t-mei) asks.
//   Admins: Ada (no staff record), Abu (his staff record has left), Ari (not activated).

const NOW = new Date('2026-12-01T00:00:00Z');
const GONE = new Date('2026-11-01T00:00:00Z');
const teacher = (id: string, reportsToTeacherId: string | null = null, resignedAt: Date | null = null) =>
  ({ id, name: id, color: '#7c3aed', reportsToTeacherId, resignedAt, createdAt: NOW, updatedAt: NOW });
const lead = 'builtin:TEAM_LEAD';

beforeAll(async () => {
  await resetTables(userAuthRoles, users, teachers);
  await db.insert(teachers).values([
    teacher('t-ai', 't-siti'), teacher('t-siti', 't-priya'), teacher('t-priya'), teacher('t-nora'), teacher('t-mei'),
    teacher('t-lia', 't-lee'), teacher('t-lee', null, GONE), teacher('t-ken', 't-kim'), teacher('t-kim'),
    teacher('t-ola', 't-otto'), teacher('t-otto'), teacher('t-abu', null, GONE),
  ]);
  const user = (id: string, teacherId: string | null, over: Record<string, unknown> = {}) =>
    activeUser({ id, email: `${id}@kindertech.test`, role: 'USER', teacherId, ...over });
  await db.insert(users).values([
    await user('u-siti', 't-siti', { authRoleId: lead }), await user('u-priya', 't-priya', { authRoleId: 'builtin:HR_MANAGER' }),
    await user('u-mei', 't-mei'), await user('u-lee', 't-lee', { authRoleId: lead }), await user('u-kim', 't-kim'),
    { ...await user('u-otto', 't-otto', { authRoleId: lead }), activated: false },
    await user('u-ada', null, { role: 'ADMIN' }), await user('u-abu', 't-abu', { role: 'ADMIN' }),
    { ...await user('u-ari', null, { role: 'ADMIN' }), activated: false },
  ]);
}, 60_000);
afterAll(async () => { await resetTables(userAuthRoles, users, teachers); await pool.end(); });

describe('Who decides a colleague’s points request, from the database', () => {
  it('is the nearest manager with “Grant points”, or the next one up when that one asked, for several colleagues at once (AC-PTS-185, 189)', async () => {
    const asked = await decidersOf(['t-ai', 't-siti'], 'u-mei');
    expect(Object.fromEntries(asked)).toEqual({
      't-ai': { via: 'line', userIds: ['u-siti'] },
      't-siti': { via: 'line', userIds: ['u-priya'] },
    });
    expect((await decidersOf(['t-ai'], 'u-siti')).get('t-ai')).toEqual({ via: 'line', userIds: ['u-priya'] });
  });

  it('is the admins who can sign in when nobody above can — no Reports-to, a manager who has left, one with no role, one not activated (AC-PTS-188)', async () => {
    const admins = { via: 'admins', userIds: ['u-ada'] };
    const asked = await decidersOf(['t-nora', 't-lia', 't-ken', 't-ola'], 'u-mei');
    expect(Object.fromEntries(asked)).toEqual({ 't-nora': admins, 't-lia': admins, 't-ken': admins, 't-ola': admins });
  });

  it('is nobody when the only admin who could is the one who asked, nor for someone who has left, and nothing for no colleagues', async () => {
    expect(Object.fromEntries(await decidersOf(['t-nora', 't-lee'], 'u-ada'))).toEqual({ 't-nora': null, 't-lee': null });
    // Lee has left: nobody decides for him, though Ada could for anyone current.
    expect((await decidersOf(['t-lee'], 'u-mei')).get('t-lee')).toBeNull();
    expect((await decidersOf([], 'u-mei')).size).toBe(0);
  });
});
