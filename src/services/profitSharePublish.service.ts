import { randomUUID } from 'crypto';
import { and, asc, eq, inArray, isNotNull } from 'drizzle-orm';
import { db } from '../db/client.js';
import { lockedTransaction } from '../db/lockedTransaction.js';
import { profitSharePublications, users } from '../db/schema.js';
import { computeFinanceMonths } from './finance.service.js';
import { monthPool } from './poolMath.service.js';
import { poolSettings, quartersShownOn } from './payPools.service.js';
import { malaysiaDate } from './staffAccess.service.js';
import { NOTICE_KINDS } from './noticeKinds.logic.js';
import { notifyPeople } from './notifications.service.js';
import { profitSharePublishedMessage, type NotificationMessage } from './notifications.logic.js';
import { nameOf } from './userNames.service.js';
import {
  MONTHS_IN_YEAR, POOL_PUBLISHED_BODY, PublishError, chosenOf, poolPublicationRow, poolPublishedText, publishRefusal, publishedMonths, publishedPerMonth,
  quarterOf, sameFigures, suggestionOf, toSen, unpublishProblem,
  type PublishFigures, type PublishedMonth,
} from './profitSharePublish.logic.js';

// Publishing a month's team pool (Analysis → Profit Sharing). The annual bonus is published on its own since ADR 0090
// (annualBonusPublish.service); rows from before the split still hold a bonus, which this side never reads as state.
// The suggestion is worked out here, on the server, from the same pool maths as the reports. Finance picks hit or
// missed and may change the amount, with a reason (ADR 0069); what's published is checked here and frozen, the
// suggestion kept beside it.

async function rowsFor(year: number) {
  return (await db.select().from(profitSharePublications).where(eq(profitSharePublications.year, year))
    .orderBy(asc(profitSharePublications.createdAt))).map(poolPublicationRow);
}

type Tx = Parameters<Parameters<typeof db.transaction>[0]>[0];

/**
 * One month's rows, locked until the transaction ends ("lock the list, then insert"). On the (year, month) index under
 * REPEATABLE READ this locks the range even with no rows yet, so a second publish or take-back of the month waits — or,
 * if both got in first, one deadlocks and lockedTransaction runs it again, when it sees the other's row.
 */
const monthRowsLocked = async (tx: Tx, year: number, month: number) => (await tx.select().from(profitSharePublications)
  .where(and(eq(profitSharePublications.year, year), eq(profitSharePublications.month, month)))
  .orderBy(asc(profitSharePublications.createdAt)).for('update')).map(poolPublicationRow);

/** Whether the month is published now, under its lock. */
const isPublishedLocked = async (tx: Tx, year: number, month: number) => publishedMonths(await monthRowsLocked(tx, year, month), year).has(month);

/**
 * The notice board's team pool item (ADR 0075; BR-NB-118..125), worked out on read, never stored: the latest month of
 * the pool page's four quarters that is published now, as one row at its publish time (Latest until it ages out) — or none. Only the month:
 * never an amount, hit or missed, or a reason. Never unread: the publish bell already tells everyone.
 */
export async function boardPoolFor(now = new Date()) {
  return (await poolRowsFor(now)).slice(0, 1);
}

/**
 * One team pool row per month published now in the pool page's window, the latest calendar month first (BR-NB-136) —
 * the first is the board's (boardPoolFor), Past notices takes the others and the first once it ages out.
 */
export async function poolRowsFor(now = new Date()) {
  const quarters = quartersShownOn(malaysiaDate(now));
  const inWindow = (year: number, monthIdx: number) => quarters.some(q => q.year === year && q.quarterIdx === Math.floor(monthIdx / 3));
  const rows = await db.select({
    id: profitSharePublications.id, year: profitSharePublications.year, month: profitSharePublications.month,
    action: profitSharePublications.action, createdAt: profitSharePublications.createdAt,
  }).from(profitSharePublications).where(inArray(profitSharePublications.year, [...new Set(quarters.map(q => q.year))]));
  return publishedPerMonth(rows, inWindow).map(r => ({
    type: 'TEAM_POOL' as const, id: r.id, title: poolPublishedText(r.year, r.month, r.createdAt), body: POOL_PUBLISHED_BODY,
    at: r.createdAt, year: r.year, month: r.month, quarter: quarterOf(r.year, r.month),
    category: NOTICE_KINDS.TEAM_POOL, pinned: false as const, waiting: false as const, seen: true as const,
  }));
}

/** The team pool's published months of a year — what staff may see. */
export async function publishedMonthsOf(year: number): Promise<Map<number, PublishedMonth>> {
  return publishedMonths(await rowsFor(year), year);
}

/**
 * Each month's team pool and annual-bonus contribution as they stand now (from the live figures), and what each would
 * be if Finance picks Hit (`ifHitPool`, `ifHitBonus`: the month's revenue × the percentage). Not monthPool's
 * `projectedPool`: that is RM 0 whenever the month misses, so it can't say what Hit would put in on a missed month.
 */
export async function livePools(year: number) {
  const [{ months }, s] = await Promise.all([computeFinanceMonths(year), poolSettings()]);
  return Array.from({ length: MONTHS_IN_YEAR }, (_, mi) => {
    const pool = monthPool(mi, months[mi], s.expenseTarget, s.profitSharePct);
    const bonus = monthPool(mi, months[mi], s.expenseTarget, s.annualBonusPct);
    // Never below RM 0: a month with no (or negative) revenue puts nothing in even on Hit.
    const revenue = Math.max(0, pool.revenue);
    return { ...pool, bonus: bonus.pool, ifHitPool: revenue * s.profitSharePct, ifHitBonus: revenue * s.annualBonusPct };
  });
}

export type LiveMonth = Awaited<ReturnType<typeof livePools>>[number];

/** The month's suggestion: its live result, with the team pool that result gives, to the sen. */
const suggestionFor = (m: LiveMonth): PublishFigures => ({ hit: m.hit, amount: toSen(m.pool) });

/** Figures as the Profit Sharing page sends and shows them: the amount is the team pool. */
const asPool = (f: PublishFigures) => ({ hit: f.hit, pool: f.amount });

/** Every month's state for the Profit Sharing page: live pool, whether it can be published, what's published, and the history. */
export async function publicationOverview(year: number) {
  const [rows, live] = await Promise.all([rowsFor(year), livePools(year)]);
  const published = publishedMonths(rows, year);
  return {
    year,
    months: live.map(m => {
      const p = published.get(m.monthIdx);
      return {
        monthIdx: m.monthIdx,
        finished: !m.isForecast,
        livePool: toSen(m.pool),
        liveHit: m.hit,
        // What Hit would put in, even when the figures say missed — the panel prefills it when Finance picks Hit.
        suggestedIfHit: { pool: toSen(m.ifHitPool) },
        published: p ? {
          poolAmount: p.amount, hit: p.hit, publishedAt: p.publishedAt, byName: p.byName,
          reason: p.reason, suggested: asPool(p.suggested), overridden: p.overridden,
        } : null,
      };
    }),
    history: rows.map(r => {
      const suggested = suggestionOf(r);
      const bonus = jointBonusOf(r);
      return {
        month: r.month, action: r.action, poolAmount: numberOrNull(r.poolAmount), annualBonusAmount: bonus?.amount ?? null, hit: r.hit,
        reason: r.reason, byName: r.byName, at: r.createdAt,
        suggested: suggested && { ...asPool(suggested), ...(bonus ? { bonus: bonus.suggested } : {}) },
        overridden: !!suggested && (!sameFigures(chosenOf(r), suggested) || (!!bonus && toSen(bonus.amount) !== toSen(bonus.suggested))),
      };
    }).reverse(),
  };
}

const numberOrNull = (v: string | null) => (v === null ? null : Number(v));

/**
 * A publish from before the split also published that month's bonus (ADR 0090): its amount and suggestion (the amount
 * itself on a row from before ADR 0069), kept so the history reads as it happened. Null on every other row.
 */
function jointBonusOf(r: { action: string; annualBonusAmount: string | null; suggestedAnnualBonusAmount: string | null }) {
  if (r.action !== 'PUBLISHED' || r.annualBonusAmount === null) return null;
  const amount = Number(r.annualBonusAmount);
  return { amount, suggested: r.suggestedAnnualBonusAmount === null ? amount : Number(r.suggestedAnnualBonusAmount) };
}

/** What Finance publishes: the result and amount chosen, the suggestion their panel showed, and why they differ (if they do). */
export interface PublishChoice extends PublishFigures { reason?: string | null; seen: PublishFigures }

/**
 * Publish a finished month with what Finance chose (ADR 0069): freeze it with the suggestion beside it, then tell every
 * staff member. Refused when the month can't be published (409), what was chosen can't be (400), the suggestion moved
 * since the panel showed it (409 SUGGESTION_CHANGED), or it differs from the suggestion without a reason (400).
 * The checks and the write run under the month's lock (monthRowsLocked), so two publishes — or a publish and a take-back —
 * of one month at once run one after the other: the second sees the first's row. Staff are told only after it's saved.
 */
export async function publishMonth(year: number, month: number, choice: PublishChoice, by: { id: string; email: string }): Promise<void> {
  const chosen: PublishFigures = { hit: choice.hit, amount: choice.amount };
  // The live figures are read fresh for this request but outside the lock (they don't read this table, and are slow).
  const [live, byName] = await Promise.all([livePools(year), nameOf(by.id, by.email)]);
  const suggestion = suggestionFor(live[month]);
  await lockedTransaction(async tx => {
    const refused = publishRefusal({
      isPublished: await isPublishedLocked(tx, year, month), isForecast: live[month].isForecast,
      chosen, seen: choice.seen, suggestion, reason: choice.reason,
    });
    if (refused) throw refused;
    // No bonus on a team pool published after the split (ADR 0090).
    await tx.insert(profitSharePublications).values({
      id: randomUUID(), year, month, action: 'PUBLISHED',
      poolAmount: chosen.amount.toFixed(2), annualBonusAmount: null, hit: chosen.hit,
      suggestedHit: suggestion.hit, suggestedPoolAmount: suggestion.amount.toFixed(2), suggestedAnnualBonusAmount: null,
      reason: choice.reason?.trim() || null,
      byUserId: by.id, byName, createdAt: new Date(),
    });
  });
  await tellEveryStaffMember(teacherId => profitSharePublishedMessage({ teacherId, year, month }), by.id);
}

/** A publish's bell to every activated account with a staff record, each linking to their own page; muted ones are skipped by notifyPeople. */
export async function tellEveryStaffMember(message: (teacherId: string) => NotificationMessage, actorUserId: string): Promise<void> {
  const staff = await db.select({ id: users.id, teacherId: users.teacherId }).from(users)
    .where(and(eq(users.activated, true), isNotNull(users.teacherId)));
  for (const s of staff) await notifyPeople(message(s.teacherId!), [s.id], { actorUserId });
}

/** Take a published month back (with a reason) — staff stop seeing it until it's published again. Under the month's lock, as publishing. */
export async function unpublishMonth(year: number, month: number, reason: string, by: { id: string; email: string }): Promise<void> {
  const byName = await nameOf(by.id, by.email);
  await lockedTransaction(async tx => {
    const problem = unpublishProblem(await isPublishedLocked(tx, year, month), reason);
    if (problem) throw new PublishError(problem);
    await tx.insert(profitSharePublications).values({
      id: randomUUID(), year, month, action: 'UNPUBLISHED', poolAmount: null, annualBonusAmount: null, hit: null, reason: reason.trim(),
      byUserId: by.id, byName, createdAt: new Date(),
    });
  });
}
