import { describe, it, expect } from 'vitest';
import {
  NOTICE_CATEGORY_ICONS, NOTICE_CATEGORY_NAME_MAX, SCHOOL_NEWS_ICON, STARTING_NOTICE_CATEGORIES, builtInPatchProblem, categoryUsableForNotice,
  eventsCategoryColour, nameProblemStatus, noticeCategoryDeleteRefusal, noticeCategoryIconProblem, noticeCategoryNameProblem,
} from '../../services/staffNoticeCategories.logic.js';
import { changesOnlyCategory } from '../../services/staffNotices.logic.js';
import { nextSortOrder, reorderIssue } from '../../services/listOrder.logic.js';

// Notice categories (staff-noticeboard.md §14, ADR 0020): the server's rules with no database — the starting list, the
// icon set, a unique name of at most 30 characters, the three built-ins (General, the default; New students, for school
// news; Events, for school events — BR-NB-62) known by their marker and never deleted, Events' colour when start-up makes it, deleting one in use only with somewhere to move its notices, and an
// edit that changes only the category never asking staff to confirm again.

const list = [
  { id: 'gen', name: 'General', builtIn: 'DEFAULT' as const },
  { id: 'events', name: 'Events', builtIn: 'EVENTS' as const },
  { id: 'meetings', name: 'Meetings & training', builtIn: null },
  { id: 'health', name: 'Health & safety', builtIn: null },
  { id: 'news', name: 'New students', builtIn: 'SCHOOL_NEWS' as const },
];

describe('Notice categories — the starting list and the icon set', () => {
  it('starts the school on General (the default), Policy & procedure, Health & safety, Holidays & closures, Events, Meetings & training, Reminders & deadlines and New students (built in) — with their icons, colours and starting values (AC-NB-42)', () => {
    expect(STARTING_NOTICE_CATEGORIES.map(c => [c.name, c.icon, c.color, c.builtIn, c.newNoticesAskConfirm, c.newNoticesNoEnd])).toEqual([
      ['General', 'faBullhorn', '#14b8a6', 'DEFAULT', false, false],
      ['Policy & procedure', 'faFileLines', '#3b82f6', null, true, true],
      ['Health & safety', 'faShieldHalved', '#ef4444', null, true, false],
      ['Holidays & closures', 'faCalendarXmark', '#22c55e', null, false, false],
      ['Events', 'faStar', '#ec4899', 'EVENTS', false, false],
      ['Meetings & training', 'faUsers', '#a855f7', null, false, false],
      ['Reminders & deadlines', 'faClock', '#f59e0b', null, false, false],
      ['New students', 'faChildren', '#84cc16', 'SCHOOL_NEWS', false, false],
    ]);
  });

  it('offers about 30 icons, each once, and every starting category but New students uses one of them', () => {
    expect(NOTICE_CATEGORY_ICONS.length).toBeGreaterThanOrEqual(25);
    expect(NOTICE_CATEGORY_ICONS.length).toBeLessThanOrEqual(40);
    expect(new Set(NOTICE_CATEGORY_ICONS).size).toBe(NOTICE_CATEGORY_ICONS.length);
    for (const c of STARTING_NOTICE_CATEGORIES.filter(c => c.builtIn !== 'SCHOOL_NEWS')) expect(noticeCategoryIconProblem(c.icon), c.name).toBeNull();
  });

  it('refuses an icon not in the set, the children icon (New students’ own) and the pin (AC-NB-46)', () => {
    expect(SCHOOL_NEWS_ICON).toBe('faChildren');
    expect(noticeCategoryIconProblem('faStar')).toBeNull();
    for (const icon of ['faChildren', 'faThumbtack', 'faSkull', '', 'faStar ', 'fastar']) expect(noticeCategoryIconProblem(icon), icon).toBe('Pick an icon from the list.');
  });
});

describe('Notice categories — names', () => {
  it('refuses a blank name and one over 30 characters, saying how long it is now (AC-NB-45)', () => {
    expect(NOTICE_CATEGORY_NAME_MAX).toBe(30);
    expect(noticeCategoryNameProblem('   ', list)).toBe('Give the category a name.');
    expect(noticeCategoryNameProblem('x'.repeat(31), list)).toBe('Keep the name to 30 characters (now 31).');
    expect(noticeCategoryNameProblem('x'.repeat(30), list)).toBeNull();
    // Spaces at either end don't count towards the 30.
    expect(noticeCategoryNameProblem(`  ${'x'.repeat(30)}  `, list)).toBeNull();
  });

  it('refuses a name another category has — “ general ” and “new students” included — ignoring capitals and spaces at either end (AC-NB-45)', () => {
    expect(noticeCategoryNameProblem(' general ', list)).toBe('There\'s already a category called “general”.');
    expect(noticeCategoryNameProblem('new students', list)).toBe('There\'s already a category called “new students”.');
    expect(noticeCategoryNameProblem('HEALTH  &  safety', list)).toBe('There\'s already a category called “HEALTH  &  safety”.');
    expect(noticeCategoryNameProblem('Inspection & compliance', list)).toBeNull();
  });

  it('answers a blank or too-long name as a bad request (400) and a name already used as a clash (409)', () => {
    expect(nameProblemStatus('   ')).toBe(400);
    expect(nameProblemStatus('x'.repeat(31))).toBe(400);
    expect(nameProblemStatus(` ${'x'.repeat(30)} `)).toBe(409);
    expect(nameProblemStatus(' general ')).toBe(409);
  });

  it('lets a category keep (or re-case) its own name when it’s saved again, but not take another’s', () => {
    expect(noticeCategoryNameProblem('Events', list, 'events')).toBeNull();
    expect(noticeCategoryNameProblem('EVENTS', list, 'events')).toBeNull();
    expect(noticeCategoryNameProblem('General', list, 'events')).toBe('There\'s already a category called “General”.');
  });
});

describe('Notice categories — the two built-ins', () => {
  it('lets New students change only its name and colour — never its icon or starting values (AC-NB-53)', () => {
    const news = { builtIn: 'SCHOOL_NEWS' as const };
    const fixed = 'New students’ icon is fixed for school news, and it has no starting values.';
    expect(builtInPatchProblem(news, { })).toBeNull();
    expect(builtInPatchProblem(news, { icon: 'faStar' })).toBe(fixed);
    expect(builtInPatchProblem(news, { newNoticesAskConfirm: false })).toBe(fixed);
    expect(builtInPatchProblem(news, { newNoticesNoEnd: true })).toBe(fixed);
  });

  it('lets General and any other category change its icon and starting values (AC-NB-43)', () => {
    const all = { icon: 'faStar', newNoticesAskConfirm: true, newNoticesNoEnd: true };
    expect(builtInPatchProblem({ builtIn: 'DEFAULT' }, all)).toBeNull();
    expect(builtInPatchProblem({ builtIn: null }, all)).toBeNull();
  });

  it('puts a notice in any category that exists except New students (AC-NB-44)', () => {
    expect(categoryUsableForNotice({ builtIn: null })).toBe(true);
    expect(categoryUsableForNotice({ builtIn: 'DEFAULT' })).toBe(true);
    expect(categoryUsableForNotice({ builtIn: 'SCHOOL_NEWS' })).toBe(false);
    expect(categoryUsableForNotice(undefined)).toBe(false);
  });
});

describe('Notice categories — deleting one', () => {
  it('never deletes General or New students — even when renamed — with the reason (AC-NB-48)', () => {
    const renamed = list.map(c => c.id === 'gen' ? { ...c, name: 'Announcements' } : c.id === 'news' ? { ...c, name: 'New friends' } : c);
    expect(noticeCategoryDeleteRefusal('gen', 'meetings', renamed, 0)).toEqual({ status: 409, message: '“Announcements” is the default category — it can’t be deleted.' });
    expect(noticeCategoryDeleteRefusal('news', 'meetings', renamed, 0)).toEqual({ status: 409, message: '“New friends” is built in for school news — it can’t be deleted.' });
  });

  it('deletes a category no notice uses; one notices use needs a category to move them to, saying how many (AC-NB-48)', () => {
    expect(noticeCategoryDeleteRefusal('meetings', undefined, list, 0)).toBeNull();
    expect(noticeCategoryDeleteRefusal('meetings', undefined, list, 1)).toEqual({ status: 409, message: '1 notice uses it — pick a category to move it to.' });
    expect(noticeCategoryDeleteRefusal('meetings', undefined, list, 4)).toEqual({ status: 409, message: '4 notices use it — pick a category to move them to.' });
    expect(noticeCategoryDeleteRefusal('meetings', 'gen', list, 4)).toBeNull();
    expect(noticeCategoryDeleteRefusal('meetings', 'health', list, 4)).toBeNull();
    // Events may take the notices of a category being deleted — it holds ordinary notices too.
    expect(noticeCategoryDeleteRefusal('meetings', 'events', list, 4)).toBeNull();
  });

  it('refuses moving the notices into New students, into the category itself or into one that doesn’t exist (AC-NB-48)', () => {
    const pickAnother = { status: 400, message: 'Pick another category to move its notices to.' };
    expect(noticeCategoryDeleteRefusal('meetings', 'news', list, 4)).toEqual(pickAnother);
    expect(noticeCategoryDeleteRefusal('meetings', 'meetings', list, 4)).toEqual(pickAnother);
    expect(noticeCategoryDeleteRefusal('meetings', 'gone', list, 4)).toEqual(pickAnother);
  });

  it('says when the category is already gone', () => {
    expect(noticeCategoryDeleteRefusal('gone', 'gen', list, 0)).toEqual({ status: 404, message: 'That category no longer exists.' });
  });
});

describe('Notice categories — Events, built in for school events', () => {
  it('never deletes Events — even renamed — with the reason, whatever it holds or wherever its notices would go (AC-NB-59)', () => {
    const refused = { status: 409, message: '“Events” is built in for school events — it can’t be deleted.' };
    expect(noticeCategoryDeleteRefusal('events', undefined, list, 0)).toEqual(refused);
    expect(noticeCategoryDeleteRefusal('events', 'gen', list, 2)).toEqual(refused);
    const renamed = list.map(c => (c.id === 'events' ? { ...c, name: 'School events' } : c));
    expect(noticeCategoryDeleteRefusal('events', 'gen', renamed, 0)).toEqual({ status: 409, message: '“School events” is built in for school events — it can’t be deleted.' });
  });

  it('lets Events change its icon and starting values like any category, and still hold an ordinary notice (AC-NB-59)', () => {
    expect(builtInPatchProblem({ builtIn: 'EVENTS' }, { icon: 'faMusic', newNoticesAskConfirm: true, newNoticesNoEnd: true })).toBeNull();
    expect(categoryUsableForNotice({ builtIn: 'EVENTS' })).toBe(true);
  });

  it('colours a new Events pink when no other category is pink — capitals don’t count — else the first free far-apart hue, never rose (BR-NB-62)', () => {
    expect(eventsCategoryColour([])).toBe('#ec4899');
    expect(eventsCategoryColour(['#14b8a6', '#84cc16'])).toBe('#ec4899');
    expect(eventsCategoryColour(['#14b8a6', '#EC4899'])).toBe('#06b6d4');
    expect(eventsCategoryColour(['#ec4899', '#06B6D4', '#eab308'])).toBe('#8b5cf6');
    // Rose sits next to pink (BR-COLOUR-12): it's the last fallback, never the one after pink.
    expect(eventsCategoryColour(['#ec4899'])).not.toBe('#f43f5e');
  });

  it('falls back to pink when every colour on its list is taken (sharing a colour is allowed)', () => {
    const all = ['#ec4899', '#06b6d4', '#eab308', '#8b5cf6', '#10b981', '#f97316', '#0ea5e9', '#f43f5e'];
    expect(eventsCategoryColour(all.slice(0, -1))).toBe('#f43f5e');
    expect(eventsCategoryColour(all)).toBe('#ec4899');
  });
});

describe('Notice categories — a list in the school’s own order', () => {
  it('takes a new order only when it lists exactly the categories there are now — each once', () => {
    expect(reorderIssue(['news', 'gen', 'events', 'meetings', 'health'], list)).toBeNull();
    const stale = 'The list changed — reload and try again.';
    expect(reorderIssue(['news', 'gen', 'events', 'meetings'], list)).toBe(stale); // one missing (added meanwhile)
    expect(reorderIssue(['news', 'gen', 'events', 'meetings', 'health', 'x'], list)).toBe(stale); // one deleted meanwhile
    expect(reorderIssue(['news', 'gen', 'gen', 'meetings', 'health'], list)).toBe(stale); // twice
  });

  it('puts a new item after the highest place, even when deletes left gaps — never at the count; the first item of an empty list is 0', () => {
    expect(nextSortOrder([])).toBe(0);
    expect(nextSortOrder([{ sortOrder: 0 }, { sortOrder: 1 }, { sortOrder: 2 }])).toBe(3);
    // Middle ones deleted: 3 left, the highest at 7 — the count (3) would put the new one in the middle.
    expect(nextSortOrder([{ sortOrder: 0 }, { sortOrder: 7 }, { sortOrder: 4 }])).toBe(8);
  });
});

describe('Notice categories — changing a notice’s category', () => {
  const before = {
    title: 'Pick-up procedure', body: 'Gate B from Monday.', audience: { everyone: false, branchIds: ['A', 'B'], departmentIds: ['ACADEMIC'] },
    pinned: false, asksConfirm: true, showUntil: null as string | null, categoryId: 'gen',
  };

  it('sees an edit that changes only the category — audience lists in another order and spaces round the title don’t count (AC-NB-51)', () => {
    expect(changesOnlyCategory(before, { ...before, categoryId: 'policy' }, false)).toBe(true);
    expect(changesOnlyCategory(before, {
      ...before, categoryId: 'policy', title: ' Pick-up procedure ', audience: { everyone: false, branchIds: ['B', 'A'], departmentIds: ['ACADEMIC'] },
    }, false)).toBe(true);
  });

  it('doesn’t count it as category-only when the category stayed, or anything else changed too — text, audience, pin, confirm, end date or files (AC-NB-51)', () => {
    const moved = { ...before, categoryId: 'policy' };
    expect(changesOnlyCategory(before, before, false)).toBe(false);
    expect(changesOnlyCategory(before, { ...moved, title: 'Pick-up procedure v2' }, false)).toBe(false);
    expect(changesOnlyCategory(before, { ...moved, body: 'Gate C from Monday.' }, false)).toBe(false);
    expect(changesOnlyCategory(before, { ...moved, audience: { everyone: true, branchIds: [], departmentIds: [] } }, false)).toBe(false);
    expect(changesOnlyCategory(before, { ...moved, audience: { everyone: false, branchIds: ['A'], departmentIds: ['ACADEMIC'] } }, false)).toBe(false);
    expect(changesOnlyCategory(before, { ...moved, audience: { everyone: false, branchIds: ['A', 'B'], departmentIds: [] } }, false)).toBe(false);
    expect(changesOnlyCategory(before, { ...moved, pinned: true }, false)).toBe(false);
    expect(changesOnlyCategory(before, { ...moved, asksConfirm: false }, false)).toBe(false);
    expect(changesOnlyCategory(before, { ...moved, showUntil: '2026-12-31' }, false)).toBe(false);
    expect(changesOnlyCategory(before, moved, true)).toBe(false);
  });
});
