import { describe, it, expect } from 'vitest';
import { levelOf, momentsOf, nextOf, strengthsOf, topValueOf, type GrantRow } from '../../services/strengths.logic.js';

// My strengths (FB-116; ADR 0052; points-rewards.md BR-PTS-183 to 199): the core values someone has been recognised for,
// counted on read from their grants. One moment per value on a grant; one person counts once a day for the same value.

const CARE = { id: 'v-care', name: 'Care' };
const GROW = { id: 'v-grow', name: 'Growth' };
const TEAM = { id: 'v-team', name: 'Teamwork' };
const COMPANY = [CARE, GROW, TEAM];
let n = 0;
const grant = (date: string, values: { id: string; name: string }[], over: Partial<GrantRow> = {}): GrantRow => ({
  id: `g${n++}`, date, createdAt: `${date}T02:00:00.000Z`, label: 'Helped a parent', coreValues: values,
  createdByUserId: `u-hr-${n}`, createdBy: null, suggestedByUserId: null, suggestedByName: null, ...over,
});

describe('My strengths — levels', () => {
  it('reaches Starter at 3, Role Model at 8 and Champion at 15, and says how many more to the next', () => {
    expect([0, 2, 3, 7, 8, 14, 15, 40].map(levelOf)).toEqual([null, null, 'Starter', 'Starter', 'Role Model', 'Role Model', 'Champion', 'Champion']);
    expect(nextOf(0)).toEqual({ level: 'Starter', more: 3 });
    expect(nextOf(9)).toEqual({ level: 'Champion', more: 6 });
    expect(nextOf(15)).toBeNull();
  });
});

describe('My strengths — counting', () => {
  it('counts one moment per value on a grant, and one person once a day for the same value', () => {
    const rows = [
      grant('2026-12-01', [CARE, GROW], { createdByUserId: 'u-a' }),
      grant('2026-12-01', [CARE], { createdByUserId: 'u-a' }),           // same person, same day, same value: once
      grant('2026-12-01', [CARE], { createdByUserId: 'u-b' }),           // someone else that day: counts
      grant('2026-12-02', [CARE], { createdByUserId: 'u-a' }),           // the next day: counts
      grant('2026-12-03', [CARE], { createdByUserId: 'u-hr', suggestedByUserId: 'u-a' }), // suggested by u-a: u-a recognised them
      grant('2026-12-03', [CARE], { createdByUserId: 'u-a' }),           // u-a again that day: once
    ];
    expect(strengthsOf(rows, COMPANY).map(s => [s.name, s.count])).toEqual([['Care', 4], ['Growth', 1]]);
  });

  it('lists only values they have been recognised for, most moments first', () => {
    const rows = [grant('2026-12-01', [GROW]), grant('2026-12-02', [GROW]), grant('2026-12-03', [TEAM])];
    expect(strengthsOf(rows, COMPANY).map(s => s.id)).toEqual(['v-grow', 'v-team']);
  });

  it('breaks a tie by the latest moment, then by the company’s order', () => {
    const latest = [grant('2026-12-01', [TEAM]), grant('2026-12-05', [GROW])];
    expect(strengthsOf(latest, COMPANY).map(s => s.id)).toEqual(['v-grow', 'v-team']);
    const sameMoment = [grant('2026-12-01', [TEAM, CARE], { createdAt: '2026-12-01T02:00:00.000Z' })];
    expect(strengthsOf(sameMoment, COMPANY).map(s => s.id)).toEqual(['v-care', 'v-team']);
  });

  it('puts a value no longer in the company list last, with the name of its latest moment, whatever its count — and never as the top value', () => {
    const OLD = { id: 'v-old', name: 'Kindness' };
    const rows = [
      ...[1, 2, 3, 4, 5].map(d => grant(`2026-11-0${d}`, [{ ...OLD, name: d === 5 ? 'Kindness first' : 'Kindness' }])),
      grant('2026-12-01', [GROW]), grant('2026-12-02', [GROW]), grant('2026-12-03', [GROW]),
    ];
    const values = strengthsOf(rows, COMPANY);
    expect(values.map(s => [s.id, s.count, s.removed])).toEqual([['v-grow', 3, false], ['v-old', 5, true]]);
    expect(values[1].name).toBe('Kindness first');
    expect(topValueOf(values)?.id).toBe('v-grow');
    expect(topValueOf(strengthsOf(rows.slice(0, 5), COMPANY))).toBeNull();
  });

  it('names a value as the company calls it now, and gives no top value below Starter', () => {
    const rows = [grant('2026-12-01', [{ id: 'v-care', name: 'Caring' }]), grant('2026-12-02', [{ id: 'v-care', name: 'Caring' }])];
    const values = strengthsOf(rows, COMPANY);
    expect(values[0]).toMatchObject({ name: 'Care', count: 2, level: null, next: { level: 'Starter', more: 1 } });
    expect(topValueOf(values)).toBeNull();
  });

  it('gives the same answer whatever order the rows come in, and reads values stored as text', () => {
    const rows = [grant('2026-12-03', [TEAM]), grant('2026-12-01', [CARE]), grant('2026-12-02', [CARE], { coreValues: JSON.stringify([CARE]) })];
    expect(strengthsOf(rows, COMPANY)).toEqual(strengthsOf([...rows].reverse(), COMPANY));
    expect(strengthsOf(rows, COMPANY)[0]).toMatchObject({ id: 'v-care', count: 2 });
  });
});

describe('My strengths — moments', () => {
  it('lists each grant that carried a value, newest first, with the values as named now — never the points or who granted it', () => {
    const rows = [
      grant('2026-12-01', [{ id: 'v-care', name: 'Caring' }], { label: 'Calmed a child' }),
      grant('2026-12-05', [GROW, TEAM], { label: 'Ran a workshop', suggestedByName: 'Ali' }),
      grant('2026-12-06', [], { label: 'Other reason' }),
    ];
    const moments = momentsOf(rows, COMPANY);
    expect(moments.map(m => [m.date, m.rule, m.values, m.suggestedByName])).toEqual([
      ['2026-12-05', 'Ran a workshop', ['Growth', 'Teamwork'], 'Ali'],
      ['2026-12-01', 'Calmed a child', ['Care'], null],
    ]);
    expect(Object.keys(moments[0]).sort()).toEqual(['date', 'id', 'rule', 'suggestedByName', 'values']);
  });
});
