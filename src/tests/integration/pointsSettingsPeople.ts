import { db } from '../../db/client.js';
import {
  notifications, pointsEarningRules, pointsRewardItems, pointsTransactionChanges, pointsTransactions, rewardRedemptions, systemSettings,
  teachers, userAuthRoles, users,
} from '../../db/schema.js';
import { resetTables } from './testDb.js';
import { signIn, startLiveServer, type Caller, type LiveServer } from './liveServer.js';
import { PASSWORD, activeUser } from '../fixtures/users.js';

// The people in the Earning rules and Rewards settings tests (FB-119), signed in over real HTTP:
//   Lee Lead (t-lead, built-in Team Lead: "Grant points", not whole-school HR) ← Mia Member (t-member);
//   Hope HR (t-hope) and Hana HR (t-hana), built-in HR Managers: whole-school HR; Ada Admin (t-ada).

export const NOW = new Date('2026-01-01T00:00:00Z');
export interface People { mia: Caller; lead: Caller; hope: Caller; hana: Caller; ada: Caller }

const teacher = (id: string, name: string, reportsToTeacherId: string | null = null) =>
  ({ id, name, color: '#7c3aed', reportsToTeacherId, createdAt: NOW, updatedAt: NOW });

/** Empties everything these settings touch, people excepted. */
export const emptyPointsSettings = () => resetTables(
  rewardRedemptions, pointsTransactionChanges, pointsTransactions, pointsRewardItems, pointsEarningRules, notifications, systemSettings,
);

export async function startPointsSettings(): Promise<{ server: LiveServer; people: People }> {
  await emptyPointsSettings();
  await resetTables(userAuthRoles, users, teachers);
  await db.insert(teachers).values([
    teacher('t-lead', 'Lee Lead'), teacher('t-member', 'Mia Member', 't-lead'), teacher('t-hope', 'Hope HR'), teacher('t-hana', 'Hana HR'),
    teacher('t-ada', 'Ada Admin'),
  ]);
  await db.insert(users).values([
    await activeUser({ id: 'u-member', email: 'mia@kindertech.test', name: 'Mia Member', role: 'USER', teacherId: 't-member' }),
    await activeUser({ id: 'u-lead', email: 'lead@kindertech.test', name: 'Lee Lead', role: 'USER', teacherId: 't-lead', authRoleId: 'builtin:TEAM_LEAD' }),
    await activeUser({ id: 'u-hope', email: 'hope@kindertech.test', name: 'Hope HR', role: 'USER', teacherId: 't-hope', authRoleId: 'builtin:HR_MANAGER' }),
    await activeUser({ id: 'u-hana', email: 'hana@kindertech.test', name: 'Hana HR', role: 'USER', teacherId: 't-hana', authRoleId: 'builtin:HR_MANAGER' }),
    await activeUser({ id: 'u-ada', email: 'ada@kindertech.test', name: 'Ada Admin', role: 'ADMIN', teacherId: 't-ada' }),
  ]);
  const server = await startLiveServer();
  const as = (who: string) => signIn(server.base, `${who}@kindertech.test`, PASSWORD);
  return { server, people: { mia: await as('mia'), lead: await as('lead'), hope: await as('hope'), hana: await as('hana'), ada: await as('ada') } };
}
