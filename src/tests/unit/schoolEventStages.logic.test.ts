import { describe, it, expect } from 'vitest';
import { COMPLETED_STAGE, STAGE_NAME_MAX, STARTING_STAGES, inChargeMovesStage, stageDeleteRefusal, stageNameRefusal } from '../../services/schoolEventStages.logic.js';
import { listNameProblem } from '../../services/listOrder.logic.js';

// School event stages (school-events.md BR-EV-39, 40; AC-EV-35; ADR 0024): the school's ordered list of preparation stages —
// the starting list, the name rule (required, up to 60, unique ignoring capitals and spaces at either end, never
// "Completed", which a past event shows by itself), and when a stage can't be deleted. Plus the name rule every
// school-kept list shares (listOrder.logic), which notice categories now use too.

const LIST = STARTING_STAGES.map((name, i) => ({ id: `stage-${i + 1}`, name, sortOrder: i }));

describe('School event stages — the starting list and names', () => {
  it('starts with Initial planning, Program design, Student preparation & material readiness and Venue preparation, in that order — no “Completed” (AC-EV-35)', () => {
    expect([...STARTING_STAGES]).toEqual(['Initial planning', 'Program design', 'Student preparation & material readiness', 'Venue preparation']);
    expect(STARTING_STAGES.some(s => s.toLowerCase() === COMPLETED_STAGE.toLowerCase())).toBe(false);
    expect(STARTING_STAGES.every(s => s.length <= STAGE_NAME_MAX)).toBe(true);
  });

  it('refuses “Completed” in any capitals or with spaces round it — a past event shows it on its own (BR-EV-39, 40, AC-EV-35)', () => {
    const reserved = { status: 400, message: '“Completed” is shown on its own once an event has ended — pick another name.' };
    for (const name of ['Completed', ' completed ', 'COMPLETED']) expect(stageNameRefusal(name, LIST, null), name).toEqual(reserved);
    expect(stageNameRefusal('Completed', LIST, 'stage-2')).toEqual(reserved);
    expect(stageNameRefusal('Completed checks', LIST, null)).toBeNull();
  });

  it('asks for a name of at most 60 characters once trimmed, as bad input (400) (BR-EV-39)', () => {
    expect(stageNameRefusal('   ', LIST, null)).toEqual({ status: 400, message: 'Give the stage a name.' });
    expect(stageNameRefusal('x'.repeat(61), LIST, null)).toEqual({ status: 400, message: 'Keep the name to 60 characters (now 61).' });
    expect(stageNameRefusal(` ${'x'.repeat(60)} `, LIST, null)).toBeNull();
  });

  it('refuses “ venue preparation ” beside “Venue preparation” as a clash (409) — but a stage may keep its own name (AC-EV-35)', () => {
    expect(stageNameRefusal(' venue preparation ', LIST, null)).toEqual({ status: 409, message: 'There\'s already a stage called “venue preparation”.' });
    expect(stageNameRefusal('VENUE PREPARATION', LIST, 'stage-4')).toBeNull();
    expect(stageNameRefusal('Program design', LIST, 'stage-4')).toEqual({ status: 409, message: 'There\'s already a stage called “Program design”.' });
    expect(stageNameRefusal('Rehearsals', LIST, null)).toBeNull();
  });
});

describe('School event stages — deleting one', () => {
  it('keeps the last stage — every event is on one (AC-EV-35)', () => {
    expect(stageDeleteRefusal('stage-1', undefined, [LIST[0]], 0)).toEqual({ status: 409, message: 'Keep at least one stage — every event is on one.' });
  });

  it('deletes a stage no live event is on, and answers 404 for one already gone', () => {
    expect(stageDeleteRefusal('stage-2', undefined, LIST, 0)).toBeNull();
    expect(stageDeleteRefusal('stage-gone', undefined, LIST, 0)).toEqual({ status: 404, message: 'That stage no longer exists.' });
  });

  it('asks where the events on it go — “1 event is on it”, “3 events are on it” — and takes only another stage still on the list (AC-EV-35)', () => {
    expect(stageDeleteRefusal('stage-2', undefined, LIST, 1)).toEqual({ status: 409, message: '1 event is on it — pick a stage to move it to.' });
    expect(stageDeleteRefusal('stage-2', undefined, LIST, 3)).toEqual({ status: 409, message: '3 events are on it — pick a stage to move them to.' });
    const pickAnother = { status: 400, message: 'Pick another stage to move its events to.' };
    expect(stageDeleteRefusal('stage-2', 'stage-2', LIST, 3)).toEqual(pickAnother);
    expect(stageDeleteRefusal('stage-2', 'stage-gone', LIST, 3)).toEqual(pickAnother);
    expect(stageDeleteRefusal('stage-2', 'stage-3', LIST, 3)).toBeNull();
  });
});

describe('School event stages — the school’s switch for the person in charge', () => {
  it('is on until the school turns it off — no setting, true or anything else is on; false, stored or as the text "false", is off (BR-EV-41)', () => {
    for (const stored of [undefined, null, true, 'true', 1]) expect(inChargeMovesStage(stored), String(stored)).toBe(true);
    for (const stored of [false, 'false']) expect(inChargeMovesStage(stored), String(stored)).toBe(false);
  });
});

describe('A school-kept list — the name rule they share', () => {
  const others = [{ id: 'a', name: 'Sports' }, { id: 'b', name: ' Music ' }];
  const rule = { max: 10, noun: 'thing' };

  it('names the kind of item in each message, counts the trimmed length, and ignores capitals and spaces at either end when comparing', () => {
    expect(listNameProblem('', others, null, rule)).toBe('Give the thing a name.');
    expect(listNameProblem(` ${'x'.repeat(11)} `, others, null, rule)).toBe('Keep the name to 10 characters (now 11).');
    expect(listNameProblem(` ${'x'.repeat(10)} `, others, null, rule)).toBeNull();
    expect(listNameProblem('music', others, null, rule)).toBe('There\'s already a thing called “music”.');
    expect(listNameProblem(' SPORTS ', others, undefined, rule)).toBe('There\'s already a thing called “SPORTS”.');
  });

  it('lets an item keep its own name when renamed', () => {
    expect(listNameProblem('sports', others, 'a', rule)).toBeNull();
    expect(listNameProblem('sports', others, 'b', rule)).toBe('There\'s already a thing called “sports”.');
  });
});
