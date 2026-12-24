import { describe, it, expect } from 'vitest';
import { differsFrom, sameStep, stepsKeyOf, updateToSteps } from '../../services/onboardingSteps.logic.js';
import { HR_LIST, OWN_LIST, parseChecklistProgress } from '../../services/checklist.logic.js';

// A joiner's onboarding steps (FB-109; ADR 0043; staff-onboarding.md BR-ONB-23, 27): the steps key makes a tick save exactly
// the task it was pressed on — it changes when the steps change, never when a tick does — and "Update to latest steps" keeps
// the ticks on matching wording. Flexible due times (FB-141; ADR 0062; BR-ONB-58, 59) keep every list saved before them —
// and its steps key — exactly as it was; First day and Day 1 are the same step, Week 1 and Day 7 aren't.

describe('Staff onboarding steps — the steps key', () => {
  const list = [{ task: 'Collect IC', done: false, when: 'week1' as const }, { task: 'Sign contract', done: false }];

  it('stays the same when tasks are ticked or unticked', () => {
    expect(stepsKeyOf(list.map(t => ({ ...t, done: true })))).toBe(stepsKeyOf(list));
    expect(stepsKeyOf(list)).toMatch(/^[0-9a-f]{32}$/);
  });

  it('changes when a step’s wording, description, link, When or order changes, or a step is added', () => {
    const key = stepsKeyOf(list);
    for (const changed of [
      [{ ...list[0], task: 'Collect IC copy' }, list[1]],
      [{ ...list[0], description: 'Front and back' }, list[1]],
      [{ ...list[0], linkLabel: 'Open', linkUrl: 'https://a.example' }, list[1]],
      [{ ...list[0], when: 'week2' as const }, list[1]],
      [list[1], list[0]],
      [...list, { task: 'Register EPF', done: false }],
    ]) expect(stepsKeyOf(changed), JSON.stringify(changed)).not.toBe(key);
  });
});

describe('Staff onboarding steps — updating to the latest steps', () => {
  it('brings in the timings and keeps the ticks on the same wording (AC-ONB-19)', () => {
    const current = ['Collect IC', 'Sign contract', 'Register EPF'].map(task => ({ task, done: true }));
    const latest = [{ task: 'Collect IC', when: 'beforeStart' as const }, { task: 'Sign contract', when: 'firstDay' as const }, { task: 'Register EPF', when: 'week1' as const }, { task: 'Meet buddy', when: 'week2' as const }];
    expect(differsFrom(current, latest)).toBe(true);
    expect(updateToSteps(current, latest)).toEqual({
      list: [...latest.slice(0, 3).map(s => ({ ...s, done: true })), { ...latest[3], done: false }], added: 1, removed: 0,
    });
  });

  it('matches twins by their When first, so a ticked Week 1 step stays ticked when the order changes (AC-ONB-20)', () => {
    const current = [
      { task: 'Meet your supervisor', when: 'week1' as const, done: true },
      { task: 'Meet your supervisor', when: 'month1' as const, done: false },
    ];
    const latest = [{ task: 'Meet your supervisor', when: 'month1' as const }, { task: 'Meet your supervisor', when: 'week1' as const }];
    expect(updateToSteps(current, latest).list).toEqual([
      { task: 'Meet your supervisor', when: 'month1', done: false }, { task: 'Meet your supervisor', when: 'week1', done: true },
    ]);
  });

  it('counts the steps removed, and keeps a tick when only the When changed', () => {
    const current = [{ task: 'A', done: true, when: 'week1' as const }, { task: 'Old', done: true }];
    const r = updateToSteps(current, [{ task: 'A', when: 'month1' }]);
    expect(r).toEqual({ list: [{ task: 'A', when: 'month1', done: true }], added: 0, removed: 1 });
  });

  it('tells a list that matches Settings from one that doesn’t, the ticks aside', () => {
    const ticked = [{ task: 'A', done: true }]; // a joiner's list, ticks and all
    expect(differsFrom(ticked, [{ task: 'A' }])).toBe(false);
    expect(differsFrom(ticked, [{ task: 'A', when: 3 }])).toBe(true);
    expect(sameStep({ task: 'A', when: 'week1' }, { task: 'A', when: 'week2' })).toBe(false);
  });
});

describe('Staff onboarding steps — lists saved before flexible due times (FB-141; ADR 0062)', () => {
  // As the release before stored them: J's two lists with First day, Week 1, Week 2, Month 1 to 3, Before start and Day 45, some ticked.
  const HR_SAVED = [
    { task: 'Collect IC copy', when: 'beforeStart', done: true }, { task: 'Sign contract', when: 'firstDay', done: true },
    { task: 'Register EPF', when: 'week1', done: false }, { task: 'Bank details', when: 'week2', done: false },
    { task: 'Probation check-in', when: 'month1', done: false }, { task: 'First review', when: 'month2', done: false },
    { task: 'Confirm probation', when: 'month3', done: false }, { task: 'Day 45 chat', when: 45, done: true }, { task: 'Handbook', done: false },
  ];
  const OWN_SAVED = [{ task: 'Meet your supervisor', when: 'firstDay', done: true }, { task: 'Read the handbook', when: 'week1', done: false }, { task: 'Day 45 reflection', when: 45, done: false }];

  it('reads every list saved before the release exactly as stored and gives it the steps key it had, so a tick sent from a page opened before the release still saves (AC-ONB-47)', () => {
    const hr = parseChecklistProgress(HR_SAVED, HR_LIST);
    const own = parseChecklistProgress(OWN_SAVED, OWN_LIST);
    expect(hr).toEqual(HR_SAVED);
    expect(own).toEqual(OWN_SAVED);
    // The keys the release before worked out for these lists (its own code, run on 2026-12-24).
    expect(stepsKeyOf(hr)).toBe('f9bed85de4d19ba2315a09ba61124d05');
    expect(stepsKeyOf(own)).toBe('bda88da80d04e5b0db34ccad0f9948cd');
  });

  it('treats First day and Day 1 as the same step, and Week 1 and Day 7 as different — so the change alone offers no “Update to latest steps” (BR-ONB-58, 59)', () => {
    expect(sameStep({ task: 'A', when: 'firstDay' }, { task: 'A', when: 1 })).toBe(true);
    expect(sameStep({ task: 'A', when: 'week1' }, { task: 'A', when: 7 })).toBe(false);
    expect(sameStep({ task: 'A', when: 'week1' }, { task: 'A' })).toBe(false);
    // A joiner's list, ticks and all, against the latest steps.
    const firstDayTicked = [{ task: 'A', when: 'firstDay' as const, done: true }];
    const week1Ticked = [{ task: 'A', when: 'week1' as const, done: true }];
    expect(differsFrom(firstDayTicked, [{ task: 'A', when: 1 }])).toBe(false);
    expect(differsFrom(week1Ticked, [{ task: 'A', when: 7 }])).toBe(true);
  });

  it('keeps the tick on the Day 1 step when “Meet your supervisor” was First day (ticked) and Month 1, and the latest steps are Month 1 then Day 1 (AC-ONB-48)', () => {
    const current = [
      { task: 'Meet your supervisor', when: 'firstDay' as const, done: true },
      { task: 'Meet your supervisor', when: 'month1' as const, done: false },
    ];
    const latest = [{ task: 'Meet your supervisor', when: 'month1' as const }, { task: 'Meet your supervisor', when: 1 }];
    expect(updateToSteps(current, latest)).toEqual({
      list: [{ task: 'Meet your supervisor', when: 'month1', done: false }, { task: 'Meet your supervisor', when: 1, done: true }],
      added: 0, removed: 0,
    });
  });
});
