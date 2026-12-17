import { randomUUID } from 'crypto';
import { asc, eq } from 'drizzle-orm';
import { db } from '../../db/client.js';
import { departments, positions, systemSettings, teachers } from '../../db/schema.js';
import {
  ALL_PLANNED, STAFF_TO_PLAN_SETTING, isCurrentStaff, lastChangedOf, notPlannedPeople, peopleOf, positionKey, notPlannedReason, notPlannedSentence, parseStaffToPlan, upcomingLastDay,
  type NotPlannedReason, type NotPlannedResult, type StaffToPlan,
} from './plannerStaff.logic.js';

// Who the Planner plans, read from the database once per request. The rule is in plannerStaff.logic.ts.

/** Only what the Planner uses — never pay, contact or HR columns (a shared reader hands these to other modules). */
const PLANNER_COLUMNS = {
  id: teachers.id, name: teachers.name, isActive: teachers.isActive, resignedAt: teachers.resignedAt, positionId: teachers.positionId,
  branchIds: teachers.branchIds, allowedSubjectIds: teachers.allowedSubjectIds, allowedClassroomIds: teachers.allowedClassroomIds,
  workStartMinute: teachers.workStartMinute, workEndMinute: teachers.workEndMinute, workDays: teachers.workDays, lunchBreakMinutes: teachers.lunchBreakMinutes,
};
const readStaffRows = () => db.select(PLANNER_COLUMNS).from(teachers);
export type PlannerStaffRow = Awaited<ReturnType<typeof readStaffRows>>[number];

/** The setting (everyone ticked when missing or unreadable) and who last changed it. */
async function readStaffToPlanRow(): Promise<{ setting: StaffToPlan; lastChanged: { byName: string; at: string } | null }> {
  const [row] = await db.select({ value: systemSettings.value }).from(systemSettings).where(eq(systemSettings.key, STAFF_TO_PLAN_SETTING));
  if (!row) return { setting: ALL_PLANNED, lastChanged: null };
  const parsed = parseStaffToPlan(row.value);
  if (!parsed) console.warn(`[planner] ${STAFF_TO_PLAN_SETTING} couldn’t be read — everyone is planned until it’s saved again.`);
  return { setting: parsed ?? ALL_PLANNED, lastChanged: lastChangedOf(row.value) };
}

export async function readStaffToPlan(): Promise<StaffToPlan> {
  return (await readStaffToPlanRow()).setting;
}

export interface PlannerStaff {
  /** Real staff the Planner may plan (placeholders aren't here — they always count). */
  planned: PlannerStaffRow[];
  /** Everyone else with a record, with the reason (their name is already on the Planner's teacher list). */
  notPlanned: Map<string, { name: string; reason: NotPlannedReason }>;
  /** A planned person's Last Working Day (Malaysian date), only while it's today or later. */
  lastDays: Map<string, string>;
}

export async function plannerStaff(now = new Date()): Promise<PlannerStaff> {
  const [rows, posRows, setting] = await Promise.all([
    readStaffRows(),
    db.select({ id: positions.positionId }).from(positions),
    readStaffToPlan(),
  ]);
  const known = new Set(posRows.map(p => p.id));
  const out: PlannerStaff = { planned: [], notPlanned: new Map(), lastDays: new Map() };
  for (const t of rows) {
    const reason = notPlannedReason(t, setting, known, now);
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

/** A whole-week write refused: blocks on people who aren't planned (left, unticked position, removed). */
export class NotPlannedError extends Error {
  constructor(readonly result: NotPlannedResult) { super(notPlannedSentence(result)); }
}

/** The blocks (rows or stored JSON) on people who aren't planned, by person — or null when there are none. */
export async function notPlannedOn(blocks: unknown[], now = new Date()): Promise<NotPlannedResult | null> {
  if (!blocks.length) return null;
  const staff = await plannerStaff(now);
  return notPlannedPeople(blocks.map(peopleOf), id => staff.notPlanned.get(id));
}

// ── Settings → Operations → Staff to plan (BR-PLAN-64–67) ──

export interface StaffToPlanView {
  departments: { id: string; name: string }[];
  positions: { id: string; name: string; departmentId: string | null; planned: boolean; staffCount: number }[];
  noPosition: { planned: boolean; staffCount: number };
  lastChanged: { byName: string; at: string } | null;
}

/** The page: positions by department (no pay), each with how many current staff hold it — counts only, never names. */
export async function staffToPlanView(now = new Date()): Promise<StaffToPlanView> {
  const [deps, pos, staff, row] = await Promise.all([
    db.select({ id: departments.departmentId, name: departments.name }).from(departments).orderBy(asc(departments.sortOrder), asc(departments.name)),
    db.select({ id: positions.positionId, name: positions.name, departmentId: positions.departmentId }).from(positions).orderBy(asc(positions.sortOrder), asc(positions.name)),
    db.select({ isActive: teachers.isActive, resignedAt: teachers.resignedAt, positionId: teachers.positionId }).from(teachers),
    readStaffToPlanRow(),
  ]);
  const { setting, lastChanged } = row;
  const known = new Set(pos.map(p => p.id));
  const counts = new Map<string | null, number>();
  for (const t of staff) {
    if (!isCurrentStaff(t, now)) continue; // current staff only — a count never hints at a resignation
    const key = positionKey(t.positionId, known);
    counts.set(key, (counts.get(key) ?? 0) + 1);
  }
  return {
    departments: deps,
    positions: pos.map(p => ({ ...p, planned: !setting.unplannedPositionIds.includes(p.id), staffCount: counts.get(p.id) ?? 0 })),
    noPosition: { planned: setting.noPositionPlanned, staffCount: counts.get(null) ?? 0 },
    lastChanged,
  };
}

/** Save the ticks — only the unticked ids are stored, so a position added later starts ticked. Null = an unknown position. */
export async function saveStaffToPlan(input: StaffToPlan, byName: string, now = new Date()): Promise<StaffToPlanView | null> {
  const known = new Set((await db.select({ id: positions.positionId }).from(positions)).map(p => p.id));
  if (input.unplannedPositionIds.some(id => !known.has(id))) return null;
  const value = { unplannedPositionIds: [...new Set(input.unplannedPositionIds)], noPositionPlanned: input.noPositionPlanned, changedByName: byName, changedAt: now.toISOString() };
  await db.insert(systemSettings).values({ id: randomUUID(), key: STAFF_TO_PLAN_SETTING, value, updatedAt: now })
    .onDuplicateKeyUpdate({ set: { value, updatedAt: now } });
  return staffToPlanView(now);
}
