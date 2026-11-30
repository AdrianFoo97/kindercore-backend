import { describe, it, expect } from 'vitest';
import { savedFingerprint, weekFingerprint, type BlockLike } from '../../services/planner/workingCopyMatch.logic.js';

// Planner → is the working copy exactly a saved timetable? The server compares the
// branch's week with each saved timetable's blocks, ignoring order, ids and dates.

const block = (over: Partial<BlockLike> = {}): BlockLike => ({
  dayOfWeek: 0, startMinute: 480, durationMinutes: 60, teacherId: 'amy', subjectId: 'math', taskId: null, classroomId: 'n1',
  assignedTeacherIds: null, notes: null, isLocked: false, ...over,
});
const week = [block(), block({ startMinute: 540, teacherId: null, classroomId: 'n2' }), block({ dayOfWeek: 2, taskId: 'lunch', subjectId: null })];

describe('Planner — is the working copy exactly a saved timetable?', () => {
  it('the same blocks in any order match — ids, dates and other stored extras don’t matter', () => {
    const shuffled = [week[2], week[0], week[1]];
    expect(weekFingerprint(shuffled)).toBe(weekFingerprint(week));
    // A working-copy row has an id, week and branch; the saved snapshot doesn't
    const rows = week.map((b, i) => ({ ...b, id: `blk-${i}`, weekDate: new Date('2000-01-03'), branchId: 'a' }));
    expect(weekFingerprint(rows)).toBe(weekFingerprint(week));
    expect(savedFingerprint(JSON.parse(JSON.stringify(shuffled)))).toBe(weekFingerprint(rows));
  });

  it('any change to a block’s time, length, day, teacher, subject, task, class, extra teachers, note or lock breaks the match', () => {
    const base = weekFingerprint(week);
    const changes: Partial<BlockLike>[] = [
      { startMinute: 510 }, { durationMinutes: 30 }, { dayOfWeek: 1 }, { teacherId: 'ben' }, { subjectId: 'art' }, { taskId: 'duty' },
      { classroomId: 'n3' }, { assignedTeacherIds: ['ben'] }, { notes: 'Bring paint' }, { isLocked: true },
    ];
    for (const c of changes) expect(weekFingerprint([block(c), week[1], week[2]]), JSON.stringify(c)).not.toBe(base);
    expect(weekFingerprint(week.slice(0, 2))).not.toBe(base); // a block removed
    expect(weekFingerprint([...week, block({ dayOfWeek: 4 })])).not.toBe(base); // a block added
  });

  it('reads notes and extra teachers the same however they are stored — trimmed, blank as none, a list as text or an array', () => {
    expect(weekFingerprint([block({ notes: '  Bring paint ' })])).toBe(weekFingerprint([block({ notes: 'Bring paint' })]));
    expect(weekFingerprint([block({ notes: '   ' })])).toBe(weekFingerprint([block({ notes: null })]));
    expect(weekFingerprint([block({ assignedTeacherIds: '["ben","cat"]' })])).toBe(weekFingerprint([block({ assignedTeacherIds: ['cat', 'ben'] })]));
    expect(weekFingerprint([block({ assignedTeacherIds: [] })])).toBe(weekFingerprint([block({ assignedTeacherIds: null })]));
    expect(weekFingerprint([block({ isLocked: null })])).toBe(weekFingerprint([block({ isLocked: false })]));
  });

  it('an older saved timetable without the lock or task fields still matches the same week', () => {
    const { isLocked: _l, taskId: _t, ...old } = block();
    expect(savedFingerprint([old])).toBe(weekFingerprint([block({ isLocked: false, taskId: null })]));
    expect(savedFingerprint([old])).not.toBe(weekFingerprint([block({ isLocked: true })]));
  });

  it('a saved timetable stored as JSON text matches like one stored as a list; a damaged one never matches', () => {
    expect(savedFingerprint(JSON.stringify(week))).toBe(weekFingerprint(week));
    expect(savedFingerprint('{not json')).toBeNull();
    expect(savedFingerprint({ blocks: week })).toBeNull();
    expect(savedFingerprint(null)).toBeNull();
    // An empty saved timetable matches an empty week (and nothing else)
    expect(savedFingerprint([])).toBe(weekFingerprint([]));
    expect(savedFingerprint([])).not.toBe(weekFingerprint(week));
  });
});
