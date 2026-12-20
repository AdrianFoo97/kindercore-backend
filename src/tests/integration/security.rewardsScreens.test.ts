import { describe, it, expect, beforeAll, afterAll } from 'vitest';
import { db, pool } from '../../db/client.js';
import { pointsTransactions, rewardRedemptions, teachers, users } from '../../db/schema.js';
import { resetTables } from './testDb.js';
import { signIn, startLiveServer, type Caller, type LiveServer } from './liveServer.js';
import { PASSWORD, activeUser } from '../fixtures/users.js';

// Who may open someone's Rewards, Rewards catalogue, Past rewards and Point history screens by their address (points-rewards.md
// BR-PTS-33, 137; AC-PTS-154), over real HTTP. The screens read three things about a person — the balance, the reward
// list and the points history — and the server refuses all three alike, so no screen can show what Rewards wouldn't.
//
//   Lee Lead (built-in Team Lead) ← Mia Member; Ola Other (Team Lead of nobody here) and Cal Colleague (a teacher)
//   aren't above Mia.

const NOW = new Date('2026-01-01T00:00:00Z');
const teacher = (id: string, name: string, reportsToTeacherId: string | null = null) =>
  ({ id, name, color: '#7c3aed', reportsToTeacherId, createdAt: NOW, updatedAt: NOW });
/** What the four screens read about a person (the catalogue itself is the same for everyone). */
const READS = ['points', 'rewards', 'points/transactions'].map(tail => `/api/teachers/t-member/${tail}`);

let server: LiveServer;
const as = {} as Record<'mia' | 'lead' | 'other' | 'colleague', Caller>;

beforeAll(async () => {
  await resetTables(rewardRedemptions, pointsTransactions, users, teachers);
  await db.insert(teachers).values([
    teacher('t-lead', 'Lee Lead'), teacher('t-member', 'Mia Member', 't-lead'), teacher('t-other', 'Ola Other'), teacher('t-col', 'Cal Colleague'),
  ]);
  await db.insert(users).values([
    await activeUser({ id: 'u-mia', email: 'mia@kindertech.test', name: 'Mia Member', role: 'USER', teacherId: 't-member' }),
    await activeUser({ id: 'u-lead', email: 'lead@kindertech.test', name: 'Lee Lead', role: 'USER', teacherId: 't-lead', authRoleId: 'builtin:TEAM_LEAD' }),
    await activeUser({ id: 'u-other', email: 'other@kindertech.test', name: 'Ola Other', role: 'USER', teacherId: 't-other', authRoleId: 'builtin:TEAM_LEAD' }),
    await activeUser({ id: 'u-col', email: 'col@kindertech.test', name: 'Cal Colleague', role: 'USER', teacherId: 't-col' }),
  ]);
  await db.insert(pointsTransactions).values({
    id: 'tx-mia', teacherId: 't-member', kind: 'earned', label: 'Great term', delta: 500, balanceAfter: 500, date: '2026-01-02', createdAt: NOW,
  });
  await db.insert(rewardRedemptions).values({
    id: 'rd-mia', teacherId: 't-member', rewardId: 'r-coffee', label: 'Coffee voucher', icon: 'mug', pointsSpent: 80,
    redemptionCode: 'RDM-1', redeemedDate: '2026-01-05', createdAt: NOW, updatedAt: NOW,
  });
  server = await startLiveServer();
  as.mia = await signIn(server.base, 'mia@kindertech.test', PASSWORD);
  as.lead = await signIn(server.base, 'lead@kindertech.test', PASSWORD);
  as.other = await signIn(server.base, 'other@kindertech.test', PASSWORD);
  as.colleague = await signIn(server.base, 'col@kindertech.test', PASSWORD);
}, 120_000);
afterAll(async () => { await server?.close(); await pool.end(); });

describe('Someone’s Rewards screens, opened by their address', () => {
  it('refuses a colleague, and a Team Lead of another team, someone’s balance, reward list and points history alike — the reply holds only the refusal (AC-PTS-154)', async () => {
    for (const path of READS) {
      expect(await as.colleague.call('GET', path), `colleague ${path}`).toEqual({ status: 403, body: { message: 'Forbidden: not your record' } });
      expect(await as.other.call('GET', path), `other Team Lead ${path}`).toEqual({ status: 403, body: { message: 'That’s only for staff in your team.' } });
    }
  });

  it('gives all three to the person themselves and to their Team Lead', async () => {
    for (const who of ['mia', 'lead'] as const) {
      const [points, rewards, history] = await Promise.all(READS.map(path => as[who].call('GET', path)));
      expect(points.body.balance?.current, who).toBe(500);
      expect(rewards.body.map((r: { id: string }) => r.id), who).toEqual(['rd-mia']);
      expect(history.body.map((t: { id: string }) => t.id), who).toEqual(['tx-mia']);
    }
  });
});
