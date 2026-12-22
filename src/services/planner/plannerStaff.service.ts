import { inArray, sql } from 'drizzle-orm';
import { db } from '../../db/client.js';
import { positions, teachers } from '../../db/schema.js';
import { readBranches } from '../branches.service.js';
import { parseList } from '../../utils/jsonList.js';
import {
  isCurrentStaff, notPlannedPeople, peopleOf, notPlannedReason, notPlannedSentence, upcomingLastDay,
  type NotPlannedReason, type NotPlannedResult,
} from './plannerStaff.logic.js';

// Who the Planner plans, read from the database once per request. The rule is in plannerStaff.logic.ts.

/** Only what the Planner uses — never pay, contact or HR columns (a shared reader hands these to other modules). */
const PLANNER_COLUMNS = {
  id: teachers.id, name: teachers.name, isActive: teachers.isActive, resignedAt: teachers.resignedAt, excludeFromPlanner: teachers.excludeFromPlanner,
  branchIds: teachers.branchIds, allowedSubjectIds: teachers.allowedSubjectIds, allowedClassroomIds: teachers.allowedClassroomIds,
  workStartMinute: teachers.workStartMinute, workEndMinute: teachers.workEndMinute, workDays: teachers.workDays, lunchBreakMinutes: teachers.lunchBreakMinutes,
  lunchParts: teachers.lunchParts,
};
const readStaffRows = () => db.select(PLANNER_COLUMNS).from(teachers);
export type PlannerStaffRow = Awaited<ReturnType<typeof readStaffRows>>[number];

export interface PlannerStaff {
  /** Real staff the Planner may plan (placeholders aren't here — they always count). */
  planned: PlannerStaffRow[];
  /** Everyone else with a record, with the reason (their name is already on the Planner's teacher list). */
  notPlanned: Map<string, { name: string; reason: NotPlannedReason }>;
  /** A planned person's Last Working Day (Malaysian date), only while it's today or later. */
  lastDays: Map<string, string>;
}

export async function plannerStaff(now = new Date()): Promise<PlannerStaff> {
  const rows = await readStaffRows();
  const out: PlannerStaff = { planned: [], notPlanned: new Map(), lastDays: new Map() };
  for (const t of rows) {
    const reason = notPlannedReason(t, now);
    if (reason) { out.notPlanned.set(t.id, { name: t.name, reason }); continue; }
    out.planned.push(t);
    const last = upcomingLastDay(t.resignedAt, now);
    if (last) out.lastDays.set(t.id, last);
  }
  return out;
}

/** The refusal code a screen tells apart from other 409s (clash, deleted task) — it opens a dialog, not a toast. */
export const NOT_PLANNED_CODE = 'NOT_PLANNED';

/** The 409 body: a fallback sentence plus who and how many, so each screen words it for where it's shown. */
export const notPlannedBody = (r: NotPlannedResult) => ({ message: notPlannedSentence(r), code: NOT_PLANNED_CODE, count: r.count, people: r.people });

/** A whole-week write refused: blocks on people who aren't planned (left, switched off, removed). */
export class NotPlannedError extends Error {
  constructor(readonly result: NotPlannedResult) { super(notPlannedSentence(result)); }
}

/** The blocks (rows or stored JSON) on people who aren't planned, by person — or null when there are none. */
export async function notPlannedOn(blocks: unknown[], now = new Date()): Promise<NotPlannedResult | null> {
  if (!blocks.length) return null;
  const staff = await plannerStaff(now);
  return notPlannedPeople(blocks.map(peopleOf), id => staff.notPlanned.get(id));
}

// ── The Planner's Staff to plan (BR-PLAN-64–68, 75; ADR 0041) ──

export interface StaffToPlanPerson {
  id: string; name: string;
  /** The position's name only — this list is the one place planners see it (BR-PLAN-53, Q31). Never grade or pay. */
  positionName: string | null;
  /** Branch names, A–Z; unknown ids dropped. */
  branches: string[];
  /** The same branches' ids (unknown ones dropped), so the pop-up keeps the editor's branch by id, not name (FB-127). */
  branchIds: string[];
  planned: boolean;
  /** Their Last Working Day while it's still ahead, else null. */
  lastDay: string | null;
}
export interface StaffToPlanView { people: StaffToPlanPerson[] }

/** The pop-up's list: every current staff member A–Z with their tick. Leavers, removed records and placeholders never show. */
export async function staffToPlanView(now = new Date()): Promise<StaffToPlanView> {
  const [rows, pos, branches] = await Promise.all([
    db.select({
      id: teachers.id, name: teachers.name, isActive: teachers.isActive, resignedAt: teachers.resignedAt,
      excludeFromPlanner: teachers.excludeFromPlanner, positionId: teachers.positionId, branchIds: teachers.branchIds,
    }).from(teachers),
    db.select({ id: positions.positionId, name: positions.name }).from(positions),
    readBranches(),
  ]);
  const positionName = new Map(pos.map(p => [p.id, p.name]));
  const branchName = new Map(branches.map(b => [b.id, b.name]));
  const people = rows
    .filter(t => isCurrentStaff(t, now))
    .map(t => {
      const known = parseList(t.branchIds).filter(id => branchName.has(id));
      return {
      id: t.id, name: t.name,
      positionName: (t.positionId && positionName.get(t.positionId)) || null,
      branches: known.map(id => branchName.get(id)!).sort((a, b) => a.localeCompare(b)),
      branchIds: known,
      planned: !t.excludeFromPlanner,
      lastDay: upcomingLastDay(t.resignedAt, now),
      };
    })
    .sort((a, b) => a.name.localeCompare(b.name));
  return { people };
}

export interface PlannedChange { teacherId: string; planned: boolean }
export interface SkippedChange { id: string; name: string; reason: 'left' | 'removed' }

/**
 * Switch people on or off (absolute values, so two planners on different people never undo each other; on the same
 * person the last save wins — BR-PLAN-75). Someone who left or was removed meanwhile is skipped with the reason and
 * the rest is saved. Null when an id isn't a staff record at all (a placeholder's, or garbage) — nothing is saved.
 */
export async function saveStaffToPlan(changes: PlannedChange[], now = new Date()): Promise<SkippedChange[] | null> {
  const ids = changes.map(c => c.teacherId);
  const found = await db.select({ id: teachers.id, name: teachers.name, isActive: teachers.isActive, resignedAt: teachers.resignedAt })
    .from(teachers).where(inArray(teachers.id, ids));
  if (found.length !== new Set(ids).size) return null;
  const skipped: SkippedChange[] = found
    .filter(t => !isCurrentStaff(t, now))
    .map(t => ({ id: t.id, name: t.name, reason: t.isActive ? 'left' as const : 'removed' as const }));
  const skip = new Set(skipped.map(x => x.id));
  const keep = changes.filter(c => !skip.has(c.teacherId));
  const off = keep.filter(c => !c.planned).map(c => c.teacherId);
  // One statement: atomic, and rows lock in key order — two UPDATEs (on, then off) could deadlock two planners.
  if (keep.length) {
    await db.update(teachers)
      .set({ excludeFromPlanner: off.length ? sql`CASE WHEN ${inArray(teachers.id, off)} THEN 1 ELSE 0 END` : false })
      .where(inArray(teachers.id, keep.map(c => c.teacherId)));
  }
  return skipped;
}
