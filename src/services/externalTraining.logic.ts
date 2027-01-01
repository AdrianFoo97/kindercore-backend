import {
  countedOptional, ownIncentiveRefusal, requiredTrainingProblem, semesterIndex,
  type Course, type CoursePositions, type Frequency, type RequiredTraining, type Semester,
} from './payIncentives.logic.js';
import { malaysiaDate } from './staffAccess.service.js';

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

// ── Proofs (BR-TRN-13 to 19; ADR 0095 §3, §4) ───────────────────────────────────────────────────────────────────────

export const OWN_PROOFS_ONLY = 'You can only send proof of your own training.';
export const PROOF_NOTE_MAX = 500;
export const PROOF_REASON_MAX = 500;
export const NO_PROOF_FILE = 'Add a photo or PDF of your certificate.';
export const PROOF_DATE_FUTURE = 'The date attended can’t be in the future.';
export const PROOF_DATE_TOO_OLD = 'That date is too long ago for this course. Ask whoever records your training to tick it.';
export const PROOF_ALREADY_DONE = 'This course is already Done for that period.';
export const PROOF_ALREADY_WAITING = 'A proof of this course is already waiting for approval.';
export const PROOF_SENDER_LEFT = 'Proofs can’t be sent or withdrawn after your last working day.';
export const OWN_WITHDRAW_ONLY = 'You can only withdraw your own proof.';

/** The semester a Malaysian day ('YYYY-MM-DD') falls in. */
export const semesterOfDay = (day: string): Semester => `${day.slice(0, 4)}-S${Number(day.slice(5, 7)) <= 6 ? 1 : 2}`;

/** Whether two semesters are one period of a course: the same semester, the same year, or (once only) always. */
export function samePeriod(frequency: Frequency, a: Semester, b: Semester): boolean {
  if (frequency === 'ONCE') return true;
  const x = semesterIndex(a), y = semesterIndex(b);
  if (x === null || y === null) return false;
  return frequency === 'SEMESTER' ? x === y : Math.floor(x / 2) === Math.floor(y / 2);
}

/**
 * The days a proof may be dated (BR-TRN-15), oldest first, each semester from its first day to its last — or to today for
 * this one. Once a semester: the semester before and this one. Once a year: this year's semesters up to this one, and
 * last year's two during January–June. Once only: null — any day up to today. The one copy of these dates: the server's
 * check (proofDateProblem) and the screen's are built on it.
 */
export function sendWindow(frequency: Frequency, today: string): { semester: Semester; from: string; to: string }[] | null {
  if (frequency === 'ONCE') return null;
  const now = semesterIndex(semesterOfDay(today))!;
  const first = frequency === 'SEMESTER' ? now - 1 : now % 2 === 0 ? now - 2 : now - 1;
  const window: { semester: Semester; from: string; to: string }[] = [];
  for (let i = first; i <= now; i++) {
    const semester = semesterAtIndex(i);
    const days = semesterDays(semester);
    window.push({ semester, from: days.from, to: i === now ? today : days.to });
  }
  return window;
}

/** Why a proof can't be dated this day (BR-TRN-15): never in the future, and within the course's window (sendWindow). */
export function proofDateProblem(attendedOn: string, frequency: Frequency, today: string): string | null {
  if (attendedOn > today) return PROOF_DATE_FUTURE;
  const window = sendWindow(frequency, today);
  return window && !window.some(w => w.from <= attendedOn && attendedOn <= w.to) ? PROOF_DATE_TOO_OLD : null;
}

const semesterAtIndex = (i: number): Semester => `${Math.floor(i / 2)}-S${(i % 2) + 1}`;

/** A semester's first and last day: Jan – Jun, or Jul – Dec. */
export function semesterDays(semester: Semester): { from: string; to: string } {
  const year = semester.slice(0, 4);
  return semester.endsWith('S1') ? { from: `${year}-01-01`, to: `${year}-06-30` } : { from: `${year}-07-01`, to: `${year}-12-31` };
}

/** The last day of a course's period that holds this semester: the semester's, or the year's. Once only: none. */
export function periodEndOf(frequency: Frequency, semester: Semester): string | null {
  if (frequency === 'ONCE') return null;
  return frequency === 'YEAR' ? `${semester.slice(0, 4)}-12-31` : semesterDays(semester).to;
}

// ── The staff's own pages (ADR 0095 §8) ──────────────────────────────────────────────────────────────────────────────

export const OWN_TRAINING_ONLY = 'You can only open your own training here.';
export const NOT_ON_YOUR_LIST = 'This course isn’t on your list.';

export type StaffStatus = 'TO_DO' | 'WAITING' | 'NOT_APPROVED' | 'DONE' | 'NOT_DONE';
export interface StaffRecord extends DoneRecord { source: 'TICK' | 'PROOF'; attendedOn: string | null; recordedAt: Date }
export interface StaffProofFact extends DoneRecord { status: 'WAITING' | 'APPROVED' | 'REJECTED'; sentAt: Date; reason: string | null }
export interface StaffCourseStatus {
  status: StaffStatus;
  /** How it was done — never who: a proof's date attended, else the Malaysian day it was recorded. Only when DONE. */
  done: { source: 'TICK' | 'PROOF'; on: string } | null;
  /** Why the latest proof counting for the semester was rejected. Only when NOT_APPROVED. */
  reason: string | null;
  /** The semester of the newest waiting proof that counts for another period ("sent in July for June"), else null. */
  waitingFor: Semester | null;
}

/** The proofs that count for `semester`, newest sent first: the same test a tick uses to approve a waiting proof. */
export function proofsCountingFor<P extends StaffProofFact>(semester: Semester, frequency: Frequency, proofs: readonly P[]): P[] {
  return recordsDoneFor(semester, frequency, [...proofs]).sort((a, b) => b.sentAt.getTime() - a.sentAt.getTime());
}

/** Whether a course's period holding `semester` is over: another semester (once a semester, once only), another year (yearly). */
const periodOver = (frequency: Frequency, semester: Semester, current: Semester) =>
  frequency === 'YEAR' ? semester.slice(0, 4) !== current.slice(0, 4) : semester !== current;

/**
 * A course's status for semester S as staff see it (ADR 0095 §8; BR-TRN-18), the first that holds: Done; Waiting (a
 * waiting proof counts for S); Not done (history, or S's period is over); Not approved (the latest proof counting for S
 * was rejected); To do.
 */
export function staffCourseStatus(c: {
  semester: Semester; current: Semester; frequency: Frequency; removed: boolean; records: readonly StaffRecord[]; proofs: readonly StaffProofFact[];
}): StaffCourseStatus {
  const counting = proofsCountingFor(c.semester, c.frequency, c.proofs);
  const elsewhere = c.proofs.filter(p => p.status === 'WAITING' && !counting.includes(p)).sort((a, b) => b.sentAt.getTime() - a.sentAt.getTime());
  const plain = { done: null, reason: null, waitingFor: elsewhere[0]?.semester ?? null };
  const record = latestRecord(recordsDoneFor(c.semester, c.frequency, [...c.records]));
  if (record) return { ...plain, status: 'DONE', done: { source: record.source, on: record.attendedOn ?? malaysiaDate(record.recordedAt) } };
  if (counting.some(p => p.status === 'WAITING')) return { ...plain, status: 'WAITING' };
  if (c.removed || periodOver(c.frequency, c.semester, c.current)) return { ...plain, status: 'NOT_DONE' };
  if (counting[0]?.status === 'REJECTED') return { ...plain, status: 'NOT_APPROVED', reason: counting[0].reason };
  return { ...plain, status: 'TO_DO' };
}

export interface Counts { total: number; done: number; waiting: number; toDo: number }

/** The My training card's counts (BR-TRN-24; AC-TRN-4) over the live courses — history never counts. */
export function trainingSummary(courses: readonly { mandatory: boolean; removed: boolean; status: StaffStatus }[]): { mandatory: Counts; optional: Counts } {
  const count = (mandatory: boolean): Counts => {
    const mine = courses.filter(c => !c.removed && c.mandatory === mandatory);
    const done = mine.filter(c => c.status === 'DONE').length;
    const waiting = mine.filter(c => c.status === 'WAITING').length;
    return { total: mine.length, done, waiting, toDo: mine.length - done - waiting };
  };
  return { mandatory: count(true), optional: count(false) };
}
