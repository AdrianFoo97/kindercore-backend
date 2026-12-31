import {
  countedOptional, ownIncentiveRefusal, requiredTrainingProblem, semesterIndex,
  type Course, type CoursePositions, type Frequency, type RequiredTraining, type Semester,
} from './payIncentives.logic.js';

// External training (external-training.md; ADR 0095): the one course list (the `required_training` setting) with each
// course's positions, how often it's needed and whether it counts toward the training allowance. Pure — when a course is
// Done for a semester, how many optional courses a person needs, and which parts of the list a caller may change.

/** Who may change which part of the list (ADR 0095 §5): the courses need the list function, the allowance needs pay. */
export interface TrainingListAccess { manageList: boolean; seePay: boolean }

export const NO_PAY_REFUSAL = 'Pay isn’t part of your access.';
export const NO_LIST_REFUSAL = 'Changing the training list isn’t part of your access.';

/** A Done record: the semester the course was done in (a tick's semester, or a proof's date attended). */
export interface DoneRecord { semester: Semester }

/**
 * The records that make a course Done for `semester` (BR-TRN-20): Once a semester — done in that semester; Once a year —
 * done in either half of its calendar year; Once only — done in it or any earlier semester. The course's frequency as it
 * is now decides, so a frequency change re-reads the records and moves none (BR-TRN-8).
 */
export function recordsDoneFor<R extends DoneRecord>(semester: Semester, frequency: Frequency, records: R[]): R[] {
  const at = semesterIndex(semester);
  if (at === null) return [];
  return records.filter(r => {
    const when = semesterIndex(r.semester);
    if (when === null) return false;
    if (frequency === 'SEMESTER') return when === at;
    if (frequency === 'YEAR') return Math.floor(when / 2) === Math.floor(at / 2);
    return when <= at;
  });
}

/** The latest of the records making a course Done — the one the staff record shows: its semester, then when it was made. */
export function latestRecord<R extends DoneRecord & { recordedAt: Date }>(making: R[]): R | null {
  return making.reduce<R | null>((best, r) => {
    if (!best) return r;
    const by = semesterIndex(r.semester)! - semesterIndex(best.semester)!;
    return by > 0 || (by === 0 && r.recordedAt > best.recordedAt) ? r : best;
  }, null);
}

/** The courses Done for `semester` by a person's records — removed ones and ones no longer for their position included. */
export function doneCourseIdsFor(semester: Semester, courses: { id: string; frequency: Frequency }[], records: (DoneRecord & { courseId: string })[]): string[] {
  return courses.filter(c => recordsDoneFor(semester, c.frequency, records.filter(r => r.courseId === c.id)).length > 0).map(c => c.id);
}

/** Do two lists hold the same ids, in any order? */
export const sameIds = (a: string[], b: string[]): boolean => {
  const set = new Set(a);
  return set.size === new Set(b).size && b.every(id => set.has(id));
};

/** Whether a course is Done for `semester` — the one rule behind every screen and the allowance. */
export const doneFor = (semester: Semester, frequency: Frequency, records: DoneRecord[]): boolean =>
  recordsDoneFor(semester, frequency, records).length > 0;

/** Whether a course is for someone in this position (none set: only All positions courses). */
export const appliesTo = (course: Pick<Course, 'positionIds'>, positionId: string | null | undefined): boolean =>
  course.positionIds === 'ALL' || (!!positionId && course.positionIds.includes(positionId));

/**
 * The minimum of optional courses for one person (BR-TRN-22): the school's minimum, but never more than the counted
 * optional courses still listed for their position.
 */
export function minOptionalFor(training: RequiredTraining, positionId: string | null | undefined): number {
  return Math.min(training.minOptional, countedOptional(training.courses.filter(c => appliesTo(c, positionId))));
}

// ── Saving the list ────────────────────────────────────────────────────────────────────────────────────────────────

/** A course as a caller sends it: with its id when it's already listed. The tick only from someone with pay. */
export interface SentCourse {
  id?: string; name: string; mandatory: boolean; frequency: Frequency; positionIds: CoursePositions; countsToAllowance?: boolean;
}
/** The list as a caller sends it. Without pay: no amount, minimum or ticks. */
export interface SentList { allowanceSen?: unknown; minOptional?: unknown; courses: SentCourse[] }

const samePositions = (a: CoursePositions, b: CoursePositions): boolean => {
  if (a === 'ALL' || b === 'ALL') return a === b;
  const left = new Set(a);
  const right = new Set(b);
  return left.size === right.size && [...left].every(id => right.has(id));
};

/** The tick a sent course keeps when nobody sends one: a listed course its stored tick, a new course none (ADR 0095 §5). */
const storedTick = (stored: RequiredTraining, id: string | undefined): boolean =>
  stored.courses.find(c => c.id === id)?.countsToAllowance ?? false;

/**
 * Whether the save carries the allowance amount, the minimum or any course's tick — whatever the value: a caller without
 * pay leaves them out (even sending the stored value back would show they were read).
 */
function sendsPay(next: SentList): boolean {
  return next.allowanceSen !== undefined || next.minOptional !== undefined || next.courses.some(c => c.countsToAllowance !== undefined);
}

/** Whether the courses themselves differ from the listed ones: names, order, additions, removals, positions, how often, kind. */
function coursesChanged(stored: RequiredTraining, next: SentList): boolean {
  const listed = stored.courses.filter(c => !c.removed);
  if (listed.length !== next.courses.length) return true;
  return next.courses.some((c, i) => {
    const was = listed[i];
    return c.id !== was.id || c.name.trim() !== was.name || c.mandatory !== was.mandatory || c.frequency !== was.frequency
      || !samePositions(c.positionIds, was.positionIds);
  });
}

/** The words a save is refused with (403), or null when the caller may make every change in it (AC-TRN-2). */
export function trainingChangeRefusal(stored: RequiredTraining, next: SentList, access: TrainingListAccess): string | null {
  if (!access.seePay && sendsPay(next)) return NO_PAY_REFUSAL;
  if (!access.manageList && coursesChanged(stored, next)) return NO_LIST_REFUSAL;
  return null;
}

/** What's saved once the change is allowed: the parts the caller can't change, kept as stored. */
export interface ListToSave { allowanceSen: unknown; minOptional: unknown; courses: (SentCourse & { countsToAllowance: boolean })[] }

/**
 * The list to check and store. Without pay, the amount and ticks stay as stored and a new course doesn't count; the
 * minimum stays too, but never above the counted optional courses left (the keeper can't change it, so it can't block
 * them — ADR 0095 §1).
 */
export function listToSave(stored: RequiredTraining, next: SentList, access: TrainingListAccess): ListToSave {
  const courses = next.courses.map(c => ({
    ...c, countsToAllowance: access.seePay && c.countsToAllowance !== undefined ? c.countsToAllowance : storedTick(stored, c.id),
  }));
  if (access.seePay) return { allowanceSen: next.allowanceSen ?? stored.allowanceSen, minOptional: next.minOptional ?? stored.minOptional, courses };
  const counted = countedOptional(courses.map(c => ({ ...c, removed: false })));
  return { allowanceSen: stored.allowanceSen, minOptional: Math.min(stored.minOptional, counted), courses };
}

/** A list that passed requiredTrainingProblem: its amount and minimum are whole numbers. */
export type CheckedList = Omit<ListToSave, 'allowanceSen' | 'minOptional'> & { allowanceSen: number; minOptional: number };

/** The list, narrowed once it passes the checks — or why it doesn't. */
export function checkedList(list: ListToSave): { list: CheckedList } | { problem: string } {
  const problem = requiredTrainingProblem(list);
  // requiredTrainingProblem refuses an amount or minimum that isn't a whole number, so passing it is the narrowing.
  return problem ? { problem } : { list: list as CheckedList };
}

// ── Recording a person's training (ADR 0095 §5) ──────────────────────────────────────────────────────────────────

export const NO_RECORD_REFUSAL = 'Recording staff training isn’t part of your access.';

/** Why someone may not record a person's training: their own, no "Record staff training", or not in their team. */
export type TrainingRecordRefusal = 'own' | 'noFunction' | 'outsideTeam';

/** What the rule needs to know of the recorder. `inScope`: whether a person is in their staff scope (staffScopeFor). */
export interface TrainingRecorderActor { isAdmin: boolean; teacherId: string | null; holdsRecordFunction: boolean; inScope: (teacherId: string) => boolean }

/**
 * The one "who may record" rule: nobody records their own training, admins included; admins record anyone else's;
 * otherwise the HR module with "Record staff training", for the staff in their scope. It never needs pay (D3).
 */
export function trainingRecordRefusal(actor: TrainingRecorderActor, teacherId: string): TrainingRecordRefusal | null {
  if (ownIncentiveRefusal(actor.teacherId, teacherId)) return 'own';
  if (actor.isAdmin) return null;
  if (!actor.holdsRecordFunction) return 'noFunction';
  return actor.inScope(teacherId) ? null : 'outsideTeam';
}

/** The courses that can be recorded for a person: every listed course for their position, counted or not. */
export const recordableCoursesFor = (training: RequiredTraining, positionId: string | null): Course[] =>
  training.courses.filter(c => !c.removed && appliesTo(c, positionId));
