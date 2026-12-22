import { describe, it, expect } from 'vitest';
import { existsSync } from 'fs';
import path from 'path';
import * as server from '../../services/planner/lunchParts.logic.js';

// A teacher's lunch break in parts (FB-126; ADR 0053; operations-planner.md BR-PLAN-100 to 106): HR sets the length, a
// planner picks 1, 2 or 3 equal parts of at least 15 minutes. A saved split that no longer fits is planned as one break and
// kept. Placed lunch blocks that no longer fit are only flagged, never refused (BR-PLAN-105).

const { lunchSplitsFor, lunchPlanOf, lunchPartsProblem, missingLunchParts, lunchMismatches, lunchShape } = server;
const LUNCH = 'k-lunch';
const mei = (over: Partial<server.LunchTeacher> = {}): server.LunchTeacher => ({ id: 'mei', name: 'Mei', workDays: [], parts: 2, partMinutes: 30, ...over });
const part = (id: string, day: number, start: number, minutes = 30, over: Partial<server.LunchBlock> = {}): server.LunchBlock =>
  ({ id, dayOfWeek: day, startMinute: start, durationMinutes: minutes, taskId: LUNCH, teacherId: 'mei', assignedTeacherIds: [], ...over });

describe('Lunch in parts — which splits a length offers', () => {
  it('offers only the splits into equal parts of at least 15 minutes, and none for no lunch break', () => {
    expect(lunchSplitsFor(0)).toEqual([]);
    expect(lunchSplitsFor(null)).toEqual([]);
    expect(lunchSplitsFor(14)).toEqual([1]);   // too short to split, still one break
    expect(lunchSplitsFor(15)).toEqual([1]);
    expect(lunchSplitsFor(30)).toEqual([1, 2]);
    expect(lunchSplitsFor(45)).toEqual([1, 3]); // 2 × 22.5 isn't a whole number of minutes
    expect(lunchSplitsFor(60)).toEqual([1, 2, 3]);
    expect(lunchSplitsFor(61)).toEqual([1]);
    expect(lunchSplitsFor(90)).toEqual([1, 2, 3]);
  });

  it('plans the saved split while it fits, falls back to one break when HR’s length no longer fits it, and back again when it does', () => {
    expect(lunchPlanOf({ lunchMinutes: 60, lunchParts: 2 })).toEqual({ parts: 2, partMinutes: 30, fellBack: false });
    expect(lunchPlanOf({ lunchMinutes: 45, lunchParts: 2 })).toEqual({ parts: 1, partMinutes: 45, fellBack: true });
    // The saved choice is kept, so the same 2 comes back when the length is 60 again.
    expect(lunchPlanOf({ lunchMinutes: 60, lunchParts: 2 })).toEqual({ parts: 2, partMinutes: 30, fellBack: false });
    expect(lunchPlanOf({ lunchMinutes: 60, lunchParts: null })).toEqual({ parts: 1, partMinutes: 60, fellBack: false });
    expect(lunchPlanOf({ lunchMinutes: 0, lunchParts: 2 })).toEqual({ parts: 0, partMinutes: 0, fellBack: false });
  });

  it('refuses a split the length can’t take, in words, and any split of no lunch break', () => {
    expect(lunchPartsProblem(60, 3)).toBeNull();
    expect(lunchPartsProblem(45, 2)).toBe('45 min can’t be split into 2 equal parts of at least 15 min.');
    expect(lunchPartsProblem(20, 2)).toBe('20 min can’t be split into 2 equal parts of at least 15 min.');
    expect(lunchPartsProblem(0, 1)).toBeNull();
    expect(lunchPartsProblem(0, 2)).toBe('There’s no lunch break to split.');
  });

  it('words a split as one break or as parts', () => {
    expect(lunchShape(1, 60)).toBe('one 60-min break');
    expect(lunchShape(2, 30)).toBe('2 × 30 min');
  });
});

describe('Lunch in parts — the quiet flags', () => {
  it('finds each working day with fewer parts placed than planned, counting parts at every branch, inside the lunch task’s days', () => {
    const blocks = [part('a', 0, 720), part('b', 0, 780), part('c', 1, 720, 30, { teacherId: null, assignedTeacherIds: ['mei'] })];
    expect(missingLunchParts(mei(), blocks, LUNCH)).toEqual([
      { day: 1, placed: 1, parts: 2 }, { day: 2, placed: 0, parts: 2 }, { day: 3, placed: 0, parts: 2 }, { day: 4, placed: 0, parts: 2 },
    ]);
    // Only their working days, and only the days the lunch task runs.
    expect(missingLunchParts(mei({ workDays: [0, 1, 2] }), blocks, LUNCH, [1, 2, 3])).toEqual([{ day: 1, placed: 1, parts: 2 }, { day: 2, placed: 0, parts: 2 }]);
    expect(missingLunchParts(mei(), blocks, null)).toEqual([]);
    expect(missingLunchParts(mei({ parts: 0, partMinutes: 0 }), blocks, LUNCH)).toEqual([]);
  });

  it('flags placed lunch blocks that no longer fit the split — the wrong length, or one more than planned that day', () => {
    // HR changed Mei to 45 min: her 2 × 30 no longer fit.
    const after45 = lunchMismatches(mei({ parts: 1, partMinutes: 45 }), [part('a', 0, 720), part('b', 0, 780)], LUNCH);
    expect([...after45]).toEqual([['a', 'Mei’s lunch is now planned as one 45-min break.'], ['b', 'Mei’s lunch is now planned as one 45-min break.']]);
    // Three 30-minute parts where two are planned: only the latest is flagged.
    const extra = lunchMismatches(mei(), [part('a', 2, 720), part('c', 2, 840), part('b', 2, 780)], LUNCH);
    expect([...extra]).toEqual([['c', 'Mei has more lunch parts than planned on Wednesday.']]);
    expect([...lunchMismatches(mei({ parts: 0, partMinutes: 0 }), [part('a', 0, 720)], LUNCH)]).toEqual([['a', 'Mei has no lunch break now.']]);
    expect(lunchMismatches(mei(), [part('a', 0, 720), part('b', 0, 780)], LUNCH).size).toBe(0);
    expect(lunchMismatches(mei(), [part('a', 0, 720, 45)], null).size).toBe(0);
  });
});

// The browser plans and flags lunch with its own copy (kindercore-frontend/src/pages/planner/lunchParts.ts; ADR 0010). If
// the two drift, the Planner offers a split the server refuses, or flags blocks the server plans as fine. Skipped where the
// frontend source isn't present (e.g. the test server).
const BROWSER = path.resolve('../kindercore-frontend/src/pages/planner/lunchParts.ts');
const loadBrowser = async () => (await import(/* @vite-ignore */ BROWSER.split(path.sep).join('/'))) as typeof server;

describe.skipIf(!existsSync(BROWSER))('Lunch in parts — the Planner and the server agree', () => {
  it('offers the same splits, plans the same parts and words the same refusals and flags as the server, for every length from 0 to 120 min', async () => {
    const browser = await loadBrowser();
    expect([browser.MAX_LUNCH_PARTS, browser.MIN_LUNCH_PART_MINUTES]).toEqual([server.MAX_LUNCH_PARTS, server.MIN_LUNCH_PART_MINUTES]);
    for (let minutes = 0; minutes <= 120; minutes++) {
      expect(browser.lunchSplitsFor(minutes), `${minutes}`).toEqual(server.lunchSplitsFor(minutes));
      for (const parts of [null, 1, 2, 3]) {
        expect(browser.lunchPlanOf({ lunchMinutes: minutes, lunchParts: parts }), `${minutes} ${parts}`).toEqual(server.lunchPlanOf({ lunchMinutes: minutes, lunchParts: parts }));
        if (parts) expect(browser.lunchPartsProblem(minutes, parts), `${minutes} ${parts}`).toBe(server.lunchPartsProblem(minutes, parts));
      }
    }
    const blocks = [part('a', 0, 720), part('b', 0, 780), part('c', 0, 840), part('d', 1, 720, 45), part('e', 3, 700, 15)];
    for (const t of [mei(), mei({ parts: 1, partMinutes: 45 }), mei({ parts: 3, partMinutes: 15, workDays: [0, 1, 3] }), mei({ parts: 0, partMinutes: 0 })]) {
      expect([...browser.lunchMismatches(t, blocks, LUNCH)]).toEqual([...server.lunchMismatches(t, blocks, LUNCH)]);
      expect(browser.missingLunchParts(t, blocks, LUNCH, [0, 1, 2])).toEqual(server.missingLunchParts(t, blocks, LUNCH, [0, 1, 2]));
    }
  });
});
