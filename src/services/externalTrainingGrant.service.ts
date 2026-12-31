import { randomUUID } from 'crypto';
import type { PoolConnection, ResultSetHeader } from 'mysql2/promise';
import { ACCESS_FUNCTIONS, TRAINING_LIST_FUNCTION, TRAINING_RECORD_FUNCTION } from '../constants/accessRoles.js';
import { MODULES } from '../constants/authModules.js';
import { SEE_PAY_VIEW } from './performanceScope.service.js';

// External training on release day (external-training.md BR-TRN-12, AC-TRN-16; ADR 0095 §5, §7): nobody loses what they
// can do today. Ticking training and changing the course list needed HR with "See pay & salaries", so every custom role
// holding the HR module and that function also gets "Record staff training" and "Manage the training list" — once. Each
// function is its own step, run while its AuthView catalog row is missing, in one transaction: the grant, then the
// catalog row, which marks it done. A failure rolls back and only warns; the next start tries again. A role given HR and
// pay later doesn't get them (the catalog row is there by then). Built-in roles have them in code (accessRoles.ts).

/** Grants one function to every custom role with HR and pay that lacks it; whether it ran now (false: on an earlier start). */
async function grantOnce(conn: PoolConnection, key: string): Promise<boolean> {
  const [[done]] = await conn.query<any[]>('SELECT `id` FROM `AuthView` WHERE `key` = ? LIMIT 1', [key]);
  if (done) return false;
  const fn = ACCESS_FUNCTIONS.find(f => f.key === key)!;
  const now = new Date();
  await conn.beginTransaction();
  try {
    const [granted] = await conn.query<ResultSetHeader>(
      `INSERT INTO \`AuthRoleView\` (\`id\`, \`authRoleId\`, \`view\`, \`createdAt\`)
       SELECT UUID(), r.\`authRoleId\`, ?, ? FROM (
         SELECT DISTINCT m.\`authRoleId\` FROM \`AuthRoleModule\` m
         JOIN \`AuthRoleView\` p ON p.\`authRoleId\` = m.\`authRoleId\` AND p.\`view\` = ?
         WHERE m.\`module\` = ?
           AND NOT EXISTS (SELECT 1 FROM \`AuthRoleView\` x WHERE x.\`authRoleId\` = m.\`authRoleId\` AND x.\`view\` = ?)
       ) r`,
      [key, now, SEE_PAY_VIEW, MODULES.HR, key],
    );
    const viewId = randomUUID();
    await conn.query('INSERT INTO `AuthView` (`id`, `key`, `label`, `description`, `createdAt`, `updatedAt`) VALUES (?, ?, ?, ?, ?, ?)',
      [viewId, fn.key, fn.label, fn.description, now, now]);
    await conn.query('INSERT INTO `AuthViewModule` (`id`, `authViewId`, `module`, `createdAt`) VALUES (?, ?, ?, ?)',
      [randomUUID(), viewId, fn.module, now]);
    await conn.commit();
    console.log(`[migrate] Gave ${key} to ${granted.affectedRows} role(s)`);
    return true;
  } catch (e) {
    await conn.rollback();
    throw e;
  }
}

/** Both release-day grants, each on its own: one failing doesn't stop the other. */
export async function grantExternalTrainingFunctions(conn: PoolConnection): Promise<void> {
  for (const key of [TRAINING_RECORD_FUNCTION, TRAINING_LIST_FUNCTION]) {
    try {
      await grantOnce(conn, key);
    } catch (e: any) {
      console.warn(`[migrate] ${key} grant skipped:`, e.message);
    }
  }
}
