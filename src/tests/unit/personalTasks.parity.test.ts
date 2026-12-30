import { describe, it, expect } from 'vitest';
import { existsSync } from 'fs';
import path from 'path';
import * as server from '../../services/personalTasks.logic.js';

// The personal-task form works out in the browser whether Save is on (personalTaskForm.ts), while the server decides by its
// own copy of the same rules (personalTasks.logic, personal-tasks.md BR-PTASK-1 to 3, 11, 16). If the two ever differ, a
// person sees Save on and gets refused, or Save off for a task the server would take. This runs the form's own code next to
// the server's over thousands of tasks. Skipped where the frontend source isn't present (e.g. the test server).

// Tests run from the kindercore-backend folder.
const FORM = path.resolve('../kindercore-frontend/src/pages/timetable/personalTaskForm.ts');

/** What the test uses from the form's rules (typed here: the backend can't type-check the frontend's files). */
interface FormRules {
  TITLE_MAX: number; MIN_TASK_MINUTES: number; MINUTE_STEP: number; MAX_PER_DAY: number;
  allowedHours(w: server.WorkHours): { startMinute: number; endMinute: number };
  isOffDay(w: server.WorkHours, day: number): boolean;
  draftProblems(d: { title: string; dayOfWeek: number | null; startMinute: number | null; endMinute: number | null }, w: server.WorkHours, othersOnDay: number, titleTouched: boolean): { title?: unknown; day?: unknown; time?: unknown };
  isValid(p: { title?: unknown; day?: unknown; time?: unknown }): boolean;
}
// A plain path: a file URL would encode the space in the folder name, which the test runner can't load.
const loadForm = async () => (await import(/* @vite-ignore */ FORM.split(path.sep).join('/'))) as FormRules;
/** Where the form gets its clock (the planner's shared one) — it writes the hours in the form's reasons. */
const TIMELINE = path.resolve('../kindercore-frontend/src/pages/planner/timeline.ts');
const loadClock = async () => ((await import(/* @vite-ignore */ TIMELINE.split(path.sep).join('/'))) as { clock(m: number): string }).clock;

const at = (h: number, m = 0) => h * 60 + m;
/** Working hours as HR may leave them: set, half-hours, nothing set, only one end set, an end before the start, days off. */
const WORK: server.WorkHours[] = [
  { startMinute: at(8), endMinute: at(17), days: [] },
  { startMinute: at(8, 30), endMinute: at(17, 30), days: [0, 1, 2, 3] },
  { startMinute: null, endMinute: null, days: [] },
  { startMinute: null, endMinute: null, days: [0, 1, 2] },
  { startMinute: at(8), endMinute: null, days: [1, 3] },
  { startMinute: null, endMinute: at(15), days: [] },
  { startMinute: at(17), endMinute: at(8), days: [] },
  { startMinute: at(8), endMinute: at(8), days: [4] },
];

describe.skipIf(!existsSync(FORM))('Personal tasks — the form and the server use the same rules', () => {
  it('has the same title limit (80), 15-minute shortest task, 5-minute step and 20 tasks a day', async () => {
    const form = await loadForm();
    expect([form.TITLE_MAX, form.MIN_TASK_MINUTES, form.MINUTE_STEP, form.MAX_PER_DAY])
      .toEqual([server.TITLE_MAX, server.MIN_TASK_MINUTES, server.MINUTE_STEP, server.MAX_PER_DAY]);
  });

  it('allows the same hours — their working hours when both are set and the end is later, else 7 AM–7 PM', async () => {
    const form = await loadForm();
    for (const work of WORK) expect(form.allowedHours(work), JSON.stringify(work)).toEqual(server.allowedHours(work));
    expect(form.allowedHours({ startMinute: null, endMinute: null, days: [] })).toEqual(server.DEFAULT_DAY);
  });

  it('treats the same days as days off — none set means every weekday is a working day', async () => {
    const form = await loadForm();
    for (const work of WORK) {
      for (let day = 0; day < server.SCHOOL_DAYS; day++) {
        const serverOff = server.fieldsProblem({ title: 'x', dayOfWeek: day, startMinute: server.allowedHours(work).startMinute, durationMinutes: 15 }, work)?.startsWith('You don\'t work') ?? false;
        expect(form.isOffDay(work, day), `${JSON.stringify(work)} day ${day}`).toBe(serverOff);
      }
    }
  });

  it('turns Save on for exactly the tasks the server accepts — titles, days, times and hours, over thousands of tasks', async () => {
    const form = await loadForm();
    const titles = ['', '   ', 'Mark workbooks', 'x'.repeat(80), ` ${'x'.repeat(80)} `, 'x'.repeat(81)];
    const starts = [at(6, 30), at(7), at(7, 55), at(8), at(8, 2), at(8, 30), at(14), at(16), at(16, 30), at(18, 30), at(19)];
    const lengths = [-10, 0, 3, 4, 5, 7, 10, 14, 15, 20, 60, 65, 9 * 60, 12 * 60];
    const differ: string[] = [];
    let checked = 0;
    for (const work of WORK) for (const title of titles) for (let day = 0; day < server.SCHOOL_DAYS; day++) for (const startMinute of starts) for (const durationMinutes of lengths) {
      const onServer = server.fieldsProblem({ title, dayOfWeek: day, startMinute, durationMinutes }, work) === null;
      const draft = { title, dayOfWeek: day, startMinute, endMinute: startMinute + durationMinutes };
      const onForm = form.isValid(form.draftProblems(draft, work, 0, true)) && !!title.trim();
      if (onServer !== onForm) differ.push(`${JSON.stringify(work)} ${JSON.stringify(draft)}: server ${onServer}, form ${onForm}`);
      checked += 1;
    }
    expect(differ.slice(0, 10)).toEqual([]);
    expect(checked).toBe(WORK.length * titles.length * 5 * starts.length * lengths.length);
  });

  it('stops a day at 20 tasks on both — 19 others leave room, 20 don’t', async () => {
    const form = await loadForm();
    const work = WORK[0];
    const draft = { title: 'Mark workbooks', dayOfWeek: 1, startMinute: at(9), endMinute: at(10) };
    for (const others of [0, 19, 20, 25]) {
      const onServer = server.overDayLimit(Array.from({ length: others }, () => ({ dayOfWeek: 1 })), 1);
      expect(!!form.draftProblems(draft, work, others, true).day, `${others} others`).toBe(onServer);
    }
  });

  it('writes every time of day the same way — 12 AM at midnight (start or end of the day), 12 PM at noon, 2:30 PM', async () => {
    const clock = await loadClock();
    expect([0, at(12), at(14, 30), at(24)].map(clock)).toEqual(['12 AM', '12 PM', '2:30 PM', '12 AM']);
    const differ: string[] = [];
    for (let m = 0; m <= at(24); m += server.MINUTE_STEP) if (clock(m) !== server.clock(m)) differ.push(`${m}: form ${clock(m)}, server ${server.clock(m)}`);
    expect(differ).toEqual([]);
  });
});
