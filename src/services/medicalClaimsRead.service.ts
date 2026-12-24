import { and, asc, desc, eq, gte, inArray, isNotNull, isNull, gt, lte, ne, type SQL } from 'drizzle-orm';
import { db } from '../db/client.js';
import { medicalClaimHistory, medicalClaims, teachers } from '../db/schema.js';
import { parseList } from '../utils/jsonList.js';
import { isCurrentStaff, lastWorkingDayOf, malaysiaDate } from './staffAccess.service.js';
import { staffScopeFor, type StaffScope } from './performanceScope.service.js';
import { ownLimitOf, readSchoolLimit } from './medicalClaimLimits.service.js';
import { receiptsOf, type ListedReceipt } from './medicalClaimFiles.service.js';
import {
  approvalOf, leftOf, limitOf, periodFromKey, periodOf, statusOf, usedIn,
  type Approval, type ClaimStatus, type Period, type SchoolLimit,
} from './medicalClaims.logic.js';

// What the medical claim screens read (BR-MED-24; ADR 0059) — each reply names its columns, so nothing else leaves:
// HR's list and a person's claims (holders, on their staff scope) and the form's "what it approves". Claims are for HR
// only: the staff app reads none of this.

type ClaimRow = typeof medicalClaims.$inferSelect;
type Viewer = { id: string; role: string; teacherId?: string | null };

/** A claim as a holder sees it: its fields, who, the reference and the version an edit sends back. */
export interface HrClaim {
  id: string; visitDate: string; clinic: string; amountSen: number; approvedSen: number; approval: Approval;
  status: ClaimStatus; paidOn: string | null; note: string; periodKey: string | null; periodLabel: string | null;
  receipts: ListedReceipt[];
  teacherId: string; teacherName: string; paidReference: string | null; recordedByName: string; recordedAt: Date; version: number;
}

function hrClaimOf(c: ClaimRow, teacherName: string, receipts: ListedReceipt[], period: Period | null): HrClaim {
  const window = period ? periodOf(c.visitDate, period) : null;
  return {
    id: c.id, visitDate: c.visitDate, clinic: c.clinic, amountSen: c.amountSen, approvedSen: c.approvedSen,
    approval: approvalOf(c), status: statusOf(c), paidOn: c.paidOn, note: c.note,
    periodKey: window?.key ?? null, periodLabel: window?.label ?? null, receipts,
    teacherId: c.teacherId, teacherName, paidReference: c.paidReference, recordedByName: c.recordedByName, recordedAt: c.recordedAt,
    version: c.version,
  };
}

/** Newest visit first; ties by when recorded, then id, so the order never shifts. */
const NEWEST_FIRST = [desc(medicalClaims.visitDate), desc(medicalClaims.recordedAt), desc(medicalClaims.id)];

/** The current period's figures for one person (BR-MED-10): their limit, what's used and what's left. */
export interface PeriodFigures { period: Period; key: string; label: string; limitSen: number; usedSen: number; leftSen: number }

function figuresOf(school: SchoolLimit, own: number | null, claims: readonly ClaimRow[], day: string): PeriodFigures {
  const window = periodOf(day, school.period);
  const limitSen = limitOf(school, own);
  const usedSen = usedIn(claims.filter(c => c.visitDate >= window.from && c.visitDate <= window.to));
  return { period: school.period, key: window.key, label: window.label, limitSen, usedSen, leftSen: leftOf(limitSen, usedSen) };
}

/** A staff member's record → Medical claims: the period's figures, their own limit, and every claim (BR-MED-24). */
export async function personMedicalClaims(teacherId: string, now = new Date()) {
  const [person] = await db.select({ id: teachers.id, name: teachers.name, createdAt: teachers.createdAt, resignedAt: teachers.resignedAt })
    .from(teachers).where(eq(teachers.id, teacherId));
  if (!person) return null;
  const [school, own, claims] = await Promise.all([
    readSchoolLimit(), ownLimitOf(teacherId),
    db.select().from(medicalClaims).where(eq(medicalClaims.teacherId, teacherId)).orderBy(...NEWEST_FIRST),
  ]);
  const receipts = await receiptsOf(claims.map(c => c.id));
  const rows = claims.map(c => hrClaimOf(c, person.name, receipts.get(c.id) ?? [], school?.period ?? null));
  return {
    teacher: { id: person.id, name: person.name, joinDate: malaysiaDate(person.createdAt), lastWorkingDay: lastWorkingDayOf(person.resignedAt) },
    schoolLimit: school,
    ownLimitSen: own,
    current: school ? figuresOf(school, own, claims, malaysiaDate(now)) : null,
    /** Every claim still to pay, whatever its period: what HR owes this person. */
    toPaySen: rows.filter(r => r.status === 'TO_PAY').reduce((s, r) => s + r.approvedSen, 0),
    claims: rows,
  };
}

/**
 * The person's own Medical benefit card (ADR 0065): their limit (own if HR set one, else the school's) for the current
 * period, what's used and what's left — totals only, never a claim, date or clinic. null when the school has no limit.
 * Self only (ownTeacher on the route).
 */
export async function myMedicalBenefit(teacherId: string, now = new Date()) {
  const [school, own, claims] = await Promise.all([
    readSchoolLimit(), ownLimitOf(teacherId),
    db.select({ visitDate: medicalClaims.visitDate, approvedSen: medicalClaims.approvedSen })
      .from(medicalClaims).where(eq(medicalClaims.teacherId, teacherId)),
  ]);
  if (!school) return null;
  const window = periodOf(malaysiaDate(now), school.period);
  const limitSen = limitOf(school, own);
  const usedSen = usedIn(claims.filter(c => c.visitDate >= window.from && c.visitDate <= window.to));
  return { period: school.period, label: window.label, from: window.from, to: window.to, limitSen, usedSen, leftSen: leftOf(limitSen, usedSen) };
}

/**
 * The record form's "what it approves" (UC-MED-3 step 2), for the visit date's period: the limit, what other claims there
 * have used, and what's left. `exceptClaimId` = the claim being edited, which doesn't count against itself. The save works
 * it out again under the lock; this is only what the form shows.
 */
export async function claimRoom(teacherId: string, visitDate: string, exceptClaimId: string | null) {
  const school = await readSchoolLimit();
  if (!school) return { setUp: false as const };
  const window = periodOf(visitDate, school.period);
  const [own, others] = await Promise.all([
    ownLimitOf(teacherId),
    db.select({ approvedSen: medicalClaims.approvedSen }).from(medicalClaims).where(and(
      eq(medicalClaims.teacherId, teacherId), gte(medicalClaims.visitDate, window.from), lte(medicalClaims.visitDate, window.to),
      exceptClaimId ? ne(medicalClaims.id, exceptClaimId) : undefined,
    )),
  ]);
  const limitSen = limitOf(school, own);
  const usedSen = usedIn(others);
  return { setUp: true as const, label: window.label, limitSen, usedSen, leftSen: leftOf(limitSen, usedSen) };
}

/** The staff a holder may record claims for and filter by (their HR staff scope), leavers marked (BR-MED-29). */
export async function claimStaffOptions(viewer: Viewer, now = new Date()) {
  const scope = await staffScopeFor(viewer);
  const [rows, claimed] = await Promise.all([
    db.select({
      id: teachers.id, name: teachers.name, branchIds: teachers.branchIds, isActive: teachers.isActive,
      createdAt: teachers.createdAt, resignedAt: teachers.resignedAt,
    }).from(teachers).where(scopeWhere(scope, teachers.id)).orderBy(asc(teachers.name)),
    // Who has a claim at all — the list's Staff filter offers leavers only when they do.
    db.selectDistinct({ teacherId: medicalClaims.teacherId }).from(medicalClaims).where(scopeWhere(scope, medicalClaims.teacherId)),
  ]);
  const hasClaims = new Set(claimed.map(c => c.teacherId));
  return rows.map(t => ({
    id: t.id, name: t.name, branchIds: parseList(t.branchIds), current: isCurrentStaff(t, now),
    joinDate: malaysiaDate(t.createdAt), lastWorkingDay: lastWorkingDayOf(t.resignedAt), hasClaims: hasClaims.has(t.id),
  }));
}

/** Nothing matches an empty team (never "no filter"). */
function scopeWhere(scope: StaffScope, column: typeof teachers.id | typeof medicalClaims.teacherId): SQL | undefined {
  if (scope.all) return undefined;
  return scope.teacherIds.size ? inArray(column, [...scope.teacherIds]) : eq(column, '');
}

export const LIST_STATUSES = ['TO_PAY', 'PAID', 'NOTHING_TO_PAY', 'ALL'] as const;
export type ListStatus = typeof LIST_STATUSES[number];

export interface ListFilters { status: ListStatus; period: string | null; branchId: string | null; teacherIds: string[] }

function statusWhere(status: ListStatus): SQL | undefined {
  if (status === 'TO_PAY') return and(gt(medicalClaims.approvedSen, 0), isNull(medicalClaims.paidOn));
  if (status === 'PAID') return isNotNull(medicalClaims.paidOn);
  if (status === 'NOTHING_TO_PAY') return eq(medicalClaims.approvedSen, 0);
  return undefined;
}

/**
 * HR → Medical Claims (BR-MED-24): the claims of the staff the holder can see, by status (To pay by default), period of
 * visit, branch and staff member, with the totals of what's shown. A filter it can't use (a period of another kind, a
 * person outside their scope) is dropped, never refused, and the reply says which filters it applied.
 */
export async function listMedicalClaims(viewer: Viewer, f: ListFilters) {
  const [scope, school] = await Promise.all([staffScopeFor(viewer), readSchoolLimit()]);
  const window = f.period && school ? periodFromKey(f.period, school.period) : null;
  // Each picked person must be one the holder may see (BR-MED-21); the others are dropped, and `applied` says which stayed.
  const seeable = f.teacherIds.filter(id => scope.all || scope.teacherIds.has(id));
  const teacherIds = seeable.length
    ? (await db.select({ id: teachers.id }).from(teachers).where(inArray(teachers.id, seeable))).map(t => t.id)
    : [];
  const inScope = scopeWhere(scope, medicalClaims.teacherId);
  const [rows, visitDays] = await Promise.all([
    db.select({ claim: medicalClaims, teacherName: teachers.name, branchIds: teachers.branchIds })
      .from(medicalClaims).innerJoin(teachers, eq(teachers.id, medicalClaims.teacherId))
      .where(and(
        inScope, statusWhere(f.status),
        window ? and(gte(medicalClaims.visitDate, window.from), lte(medicalClaims.visitDate, window.to)) : undefined,
        teacherIds.length ? inArray(medicalClaims.teacherId, teacherIds) : undefined,
      ))
      .orderBy(...NEWEST_FIRST),
    db.selectDistinct({ visitDate: medicalClaims.visitDate }).from(medicalClaims).where(inScope),
  ]);
  const shown = f.branchId ? rows.filter(r => parseList(r.branchIds).includes(f.branchId!)) : rows;
  const receipts = await receiptsOf(shown.map(r => r.claim.id));
  const claims = shown.map(r => hrClaimOf(r.claim, r.teacherName, receipts.get(r.claim.id) ?? [], school?.period ?? null));
  const periods = school ? periodsOf(visitDays.map(v => v.visitDate), school.period) : [];
  return {
    limitSet: !!school,
    applied: { status: f.status, period: window?.key ?? null, branchId: f.branchId, teacherIds },
    periods,
    totals: {
      claimedSen: claims.reduce((s, c) => s + c.amountSen, 0),
      approvedSen: claims.reduce((s, c) => s + c.approvedSen, 0),
      toPaySen: claims.filter(c => c.status === 'TO_PAY').reduce((s, c) => s + c.approvedSen, 0),
    },
    claims,
  };
}

/** The periods that hold claims, newest first (the list's Period filter). */
function periodsOf(days: readonly string[], period: Period): { key: string; label: string }[] {
  const byKey = new Map<string, string>();
  for (const d of days) {
    const w = periodOf(d, period);
    byKey.set(w.key, w.label);
  }
  return [...byKey].sort((a, b) => (a[0] < b[0] ? 1 : -1)).map(([key, label]) => ({ key, label }));
}

/** One claim of this person, as a holder sees it — the reply to a save. */
export async function hrClaim(teacherId: string, claimId: string): Promise<HrClaim | null> {
  const [row] = await db.select({ claim: medicalClaims, teacherName: teachers.name })
    .from(medicalClaims).innerJoin(teachers, eq(teachers.id, medicalClaims.teacherId))
    .where(and(eq(medicalClaims.id, claimId), eq(medicalClaims.teacherId, teacherId)));
  if (!row) return null;
  const [school, receipts] = await Promise.all([readSchoolLimit(), receiptsOf([claimId])]);
  return hrClaimOf(row.claim, row.teacherName, receipts.get(claimId) ?? [], school?.period ?? null);
}

/** Whether this claim is the person's — before one of their receipts is served. */
export async function isClaimOf(teacherId: string, claimId: string): Promise<boolean> {
  const [row] = await db.select({ id: medicalClaims.id }).from(medicalClaims)
    .where(and(eq(medicalClaims.id, claimId), eq(medicalClaims.teacherId, teacherId)));
  return !!row;
}

/** A claim's history, newest first, for holders only (BR-MED-26): who by name, never an account id. */
export async function claimHistory(teacherId: string, claimId: string) {
  const rows = await db.select({
    kind: medicalClaimHistory.kind, at: medicalClaimHistory.at, byName: medicalClaimHistory.byName,
    before: medicalClaimHistory.before, after: medicalClaimHistory.after, reason: medicalClaimHistory.reason,
  }).from(medicalClaimHistory)
    .where(and(eq(medicalClaimHistory.claimId, claimId), eq(medicalClaimHistory.teacherId, teacherId)))
    .orderBy(desc(medicalClaimHistory.at), desc(medicalClaimHistory.id));
  return rows.map(r => ({ ...r, before: jsonOf(r.before), after: jsonOf(r.after) }));
}

/** A JSON column as an object: MariaDB (test, production) hands it back as text. */
function jsonOf(v: unknown): unknown {
  if (typeof v !== 'string') return v ?? null;
  try { return JSON.parse(v); } catch { return null; }
}
