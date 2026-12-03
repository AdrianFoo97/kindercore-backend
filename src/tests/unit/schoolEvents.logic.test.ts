import { describe, it, expect } from 'vitest';
import {
  actionProblem, addDays, announces, boardUntilOnCancel, cancelReasonProblem, claimsOnTell, clashesOf, comingUp, copyPlanTicked, daysBetween,
  eventInputProblem, eventWhenLabel, isMonth, isRealDay, monthBounds, monthLabel, monthNextYear, monthOf, moveStageRefusal, notConfirmedInTime, onAStage,
  onBoard, phaseOf, postponeReasonProblem, reminderDue, stageShown, timeLabel, wireWhen,
  type ClashCandidate, type ComingUpCandidate, type EventAction, type EventInput, type EventState, type ReminderState,
} from '../../services/schoolEvents.logic.js';

// School events — the rules with no database and no clock (school-events.md BR-EV-5 to 28; ADR 0022, 0023): what a
// manager may save, where an event stands on a given Malaysian day, what may be done to it, clashes, Home's Coming up,
// and when the 7-day and 1-day reminders are due. Every day is a Malaysian 'YYYY-MM-DD' passed in as `today`; reminder
// times are fixed Dates (07:00 in Malaysia is 23:00 UTC the evening before).

const TODAY = '2026-12-01';
const EVERYONE = { everyone: true, branchIds: [] as string[], departmentIds: [] as string[] };
const branch = (...branchIds: string[]) => ({ everyone: false, branchIds, departmentIds: [] as string[] });

/** A complete, valid event: Sports day on 12 December, 9 AM to noon, in the hall, for everyone. */
const ok: EventInput = {
  title: 'Sports day', body: 'Bring hats.', firstDay: '2026-12-12', lastDay: '2026-12-12', startMinute: 540, endMinute: 720,
  place: 'Hall', audience: EVERYONE, inChargeTeacherId: null,
};
const problem = (over: Partial<EventInput>, existing?: EventState, today = TODAY) => eventInputProblem({ ...ok, ...over }, today, existing);
/** An event as stored. It has a place (the Hall) unless `place` says otherwise — Confirm needs one (BR-EV-11, from 2026-12-03). */
const state = (status: EventState['status'], firstDay: string, lastDay = firstDay, boardUntil: string | null = null, place: string | null = 'Hall'): EventState =>
  ({ status, firstDay, lastDay, boardUntil, place });

describe('School events — why the form can’t be saved yet', () => {
  it('says nothing when the event is complete — and an event with a start but no end time, or no times at all, is complete', () => {
    expect(problem({})).toBeNull();
    expect(problem({ endMinute: null })).toBeNull();
    expect(problem({ startMinute: null, endMinute: null, place: null, body: null })).toBeNull();
  });

  it('asks for a name, and refuses one over 120 characters, saying how long it is now — spaces at either end don’t count (AC-EV-2)', () => {
    expect(problem({ title: '' })).toBe('Add a name.');
    expect(problem({ title: '   ' })).toBe('Add a name.');
    expect(problem({ title: 'x'.repeat(121) })).toBe('Keep the name to 120 characters (now 121).');
    expect(problem({ title: ` ${'x'.repeat(120)} ` })).toBeNull();
  });

  it('asks for a real first and last day — 31 February is refused — and refuses a last day before the first (AC-EV-2)', () => {
    expect(problem({ firstDay: '' })).toBe('Choose the date.');
    expect(problem({ firstDay: '12/12/2026' })).toBe('Choose the date.');
    expect(problem({ firstDay: '2027-02-31', lastDay: '2027-03-01' })).toBe('Choose the date.');
    expect(problem({ lastDay: '' })).toBe('Choose the last day.');
    expect(problem({ lastDay: '2026-12-32' })).toBe('Choose the last day.');
    expect(problem({ lastDay: '2026-12-11' })).toBe('The last day can’t be before the first.');
    expect(problem({ lastDay: '2026-12-14' })).toBeNull();
  });

  it('takes times only as whole minutes in the day, never an end without a start, and an end only after the start (AC-EV-2)', () => {
    for (const startMinute of [-1, 1440, 540.5]) expect(problem({ startMinute }), String(startMinute)).toBe('Choose a start time.');
    for (const endMinute of [-1, 1440, 720.5]) expect(problem({ endMinute }), String(endMinute)).toBe('Choose an end time.');
    expect(problem({ startMinute: 0, endMinute: 1439 })).toBeNull();
    expect(problem({ startMinute: null, endMinute: 720 })).toBe('Add a start time, or clear the end time.');
    expect(problem({ startMinute: 540, endMinute: 540 })).toBe('The end time must be after the start.');
    expect(problem({ startMinute: 540, endMinute: 539 })).toBe('The end time must be after the start.');
  });

  it('refuses a place over 120 characters and details over 5,000, saying how long they are now (AC-EV-2)', () => {
    expect(problem({ place: ` ${'x'.repeat(120)} ` })).toBeNull();
    expect(problem({ place: ` ${'x'.repeat(121)} ` })).toBe('Keep the place to 120 characters (now 121).');
    expect(problem({ body: 'x'.repeat(5000) })).toBeNull();
    expect(problem({ body: 'x'.repeat(5001) })).toBe('Keep the details to 5,000 characters (now 5,001).');
  });

  it('asks for a branch or a department when it isn’t for everyone', () => {
    expect(problem({ audience: { everyone: false, branchIds: [], departmentIds: [] } })).toBe('Choose a branch or a department.');
    expect(problem({ audience: branch('br-a') })).toBeNull();
    expect(problem({ audience: { everyone: false, branchIds: [], departmentIds: ['ACADEMIC'] } })).toBeNull();
  });

  it('gives the first problem only, in the form’s order: name, dates, times, place, details, audience', () => {
    expect(problem({ title: '', firstDay: '' })).toBe('Add a name.');
    expect(problem({ firstDay: '', startMinute: 2000 })).toBe('Choose the date.');
    expect(problem({ lastDay: '2026-12-11', endMinute: 100 })).toBe('The last day can’t be before the first.');
    expect(problem({ endMinute: 100, place: 'x'.repeat(121) })).toBe('The end time must be after the start.');
    expect(problem({ place: 'x'.repeat(121), body: 'x'.repeat(5001) })).toBe('Keep the place to 120 characters (now 121).');
    expect(problem({ body: 'x'.repeat(5001), audience: { everyone: false, branchIds: [], departmentIds: [] } })).toBe('Keep the details to 5,000 characters (now 5,001).');
    expect(problem({ audience: { everyone: false, branchIds: [], departmentIds: [] }, firstDay: '2026-11-30' })).toBe('Choose a branch or a department.');
  });

  it('refuses a new event whose first day is before today in Malaysia — today is fine (AC-EV-2)', () => {
    expect(problem({ firstDay: '2026-11-30', lastDay: '2026-12-12' })).toBe('The date can’t be before today.');
    expect(problem({ firstDay: TODAY, lastDay: TODAY })).toBeNull();
  });

  it('lets a Planning event whose day has passed be renamed with its dates kept, but not have its dates changed unless moved to today or later (AC-EV-6)', () => {
    const stale = state('PLANNING', '2026-11-25');
    expect(problem({ title: 'Sports day (indoor)', firstDay: '2026-11-25', lastDay: '2026-11-25' }, stale)).toBeNull();
    expect(problem({ firstDay: '2026-11-25', lastDay: '2026-11-26' }, stale)).toBe('The date can’t be before today.');
    expect(problem({ firstDay: TODAY, lastDay: TODAY }, stale)).toBeNull();
  });

  it('keeps the first day of a Confirmed event that has started, and lets its last day move but not before today (BR-EV-7)', () => {
    const running = state('CONFIRMED', '2026-11-30', '2026-12-03');
    const keep = { firstDay: '2026-11-30' };
    expect(problem({ ...keep, lastDay: '2026-12-03', title: 'Book week' }, running)).toBeNull();
    expect(problem({ firstDay: TODAY, lastDay: '2026-12-03' }, running)).toBe('It has started, so the first day can’t change.');
    expect(problem({ ...keep, lastDay: '2026-11-30' }, running)).toBe('The last day can’t be before today.');
    expect(problem({ ...keep, lastDay: TODAY }, running)).toBeNull();
    expect(problem({ ...keep, lastDay: '2026-12-05' }, running)).toBeNull();
  });

  it('lets a Postponed event whose old dates have passed be saved with them unchanged, and moved to a later day (AC-EV-25)', () => {
    const postponed = state('POSTPONED', '2026-11-20');
    expect(problem({ firstDay: '2026-11-20', lastDay: '2026-11-20', place: 'Field' }, postponed)).toBeNull();
    expect(problem({ firstDay: '2026-12-20', lastDay: '2026-12-20' }, postponed)).toBeNull();
    expect(problem({ firstDay: '2026-11-21', lastDay: '2026-11-21' }, postponed)).toBe('The date can’t be before today.');
  });
});

describe('School events — where an event stands on a given day', () => {
  it('is upcoming before its first day, on from its first to its last day, and past from the day after — on the board until then (AC-EV-16)', () => {
    const fair = state('CONFIRMED', '2026-12-10', '2026-12-12');
    expect(['2026-12-09', '2026-12-10', '2026-12-11', '2026-12-12', '2026-12-13'].map(d => [phaseOf(fair, d), onBoard(fair, d)])).toEqual([
      ['UPCOMING', true], ['ON', true], ['ON', true], ['ON', true], ['PAST', false],
    ]);
    const oneDay = state('CONFIRMED', '2026-12-12');
    expect([phaseOf(oneDay, '2026-12-12'), phaseOf(oneDay, '2026-12-13')]).toEqual(['ON', 'PAST']);
  });

  it('keeps a cancelled event on the board until the last day it was due, then past — and past at once with no board day (AC-EV-14)', () => {
    const cancelled = state('CANCELLED', '2026-12-10', '2026-12-12', '2026-12-12');
    expect([phaseOf(cancelled, '2026-12-12'), onBoard(cancelled, '2026-12-12')]).toEqual(['CANCELLED', true]);
    expect([phaseOf(cancelled, '2026-12-13'), onBoard(cancelled, '2026-12-13')]).toEqual(['PAST', false]);
    expect(phaseOf(state('CANCELLED', '2026-12-10', '2026-12-12', null), TODAY)).toBe('PAST');
  });

  it('never makes a Planning or Postponed event past, however long ago its dates — Planning is never on the board, Postponed always is', () => {
    expect([phaseOf(state('PLANNING', '2026-01-05'), TODAY), onBoard(state('PLANNING', '2026-12-12'), TODAY)]).toEqual(['PLANNING', false]);
    expect([phaseOf(state('POSTPONED', '2026-01-05'), TODAY), onBoard(state('POSTPONED', '2026-01-05'), TODAY)]).toEqual(['POSTPONED', true]);
  });

  it('keeps a Confirmed event cancelled on 1 December, due 10 to 12 December, on the board to the 12th; a Postponed one cancelled that day goes on the 2nd (AC-EV-14)', () => {
    const until = boardUntilOnCancel(state('CONFIRMED', '2026-12-10', '2026-12-12'), TODAY);
    expect(until).toBe('2026-12-12');
    const confirmedThenCancelled = state('CANCELLED', '2026-12-10', '2026-12-12', until);
    expect([phaseOf(confirmedThenCancelled, '2026-12-12'), phaseOf(confirmedThenCancelled, '2026-12-13')]).toEqual(['CANCELLED', 'PAST']);
    const untilPostponed = boardUntilOnCancel(state('POSTPONED', '2026-12-10', '2026-12-12'), TODAY);
    expect(untilPostponed).toBe(TODAY);
    const postponedThenCancelled = state('CANCELLED', '2026-12-10', '2026-12-12', untilPostponed);
    expect([phaseOf(postponedThenCancelled, TODAY), phaseOf(postponedThenCancelled, '2026-12-02')]).toEqual(['CANCELLED', 'PAST']);
  });
});

describe('School events — what may be done to an event', () => {
  const ACTIONS: EventAction[] = ['edit', 'confirm', 'postpone', 'cancel', 'delete'];
  const ONLY_CONFIRMED = 'Only a confirmed event can be postponed.';
  const DELETE_PLANNED = 'A planned event isn’t cancelled — delete it instead.';
  const PASSED = 'The date has passed. Change it to confirm.';
  const ALREADY = 'This event is already confirmed.';
  const CANCEL_IT = 'Cancel it instead.';
  const ENDED = 'This event has ended.';
  const WAS_CANCELLED = 'This event was cancelled.';
  const grid: [string, EventState, (string | null)[]][] = [
    ['Planning', state('PLANNING', '2026-12-12'), [null, null, ONLY_CONFIRMED, DELETE_PLANNED, null]],
    ['Planning, its day passed', state('PLANNING', '2026-11-30'), [null, PASSED, ONLY_CONFIRMED, DELETE_PLANNED, null]],
    ['Confirmed, upcoming', state('CONFIRMED', '2026-12-12'), [null, ALREADY, null, null, CANCEL_IT]],
    ['Confirmed, on now', state('CONFIRMED', '2026-11-30', '2026-12-02'), [null, ALREADY, null, null, CANCEL_IT]],
    ['Confirmed, past', state('CONFIRMED', '2026-11-28', '2026-11-30'), [ENDED, ENDED, ENDED, ENDED, ENDED]],
    ['Postponed', state('POSTPONED', '2026-12-12'), [null, null, ONLY_CONFIRMED, null, CANCEL_IT]],
    ['Postponed, its old day passed', state('POSTPONED', '2026-11-20'), [null, PASSED, ONLY_CONFIRMED, null, CANCEL_IT]],
    ['Cancelled, still on the board', state('CANCELLED', '2026-12-10', '2026-12-12', '2026-12-12'), Array(5).fill(WAS_CANCELLED)],
    ['Cancelled, past', state('CANCELLED', '2026-11-20', '2026-11-20', '2026-11-20'), Array(5).fill(WAS_CANCELLED)],
  ];

  it('allows edit, confirm, postpone, cancel and delete only where the statuses allow, each refusal with its reason (BR-EV-9, 16, 18, 20, 21)', () => {
    for (const [label, e, expected] of grid) expect(ACTIONS.map(a => actionProblem(e, a, TODAY)), label).toEqual(expected);
  });

  it('deletes only a Planning event — “Cancel it instead.” for Confirmed or Postponed, and the cancelled and past reasons (AC-EV-15)', () => {
    expect(actionProblem(state('PLANNING', '2026-12-12'), 'delete', TODAY)).toBeNull();
    expect(actionProblem(state('CONFIRMED', '2026-12-12'), 'delete', TODAY)).toBe('Cancel it instead.');
    expect(actionProblem(state('POSTPONED', '2026-12-12'), 'delete', TODAY)).toBe('Cancel it instead.');
    expect(actionProblem(state('CANCELLED', '2026-12-10', '2026-12-12', '2026-12-12'), 'delete', TODAY)).toBe('This event was cancelled.');
    expect(actionProblem(state('CONFIRMED', '2026-11-28', '2026-11-30'), 'delete', TODAY)).toBe('This event has ended.');
  });

  it('refuses to confirm a Planning event dated yesterday, and confirms it once moved to today (AC-EV-6)', () => {
    expect(actionProblem(state('PLANNING', '2026-11-30'), 'confirm', TODAY)).toBe('The date has passed. Change it to confirm.');
    expect(actionProblem(state('PLANNING', TODAY), 'confirm', TODAY)).toBeNull();
  });

  it('can’t change a one-day event the day after it — it has ended (AC-EV-16)', () => {
    expect(actionProblem(state('CONFIRMED', '2026-12-12'), 'edit', '2026-12-12')).toBeNull();
    expect(actionProblem(state('CONFIRMED', '2026-12-12'), 'edit', '2026-12-13')).toBe('This event has ended.');
  });

  it('still cancels a Postponed event whose old dates have passed (AC-EV-25)', () => {
    expect(actionProblem(state('POSTPONED', '2026-11-12'), 'cancel', TODAY)).toBeNull();
  });

  it('asks for a cancel reason of at most 500 characters once trimmed; a postpone reason may be left out (BR-EV-16, 18)', () => {
    expect(cancelReasonProblem(null)).toBe('Add a reason.');
    expect(cancelReasonProblem('')).toBe('Add a reason.');
    expect(cancelReasonProblem('   ')).toBe('Add a reason.');
    expect(cancelReasonProblem(` ${'x'.repeat(500)} `)).toBeNull();
    expect(cancelReasonProblem('x'.repeat(501))).toBe('Keep the reason to 500 characters (now 501).');
    expect(postponeReasonProblem(null)).toBeNull();
    expect(postponeReasonProblem(undefined)).toBeNull();
    expect(postponeReasonProblem('')).toBeNull();
    expect(postponeReasonProblem(` ${'x'.repeat(500)} `)).toBeNull();
    expect(postponeReasonProblem('x'.repeat(501))).toBe('Keep the reason to 500 characters (now 501).');
  });
});

describe('School events — a change staff are told about', () => {
  const when = { firstDay: '2026-12-12', lastDay: '2026-12-12', startMinute: 540, endMinute: 720, place: 'Hall' };

  it('tells staff when the first day, last day, start, end or place changes — each on its own (BR-EV-13)', () => {
    for (const change of [{ firstDay: '2026-12-11' }, { lastDay: '2026-12-13' }, { startMinute: 600 }, { endMinute: 780 }, { place: 'Field' }, { startMinute: null }, { place: null }]) {
      expect(announces(when, { ...when, ...change }), JSON.stringify(change)).toBe(true);
    }
  });

  it('doesn’t tell staff for nothing: the same values, spaces round the place, or an empty place against none', () => {
    expect(announces(when, { ...when })).toBe(false);
    expect(announces(when, { ...when, place: ' Hall ' })).toBe(false);
    expect(announces({ ...when, place: '' }, { ...when, place: null })).toBe(false);
    expect(announces({ ...when, place: '  ' }, { ...when, place: null })).toBe(false);
  });
});

describe('School events — clashes', () => {
  // Anna works at Branch A only, Ben at Branch B only (Support); Cara at both.
  const anna = { branchIds: ['A'], departmentId: 'ACADEMIC' };
  const ben = { branchIds: ['B'], departmentId: 'SUPPORT' };
  const cara = { branchIds: ['A', 'B'], departmentId: 'ACADEMIC' };
  const ev = (id: string, status: EventState['status'], firstDay: string, lastDay = firstDay, audience = EVERYONE): ClashCandidate =>
    ({ id, status, firstDay, lastDay, boardUntil: null, audience });
  const ids = (list: ClashCandidate[]) => list.map(e => e.id);

  it('names a Planning Branch A event on 12 December as a clash with a Confirmed Everyone event on 11–13 December, both ways (AC-EV-4)', () => {
    const planning = ev('planning-a', 'PLANNING', '2026-12-12', '2026-12-12', branch('A'));
    const concert = ev('concert', 'CONFIRMED', '2026-12-11', '2026-12-13');
    expect(ids(clashesOf({ status: 'CONFIRMED', firstDay: '2026-12-11', lastDay: '2026-12-13', audience: EVERYONE }, [planning], [anna, ben], TODAY))).toEqual(['planning-a']);
    expect(ids(clashesOf(planning, [concert], [anna, ben], TODAY))).toEqual(['concert']);
  });

  it('finds no clash for a Branch B event when nobody works at both — but one when someone does (AC-EV-4)', () => {
    const planning = ev('planning-a', 'PLANNING', '2026-12-12', '2026-12-12', branch('A'));
    const target = { status: 'CONFIRMED' as const, firstDay: '2026-12-12', lastDay: '2026-12-12', audience: branch('B') };
    expect(clashesOf(target, [planning], [anna, ben], TODAY)).toEqual([]);
    expect(ids(clashesOf(target, [planning], [anna, ben, cara], TODAY))).toEqual(['planning-a']);
  });

  it('finds no clash once either event is postponed or cancelled, or the other has ended (AC-EV-4)', () => {
    const target = (status: EventState['status']) => ({ status, firstDay: '2026-12-12', lastDay: '2026-12-12', audience: EVERYONE });
    const other = (status: EventState['status']) => ev('other', status, '2026-12-12');
    for (const s of ['POSTPONED', 'CANCELLED'] as const) {
      expect(clashesOf(target('CONFIRMED'), [other(s)], [anna], TODAY), `other ${s}`).toEqual([]);
      expect(clashesOf(target(s), [other('CONFIRMED')], [anna], TODAY), `target ${s}`).toEqual([]);
    }
    const ended = ev('ended', 'CONFIRMED', '2026-11-28', '2026-11-30');
    expect(clashesOf({ status: 'CONFIRMED', firstDay: '2026-11-30', lastDay: '2026-12-05', audience: EVERYONE }, [ended], [anna], TODAY)).toEqual([]);
  });

  it('marks neither of two Planning events on 25 November, never confirmed, as a clash on 1 December (AC-EV-4)', () => {
    const one = ev('one', 'PLANNING', '2026-11-25');
    const two = ev('two', 'PLANNING', '2026-11-25');
    expect(clashesOf(one, [two], [anna], TODAY)).toEqual([]);
    expect(clashesOf(two, [one], [anna], TODAY)).toEqual([]);
    // As the other event too: a live event on the same days doesn't see the stale one.
    expect(clashesOf({ status: 'CONFIRMED', firstDay: TODAY, lastDay: TODAY, audience: EVERYONE }, [ev('stale', 'PLANNING', '2026-11-25', '2026-11-30')], [anna], TODAY)).toEqual([]);
  });

  it('clashes on a shared first or last day, not on the day after, and never with itself', () => {
    const fair = ev('fair', 'CONFIRMED', '2026-12-10', '2026-12-12');
    const at = (firstDay: string, lastDay = firstDay) => ({ id: 'mine', status: 'PLANNING' as const, firstDay, lastDay, audience: EVERYONE });
    expect(ids(clashesOf(at('2026-12-12', '2026-12-14'), [fair], [anna], TODAY))).toEqual(['fair']);
    expect(ids(clashesOf(at('2026-12-08', '2026-12-10'), [fair], [anna], TODAY))).toEqual(['fair']);
    expect(clashesOf(at('2026-12-13', '2026-12-14'), [fair], [anna], TODAY)).toEqual([]);
    expect(clashesOf(at('2026-12-07', '2026-12-09'), [fair], [anna], TODAY)).toEqual([]);
    expect(clashesOf({ ...fair }, [fair], [anna], TODAY)).toEqual([]);
  });

  it('finds no clash for an event whose audience has no staff today', () => {
    const other = ev('other', 'CONFIRMED', '2026-12-12');
    expect(clashesOf({ status: 'PLANNING', firstDay: '2026-12-12', lastDay: '2026-12-12', audience: branch('C') }, [other], [anna, ben], TODAY)).toEqual([]);
  });

  it('counts someone in a branch-and-department audience only when both match', () => {
    const academicsAtA = { everyone: false, branchIds: ['A'], departmentIds: ['ACADEMIC'] };
    const supportAtB = { everyone: false, branchIds: ['B'], departmentIds: ['SUPPORT'] };
    const other = ev('other', 'CONFIRMED', '2026-12-12', '2026-12-12', { everyone: false, branchIds: ['A'], departmentIds: [] });
    const target = (audience: typeof academicsAtA) => ({ status: 'PLANNING' as const, firstDay: '2026-12-12', lastDay: '2026-12-12', audience });
    // Ben is Support but at B; the Branch A event has nobody who's also in Support at B.
    expect(clashesOf(target(supportAtB), [other], [anna, ben], TODAY)).toEqual([]);
    expect(ids(clashesOf(target(academicsAtA), [other], [anna, ben], TODAY))).toEqual(['other']);
    // Someone at A but in Support only matches the Branch A event, not "Academic at A".
    expect(clashesOf(target(academicsAtA), [other], [{ branchIds: ['A'], departmentId: 'SUPPORT' }], TODAY)).toEqual([]);
  });
});

describe('School events — Home’s Coming up', () => {
  const me = { branchIds: ['A'], departmentId: 'ACADEMIC' };
  const ev = (id: string, firstDay: string, startMinute: number | null = null, over: Partial<ComingUpCandidate> = {}): ComingUpCandidate =>
    ({ id, title: id, status: 'CONFIRMED', firstDay, lastDay: firstDay, boardUntil: null, startMinute, audience: EVERYONE, ...over });
  const ids = (list: ComingUpCandidate[]) => list.map(e => e.id);

  it('shows on 1 December only the 3rd at 9:00, the 3rd at 14:00 and the 9th — not the 20th, 30th, Planning or Postponed (AC-EV-19)', () => {
    const events = [
      ev('30th', '2026-12-30'), ev('3rd 14:00', '2026-12-03', 840), ev('20th', '2026-12-20'), ev('9th', '2026-12-09'), ev('3rd 9:00', '2026-12-03', 540),
      ev('planning', '2026-12-02', null, { status: 'PLANNING' }), ev('postponed', '2026-12-02', null, { status: 'POSTPONED' }),
    ];
    expect(ids(comingUp(events, me, TODAY))).toEqual(['3rd 9:00', '3rd 14:00', '9th']);
  });

  it('puts an event with no time before timed ones on the same day, then by title', () => {
    expect(ids(comingUp([ev('b-timed', '2026-12-03', 480), ev('z-all-day', '2026-12-03'), ev('a-timed', '2026-12-03', 480)], me, TODAY)))
      .toEqual(['z-all-day', 'a-timed', 'b-timed']);
  });

  it('counts an event on now first, until its last day ends', () => {
    const fair = ev('book fair', '2026-11-30', null, { lastDay: '2026-12-02' });
    expect(ids(comingUp([ev('3rd', '2026-12-03'), fair], me, TODAY))).toEqual(['book fair', '3rd']);
    expect(ids(comingUp([ev('3rd', '2026-12-04'), fair], me, '2026-12-03'))).toEqual(['3rd']);
  });

  it('leaves out events not for this person and cancelled ones, and shows nothing when nothing is coming up', () => {
    const elsewhere = ev('branch B', '2026-12-03', null, { audience: branch('B') });
    const cancelled = ev('cancelled', '2026-12-03', null, { status: 'CANCELLED', boardUntil: '2026-12-03' });
    expect(ids(comingUp([elsewhere, cancelled, ev('mine', '2026-12-05')], me, TODAY))).toEqual(['mine']);
    expect(comingUp([elsewhere, cancelled], me, TODAY)).toEqual([]);
  });
});

describe('School events — reminders 7 days and 1 day before', () => {
  /** 07:00 in Malaysia on `day` is 23:00 UTC the evening before. */
  const at7 = (day: string) => new Date(`${addDays(day, -1)}T23:00:00Z`);
  const confirmed = (firstDay: string, over: Partial<ReminderState> = {}): ReminderState => ({ status: 'CONFIRMED', firstDay, remindedWeekFor: null, remindedDayFor: null, ...over });
  /** Every reminder due across December at 07:00 each day, each claimed as it's sent. */
  function sentOver(e: ReminderState, from = '2026-12-01', to = '2027-01-31') {
    const sent: string[] = [];
    for (let day = from; day <= to; day = addDays(day, 1)) {
      const due = reminderDue(e, at7(day));
      if (!due) continue;
      sent.push(`${due} ${day}`);
      if (due === 'WEEK') e.remindedWeekFor = e.firstDay; else e.remindedDayFor = e.firstDay;
    }
    return sent;
  }

  it('reminds on 13 and 19 December for an event confirmed on 1 December for the 20th, and on no other day (AC-EV-20)', () => {
    expect(sentOver(confirmed('2026-12-20'))).toEqual(['WEEK 2026-12-13', 'DAY 2026-12-19']);
  });

  it('sends only the 1-day reminder, on 3 December, for an event on the 4th confirmed on the 1st (AC-EV-20)', () => {
    expect(sentOver(confirmed('2026-12-04'))).toEqual(['DAY 2026-12-03']);
  });

  it('sends a reminder from 07:00 Malaysia time on its own day — not at 06:59, and not once that day is over (AC-EV-20)', () => {
    const e = confirmed('2026-12-20');
    expect(reminderDue(e, new Date('2026-12-12T22:59:59Z'))).toBeNull(); // 06:59:59 on 13 Dec in Malaysia
    expect(reminderDue(e, new Date('2026-12-12T23:00:00Z'))).toBe('WEEK');
    expect(reminderDue(e, new Date('2026-12-13T15:59:59Z'))).toBe('WEEK'); // 11:59 PM, still the 13th
    expect(reminderDue(e, new Date('2026-12-13T16:00:00Z'))).toBeNull(); // midnight — the 14th
  });

  it('never sends a reminder twice for the same first day, and sends again for new dates — moved from the 20th to the 27th after the 13th (AC-EV-20)', () => {
    expect(reminderDue(confirmed('2026-12-20', { remindedWeekFor: '2026-12-20' }), at7('2026-12-13'))).toBeNull();
    expect(reminderDue(confirmed('2026-12-20', { remindedDayFor: '2026-12-20' }), at7('2026-12-19'))).toBeNull();
    const moved = confirmed('2026-12-27', { remindedWeekFor: '2026-12-20' });
    expect(sentOver(moved, '2026-12-14')).toEqual(['WEEK 2026-12-20', 'DAY 2026-12-26']);
  });

  it('sends nothing on the first day itself or after it, and nothing two days before — only the 7-day and 1-day days count', () => {
    for (const day of ['2026-12-20', '2026-12-21', '2026-12-18', '2026-12-12', '2026-12-14']) {
      expect(reminderDue(confirmed('2026-12-20'), at7(day)), day).toBeNull();
    }
  });

  it('sends no reminder for a Planning, Postponed or Cancelled event (AC-EV-20)', () => {
    for (const status of ['PLANNING', 'POSTPONED', 'CANCELLED'] as const) expect(sentOver(confirmed('2026-12-20', { status })), status).toEqual([]);
  });

  it('counts back across the new year: an event on 3 January is reminded on 27 December and 2 January', () => {
    expect(sentOver(confirmed('2027-01-03'))).toEqual(['WEEK 2026-12-27', 'DAY 2027-01-02']);
  });

  it('lets a bell sent on a reminder’s own day stand in for it — confirmed at 10:00 on 13 December for the 20th, no 7-day reminder follows, the 19th’s still comes (AC-EV-20)', () => {
    expect(claimsOnTell('2026-12-20', '2026-12-13')).toEqual({ remindedWeekFor: '2026-12-20' });
    expect(claimsOnTell('2026-12-20', '2026-12-19')).toEqual({ remindedDayFor: '2026-12-20' });
    expect(claimsOnTell('2026-12-20', '2026-12-14')).toEqual({});
    const e = confirmed('2026-12-20', claimsOnTell('2026-12-20', '2026-12-13'));
    expect(reminderDue(e, new Date('2026-12-13T02:05:00Z'))).toBeNull(); // 10:05 AM on the 13th
    expect(reminderDue(e, at7('2026-12-19'))).toBe('DAY');
  });
});

describe('School events — days and times in words', () => {
  it('says a time of day with AM and PM: midnight, 9 AM, noon, 11:59 PM', () => {
    expect([0, 540, 720, 1439, 905].map(timeLabel)).toEqual(['12:00 AM', '9:00 AM', '12:00 PM', '11:59 PM', '3:05 PM']);
  });

  it('says when an event is in a bell — one day, days in a month, days across months — with its start time when it has one', () => {
    expect(eventWhenLabel({ firstDay: '2026-12-13', lastDay: '2026-12-13', startMinute: null }, TODAY)).toBe('Sun 13 Dec');
    expect(eventWhenLabel({ firstDay: '2026-12-13', lastDay: '2026-12-13', startMinute: 540 }, TODAY)).toBe('Sun 13 Dec, 9:00 AM');
    expect(eventWhenLabel({ firstDay: '2026-12-11', lastDay: '2026-12-13', startMinute: null }, TODAY)).toBe('Fri 11 – Sun 13 Dec');
    expect(eventWhenLabel({ firstDay: '2026-11-30', lastDay: '2026-12-02', startMinute: 840 }, TODAY)).toBe('Mon 30 Nov – Wed 2 Dec, 2:00 PM');
  });

  it('counts days across months, years and a leap day, forwards and back', () => {
    expect(addDays('2026-11-30', 1)).toBe('2026-12-01');
    expect(addDays('2026-12-31', 1)).toBe('2027-01-01');
    expect(addDays('2027-01-03', -7)).toBe('2026-12-27');
    expect(addDays('2028-02-28', 1)).toBe('2028-02-29');
    expect(addDays('2027-02-28', 1)).toBe('2027-03-01');
    expect(daysBetween('2026-12-01', '2026-12-03')).toBe(2);
    expect(daysBetween('2026-12-01', '2026-12-01')).toBe(0);
    expect(daysBetween('2026-12-03', '2026-12-01')).toBe(-2);
    expect(daysBetween('2026-12-31', '2027-01-01')).toBe(1);
  });

  it('knows a real calendar day: 29 February only in a leap year, no 31 April or month 13', () => {
    expect(isRealDay('2028-02-29')).toBe(true);
    expect(isRealDay('2026-12-01')).toBe(true);
    for (const d of ['2027-02-29', '2026-04-31', '2026-13-01', '2026-00-10', '2026-12-1', '', null, 20261201]) expect(isRealDay(d), String(d)).toBe(false);
  });
});

// ── Yearly event planning (school-events.md §15: BR-EV-33 to 44 and the 2026-12-03 changes; ADR 0024) ─────────────────
// A Tentative status staff can see, a month-only placeholder (stored as the month's first and last day + monthOnly),
// "Not confirmed in time", Confirm needing exact dates and a place, stages shown with the status, and Copy plan's ticks.

/** A month-only event as stored (ADR 0024): the month's first and last day, monthOnly set, no times. */
const monthState = (status: EventState['status'], month: string, place: string | null = null): EventState =>
  ({ status, ...monthBounds(month), boardUntil: null, monthOnly: true, place });
/** The form holding a month (BR-EV-34): the month's bounds, no times. */
const monthForm = (month: string, over: Partial<EventInput> = {}): Partial<EventInput> =>
  ({ ...monthBounds(month), startMinute: null, endMinute: null, monthOnly: true, ...over });

describe('School events — a month instead of dates', () => {
  it('knows a month written as YYYY-MM — month 1 to 12, four-digit year, nothing else', () => {
    for (const m of ['2027-11', '2026-01', '2026-12']) expect(isMonth(m), m).toBe(true);
    for (const m of ['2027-13', '2027-00', '2027-1', '27-11', '2027-11-01', '2027/11', ' 2027-11', '', null, undefined, 202711]) expect(isMonth(m), String(m)).toBe(false);
    expect(monthOf('2027-11-14')).toBe('2027-11');
  });

  it('stores a month as its first and last day — 29 February only in a leap year (2000 and 2028, not 2027 or 2100)', () => {
    expect(monthBounds('2028-02')).toEqual({ firstDay: '2028-02-01', lastDay: '2028-02-29' });
    expect(monthBounds('2000-02')).toEqual({ firstDay: '2000-02-01', lastDay: '2000-02-29' });
    expect(monthBounds('2027-02')).toEqual({ firstDay: '2027-02-01', lastDay: '2027-02-28' });
    expect(monthBounds('2100-02')).toEqual({ firstDay: '2100-02-01', lastDay: '2100-02-28' });
    expect(monthBounds('2026-12')).toEqual({ firstDay: '2026-12-01', lastDay: '2026-12-31' });
    expect(monthBounds('2027-04')).toEqual({ firstDay: '2027-04-01', lastDay: '2027-04-30' });
    expect(monthBounds('2027-01')).toEqual({ firstDay: '2027-01-01', lastDay: '2027-01-31' });
  });

  it('saves an event held as this month or a later one, and refuses a month before this one in Malaysia (BR-EV-7, 34)', () => {
    expect(problem(monthForm('2026-12'))).toBeNull();
    expect(problem(monthForm('2027-11'))).toBeNull();
    expect(problem(monthForm('2026-11'))).toBe('The month can’t be before this month.');
    // Across the new year: on 31 December January is fine; on 1 January December is gone.
    expect(problem(monthForm('2027-01'), undefined, '2026-12-31')).toBeNull();
    expect(problem(monthForm('2026-12'), undefined, '2026-12-31')).toBeNull();
    expect(problem(monthForm('2026-12'), undefined, '2027-01-01')).toBe('The month can’t be before this month.');
  });

  it('refuses times on a month, and a month that isn’t a whole month — 29 February 2027 isn’t one (BR-EV-34)', () => {
    expect(problem(monthForm('2027-11', { startMinute: 540 }))).toBe('A month has no times — choose dates to add them.');
    expect(problem(monthForm('2027-11', { startMinute: 540, endMinute: 600 }))).toBe('A month has no times — choose dates to add them.');
    expect(problem(monthForm('2027-11', { endMinute: 600 }))).toBe('A month has no times — choose dates to add them.');
    expect(problem(monthForm('2027-11', { lastDay: '2027-11-29' }))).toBe('Choose the month.');
    expect(problem(monthForm('2027-11', { firstDay: '2027-11-02' }))).toBe('Choose the month.');
    expect(problem(monthForm('2027-11', { firstDay: '' }))).toBe('Choose the month.');
    expect(problem(monthForm('2028-02'))).toBeNull();
    expect(problem(monthForm('2027-02', { lastDay: '2027-02-29' }))).toBe('Choose the month.');
    // The name still comes first.
    expect(problem(monthForm('2027-11', { title: ' ', startMinute: 540 }))).toBe('Add a name.');
  });

  it('lets a Planning or Tentative event hold a month, never a Confirmed or Postponed one (BR-EV-34)', () => {
    for (const status of ['PLANNING', 'TENTATIVE'] as const) expect(problem(monthForm('2027-11'), state(status, '2026-12-12')), status).toBeNull();
    for (const status of ['CONFIRMED', 'POSTPONED'] as const) {
      expect(problem(monthForm('2027-11'), state(status, '2026-12-12')), status).toBe('A confirmed event needs its exact dates.');
    }
  });

  it('lets an event held as a month that has passed be renamed with its month kept, but not moved to another past month (BR-EV-7, 38)', () => {
    const stale = monthState('TENTATIVE', '2026-11');
    expect(problem(monthForm('2026-11', { title: 'Concert (hall)' }), stale)).toBeNull();
    expect(problem(monthForm('2026-10'), stale)).toBe('The month can’t be before this month.');
    expect(problem(monthForm('2027-01'), stale)).toBeNull();
  });

  it('counts a switch between a month and the same days as a change of date — December’s 1st to 31st can’t be picked on the 3rd (BR-EV-7, 37)', () => {
    const december = monthState('TENTATIVE', '2026-12');
    expect(problem({ firstDay: '2026-12-01', lastDay: '2026-12-31', startMinute: null, endMinute: null }, december, '2026-12-03')).toBe('The date can’t be before today.');
    expect(problem({ firstDay: '2026-12-03', lastDay: '2026-12-31', startMinute: null, endMinute: null }, december, '2026-12-03')).toBeNull();
    // And back: dates in a past-looking range become a month — it's this month, so fine.
    expect(problem(monthForm('2026-12'), state('TENTATIVE', '2026-12-01', '2026-12-31'), '2026-12-03')).toBeNull();
  });

  it('lets a Confirmed or Postponed event’s place change but not be cleared — a Planning or Tentative one may have none (BR-EV-11, AC-EV-31)', () => {
    const KEEP = 'A confirmed event keeps a place — change it rather than clear it.';
    for (const status of ['CONFIRMED', 'POSTPONED'] as const) {
      const e = state(status, '2026-12-12');
      expect(problem({ place: null }, e), `${status} null`).toBe(KEEP);
      expect(problem({ place: '   ' }, e), `${status} blank`).toBe(KEEP);
      expect(problem({ place: 'Field' }, e), `${status} changed`).toBeNull();
    }
    for (const status of ['PLANNING', 'TENTATIVE'] as const) expect(problem({ place: null }, state(status, '2026-12-12')), status).toBeNull();
    // Confirmed before a place was needed (v1.228.0) and never given one: nothing to clear.
    expect(problem({ place: null }, state('CONFIRMED', '2026-12-12', '2026-12-12', null, null))).toBeNull();
  });
});

describe('School events — Tentative and “Not confirmed in time”', () => {
  it('shows a Tentative event on the board until its tentative last day, then makes it overdue — off the board, not past (BR-EV-38, AC-EV-33)', () => {
    const dated = state('TENTATIVE', '2026-11-20', '2026-11-21');
    expect([phaseOf(dated, '2026-11-21'), onBoard(dated, '2026-11-21')]).toEqual(['TENTATIVE', true]);
    expect([phaseOf(dated, '2026-11-22'), onBoard(dated, '2026-11-22')]).toEqual(['OVERDUE', false]);
    const november = monthState('TENTATIVE', '2026-11');
    expect([phaseOf(november, '2026-11-30'), onBoard(november, '2026-11-30')]).toEqual(['TENTATIVE', true]);
    expect([phaseOf(november, '2026-12-01'), onBoard(november, '2026-12-01')]).toEqual(['OVERDUE', false]);
    // Across the new year, and long before its month: Tentative, never "upcoming".
    const december = monthState('TENTATIVE', '2026-12');
    expect([phaseOf(december, '2026-12-31'), phaseOf(december, '2027-01-01')]).toEqual(['TENTATIVE', 'OVERDUE']);
    expect(phaseOf(monthState('TENTATIVE', '2027-11'), TODAY)).toBe('TENTATIVE');
  });

  it('flags a Planning or Tentative event whose month or last day has passed as not confirmed in time — never a Confirmed, Postponed or Cancelled one (BR-EV-38)', () => {
    expect(notConfirmedInTime(monthState('TENTATIVE', '2026-11'), TODAY)).toBe(true);
    expect(notConfirmedInTime(state('PLANNING', '2026-11-25'), TODAY)).toBe(true);
    expect(notConfirmedInTime(state('TENTATIVE', '2026-11-30'), TODAY)).toBe(true);
    expect(notConfirmedInTime(state('TENTATIVE', TODAY), TODAY)).toBe(false);
    expect(notConfirmedInTime(monthState('PLANNING', '2026-12'), TODAY)).toBe(false);
    for (const status of ['CONFIRMED', 'POSTPONED', 'CANCELLED'] as const) expect(notConfirmedInTime(state(status, '2026-11-25'), TODAY), status).toBe(false);
  });

  it('keeps a cancelled Tentative event on the board only to the end of the day it’s cancelled (BR-EV-19, AC-EV-32)', () => {
    expect(boardUntilOnCancel(state('TENTATIVE', '2026-12-12', '2026-12-14'), TODAY)).toBe(TODAY);
    expect(boardUntilOnCancel(monthState('TENTATIVE', '2027-11'), TODAY)).toBe(TODAY);
    expect(boardUntilOnCancel(monthState('TENTATIVE', '2026-11'), TODAY)).toBe(TODAY);
  });

  it('never puts a Tentative event on Home’s Coming up card, nor reminds anyone of it (BR-EV-28, 33, AC-EV-28)', () => {
    const me = { branchIds: ['A'], departmentId: 'ACADEMIC' };
    const tentative: ComingUpCandidate = { id: 'concert', title: 'Concert', status: 'TENTATIVE', firstDay: '2026-12-03', lastDay: '2026-12-03', boardUntil: null, startMinute: null, audience: EVERYONE };
    expect(comingUp([tentative], me, TODAY)).toEqual([]);
    const at7 = (day: string) => new Date(`${addDays(day, -1)}T23:00:00Z`);
    const e: ReminderState = { status: 'TENTATIVE', firstDay: '2026-12-20', remindedWeekFor: null, remindedDayFor: null };
    expect([reminderDue(e, at7('2026-12-13')), reminderDue(e, at7('2026-12-19'))]).toEqual([null, null]);
  });
});

describe('School events — what may be done, with Share and Tentative', () => {
  const ACTIONS: EventAction[] = ['edit', 'share', 'confirm', 'postpone', 'cancel', 'delete'];
  const ONLY_CONFIRMED = 'Only a confirmed event can be postponed.';
  const DELETE_PLANNED = 'A planned event isn’t cancelled — delete it instead.';
  const PASSED = 'The date has passed. Change it to confirm.';
  const EXACT = 'Choose the exact dates to confirm.';
  const PLACE = 'Add the place to confirm.';
  const SHARED = 'This event is already shared.';
  const ONLY_PLANNED = 'Only a planned event can be shared.';
  const NOT_FIXED = 'Its date isn’t fixed yet — move it instead.';
  const CANCEL_IT = 'Cancel it instead.';
  const grid: [string, EventState, (string | null)[]][] = [
    ['Planning, dated, with a place', state('PLANNING', '2026-12-12'), [null, null, null, ONLY_CONFIRMED, DELETE_PLANNED, null]],
    ['Planning, dated today', state('PLANNING', TODAY), [null, null, null, ONLY_CONFIRMED, DELETE_PLANNED, null]],
    ['Planning, no place', state('PLANNING', '2026-12-12', '2026-12-12', null, null), [null, null, PLACE, ONLY_CONFIRMED, DELETE_PLANNED, null]],
    ['Planning, this month only', monthState('PLANNING', '2026-12', 'Hall'), [null, null, EXACT, ONLY_CONFIRMED, DELETE_PLANNED, null]],
    ['Planning, a past month', monthState('PLANNING', '2026-11', 'Hall'), [null, 'The month has passed. Change it to share.', EXACT, ONLY_CONFIRMED, DELETE_PLANNED, null]],
    ['Planning, its day passed', state('PLANNING', '2026-11-30'), [null, 'The date has passed. Change it to share.', PASSED, ONLY_CONFIRMED, DELETE_PLANNED, null]],
    ['Tentative, a month only', monthState('TENTATIVE', '2027-11'), [null, SHARED, EXACT, NOT_FIXED, null, CANCEL_IT]],
    ['Tentative, dated, no place', state('TENTATIVE', '2026-12-12', '2026-12-12', null, null), [null, SHARED, PLACE, NOT_FIXED, null, CANCEL_IT]],
    ['Tentative, dated, blank place', state('TENTATIVE', '2026-12-12', '2026-12-12', null, '   '), [null, SHARED, PLACE, NOT_FIXED, null, CANCEL_IT]],
    ['Tentative, dated, with a place', state('TENTATIVE', '2026-12-12'), [null, SHARED, null, NOT_FIXED, null, CANCEL_IT]],
    ['Tentative, its month passed', monthState('TENTATIVE', '2026-11', 'Hall'), [null, SHARED, EXACT, NOT_FIXED, null, CANCEL_IT]],
    ['Tentative, its dates passed', state('TENTATIVE', '2026-11-20', '2026-11-21'), [null, SHARED, PASSED, NOT_FIXED, null, CANCEL_IT]],
    ['Confirmed, upcoming', state('CONFIRMED', '2026-12-12'), [null, ONLY_PLANNED, 'This event is already confirmed.', null, null, CANCEL_IT]],
    ['Postponed', state('POSTPONED', '2026-12-12'), [null, ONLY_PLANNED, null, ONLY_CONFIRMED, null, CANCEL_IT]],
    ['Postponed, no place', state('POSTPONED', '2026-12-12', '2026-12-12', null, null), [null, ONLY_PLANNED, PLACE, ONLY_CONFIRMED, null, CANCEL_IT]],
    ['Confirmed, past', state('CONFIRMED', '2026-11-28', '2026-11-30'), Array(6).fill('This event has ended.')],
    ['Cancelled', state('CANCELLED', '2026-12-10', '2026-12-12', '2026-12-12'), Array(6).fill('This event was cancelled.')],
  ];

  it('shares only a Planning event whose month or date isn’t past; confirms only with exact dates and a place; never postpones or deletes a Tentative one — each with its reason (BR-EV-9, 11, 20, 33, 36)', () => {
    for (const [label, e, expected] of grid) expect(ACTIONS.map(a => actionProblem(e, a, TODAY)), label).toEqual(expected);
  });

  it('refuses to share an event held as October 2026 on 3 December 2026 (AC-EV-29)', () => {
    expect(actionProblem(monthState('PLANNING', '2026-10'), 'share', '2026-12-03')).toBe('The month has passed. Change it to share.');
    expect(actionProblem(monthState('PLANNING', '2026-12'), 'share', '2026-12-03')).toBeNull();
  });

  it('asks a month-only event for exact dates before it asks for the place (AC-EV-31)', () => {
    expect(actionProblem(monthState('TENTATIVE', '2027-11', null), 'confirm', TODAY)).toBe(EXACT);
    expect(actionProblem(state('TENTATIVE', '2027-11-14', '2027-11-14', null, null), 'confirm', TODAY)).toBe(PLACE);
    expect(actionProblem(state('TENTATIVE', '2027-11-14', '2027-11-14', null, 'Hall'), 'confirm', TODAY)).toBeNull();
  });

  it('still lets a Tentative event whose month has passed be moved or cancelled (BR-EV-18, 38)', () => {
    const stale = monthState('TENTATIVE', '2026-11');
    expect([actionProblem(stale, 'edit', TODAY), actionProblem(stale, 'cancel', TODAY)]).toEqual([null, null]);
  });
});

describe('School events — moving between a month and dates is a change', () => {
  const asMonth = (m: string) => ({ ...monthBounds(m), startMinute: null, endMinute: null, place: null, monthOnly: true });
  const asDays = (firstDay: string, lastDay = firstDay) => ({ firstDay, lastDay, startMinute: null, endMinute: null, place: null });

  it('marks a move from November to October, and between December and its own 1st to 31st, as a change — the same month isn’t (BR-EV-37, AC-EV-30)', () => {
    expect(announces(asMonth('2027-11'), asMonth('2027-10'))).toBe(true);
    expect(announces(asMonth('2026-12'), asDays('2026-12-01', '2026-12-31'))).toBe(true);
    expect(announces(asDays('2026-12-01', '2026-12-31'), asMonth('2026-12'))).toBe(true);
    expect(announces(asMonth('2027-11'), asMonth('2027-11'))).toBe(false);
    expect(announces(asDays('2026-12-12'), { ...asDays('2026-12-12'), monthOnly: false })).toBe(false);
  });
});

describe('School events — clashes with Tentative and month-only events', () => {
  const anna = { branchIds: ['A'], departmentId: 'ACADEMIC' };
  const cand = (id: string, e: EventState, audience = EVERYONE): ClashCandidate => ({ id, ...e, audience });
  const ids = (list: ClashCandidate[]) => list.map(e => e.id);

  it('names a Tentative event on 14 December for Everyone and a Planning one that day for Branch A as clashing, both ways (AC-EV-34)', () => {
    const tentative = cand('tentative', state('TENTATIVE', '2026-12-14'));
    const planning = cand('planning', state('PLANNING', '2026-12-14'), branch('A'));
    expect(ids(clashesOf(tentative, [planning], [anna], TODAY))).toEqual(['planning']);
    expect(ids(clashesOf(planning, [tentative], [anna], TODAY))).toEqual(['tentative']);
  });

  it('never clashes an event held as a month only — it has no days — either way (BR-EV-12, AC-EV-34)', () => {
    const december = cand('december', monthState('TENTATIVE', '2026-12'));
    const planning = cand('planning', state('PLANNING', '2026-12-14'));
    expect(clashesOf(december, [planning], [anna], TODAY)).toEqual([]);
    expect(clashesOf(planning, [december], [anna], TODAY)).toEqual([]);
  });

  it('never clashes a Tentative event whose dates passed unconfirmed (AC-EV-34)', () => {
    const overdue = cand('overdue', state('TENTATIVE', '2026-11-20', '2026-11-21'));
    const fair = cand('fair', state('CONFIRMED', '2026-11-20', '2026-12-05'));
    expect(clashesOf(fair, [overdue], [anna], TODAY)).toEqual([]);
    expect(clashesOf(overdue, [fair], [anna], TODAY)).toEqual([]);
  });
});

describe('School events — the stage shown and who may move it', () => {
  it('shows the event’s stage while it’s Planning, Tentative (overdue too), Confirmed or Postponed; “Completed” once past; none when cancelled (BR-EV-40, AC-EV-36)', () => {
    for (const e of [state('PLANNING', '2026-12-12'), state('TENTATIVE', '2026-12-12'), monthState('TENTATIVE', '2026-11'), state('CONFIRMED', '2026-12-12'),
      state('CONFIRMED', '2026-11-30', '2026-12-02'), state('POSTPONED', '2026-11-12')]) {
      expect(stageShown(e, 'Venue preparation', TODAY), `${e.status} ${e.firstDay}`).toBe('Venue preparation');
    }
    expect(stageShown(state('CONFIRMED', '2026-11-28', '2026-11-30'), 'Venue preparation', TODAY)).toBe('Completed');
    expect(stageShown(state('CONFIRMED', '2026-11-28', '2026-11-30'), null, TODAY)).toBe('Completed');
    expect(stageShown(state('CANCELLED', '2026-12-10', '2026-12-12', '2026-12-12'), 'Venue preparation', TODAY)).toBeNull();
    expect(stageShown(state('CANCELLED', '2026-11-10', '2026-11-12', '2026-11-12'), 'Venue preparation', TODAY)).toBeNull();
  });

  it('counts Planning, Tentative (overdue too), Postponed and not-yet-ended Confirmed events as on a stage — never past or cancelled ones (BR-EV-40)', () => {
    for (const e of [state('PLANNING', '2026-11-12'), monthState('TENTATIVE', '2026-11'), state('TENTATIVE', '2026-12-12'), state('POSTPONED', '2026-11-12'),
      state('CONFIRMED', '2026-12-12'), state('CONFIRMED', '2026-11-30', TODAY)]) {
      expect(onAStage(e, TODAY), `${e.status} ${e.firstDay}`).toBe(true);
    }
    for (const e of [state('CONFIRMED', '2026-11-28', '2026-11-30'), state('CANCELLED', '2026-12-10', '2026-12-12', '2026-12-12'), state('CANCELLED', '2026-11-10', '2026-11-12', '2026-11-12')]) {
      expect(onAStage(e, TODAY), `${e.status} ${e.firstDay}`).toBe(false);
    }
  });

  const inCharge = { isManager: false, switchOn: true, isInCharge: true, mayRead: true, status: 'CONFIRMED' as const, phase: 'UPCOMING' as const };
  const NOT_AVAILABLE = { status: 404, message: 'This event isn’t available.' };

  it('lets the person in charge move the stage while the school’s switch is on — refused when it’s off, and refused to anyone else on the staff (BR-EV-41, AC-EV-37)', () => {
    expect(moveStageRefusal(inCharge)).toBeNull();
    expect(moveStageRefusal({ ...inCharge, status: 'TENTATIVE', phase: 'TENTATIVE' })).toBeNull();
    expect(moveStageRefusal({ ...inCharge, status: 'POSTPONED', phase: 'POSTPONED' })).toBeNull();
    expect(moveStageRefusal({ ...inCharge, switchOn: false })).toEqual({ status: 403, message: 'Only managers can move the stage — the school has turned this off for the person in charge.' });
    expect(moveStageRefusal({ ...inCharge, isInCharge: false })).toEqual({ status: 403, message: 'Only managers or the event’s person in charge can move its stage.' });
  });

  it('answers “not available” to someone on the staff who can’t see the event — a Planning or overdue one, or one not for them — even when it’s cancelled (BR-EV-41, AC-EV-37)', () => {
    expect(moveStageRefusal({ ...inCharge, mayRead: false, status: 'PLANNING', phase: 'PLANNING' })).toEqual(NOT_AVAILABLE);
    expect(moveStageRefusal({ ...inCharge, mayRead: false, status: 'TENTATIVE', phase: 'OVERDUE' })).toEqual(NOT_AVAILABLE);
    expect(moveStageRefusal({ ...inCharge, mayRead: false, status: 'CANCELLED', phase: 'CANCELLED' })).toEqual(NOT_AVAILABLE);
  });

  it('lets a manager move any live event’s stage, but nobody a past or cancelled one’s (BR-EV-40, 41, AC-EV-36)', () => {
    const manager = { ...inCharge, isManager: true, isInCharge: false, mayRead: false, switchOn: false };
    for (const [status, phase] of [['PLANNING', 'PLANNING'], ['TENTATIVE', 'TENTATIVE'], ['TENTATIVE', 'OVERDUE'], ['CONFIRMED', 'ON'], ['POSTPONED', 'POSTPONED']] as const) {
      expect(moveStageRefusal({ ...manager, status, phase }), `${status} ${phase}`).toBeNull();
    }
    for (const who of [manager, inCharge]) {
      expect(moveStageRefusal({ ...who, status: 'CANCELLED', phase: 'CANCELLED' })).toEqual({ status: 400, message: 'This event was cancelled.' });
      expect(moveStageRefusal({ ...who, status: 'CANCELLED', phase: 'PAST' })).toEqual({ status: 400, message: 'This event was cancelled.' });
      expect(moveStageRefusal({ ...who, status: 'CONFIRMED', phase: 'PAST' })).toEqual({ status: 400, message: 'This event has ended.' });
    }
  });
});

describe('School events — the year plan: copying and months in words', () => {
  it('ticks Confirmed (past included) and Tentative events to copy — not Planning, Postponed, Cancelled or one already copied (BR-EV-45, AC-EV-39)', () => {
    const copied = new Set(['already']);
    const ticks = (['CONFIRMED', 'TENTATIVE', 'PLANNING', 'POSTPONED', 'CANCELLED'] as const).map(status => copyPlanTicked({ id: status, status }, copied));
    expect(ticks).toEqual([true, true, false, false, false]);
    expect(copyPlanTicked({ id: 'already', status: 'CONFIRMED' }, copied)).toBe(false);
  });

  it('copies an event into the same month a year on — 31 December into December, 29 February into February (BR-EV-45)', () => {
    expect(monthNextYear('2026-11-12')).toBe('2027-11');
    expect(monthNextYear('2026-12-31')).toBe('2027-12');
    expect(monthNextYear('2026-01-01')).toBe('2027-01');
    expect(monthNextYear('2028-02-29')).toBe('2029-02');
  });

  it('names a month alone in this year and with its year otherwise — across the new year too', () => {
    expect(monthLabel('2026-11', TODAY)).toBe('November');
    expect(monthLabel('2026-12', TODAY)).toBe('December');
    expect(monthLabel('2027-11', TODAY)).toBe('November 2027');
    expect(monthLabel('2027-01', '2026-12-31')).toBe('January 2027');
    expect(monthLabel('2027-01', '2027-01-01')).toBe('January');
  });

  it('says a month-only event in a bell as its month — never as its 1st to its last day (BR-EV-29, AC-EV-28)', () => {
    expect(eventWhenLabel({ ...monthBounds('2026-12'), startMinute: null, monthOnly: true }, TODAY)).toBe('December');
    expect(eventWhenLabel({ ...monthBounds('2027-11'), startMinute: null, monthOnly: true }, TODAY)).toBe('November 2027');
    expect(eventWhenLabel({ ...monthBounds('2027-01'), startMinute: null, monthOnly: true }, '2026-12-31')).toBe('January 2027');
    expect(eventWhenLabel({ ...monthBounds('2026-12'), startMinute: null, monthOnly: false }, TODAY)).toBe('Tue 1 – Thu 31 Dec');
  });

  it('sends screens a month-only event as its month with no days or times, and a dated one as its days and times with no month (ADR 0024)', () => {
    expect(wireWhen({ ...monthBounds('2027-11'), startMinute: 540, endMinute: 600, place: 'Hall', monthOnly: true }))
      .toEqual({ month: '2027-11', firstDay: null, lastDay: null, startMinute: null, endMinute: null });
    expect(wireWhen({ firstDay: '2026-12-12', lastDay: '2026-12-13', startMinute: 540, endMinute: null, place: 'Hall' }))
      .toEqual({ month: null, firstDay: '2026-12-12', lastDay: '2026-12-13', startMinute: 540, endMinute: null });
  });
});
