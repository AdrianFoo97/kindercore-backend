import { and, eq, inArray, lt } from 'drizzle-orm';
import { db } from '../db/client.js';
import { pointsRequests, teachers, users } from '../db/schema.js';
import { notifyEachPerson } from './notifications.service.js';
import { myPointsRequestMessage } from './notifications.logic.js';
import { isCurrentStaff, malaysiaDate } from './staffAccess.service.js';
import { isSelfRequest } from './pointsRequests.logic.js';

// A colleague's points requests, kept tidy every hour (ADR 0045, piece 4): waiting ones for someone who has left are
// closed, and the requester told in the same transaction (as ADR 0023); ended ones are deleted 12 months on (BR-PTS-206).
// Only request rows are locked here, never a ledger, so this can't deadlock with an approval.

/**
 * Closes waiting requests for anyone no longer current staff (BR-PTS-178). Returns how many. One they sent for themselves
 * closes too, and nobody is told (BR-PTS-259).
 */
export async function closeLeaversRequests(now = new Date()): Promise<number> {
  const waiting = await db.select({
    id: pointsRequests.id, teacherId: pointsRequests.teacherId, ruleLabel: pointsRequests.ruleLabel,
    requesterTeacherId: pointsRequests.requesterTeacherId,
  }).from(pointsRequests).where(eq(pointsRequests.status, 'WAITING'));
  if (!waiting.length) return 0;
  const people = await db.select({ id: teachers.id, name: teachers.name, displayName: users.displayName, isActive: teachers.isActive, resignedAt: teachers.resignedAt })
    .from(teachers).leftJoin(users, eq(users.teacherId, teachers.id))
    .where(inArray(teachers.id, [...new Set(waiting.map(w => w.teacherId))]));
  const left = new Map(people.filter(p => !isCurrentStaff(p, now)).map(p => [p.id, p.displayName || p.name]));
  // A record that's gone counts as left too.
  const toClose = waiting.filter(w => left.has(w.teacherId) || !people.some(p => p.id === w.teacherId));
  if (!toClose.length) return 0;
  // Told through their staff record, so a requester whose account was replaced still hears (as sentBy).
  const accounts = await db.select({ id: users.id, teacherId: users.teacherId }).from(users)
    .where(inArray(users.teacherId, [...new Set(toClose.map(w => w.requesterTeacherId))]));
  let closed = 0;
  for (const w of toClose) {
    const name = left.get(w.teacherId) ?? 'A colleague';
    const requester = accounts.filter(a => a.teacherId === w.requesterTeacherId).map(a => a.id);
    // One request failing mustn't stop the rest, or the purge after it.
    try {
      closed += await db.transaction(async tx => {
        const [result] = await tx.update(pointsRequests)
          .set({ status: 'CLOSED', endedAt: now, updatedAt: now })
          .where(and(eq(pointsRequests.id, w.id), eq(pointsRequests.status, 'WAITING')));
        if (result.affectedRows !== 1) return 0;
        if (isSelfRequest(w)) return 1;
        await notifyEachPerson('MY_POINTS_REQUEST',
          tid => myPointsRequestMessage({ teacherId: tid, outcome: 'closed', colleague: name, ruleLabel: w.ruleLabel }),
          requester, { tx });
        return 1;
      });
    } catch (e) {
      console.warn(`[points requests] Couldn't close request ${w.id}:`, e instanceof Error ? e.message : e);
    }
  }
  return closed;
}

/** The Malaysian day a year before `now`: ended requests from before it are deleted. */
const yearAgo = (now: Date) => {
  const [y, m, d] = malaysiaDate(now).split('-').map(Number);
  return new Date(Date.UTC(y - 1, m - 1, d) - 8 * 3600_000);
};

/**
 * Deletes declined, withdrawn and closed requests 12 months after they ended (BR-PTS-206). Approved and waiting ones stay.
 * Found with a plain read, then deleted by id, as the personal-task clean-up does.
 */
export async function purgeEndedRequests(now = new Date()): Promise<number> {
  const old = await db.select({ id: pointsRequests.id }).from(pointsRequests)
    .where(and(inArray(pointsRequests.status, ['DECLINED', 'WITHDRAWN', 'CLOSED']), lt(pointsRequests.endedAt, yearAgo(now))));
  if (!old.length) return 0;
  const [result] = await db.delete(pointsRequests).where(inArray(pointsRequests.id, old.map(o => o.id)));
  return result.affectedRows;
}
