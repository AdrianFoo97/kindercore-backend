import { describe, it, expect } from 'vitest';
import {
  DEFAULT_GROW_CARDS, GROW_CARD_KEYS, GROW_DEFAULTS, conditionsProblem, growCardProblem, growCardsOf, isGrowCardKey, storedGrowCard,
  tiersProblem, type GrowCards,
} from '../../services/growMyPay.logic.js';

// Settings → Grow my pay, without a database (grow-my-pay.md BR-GMP-1 to 19): reading the stored setting with the defaults
// filled in for anything missing or broken (a staff card never shows a half-read setting), the checks a card must pass
// before it's saved, with their words, and what's stored — text equal to the default is kept as null, so a later default
// reaches every school that never changed it; a blank note means "no note".

const tiers = (...pairs: [number, number][]) => pairs.map(([enrolments, ratePct]) => ({ enrolments, ratePct }));
const DEFAULT_TIERS = tiers([1, 15], [2, 20], [3, 25], [4, 30]);

describe('Grow my pay — reading the setting (BR-GMP-6, 18; AC-GMP-4, 13)', () => {
  it('gives every card on, the default words and the numbers My pay showed before, when nothing is stored', () => {
    for (const raw of [null, undefined, '', 'not json', 42, [], 'null']) expect(growCardsOf(raw), String(raw)).toEqual(DEFAULT_GROW_CARDS);
    expect(DEFAULT_GROW_CARDS.promotion).toEqual({ enabled: true, description: null, note: null, appraisalRequired: 75, needsSupervisorApproval: false });
    // The drive card: RM 60 a trip, and no allowance a day at all since 2027-01-01 (BR-GMP-10).
    expect(DEFAULT_GROW_CARDS.trainingDay).toEqual({ enabled: true, description: null, note: null, driveBonusSen: 6000, conditions: null });
    expect(growCardsOf(null).trainingDay).not.toHaveProperty('perDaySen');
    expect(DEFAULT_GROW_CARDS.enrolment.tiers).toEqual(DEFAULT_TIERS);
    expect(GROW_CARD_KEYS).toEqual(['promotion', 'level', 'trainingDay', 'enrolment', 'requiredTraining', 'qualification']);
  });

  it('keeps what was saved, read from an object or from stored text', () => {
    const saved = {
      promotion: { enabled: false, description: 'Step up.', note: '', appraisalRequired: 70, needsSupervisorApproval: false },
      enrolment: { enabled: true, description: null, note: null, tiers: tiers([1, 10], [5, 35]), conditions: ['Form in'] },
      trainingDay: { enabled: true, description: null, note: null, perDaySen: 2500, driveBonusSen: 0, conditions: [] },
    };
    for (const raw of [saved, JSON.stringify(saved)]) {
      const cards = growCardsOf(raw);
      expect(cards.promotion).toEqual(saved.promotion);
      expect(cards.enrolment).toEqual(saved.enrolment);
      expect(cards.trainingDay).toEqual(saved.trainingDay);
      expect(cards.level).toEqual(DEFAULT_GROW_CARDS.level);
    }
  });

  it('fills each missing or broken field from the defaults, never guessing at it', () => {
    const cards = growCardsOf({
      promotion: { enabled: 'yes', description: 7, note: ['x'], appraisalRequired: 7.5, needsSupervisorApproval: 'yes' },
      level: 'broken',
      trainingDay: { perDaySen: 0, driveBonusSen: -1, conditions: ['ok', 3] },
      enrolment: { conditions: 'one line' },
    });
    // Only an explicit false turns a card off.
    expect(cards.promotion).toEqual({ enabled: true, description: null, note: null, appraisalRequired: 75, needsSupervisorApproval: false });
    expect(cards.level).toEqual(DEFAULT_GROW_CARDS.level);
    expect(cards.trainingDay).toEqual(DEFAULT_GROW_CARDS.trainingDay);
    expect(cards.enrolment).toEqual(DEFAULT_GROW_CARDS.enrolment);
    expect(growCardsOf({ promotion: { appraisalRequired: 101 } }).promotion.appraisalRequired).toBe(75);
    expect(growCardsOf({ promotion: { appraisalRequired: 1 } }).promotion.appraisalRequired).toBe(1);
    // A broken stored allowance a day is dropped, never replaced by a made-up one; a sound one is kept as saved (AC-GMP-22).
    expect(growCardsOf({ trainingDay: { perDaySen: 10_000_000 } }).trainingDay).not.toHaveProperty('perDaySen');
    expect(growCardsOf({ trainingDay: { perDaySen: 2500 } }).trainingDay.perDaySen).toBe(2500);
  });

  it('replaces a bad tier list whole with the default tiers — never half of one', () => {
    for (const bad of [
      [{ enrolments: 1, ratePct: 15 }, { enrolments: 'two', ratePct: 20 }],
      tiers([1, 15], [3, 20], [2, 25]),
      tiers([1, 101]),
      [],
      'tiers',
    ]) expect(growCardsOf({ enrolment: { tiers: bad } }).enrolment.tiers, JSON.stringify(bad)).toEqual(DEFAULT_TIERS);
    expect(growCardsOf({ enrolment: { tiers: tiers([2, 12.5]) } }).enrolment.tiers).toEqual(tiers([2, 12.5]));
  });
});

describe('Grow my pay — the checks a card must pass (BR-GMP-4, 5, 8, 10, 12 to 15)', () => {
  const promotion = (over: Partial<GrowCards['promotion']> = {}) => ({ ...DEFAULT_GROW_CARDS.promotion, ...over });
  const training = (over: Partial<GrowCards['trainingDay']> = {}) => ({ ...DEFAULT_GROW_CARDS.trainingDay, ...over });
  const enrolment = (over: Partial<GrowCards['enrolment']> = {}) => ({ ...DEFAULT_GROW_CARDS.enrolment, ...over });

  it('takes every default card as it is', () => {
    for (const key of GROW_CARD_KEYS) expect(growCardProblem(key, DEFAULT_GROW_CARDS[key]), key).toBeNull();
  });

  it('refuses a blank description, or one or a note over the limit, saying how long it is now — 300 and 150 are fine', () => {
    expect(growCardProblem('level', { enabled: true, description: '   ', note: null })).toBe('Enter a description.');
    expect(growCardProblem('level', { enabled: true, description: 'x'.repeat(301), note: null })).toBe('Keep the description to 300 characters (301 now).');
    expect(growCardProblem('level', { enabled: true, description: 'x'.repeat(300), note: null })).toBeNull();
    expect(growCardProblem('level', { enabled: true, description: null, note: 'n'.repeat(151) })).toBe('Keep the note to 150 characters (151 now).');
    expect(growCardProblem('level', { enabled: true, description: null, note: 'n'.repeat(150) })).toBeNull();
    // A blank note is "no note", not a problem.
    expect(growCardProblem('qualification', { enabled: false, description: null, note: '' })).toBeNull();
  });

  it('needs the average appraisal for a promotion as a whole number from 1 to 100 (AC-GMP-5)', () => {
    const words = 'The average appraisal needed must be a whole number from 1 to 100.';
    for (const bad of [0, 101, 7.5, NaN]) expect(growCardProblem('promotion', promotion({ appraisalRequired: bad })), String(bad)).toBe(words);
    for (const ok of [1, 70, 100]) expect(growCardProblem('promotion', promotion({ appraisalRequired: ok }))).toBeNull();
  });

  it('needs only a drive bonus of RM 0 or more, at most RM 99,999.99 — no allowance a day, whatever one holds (AC-GMP-7)', () => {
    const { perDaySen: _gone, ...noDaily } = training();
    expect(growCardProblem('trainingDay', noDaily as GrowCards['trainingDay']), 'no allowance a day at all').toBeNull();
    expect(growCardProblem('trainingDay', training({ perDaySen: 0 })), 'an allowance a day of RM 0').toBeNull();
    expect(growCardProblem('trainingDay', training({ driveBonusSen: -1 }))).toBe('The drive bonus can’t be below RM 0.00.');
    expect(growCardProblem('trainingDay', training({ driveBonusSen: 10_000_000 }))).toBe('Use RM 99,999.99 or less for the drive bonus.');
    for (const ok of [0, 6000, 9_999_999]) expect(growCardProblem('trainingDay', training({ driveBonusSen: ok })), String(ok)).toBeNull();
  });

  it('checks the condition lines: none is fine, an empty line or one over 120 characters is not, and at most 10 (AC-GMP-10)', () => {
    expect(conditionsProblem(null)).toBeNull();
    expect(conditionsProblem([])).toBeNull();
    expect(conditionsProblem(['Form in', '  '])).toBe('Enter each condition, or remove the empty one.');
    expect(conditionsProblem(['c'.repeat(121)])).toBe('Keep each condition to 120 characters (121 now).');
    expect(conditionsProblem(Array(11).fill('Line'))).toBe('Up to 10 conditions.');
    expect(conditionsProblem(Array(10).fill('Line'))).toBeNull();
    expect(growCardProblem('trainingDay', training({ conditions: [''] }))).toBe('Enter each condition, or remove the empty one.');
    expect(growCardProblem('enrolment', enrolment({ conditions: [''] }))).toBe('Enter each condition, or remove the empty one.');
  });

  it('checks the commission tiers: at least one, at most 10, enrolments rising from 1, each rate above 0% and at most 100% with 2 decimals (AC-GMP-9)', () => {
    expect(tiersProblem([])).toBe('Add at least one tier.');
    expect(tiersProblem(Array.from({ length: 11 }, (_, i) => ({ enrolments: i + 1, ratePct: 10 })))).toBe('Up to 10 tiers.');
    expect(tiersProblem(Array.from({ length: 10 }, (_, i) => ({ enrolments: i + 1, ratePct: 10 })))).toBeNull();
    expect(tiersProblem(tiers([0, 10]))).toBe('Enrolments must be a whole number from 1.');
    expect(tiersProblem(tiers([1.5, 10]))).toBe('Enrolments must be a whole number from 1.');
    expect(tiersProblem(tiers([1, 15], [3, 25], [2, 20]))).toBe('Each tier needs more enrolments than the one above.');
    expect(tiersProblem(tiers([1, 15], [1, 20]))).toBe('Each tier needs more enrolments than the one above.');
    expect(tiersProblem(tiers([1, 0]))).toBe('Commission must be more than 0% and at most 100%.');
    expect(tiersProblem(tiers([1, 100.01]))).toBe('Commission must be more than 0% and at most 100%.');
    expect(tiersProblem(tiers([1, 12.345]))).toBe('Use at most 2 decimal places for the commission.');
    expect(tiersProblem(tiers([1, 12.5], [2, 100]))).toBeNull();
    expect(growCardProblem('enrolment', enrolment({ tiers: tiers([2, 20], [1, 15]) }))).toBe('Each tier needs more enrolments than the one above.');
  });
});

describe('Grow my pay — the drive card’s default words (BR-GMP-14, 25; AC-GMP-19)', () => {
  it('reads “Drive your own vehicle…” with the note “Submit trip details to HR.” and the lines “Drives own vehicle” and “Carpools with other teachers” — nothing about attending', () => {
    expect(GROW_DEFAULTS.trainingDay).toEqual({
      description: 'Drive your own vehicle to approved training and carpool with other teachers to earn a bonus for each trip, paid above petrol cost.',
      note: 'Submit trip details to HR.',
    });
    expect(GROW_DEFAULTS.trainingDayConditions).toEqual(['Drives own vehicle', 'Carpools with other teachers']);
  });
});

describe('Grow my pay — what’s stored (BR-GMP-4, 6; AC-GMP-4)', () => {
  it('stores text equal to the default as null, so a later default reaches a school that never changed it — trimmed first', () => {
    const d = GROW_DEFAULTS.level;
    expect(storedGrowCard('level', { enabled: true, description: ` ${d.description} `, note: d.note })).toEqual({ enabled: true, description: null, note: null });
    expect(storedGrowCard('level', { enabled: false, description: '  Grow by level. ', note: ' Soon. ' })).toEqual({ enabled: false, description: 'Grow by level.', note: 'Soon.' });
    expect(storedGrowCard('level', { enabled: true, description: null, note: null })).toEqual({ enabled: true, description: null, note: null });
  });

  it('keeps a blank note as “no note”, but stores null where the default is no note too (Required training)', () => {
    expect(storedGrowCard('qualification', { enabled: true, description: null, note: '' }).note).toBe('');
    expect(storedGrowCard('qualification', { enabled: true, description: null, note: '   ' }).note).toBe('');
    expect(GROW_DEFAULTS.requiredTraining.note).toBe('');
    expect(storedGrowCard('requiredTraining', { enabled: true, description: null, note: '' }).note).toBeNull();
  });

  it('gives the promotion card no note by default, so a blank promotion note is stored as the default', () => {
    expect(GROW_DEFAULTS.promotion.note).toBe('');
    const promotion = DEFAULT_GROW_CARDS.promotion;
    expect(storedGrowCard('promotion', { ...promotion, note: '' }).note).toBeNull();
    expect(storedGrowCard('promotion', { ...promotion, note: ' Ask HR. ' }).note).toBe('Ask HR.');
  });

  it('keeps no condition lines as none, stores the default lines as null, and keeps other lines trimmed in their order', () => {
    const training = DEFAULT_GROW_CARDS.trainingDay;
    expect(storedGrowCard('trainingDay', { ...training, conditions: [] }).conditions).toEqual([]);
    expect(storedGrowCard('trainingDay', { ...training, conditions: [...GROW_DEFAULTS.trainingDayConditions] }).conditions).toBeNull();
    expect(storedGrowCard('trainingDay', { ...training, conditions: [' B ', 'A'] }).conditions).toEqual(['B', 'A']);
    const enrolment = DEFAULT_GROW_CARDS.enrolment;
    expect(storedGrowCard('enrolment', { ...enrolment, conditions: GROW_DEFAULTS.enrolmentConditions.map(l => ` ${l}`) }).conditions).toBeNull();
    // A list in another order isn't the default.
    expect(storedGrowCard('enrolment', { ...enrolment, conditions: [...GROW_DEFAULTS.enrolmentConditions].reverse() }).conditions)
      .toEqual([...GROW_DEFAULTS.enrolmentConditions].reverse());
  });

  it('stores the numbers as sent, and only the card’s own fields', () => {
    expect(storedGrowCard('promotion', { ...DEFAULT_GROW_CARDS.promotion, appraisalRequired: 70, needsSupervisorApproval: false, extra: 1 } as never))
      .toEqual({ enabled: true, description: null, note: null, appraisalRequired: 70, needsSupervisorApproval: false });
    expect(storedGrowCard('enrolment', { ...DEFAULT_GROW_CARDS.enrolment, tiers: [{ enrolments: 1, ratePct: 15, id: 'x' }] as never }).tiers)
      .toEqual([{ enrolments: 1, ratePct: 15 }]);
    expect(storedGrowCard('trainingDay', { ...DEFAULT_GROW_CARDS.trainingDay, perDaySen: 2500, driveBonusSen: 0 }))
      .toMatchObject({ perDaySen: 2500, driveBonusSen: 0 });
  });

  it('knows the six cards’ names and nothing else', () => {
    for (const key of GROW_CARD_KEYS) expect(isGrowCardKey(key)).toBe(true);
    for (const key of ['', 'salary', 'Promotion', 'constructor']) expect(isGrowCardKey(key), key).toBe(false);
  });
});
