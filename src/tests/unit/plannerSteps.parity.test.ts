import { describe, it, expect } from 'vitest';
import { existsSync } from 'fs';
import path from 'path';
import {
  MAX_BLOCK_MINUTES, MIN_BLOCK_MINUTES, mostAtOnce, subjectTimeProblems, subjectWindowProblem, type PlanBlock,
} from '../../services/planner/rules.logic.js';
import { SLOT_MINUTES } from '../../services/planner/autoPlan.logic.js';

// Three Planner rules have a copy in the browser, so a drag is refused before it is sent and a form keeps Save off with
// the server's own words (ADR 0057, 0058; operations-planner.md BR-PLAN-11, 113, 118, 120): a subject's allowed time
// (plannerRules.ts subjectTimeProblem), what an allowed time may be saved as (subjectPeriod.ts periodProblem), and how
// many people are on a task at one moment (taskRules.ts mostAtOnce) — plus the step and the shortest / longest block. If
// a copy drifted, the screen would let through what the server refuses, or refuse what it takes. This loads the
// screens' own files and feeds both the same cases. Skipped where the frontend source isn't present (the test server).

// Tests run from the kindercore-backend folder.
const PLANNER = path.resolve('../kindercore-frontend/src/pages/planner');
const file = (name: string) => path.join(PLANNER, name);
// A plain path: a file URL would encode the space in the folder name, which the test runner can't load.
const load = async <T>(name: string) => (await import(/* @vite-ignore */ file(name).split(path.sep).join('/'))) as T;

type SubjectLike = { name: string; allowedStartMinute: number | null; allowedEndMinute: number | null };
interface Rules { subjectTimeProblem: (s: SubjectLike | null, start: number, duration: number) => string | null }
interface Period { periodProblem: (p: { only: boolean; start: number | null; end: number | null }, lesson: number | null) => string | null }
type Span = { dayOfWeek: number; startMinute: number; durationMinutes: number; teacherId: string | null; assignedTeacherIds: string[] | null };
interface Tasks { mostAtOnce: (b: Span, others: Span[]) => number }
interface Style { MIN_BLOCK_MINUTES: number; MAX_BLOCK_MINUTES: number; LENGTH_STEP_MINUTES: number; LENGTH_CHOICES: readonly number[] }
interface Timeline { SNAP_MINUTES: number }

const present = ['plannerRules.ts', 'subjectPeriod.ts', 'taskRules.ts', 'plannerStyle.ts', 'timeline.ts'].every(f => existsSync(file(f)));

describe.skipIf(!present)('Planner — the browser’s copies of the 15-minute and allowed-time rules are the server’s', () => {
  it('snaps to the same quarter hour Auto-plan steps by, and offers lengths of exactly 15 min to 4 h', async () => {
    const [style, timeline] = await Promise.all([load<Style>('plannerStyle.ts'), load<Timeline>('timeline.ts')]);
    expect([timeline.SNAP_MINUTES, style.MIN_BLOCK_MINUTES, style.MAX_BLOCK_MINUTES]).toEqual([SLOT_MINUTES, MIN_BLOCK_MINUTES, MAX_BLOCK_MINUTES]);
    expect(style.LENGTH_CHOICES[0]).toBe(MIN_BLOCK_MINUTES);
    expect(style.LENGTH_CHOICES.at(-1)).toBe(MAX_BLOCK_MINUTES);
    expect(style.LENGTH_CHOICES).toHaveLength(16);
  });

  it('refuses the same lessons outside a subject’s allowed time, in the same words — "Music is taught only 8 AM–10 AM."', async () => {
    const { subjectTimeProblem } = await load<Rules>('plannerRules.ts');
    const subjects: SubjectLike[] = [
      { name: 'Music', allowedStartMinute: 480, allowedEndMinute: 600 },
      { name: 'Art', allowedStartMinute: 495, allowedEndMinute: 1440 },
      { name: 'Math', allowedStartMinute: null, allowedEndMinute: null },
      { name: 'Half', allowedStartMinute: 480, allowedEndMinute: null },
    ];
    let compared = 0;
    for (const s of subjects) {
      const ctx = { subjects: new Map([['s', { id: 's', branchId: null, defaultDuration: 60, classLessons: {}, ...s }]]) };
      for (const start of [450, 480, 495, 540, 555, 600, 780, 1380]) {
        for (const duration of [15, 45, 60, 120]) {
          const server = subjectTimeProblems({ subjectId: 's', taskId: null, startMinute: start, durationMinutes: duration }, ctx)[0] ?? null;
          expect(subjectTimeProblem(s, start, duration), `${s.name} ${start}+${duration}`).toBe(server);
          compared += server ? 1 : 0;
        }
      }
    }
    expect(compared).toBeGreaterThan(20);
    expect(subjectTimeProblem(subjects[0], 555, 60)).toBe('Music is taught only 8 AM–10 AM.');
    // The end of the day, 1440, reads "12 AM" in both.
    expect(subjectTimeProblem(subjects[1], 480, 60)).toBe('Art is taught only 8:15 AM–12 AM.');
  });

  it('says the same about an allowed time as it would be saved — both times or neither, the end after the start, room for one lesson', async () => {
    const { periodProblem } = await load<Period>('subjectPeriod.ts');
    const windows: [number | null, number | null][] = [[null, null], [480, null], [null, 600], [600, 600], [600, 480], [480, 525], [480, 540], [480, 600], [495, 1440]];
    for (const [start, end] of windows) {
      for (const lesson of [null, 15, 45, 60, 90, 135]) {
        expect(periodProblem({ only: true, start, end }, lesson), `${start}–${end} for ${lesson}`).toBe(subjectWindowProblem(start, end, lesson));
      }
    }
    expect(periodProblem({ only: true, start: 480, end: 525 }, 60)).toBe('The allowed time is shorter than one lesson (1 h).');
    // "Any time" saves no window at all.
    expect(periodProblem({ only: false, start: 480, end: 490 }, 60)).toBeNull();
  });

  it('counts the same number of people at one moment — chained lunches are 2, a block with two teachers is 2', async () => {
    const { mostAtOnce: screen } = await load<Tasks>('taskRules.ts');
    const b = (start: number, duration: number, teacherId: string | null, extra: string[] = [], day = 0): PlanBlock =>
      ({ branchId: 'a', dayOfWeek: day, startMinute: start, durationMinutes: duration, teacherId, assignedTeacherIds: extra, subjectId: null, taskId: 'lunch', classroomId: null });
    const weeks: PlanBlock[][] = [
      [b(720, 60, 'a'), b(765, 60, 'b'), b(810, 60, 'c')],
      [b(720, 60, 'a', ['b']), b(750, 30, 'c')],
      [b(720, 60, 'a'), b(720, 60, 'b', [], 1), b(690, 30, null, ['c', 'd'])],
      [],
    ];
    const probes = [b(720, 60, 'x'), b(735, 60, 'x'), b(810, 60, 'x'), b(700, 150, 'x'), b(600, 30, 'x')];
    for (const week of weeks) {
      // The browser's copy is given that day's blocks only (its one caller, taskProblem, picks them); the server's checks the day itself.
      for (const probe of probes) expect(screen(probe, week.filter(o => o.dayOfWeek === probe.dayOfWeek)), JSON.stringify({ probe, week })).toBe(mostAtOnce(probe, week));
    }
    expect(screen(b(720, 150, 'x'), weeks[0])).toBe(2);
    expect(screen(b(720, 60, 'x'), weeks[1])).toBe(3);
  });
});
