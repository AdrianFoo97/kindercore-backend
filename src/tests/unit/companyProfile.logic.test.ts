import { describe, it, expect } from 'vitest';
import {
  MISSIONS_MAX, MISSION_TEXT_MAX, MISSION_TITLE_MAX, MISSION_ZH_MAX, VISION_MAX,
  missionsOf, missionsProblem, storedMissions, storedVision, visionOf, visionProblem,
} from '../../services/companyProfile.logic.js';

// The company's vision and missions (Settings → Company; ADR 0070; company-profile.md BR-CO-3 to 6): the rules on their
// own, no database. Old saves (a plain vision string; a list of mission strings) read as the new shape; a save is refused
// with the reason when something is too long, never cut to fit; blank extras are stored as none.

const mission = (over: Record<string, unknown> = {}) => ({ text: 'Teach with care', zh: null, title: null, icon: null, ...over });

describe('Company vision — reading what is stored', () => {
  it('reads a vision saved before Chinese text as its English with no Chinese, also when the database sends it as text', () => {
    expect(visionOf('To nurture every child')).toEqual({ text: 'To nurture every child', zh: null });
    expect(visionOf(JSON.stringify({ text: 'To nurture', zh: '培育' }))).toEqual({ text: 'To nurture', zh: '培育' });
    expect(visionOf({ text: 'To nurture', zh: '培育' })).toEqual({ text: 'To nurture', zh: '培育' });
  });

  it('reads a blank or missing Chinese text as none, and anything it can’t read as no vision', () => {
    expect(visionOf({ text: 'To nurture', zh: '   ' })).toEqual({ text: 'To nurture', zh: null });
    expect(visionOf({ text: 'To nurture' })).toEqual({ text: 'To nurture', zh: null });
    for (const raw of [undefined, null, 5, [], ['x']]) expect(visionOf(raw), JSON.stringify(raw)).toEqual({ text: '', zh: null });
    expect(visionOf({ zh: '培育' })).toEqual({ text: '', zh: '培育' });
  });
});

describe('Company vision — what can be saved (BR-CO-3, 6)', () => {
  it('takes 1,000 characters in each language — spaces around them not counted — and the old plain text', () => {
    expect(VISION_MAX).toBe(1000);
    expect(visionProblem({ text: 'x'.repeat(1000), zh: '育'.repeat(1000) })).toBeNull();
    expect(visionProblem({ text: `  ${'x'.repeat(1000)}  `, zh: null })).toBeNull();
    expect(visionProblem({ text: 'To nurture' })).toBeNull();
    expect(visionProblem('To nurture')).toBeNull();
  });

  it('refuses 1,001 characters in English or in Chinese, saying which', () => {
    expect(visionProblem({ text: 'x'.repeat(1001), zh: null })).toBe('Keep the vision to 1000 characters.');
    expect(visionProblem('x'.repeat(1001))).toBe('Keep the vision to 1000 characters.');
    expect(visionProblem({ text: 'To nurture', zh: '育'.repeat(1001) })).toBe('Keep the Chinese vision to 1000 characters.');
  });

  it('refuses a vision that isn’t text or { text, zh } with text in each', () => {
    for (const value of [5, true, null, ['To nurture'], { text: 5 }, { text: 'To nurture', zh: 7 }, { text: ['x'] }]) {
      expect(visionProblem(value), JSON.stringify(value)).toBe('Check the vision and try again.');
    }
  });

  it('stores the vision trimmed, with a blank Chinese text as none, and the old plain text in the new shape', () => {
    expect(storedVision({ text: '  To nurture  ', zh: '  培育 ' })).toEqual({ text: 'To nurture', zh: '培育' });
    expect(storedVision({ text: 'To nurture', zh: '   ' })).toEqual({ text: 'To nurture', zh: null });
    expect(storedVision({ text: 'To nurture' })).toEqual({ text: 'To nurture', zh: null });
    expect(storedVision(' To nurture ')).toEqual({ text: 'To nurture', zh: null });
  });
});

describe('Company missions — reading what is stored (BR-CO-5)', () => {
  it('reads missions saved as plain text with no Chinese, title or icon, keeping their order, also when sent as text', () => {
    expect(missionsOf(['Teach with care', 'Partner with families'])).toEqual([mission(), mission({ text: 'Partner with families' })]);
    expect(missionsOf(JSON.stringify(['Teach with care']))).toEqual([mission()]);
  });

  it('reads the new shape, blank extras as none and an icon outside the set as none (the default shows)', () => {
    expect(missionsOf([{ text: 'Teach', zh: '教', title: 'Teachers', icon: 'people' }])).toEqual([mission({ text: 'Teach', zh: '教', title: 'Teachers', icon: 'people' })]);
    expect(missionsOf([{ text: 'Teach', zh: ' ', title: '', icon: 'trophy' }])).toEqual([mission({ text: 'Teach' })]);
    expect(missionsOf([{ text: 'Teach', icon: 'retired-key' }])[0].icon).toBeNull();
  });

  it('leaves out an item it can’t read, and reads anything that isn’t a list as no missions', () => {
    expect(missionsOf(['Teach with care', { title: 'No text' }, 5, null, { text: 7 }])).toEqual([mission()]);
    for (const raw of [undefined, null, 'Teach', { text: 'Teach' }, 'not json']) expect(missionsOf(raw), JSON.stringify(raw)).toEqual([]);
  });
});

describe('Company missions — what can be saved (BR-CO-4, 6)', () => {
  it('takes up to 10 missions at their limits — 500 characters of text, 500 of Chinese, a 40-character title — and old plain text', () => {
    expect([MISSIONS_MAX, MISSION_TEXT_MAX, MISSION_ZH_MAX, MISSION_TITLE_MAX]).toEqual([10, 500, 500, 40]);
    const longest = { text: 'x'.repeat(500), zh: '教'.repeat(500), title: 't'.repeat(40), icon: 'children' };
    expect(missionsProblem(Array.from({ length: 10 }, () => longest))).toBeNull();
    expect(missionsProblem(['Teach with care', { text: 'Partner', title: null, zh: null, icon: null }])).toBeNull();
    expect(missionsProblem([])).toBeNull();
  });

  it('refuses an 11th mission', () => {
    expect(missionsProblem(Array.from({ length: 11 }, () => 'Teach'))).toBe('Up to 10 missions.');
  });

  it('refuses a mission with no text, and one over each limit, naming which mission and what', () => {
    expect(missionsProblem(['Teach', { text: '   ', title: 'Families' }])).toBe('Enter mission 2, or remove it.');
    expect(missionsProblem(['Teach', ''])).toBe('Enter mission 2, or remove it.');
    expect(missionsProblem([{ text: 'x'.repeat(501) }])).toBe('Keep mission 1 to 500 characters.');
    expect(missionsProblem(['Teach', 'Care', { text: 'Teach', zh: '教'.repeat(501) }])).toBe('Keep mission 3’s Chinese text to 500 characters.');
    expect(missionsProblem([{ text: 'Teach', title: 't'.repeat(41) }])).toBe('Keep mission 1’s title to 40 characters.');
  });

  it('refuses an icon outside the core values’ set, and anything that isn’t a list of missions', () => {
    for (const icon of ['trophy', '', 5]) expect(missionsProblem([{ text: 'Teach', icon }]), String(icon)).toBe('Choose each mission’s icon from the list.');
    for (const value of [{ text: 'Teach' }, 'Teach', null, 5]) expect(missionsProblem(value), JSON.stringify(value)).toBe('Check the missions and try again.');
    for (const item of [5, null, ['Teach'], { text: 'Teach', title: 4 }, { text: 'Teach', zh: false }]) {
      expect(missionsProblem([item]), JSON.stringify(item)).toBe('Check the missions and try again.');
    }
  });

  it('stores each mission in the new shape, trimmed, with blank extras as none — an old plain one included', () => {
    expect(storedMissions([' Teach with care ', { text: ' Partner ', zh: ' 合作 ', title: ' Families ', icon: 'family' }, { text: 'Grow', zh: '', title: '  ' }]))
      .toEqual([mission(), { text: 'Partner', zh: '合作', title: 'Families', icon: 'family' }, mission({ text: 'Grow' })]);
  });
});
