import { nameKey } from './branches.logic.js';
import { malaysiaDate } from './staffAccess.service.js';

// A colleague's points request (ADR 0045; points-rewards.md §6.14): the rules on their own, no database.

/** The most a request's "what they saw" may say. */
export const REQUEST_NOTE_MAX = 500;

/** The Malaysian month a request is sent in ('YYYY-MM'): what its rule's limit counts by (BR-PTS-220). */
export const sentMonthOf = (at: Date): string => malaysiaDate(at).slice(0, 7);

/** A rule's request limit: 1 to 31 a month, or null for no limit (BR-PTS-223, Q39). */
export const REQUEST_LIMIT_MIN = 1;
export const REQUEST_LIMIT_MAX = 31;

export type RequestStatus = 'WAITING' | 'APPROVED' | 'DECLINED' | 'WITHDRAWN' | 'CLOSED';
/** The statuses that count towards a rule's limit: waiting, approved or declined; never withdrawn or closed (BR-PTS-222). */
export const COUNTED_STATUSES = ['WAITING', 'APPROVED', 'DECLINED'] as const satisfies readonly RequestStatus[];
/** Whether a request counts towards its rule's limit (COUNTED_STATUSES). */
export const countsTowardsLimit = (status: RequestStatus): boolean => (COUNTED_STATUSES as readonly RequestStatus[]).includes(status);

/**
 * A request for yourself: its requester is its receiver (ADR 0055). Staff records, never sign-in ids — a sign-in removed
 * and invited again gets a new id. The one test for it.
 */
export const isSelfRequest = (r: { requesterTeacherId: string; teacherId: string }): boolean => r.requesterTeacherId === r.teacherId;

/** The limit a request is counted against: the rule's own one for yourself, else the colleague one (BR-PTS-245). */
export const limitOf = (rule: { requestLimit: number | null; selfRequestLimit: number | null }, self: boolean): number | null =>
  self ? rule.selfRequestLimit : rule.requestLimit;

/** Whether one more may be sent: no limit, or fewer counted this month than the limit (BR-PTS-220, 224). */
export const underLimit = (limit: number | null, counted: number): boolean => limit == null || counted < limit;

const MONTHS = ['January', 'February', 'March', 'April', 'May', 'June', 'July', 'August', 'September', 'October', 'November', 'December'];
/** 'YYYY-MM' → its name, and the next month's: '2026-12' → ['December', 'January']. */
export function monthNames(month: string): [string, string] {
  const m = Number(month.slice(5, 7)) - 1;
  return [MONTHS[m] ?? month, MONTHS[(m + 1) % 12] ?? ''];
}

/** Who the limit words name for a request for yourself: "You’ve already nominated yourself under …" (ADR 0055). */
export const FOR_YOURSELF = 'yourself';

/**
 * The refusal at the limit, in the form's words (BR-PTS-225; "nominate" on screen, BR-PTS-256): `colleague` is their first
 * name, or FOR_YOURSELF. `used` is above the limit when it was lowered later (BR-PTS-224).
 */
export function limitReachedMessage(colleague: string, rule: string, limit: number, month: string, used = limit): string {
  const [now, next] = monthNames(month);
  if (limit > 1 && used > limit) {
    return `You’ve nominated ${colleague} under “${rule}” ${used} times in ${now}; this rule now allows ${limit}. You can nominate again in ${next}.`;
  }
  return limit === 1
    ? `You’ve already nominated ${colleague} under “${rule}” in ${now}. You can nominate again in ${next}.`
    : `You’ve nominated ${colleague} under “${rule}” ${limit} times in ${now}, the most this rule allows. You can nominate again in ${next}.`;
}

/** Why a colleague can't be picked: you may grant them yourself (BR-PTS-167), or nobody can decide (BR-PTS-169). */
export type PickBlock = 'canGrant' | 'noDecider';

export interface Colleague { teacherId: string; name: string; branch: string | null; position: string | null }

/**
 * Colleagues as the request form lists them (BR-PTS-166): by name only. Two current staff with the same name (ignoring
 * capitals and spaces) also show their branch, and their position when the branch is the same too. A to Z.
 */
export function colleagueLabels(people: readonly Colleague[]): { teacherId: string; name: string; branch?: string; position?: string }[] {
  const byName = new Map<string, Colleague[]>();
  for (const p of people) byName.set(nameKey(p.name), [...(byName.get(nameKey(p.name)) ?? []), p]);
  return [...people].sort((a, b) => a.name.localeCompare(b.name)).map(p => {
    const twins = byName.get(nameKey(p.name))!.filter(o => o !== p);
    if (!twins.length) return { teacherId: p.teacherId, name: p.name };
    const sameBranch = twins.some(o => (o.branch ?? '') === (p.branch ?? ''));
    return {
      teacherId: p.teacherId, name: p.name,
      ...(p.branch ? { branch: p.branch } : {}),
      ...(sameBranch && p.position ? { position: p.position } : {}),
    };
  });
}

// ── The received limit (ADR 0071; BR-PTS-286 to 294) ─────────────────────────
// How many times one person may be given a rule in a Malaysian month, however it happens; null = no limit. Counted from
// their grants under the rule dated that month, so a removed grant stops counting and a waiting nomination never does.

/** Over or at the limit, why: the limit and the count, for the reply. Null: one more may be given. */
export function receiveLimitProblem(limit: number | null, count: number): { limit: number; count: number } | null {
  return limit == null || count < limit ? null : { limit, count };
}

/** The first and last day of a 'YYYY-MM' month as the ledger stores dates, for counting a month's grants. */
export const monthDays = (month: string): [string, string] => [`${month}-01`, `${month}-31`];

/** Whether the refusal is for a direct grant or for approving a nomination: only the last sentence differs. */
export type ReceiveLimitFor = 'grant' | 'approve';

/**
 * For whoever grants or approves (BR-PTS-289, 291, 294 — they may see the count): `name` is the person's first name,
 * `month` 'YYYY-MM'. Lowered below what they already have, it says so (BR-PTS-293).
 */
export function receiveLimitMessage(name: string, rule: string, limit: number, count: number, month: string, by: ReceiveLimitFor): string {
  const [now, next] = monthNames(month);
  const times = count === 1 ? '1 time' : `${count} times`;
  const had = count > limit
    ? `${name} has received “${rule}” ${times} in ${now}; this rule now allows ${limit}.`
    : `${name} has received “${rule}” ${times} in ${now}, the most this rule allows.`;
  return `${had} ${by === 'approve' ? `You can approve it from 1 ${next}.` : `You can grant it again in ${next}.`}`;
}

/** For someone sending a nomination: never the count nor who gave them (BR-PTS-290). `name` null: for yourself. */
export function receiveFullMessage(name: string | null, rule: string, month: string): string {
  const [now] = monthNames(month);
  return `${name ?? 'You'} can’t receive “${rule}” again in ${now}.`;
}
