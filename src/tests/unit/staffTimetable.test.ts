import { describe, it, expect } from 'vitest';
import { blocksFromJson, classTimetable, classesInTimetables, myTimetable, type Lookups, type PublishedTimetable } from '../../services/planner/staffTimetable.logic.js';

// Staff app → the published timetable: your own blocks only, and a class's lessons.

const l: Lookups = {
  subjects: new Map([['math', { name: 'Math', color: '#f00' }], ['art', { name: 'Art', color: '#0f0' }]]),
  classes: new Map([['n1', { name: 'N1' }], ['p1', { name: 'P1' }]]),
  tasks: new Map([['lunch', { name: 'Lunch Break', color: '#22c55e', icon: 'utensils' }]]),
  staff: new Map([['amy', { name: 'Amy' }], ['ben', { name: 'Ben' }]]), // 'ph-1' is a placeholder — not here
};
const block = (over: Partial<PublishedTimetable['blocks'][number]>) => ({ dayOfWeek: 0, startMinute: 540, durationMinutes: 60, teacherId: null, assignedTeacherIds: null, subjectId: null, taskId: null, classroomId: null, ...over });
const skudai: PublishedTimetable = { branchId: 'b1', branchName: 'Skudai', name: 'Term 1', publishedAt: null, hours: { openMinute: null, closeMinute: null }, blocks: [
  block({ teacherId: 'amy', subjectId: 'math', classroomId: 'n1', dayOfWeek: 1 }),
  block({ teacherId: 'ben', subjectId: 'art', classroomId: 'n1', startMinute: 600 }),
  block({ teacherId: 'amy', taskId: 'lunch', startMinute: 720, durationMinutes: 30 }),
  block({ teacherId: 'ph-1', subjectId: 'art', classroomId: 'n1', startMinute: 660 }),
] };
const bukit: PublishedTimetable = { branchId: 'b2', branchName: 'Bukit Indah', name: 'Term 1', publishedAt: null, hours: { openMinute: null, closeMinute: null }, blocks: [
  block({ teacherId: 'ben', assignedTeacherIds: ['amy'], subjectId: 'math', classroomId: 'p1' }),
] };

describe('Staff timetable — what each person sees', () => {
  it('shows a person only their own lessons and tasks, from every branch they work at, in day / time order', () => {
    const mine = myTimetable('amy', [skudai, bukit], l);
    expect(mine.map(b => `${b.dayOfWeek} ${b.startMinute} ${b.title} ${b.className ?? '-'} ${b.branchName}`)).toEqual([
      '0 540 Math P1 Bukit Indah', '0 720 Lunch Break - Skudai', '1 540 Math N1 Skudai',
    ]);
    expect(mine.find(b => b.kind === 'task')?.icon).toBe('utensils');
    // Each lesson says which class it's for by id, as two branches may each have an "N1"; a duty has none.
    expect(mine.map(b => b.classId)).toEqual(['p1', null, 'n1']);
    // Ben's own art lesson never appears in Amy's.
    expect(mine.some(b => b.title === 'Art')).toBe(false);
  });

  it('names no class on a block whose class is gone, by name or by id', () => {
    const gone: PublishedTimetable = { ...skudai, blocks: [block({ teacherId: 'amy', subjectId: 'math', classroomId: 'closed' })] };
    expect(myTimetable('amy', [gone], l).map(b => [b.title, b.classId, b.className])).toEqual([['Math', null, null]]);
  });

  it('shows a class’s lessons with who teaches them — a placeholder teacher is never named', () => {
    expect(classTimetable('n1', [skudai, bukit], l)).toEqual([
      { dayOfWeek: 0, startMinute: 600, durationMinutes: 60, subject: 'Art', color: '#0f0', teachers: ['Ben'] },
      { dayOfWeek: 0, startMinute: 660, durationMinutes: 60, subject: 'Art', color: '#0f0', teachers: [] },
      { dayOfWeek: 1, startMinute: 540, durationMinutes: 60, subject: 'Math', color: '#f00', teachers: ['Amy'] },
    ]);
    expect(classesInTimetables([skudai, bukit], l)).toEqual([{ id: 'p1', name: 'P1', branchName: 'Bukit Indah' }, { id: 'n1', name: 'N1', branchName: 'Skudai' }]);
  });

  it('reads stored blocks safely — anything malformed is left out', () => {
    expect(blocksFromJson('not json')).toEqual([]);
    expect(blocksFromJson(JSON.stringify([block({}), { dayOfWeek: 'x' }]))).toHaveLength(1);
  });
});
