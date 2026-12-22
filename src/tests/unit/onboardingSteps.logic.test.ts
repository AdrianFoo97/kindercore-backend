import { describe, it, expect } from 'vitest';
import { differsFrom, sameStep, stepsKeyOf, updateToSteps } from '../../services/onboardingSteps.logic.js';

// A joiner's onboarding steps (FB-109; ADR 0043; staff-onboarding.md BR-ONB-23, 27): the steps key makes a tick save exactly
// the task it was pressed on — it changes when the steps change, never when a tick does — and "Update to latest steps" keeps
// the ticks on matching wording.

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
