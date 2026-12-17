import { describe, it, expect } from 'vitest';
import {
  ALL_PLANNED, notPlannedMessage, notPlannedPeople, notPlannedReason, notPlannedSentence, parseStaffToPlan, peopleOf, upcomingLastDay,
  type NotPlannedReason, type StaffFacts, type StaffToPlan,
} from '../../services/planner/plannerStaff.logic.js';

// Who the Planner plans (operations-planner.md BR-PLAN-60 to 66, 71; AC-PLAN-74, 78, 79, 81, 82; ADR 0039) — the one rule
// behind the Planner, Auto-plan and every refusal. Malaysia is UTC+8: 16:00 UTC is midnight in Malaysia.

/** 17 December 2026, noon in Malaysia. */
const NOW = new Date('2026-12-17T04:00:00Z');
const KNOWN = new Set(['P-TCH', 'P-COOK']);
const COOKS_OFF: StaffToPlan = { unplannedPositionIds: ['P-COOK'], noPositionPlanned: true };
const staff = (over: Partial<StaffFacts> = {}): StaffFacts => ({ isActive: true, resignedAt: null, positionId: 'P-TCH', ...over });
const reason = (over: Partial<StaffFacts>, s: StaffToPlan = COOKS_OFF, now = NOW) => notPlannedReason(staff(over), s, KNOWN, now);

describe('Planner staff — who is planned', () => {
  it('plans a current staff member whose position is ticked, and one whose Last Working Day was cleared', () => {
    expect(reason({})).toBeNull();
    expect(reason({ resignedAt: null })).toBeNull();
  });

  it('still plans someone on their Last Working Day (Malaysia time), and treats them as left from the next day', () => {
    // Last Working Day 17 Dec (00:00 Malaysia = 16 Dec 16:00 UTC): still planned on the 17th.
    expect(reason({ resignedAt: new Date('2026-12-16T16:00:00Z') })).toBeNull();
    // Last Working Day 16 Dec (23:59 Malaysia): left on the 17th.
    expect(reason({ resignedAt: new Date('2026-12-16T15:59:00Z') })).toBe('left');
    // A Last Working Day long past counts at once (AC-PLAN-74: saved in the past).
    expect(reason({ resignedAt: new Date('2026-01-15T00:00:00Z') })).toBe('left');
    // A Last Working Day still ahead: planned.
    expect(reason({ resignedAt: new Date('2027-01-31T00:00:00Z') })).toBeNull();
  });

  it('turns a leaver out at Malaysian midnight, not UTC midnight — 11:59 PM on their last day they’re planned, 12:00 AM they’ve left', () => {
    const lastDay = new Date('2026-12-16T02:00:00Z'); // 16 Dec, Malaysia
    expect(reason({ resignedAt: lastDay }, COOKS_OFF, new Date('2026-12-16T15:59:00Z'))).toBeNull(); // 16 Dec 11:59 PM Malaysia
    expect(reason({ resignedAt: lastDay }, COOKS_OFF, new Date('2026-12-16T16:00:00Z'))).toBe('left'); // 17 Dec 12:00 AM Malaysia
  });

  it('leaves out a removed record first, whatever else is true of them', () => {
    expect(reason({ isActive: false })).toBe('removed');
    expect(reason({ isActive: false, resignedAt: new Date('2026-01-15T00:00:00Z'), positionId: 'P-COOK' })).toBe('removed');
  });

  it('leaves out someone whose position is unticked — and calls a leaver in an unticked position “left”', () => {
    expect(reason({ positionId: 'P-COOK' })).toBe('position');
    expect(reason({ positionId: 'P-COOK', resignedAt: new Date('2026-01-15T00:00:00Z') })).toBe('left');
    expect(reason({ positionId: 'P-COOK' }, ALL_PLANNED)).toBeNull();
  });

  it('plans staff with no position only while “No position” is ticked', () => {
    expect(reason({ positionId: null })).toBeNull();
    expect(reason({ positionId: null }, { unplannedPositionIds: [], noPositionPlanned: false })).toBe('position');
    // Ticking positions off doesn't touch staff with none.
    expect(reason({ positionId: null }, { unplannedPositionIds: ['P-TCH', 'P-COOK'], noPositionPlanned: true })).toBeNull();
  });

  it('treats a position that no longer exists like “No position” — even if its id is still in the unticked list', () => {
    expect(reason({ positionId: 'P-GONE' })).toBeNull();
    expect(reason({ positionId: 'P-GONE' }, { unplannedPositionIds: [], noPositionPlanned: false })).toBe('position');
    expect(reason({ positionId: 'P-GONE' }, { unplannedPositionIds: ['P-GONE'], noPositionPlanned: true })).toBeNull();
  });

  it('gives a planned person’s Last Working Day as a Malaysian date while it’s today or later — never once it has passed', () => {
    expect(upcomingLastDay(new Date('2026-12-16T16:00:00Z'), NOW)).toBe('2026-12-17'); // today
    expect(upcomingLastDay(new Date('2027-01-31T02:00:00Z'), NOW)).toBe('2027-01-31');
    expect(upcomingLastDay(new Date('2026-12-31T16:30:00Z'), NOW)).toBe('2027-01-01'); // 1 Jan in Malaysia, still 31 Dec in UTC
    expect(upcomingLastDay(new Date('2026-12-16T15:59:00Z'), NOW)).toBeNull(); // yesterday
    expect(upcomingLastDay(null, NOW)).toBeNull();
  });

  it('reads the Staff to plan setting, and calls a missing or broken one unreadable (so everyone stays planned)', () => {
    expect(ALL_PLANNED).toEqual({ unplannedPositionIds: [], noPositionPlanned: true });
    expect(parseStaffToPlan({ unplannedPositionIds: ['P-COOK'], noPositionPlanned: false, changedByName: 'Aisyah' })).toEqual({ unplannedPositionIds: ['P-COOK'], noPositionPlanned: false });
    expect(parseStaffToPlan('{"unplannedPositionIds":[],"noPositionPlanned":true}')).toEqual(ALL_PLANNED);
    for (const bad of [undefined, null, '', 'not json', '[]', [], 42, {}, { unplannedPositionIds: 'P-COOK', noPositionPlanned: true },
      { unplannedPositionIds: [7], noPositionPlanned: true }, { unplannedPositionIds: [], noPositionPlanned: 'yes' }, { unplannedPositionIds: [] }]) {
      expect(parseStaffToPlan(bad), JSON.stringify(bad) ?? 'undefined').toBeNull();
    }
  });
});

describe('Planner staff — what the planner is told', () => {
  it('says why someone can’t be put on a block, with curly apostrophes', () => {
    expect(notPlannedMessage('Aisyah', 'left')).toBe('Aisyah has left.');
    expect(notPlannedMessage('Kamal', 'position')).toBe('Kamal’s position isn’t planned (Settings → Operations → Staff to plan).');
    expect(notPlannedMessage('Rex', 'removed')).toBe('That teacher isn’t available any more.');
  });

  const people: Record<string, { name: string; reason: NotPlannedReason }> = {
    aisyah: { name: 'Aisyah', reason: 'left' }, kamal: { name: 'Kamal', reason: 'position' }, bala: { name: 'Bala', reason: 'left' },
    rex: { name: 'Rex', reason: 'removed' },
  };
  // amy is planned and ph-1 a placeholder: neither is in the not-planned list, so neither is counted.
  const count = (blocks: { teacherId: string | null; assignedTeacherIds?: string[] | null }[]) =>
    notPlannedPeople(blocks, id => people[id]);

  it('counts the blocks on people who aren’t planned, by person — most blocks first, then by name', () => {
    const r = count([
      { teacherId: 'kamal' }, { teacherId: 'aisyah' }, { teacherId: 'kamal' }, { teacherId: 'bala' }, { teacherId: 'aisyah' },
      { teacherId: 'amy' }, { teacherId: 'ph-1' }, { teacherId: null },
    ]);
    expect(r).toEqual({ count: 5, people: [
      { id: 'aisyah', name: 'Aisyah', reason: 'left', count: 2 }, { id: 'kamal', name: 'Kamal', reason: 'position', count: 2 },
      { id: 'bala', name: 'Bala', reason: 'left', count: 1 },
    ] });
  });

  it('counts someone added to a task too, and a block with two of them once in the total', () => {
    const r = count([
      { teacherId: 'amy', assignedTeacherIds: ['kamal'] },
      { teacherId: 'aisyah', assignedTeacherIds: ['kamal', 'aisyah', 'amy'] },
    ]);
    expect(r).toEqual({ count: 2, people: [
      { id: 'kamal', name: 'Kamal', reason: 'position', count: 2 }, { id: 'aisyah', name: 'Aisyah', reason: 'left', count: 1 },
    ] });
  });

  it('counts a removed staff record by name, and ignores an id with no record at all (a deleted placeholder) — its block just has no teacher', () => {
    const r = count([{ teacherId: 'ghost-1', assignedTeacherIds: ['ghost-2'] }, { teacherId: 'ghost-2' }, { teacherId: 'rex' }, { teacherId: 'ghost-1', assignedTeacherIds: ['kamal'] }]);
    expect(r).toEqual({ count: 2, people: [
      { id: 'kamal', name: 'Kamal', reason: 'position', count: 1 }, { id: 'rex', name: 'Rex', reason: 'removed', count: 1 },
    ] });
    expect(count([{ teacherId: 'ghost-1' }])).toBeNull();
  });

  it('reads who is on a block however it was stored — a row, a saved timetable’s JSON, a list saved as text, or nothing', () => {
    expect(peopleOf({ teacherId: 'amy', assignedTeacherIds: ['kamal'] })).toEqual({ teacherId: 'amy', assignedTeacherIds: ['kamal'] });
    expect(peopleOf({ teacherId: 'amy', assignedTeacherIds: '["kamal","bala"]' })).toEqual({ teacherId: 'amy', assignedTeacherIds: ['kamal', 'bala'] });
    expect(peopleOf({ teacherId: null, assignedTeacherIds: null })).toEqual({ teacherId: null, assignedTeacherIds: [] });
    expect(peopleOf({ teacherId: 7, assignedTeacherIds: 'not json' })).toEqual({ teacherId: null, assignedTeacherIds: [] });
    expect(peopleOf({ assignedTeacherIds: ['kamal', 3, null] })).toEqual({ teacherId: null, assignedTeacherIds: ['kamal'] });
    for (const junk of [null, undefined, 'amy', 42]) expect(peopleOf(junk)).toEqual({ teacherId: null, assignedTeacherIds: [] });
  });

  it('finds nothing when every block is on planned staff, placeholders or nobody', () => {
    expect(count([{ teacherId: 'amy', assignedTeacherIds: ['ph-1'] }, { teacherId: null, assignedTeacherIds: null }])).toBeNull();
    expect(count([])).toBeNull();
  });

  it('sums up a refusal in one sentence — one person, or several by name', () => {
    const one = (n: number, reason: NotPlannedReason, name = 'Aisyah') => notPlannedSentence({ count: n, people: [{ id: 'x', name, reason, count: n }] });
    expect(one(3, 'left')).toBe('3 blocks are on Aisyah, who has left.');
    expect(one(1, 'left')).toBe('1 block is on Aisyah, who has left.');
    expect(one(3, 'position', 'Kamal')).toBe('3 blocks are on Kamal, whose position isn’t planned.');
    expect(one(2, 'removed', 'A removed teacher')).toBe('2 blocks are on a teacher who isn’t available any more.');
    const p = (id: string, name: string) => ({ id, name, reason: 'left' as const, count: 1 });
    expect(notPlannedSentence({ count: 5, people: [p('a', 'Aisyah'), p('k', 'Kamal')] })).toBe('5 blocks are on staff who aren’t planned: Aisyah and Kamal.');
    expect(notPlannedSentence({ count: 3, people: [p('a', 'Aisyah'), p('k', 'Kamal'), p('b', 'Bala')] })).toBe('3 blocks are on staff who aren’t planned: Aisyah, Kamal and Bala.');
  });
});
