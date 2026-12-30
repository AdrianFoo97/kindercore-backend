// Who may see which how-to guide (ADR 0076; how-to-guides.md §6, BR-GUIDE-3 to 7, 15). Pure rules; the endpoints'
// filtering is tested in integration/operation.guideAccess.test.ts.
import { describe, it, expect } from 'vitest';
import {
  SEES_EVERYTHING, categoryOpen, visibleCategories, closedCategoryIds, withClosedKept, type GuideAccess,
} from '../../services/guideAccess.logic.js';

const teacher: GuideAccess = { all: false, categoryIds: new Set(['open-1', 'open-2']) };
const nobody: GuideAccess = { all: false, categoryIds: new Set() };
const cat = (id: string) => ({ id, name: id, color: 'blue' });

describe('How-to guides — who may see which category (ADR 0076)', () => {
  it('opens a category only to a position it was given to — and every category to a guide manager or admin', () => {
    expect(categoryOpen(teacher, 'open-1')).toBe(true);
    expect(categoryOpen(teacher, 'closed')).toBe(false);
    expect(categoryOpen(nobody, 'open-1')).toBe(false);
    expect(categoryOpen(SEES_EVERYTHING, 'closed')).toBe(true);
  });

  it('shows a guide in one open and one closed category with only the open one — and hides it when all of them are closed (BR-GUIDE-4)', () => {
    expect(visibleCategories(teacher, [cat('closed'), cat('open-1')])?.map(c => c.id)).toEqual(['open-1']);
    expect(visibleCategories(teacher, [cat('closed'), cat('closed-2')])).toBeNull();
  });

  it('shows a guide with no category to everyone, even someone with no position (BR-GUIDE-5)', () => {
    expect(visibleCategories(nobody, [])).toEqual([]);
    expect(visibleCategories(teacher, [])).toEqual([]);
    expect(visibleCategories(nobody, [cat('open-1')])).toBeNull();
  });

  it('shows a guide manager every category of every guide', () => {
    expect(visibleCategories(SEES_EVERYTHING, [cat('a'), cat('b')])?.map(c => c.id)).toEqual(['a', 'b']);
  });

  it('names which of the categories a suggestion picked are closed to the suggester, once each — none for a guide manager', () => {
    expect(closedCategoryIds(teacher, ['open-1', 'closed', 'closed', 'open-2', 'other'])).toEqual(['closed', 'other']);
    expect(closedCategoryIds(teacher, ['open-1'])).toEqual([]);
    expect(closedCategoryIds(SEES_EVERYTHING, ['closed'])).toEqual([]);
  });

  it('keeps the guide’s closed categories on a suggestion the suggester can’t see or remove — after the ones they chose, without repeats (BR-GUIDE-15)', () => {
    expect(withClosedKept(teacher, ['open-2'], ['open-1', 'closed'])).toEqual(['open-2', 'closed']);
    expect(withClosedKept(teacher, [], ['closed', 'open-1'])).toEqual(['closed']);
    expect(withClosedKept(teacher, ['open-1'], ['open-1'])).toEqual(['open-1']);
  });

  it('lets a guide manager remove any category on a suggestion: nothing is kept beyond what they chose', () => {
    expect(withClosedKept(SEES_EVERYTHING, ['a'], ['b', 'c'])).toEqual(['a']);
  });
});
