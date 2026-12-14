import { describe, it, expect } from 'vitest';
import { partMonthSen } from '../../services/promotionGap.logic.js';
import {
  changeProblem, correctionProblem, daysInMonth, endMoved, endOf, isMonth, monthName, monthOf, nextMonth, positionOn, recordsDue, replay,
  startProblem, statusNow, type PositionRecord, type SetAsideEntry,
} from '../../services/promotionSetAside.logic.js';

// Promotion set-aside — the rules (promotion-set-aside.md BR-PSA-6, 7, 10 to 16, 25, 26, 38; ADR 0032), with no database.
// A `Book` keeps one person's entries the way the server will: HR's actions go in only when the rules allow them, and a
// `run` records whatever is due that day. The person is an EI paid RM 500 less than a Supervisor unless a test says so.

const EI = 'pos-ei', SUPERVISOR = 'pos-supervisor', ASSISTANT = 'pos-assistant';
const RM500 = 50_000;
const record = (positionId: string, effectiveDay: string, over: Partial<PositionRecord> = {}): PositionRecord =>
  ({ positionId, level: 0, effectiveDay, createdAt: new Date(`${effectiveDay}T02:00:00Z`), ...over });

type Change = 'PAUSED' | 'RESUMED' | 'STOPPED';
type NewEntry = SetAsideEntry extends infer E ? (E extends SetAsideEntry ? Omit<E, 'seq'> : never) : never;

class Book {
  entries: SetAsideEntry[] = [];
  records: PositionRecord[] = [record(EI, '2025-01-01')];
  lastWorkingDay: string | null = null;
  /** The gap in pay on a day, in sen. */
  gapOn: (day: string) => number = () => RM500;

  get now() { return replay(this.entries); }
  add(entry: NewEntry) { this.entries.push({ ...entry, seq: this.entries.length + 1 } as SetAsideEntry); return this; }
  start(day: string, month = monthOf(day)) {
    const from = positionOn(this.records, day, { positionId: EI, level: 0 });
    expect(startProblem(this.entries.length ? this.now : null, month, day)).toBeNull();
    return this.add({
      kind: 'STARTED', day,
      detail: { month, fromPositionId: from.positionId, fromPositionName: 'EI', fromLevel: from.level, targetPositionId: SUPERVISOR, targetPositionName: 'Supervisor' },
    });
  }
  change(kind: Change, day: string, month = monthOf(day)) {
    expect(changeProblem(this.now, { kind, month, reason: 'Because' }, day)).toBeNull();
    return this.add({ kind, day, detail: { month } });
  }
  due(today: string) { return recordsDue(this.now, this.records, this.lastWorkingDay, today); }
  /** What the app does when it records: the end, if there is one, then each month at the pay on its day. */
  run(today: string) {
    const { months, ended } = this.due(today);
    if (ended) this.add({ kind: 'ENDED', day: today, detail: ended });
    for (const m of months) {
      this.add({ kind: 'MONTH_ADDED', day: today, addedMonth: m.month, amountSen: partMonthSen(this.gapOn(m.payDay), m.days, m.daysInMonth) });
    }
    return this;
  }
  /** Each month recorded and its amount in ringgit. */
  get months() { return this.entries.flatMap(e => (e.kind === 'MONTH_ADDED' ? [[e.addedMonth, e.amountSen / 100] as const] : [])); }
  get balance() { return this.now.balanceSen / 100; }
}
/** Waiting since March 2026, started on 10 March. */
const waiting = () => new Book().start('2026-03-10');
const startIn = (b: Book, month: string, today: string) => startProblem(b.now, month, today);
const tryTo = (b: Book, kind: Change, month: string, today: string, reason = 'Because') => changeProblem(b.now, { kind, month, reason }, today);

describe('Set-aside — adding each month', () => {
  it('adds a month once it’s over, not before — and the first one in full though it began part-way through (BR-PSA-6)', () => {
    expect(waiting().due('2026-03-31')).toEqual({ months: [], ended: null });
    const due = waiting().due('2026-04-01');
    expect(due.ended).toBeNull();
    expect(due.months).toMatchObject([{ month: '2026-03', days: 31, daysInMonth: 31, payDay: '2026-03-31', stretch: { month: '2026-03', targetPositionId: SUPERVISOR } }]);
  });

  it('adds nothing before the month HR chose, when the start is booked ahead (BR-PSA-6)', () => {
    const b = new Book().start('2026-03-10', '2026-06').run('2026-05-31').run('2026-06-30');
    expect(b.months).toEqual([]);
    expect(b.run('2026-07-01').months).toEqual([['2026-06', 500]]);
  });

  it('records each month exactly once — run twice, run late after two missed months, or run every day (AC-PSA-15)', () => {
    const all = [['2026-03', 500], ['2026-04', 500], ['2026-05', 500]];
    const twice = waiting().run('2026-04-01').run('2026-04-01').run('2026-05-01').run('2026-05-02').run('2026-06-01').run('2026-06-01');
    const missed = waiting().run('2026-04-01').run('2026-06-20');
    const everyDay = waiting();
    for (let t = Date.parse('2026-03-10'); t <= Date.parse('2026-06-20'); t += 86_400_000) everyDay.run(new Date(t).toISOString().slice(0, 10));
    for (const b of [twice, missed, everyDay, waiting().run('2026-06-20')]) {
      expect(b.months).toEqual(all);
      expect(b.balance).toBe(1500);
      expect(b.due('2026-06-20').months).toEqual([]);
    }
  });

  it('adds a missed month that isn’t the latest, oldest first', () => {
    const b = waiting().add({ kind: 'MONTH_ADDED', day: '2026-05-01', addedMonth: '2026-04', amountSen: RM500 });
    expect(b.due('2026-06-01').months.map(m => m.month)).toEqual(['2026-03', '2026-05']);
  });

  it('uses the pay at each month’s end — RM 60 more level pay from June makes June on RM 440, and leaves March to May at RM 500 (AC-PSA-5)', () => {
    const b = waiting();
    b.gapOn = day => (day >= '2026-06-01' ? 44_000 : RM500);
    for (const day of ['2026-04-01', '2026-05-01', '2026-06-01', '2026-07-01', '2026-08-01']) b.run(day);
    expect(b.months).toEqual([['2026-03', 500], ['2026-04', 500], ['2026-05', 500], ['2026-06', 440], ['2026-07', 440]]);
    expect(b.balance).toBe(2380);
    // A raise on the month's very last day counts for that month.
    expect(waiting().due('2026-06-15').months.map(m => m.payDay)).toEqual(['2026-03-31', '2026-04-30', '2026-05-31']);
  });

  it('records RM 0 for a month with no gap, so it isn’t tried again later at another pay (BR-PSA-10)', () => {
    const b = waiting();
    b.gapOn = day => (day === '2026-04-30' ? 0 : RM500);
    b.run('2026-04-01').run('2026-05-01').run('2026-06-01');
    expect(b.months).toEqual([['2026-03', 500], ['2026-04', 0], ['2026-05', 500]]);
    b.gapOn = () => RM500;
    expect(b.run('2026-06-02').months).toHaveLength(3);
  });

  it('has no limit — after 5 years at RM 500 it’s RM 30,000 and still adding (AC-PSA-21)', () => {
    const b = waiting().run('2031-03-01');
    expect(b.months).toHaveLength(60);
    expect([b.months[0][0], b.months[59][0], b.balance, statusNow(b.now, '2031-03-01')]).toEqual(['2026-03', '2031-02', 30_000, 'ADDING']);
    expect(b.run('2031-04-01').balance).toBe(30_500);
  });

  it('knows how many days each month has, and which comes next — leap years and December included', () => {
    const b = new Book().start('2027-12-05').run('2028-03-01');
    expect(b.months.map(m => m[0])).toEqual(['2027-12', '2028-01', '2028-02']);
    expect(new Book().start('2028-02-05').due('2028-03-01').months[0]).toMatchObject({ days: 29, payDay: '2028-02-29' });
    expect(['2026-02', '2028-02', '2026-04', '2026-12', '2100-02'].map(daysInMonth)).toEqual([28, 29, 30, 31, 28]);
    expect(['2026-09', '2026-12', '2026-01'].map(nextMonth)).toEqual(['2026-10', '2027-01', '2026-02']);
    expect(['2026-01', '2026-12'].map(monthName)).toEqual(['January 2026', 'December 2026']);
    expect(['2026-01', '2026-12', '2026-00', '2026-13', '2026-1', '2026-01-01', '', 'March'].map(isMonth)).toEqual([true, true, false, false, false, false, false, false]);
  });
});

describe('Set-aside — promoted, moved or left', () => {
  it('promoted on 16 June: from that day, June’s 15 of 30 days is recorded as RM 250 and adding has stopped (AC-PSA-6)', () => {
    const b = waiting().run('2026-06-01');
    b.records.push(record(SUPERVISOR, '2026-06-16')); // entered ahead
    expect(b.due('2026-06-15')).toEqual({ months: [], ended: null }); // still their last day of waiting
    const due = b.due('2026-06-16');
    expect(due.ended).toEqual({ lastDay: '2026-06-15', why: 'POSITION', positionId: SUPERVISOR });
    expect(due.months).toMatchObject([{ month: '2026-06', days: 15, daysInMonth: 30, payDay: '2026-06-15' }]);
    b.run('2026-06-16');
    expect(b.months[3]).toEqual(['2026-06', 250]);
    expect([b.balance, statusNow(b.now, '2026-06-16')]).toEqual([1750, 'STOPPED']);
    // Nothing more, that day or ever.
    for (const later of ['2026-06-16', '2026-07-01', '2027-07-01']) expect(b.due(later)).toEqual({ months: [], ended: null });
  });

  it('noticed late, a promotion still adds only up to the day before it', () => {
    const b = waiting();
    b.records.push(record(SUPERVISOR, '2026-06-16'));
    b.run('2026-09-10');
    expect(b.months).toEqual([['2026-03', 500], ['2026-04', 500], ['2026-05', 500], ['2026-06', 250]]);
  });

  it('promoted on the 1st, the month before is whole and the new month has nothing; promoted on the 2nd, one day', () => {
    const on = (day: string) => { const b = waiting().run('2026-06-01'); b.records.push(record(SUPERVISOR, day)); return b.run('2026-07-05'); };
    expect(on('2026-06-01').months.map(m => m[0])).toEqual(['2026-03', '2026-04', '2026-05']);
    expect(on('2026-06-02').months[3]).toEqual(['2026-06', 16.67]);
    expect(on('2026-06-30').months[3]).toEqual(['2026-06', 483.33]);
  });

  it('the part month is at the pay on the last day of waiting, not the new position’s (BR-PSA-10)', () => {
    const b = waiting().run('2026-06-01');
    b.gapOn = day => (day <= '2026-06-15' ? RM500 : 0); // once a Supervisor, there's no gap
    b.records.push(record(SUPERVISOR, '2026-06-16'));
    expect(b.run('2026-06-20').months[3]).toEqual(['2026-06', 250]);
  });

  it('when one of two people waiting is promoted, the other keeps adding (AC-PSA-8)', () => {
    const [promoted, other] = [waiting(), waiting()];
    promoted.records.push(record(SUPERVISOR, '2026-05-01'));
    for (const b of [promoted, other]) b.run('2026-07-01');
    expect([promoted.balance, statusNow(promoted.now, '2026-07-01')]).toEqual([1000, 'STOPPED']);
    expect([other.balance, statusNow(other.now, '2026-07-01')]).toEqual([2000, 'ADDING']);
  });

  it('moving down or sideways stops it too, and so does HR when they decline the place — the balance is kept (AC-PSA-8)', () => {
    const movedDown = waiting().run('2026-06-01');
    movedDown.records.push(record(ASSISTANT, '2026-06-11'));
    movedDown.run('2026-08-01');
    expect(movedDown.now.stretches[0].ended).toEqual({ lastDay: '2026-06-10', why: 'POSITION', positionId: ASSISTANT });
    expect([movedDown.balance, statusNow(movedDown.now, '2026-08-01')]).toEqual([1666.67, 'STOPPED']);
    const declined = waiting().run('2026-06-01').change('STOPPED', '2026-06-11').run('2026-08-01');
    expect([declined.balance, statusNow(declined.now, '2026-08-01')]).toEqual([1500, 'STOPPED']);
  });

  it('a change of level doesn’t stop it, nor does another record of the same position (BR-PSA-14)', () => {
    const b = waiting();
    b.records.push(record(EI, '2026-05-10', { level: 3 }), record(EI, '2026-06-01', { level: 4 }));
    expect(b.due('2026-07-01').ended).toBeNull();
    expect(b.run('2026-07-01').balance).toBe(2000);
  });

  it('leaving: the last working day counts, and it ends the day after (BR-PSA-11, 14)', () => {
    const b = waiting().run('2026-06-01');
    b.lastWorkingDay = '2026-06-15';
    expect(b.due('2026-06-15').ended).toBeNull();
    expect(b.due('2026-06-16').ended).toEqual({ lastDay: '2026-06-15', why: 'LEFT', positionId: null });
    b.run('2026-06-16');
    expect([b.months[3], b.balance, statusNow(b.now, '2026-06-16')]).toEqual([['2026-06', 250], 1750, 'STOPPED']);
    // The last day of a month is a whole month.
    const whole = waiting().run('2026-06-01');
    whole.lastWorkingDay = '2026-06-30';
    expect(whole.run('2026-07-01').months[3]).toEqual(['2026-06', 500]);
  });

  it('with both a change of position and a last working day, whichever ends the waiting first counts', () => {
    const stretch = { startedOn: '2026-03-10', fromPositionId: EI };
    const promoted = [record(EI, '2025-01-01'), record(SUPERVISOR, '2026-06-16')];
    expect(endOf(stretch, promoted, '2026-06-20')).toMatchObject({ lastDay: '2026-06-15', why: 'POSITION' });
    expect(endOf(stretch, promoted, '2026-06-10')).toMatchObject({ lastDay: '2026-06-10', why: 'LEFT' });
    expect(endOf(stretch, promoted, '2026-06-15')).toMatchObject({ lastDay: '2026-06-15', why: 'LEFT' }); // left the day before it began
    expect(endOf(stretch, [record(EI, '2025-01-01')], null)).toBeNull();
    expect(endOf(stretch, [], null)).toBeNull();
  });

  it('a date entered and taken back before it passes leaves no trace (BR-PSA-14)', () => {
    const b = waiting().run('2026-06-01');
    const before = b.entries.length;
    b.lastWorkingDay = '2026-06-20';
    b.records.push(record(SUPERVISOR, '2026-06-25'));
    b.run('2026-06-20');
    b.lastWorkingDay = null;
    b.records.pop();
    b.run('2026-06-30');
    expect(b.entries).toHaveLength(before);
    expect(b.run('2026-07-01').months[3]).toEqual(['2026-06', 500]);
  });

  it('a date taken back after it passed doesn’t reopen it — the months between aren’t added, and a restart adds from then on (BR-PSA-6, 14)', () => {
    const undone: ((b: Book) => void)[] = [b => { b.lastWorkingDay = null; }, b => { b.records = b.records.filter(r => r.positionId === EI); }];
    for (const [i, takeBack] of undone.entries()) {
      const b = waiting().run('2026-06-01');
      if (i === 0) b.lastWorkingDay = '2026-06-15'; else b.records.push(record(SUPERVISOR, '2026-06-16'));
      b.run('2026-06-16');
      takeBack(b);
      b.run('2026-08-20');
      expect([b.balance, statusNow(b.now, '2026-08-20')]).toEqual([1750, 'STOPPED']);
      b.start('2026-08-20').run('2026-10-01');
      expect(b.months.slice(3)).toEqual([['2026-06', 250], ['2026-08', 500], ['2026-09', 500]]);
    }
  });

  it('a promotion entered after its months were recorded changes none of them (ADR 0032)', () => {
    const b = waiting().run('2026-08-01'); // March to July, in full
    b.records.push(record(SUPERVISOR, '2026-06-16'));
    const due = b.due('2026-08-10');
    expect(due).toMatchObject({ ended: { lastDay: '2026-06-15' }, months: [] });
    expect(b.run('2026-08-10').balance).toBe(2500);
    expect(b.run('2026-12-01').balance).toBe(2500);
  });

  it('a change of position entered late, dated before the start, ends it with nothing added', () => {
    const b = new Book().start('2026-03-10');
    b.records.push(record(SUPERVISOR, '2026-02-01'));
    expect(b.due('2026-03-11')).toEqual({ ended: { lastDay: '2026-01-31', why: 'POSITION', positionId: SUPERVISOR }, months: [] });
  });

  it('promoted in a paused or stopped month: it ends with no part month', () => {
    for (const kind of ['PAUSED', 'STOPPED'] as const) {
      const b = waiting().run('2026-06-01').change(kind, '2026-06-02');
      b.records.push(record(SUPERVISOR, '2026-06-16'));
      expect(b.due('2026-06-16')).toMatchObject({ ended: { lastDay: '2026-06-15' }, months: [] });
    }
  });

  it('tells HR when the dates moved after it was closed — and no longer once they’ve started it again (ADR 0032)', () => {
    const b = waiting().run('2026-06-01');
    const moved = () => endMoved(b.now, b.records, b.lastWorkingDay);
    expect(moved()).toBe(false); // still open
    b.lastWorkingDay = '2026-06-15';
    expect(moved()).toBe(false);
    b.run('2026-06-16');
    expect(moved()).toBe(false); // closed, as the dates say
    b.lastWorkingDay = '2026-06-20';
    expect(moved()).toBe(true);
    b.lastWorkingDay = null;
    expect(moved()).toBe(true);
    b.start('2026-07-02');
    expect(moved()).toBe(false);
  });

  it('goes by the newest career record in effect on the day, position and level together', () => {
    const none = { positionId: 'as-started', level: 2 };
    const records = [record(EI, '2025-01-01', { level: 1 }), record(EI, '2026-03-01', { level: 2 }), record(SUPERVISOR, '2026-06-16', { level: 0 })];
    expect(positionOn(records, '2024-12-31', none)).toEqual(none);
    expect(positionOn([], '2026-06-16', none)).toEqual(none);
    expect(positionOn(records, '2026-02-28', none)).toEqual({ positionId: EI, level: 1 });
    expect(positionOn(records, '2026-06-15', none)).toEqual({ positionId: EI, level: 2 });
    expect(positionOn([...records].reverse(), '2026-06-16', none)).toEqual({ positionId: SUPERVISOR, level: 0 });
  });

  it('when two records share a date, the one entered last counts — so a mistake put right the same day doesn’t end it', () => {
    const b = waiting();
    b.records.push(record(SUPERVISOR, '2026-06-16', { createdAt: new Date('2026-06-10T01:00:00Z') }), record(EI, '2026-06-16', { createdAt: new Date('2026-06-10T01:05:00Z') }));
    for (const records of [b.records, [...b.records].reverse()]) {
      expect(endOf({ startedOn: '2026-03-10', fromPositionId: EI }, records, null)).toBeNull();
    }
  });
});

describe('Set-aside — paused, resumed and stopped', () => {
  it('paused for July and August, those months add nothing and the balance stays; September adds again (AC-PSA-7)', () => {
    const b = waiting().run('2026-07-01').change('PAUSED', '2026-07-05');
    expect(statusNow(b.now, '2026-07-05')).toBe('PAUSED');
    b.run('2026-08-01').run('2026-08-31');
    expect([b.balance, statusNow(b.now, '2026-08-31')]).toEqual([2000, 'PAUSED']);
    b.change('RESUMED', '2026-08-31', '2026-09');
    expect([statusNow(b.now, '2026-08-31'), statusNow(b.now, '2026-09-01')]).toEqual(['PAUSED', 'ADDING']);
    b.run('2026-10-01');
    expect(b.months.map(m => m[0])).toEqual(['2026-03', '2026-04', '2026-05', '2026-06', '2026-09']);
    expect(b.balance).toBe(2500);
  });

  it('a pause booked ahead leaves the months before it alone (BR-PSA-13)', () => {
    const b = waiting().change('PAUSED', '2026-04-10', '2026-06').run('2026-08-01');
    expect(b.months.map(m => m[0])).toEqual(['2026-03', '2026-04', '2026-05']);
    expect(['2026-05-31', '2026-06-01'].map(d => statusNow(b.now, d))).toEqual(['ADDING', 'PAUSED']);
  });

  it('a pause resumed from the same month is undone', () => {
    const b = waiting().change('PAUSED', '2026-04-10', '2026-06').change('RESUMED', '2026-04-11', '2026-06').run('2026-07-01');
    expect(b.balance).toBe(2000);
  });

  it('the newest change wins from its month on — a pause from May overrides a resume already booked for August', () => {
    const b = waiting().change('PAUSED', '2026-03-11', '2026-06').change('RESUMED', '2026-03-11', '2026-08').change('PAUSED', '2026-03-12', '2026-05').run('2026-10-01');
    expect(b.months.map(m => m[0])).toEqual(['2026-03', '2026-04']);
  });

  it('stopped from a month, it adds up to the month before and keeps the balance (BR-PSA-14)', () => {
    const b = waiting().change('STOPPED', '2026-04-10', '2026-06');
    expect(['2026-04-10', '2026-05-31', '2026-06-01'].map(d => statusNow(b.now, d))).toEqual(['ADDING', 'ADDING', 'STOPPED']);
    expect(b.run('2027-01-01').balance).toBe(1500);
  });

  it('says it hasn’t begun before its first month, then that it’s adding', () => {
    const b = new Book().start('2026-03-10', '2026-06');
    expect(['2026-03-10', '2026-05-31', '2026-06-01'].map(d => statusNow(b.now, d))).toEqual(['NOT_YET', 'NOT_YET', 'ADDING']);
  });

  it('a first start cancelled before it began is stopped, not “not yet” — before its month, in it and after', () => {
    const b = new Book().start('2026-03-10', '2026-06').change('STOPPED', '2026-03-11', '2026-06');
    expect(['2026-03-11', '2026-05-31', '2026-06-01', '2026-09-01'].map(d => statusNow(b.now, d))).toEqual(['STOPPED', 'STOPPED', 'STOPPED', 'STOPPED']);
    expect(b.run('2026-09-01').months).toEqual([]);
    // Only a stop from the first month cancels it: one booked for later doesn't.
    const later = new Book().start('2026-03-10', '2026-06').change('STOPPED', '2026-03-11', '2026-07');
    expect(statusNow(later.now, '2026-03-11')).toBe('NOT_YET');
    expect(later.run('2026-09-01').months.map(m => m[0])).toEqual(['2026-06']);
  });

  it('a first start whose person moved before it began is stopped too, with nothing added', () => {
    const b = new Book().start('2026-03-10', '2026-06');
    b.records.push(record(SUPERVISOR, '2026-04-16'));
    b.run('2026-04-16');
    expect([statusNow(b.now, '2026-04-16'), b.run('2026-09-01').months]).toEqual(['STOPPED', []]);
  });

  it('a cancelled start booked again is “not yet” until its new month; a restart still to come doesn’t hide that it’s stopped now', () => {
    const b = new Book().start('2026-03-10', '2026-06').change('STOPPED', '2026-03-11', '2026-06').start('2026-03-11', '2026-05');
    expect(['2026-03-11', '2026-05-01', '2026-06-01'].map(d => statusNow(b.now, d))).toEqual(['NOT_YET', 'ADDING', 'ADDING']);
    expect(b.run('2026-08-01').months.map(m => m[0])).toEqual(['2026-05', '2026-06', '2026-07']);
    const restart = waiting().run('2026-04-01').change('STOPPED', '2026-04-10').start('2026-04-20', '2026-07');
    expect(['2026-04-20', '2026-07-01'].map(d => statusNow(restart.now, d))).toEqual(['STOPPED', 'ADDING']);
  });

  it('HR can’t pause, resume or stop it from a past month, a month before it starts, or no month at all', () => {
    const b = new Book().start('2026-03-10', '2026-06');
    for (const kind of ['PAUSED', 'RESUMED', 'STOPPED'] as const) {
      expect(tryTo(b, kind, '2026-13', '2026-03-10')).toBe('Choose a month.');
      expect(tryTo(b, kind, '', '2026-03-10')).toBe('Choose a month.');
      expect(tryTo(b, kind, '2026-02', '2026-03-10')).toBe('Choose this month or a later one.');
      expect(tryTo(b, kind, '2026-05', '2026-03-10')).toBe('Choose June 2026 or later.');
    }
    expect(tryTo(b, 'STOPPED', '2026-06', '2026-03-10')).toBeNull();
    expect(tryTo(waiting(), 'PAUSED', '2026-03', '2026-03-31')).toBeNull(); // this month
  });

  it('needs a reason — spaces aren’t one (BR-PSA-13, 14)', () => {
    for (const reason of ['', '   ', '\n']) {
      expect(tryTo(waiting(), 'PAUSED', '2026-04', '2026-03-10', reason)).toBe('Write a reason.');
      expect(tryTo(waiting(), 'STOPPED', '2026-04', '2026-03-10', reason)).toBe('Write a reason.');
    }
  });

  it('can only pause what’s adding and resume what’s paused, in the month chosen', () => {
    const b = waiting().change('PAUSED', '2026-03-11', '2026-06');
    expect(tryTo(b, 'RESUMED', '2026-05', '2026-03-12')).toBe('It isn’t paused.');
    expect(tryTo(b, 'PAUSED', '2026-06', '2026-03-12')).toBe('Nothing is being added.');
    expect(tryTo(b, 'PAUSED', '2026-05', '2026-03-12')).toBeNull();
    expect(tryTo(b, 'RESUMED', '2026-06', '2026-03-12')).toBeNull();
    expect(tryTo(b, 'STOPPED', '2026-07', '2026-03-12')).toBeNull(); // paused can be stopped
  });

  it('once a stop is booked, it can only be brought forward', () => {
    const b = waiting().change('STOPPED', '2026-03-11', '2026-08');
    for (const [kind, month] of [['STOPPED', '2026-08'], ['STOPPED', '2026-09'], ['PAUSED', '2026-05'], ['RESUMED', '2026-05']] as const) {
      expect(tryTo(b, kind, month, '2026-03-12'), `${kind} from ${month}`).toBe('It’s already set to stop.');
    }
    b.change('STOPPED', '2026-03-12', '2026-05');
    expect(b.run('2026-12-01').months.map(m => m[0])).toEqual(['2026-03', '2026-04']);
  });

  it('once it has stopped or ended, there’s nothing to pause, resume or stop', () => {
    const stopped = waiting().change('STOPPED', '2026-04-10');
    const ended = waiting();
    ended.records.push(record(SUPERVISOR, '2026-04-10'));
    ended.run('2026-04-10');
    for (const b of [stopped, ended]) for (const kind of ['PAUSED', 'RESUMED', 'STOPPED'] as const) {
      expect(tryTo(b, kind, '2026-05', '2026-04-11')).toBe('Nothing is being added.');
    }
  });
});

describe('Set-aside — starting, and starting again', () => {
  it('starts from this month or up to a year ahead — never a past month (BR-PSA-6)', () => {
    const first = (month: string) => startProblem(null, month, '2026-12-08');
    expect(['2026-12', '2027-01', '2027-12'].map(first)).toEqual([null, null, null]);
    expect(first('2026-11')).toBe('Choose this month or a later one.');
    expect(first('2028-01')).toBe('Choose a month within the next year.');
    expect(first('2062-12')).toBe('Choose a month within the next year.');
    for (const bad of ['', '2026-13', '2026-12-08', 'December']) expect(first(bad), bad).toBe('Choose a month.');
  });

  it('has only one at a time — it can’t be started again while adding, booked to start or paused (BR-PSA-7)', () => {
    expect(startIn(waiting(), '2026-05', '2026-03-11')).toBe('It’s already adding.');
    expect(startIn(new Book().start('2026-03-10', '2026-06'), '2026-05', '2026-03-11')).toBe('It’s already adding.');
    expect(startIn(waiting().change('PAUSED', '2026-03-11'), '2026-05', '2026-03-12')).toBe('It’s paused. Resume it instead.');
  });

  it('set to stop in a later month, it says when it can be started again', () => {
    const b = waiting().change('STOPPED', '2026-03-11', '2026-08');
    expect(startIn(b, '2026-09', '2026-03-12')).toBe('It stops in August 2026. You can start it again then.');
    expect(startIn(b, '2026-08', '2026-08-01')).toBeNull();
  });

  it('stopped this month by mistake, it can start again this month — and the month is counted once', () => {
    const b = waiting().run('2026-06-01').change('STOPPED', '2026-06-05').start('2026-06-06').run('2026-07-01').run('2026-07-02');
    expect(b.months.slice(3)).toEqual([['2026-06', 500]]);
    expect(b.balance).toBe(2000);
  });

  it('after it ended part-way through June, it starts again from July — June is never counted twice (BR-PSA-6)', () => {
    for (const how of ['promoted', 'left'] as const) {
      const b = waiting().run('2026-06-01');
      if (how === 'promoted') b.records.push(record(SUPERVISOR, '2026-06-16')); else b.lastWorkingDay = '2026-06-15';
      b.run('2026-06-16');
      expect(startIn(b, '2026-06', '2026-06-20'), how).toBe('Choose July 2026 or later.');
      expect(startIn(b, '2026-07', '2026-06-20'), how).toBeNull();
      b.lastWorkingDay = null;
      b.start('2026-06-20', '2026-07').run('2026-08-01');
      expect(b.months.slice(3), how).toEqual([['2026-06', 250], ['2026-07', 500]]);
    }
  });

  it('after it ended in a paused month, it still starts again only from the month after (BR-PSA-6)', () => {
    const b = waiting().run('2026-06-01').change('PAUSED', '2026-06-02');
    b.records.push(record(SUPERVISOR, '2026-06-16'));
    b.run('2026-06-16');
    expect(b.months).toHaveLength(3); // nothing for June
    expect(startIn(b, '2026-06', '2026-06-20')).toBe('Choose July 2026 or later.');
    expect(startIn(b, '2026-07', '2026-06-20')).toBeNull();
  });

  it('stopped in June, then promoted on 16 June, it starts again only from July — stopped or paused alike (BR-PSA-6)', () => {
    const promoted = (stoppedFrom: string, on: string) => {
      const b = waiting().run('2026-06-01').change('STOPPED', '2026-06-02', stoppedFrom);
      b.records.push(record(SUPERVISOR, on));
      return b.run(on);
    };
    const june = promoted('2026-06', '2026-06-16');
    expect(june.months).toHaveLength(3); // nothing for June
    expect(startIn(june, '2026-06', '2026-06-20')).toBe('Choose July 2026 or later.');
    expect(startIn(june, '2026-07', '2026-06-20')).toBeNull();
    // Promoted before a stop booked for September: the month it ended in still decides.
    const early = promoted('2026-09', '2026-06-16');
    expect(startIn(early, '2026-06', '2026-06-20')).toBe('Choose July 2026 or later.');
    expect(startIn(early, '2026-07', '2026-06-20')).toBeNull();
    // Long stopped when promoted in August: after August, the month it ended in.
    expect(startIn(promoted('2026-06', '2026-08-16'), '2026-08', '2026-08-20')).toBe('Choose September 2026 or later.');
  });

  it('never starts again in a month already recorded', () => {
    const b = waiting().run('2026-04-01').change('STOPPED', '2026-04-02');
    b.add({ kind: 'MONTH_ADDED', day: '2026-04-02', addedMonth: '2026-04', amountSen: RM500 }).add({ kind: 'MONTH_ADDED', day: '2026-04-02', addedMonth: '2026-05', amountSen: RM500 });
    expect(startIn(b, '2026-05', '2026-04-03')).toBe('Choose June 2026 or later.');
    expect(startIn(b, '2026-06', '2026-04-03')).toBeNull();
  });

  it('a start booked for the wrong month can be cancelled and booked again at once, even for an earlier month', () => {
    const b = new Book().start('2026-03-10', '2026-09').change('STOPPED', '2026-03-10', '2026-09');
    expect(startIn(b, '2026-03', '2026-03-10')).toBeNull();
    b.start('2026-03-10', '2026-04').run('2026-12-01');
    expect(b.months.map(m => m[0])).toEqual(['2026-04', '2026-05', '2026-06', '2026-07', '2026-08', '2026-09', '2026-10', '2026-11']);
  });

  it('cancelling a restart doesn’t free the month the earlier one ended in', () => {
    const b = waiting().run('2026-06-01');
    b.records.push(record(SUPERVISOR, '2026-06-16'));
    b.run('2026-06-16').start('2026-06-17', '2026-09').change('STOPPED', '2026-06-17', '2026-09');
    expect(startIn(b, '2026-06', '2026-06-18')).toBe('Choose July 2026 or later.');
    expect(startIn(b, '2026-07', '2026-06-18')).toBeNull();
  });

  it('keeps the balance across a stop and a restart, as one set-aside', () => {
    const b = waiting().change('STOPPED', '2026-03-11', '2026-05').run('2026-08-10').start('2026-08-10').run('2026-10-01');
    expect(b.months.map(m => m[0])).toEqual(['2026-03', '2026-04', '2026-08', '2026-09']);
    expect([b.balance, b.now.stretches.length]).toEqual([2000, 2]);
  });
});

describe('Set-aside — the balance and corrections', () => {
  const rm5000 = () => new Book().start('2026-01-05').run('2026-11-01'); // ten months
  const correct = (amountSen: number, reason = 'Counted twice') => correctionProblem(rm5000().now, { amountSen, reason });

  it('a correction of −RM 100 on RM 5,000 leaves both entries and RM 4,900 (AC-PSA-13)', () => {
    const b = rm5000();
    expect(b.balance).toBe(5000);
    expect(correct(-10_000)).toBeNull();
    b.add({ kind: 'CORRECTED', day: '2026-11-02', amountSen: -10_000 });
    expect(b.balance).toBe(4900);
    expect(b.entries.filter(e => e.kind === 'MONTH_ADDED')).toHaveLength(10);
    expect(b.run('2026-12-01').balance).toBe(5400); // and it goes on adding
  });

  it('refuses a correction that would take the balance below RM 0, to the sen (BR-PSA-25)', () => {
    expect(correct(-500_001)).toBe('That would take the balance below RM 0.');
    expect(correct(-500_000)).toBeNull(); // exactly RM 0
    expect(correctionProblem(waiting().now, { amountSen: -1, reason: 'x' })).toBe('That would take the balance below RM 0.');
    expect(correct(1)).toBeNull(); // adding has no limit
  });

  it('refuses a correction of nothing, of part of a sen, or that isn’t a number — and one without a reason (BR-PSA-26)', () => {
    for (const amount of [0, -0, 0.5, -100.25, NaN, Infinity]) expect(correct(amount), `${amount}`).toBe('Enter an amount other than RM 0.');
    for (const reason of ['', '   ']) expect(correct(-100, reason)).toBe('Write a reason.');
  });

  it('is always the sum of its entries, read in the order they were made (BR-PSA-25)', () => {
    const b = waiting().run('2026-05-01').change('PAUSED', '2026-05-02', '2026-06').change('RESUMED', '2026-05-02', '2026-08')
      .add({ kind: 'CORRECTED', day: '2026-05-03', amountSen: 12_345 }).run('2026-10-01');
    const sum = b.entries.reduce((n, e) => n + ('amountSen' in e ? e.amountSen : 0), 0);
    expect([b.now.balanceSen, sum]).toEqual([262_345, 262_345]);
    expect(replay([...b.entries].reverse())).toEqual(b.now); // however the database hands them over
    expect(b.now.seq).toBe(b.entries.length);
    expect([...b.now.addedMonths]).toEqual(['2026-03', '2026-04', '2026-05', '2026-08', '2026-09']);
  });

  it('remembers the positions as they were when it started (ADR 0032)', () => {
    expect(waiting().now.stretches).toEqual([{
      startedOn: '2026-03-10', month: '2026-03', fromPositionId: EI, fromPositionName: 'EI', fromLevel: 0,
      targetPositionId: SUPERVISOR, targetPositionName: 'Supervisor', changes: [], ended: null,
    }]);
  });
});
