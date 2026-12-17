import { isCurrentStaff, lastWorkingDayOf } from './staffAccess.service.js';

// Points ledger rules (requirements/points-rewards.md; ADR 0037) — the one copy of what each kind of
// ledger row means, the amount limits, and how a balance is totalled.

/** Every kind of ledger row. Only `earned` is a grant; the rest only move the current balance (BR-PTS-9). */
export const LEDGER_KINDS = ['earned', 'redeemed', 'deducted', 'refunded', 'lapsed'] as const;
export type LedgerKind = typeof LEDGER_KINDS[number];

/** The most points one grant or deduction may move, either way (refused above this, never clamped). */
export const GRANT_MAX = 10_000;
/** An earning rule's amount: a positive grant template. */
export const RULE_MIN = 1;
export const RULE_MAX = 10_000;
/** A reward's cost in points. */
export const COST_MAX = 100_000;

/** A manual adjustment is a grant when it adds points and a deduction when it takes them (BR-PTS-35). */
export const kindForAdjustment = (amount: number): LedgerKind => (amount < 0 ? 'deducted' : 'earned');

/** A manual grant or deduction — the only rows HR may correct or remove (a redemption, refund or lapse never). */
export const isAdjustment = (kind: string): boolean => kind === 'earned' || kind === 'deducted';

/** The one kind that is a grant: the board, "earned this month", the lifetime total and "last grant" count only it. */
export const EARNED_KIND = 'earned' satisfies LedgerKind;

/** True for the rows that count as points earned — on the board, this month's and the lifetime total. */
export const isEarned = (kind: string): boolean => kind === EARNED_KIND;

export interface BalanceTotals { current: number; earnedThisMonth: number; lifetimeEarned: number }

/** Totals a person's ledger. `month` is the Malaysian month 'YYYY-MM'; rows carry Malaysian dates. */
export function totalBalance(rows: { kind: string; delta: number; date: string }[], month: string): BalanceTotals {
  let current = 0, earnedThisMonth = 0, lifetimeEarned = 0;
  for (const r of rows) {
    current += r.delta;
    if (!isEarned(r.kind)) continue;
    lifetimeEarned += r.delta;
    if (r.date.slice(0, 7) === month) earnedThisMonth += r.delta;
  }
  return { current, earnedThisMonth, lifetimeEarned };
}

/** The longest reason a correction, removal or cancellation may carry. */
export const REASON_MAX = 500;

/**
 * Each row's running balance worked out again after a grant is corrected or removed (BR-PTS-8): the ledger in order — by
 * date, then when the row was written — and only the rows whose stored figure is now wrong.
 */
export function replayBalances(
  rows: { id: string; delta: number; balanceAfter: number; date: string; createdAt: Date }[],
): { id: string; balanceAfter: number }[] {
  const ordered = [...rows].sort((a, b) => a.date.localeCompare(b.date) || a.createdAt.getTime() - b.createdAt.getTime());
  const changed: { id: string; balanceAfter: number }[] = [];
  let running = 0;
  for (const r of ordered) {
    running += r.delta;
    if (r.balanceAfter !== running) changed.push({ id: r.id, balanceAfter: running });
  }
  return changed;
}

/** What a corrected grant or deduction said before its first correction. */
export type FirstVersion = { delta: number; label: string };

/**
 * What each corrected row first said (BR-PTS-73), from its corrections oldest first: the first one's "before". A row
 * that says the same again now has nothing to show, so it isn't in the map.
 */
export function firstVersions(
  corrections: readonly { transactionId: string; oldDelta: number; oldLabel: string }[],
  rows: readonly { id: string; delta: number; label: string }[],
): Map<string, FirstVersion> {
  const first = new Map<string, FirstVersion>();
  for (const c of corrections) {
    if (!first.has(c.transactionId)) first.set(c.transactionId, { delta: c.oldDelta, label: c.oldLabel });
  }
  const out = new Map<string, FirstVersion>();
  for (const r of rows) {
    const was = first.get(r.id);
    if (was && (was.delta !== r.delta || was.label !== r.label)) out.set(r.id, was);
  }
  return out;
}

/** The largest RM value the column holds (DECIMAL(10,2)). No business cap is set (BR-PTS-26). */
export const RM_VALUE_MAX = 99_999_999.99;

/**
 * Whether `text` is an RM value the server keeps (BR-PTS-26): RM 0.00 or more, at most 2 decimals, digits and one point
 * only, up to RM_VALUE_MAX — so "15", "15.5" and "15.50" pass, "-1", "1,200", "RM15" and "1.234" don't.
 */
export function isRmValue(text: string): boolean {
  return /^\d+(\.\d{1,2})?$/.test(text) && Number(text) <= RM_VALUE_MAX;
}

/** One person as HR's staff points list reads them (B10). */
export interface StaffPointsPerson { teacherId: string; name: string; positionName: string | null; isActive: boolean; resignedAt: Date | null }
/** Their ledger, summed: the balance and what they earned this Malaysian month. */
export interface StaffPointsSums { balance: number; earnedThisMonth: number }
/** Their latest grant (never a deduction, redemption, refund or lapse): its Malaysian day and what it was for. */
export interface LastGrant { date: string; label: string }

/** Each person's latest grant from their grant rows on their latest grant day: the one written last that day. */
export function latestGrantByPerson(
  rows: { teacherId: string; date: string; label: string; createdAt: Date }[],
): Map<string, LastGrant> {
  const best = new Map<string, (typeof rows)[number]>();
  for (const r of rows) {
    const kept = best.get(r.teacherId);
    if (!kept || r.date > kept.date || (r.date === kept.date && r.createdAt.getTime() > kept.createdAt.getTime())) best.set(r.teacherId, r);
  }
  return new Map([...best].map(([id, r]) => [id, { date: r.date, label: r.label }]));
}
export interface StaffPointsRow {
  teacherId: string; name: string; positionName: string | null;
  balance: number; earnedThisMonth: number; lastGrant: LastGrant | null;
  /** Their Last Working Day (Malaysian date), when one is saved — a leaver's or a coming one. */
  lastWorkingDay: string | null;
  /** Not current staff: their Last Working Day has passed, or their record was removed. */
  hasLeft: boolean;
}

/**
 * HR's staff points list (B10): the people the reader may see, never the reader themselves, sorted by name — current
 * staff, or those who have left (`left`) — and how many have left, for the toggle. Someone with no ledger rows reads 0.
 */
export function pointsStaffRows(
  people: StaffPointsPerson[], sums: Map<string, StaffPointsSums>, lastGrants: Map<string, LastGrant>,
  opts: { inScope: (teacherId: string) => boolean; viewerTeacherId: string | null; left: boolean; now: Date },
): { staff: StaffPointsRow[]; leftCount: number } {
  const rows = people
    .filter(p => opts.inScope(p.teacherId) && p.teacherId !== opts.viewerTeacherId)
    .map((p): StaffPointsRow => {
      const s = sums.get(p.teacherId);
      return {
        teacherId: p.teacherId, name: p.name, positionName: p.positionName,
        balance: s?.balance ?? 0, earnedThisMonth: s?.earnedThisMonth ?? 0, lastGrant: lastGrants.get(p.teacherId) ?? null,
        lastWorkingDay: lastWorkingDayOf(p.resignedAt),
        hasLeft: !isCurrentStaff(p, opts.now),
      };
    });
  return {
    staff: rows.filter(r => r.hasLeft === opts.left).sort((a, b) => a.name.localeCompare(b.name)),
    leftCount: rows.filter(r => r.hasLeft).length,
  };
}
