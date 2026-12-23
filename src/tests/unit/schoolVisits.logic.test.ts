import { describe, it, expect } from 'vitest';
import { BOARD_VISITS_LIMIT, visitRows, visitsShowFrom } from '../../services/schoolVisits.logic.js';

// Booked school visits on the staff board — the rows (staff-noticeboard.md §18, BR-NB-88, 89, 92; ADR 0060): one per
// Malaysian day and start minute, merged when visits start together, from midnight today in Malaysia, and nothing in a
// row but its day and time (PDPA).

/** 10:00 AM Malaysia on 8 January 2027 is 02:00 UTC. */
const at = (iso: string) => new Date(iso);

describe('School visits on the board — the rows', () => {
  it('makes one row per visit, in Malaysian day and minutes, soonest first as given', () => {
    expect(visitRows([at('2027-01-08T02:00:00Z'), at('2027-01-11T06:30:00Z')])).toEqual([
      { type: 'VISIT', id: 'visit-2027-01-08-600', day: '2027-01-08', startMinute: 600, count: 1, pinned: false, waiting: false, seen: true },
      { type: 'VISIT', id: 'visit-2027-01-11-870', day: '2027-01-11', startMinute: 870, count: 1, pinned: false, waiting: false, seen: true },
    ]);
  });

  it('merges visits on the same day at the same minute into one row "2 school visits"', () => {
    const rows = visitRows([at('2027-01-08T02:00:00Z'), at('2027-01-08T02:00:00Z'), at('2027-01-08T02:30:00Z')]);
    expect(rows.map(r => [r.startMinute, r.count])).toEqual([[600, 2], [630, 1]]);
  });

  it('puts a visit at 11:30 PM UTC on the next Malaysian day', () => {
    // 2027-01-07 16:30 UTC is 12:30 AM on 8 January in Malaysia.
    expect(visitRows([at('2027-01-07T16:30:00Z')])[0]).toMatchObject({ day: '2027-01-08', startMinute: 30 });
  });

  it('shows visits from midnight today in Malaysia — a visit today stays all day, and is gone from 12:00 AM tomorrow', () => {
    // 9 AM on 5 January in Malaysia (01:00 UTC): from 4 January 16:00 UTC.
    expect(visitsShowFrom(at('2027-01-05T01:00:00Z')).toISOString()).toBe('2027-01-04T16:00:00.000Z');
    // 11:50 PM on 5 January in Malaysia is still the 5th.
    expect(visitsShowFrom(at('2027-01-05T15:50:00Z')).toISOString()).toBe('2027-01-04T16:00:00.000Z');
    // 12:00 AM on the 6th: only the 6th onwards.
    expect(visitsShowFrom(at('2027-01-05T16:00:00Z')).toISOString()).toBe('2027-01-05T16:00:00.000Z');
  });

  it('looks at no more than 30 visits a board read', () => {
    expect(BOARD_VISITS_LIMIT).toBe(30);
  });

  it('carries exactly its day, start time, count and fixed flags — nothing about the family (PDPA)', () => {
    const [row] = visitRows([at('2027-01-08T02:00:00Z')]);
    expect(Object.keys(row).sort()).toEqual(['count', 'day', 'id', 'pinned', 'seen', 'startMinute', 'type', 'waiting']);
    // The id is a list key from the day and time, never the lead's id.
    expect(row.id).toBe('visit-2027-01-08-600');
  });
});
