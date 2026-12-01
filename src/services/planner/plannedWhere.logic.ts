// Where an item (task now; subject / class in F4) is planned, and what a past timetable keeps of it once it's deleted
// (BR-PLAN-34 / 35; ADR 0011, 0013). The one copy: task delete uses it now; subject / class delete and unassign later.
// Pure, unit-tested.

export type ItemKind = 'task' | 'subject' | 'classroom';
export interface ItemRef { kind: ItemKind; id: string }
export type PlaceKind = 'working' | 'published' | 'scheduled' | 'draft';

/** Which places count. The working copy is the Planner's working week only (user, 2026-12-01). Past never counts. */
export interface PlannedScope { workingCopy: boolean; statuses: Exclude<PlaceKind, 'working'>[]; branchId?: string }

/** Deleting: the working copy, drafts, scheduled and published timetables of every branch (BR-PLAN-34). */
export const EVERYWHERE_BUT_PAST: PlannedScope = { workingCopy: true, statuses: ['published', 'scheduled', 'draft'] };
/** Unassigning from one branch (F4, BR-LIST-22): its working copy, scheduled and published timetables. */
export const atBranch = (branchId: string): PlannedScope => ({ workingCopy: true, statuses: ['published', 'scheduled'], branchId });

export interface PlannedPlace {
  branchId: string | null;
  branchName: string;
  kind: PlaceKind;
  timetableId: string | null;
  timetableName: string | null;
  /** When a scheduled timetable goes live (ISO), else null. */
  publishAt: string | null;
  /** When the timetable was last saved (ISO) — drafts list newest first. Null for the working copy. */
  savedAt: string | null;
  count: number;
}

const ID_FIELD: Record<ItemKind, 'taskId' | 'subjectId' | 'classroomId'> = { task: 'taskId', subject: 'subjectId', classroom: 'classroomId' };
const KIND_ORDER: PlaceKind[] = ['published', 'scheduled', 'working', 'draft'];
/** A snapshot saved before branches existed. */
const NO_BRANCH = 'School';

/** A snapshot's blocks as an array (string JSON or array); anything unreadable is no blocks — never a crash. */
export function blocksOf(blocks: unknown): unknown[] {
  if (Array.isArray(blocks)) return blocks;
  if (typeof blocks === 'string') {
    try { const parsed = JSON.parse(blocks); return Array.isArray(parsed) ? parsed : []; } catch { return []; }
  }
  return [];
}
const refersTo = (b: unknown, ref: ItemRef) => !!b && typeof b === 'object' && (b as Record<string, unknown>)[ID_FIELD[ref.kind]] === ref.id;

/**
 * Every place `ref` is planned within `scope`, with how many times — places with none left out. Order: the branch
 * (A–Z), then published, scheduled, working copy, drafts, then the timetable's name.
 */
export function plannedWhere(ref: ItemRef, scope: PlannedScope, src: {
  working: { branchId: string | null; taskId: string | null; subjectId: string | null; classroomId: string | null }[];
  snapshots: { id: string; name: string; branchId: string | null; status: string; publishAt?: Date | string | null; savedAt?: Date | string | null; blocks: unknown }[];
  branchNames: Map<string, string>;
}): PlannedPlace[] {
  const inScope = (branchId: string | null) => !scope.branchId || branchId === scope.branchId;
  const nameOf = (branchId: string | null) => (branchId ? src.branchNames.get(branchId) ?? NO_BRANCH : NO_BRANCH);
  const out: PlannedPlace[] = [];
  if (scope.workingCopy) {
    const byBranch = new Map<string | null, number>();
    for (const b of src.working) if (refersTo(b, ref) && inScope(b.branchId)) byBranch.set(b.branchId, (byBranch.get(b.branchId) ?? 0) + 1);
    for (const [branchId, count] of byBranch) out.push({ branchId, branchName: nameOf(branchId), kind: 'working', timetableId: null, timetableName: null, publishAt: null, savedAt: null, count });
  }
  for (const s of src.snapshots) {
    if (!(scope.statuses as string[]).includes(s.status) || !inScope(s.branchId)) continue;
    const count = blocksOf(s.blocks).filter(b => refersTo(b, ref)).length;
    if (!count) continue;
    const publishAt = s.publishAt ? new Date(s.publishAt).toISOString() : null;
    const savedAt = s.savedAt ? new Date(s.savedAt).toISOString() : null;
    out.push({ branchId: s.branchId, branchName: nameOf(s.branchId), kind: s.status as PlaceKind, timetableId: s.id, timetableName: s.name, publishAt, savedAt, count });
  }
  return out.sort((a, b) => a.branchName.localeCompare(b.branchName)
    || KIND_ORDER.indexOf(a.kind) - KIND_ORDER.indexOf(b.kind)
    || (a.publishAt ?? '').localeCompare(b.publishAt ?? '')
    || (b.savedAt ?? '').localeCompare(a.savedAt ?? '')
    || (a.timetableName ?? '').localeCompare(b.timetableName ?? ''));
}

const STAMP_FIELDS: Record<ItemKind, { name: string; color?: string; icon?: string }> = {
  task: { name: 'taskName', color: 'taskColor', icon: 'taskIcon' },
  subject: { name: 'subjectName', color: 'subjectColor' },
  classroom: { name: 'classroomName' },
};

/**
 * A past timetable's blocks with the deleted item's name (and colour / icon) written onto the blocks that use it, so
 * it keeps showing what it was (BR-PLAN-35). Every other block and field passes through untouched — malformed entries
 * too. Running it again changes nothing new.
 */
export function stampDeletedItem(blocks: unknown, ref: ItemRef, stamp: { name: string; color?: string | null; icon?: string | null }): { blocks: unknown[]; stamped: number } {
  const fields = STAMP_FIELDS[ref.kind];
  let stamped = 0;
  const out = blocksOf(blocks).map(b => {
    if (!refersTo(b, ref)) return b;
    stamped++;
    return {
      ...(b as Record<string, unknown>),
      [fields.name]: stamp.name,
      ...(fields.color && stamp.color != null ? { [fields.color]: stamp.color } : {}),
      ...(fields.icon && stamp.icon !== undefined ? { [fields.icon]: stamp.icon } : {}),
    };
  });
  return { blocks: out, stamped };
}

/** Whether any of these (past) snapshots uses `ref` — "past timetables keep showing its name". */
export const usedIn = (ref: ItemRef, snapshots: { blocks: unknown }[]) => snapshots.some(s => blocksOf(s.blocks).some(b => refersTo(b, ref)));

/** The tasks in `blocks` that no longer exist, by name (the stamped one, else "A deleted task"), with how many times. */
export function deletedTasksIn(blocks: unknown, liveTaskIds: Set<string>): { name: string; count: number }[] {
  const counts = new Map<string, number>();
  for (const b of blocksOf(blocks)) {
    const r = b as Record<string, unknown> | null;
    const taskId = r && typeof r === 'object' ? r.taskId : null;
    if (typeof taskId !== 'string' || liveTaskIds.has(taskId)) continue;
    const name = typeof r!.taskName === 'string' && r!.taskName ? (r!.taskName as string) : 'A deleted task';
    counts.set(name, (counts.get(name) ?? 0) + 1);
  }
  return [...counts].map(([name, count]) => ({ name, count }));
}
