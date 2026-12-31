import { randomUUID } from 'crypto';
import { and, asc, eq, inArray, sql } from 'drizzle-orm';
import { db } from '../db/client.js';
import { lockedTransaction } from '../db/lockedTransaction.js';
import { allowanceTypes, systemSettings, teacherAllowances, teacherQualificationTiers, teachers, trainingCompletions } from '../db/schema.js';
import {
  QUALIFICATION_TIERS_SETTING, REQUIRED_TRAINING_SETTING, recentSemesters, recordSemesterProblem, requiredTrainingOf,
  semesterOn, tiersOf, type Course, type RequiredTraining, type Semester, type Tier,
} from './payIncentives.logic.js';
import {
  appliesTo, checkedList, doneFor, listToSave, minOptionalFor, recordsDoneFor, trainingChangeRefusal, type SentList, type TrainingListAccess,
} from './externalTraining.logic.js';

// Pay incentives HR sets up: the external-training course list (setting `required_training`; ADR 0095) with each person's
// Done records (TrainingCompletion), and the qualification tiers (setting `qualification_tiers`) with each person's tier
// (TeacherQualificationTier). A tier sets the person's "Qualification Allowance" (TeacherAllowance, RM a month — what pay
// reads): picking a tier writes its amount, None removes it, and changing a tier's amount in Settings rewrites every
// holder's — each in the same transaction as the change. Without a tier, that allowance stays as HR typed it. The
// required training isn't part of pay: its allowance is still entered by hand (Training Completion Allowance).

export type Tx = Parameters<Parameters<typeof db.transaction>[0]>[0];
type Reader = Pick<Tx, 'select'>;

async function readSetting(key: string, q: Reader = db): Promise<unknown> {
  const [row] = await q.select({ value: systemSettings.value }).from(systemSettings).where(eq(systemSettings.key, key));
  return row?.value ?? null;
}

/** Inserts the setting's row if it's missing, then locks it — so two saves at once run one after the other. */
async function lockSetting(tx: Tx, key: string, now: Date): Promise<unknown> {
  await tx.insert(systemSettings).values({ id: randomUUID(), key, value: {}, updatedAt: now })
    .onDuplicateKeyUpdate({ set: { key: sql`${systemSettings.key}` } });
  const [row] = await tx.select({ value: systemSettings.value }).from(systemSettings).where(eq(systemSettings.key, key)).for('update');
  return row?.value ?? null;
}

/** The allowance type a tier sets — found by its name, as the start-up seed finds it. */
export const QUALIFICATION_ALLOWANCE = 'Qualification Allowance';
const MISSING_TYPE = 'The Qualification Allowance type is missing. Add it back in Settings → Payroll first.';

/** The name is reserved (no second type can take it), but an older database might have two: the oldest wins, always. */
async function qualificationTypeId(q: Reader = db): Promise<string | null> {
  const [row] = await q.select({ id: allowanceTypes.id }).from(allowanceTypes).where(eq(allowanceTypes.name, QUALIFICATION_ALLOWANCE))
    .orderBy(asc(allowanceTypes.createdAt), asc(allowanceTypes.id)).limit(1);
  return row?.id ?? null;
}

/** Sets a person's Qualification Allowance to a tier's amount; null (or RM 0) leaves no row — how "no allowance" is stored. */
async function writeQualificationAllowance(tx: Tx, teacherId: string, typeId: string, amountSen: number | null, now: Date): Promise<void> {
  await tx.delete(teacherAllowances).where(and(eq(teacherAllowances.teacherId, teacherId), eq(teacherAllowances.allowanceTypeId, typeId)));
  if (amountSen !== null && amountSen > 0) {
    await tx.insert(teacherAllowances).values({ id: randomUUID(), teacherId, allowanceTypeId: typeId, amount: amountSen / 100, updatedAt: now });
  }
}

/**
 * The Qualification Allowance type's id when this person's is set by their tier (they hold one), else null — then the
 * Salary section may change it as any other allowance.
 */
export async function tierSetAllowanceTypeId(teacherId: string, q: Reader = db): Promise<string | null> {
  const [held] = await q.select({ tierId: teacherQualificationTiers.tierId }).from(teacherQualificationTiers).where(eq(teacherQualificationTiers.teacherId, teacherId));
  return held ? qualificationTypeId(q) : null;
}

/** Whether a typed allowance-type name is the reserved one (trimmed, any case). */
export const isQualificationAllowanceName = (name: string): boolean => name.trim().toLowerCase() === QUALIFICATION_ALLOWANCE.toLowerCase();

/**
 * Locks the person's Teacher row: a tier change and an allowance save for the same person run one after the other, so
 * the allowance save always sees the tier as it is. Taken first in both.
 */
export async function lockTeacher(tx: Tx, teacherId: string): Promise<boolean> {
  const [row] = await tx.select({ id: teachers.id }).from(teachers).where(eq(teachers.id, teacherId)).for('update');
  return !!row;
}

/** Runs `work` with the tiers setting locked — e.g. the Qualification Allowance type's delete, so no tier is given meanwhile. */
export const withTiersLocked = <T>(work: (tx: Tx) => Promise<T>, now = new Date()): Promise<T> =>
  lockedTransaction(async tx => { await lockSetting(tx, QUALIFICATION_TIERS_SETTING, now); return work(tx); });

/** How many people hold a tier at all — the Qualification Allowance type can't be deleted or renamed while any do. */
export async function tierHolderCount(q: Reader = db): Promise<number> {
  const [row] = await q.select({ n: sql<number>`count(*)` }).from(teacherQualificationTiers);
  return Number(row?.n ?? 0);
}

export const readRequiredTraining = async (q: Reader = db): Promise<RequiredTraining> => requiredTrainingOf(await readSetting(REQUIRED_TRAINING_SETTING, q));
export const readTiers = async (q: Reader = db): Promise<Tier[]> => tiersOf(await readSetting(QUALIFICATION_TIERS_SETTING, q));

/** Settings: the tiers, and how many people hold each tier. The course list has its own read (GET /api/training/courses). */
export async function incentiveSettings(): Promise<{ tiers: Tier[]; holders: Record<string, number> }> {
  const [tiers, held] = await Promise.all([
    readTiers(),
    db.select({ tierId: teacherQualificationTiers.tierId, n: sql<number>`count(*)` }).from(teacherQualificationTiers).groupBy(teacherQualificationTiers.tierId),
  ]);
  const holders = Object.fromEntries(held.map(h => [h.tierId, Number(h.n)]));
  return { tiers, holders };
}

export type WriteRefusal = { status: number; message: string };

/**
 * Saves the course list as given, in its order, after checking each part against what the caller may change
 * (trainingChangeRefusal) — all under the setting's lock, so the check reads what's stored. A course sent with its id
 * keeps it (a rename keeps its Done records); a stored course left out is marked removed, never deleted, so its history
 * stays. Every course is stored with its frequency, positions and tick written out.
 */
export async function saveTrainingCourses(next: SentList, access: TrainingListAccess, now = new Date()): Promise<{ training: RequiredTraining } | WriteRefusal> {
  return lockedTransaction(async tx => {
    const before = requiredTrainingOf(await lockSetting(tx, REQUIRED_TRAINING_SETTING, now));
    const refusal = trainingChangeRefusal(before, next, access);
    if (refusal) return { status: 403, message: refusal };
    const checked = checkedList(listToSave(before, next, access));
    if ('problem' in checked) return { status: 400, message: checked.problem };
    const { list } = checked;
    const known = new Set(before.courses.map(c => c.id));
    const used = new Set<string>();
    const kept: Course[] = list.courses.map(c => {
      // An id it doesn't know, or one sent twice, gets a new one.
      const id = c.id && known.has(c.id) && !used.has(c.id) ? c.id : randomUUID();
      used.add(id);
      return {
        id, name: c.name.trim(), mandatory: c.mandatory, removed: false, frequency: c.frequency,
        positionIds: c.positionIds === 'ALL' ? 'ALL' : [...new Set(c.positionIds)], countsToAllowance: c.countsToAllowance,
      };
    });
    const removed = before.courses.filter(c => !used.has(c.id)).map(c => ({ ...c, removed: true }));
    const saved: RequiredTraining = { allowanceSen: list.allowanceSen, minOptional: list.minOptional, courses: [...kept, ...removed] };
    await tx.update(systemSettings).set({ value: saved, updatedAt: now }).where(eq(systemSettings.key, REQUIRED_TRAINING_SETTING));
    return { training: { ...saved, courses: kept } };
  });
}

export interface TierInput { id?: string; name: string; condition: string; amountSen: number }
export type TiersResult = { tiers: Tier[] } | { refusal: string };

/**
 * Saves the tiers in their order. A tier someone still has can't be removed — HR picks another one for them first. A
 * held tier whose amount changes rewrites its holders' Qualification Allowance in the same transaction.
 */
export async function saveTiers(next: TierInput[], now = new Date()): Promise<TiersResult> {
  return lockedTransaction(async tx => {
    const before = tiersOf(await lockSetting(tx, QUALIFICATION_TIERS_SETTING, now));
    const known = new Set(before.map(t => t.id));
    const tiers: Tier[] = next.map(t => ({
      id: t.id && known.has(t.id) ? t.id : randomUUID(), name: t.name.trim(), condition: t.condition.trim(), amountSen: t.amountSen,
    }));
    const keptIds = new Set(tiers.map(t => t.id));
    const gone = before.filter(t => !keptIds.has(t.id));
    if (gone.length > 0) {
      const inUse = await tx.select({ tierId: teacherQualificationTiers.tierId, n: sql<number>`count(*)` })
        .from(teacherQualificationTiers).where(inArray(teacherQualificationTiers.tierId, gone.map(t => t.id)))
        .groupBy(teacherQualificationTiers.tierId);
      const first = inUse[0];
      if (first) {
        const name = gone.find(t => t.id === first.tierId)?.name ?? 'That tier';
        const n = Number(first.n);
        return { refusal: `${name} is given to ${n === 1 ? '1 staff member' : `${n} staff members`}. Choose another tier on their staff record before removing it.` };
      }
    }
    const repriced = tiers.filter(t => before.some(b => b.id === t.id && b.amountSen !== t.amountSen));
    if (repriced.length > 0) {
      const holders = await tx.select({ teacherId: teacherQualificationTiers.teacherId, tierId: teacherQualificationTiers.tierId })
        .from(teacherQualificationTiers).where(inArray(teacherQualificationTiers.tierId, repriced.map(t => t.id)));
      if (holders.length > 0) {
        const typeId = await qualificationTypeId(tx);
        if (!typeId) return { refusal: MISSING_TYPE };
        for (const h of holders) {
          await writeQualificationAllowance(tx, h.teacherId, typeId, repriced.find(t => t.id === h.tierId)!.amountSen, now);
        }
      }
    }
    await tx.update(systemSettings).set({ value: { tiers }, updatedAt: now }).where(eq(systemSettings.key, QUALIFICATION_TIERS_SETTING));
    return { tiers };
  });
}

export interface PersonIncentives {
  semester: Semester;
  /** The semesters the record's picker offers: this one first, then the ones before it. */
  semesters: Semester[];
  allowanceSen: number;
  minOptional: number;
  /**
   * The courses counting toward the allowance for their position, in the list's order — and, as history (`removed`:
   * shown, never changed), counted ones removed or no longer for their position that are Done for the semester.
   */
  courses: PersonCourse[];
  completedCourseIds: string[];
  tiers: Tier[];
  tierId: string | null;
  /** Their Qualification Allowance now, in sen — null when they have none. */
  qualificationAllowanceSen: number | null;
}

/** A course as a person's record shows it (Grow my pay's card, the Salary section's ticks): the reply's shape since 1.268.0. */
export type PersonCourse = Pick<Course, 'id' | 'name' | 'mandatory' | 'removed'>;

/** The courses that count toward a person's allowance and can be ticked on their record: listed, counted, for their position. */
const allowanceCoursesFor = (training: RequiredTraining, positionId: string | null): Course[] =>
  training.courses.filter(c => !c.removed && c.countsToAllowance && appliesTo(c, positionId));

/**
 * One person's required training for the allowance (for a semester, this one by default) and their tier — null when
 * there's no such staff member. A course is Done by `doneFor` across its records (a yearly course done in either half of
 * the year, a once-only one done in that semester or before), so the card and the ticks read every record the same way.
 */
export async function personIncentives(teacherId: string, semester: Semester | null, now = new Date()): Promise<PersonIncentives | null> {
  const [person] = await db.select({ positionId: teachers.positionId }).from(teachers).where(eq(teachers.id, teacherId));
  if (!person) return null;
  const current = semesterOn(now);
  const chosen = semester ?? current;
  const [training, tiers, records, tierRow, typeId] = await Promise.all([
    readRequiredTraining(),
    readTiers(),
    db.select({ courseId: trainingCompletions.courseId, semester: trainingCompletions.semester }).from(trainingCompletions)
      .where(eq(trainingCompletions.teacherId, teacherId)),
    db.select({ tierId: teacherQualificationTiers.tierId }).from(teacherQualificationTiers).where(eq(teacherQualificationTiers.teacherId, teacherId)),
    qualificationTypeId(),
  ]);
  const allowanceRows = typeId
    ? await db.select({ amount: teacherAllowances.amount }).from(teacherAllowances)
      .where(and(eq(teacherAllowances.teacherId, teacherId), eq(teacherAllowances.allowanceTypeId, typeId)))
    : [];
  const live = new Set(allowanceCoursesFor(training, person.positionId).map(c => c.id));
  const shown = training.courses.flatMap(c => {
    if (!c.countsToAllowance) return [];
    const done = doneFor(chosen, c.frequency, records.filter(r => r.courseId === c.id));
    return live.has(c.id) || done ? [{ course: { id: c.id, name: c.name, mandatory: c.mandatory, removed: !live.has(c.id) }, done }] : [];
  });
  const tierId = tierRow[0]?.tierId ?? null;
  return {
    semester: chosen,
    semesters: recentSemesters(current),
    allowanceSen: training.allowanceSen,
    minOptional: minOptionalFor(training, person.positionId),
    courses: shown.map(s => s.course),
    completedCourseIds: shown.filter(s => s.done).map(s => s.course.id),
    tiers,
    tierId: tiers.some(t => t.id === tierId) ? tierId : null,
    qualificationAllowanceSen: allowanceRows.length > 0 ? Math.round(allowanceRows.reduce((sum, r) => sum + r.amount, 0) * 100) : null,
  };
}

const LIST_CHANGED: WriteRefusal = { status: 409, message: 'The course list has changed. Reload the page and try again.' };

/**
 * Sets which of a person's allowance courses are Done for a semester — as a diff (ADR 0095 §2): a course ticked that
 * isn't Done gets a record in that semester; a course unticked loses the records that make it Done for it (a yearly
 * course's in that year, a once-only course's up to it). Records that don't change are left as they are, with who
 * recorded them and how. A record older than the 5 semesters that can be recorded is never removed (409). Refuses a
 * course that isn't one of theirs (the list changed since the page opened) rather than dropping it. Takes the setting's
 * lock, then the person's.
 */
export async function saveCompletions(teacherId: string, semester: Semester, courseIds: string[], byUserId: string, now = new Date()): Promise<WriteRefusal | null> {
  return lockedTransaction(async tx => {
    const training = requiredTrainingOf(await lockSetting(tx, REQUIRED_TRAINING_SETTING, now));
    const [person] = await tx.select({ positionId: teachers.positionId }).from(teachers).where(eq(teachers.id, teacherId)).for('update');
    if (!person) return { status: 404, message: 'This staff member no longer exists.' };
    const theirs = allowanceCoursesFor(training, person.positionId);
    const wanted = new Set(courseIds);
    if ([...wanted].some(id => !theirs.some(c => c.id === id))) return LIST_CHANGED;
    if (theirs.length === 0) return null;
    const records = await tx.select({ courseId: trainingCompletions.courseId, semester: trainingCompletions.semester }).from(trainingCompletions)
      .where(and(eq(trainingCompletions.teacherId, teacherId), inArray(trainingCompletions.courseId, theirs.map(c => c.id))));
    const added: string[] = [];
    const removed: { courseId: string; semester: Semester }[] = [];
    for (const c of theirs) {
      const making = recordsDoneFor(semester, c.frequency, records.filter(r => r.courseId === c.id));
      if (wanted.has(c.id) && making.length === 0) added.push(c.id);
      if (!wanted.has(c.id)) removed.push(...making);
    }
    const current = semesterOn(now);
    const tooOld = removed.map(r => recordSemesterProblem(r.semester, current)).find(Boolean);
    if (tooOld) return { status: 409, message: tooOld };
    for (const r of removed) {
      await tx.delete(trainingCompletions).where(and(
        eq(trainingCompletions.teacherId, teacherId), eq(trainingCompletions.courseId, r.courseId), eq(trainingCompletions.semester, r.semester),
      ));
    }
    if (added.length > 0) {
      await tx.insert(trainingCompletions).values(added.map(courseId => ({ teacherId, courseId, semester, recordedBy: byUserId, recordedAt: now })));
    }
    return null;
  });
}

/**
 * Gives a person a tier, or none (null), and sets their Qualification Allowance to match in the same transaction: the
 * tier's amount, or no allowance for None. Picking None for someone who had no tier changes nothing (a Qualification
 * Allowance HR typed by hand stays). Refuses a tier that's no longer listed.
 */
export async function saveTier(teacherId: string, tierId: string | null, byUserId: string, now = new Date()): Promise<WriteRefusal | null> {
  return lockedTransaction(async tx => {
    if (!await lockTeacher(tx, teacherId)) return { status: 404, message: 'This staff member no longer exists.' };
    const tiers = tiersOf(await lockSetting(tx, QUALIFICATION_TIERS_SETTING, now));
    const [held] = await tx.select({ tierId: teacherQualificationTiers.tierId }).from(teacherQualificationTiers)
      .where(eq(teacherQualificationTiers.teacherId, teacherId)).for('update');
    const typeId = await qualificationTypeId(tx);
    if (tierId === null) {
      if (!held) return null;
      await tx.delete(teacherQualificationTiers).where(eq(teacherQualificationTiers.teacherId, teacherId));
      if (typeId) await writeQualificationAllowance(tx, teacherId, typeId, null, now);
      return null;
    }
    const tier = tiers.find(t => t.id === tierId);
    if (!tier) return { status: 409, message: 'That tier has been removed. Reload the page and choose again.' };
    if (!typeId) return { status: 409, message: MISSING_TYPE };
    await writeQualificationAllowance(tx, teacherId, typeId, tier.amountSen, now);
    await tx.insert(teacherQualificationTiers).values({ teacherId, tierId, updatedBy: byUserId, updatedAt: now })
      .onDuplicateKeyUpdate({ set: { tierId, updatedBy: byUserId, updatedAt: now } });
    return null;
  });
}
