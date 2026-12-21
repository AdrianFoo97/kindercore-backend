import { describe, it, expect } from 'vitest';
import { REQUEST_NOTE_MAX, colleagueLabels, onceMonthOf, type Colleague } from '../../services/pointsRequests.logic.js';

// The rules of a colleague's points request that need no database (ADR 0045 piece 2; points-rewards.md BR-PTS-165, 166,
// 174): the Malaysian month that counts for once a month, and how colleagues are named on the form.

const person = (teacherId: string, name: string, branch: string | null = null, position: string | null = null): Colleague =>
  ({ teacherId, name, branch, position });

describe('Once a month — which month a request counts in', () => {
  it('is the month in Malaysia, which starts at 16:00 UTC the day before (BR-PTS-174)', () => {
    expect(onceMonthOf(new Date('2026-11-30T15:59:59.999Z'))).toBe('2026-11');
    expect(onceMonthOf(new Date('2026-11-30T16:00:00Z'))).toBe('2026-12');
    expect(onceMonthOf(new Date('2026-01-31T15:59:59.999Z'))).toBe('2026-01');
  });

  it('moves to January of the next year at midnight on New Year in Malaysia, still 31 December in UTC', () => {
    expect(onceMonthOf(new Date('2026-12-31T15:59:59.999Z'))).toBe('2026-12');
    expect(onceMonthOf(new Date('2026-12-31T16:00:00Z'))).toBe('2027-01');
  });

  it('lets what they saw be up to 500 characters (BR-PTS-165)', () => {
    expect(REQUEST_NOTE_MAX).toBe(500);
  });
});

describe('How colleagues are named on the request form', () => {
  it('shows a name only, A to Z, when nobody else has it (BR-PTS-166)', () => {
    expect(colleagueLabels([person('t-2', 'Siti', 'KL', 'Teacher'), person('t-1', 'Aisyah', 'PJ', 'Lead')])).toEqual([
      { teacherId: 't-1', name: 'Aisyah' }, { teacherId: 't-2', name: 'Siti' },
    ]);
  });

  it('adds the branch for two with the same name, ignoring capitals and spaces, when their branches differ (AC-PTS-184)', () => {
    expect(colleagueLabels([person('t-1', 'Nurul Aisyah', 'KL', 'Teacher'), person('t-2', ' nurul   AISYAH ', 'PJ', 'Teacher')])).toEqual([
      { teacherId: 't-2', name: ' nurul   AISYAH ', branch: 'PJ' }, { teacherId: 't-1', name: 'Nurul Aisyah', branch: 'KL' },
    ]);
  });

  it('adds the branch and the position for two with the same name in the same branch (AC-PTS-184)', () => {
    expect(colleagueLabels([person('t-1', 'Tan Li', 'KL', 'Teacher'), person('t-2', 'Tan Li', 'KL', 'Assistant')])).toEqual([
      { teacherId: 't-1', name: 'Tan Li', branch: 'KL', position: 'Teacher' },
      { teacherId: 't-2', name: 'Tan Li', branch: 'KL', position: 'Assistant' },
    ]);
  });

  it('shows the position alone for two with the same name and no branch, and nothing it doesn’t have', () => {
    expect(colleagueLabels([person('t-1', 'Tan Li', null, 'Teacher'), person('t-2', 'Tan Li', null, null)])).toEqual([
      { teacherId: 't-1', name: 'Tan Li', position: 'Teacher' }, { teacherId: 't-2', name: 'Tan Li' },
    ]);
  });

  it('adds the position to a twin only when another one shares their branch, of three with the same name', () => {
    expect(colleagueLabels([person('t-1', 'Ali', 'KL', 'Teacher'), person('t-2', 'Ali', 'KL', 'Cook'), person('t-3', 'Ali', 'PJ', 'Lead')]))
      .toEqual([
        { teacherId: 't-1', name: 'Ali', branch: 'KL', position: 'Teacher' },
        { teacherId: 't-2', name: 'Ali', branch: 'KL', position: 'Cook' },
        { teacherId: 't-3', name: 'Ali', branch: 'PJ' },
      ]);
  });

  it('gives nobody for no colleagues, and leaves the list it was given as it was', () => {
    expect(colleagueLabels([])).toEqual([]);
    const given = [person('t-2', 'Siti'), person('t-1', 'Aisyah')];
    colleagueLabels(given);
    expect(given.map(p => p.teacherId)).toEqual(['t-2', 't-1']);
  });
});
