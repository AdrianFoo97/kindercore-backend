import { describe, it, expect } from 'vitest';
import {
  FOR_YOURSELF, REQUEST_LIMIT_MAX, REQUEST_LIMIT_MIN, REQUEST_NOTE_MAX, colleagueLabels, countsTowardsLimit, isSelfRequest, limitOf,
  limitReachedMessage, monthDays, monthNames, receiveFullMessage, receiveLimitMessage, receiveLimitProblem, sentMonthOf, underLimit,
  type Colleague, type RequestStatus,
} from '../../services/pointsRequests.logic.js';

// The rules of a colleague's points request that need no database (ADR 0045 piece 2, ADR 0049; points-rewards.md
// BR-PTS-165, 166, 220 to 225): the Malaysian month a request counts in, what counts towards a rule's request limit, the
// refusal's words at the limit, and how colleagues are named on the form.

const person = (teacherId: string, name: string, branch: string | null = null, position: string | null = null): Colleague =>
  ({ teacherId, name, branch, position });

describe('The request limit — which month a request counts in', () => {
  it('is the month in Malaysia, which starts at 16:00 UTC the day before (BR-PTS-220)', () => {
    expect(sentMonthOf(new Date('2026-11-30T15:59:59.999Z'))).toBe('2026-11');
    expect(sentMonthOf(new Date('2026-11-30T16:00:00Z'))).toBe('2026-12');
    expect(sentMonthOf(new Date('2026-01-31T15:59:59.999Z'))).toBe('2026-01');
  });

  it('moves to January of the next year at midnight on New Year in Malaysia, still 31 December in UTC', () => {
    expect(sentMonthOf(new Date('2026-12-31T15:59:59.999Z'))).toBe('2026-12');
    expect(sentMonthOf(new Date('2026-12-31T16:00:00Z'))).toBe('2027-01');
  });

  it('lets what they saw be up to 500 characters (BR-PTS-165)', () => {
    expect(REQUEST_NOTE_MAX).toBe(500);
  });
});

describe('The request limit — what counts and when one more may be sent', () => {
  it('counts waiting, approved and declined requests, never withdrawn or closed ones (BR-PTS-222)', () => {
    const all: RequestStatus[] = ['WAITING', 'APPROVED', 'DECLINED', 'WITHDRAWN', 'CLOSED'];
    expect(all.filter(countsTowardsLimit)).toEqual(['WAITING', 'APPROVED', 'DECLINED']);
  });

  it('lets one more be sent while fewer than the limit are counted, never at or over it, and always with no limit (BR-PTS-220, 224)', () => {
    expect([0, 1].map(n => underLimit(1, n))).toEqual([true, false]);
    expect([0, 9, 10, 11].map(n => underLimit(10, n))).toEqual([true, true, false, false]);
    expect([0, 40, 10_000].map(n => underLimit(null, n))).toEqual([true, true, true]);
  });

  it('allows a limit from 1 to 31 a month (BR-PTS-223)', () => {
    expect([REQUEST_LIMIT_MIN, REQUEST_LIMIT_MAX]).toEqual([1, 31]);
  });
});

describe('Nominating yourself (ADR 0055)', () => {
  it('is a nomination for yourself only when the staff record that sent it is the one it is for', () => {
    expect(isSelfRequest({ requesterTeacherId: 't-1', teacherId: 't-1' })).toBe(true);
    expect(isSelfRequest({ requesterTeacherId: 't-1', teacherId: 't-2' })).toBe(false);
  });

  it('counts a nomination for yourself against the rule’s own limit for yourself, and one for a colleague against the colleague limit (BR-PTS-245)', () => {
    const rule = { requestLimit: 4, selfRequestLimit: 1 };
    expect(limitOf(rule, true)).toBe(1);
    expect(limitOf(rule, false)).toBe(4);
    expect(limitOf({ requestLimit: 4, selfRequestLimit: null }, true)).toBeNull();
    expect(limitOf({ requestLimit: null, selfRequestLimit: 2 }, false)).toBeNull();
  });

  it('says “yourself” at the limit for yourself', () => {
    expect(limitReachedMessage(FOR_YOURSELF, 'Tidy the playroom', 1, '2026-12'))
      .toBe('You’ve already nominated yourself under “Tidy the playroom” in December. You can nominate again in January.');
  });
});

describe('The request limit — the words at the limit', () => {
  it('names the month and the next one, December going on to January', () => {
    expect(monthNames('2026-12')).toEqual(['December', 'January']);
    expect(monthNames('2027-01')).toEqual(['January', 'February']);
    expect(monthNames('2026-06')).toEqual(['June', 'July']);
  });

  it('says “already nominated” for a limit of 1 (BR-PTS-225)', () => {
    expect(limitReachedMessage('Ali', 'Help a colleague', 1, '2026-12'))
      .toBe('You’ve already nominated Ali under “Help a colleague” in December. You can nominate again in January.');
  });

  it('says how many times, the most the rule allows, for a limit above 1 (AC-PTS-250)', () => {
    expect(limitReachedMessage('Ali', 'Help a colleague', 10, '2026-12'))
      .toBe('You’ve nominated Ali under “Help a colleague” 10 times in December, the most this rule allows. You can nominate again in January.');
    expect(limitReachedMessage('Ali', 'Help a colleague', 10, '2026-12', 10)).toBe(limitReachedMessage('Ali', 'Help a colleague', 10, '2026-12'));
  });

  it('says how many were nominated and what the rule now allows when the limit was lowered below them — but keeps “already nominated” when it was lowered to 1 (AC-PTS-256)', () => {
    expect(limitReachedMessage('Ali', 'Help a colleague', 3, '2026-12', 5))
      .toBe('You’ve nominated Ali under “Help a colleague” 5 times in December; this rule now allows 3. You can nominate again in January.');
    expect(limitReachedMessage('Ali', 'Help a colleague', 1, '2026-12', 5))
      .toBe('You’ve already nominated Ali under “Help a colleague” in December. You can nominate again in January.');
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

// A rule's monthly limit per person received (ADR 0071; points-rewards.md BR-PTS-286 to 293): when one more may be given,
// the month a grant counts in, and the words — the count for whoever grants or approves, never for a nominator.
describe('The received limit — when one more may be given, and the words (ADR 0071; BR-PTS-286 to 293)', () => {
  it('lets one more be given under the limit or with no limit, and refuses at it or above a lowered one, saying the limit and the count', () => {
    expect(receiveLimitProblem(null, 40)).toBeNull();
    expect(receiveLimitProblem(4, 0)).toBeNull();
    expect(receiveLimitProblem(4, 3)).toBeNull();
    expect(receiveLimitProblem(4, 4)).toEqual({ limit: 4, count: 4 });
    expect(receiveLimitProblem(1, 1)).toEqual({ limit: 1, count: 1 });
    expect(receiveLimitProblem(2, 5)).toEqual({ limit: 2, count: 5 });
  });

  it('counts a month from its 1st to its last day as the ledger stores dates — the 30th, the 28th of February and the 31st all inside, the next 1st outside', () => {
    const [first, last] = monthDays('2027-02');
    const inside = (d: string) => d >= first && d <= last;
    expect([first, last]).toEqual(['2027-02-01', '2027-02-31']);
    expect(['2027-02-01', '2027-02-28'].every(inside)).toBe(true);
    expect(['2027-01-31', '2027-03-01'].some(inside)).toBe(false);
    const [, dec] = monthDays('2026-12');
    expect(['2026-12-31' <= dec, '2027-01-01' <= dec]).toEqual([true, false]);
  });

  it('tells a granter “You can grant it again in January.” and an approver “You can approve it from 1 January.”, the year going on from December', () => {
    expect(receiveLimitMessage('Ali', 'Help a colleague', 4, 4, '2026-12', 'grant'))
      .toBe('Ali has received “Help a colleague” 4 times in December, the most this rule allows. You can grant it again in January.');
    expect(receiveLimitMessage('Ali', 'Help a colleague', 4, 4, '2026-12', 'approve'))
      .toBe('Ali has received “Help a colleague” 4 times in December, the most this rule allows. You can approve it from 1 January.');
    expect(receiveLimitMessage('Ali', 'Star', 1, 1, '2027-01', 'grant'))
      .toBe('Ali has received “Star” 1 time in January, the most this rule allows. You can grant it again in February.');
  });

  it('says what a lowered rule now allows when they already have more (BR-PTS-293)', () => {
    expect(receiveLimitMessage('Ali', 'Help a colleague', 3, 5, '2026-12', 'grant'))
      .toBe('Ali has received “Help a colleague” 5 times in December; this rule now allows 3. You can grant it again in January.');
  });

  it('tells a nominator only who can’t receive it and in which month — never how often (BR-PTS-290)', () => {
    expect(receiveFullMessage('Ali', 'Help a colleague', '2026-12')).toBe('Ali can’t receive “Help a colleague” again in December.');
    expect(receiveFullMessage(null, 'Writing reflection', '2027-01')).toBe('You can’t receive “Writing reflection” again in January.');
    expect(receiveFullMessage('Ali', 'Help a colleague', '2026-12')).not.toMatch(/\d/);
  });
});
