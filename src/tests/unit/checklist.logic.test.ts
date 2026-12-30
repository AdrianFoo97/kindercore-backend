import { describe, it, expect } from 'vitest';
import {
  HR_LIST, OWN_LIST, STUDENT_LIST, checklistKindOf, checklistLinkProblem, checklistProgressItemSchema, checklistTemplateProblem, freshChecklist,
  parseChecklistProgress, parseChecklistTemplate, parseWhen, storedLinksOf, whenKey, whenProblem, WHEN_UNITS,
} from '../../services/checklist.logic.js';

describe('Onboarding checklists — items with a link button', () => {
  it('accepts web addresses and pages in the app, and refuses anything else', () => {
    expect(checklistLinkProblem('https://forms.gle/abc')).toBeNull();
    expect(checklistLinkProblem('/teachers/t1/my-career')).toBeNull();
    expect(checklistLinkProblem('javascript:alert(1)')).toMatch(/https:\/\//);
    expect(checklistLinkProblem('http://forms.gle/abc')).toMatch(/https:\/\//); // https only (SECURITY.md)
    expect(checklistLinkProblem('//evil.example')).toMatch(/https:\/\//);
    expect(checklistLinkProblem('  ')).toMatch(/Add the link/);
  });

  it('reads a template or someone’s ticked copy stored with an http button, button and all — the task and tick kept — and that copy saves again', () => {
    const OLD = { task: 'EPF form', linkLabel: 'Open form', linkUrl: 'http://kwsp.gov.my' };
    expect(parseChecklistTemplate(JSON.stringify([OLD]))).toEqual([OLD]);
    const ticked = parseChecklistProgress(JSON.stringify([{ ...OLD, done: true }]));
    expect(ticked).toEqual([{ ...OLD, done: true }]);
    // The body's shape takes the old button; the server then checks it against what's saved (students.onboardingLinks).
    expect(checklistProgressItemSchema.safeParse(ticked[0]).success).toBe(true);
    expect(checklistTemplateProblem(ticked, STUDENT_LIST, storedLinksOf(ticked))).toBeNull();
  });

  it('needs text on every item, and a label plus a safe link on any button', () => {
    expect(checklistTemplateProblem(['Sign contract', { task: 'EPF form', linkLabel: 'Open form', linkUrl: 'https://kwsp.gov.my' }])).toBeNull();
    expect(checklistTemplateProblem([{ task: '  ' }])).toMatch(/needs some text/);
    expect(checklistTemplateProblem([{ task: 'EPF form', linkUrl: 'https://kwsp.gov.my' }])).toMatch(/label/);
    expect(checklistTemplateProblem([{ task: 'EPF form', linkLabel: 'Open', linkUrl: 'ftp://x' }])).toMatch(/EPF form/);
  });

  it('reads old plain-text lists and new lists with links, and copies them unticked', () => {
    const items = parseChecklistTemplate(JSON.stringify(['Sign contract', { task: 'EPF form', linkLabel: 'Open form', linkUrl: 'https://kwsp.gov.my' }]));
    expect(items).toEqual([{ task: 'Sign contract' }, { task: 'EPF form', linkLabel: 'Open form', linkUrl: 'https://kwsp.gov.my' }]);
    expect(freshChecklist(items)[1]).toEqual({ task: 'EPF form', linkLabel: 'Open form', linkUrl: 'https://kwsp.gov.my', done: false });
  });

  it('keeps an item’s description, and refuses one that’s too long', () => {
    expect(parseChecklistTemplate([{ task: 'EPF form', description: ' Ask HR for the KWSP 6 form. ' }])).toEqual([{ task: 'EPF form', description: 'Ask HR for the KWSP 6 form.' }]);
    expect(checklistTemplateProblem([{ task: 'EPF form', description: 'x'.repeat(501) }])).toMatch(/description/);
    expect(freshChecklist([{ task: 'A', description: 'Why' }])).toEqual([{ task: 'A', description: 'Why', done: false }]);
  });

  it('keeps a ticked copy’s links, but drops one that isn’t safe', () => {
    expect(parseChecklistProgress([{ task: 'A', done: true, linkLabel: 'Go', linkUrl: 'https://a.example' }, { task: 'B', done: false, linkLabel: 'Go', linkUrl: 'javascript:x' }]))
      .toEqual([{ task: 'A', done: true, linkLabel: 'Go', linkUrl: 'https://a.example' }, { task: 'B', done: false }]);
  });
});

// Staff onboarding tasks carry a When (FB-109, FB-141; ADR 0043, 0062; staff-onboarding.md BR-ONB-11, 30, 49 to 51, 58): Any
// time, Before start, or Day / Week / Month and a number. Student lists don't.
describe('Onboarding checklists — a link saved before links had to be https', () => {
  const OLD = 'http://kindertech.example/app';
  const OLD_LIST = [{ task: 'Parent app', linkLabel: 'Download', linkUrl: OLD }];

  it('is read back with its button, on the list and on someone’s copy; a link that could run code is still dropped', () => {
    expect(parseChecklistTemplate(OLD_LIST)).toEqual(OLD_LIST);
    expect(parseChecklistProgress([{ ...OLD_LIST[0], done: true }])).toEqual([{ ...OLD_LIST[0], done: true }]);
    expect(parseChecklistTemplate([{ task: 'X', linkLabel: 'Go', linkUrl: 'javascript:alert(1)' }])).toEqual([{ task: 'X' }]);
    expect(parseChecklistProgress([{ task: 'Y', done: true, linkLabel: 'Go', linkUrl: 'data:text/html,<script>alert(1)</script>' }])).toEqual([{ task: 'Y', done: true }]);
  });

  it('may be saved again unchanged, but a new or changed http link is refused', () => {
    const stored = storedLinksOf(parseChecklistTemplate(OLD_LIST));
    expect(checklistTemplateProblem(OLD_LIST, STUDENT_LIST, stored)).toBeNull();
    expect(checklistTemplateProblem([{ task: 'Moved', linkLabel: 'Open', linkUrl: ` ${OLD} ` }], STUDENT_LIST, stored)).toBeNull();
    expect(checklistTemplateProblem(OLD_LIST)).toMatch(/https:\/\//);
    expect(checklistTemplateProblem([{ task: 'Parent app', linkLabel: 'Download', linkUrl: 'http://kindertech.example/new' }], STUDENT_LIST, stored)).toMatch(/https:\/\//);
    expect(checklistTemplateProblem([{ task: 'X', linkLabel: 'Go', linkUrl: 'javascript:alert(1)' }], STUDENT_LIST, new Set(['javascript:alert(1)']))).toMatch(/https:\/\//);
  });

  it('a request body’s shape lets a kept link through for the server to judge against what’s saved, never one that could run code', () => {
    expect(checklistProgressItemSchema.safeParse({ task: 'Parent app', done: true, linkLabel: 'Download', linkUrl: OLD }).success).toBe(true);
    expect(checklistProgressItemSchema.safeParse({ task: 'X', done: true, linkLabel: 'Go', linkUrl: 'javascript:alert(1)' }).success).toBe(false);
  });

  it('a new web link must be a whole https link: a typo like https:/ or https: alone is refused', () => {
    for (const typo of ['https:/forms.gle/abc', 'https:forms.gle']) expect(checklistLinkProblem(typo), typo).toMatch(/https:\/\//);
  });
});

describe('Onboarding checklists — when a staff task is due', () => {
  it('takes Day 1 to 365, Week 1 to 52 and Month 1 to 12 — storing Day N as the number N and Week 06 as Week 6 — and every value saved before (AC-ONB-39, 40, 41)', () => {
    const stored = (raw: unknown) => { const r = parseWhen(raw, HR_LIST); return r.problem ?? r.when; };
    expect(['week6', 'month9', 'week1', 'week52', 'month1', 'month12'].map(stored)).toEqual(['week6', 'month9', 'week1', 'week52', 'month1', 'month12']);
    expect(['day1', 'day45', 'day365', 1, 45, 365].map(stored)).toEqual([1, 45, 365, 1, 45, 365]);
    expect(['week06', 'month009', 'day045'].map(stored)).toEqual(['week6', 'month9', 45]);
    // Values the release before saved read back exactly as stored (ADR 0062).
    expect(['firstDay', 'week2', 'month2', 'month3', 'beforeStart'].map(stored)).toEqual(['firstDay', 'week2', 'month2', 'month3', 'beforeStart']);
    expect([parseWhen(undefined, OWN_LIST), parseWhen(null, OWN_LIST)]).toEqual([{ when: undefined, problem: null }, { when: undefined, problem: null }]);
    expect(WHEN_UNITS).toEqual({ day: 365, week: 52, month: 12 });
  });

  it('refuses a unit with no number with “Enter a number.”, and one out of range or not whole with “Use a whole number from 1 to …” (AC-ONB-40)', () => {
    expect(['day', 'week', 'month'].map(w => whenProblem(w, OWN_LIST))).toEqual(['Enter a number.', 'Enter a number.', 'Enter a number.']);
    for (const bad of ['week0', 'week53', 'week1.5', 'week-2', 'weeksix', 'week 6']) expect(whenProblem(bad, OWN_LIST), bad).toBe('Use a whole number from 1 to 52.');
    expect(whenProblem('month13', OWN_LIST)).toBe('Use a whole number from 1 to 12.');
    expect(whenProblem('month0', OWN_LIST)).toBe('Use a whole number from 1 to 12.');
    for (const bad of ['day366', 'day0', 0, 366, 1.5, -1]) expect(whenProblem(bad, HR_LIST), String(bad)).toBe('Use a whole number from 1 to 365.');
    for (const bad of ['ten', '10', 'year1', true, {}]) expect(whenProblem(bad, HR_LIST), String(bad)).toBe('Choose when this task is due.');
  });

  it('gives each When one key by meaning: First day and Day 1 are “day1”, Week 1 and Day 7 differ, nothing is Any time (BR-ONB-56, 59)', () => {
    expect([whenKey('firstDay'), whenKey(1), whenKey(7), whenKey('week1'), whenKey('month12'), whenKey('beforeStart'), whenKey(undefined)])
      .toEqual(['day1', 'day1', 'day7', 'week1', 'month12', 'beforeStart', 'any']);
  });

  it('offers Before start on HR’s list only, and refuses it on the joiner’s own list (AC-ONB-36)', () => {
    expect(whenProblem('beforeStart', HR_LIST)).toBeNull();
    expect(whenProblem('beforeStart', OWN_LIST)).toBe('Before start is only for HR’s tasks.');
    expect(checklistTemplateProblem([{ task: 'Collect IC', when: 'beforeStart' }], HR_LIST)).toBeNull();
    expect(checklistTemplateProblem([{ task: 'Read handbook', when: 'beforeStart' }], OWN_LIST)).toBe('“Read handbook”: Before start is only for HR’s tasks.');
    expect(checklistTemplateProblem([{ task: 'Meet buddy', when: 366 }], OWN_LIST)).toBe('“Meet buddy”: Use a whole number from 1 to 365.');
    expect(checklistTemplateProblem([{ task: 'Meet buddy', when: 'week' }], OWN_LIST)).toBe('“Meet buddy”: Enter a number.');
  });

  it('knows which list a setting holds', () => {
    expect(checklistKindOf('staff_onboarding_tasks')).toEqual(HR_LIST);
    expect(checklistKindOf('staff_self_onboarding_tasks')).toEqual(OWN_LIST);
    expect(checklistKindOf('student_onboarding_tasks')).toEqual(STUDENT_LIST);
  });

  it('keeps each staff task’s When, reads an old list as Any time, and leaves student lists exactly as before (AC-ONB-1, 35)', () => {
    const saved = [{ task: 'A', when: 'week2' }, { task: 'B', when: 45 }, 'C', { task: 'D', when: 'beforeStart' }];
    expect(parseChecklistTemplate(saved, HR_LIST)).toEqual([{ task: 'A', when: 'week2' }, { task: 'B', when: 45 }, { task: 'C' }, { task: 'D', when: 'beforeStart' }]);
    // Week 6 and Month 9 read back the same; Day 45 typed as day45 is stored as 45 (AC-ONB-39).
    expect(parseChecklistTemplate([{ task: 'E', when: 'week6' }, { task: 'F', when: 'month9' }, { task: 'G', when: 'day45' }], OWN_LIST))
      .toEqual([{ task: 'E', when: 'week6' }, { task: 'F', when: 'month9' }, { task: 'G', when: 45 }]);
    // The joiner's own list can't hold Before start: it reads as Any time.
    expect(parseChecklistTemplate(saved, OWN_LIST)).toEqual([{ task: 'A', when: 'week2' }, { task: 'B', when: 45 }, { task: 'C' }, { task: 'D' }]);
    expect(parseChecklistTemplate(saved)).toEqual([{ task: 'A' }, { task: 'B' }, { task: 'C' }, { task: 'D' }]);
    expect(checklistTemplateProblem([{ task: 'A', when: 'whenever' }])).toBeNull(); // a student list never checks a When
    expect(parseChecklistProgress([{ task: 'A', when: 'week1', done: true }], OWN_LIST)).toEqual([{ task: 'A', when: 'week1', done: true }]);
  });
});
