import { eq } from 'drizzle-orm';
import { db } from '../db/client.js';
import { teachers, trainingCompletions, users } from '../db/schema.js';
import { recentSemesters, semesterOn, type Course, type Frequency, type Semester } from './payIncentives.logic.js';
import {
  doneFor, periodEndOf, proofsCountingFor, recordableCoursesFor, samePeriod, sendWindow, staffCourseStatus, trainingSummary,
  type Counts, type StaffCourseStatus,
} from './externalTraining.logic.js';
import { readRequiredTraining } from './payIncentives.service.js';
import { firstName } from './points.logic.js';
import { isCurrentStaff, malaysiaDate } from './staffAccess.service.js';
import { proofsWithFilesOf, type ProofFileView, type TrainingProof } from './trainingProofDecisions.service.js';

// The staff's own training pages (ADR 0095 §8; external-training.md BR-TRN-3, 15, 18, 24 to 27): the My training card and
// the list, and one course with its proofs and the days a proof may be dated. Read by the person only (the routes' gate).
// Never sent: pay, who recorded or decided (or when it was decided), the recorder's tooOld, how files are stored, the
// teacherId. Every rule comes from externalTraining.logic, shared with the recorder's read and the send's checks.

export interface StaffCourse extends StaffCourseStatus {
  id: string; name: string; mandatory: boolean; frequency: Frequency;
  /** History: no longer on their list. */
  removed: boolean;
}

export interface StaffTraining {
  firstName: string; semester: Semester; semesters: Semester[];
  /** Live, then history. */
  courses: StaffCourse[];
  /** Over the live courses only. */
  summary: { mandatory: Counts; optional: Counts };
}

export interface StaffProof {
  id: string; semester: Semester; attendedOn: string; sentAt: Date; status: TrainingProof['status']; note: string | null;
  /** Only when rejected. */
  reason: string | null;
  /** Whether it counts for the semester on screen (false: "Counts for …"). */
  countsForShown: boolean;
  files: Omit<ProofFileView, 'size'>[];
}

export interface SendSemester { semester: Semester; from: string; to: string; state: 'OPEN' | 'DONE' | 'WAITING'; countsForShown: boolean }

export interface StaffCoursePage {
  firstName: string; semester: Semester; semesters: Semester[];
  /** Send proof's latest date. */
  today: string;
  /** False after their last working day. */
  canSend: boolean;
  course: StaffCourse;
  /** The last day of the period on screen; once only: null. */
  periodEnd: string | null;
  /** Newest sent first: those counting for the semester, then any waiting one that doesn't. */
  proofs: StaffProof[];
  /** The days a proof may be dated, by semester; once only: null; history: none. */
  sendFor: SendSemester[] | null;
}

type Proofs = Awaited<ReturnType<typeof proofsWithFilesOf>>;

/** Everything both reads need about the person: null when there's no such staff member. */
async function factsOf(teacherId: string) {
  const [person] = await db.select({
    positionId: teachers.positionId, name: teachers.name, displayName: users.displayName, isActive: teachers.isActive, resignedAt: teachers.resignedAt,
  }).from(teachers).leftJoin(users, eq(users.teacherId, teachers.id)).where(eq(teachers.id, teacherId));
  if (!person) return null;
  const [training, records, proofs] = await Promise.all([
    readRequiredTraining(),
    db.select({
      courseId: trainingCompletions.courseId, semester: trainingCompletions.semester, source: trainingCompletions.source,
      attendedOn: trainingCompletions.attendedOn, recordedAt: trainingCompletions.recordedAt,
    }).from(trainingCompletions).where(eq(trainingCompletions.teacherId, teacherId)),
    proofsWithFilesOf(teacherId),
  ]);
  const live = new Set(recordableCoursesFor(training, person.positionId).map(c => c.id));
  return { person, training, records, proofs, live, firstName: firstName(person.displayName || person.name) };
}
type Facts = NonNullable<Awaited<ReturnType<typeof factsOf>>>;

function courseOf(f: Facts, c: Course, semester: Semester, current: Semester): StaffCourse {
  const removed = !f.live.has(c.id);
  const status = staffCourseStatus({
    semester, current, frequency: c.frequency, removed,
    records: f.records.filter(r => r.courseId === c.id), proofs: f.proofs.filter(p => p.courseId === c.id),
  });
  return { id: c.id, name: c.name, mandatory: c.mandatory, frequency: c.frequency, removed, ...status };
}

/**
 * The person's courses for a semester (this one by default): every listed course for their position, in the list's order,
 * then — as history — any other course on the list that is Done for it or has a waiting proof counting for it.
 */
export async function staffTrainingOf(teacherId: string, semester: Semester | null, now = new Date()): Promise<StaffTraining | null> {
  const f = await factsOf(teacherId);
  if (!f) return null;
  const current = semesterOn(now);
  const shown = semester ?? current;
  const all = f.training.courses.map(c => courseOf(f, c, shown, current));
  const live = all.filter(c => !c.removed);
  const history = all.filter(c => c.removed && (c.status === 'DONE' || c.status === 'WAITING'));
  return { firstName: f.firstName, semester: shown, semesters: recentSemesters(current), courses: [...live, ...history], summary: trainingSummary(live) };
}

/**
 * One of the person's courses for a semester: its status, its proofs and the days a proof may be dated. Null (404) when the
 * course isn't on the list, or isn't theirs (removed, or another position's) and has no record or proof of theirs.
 */
export async function staffCoursePageOf(
  teacherId: string, courseId: string, semester: Semester | null, now = new Date(),
): Promise<StaffCoursePage | 'NO_STAFF' | 'NOT_ON_LIST'> {
  const f = await factsOf(teacherId);
  if (!f) return 'NO_STAFF';
  const c = f.training.courses.find(x => x.id === courseId);
  const theirs = !!c && (f.live.has(c.id) || f.records.some(r => r.courseId === c.id) || f.proofs.some(p => p.courseId === c.id));
  if (!c || !theirs) return 'NOT_ON_LIST';
  const current = semesterOn(now);
  const shown = semester ?? current;
  const today = malaysiaDate(now);
  const course = courseOf(f, c, shown, current);
  const records = f.records.filter(r => r.courseId === c.id);
  const proofs = f.proofs.filter(p => p.courseId === c.id);
  return {
    firstName: f.firstName, semester: shown, semesters: recentSemesters(current), today, canSend: isCurrentStaff(f.person, now),
    course, periodEnd: periodEndOf(c.frequency, shown), proofs: shownProofs(proofs, c.frequency, shown),
    sendFor: course.removed ? [] : sendFor(c.frequency, today, shown, records, proofs),
  };
}

/** The proofs counting for the semester, newest first, then any waiting one that doesn't — without the decider. */
function shownProofs(proofs: Proofs, frequency: Frequency, semester: Semester): StaffProof[] {
  const counting = proofsCountingFor(semester, frequency, proofs);
  const others = proofs.filter(p => p.status === 'WAITING' && !counting.includes(p)).sort((a, b) => b.sentAt.getTime() - a.sentAt.getTime());
  return [...counting, ...others].map(p => ({
    id: p.id, semester: p.semester, attendedOn: p.attendedOn, sentAt: p.sentAt, status: p.status, note: p.note,
    reason: p.status === 'REJECTED' ? p.reason : null, countsForShown: counting.includes(p),
    files: p.files.map(({ id, kind, name }) => ({ id, kind, name })),
  }));
}

/** sendWindow with the send's own checks for each semester: Done for it (409), or a proof already waiting for its period. */
function sendFor(frequency: Frequency, today: string, shown: Semester, records: { semester: Semester }[], proofs: Proofs): SendSemester[] | null {
  const window = sendWindow(frequency, today);
  if (!window) return null;
  return window.map(w => ({
    ...w,
    state: doneFor(w.semester, frequency, records) ? 'DONE'
      : proofs.some(p => p.status === 'WAITING' && samePeriod(frequency, p.semester, w.semester)) ? 'WAITING' : 'OPEN',
    countsForShown: samePeriod(frequency, w.semester, shown),
  }));
}
