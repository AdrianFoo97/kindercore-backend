import { randomUUID } from 'crypto';
import { eq, sql } from 'drizzle-orm';
import { db } from '../db/client.js';
import { lockedTransaction } from '../db/lockedTransaction.js';
import { medicalClaimHistory, medicalClaimLimits, medicalClaims, systemSettings, teachers } from '../db/schema.js';
import { MEDICAL_CLAIM_LIMIT_SETTING, limitProblem, type Period, type SchoolLimit } from './medicalClaims.logic.js';
import { nameOf } from './userNames.service.js';

// The medical claim limits (BR-MED-1 to 6; ADR 0059): the school's one limit and period (setting `medical_claim_limit`,
// written only here) and a person's own limit (MedicalClaimLimit). Each change writes its history line in the same
// transaction. Changing a limit never touches an approved amount already recorded (BR-MED-6).

export type Tx = Parameters<Parameters<typeof db.transaction>[0]>[0];
type Reader = Pick<Tx, 'select'>;

/** Who is acting, as history keeps it: the account and their name (never an email). */
export interface Actor { userId: string; name: string; teacherId: string | null }

/** The signed-in person as a medical-claim actor — one way for every controller that writes claims or limits. */
export async function medicalActorOf(user: { id: string; teacherId?: string | null }): Promise<Actor> {
  return { userId: user.id, name: (await nameOf(user.id, '')) || 'Unnamed account', teacherId: user.teacherId ?? null };
}

/** The school's limit as stored, or null when it isn't set up — or isn't readable, which counts as not set up (BR-MED-4). */
export function schoolLimitOf(raw: unknown): SchoolLimit | null {
  let value = raw;
  if (typeof value === 'string') { try { value = JSON.parse(value); } catch { return null; } }
  if (!value || typeof value !== 'object') return null;
  const { amountSen, period } = value as Record<string, unknown>;
  if (limitProblem({ amountSen, period })) return null;
  return { amountSen: amountSen as number, period: period as Period };
}

export async function readSchoolLimit(q: Reader = db): Promise<SchoolLimit | null> {
  const [row] = await q.select({ value: systemSettings.value }).from(systemSettings).where(eq(systemSettings.key, MEDICAL_CLAIM_LIMIT_SETTING));
  return schoolLimitOf(row?.value);
}

/** Settings → Medical claims: the limit (null = not set yet), and whether any claim is recorded (its "applies from now" line). */
export async function schoolLimitSetting(): Promise<{ limit: SchoolLimit | null; claimsRecorded: boolean }> {
  const [limit, [any]] = await Promise.all([readSchoolLimit(), db.select({ id: medicalClaims.id }).from(medicalClaims).limit(1)]);
  return { limit, claimsRecorded: !!any };
}

/** Saves the school's limit and its history line together; the input is already checked (limitProblem). */
export async function saveSchoolLimit(actor: Actor, next: SchoolLimit, now = new Date()): Promise<SchoolLimit> {
  return lockedTransaction(async tx => {
    // The row must be there to lock (a school that has never set it).
    await tx.insert(systemSettings).values({ id: randomUUID(), key: MEDICAL_CLAIM_LIMIT_SETTING, value: {}, updatedAt: now })
      .onDuplicateKeyUpdate({ set: { key: sql`${systemSettings.key}` } });
    const [row] = await tx.select({ value: systemSettings.value }).from(systemSettings)
      .where(eq(systemSettings.key, MEDICAL_CLAIM_LIMIT_SETTING)).for('update');
    const before = schoolLimitOf(row?.value);
    const saved: SchoolLimit = { amountSen: next.amountSen, period: next.period };
    await tx.update(systemSettings).set({ value: saved, updatedAt: now }).where(eq(systemSettings.key, MEDICAL_CLAIM_LIMIT_SETTING));
    if (before?.amountSen !== saved.amountSen || before?.period !== saved.period) {
      await tx.insert(medicalClaimHistory).values({
        id: randomUUID(), kind: 'SCHOOL_LIMIT', teacherId: null, claimId: null, before, after: saved, reason: null,
        byUserId: actor.userId, byName: actor.name, at: now,
      });
    }
    return saved;
  });
}

/** A person's own limit in sen, or null when the school's applies. */
export async function ownLimitOf(teacherId: string, q: Reader = db): Promise<number | null> {
  const [row] = await q.select({ amountSen: medicalClaimLimits.amountSen }).from(medicalClaimLimits).where(eq(medicalClaimLimits.teacherId, teacherId));
  return row?.amountSen ?? null;
}

/** The staff record's Edit (ADR 0061): the school's limit and the person's own — null when there's no such staff member. */
export async function limitsFor(teacherId: string): Promise<{ schoolLimit: SchoolLimit | null; ownLimitSen: number | null } | null> {
  const [person] = await db.select({ id: teachers.id }).from(teachers).where(eq(teachers.id, teacherId));
  if (!person) return null;
  const [schoolLimit, ownLimitSen] = await Promise.all([readSchoolLimit(), ownLimitOf(teacherId)]);
  return { schoolLimit, ownLimitSen };
}

/**
 * Sets (or with null, clears) a person's own limit inside the caller's `lockedTransaction` (ADR 0061: the staff record's
 * save). It takes their `Teacher` row FOR UPDATE first — the lock claims are saved under, so a claim saved at the same
 * moment uses one limit or the other, never half of each. An unchanged limit writes nothing (no empty history line).
 * False when there's no such staff member.
 */
export async function writeOwnLimit(tx: Tx, actor: Actor, teacherId: string, amountSen: number | null, now = new Date()): Promise<boolean> {
  const [person] = await tx.select({ id: teachers.id }).from(teachers).where(eq(teachers.id, teacherId)).for('update');
  if (!person) return false;
  const before = await ownLimitOf(teacherId, tx);
  if (before === amountSen) return true;
  if (amountSen === null) await tx.delete(medicalClaimLimits).where(eq(medicalClaimLimits.teacherId, teacherId));
  else {
    await tx.insert(medicalClaimLimits).values({ teacherId, amountSen, updatedAt: now })
      .onDuplicateKeyUpdate({ set: { amountSen, updatedAt: now } });
  }
  await tx.insert(medicalClaimHistory).values({
    id: randomUUID(), kind: 'OWN_LIMIT', teacherId, claimId: null,
    before: before === null ? null : { amountSen: before }, after: amountSen === null ? null : { amountSen }, reason: null,
    byUserId: actor.userId, byName: actor.name, at: now,
  });
  return true;
}
