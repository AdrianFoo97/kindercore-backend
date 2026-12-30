import { randomUUID } from 'crypto';
import { and, eq, inArray, or } from 'drizzle-orm';
import { db } from '../../db/client.js';
import { lockedTransaction } from '../../db/lockedTransaction.js';
import { staffShadows, teachers, users } from '../../db/schema.js';
import { isCurrentStaff } from '../staffAccess.service.js';
import { notifyPeople } from '../notifications.service.js';
import { shadowAddedMessage } from '../notifications.logic.js';
import { withColleaguePhotos, type BoardPhoto } from '../boardPhotos.service.js';
import { liveLinks, shadowChanges, shadowProblem, type ShadowPerson } from './shadowing.logic.js';
import { lookups, publishedTimetables } from './staffTimetable.service.js';
import { shadowLessons, type ShadowLesson } from './staffTimetable.logic.js';

// Shadowing (operations-planner.md §14; ADR 0079): the setters' list and save, and the two people's own read. The rules
// are in shadowing.logic; this file only loads and stores. Never read by the Planner (BR-PLAN-130).

type Tx = Parameters<Parameters<typeof db.transaction>[0]>[0];

/** Every staff member as the rules need them: name and whether they're current staff `now` (one read of Teacher). */
async function peopleNow(now: Date, from: Pick<Tx, 'select'> = db): Promise<Map<string, ShadowPerson & { color: string }>> {
  const rows = await from.select({ id: teachers.id, name: teachers.name, color: teachers.color, isActive: teachers.isActive, resignedAt: teachers.resignedAt }).from(teachers);
  return new Map(rows.map(r => [r.id, { name: r.name, color: r.color, current: isCurrentStaff(r, now) }]));
}

export interface ShadowingRow { teacherId: string; shadowed: { teacherId: string; addedByName: string | null; addedAt: Date }[] }

/** GET /staff-shadowing — who shadows whom, for the setters' screens. Ids only (the screens have every name); live links only. */
export async function shadowingList(now = new Date()): Promise<ShadowingRow[]> {
  const [links, people] = await Promise.all([db.select().from(staffShadows), peopleNow(now)]);
  const byA = new Map<string, ShadowingRow>();
  for (const l of liveLinks(links, people).sort((a, b) => a.createdAt.getTime() - b.createdAt.getTime())) {
    const row = byA.get(l.teacherId) ?? { teacherId: l.teacherId, shadowed: [] };
    row.shadowed.push({ teacherId: l.shadowedTeacherId, addedByName: l.createdByName ?? null, addedAt: l.createdAt });
    byA.set(l.teacherId, row);
  }
  return [...byA.values()];
}

export type SetResult = { status: 'ok' } | { status: 400 | 404; message: string };

/**
 * PUT /staff-shadowing/:teacherId — A's final list. A's Teacher row is locked while the list is checked and written, so two
 * saves at once can't both pass the cap. Kept links keep their "added by"; removed ones go (BR-PLAN-145). Refused with the
 * reason, never trimmed. A is told once, after the commit, for each newly added colleague (BR-PLAN-141).
 */
export async function setShadowing(teacherId: string, wanted: string[], by: { userId: string; name: string | null }, now = new Date()): Promise<SetResult> {
  const result = await lockedTransaction(async (tx): Promise<SetResult & { added?: { teacherId: string; name: string }[] }> => {
    const [a] = await tx.select({ id: teachers.id }).from(teachers).where(eq(teachers.id, teacherId)).for('update');
    if (!a) return { status: 404, message: 'Staff member not found' };
    const people = await peopleNow(now, tx);
    const mine = await tx.select().from(staffShadows).where(eq(staffShadows.teacherId, teacherId));
    const live = liveLinks(mine, people).map(l => l.shadowedTeacherId);
    const problem = shadowProblem({ id: teacherId, ...people.get(teacherId)! }, wanted, live, people);
    if (problem) return { status: 400, message: problem };
    const { add, remove } = shadowChanges(live, wanted);
    if (remove.length) await tx.delete(staffShadows).where(and(eq(staffShadows.teacherId, teacherId), inArray(staffShadows.shadowedTeacherId, remove)));
    if (add.length) {
      await tx.insert(staffShadows).values(add.map(b => ({
        id: randomUUID(), teacherId, shadowedTeacherId: b, createdAt: now, createdByUserId: by.userId, createdByName: by.name,
      })));
    }
    return { status: 'ok', added: add.map(b => ({ teacherId: b, name: people.get(b)!.name })) };
  });
  if (result.status === 'ok' && result.added?.length) await tellShadower(teacherId, result.added, by.userId);
  return result.status === 'ok' ? { status: 'ok' } : result;
}

/** A's account(s), told of each newly added colleague. Never fails the save. */
async function tellShadower(teacherId: string, added: { teacherId: string; name: string }[], actorUserId: string) {
  try {
    const accounts = await db.select({ id: users.id }).from(users).where(and(eq(users.teacherId, teacherId), eq(users.activated, true)));
    if (!accounts.length) return;
    for (const b of added) {
      await notifyPeople(shadowAddedMessage({ teacherId, shadowedTeacherId: b.teacherId, shadowedName: b.name }), accounts.map(u => u.id), { actorUserId });
    }
  } catch (e) {
    console.warn('[shadowing] Notification skipped:', e instanceof Error ? e.message : e);
  }
}

export interface ShadowingOf {
  people: { teacherId: string; name: string; color: string; photo: BoardPhoto | null; lessons: ShadowLesson[] }[];
  shadowedBy: { teacherId: string; name: string }[];
}

/**
 * GET /teachers/:teacherId/timetable/shadowing — the caller's own: the colleagues they shadow, each with their published
 * lessons only (BR-PLAN-136, 137) and their photo link for this viewer (ADR 0074), and who shadows them (BR-PLAN-140).
 * Live links only (BR-PLAN-142); each list A to Z.
 */
export async function shadowingOf(teacherId: string, viewerUserId: string, now = new Date()): Promise<ShadowingOf> {
  const [links, people] = await Promise.all([
    db.select({ teacherId: staffShadows.teacherId, shadowedTeacherId: staffShadows.shadowedTeacherId }).from(staffShadows)
      .where(or(eq(staffShadows.teacherId, teacherId), eq(staffShadows.shadowedTeacherId, teacherId))),
    peopleNow(now),
  ]);
  const live = liveLinks(links, people);
  const byName = (a: { name: string }, b: { name: string }) => a.name.localeCompare(b.name);
  const named = (id: string) => ({ teacherId: id, name: people.get(id)!.name });
  const shadowedBy = live.filter(l => l.shadowedTeacherId === teacherId).map(l => named(l.teacherId)).sort(byName);
  const theyShadow = live.filter(l => l.teacherId === teacherId).map(l => named(l.shadowedTeacherId)).sort(byName);
  if (!theyShadow.length) return { people: [], shadowedBy };
  const [published, l] = await Promise.all([publishedTimetables(), lookups()]);
  const withPhotos = await withColleaguePhotos(theyShadow, viewerUserId, now);
  return {
    people: withPhotos.map(p => ({
      teacherId: p.teacherId, name: p.name, color: people.get(p.teacherId)!.color, photo: p.photo,
      lessons: shadowLessons(p.teacherId, published, l),
    })),
    shadowedBy,
  };
}
