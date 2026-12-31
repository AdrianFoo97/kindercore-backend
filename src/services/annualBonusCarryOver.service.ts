import { randomUUID } from 'crypto';
import type { PoolConnection } from 'mysql2/promise';
import { ACCESS_FUNCTIONS, BONUS_PUBLISH_FUNCTION, PROFIT_PUBLISH_FUNCTION } from '../constants/accessRoles.js';

// The start-up step that splits the annual bonus off profit sharing (ADR 0090; pay-pools.md BR-POOL-44, 51). It runs while
// the AuthView catalog has no "Publish the annual bonus" row, in one transaction:
//   1. every ProfitSharePublication row — publishes and take-backs alike — is copied into AnnualBonusPublication (its bonus
//      amount, hit, suggestion, reason, who and when, and the row it came from), so each month's bonus is as it was;
//   2. every custom role holding "Publish profit sharing" also gets "Publish the annual bonus";
//   3. the catalog row is added, which marks the step done.
// The joint rows are left exactly as written. No bell or board item is sent. On a fresh database it copies nothing and
// still marks itself done, so team-pool rows written later are never copied.

/** Whether the step ran now (false: it ran on an earlier start). */
export async function carryOverAnnualBonus(conn: PoolConnection): Promise<boolean> {
  const [[done]] = await conn.query<any[]>('SELECT `id` FROM `AuthView` WHERE `key` = ? LIMIT 1', [BONUS_PUBLISH_FUNCTION]);
  if (done) return false;
  const fn = ACCESS_FUNCTIONS.find(f => f.key === BONUS_PUBLISH_FUNCTION)!;
  const now = new Date();
  await conn.beginTransaction();
  try {
    const [joint] = await conn.query<any[]>('SELECT * FROM `ProfitSharePublication` ORDER BY `createdAt`');
    for (const r of joint) {
      await conn.query(
        'INSERT INTO `AnnualBonusPublication` (`id`, `year`, `month`, `action`, `amount`, `hit`, `suggestedHit`, `suggestedAmount`, `reason`, `byUserId`, `byName`, `copiedFromId`, `createdAt`) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)',
        [randomUUID(), r.year, r.month, r.action, r.annualBonusAmount, r.hit, r.suggestedHit, r.suggestedAnnualBonusAmount, r.reason,
          r.byUserId, r.byName, r.id, r.createdAt],
      );
    }
    const [holders] = await conn.query<any[]>('SELECT DISTINCT `authRoleId` FROM `AuthRoleView` WHERE `view` = ?', [PROFIT_PUBLISH_FUNCTION]);
    for (const h of holders) {
      await conn.query('INSERT INTO `AuthRoleView` (`id`, `authRoleId`, `view`, `createdAt`) VALUES (?, ?, ?, ?)',
        [randomUUID(), h.authRoleId, BONUS_PUBLISH_FUNCTION, now]);
    }
    const viewId = randomUUID();
    await conn.query('INSERT INTO `AuthView` (`id`, `key`, `label`, `description`, `createdAt`, `updatedAt`) VALUES (?, ?, ?, ?, ?, ?)',
      [viewId, fn.key, fn.label, fn.description, now, now]);
    await conn.query('INSERT INTO `AuthViewModule` (`id`, `authViewId`, `module`, `createdAt`) VALUES (?, ?, ?, ?)',
      [randomUUID(), viewId, fn.module, now]);
    await conn.commit();
    console.log(`[migrate] Annual bonus published on its own: copied ${joint.length} publish row(s), gave ${BONUS_PUBLISH_FUNCTION} to ${holders.length} role(s)`);
    return true;
  } catch (e) {
    await conn.rollback();
    throw e;
  }
}
