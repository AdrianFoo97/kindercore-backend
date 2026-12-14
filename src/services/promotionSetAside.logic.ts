// A promotion set-aside (promotion-set-aside.md; ADR 0032): money put aside each month for someone ready for the next
// position while there's no place. It's a list of entries that only grows; everything else — the balance, whether it's
// adding, which months are due — is worked out here by replaying them. Days are Malaysian 'YYYY-MM-DD', months 'YYYY-MM';
// callers pass `today`. Money is whole sen. Pure, unit-tested.

const DAY_MS = 24 * 60 * 60 * 1000;
/** A start can be booked this many months ahead, so a mistyped year is caught. */
const MAX_START_MONTHS_AHEAD = 12;

/** The words HR sees when an action is refused. */
export const SET_ASIDE_PROBLEMS = {
  reason: 'Write a reason.',
  month: 'Choose a month.',
  pastMonth: 'Choose this month or a later one.',
  tooFarAhead: 'Choose a month within the next year.',
  notAdding: 'Nothing is being added.',
  notPaused: 'It isn’t paused.',
  alreadyStopping: 'It’s already set to stop.',
  alreadyAdding: 'It’s already adding.',
  resumeInstead: 'It’s paused. Resume it instead.',
  noAmount: 'Enter an amount other than RM 0.',
  belowZero: 'That would take the balance below RM 0.',
} as const;

// ── Entries ──────────────────────────────────────────────────────────────────

/** What a start records, so later changes to the positions don't rewrite it. */
export interface StartedDetail {
  /** The first month to add. */
  month: string;
  fromPositionId: string; fromPositionName: string; fromLevel: number;
  targetPositionId: string; targetPositionName: string;
}

/** How a stretch ended, written once its last day of waiting has passed and never worked out again (ADR 0032). */
export interface EndedDetail {
  lastDay: string;
  why: 'POSITION' | 'LEFT';
  /** The position they moved to (why = POSITION). */
  positionId: string | null;
}

/** `day` is the Malaysian day the entry was made. */
export type SetAsideEntry = { seq: number; day: string } & (
  | { kind: 'STARTED'; detail: StartedDetail }
  /** From this month on: nothing is added (paused, stopped), or it is again (resumed). */
  | { kind: 'PAUSED' | 'RESUMED' | 'STOPPED'; detail: { month: string } }
  | { kind: 'ENDED'; detail: EndedDetail }
  | { kind: 'MONTH_ADDED'; addedMonth: string; amountSen: number }
  | { kind: 'CORRECTED'; amountSen: number }
);

/** One spell of waiting, from a start until HR stops it or the person changes position or leaves. Only the newest can be open. */
export interface Stretch extends StartedDetail {
  startedOn: string;
  changes: { kind: 'PAUSED' | 'RESUMED' | 'STOPPED'; month: string }[];
  ended: EndedDetail | null;
}

export interface SetAside {
  /** The last entry's number — a change must be made against the latest. */
  seq: number;
  balanceSen: number;
  addedMonths: ReadonlySet<string>;
  stretches: Stretch[];
}

/** The set-aside its entries add up to. */
export function replay(entries: SetAsideEntry[]): SetAside {
  const addedMonths = new Set<string>();
  const stretches: Stretch[] = [];
  let seq = 0, balanceSen = 0;
  for (const e of [...entries].sort((a, b) => a.seq - b.seq)) {
    seq = e.seq;
    if (e.kind === 'STARTED') stretches.push({ ...e.detail, startedOn: e.day, changes: [], ended: null });
    else if (e.kind === 'MONTH_ADDED') { addedMonths.add(e.addedMonth); balanceSen += e.amountSen; }
    else if (e.kind === 'CORRECTED') balanceSen += e.amountSen;
    else if (e.kind === 'ENDED') stretches[stretches.length - 1].ended = e.detail;
    else stretches[stretches.length - 1].changes.push({ kind: e.kind, month: e.detail.month });
  }
  return { seq, balanceSen, addedMonths, stretches };
}

/** The newest stretch. Every set-aside begins with a start, so there is one. */
const latest = (setAside: SetAside): Stretch => setAside.stretches[setAside.stretches.length - 1];

// ── Days and months ──────────────────────────────────────────────────────────

const MONTH = /^\d{4}-(0[1-9]|1[0-2])$/;
export const isMonth = (m: string): boolean => MONTH.test(m);
const MONTH_NAMES = ['January', 'February', 'March', 'April', 'May', 'June', 'July', 'August', 'September', 'October', 'November', 'December'];
export const monthOf = (day: string): string => day.slice(0, 7);

export function nextMonth(month: string): string {
  const [y, m] = month.split('-').map(Number);
  return m === 12 ? `${y + 1}-01` : `${month.slice(0, 5)}${String(m + 1).padStart(2, '0')}`;
}

export function daysInMonth(month: string): number {
  const [y, m] = month.split('-').map(Number);
  return new Date(Date.UTC(y, m, 0)).getUTCDate();
}

const monthNumber = (month: string): number => Number(month.slice(0, 4)) * 12 + Number(month.slice(5));

/** "October 2026". */
export function monthName(month: string): string {
  const [y, m] = month.split('-').map(Number);
  return `${MONTH_NAMES[m - 1]} ${y}`;
}

const dayBefore = (day: string): string => new Date(Date.parse(day) - DAY_MS).toISOString().slice(0, 10);

// ── How long someone waits ───────────────────────────────────────────────────

export interface PositionRecord { positionId: string; level: number; effectiveDay: string; createdAt: Date }

/** The newest career record effective by a day, if any. */
const recordOn = (records: PositionRecord[], day: string): PositionRecord | undefined =>
  records.filter(r => r.effectiveDay <= day)
    .sort((x, y) => y.effectiveDay.localeCompare(x.effectiveDay) || y.createdAt.getTime() - x.createdAt.getTime())[0];

/** The position and level in effect on a day: the newest career record effective by then, or `otherwise` (none yet). */
export function positionOn(records: PositionRecord[], day: string, otherwise: { positionId: string; level: number }): { positionId: string; level: number } {
  const { positionId, level } = recordOn(records, day) ?? otherwise;
  return { positionId, level };
}

type Waiting = Pick<Stretch, 'startedOn' | 'fromPositionId'>;

/**
 * The record that first put them in another position since the stretch began (BR-PSA-14), if any. Goes by the effective
 * date, not when it was entered — so a change entered late can be from before the stretch began.
 */
function positionChange(stretch: Waiting, records: PositionRecord[]): PositionRecord | undefined {
  const days = [stretch.startedOn, ...records.map(r => r.effectiveDay).filter(d => d > stretch.startedOn)].sort();
  return days.map(d => recordOn(records, d)).find(r => r && r.positionId !== stretch.fromPositionId);
}

/** How a stretch ends, by the dates as they stand now: the day before a change of position, or the last working day, whichever is first. Null = still waiting. */
export function endOf(stretch: Waiting, records: PositionRecord[], lastWorkingDay: string | null): EndedDetail | null {
  const change = positionChange(stretch, records);
  const changeEnd = change && dayBefore(change.effectiveDay);
  if (change && changeEnd && (!lastWorkingDay || changeEnd < lastWorkingDay)) return { lastDay: changeEnd, why: 'POSITION', positionId: change.positionId };
  return lastWorkingDay ? { lastDay: lastWorkingDay, why: 'LEFT', positionId: null } : null;
}

/** Whether the dates have moved since the newest stretch was closed — HR may need to restart or correct it. */
export function endMoved(setAside: SetAside, records: PositionRecord[], lastWorkingDay: string | null): boolean {
  const stretch = latest(setAside);
  return !!stretch.ended && endOf(stretch, records, lastWorkingDay)?.lastDay !== stretch.ended.lastDay;
}

/** Days of a month spent waiting. */
function daysWaited(month: string, lastDay: string | null): number {
  if (!lastDay || monthOf(lastDay) > month) return daysInMonth(month);
  return monthOf(lastDay) === month ? Number(lastDay.slice(8)) : 0;
}

// ── Months to add ────────────────────────────────────────────────────────────

export type AddingStatus = 'NOT_YET' | 'ADDING' | 'PAUSED' | 'STOPPED';

const STATUS_AFTER = { PAUSED: 'PAUSED', RESUMED: 'ADDING', STOPPED: 'STOPPED' } as const;

/** What a stretch is doing in a month, going by HR's changes. The newest change wins, from its month on. */
const statusIn = (stretch: Stretch, month: string): AddingStatus =>
  stretch.changes.reduce<AddingStatus>((status, c) => (c.month <= month ? STATUS_AFTER[c.kind] : status), month < stretch.month ? 'NOT_YET' : 'ADDING');

export interface MonthDue {
  month: string; days: number; daysInMonth: number;
  /** The day whose pay sets the amount: the month's last, or the last of waiting (BR-PSA-10). */
  payDay: string;
  stretch: Stretch;
}

/** Every month that's over, was waited through and isn't recorded yet, oldest first. A closed stretch's last month counts as over. */
function monthsDue(setAside: SetAside, today: string): MonthDue[] {
  return setAside.stretches.flatMap((stretch, i) => {
    const restarted = setAside.stretches[i + 1]?.month;
    const lastDay = stretch.ended?.lastDay ?? null;
    const isOver = (month: string) => month < monthOf(today) || (!!lastDay && month === monthOf(lastDay));
    const due: MonthDue[] = [];
    for (let month = stretch.month; isOver(month) && (!restarted || month < restarted); month = nextMonth(month)) {
      const days = daysWaited(month, lastDay);
      if (!days) break;
      if (setAside.addedMonths.has(month) || statusIn(stretch, month) !== 'ADDING') continue;
      due.push({ month, days, daysInMonth: daysInMonth(month), payDay: `${month}-${String(days).padStart(2, '0')}`, stretch });
    }
    return due;
  });
}

/**
 * Everything the app has to record by today: the months due, and the newest stretch's end once its last day of waiting has
 * passed. They go in together — the end fixes its part month.
 */
export function recordsDue(setAside: SetAside, records: PositionRecord[], lastWorkingDay: string | null, today: string): { months: MonthDue[]; ended: EndedDetail | null } {
  const newest = latest(setAside);
  const end = newest.ended ? null : endOf(newest, records, lastWorkingDay);
  const ended = end && today > end.lastDay ? end : null;
  const closed = ended ? { ...setAside, stretches: [...setAside.stretches.slice(0, -1), { ...newest, ended }] } : setAside;
  return { months: monthsDue(closed, today), ended };
}

// ── What HR may do ───────────────────────────────────────────────────────────

/** The month the newest stretch stops, by HR's newest Stop — it may be still to come. */
const stopMonth = (stretch: Stretch): string | undefined => stretch.changes.filter(c => c.kind === 'STOPPED').pop()?.month;

/** Stopped from its first month, so it never adds: HR's way to undo a start booked for the wrong month. */
function isCancelled(stretch: Stretch): boolean {
  const stops = stopMonth(stretch);
  return !!stops && stops <= stretch.month;
}

/** What it's doing this month — what people are shown. A start still to come doesn't count yet. */
export function statusNow(setAside: SetAside, today: string): AddingStatus {
  const current = setAside.stretches.filter(s => s.month <= monthOf(today)).pop();
  const newest = latest(setAside);
  if (!current) return newest.ended || isCancelled(newest) ? 'STOPPED' : 'NOT_YET';
  return current.ended ? 'STOPPED' : statusIn(current, monthOf(today));
}

/** Why adding can't start (again) from this month, or null. `setAside` is null for a first start. It restarts only once it has stopped. */
export function startProblem(setAside: SetAside | null, month: string, today: string): string | null {
  if (!isMonth(month)) return SET_ASIDE_PROBLEMS.month;
  const thisMonth = monthOf(today);
  if (month < thisMonth) return SET_ASIDE_PROBLEMS.pastMonth;
  if (monthNumber(month) - monthNumber(thisMonth) > MAX_START_MONTHS_AHEAD) return SET_ASIDE_PROBLEMS.tooFarAhead;
  if (!setAside) return null;
  const stretch = latest(setAside);
  const stops = stopMonth(stretch);
  if (!stretch.ended && !stops) return statusIn(stretch, thisMonth) === 'PAUSED' ? SET_ASIDE_PROBLEMS.resumeInstead : SET_ASIDE_PROBLEMS.alreadyAdding;
  if (!stretch.ended && stops && stops > thisMonth && !isCancelled(stretch)) return `It stops in ${monthName(stops)}. You can start it again then.`;
  const free = firstFreeMonth(setAside, thisMonth);
  return month < free ? `Choose ${monthName(free)} or later.` : null;
}

/** The first month from this one that nothing has added to, or still can — each month is recorded once, so a restart begins there. */
function firstFreeMonth(setAside: SetAside, thisMonth: string): string {
  const stretch = setAside.stretches.filter(s => !isCancelled(s)).pop();
  // After the month it ended in (BR-PSA-6), or from the month HR stopped it.
  const after = stretch?.ended ? nextMonth(monthOf(stretch.ended.lastDay)) : stretch && stopMonth(stretch);
  let free = after && after > thisMonth ? after : thisMonth;
  while (setAside.addedMonths.has(free)) free = nextMonth(free);
  return free;
}

/** Why it can't be paused, resumed or stopped from this month, or null (BR-PSA-13, 14). */
export function changeProblem(setAside: SetAside, change: { kind: 'PAUSED' | 'RESUMED' | 'STOPPED'; month: string; reason: string }, today: string): string | null {
  const stretch = latest(setAside);
  const stops = stopMonth(stretch);
  if (stretch.ended || (stops && stops <= monthOf(today))) return SET_ASIDE_PROBLEMS.notAdding;
  if (!isMonth(change.month)) return SET_ASIDE_PROBLEMS.month;
  if (change.month < monthOf(today)) return SET_ASIDE_PROBLEMS.pastMonth;
  if (change.month < stretch.month) return `Choose ${monthName(stretch.month)} or later.`;
  return statusProblem(stretch, change) ?? (change.reason.trim() ? null : SET_ASIDE_PROBLEMS.reason);
}

/** Why a change doesn't fit what it's doing in that month. Once a stop is booked, it can only be brought forward. */
function statusProblem(stretch: Stretch, change: { kind: 'PAUSED' | 'RESUMED' | 'STOPPED'; month: string }): string | null {
  const stops = stopMonth(stretch);
  if (stops && (change.kind !== 'STOPPED' || change.month >= stops)) return SET_ASIDE_PROBLEMS.alreadyStopping;
  const status = statusIn(stretch, change.month);
  if (change.kind === 'PAUSED' && status !== 'ADDING') return SET_ASIDE_PROBLEMS.notAdding;
  if (change.kind === 'RESUMED' && status !== 'PAUSED') return SET_ASIDE_PROBLEMS.notPaused;
  return null;
}

/** Why this correction (sen, plus or minus) can't be made, or null (BR-PSA-25, 26). */
export function correctionProblem(setAside: SetAside, correction: { amountSen: number; reason: string }): string | null {
  if (!Number.isInteger(correction.amountSen) || correction.amountSen === 0) return SET_ASIDE_PROBLEMS.noAmount;
  if (setAside.balanceSen + correction.amountSen < 0) return SET_ASIDE_PROBLEMS.belowZero;
  return correction.reason.trim() ? null : SET_ASIDE_PROBLEMS.reason;
}
