import { describe, it, expect } from 'vitest';
import {
  HR_LIST, OWN_LIST, STUDENT_LIST, checklistKindOf, checklistLinkProblem, checklistTemplateProblem, freshChecklist, parseChecklistProgress,
  parseChecklistTemplate, whenProblem,
} from '../../services/checklist.logic.js';

describe('Onboarding checklists — items with a link button', () => {
  it('accepts web addresses and pages in the app, and refuses anything else', () => {
    expect(checklistLinkProblem('https://forms.gle/abc')).toBeNull();
    expect(checklistLinkProblem('/teachers/t1/my-career')).toBeNull();
    expect(checklistLinkProblem('javascript:alert(1)')).toMatch(/https:\/\//);
    expect(checklistLinkProblem('//evil.example')).toMatch(/https:\/\//);
    expect(checklistLinkProblem('  ')).toMatch(/Add the link/);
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

// Staff onboarding tasks carry a When (FB-109; ADR 0043; staff-onboarding.md BR-ONB-1 to 3, 11, 30). Student lists don't.
describe('Onboarding checklists — when a staff task is due', () => {
  it('accepts a period or a whole day number from 1 to 365, and refuses 0, 366, 1.5 and words (AC-ONB-2)', () => {
    for (const ok of [undefined, null, 'firstDay', 'week1', 'week2', 'month1', 'month2', 'month3', 1, 45, 365]) expect(whenProblem(ok, OWN_LIST), String(ok)).toBeNull();
    for (const bad of [0, 366, 1.5, -1]) expect(whenProblem(bad, HR_LIST), String(bad)).toBe('A day is a whole number from 1 to 365.');
    expect(whenProblem('ten', HR_LIST)).toBe('Choose when this task is due.');
    expect(whenProblem('10', HR_LIST)).toBe('Choose when this task is due.');
  });

  it('offers Before start on HR’s list only, and refuses it on the joiner’s own list (AC-ONB-36)', () => {
    expect(whenProblem('beforeStart', HR_LIST)).toBeNull();
    expect(whenProblem('beforeStart', OWN_LIST)).toBe('Before start is only for HR’s tasks.');
    expect(checklistTemplateProblem([{ task: 'Collect IC', when: 'beforeStart' }], HR_LIST)).toBeNull();
    expect(checklistTemplateProblem([{ task: 'Read handbook', when: 'beforeStart' }], OWN_LIST)).toBe('“Read handbook”: Before start is only for HR’s tasks.');
    expect(checklistTemplateProblem([{ task: 'Meet buddy', when: 366 }], OWN_LIST)).toBe('“Meet buddy”: A day is a whole number from 1 to 365.');
  });

  it('knows which list a setting holds', () => {
    expect(checklistKindOf('staff_onboarding_tasks')).toEqual(HR_LIST);
    expect(checklistKindOf('staff_self_onboarding_tasks')).toEqual(OWN_LIST);
    expect(checklistKindOf('student_onboarding_tasks')).toEqual(STUDENT_LIST);
  });

  it('keeps each staff task’s When, reads an old list as Any time, and leaves student lists exactly as before (AC-ONB-1, 35)', () => {
    const saved = [{ task: 'A', when: 'week2' }, { task: 'B', when: 45 }, 'C', { task: 'D', when: 'beforeStart' }];
    expect(parseChecklistTemplate(saved, HR_LIST)).toEqual([{ task: 'A', when: 'week2' }, { task: 'B', when: 45 }, { task: 'C' }, { task: 'D', when: 'beforeStart' }]);
    // The joiner's own list can't hold Before start: it reads as Any time.
    expect(parseChecklistTemplate(saved, OWN_LIST)).toEqual([{ task: 'A', when: 'week2' }, { task: 'B', when: 45 }, { task: 'C' }, { task: 'D' }]);
    expect(parseChecklistTemplate(saved)).toEqual([{ task: 'A' }, { task: 'B' }, { task: 'C' }, { task: 'D' }]);
    expect(checklistTemplateProblem([{ task: 'A', when: 'whenever' }])).toBeNull(); // a student list never checks a When
    expect(parseChecklistProgress([{ task: 'A', when: 'week1', done: true }], OWN_LIST)).toEqual([{ task: 'A', when: 'week1', done: true }]);
  });
});
