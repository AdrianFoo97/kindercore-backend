import { randomUUID } from 'crypto';
import { and, asc, eq, inArray, sql } from 'drizzle-orm';
import { db } from '../db/client.js';
import { lockedTransaction } from '../db/lockedTransaction.js';
import { allowanceTypes, systemSettings, teacherAllowances, teacherQualificationTiers, teachers, trainingCompletions } from '../db/schema.js';
import {
  QUALIFICATION_TIERS_SETTING, REQUIRED_TRAINING_SETTING, recentSemesters, requiredTrainingOf, semesterOn, tiersOf,
  type Course, type RequiredTraining, type Semester, type Tier,
} from './payIncentives.logic.js';

// Pay incentives HR sets up: the required-training list (setting `required_training`) with each person's completions per
// semester (TrainingCompletion), and the qualification tiers (setting `qualification_tiers`) with each person's tier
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

/** Settings: the courses still listed (removed ones stay stored, hidden), the tiers, and how many people hold each tier. */
export async function incentiveSettings(): Promise<{ training: RequiredTraining; tiers: Tier[]; holders: Record<string, number> }> {
  const [training, tiers, held] = await Promise.all([
    readRequiredTraining(),
    readTiers(),
    db.select({ tierId: teacherQualificationTiers.tierId, n: sql<number>`count(*)` }).from(teacherQualificationTiers).groupBy(teacherQualificationTiers.tierId),
  ]);
  const holders = Object.fromEntries(held.map(h => [h.tierId, Number(h.n)]));
  return { training: { ...training, courses: training.courses.filter(c => !c.removed) }, tiers, holders };
}

export interface CourseInput { id?: string; name: string; mandatory: boolean }

/**
 * Saves the list as given, in its order. A course sent with its id keeps it (a rename keeps its completions); a stored
 * course left out is marked removed, never deleted, so its history stays.
 */
export async function saveRequiredTraining(next: { allowanceSen: number; minOptional: number; courses: CourseInput[] }, now = new Date()): Promise<RequiredTraining> {
  return lockedTransaction(async tx => {
    const before = requiredTrainingOf(await lockSetting(tx, REQUIRED_TRAINING_SETTING, now));
    const known = new Set(before.courses.map(c => c.id));
    const kept: Course[] = next.courses.map(c => ({
      id: c.id && known.has(c.id) ? c.id : randomUUID(), name: c.name.trim(), mandatory: c.mandatory, removed: false,
    }));
    const keptIds = new Set(kept.map(c => c.id));
    const removed = before.courses.filter(c => !keptIds.has(c.id)).map(c => ({ ...c, removed: true }));
    const saved: RequiredTraining = { allowanceSen: next.allowanceSen, minOptional: next.minOptional, courses: [...kept, ...removed] };
    await tx.update(systemSettings).set({ value: saved, updatedAt: now }).where(eq(systemSettings.key, REQUIRED_TRAINING_SETTING));
    return { ...saved, courses: kept };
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
  /** The courses still listed, then removed ones done in this semester (history; shown, not changed). */
  courses: Course[];
  completedCourseIds: string[];
  tiers: Tier[];
  tierId: string | null;
  /** Their Qualification Allowance now, in sen — null when they have none. */
  qualificationAllowanceSen: number | null;
}

const exists = async (teacherId: string): Promise<boolean> =>
  (await db.select({ id: teachers.id }).from(teachers).where(eq(teachers.id, teacherId))).length > 0;

/** One person's training (for a semester, this one by default) and tier — null when there's no such staff member. */
export async function personIncentives(teacherId: string, semester: Semester | null, now = new Date()): Promise<PersonIncentives | null> {
  if (!await exists(teacherId)) return null;
  const current = semesterOn(now);
  const chosen = semester ?? current;
  const [training, tiers, done, tierRow, typeId] = await Promise.all([
    readRequiredTraining(),
    readTiers(),
    db.select({ courseId: trainingCompletions.courseId }).from(trainingCompletions)
      .where(and(eq(trainingCompletions.teacherId, teacherId), eq(trainingCompletions.semester, chosen))),
    db.select({ tierId: teacherQualificationTiers.tierId }).from(teacherQualificationTiers).where(eq(teacherQualificationTiers.teacherId, teacherId)),
    qualificationTypeId(),
  ]);
  const allowanceRows = typeId
    ? await db.select({ amount: teacherAllowances.amount }).from(teacherAllowances)
      .where(and(eq(teacherAllowances.teacherId, teacherId), eq(teacherAllowances.allowanceTypeId, typeId)))
    : [];
  const doneIds = new Set(done.map(d => d.courseId));
  const courses = training.courses.filter(c => !c.removed || doneIds.has(c.id));
  const tierId = tierRow[0]?.tierId ?? null;
  return {
    semester: chosen,
    semesters: recentSemesters(current),
    allowanceSen: training.allowanceSen,
    minOptional: training.minOptional,
    courses,
    completedCourseIds: courses.filter(c => doneIds.has(c.id)).map(c => c.id),
    tiers,
    tierId: tiers.some(t => t.id === tierId) ? tierId : null,
    qualificationAllowanceSen: allowanceRows.length > 0 ? Math.round(allowanceRows.reduce((sum, r) => sum + r.amount, 0) * 100) : null,
  };
}

export type WriteRefusal = { status: number; message: string };

/**
 * Sets which listed courses a person finished in a semester. Removed courses' records are left as they are. Refuses a
 * course that isn't listed (the list changed since the page opened) rather than dropping it.
 */
export async function saveCompletions(teacherId: string, semester: Semester, courseIds: string[], byUserId: string, now = new Date()): Promise<WriteRefusal | null> {
  if (!await exists(teacherId)) return { status: 404, message: 'This staff member no longer exists.' };
  return lockedTransaction(async tx => {
    const training = requiredTrainingOf(await lockSetting(tx, REQUIRED_TRAINING_SETTING, now));
    const listed = new Set(training.courses.filter(c => !c.removed).map(c => c.id));
    if (courseIds.some(id => !listed.has(id))) return { status: 409, message: 'The course list has changed. Reload the page and try again.' };
    const listedIds = [...listed];
    if (listedIds.length > 0) {
      await tx.delete(trainingCompletions).where(and(
        eq(trainingCompletions.teacherId, teacherId), eq(trainingCompletions.semester, semester), inArray(trainingCompletions.courseId, listedIds),
      ));
    }
    if (courseIds.length > 0) {
      await tx.insert(trainingCompletions).values([...new Set(courseIds)].map(courseId => ({ teacherId, courseId, semester, recordedBy: byUserId, recordedAt: now })));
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
