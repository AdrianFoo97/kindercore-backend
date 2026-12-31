import { randomUUID } from 'crypto';
import { and, asc, eq } from 'drizzle-orm';
import { db } from '../db/client.js';
import { lockedTransaction } from '../db/lockedTransaction.js';
import { annualBonusPublications } from '../db/schema.js';
import { livePools, tellEveryStaffMember, type LiveMonth, type PublishChoice } from './profitSharePublish.service.js';
import { annualBonusPublishedMessage } from './notifications.logic.js';
import { NOTICE_KINDS } from './noticeKinds.logic.js';
import { malaysiaDate } from './staffAccess.service.js';
import { nameOf } from './userNames.service.js';
import {
  POOL_PUBLISHED_BODY, PublishError, bonusPublishedText, chosenOf, publishRefusal, publishedMonths, publishedPerMonth, sameFigures, suggestionOf,
  toSen, unpublishProblem,
  type PublishFigures,
} from './profitSharePublish.logic.js';

// Publishing a month's annual bonus (Analysis → Annual Bonus), on its own since ADR 0090 (pay-pools.md BR-POOL-42 to 50):
// its own table, function ("Publish the annual bonus") and rules — the same as the team pool's (profitSharePublish.logic).
// The suggestion is the month's live result against the same expense target, with the bonus that result gives.
// Rows copied from the joint publishes at the split carry `copiedFromId` (annualBonusCarryOver.service).

async function rowsFor(year: number) {
  return db.select().from(annualBonusPublications).where(eq(annualBonusPublications.year, year)).orderBy(asc(annualBonusPublications.createdAt));
}

type Tx = Parameters<Parameters<typeof db.transaction>[0]>[0];

/** Whether the month's bonus is published now — its rows locked until the transaction ends, as the team pool's (ADR 0021). */
async function isPublishedLocked(tx: Tx, year: number, month: number): Promise<boolean> {
  const rows = await tx.select().from(annualBonusPublications)
    .where(and(eq(annualBonusPublications.year, year), eq(annualBonusPublications.month, month)))
    .orderBy(asc(annualBonusPublications.createdAt)).for('update');
  return publishedMonths(rows, year).has(month);
}

/**
 * One Annual bonus row per month whose bonus is published now, of this Malaysian calendar year (the staff Annual Bonus
 * page's window; ADR 0090, BR-NB-151 to 155), the latest calendar month first — the first is the board's, Past notices
 * takes the others. Worked out on read, never stored; only the month, never an amount, hit, reason or who.
 */
export async function bonusRowsFor(now = new Date()) {
  const year = Number(malaysiaDate(now).slice(0, 4));
  const rows = await db.select({
    id: annualBonusPublications.id, year: annualBonusPublications.year, month: annualBonusPublications.month,
    action: annualBonusPublications.action, createdAt: annualBonusPublications.createdAt,
  }).from(annualBonusPublications).where(eq(annualBonusPublications.year, year));
  return publishedPerMonth(rows, () => true).map(r => ({
    type: 'ANNUAL_BONUS' as const, id: r.id, title: bonusPublishedText(r.year, r.month, r.createdAt), body: POOL_PUBLISHED_BODY,
    at: r.createdAt, year: r.year, month: r.month,
    category: NOTICE_KINDS.ANNUAL_BONUS, pinned: false as const, waiting: false as const, seen: true as const,
  }));
}

/** The board's Annual bonus row: the latest month published now, or none. Never unread: the publish bell already tells everyone. */
export async function boardBonusFor(now = new Date()) {
  return (await bonusRowsFor(now)).slice(0, 1);
}

/** The month's suggestion: its live result, with the bonus that result gives, to the sen. */
const suggestionFor = (m: LiveMonth): PublishFigures => ({ hit: m.hit, amount: toSen(m.bonus) });

/** Every month's bonus state for the Annual Bonus page: live amount, whether it can be published, what's published, and the history. */
export async function bonusPublicationOverview(year: number) {
  const [rows, live] = await Promise.all([rowsFor(year), livePools(year)]);
  const published = publishedMonths(rows, year);
  return {
    year,
    months: live.map(m => {
      const p = published.get(m.monthIdx);
      return {
        monthIdx: m.monthIdx,
        finished: !m.isForecast,
        liveAmount: toSen(m.bonus),
        liveHit: m.hit,
        // What Hit would put in, even when the figures say missed — the panel prefills it when Finance picks Hit.
        suggestedIfHit: { amount: toSen(m.ifHitBonus) },
        published: p ? {
          amount: p.amount, hit: p.hit, publishedAt: p.publishedAt, byName: p.byName,
          reason: p.reason, suggested: p.suggested, overridden: p.overridden,
        } : null,
      };
    }),
    history: rows.map(r => {
      const suggested = suggestionOf(r);
      return {
        month: r.month, action: r.action, amount: r.amount === null ? null : Number(r.amount), hit: r.hit,
        reason: r.reason, byName: r.byName, at: r.createdAt,
        suggested, overridden: !!suggested && !sameFigures(chosenOf(r), suggested),
        // Copied from a joint publish at the split (ADR 0090), not published on this page.
        copied: r.copiedFromId !== null,
      };
    }).reverse(),
  };
}

/**
 * Publish a finished month's bonus with what Finance chose (ADR 0069, 0090): frozen with the suggestion beside it.
 * Refused as the team pool's publish is (publishRefusal), under the month's lock, so two at once run one after the other.
 * Staff get the bonus's own bell (BR-POOL-48), only after it's saved.
 */
export async function publishBonusMonth(year: number, month: number, choice: PublishChoice, by: { id: string; email: string }): Promise<void> {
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
    await tx.insert(annualBonusPublications).values({
      id: randomUUID(), year, month, action: 'PUBLISHED', amount: chosen.amount.toFixed(2), hit: chosen.hit,
      suggestedHit: suggestion.hit, suggestedAmount: suggestion.amount.toFixed(2), reason: choice.reason?.trim() || null,
      byUserId: by.id, byName, copiedFromId: null, createdAt: new Date(),
    });
  });
  await tellEveryStaffMember(teacherId => annualBonusPublishedMessage({ teacherId, year, month }), by.id);
}

/** Take a month's bonus back (with a reason) — staff stop seeing it until it's published again. Its team pool is left as it is. */
export async function unpublishBonusMonth(year: number, month: number, reason: string, by: { id: string; email: string }): Promise<void> {
  const byName = await nameOf(by.id, by.email);
  await lockedTransaction(async tx => {
    const problem = unpublishProblem(await isPublishedLocked(tx, year, month), reason);
    if (problem) throw new PublishError(problem);
    await tx.insert(annualBonusPublications).values({
      id: randomUUID(), year, month, action: 'UNPUBLISHED', amount: null, hit: null, reason: reason.trim(),
      byUserId: by.id, byName, copiedFromId: null, createdAt: new Date(),
    });
  });
}
