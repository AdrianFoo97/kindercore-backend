import { describe, it, expect } from 'vitest';
import {
  EVERYWHERE_BUT_PAST, atBranch, blocksOf, deletedTasksIn, plannedWhere, stampDeletedItem, usedIn, type ItemRef,
} from '../../services/planner/plannedWhere.logic.js';

// Where a task (later: a subject or class) is planned, and what a past timetable keeps of it once it's deleted
// (operations-planner.md BR-PLAN-34 / 35). Pure rules — the database side is in planner.taskDelete.test.ts.

const LUNCH: ItemRef = { kind: 'task', id: 'lunch' };
const A = 'branch-a';
const B = 'branch-b';
const branchNames = new Map([[A, 'Bukit Indah'], [B, 'Skudai']]);
const working = (branchId: string | null, taskId: string | null, over: { subjectId?: string; classroomId?: string } = {}) =>
  ({ branchId, taskId, subjectId: over.subjectId ?? null, classroomId: over.classroomId ?? null });
const snap = (id: string, name: string, branchId: string | null, status: string, blocks: unknown, over: { publishAt?: string; savedAt?: string } = {}) =>
  ({ id, name, branchId, status, blocks, publishAt: over.publishAt ?? null, savedAt: over.savedAt ?? '2026-11-01T00:00:00.000Z' });
const lunchBlocks = (n: number, extra: unknown[] = []) => [...Array.from({ length: n }, () => ({ taskId: 'lunch', dayOfWeek: 0 })), ...extra];

describe('Where a task is planned — the places a delete is refused for', () => {
  it('lists every branch’s working week, drafts, scheduled and published timetables with how many times — never a past one (AC-PLAN-29)', () => {
    const places = plannedWhere(LUNCH, EVERYWHERE_BUT_PAST, {
      working: [working(A, 'lunch'), working(A, 'lunch'), working(A, 'gate')],
      snapshots: [
        snap('d1', 'Term 2', B, 'draft', lunchBlocks(1)),
        snap('p1', 'Term 1', A, 'published', lunchBlocks(3, [{ taskId: 'gate' }, { subjectId: 'math' }])),
        snap('old', 'Last year', A, 'past', lunchBlocks(5)),
      ],
      branchNames,
    });
    expect(places.map(p => [p.branchName, p.kind, p.timetableName, p.count])).toEqual([
      ['Bukit Indah', 'published', 'Term 1', 3],
      ['Bukit Indah', 'working', null, 2],
      ['Skudai', 'draft', 'Term 2', 1],
    ]);
    expect(places[0]).toMatchObject({ branchId: A, timetableId: 'p1', publishAt: null, savedAt: '2026-11-01T00:00:00.000Z' });
    expect(places[1]).toMatchObject({ branchId: A, timetableId: null, savedAt: null });
  });

  it('leaves out every place where the task isn’t planned — nothing planned anywhere is an empty list', () => {
    expect(plannedWhere(LUNCH, EVERYWHERE_BUT_PAST, {
      working: [working(A, 'gate')], snapshots: [snap('p1', 'Term 1', A, 'published', [{ taskId: 'gate' }]), snap('d1', 'Empty', A, 'draft', [])], branchNames,
    })).toEqual([]);
  });

  it('orders branch A–Z, then published, scheduled (soonest first), working copy, drafts (newest first), then by name', () => {
    const places = plannedWhere(LUNCH, EVERYWHERE_BUT_PAST, {
      working: [working(B, 'lunch'), working(A, 'lunch')],
      snapshots: [
        snap('d-old', 'Old draft', A, 'draft', lunchBlocks(1), { savedAt: '2026-10-01T00:00:00Z' }),
        snap('d-new', 'New draft', A, 'draft', lunchBlocks(1), { savedAt: '2026-11-20T00:00:00Z' }),
        snap('s-late', 'Term 3', A, 'scheduled', lunchBlocks(1), { publishAt: '2027-06-01T00:00:00Z' }),
        snap('s-soon', 'Term 2', A, 'scheduled', lunchBlocks(1), { publishAt: '2027-01-01T00:00:00Z' }),
        snap('p', 'Term 1', A, 'published', lunchBlocks(1)),
        snap('d-b2', 'Beta', B, 'draft', lunchBlocks(1)),
        snap('d-b1', 'Alpha', B, 'draft', lunchBlocks(1)),
      ],
      branchNames,
    });
    expect(places.map(p => `${p.branchName}: ${p.kind} ${p.timetableName ?? ''}`.trim())).toEqual([
      'Bukit Indah: published Term 1',
      'Bukit Indah: scheduled Term 2',
      'Bukit Indah: scheduled Term 3',
      'Bukit Indah: working',
      'Bukit Indah: draft New draft',
      'Bukit Indah: draft Old draft',
      'Skudai: working',
      'Skudai: draft Alpha',
      'Skudai: draft Beta',
    ]);
    expect(places.find(p => p.timetableId === 's-soon')!.publishAt).toBe('2027-01-01T00:00:00.000Z');
  });

  it('names a timetable or working copy saved before branches existed “School”, as is one whose branch is gone', () => {
    const places = plannedWhere(LUNCH, EVERYWHERE_BUT_PAST, {
      working: [working(null, 'lunch')], snapshots: [snap('d1', 'Old', 'branch-gone', 'draft', lunchBlocks(2))], branchNames,
    });
    expect(places.map(p => [p.branchName, p.kind, p.count])).toEqual([['School', 'working', 1], ['School', 'draft', 2]]);
  });

  it('reads blocks stored as JSON text, and counts a timetable it can’t read as holding nothing — never a crash', () => {
    const places = plannedWhere(LUNCH, EVERYWHERE_BUT_PAST, {
      working: [],
      snapshots: [
        snap('text', 'As text', A, 'draft', JSON.stringify(lunchBlocks(2))),
        snap('bad', 'Broken', A, 'draft', '{not json'),
        snap('obj', 'Object', A, 'draft', { taskId: 'lunch' }),
        snap('junk', 'Junk entries', A, 'draft', [null, 7, 'lunch', { taskId: 'lunch' }]),
      ],
      branchNames,
    });
    expect(places.map(p => [p.timetableName, p.count])).toEqual([['As text', 2], ['Junk entries', 1]]);
  });

  it('one branch’s scope (unassigning, later) counts only that branch’s working copy, scheduled and published — not its drafts', () => {
    const places = plannedWhere(LUNCH, atBranch(A), {
      working: [working(A, 'lunch'), working(B, 'lunch')],
      snapshots: [snap('pa', 'Term 1', A, 'published', lunchBlocks(1)), snap('da', 'Draft', A, 'draft', lunchBlocks(1)), snap('pb', 'Term 1', B, 'published', lunchBlocks(1))],
      branchNames,
    });
    expect(places.map(p => [p.branchName, p.kind])).toEqual([['Bukit Indah', 'published'], ['Bukit Indah', 'working']]);
  });

  it('a scope without the working copy ignores the working week', () => {
    expect(plannedWhere(LUNCH, { workingCopy: false, statuses: ['draft'] }, { working: [working(A, 'lunch')], snapshots: [], branchNames })).toEqual([]);
  });

  it('finds a subject or a class by its own field, not a task with the same id', () => {
    // The same id "math" as a task once, a subject twice and a class three times.
    const src = {
      working: [working(A, 'math'), ...[1, 2].map(() => working(A, null, { subjectId: 'math' })), ...[1, 2, 3].map(() => working(A, null, { classroomId: 'math' }))],
      snapshots: [], branchNames,
    };
    expect(plannedWhere({ kind: 'task', id: 'math' }, EVERYWHERE_BUT_PAST, src)[0].count).toBe(1);
    expect(plannedWhere({ kind: 'subject', id: 'math' }, EVERYWHERE_BUT_PAST, src)[0].count).toBe(2);
    expect(plannedWhere({ kind: 'classroom', id: 'math' }, EVERYWHERE_BUT_PAST, src)[0].count).toBe(3);
  });
});

describe('A past timetable keeps a deleted task’s name, colour and icon', () => {
  it('writes the name, colour and icon onto each of its blocks — every other block and field stays exactly as it was (AC-PLAN-47)', () => {
    const blocks = [
      { taskId: 'lunch', dayOfWeek: 0, startMinute: 720, teacherId: 'amy', notes: 'bring tray' },
      { subjectId: 'math', dayOfWeek: 0, startMinute: 480 },
      { taskId: 'gate', dayOfWeek: 1, startMinute: 450 },
      { taskId: 'lunch', dayOfWeek: 1, startMinute: 720 },
    ];
    const r = stampDeletedItem(blocks, LUNCH, { name: 'Lunch duty', color: '#22c55e', icon: 'utensils' });
    expect(r.stamped).toBe(2);
    expect(r.blocks).toEqual([
      { taskId: 'lunch', dayOfWeek: 0, startMinute: 720, teacherId: 'amy', notes: 'bring tray', taskName: 'Lunch duty', taskColor: '#22c55e', taskIcon: 'utensils' },
      { subjectId: 'math', dayOfWeek: 0, startMinute: 480 },
      { taskId: 'gate', dayOfWeek: 1, startMinute: 450 },
      { taskId: 'lunch', dayOfWeek: 1, startMinute: 720, taskName: 'Lunch duty', taskColor: '#22c55e', taskIcon: 'utensils' },
    ]);
    expect(blocks[0]).not.toHaveProperty('taskName'); // the stored list itself isn't changed in place
  });

  it('keeps malformed entries as they are, rather than dropping them', () => {
    const r = stampDeletedItem([null, 7, 'x', { taskId: 'lunch' }], LUNCH, { name: 'Lunch duty', color: '#22c55e', icon: null });
    expect(r.blocks).toEqual([null, 7, 'x', { taskId: 'lunch', taskName: 'Lunch duty', taskColor: '#22c55e', taskIcon: null }]);
    expect(r.stamped).toBe(1);
  });

  it('stamping again changes nothing new; no colour given leaves the colour off; nothing to stamp is 0', () => {
    const once = stampDeletedItem(JSON.stringify([{ taskId: 'lunch' }]), LUNCH, { name: 'Lunch duty', color: '#22c55e', icon: 'utensils' });
    expect(stampDeletedItem(once.blocks, LUNCH, { name: 'Lunch duty', color: '#22c55e', icon: 'utensils' }).blocks).toEqual(once.blocks);
    expect(stampDeletedItem([{ taskId: 'lunch' }], LUNCH, { name: 'Lunch duty', color: null }).blocks).toEqual([{ taskId: 'lunch', taskName: 'Lunch duty' }]);
    expect(stampDeletedItem([{ taskId: 'gate' }], LUNCH, { name: 'Lunch duty' })).toEqual({ blocks: [{ taskId: 'gate' }], stamped: 0 });
    expect(stampDeletedItem('{broken', LUNCH, { name: 'Lunch duty' })).toEqual({ blocks: [], stamped: 0 });
  });

  it('a subject keeps its name and colour, a class only its name', () => {
    expect(stampDeletedItem([{ subjectId: 'math' }], { kind: 'subject', id: 'math' }, { name: 'Math', color: '#ef4444', icon: 'x' }).blocks)
      .toEqual([{ subjectId: 'math', subjectName: 'Math', subjectColor: '#ef4444' }]);
    expect(stampDeletedItem([{ classroomId: 'n1' }], { kind: 'classroom', id: 'n1' }, { name: 'N1', color: '#ef4444' }).blocks)
      .toEqual([{ classroomId: 'n1', classroomName: 'N1' }]);
  });
});

describe('Past timetables and deleted tasks', () => {
  it('says whether any past timetable uses the task (so the dialog can say its name is kept)', () => {
    expect(usedIn(LUNCH, [{ blocks: [{ taskId: 'gate' }] }, { blocks: JSON.stringify([{ taskId: 'lunch' }]) }])).toBe(true);
    expect(usedIn(LUNCH, [{ blocks: [{ taskId: 'gate' }] }, { blocks: 'not json' }])).toBe(false);
    expect(usedIn(LUNCH, [])).toBe(false);
  });

  it('names the deleted tasks in a timetable by their kept name with how many times — “A deleted task” when no name was kept', () => {
    const blocks = [
      { taskId: 'lunch', taskName: 'Lunch duty' }, { taskId: 'lunch', taskName: 'Lunch duty' }, { taskId: 'gate' },
      { taskId: 'nap' }, { taskId: 'nap2', taskName: '' }, { subjectId: 'math' }, null, { taskId: 42 },
    ];
    expect(deletedTasksIn(blocks, new Set(['gate']))).toEqual([{ name: 'Lunch duty', count: 2 }, { name: 'A deleted task', count: 2 }]);
    expect(deletedTasksIn(blocks, new Set(['gate', 'lunch', 'nap', 'nap2']))).toEqual([]);
    expect(deletedTasksIn('broken', new Set())).toEqual([]);
  });

  it('reads a timetable’s blocks from a list or JSON text — anything else is no blocks', () => {
    expect(blocksOf([{ a: 1 }])).toEqual([{ a: 1 }]);
    expect(blocksOf('[{"a":1}]')).toEqual([{ a: 1 }]);
    for (const v of ['{"a":1}', '{nope', null, undefined, 5, { a: 1 }]) expect(blocksOf(v)).toEqual([]);
  });
});
