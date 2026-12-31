import { describe, it, expect } from 'vitest';
import { requiredTrainingOf } from '../../services/payIncentives.logic.js';
import { doneFor, minOptionalFor, trainingChangeRefusal } from '../../services/externalTraining.logic.js';

// External training, slice 1 — the list and the allowance (external-training.md; ADR 0095 §1, §2, §5). Pure rules:
//   • the course list stored before the release reads as Once a semester, All positions and counted (BR-TRN-7, AC-TRN-1),
//     so every person's minimum of optional courses and every Done mark read as they did the day before;
//   • `doneFor(semester, frequency, records)`: whether a course is Done for an allowance semester, from the semesters its
//     records were done in — the same semester, the same calendar year, or that semester or any earlier one (BR-TRN-20,
//     AC-TRN-11);
//   • `trainingChangeRefusal(stored, next, access)`: which parts of the list a caller may change — the courses themselves
//     need "Manage the training list" (or admin), the allowance amount, the minimum and each course's "Counts toward the
//     training allowance" tick need "See pay & salaries" (or admin) (BR-TRN-10, AC-TRN-2). The reason is the words the
//     server answers 403 with.

/** The `required_training` setting exactly as the release before stores it: no frequency, positions or allowance tick
 *  (the same list as payIncentives.logic.test.ts's AC-TRN-1 test). */
const LEGACY = {
  allowanceSen: 10000, minOptional: 1, courses: [
    { id: 'c-first-aid', name: 'First aid & CPR', mandatory: true },
    { id: 'c-phonics', name: 'Phonics', mandatory: false },
    { id: 'c-old', name: 'Old workshop', mandatory: false, removed: true },
    { id: 'c-montessori', name: 'Montessori', mandatory: false },
  ],
};

const PAY_REFUSAL = 'Pay isn’t part of your access.';
const LIST_REFUSAL = 'Changing the training list isn’t part of your access.';

type Frequency = 'SEMESTER' | 'YEAR' | 'ONCE';
type StoredCourse = { id: string; name: string; mandatory: boolean; removed: boolean; frequency: Frequency; positionIds: 'ALL' | string[]; countsToAllowance: boolean };
const stored = (courses: StoredCourse[], over: { allowanceSen?: number; minOptional?: number } = {}) =>
  ({ allowanceSen: 10000, minOptional: 1, courses, ...over });
const course = (id: string, name: string, over: Partial<StoredCourse> = {}): StoredCourse =>
  ({ id, name, mandatory: false, removed: false, frequency: 'SEMESTER', positionIds: 'ALL', countsToAllowance: true, ...over });

/** First aid & CPR (mandatory) and Phonics (optional, not counted), with Old workshop removed; RM 100, at least 1 optional. */
const STORED = stored([
  course('c-first-aid', 'First aid & CPR', { mandatory: true }),
  course('c-phonics', 'Phonics', { countsToAllowance: false }),
  course('c-old', 'Old workshop', { removed: true }),
]);

type SentCourse = { id?: string; name: string; mandatory: boolean; frequency: Frequency; positionIds: 'ALL' | string[]; countsToAllowance?: boolean };
/** What a caller without pay sends: the courses still listed, without the allowance tick, and no amount or minimum. */
const sentWithoutPay = (courses: SentCourse[]) => ({ courses });
const UNCHANGED: SentCourse[] = [
  { id: 'c-first-aid', name: 'First aid & CPR', mandatory: true, frequency: 'SEMESTER', positionIds: 'ALL' },
  { id: 'c-phonics', name: 'Phonics', mandatory: false, frequency: 'SEMESTER', positionIds: 'ALL' },
];
/** The same list as a caller with pay sends it: with each tick, the amount and the minimum. */
const withPay = (over: { allowanceSen?: number; minOptional?: number; ticks?: [boolean, boolean]; courses?: SentCourse[] } = {}) => {
  const [firstAid, phonics] = over.ticks ?? [true, false];
  const courses = over.courses ?? [{ ...UNCHANGED[0], countsToAllowance: firstAid }, { ...UNCHANGED[1], countsToAllowance: phonics }];
  return { allowanceSen: over.allowanceSen ?? 10000, minOptional: over.minOptional ?? 1, courses };
};

const KEEPER = { manageList: true, seePay: false };
const PAY_ONLY = { manageList: false, seePay: true };
const ADMIN = { manageList: true, seePay: true };

describe('External training — the courses already on the list on release day (AC-TRN-1)', () => {
  // How the release before's list reads (Once a semester, All positions, counted) is in payIncentives.logic.test.ts,
  // beside the reader `requiredTrainingOf`.

  it('asks each person for the same number of optional courses as the school does when every course is for All positions — 1 stays 1, and 3 with only 2 optional courses still listed is 2', () => {
    const one = requiredTrainingOf(LEGACY);
    expect(one.minOptional).toBe(1);
    for (const position of ['P-TCH', 'P-COOK', null]) expect(minOptionalFor(one, position), String(position)).toBe(1);
    // Phonics and Montessori are the only optional courses still listed (Old workshop is removed).
    const three = requiredTrainingOf({ ...LEGACY, minOptional: 3 });
    expect(three.minOptional).toBe(2);
    for (const position of ['P-TCH', 'P-COOK', null]) expect(minOptionalFor(three, position), String(position)).toBe(2);
  });

  it('counts a once-a-semester course as done only in the semester it was done in — exactly as the allowance did before the release', () => {
    const done = [{ semester: '2026-S2' }];
    expect(doneFor('2026-S2', 'SEMESTER', done)).toBe(true);
    expect(doneFor('2026-S1', 'SEMESTER', done)).toBe(false);
    expect(doneFor('2027-S1', 'SEMESTER', done)).toBe(false);
    expect(doneFor('2026-S2', 'SEMESTER', [{ semester: '2026-S1' }, { semester: '2025-S2' }])).toBe(false);
    expect(doneFor('2026-S1', 'SEMESTER', [{ semester: '2026-S1' }, { semester: '2025-S2' }])).toBe(true);
    expect(doneFor('2026-S2', 'SEMESTER', [])).toBe(false);
  });
});

describe('External training — which semesters a yearly or once-only course counts for (AC-TRN-11)', () => {
  it('counts a once-a-year course done in March 2027 for both January–June and July–December 2027, and not for 2026 or 2028', () => {
    const march2027 = [{ semester: '2027-S1' }];
    expect(doneFor('2027-S1', 'YEAR', march2027)).toBe(true);
    expect(doneFor('2027-S2', 'YEAR', march2027)).toBe(true);
    expect(doneFor('2026-S2', 'YEAR', march2027)).toBe(false);
    expect(doneFor('2028-S1', 'YEAR', march2027)).toBe(false); // To do again in January 2028
    // Done in the years either side of 2027 isn't done in 2027.
    expect(doneFor('2027-S1', 'YEAR', [{ semester: '2026-S2' }, { semester: '2028-S1' }])).toBe(false);
  });

  it('counts a once-a-year course done in October 2027 for January–June 2027 too', () => {
    const october2027 = [{ semester: '2027-S2' }];
    expect(doneFor('2027-S1', 'YEAR', october2027)).toBe(true);
    expect(doneFor('2027-S2', 'YEAR', october2027)).toBe(true);
    expect(doneFor('2028-S1', 'YEAR', october2027)).toBe(false);
  });

  it('counts a once-only course done in July–December 2027 for that semester and every later one, but not for January–June 2027 or before', () => {
    const done = [{ semester: '2027-S2' }];
    expect(doneFor('2027-S1', 'ONCE', done)).toBe(false);
    expect(doneFor('2026-S2', 'ONCE', done)).toBe(false);
    expect(doneFor('2027-S2', 'ONCE', done)).toBe(true);
    expect(doneFor('2028-S1', 'ONCE', done)).toBe(true);
    expect(doneFor('2030-S2', 'ONCE', done)).toBe(true); // three years on, still done
  });

  it('never counts a once-only course nobody has done', () => {
    for (const semester of ['2026-S1', '2027-S1', '2027-S2', '2030-S2']) expect(doneFor(semester, 'ONCE', []), semester).toBe(false);
  });
});

describe('External training — who may change which part of the list (AC-TRN-2)', () => {
  it('lets a training list keeper without pay rename, reorder, add and remove courses and change their positions, how often and mandatory or optional', () => {
    expect(trainingChangeRefusal(STORED, sentWithoutPay(UNCHANGED), KEEPER)).toBeNull();
    const changed = sentWithoutPay([
      { id: 'c-phonics', name: 'Phonics & reading', mandatory: true, frequency: 'YEAR', positionIds: ['P-TCH'] },
      { name: 'Child protection', mandatory: true, frequency: 'ONCE', positionIds: 'ALL' },
      // First aid & CPR left out: removed.
    ]);
    expect(trainingChangeRefusal(STORED, changed, KEEPER)).toBeNull();
  });

  it('refuses a training list keeper without pay a change to the allowance amount, the minimum of optional courses or a course’s “Counts toward the training allowance” tick — a new course they tick included', () => {
    expect(trainingChangeRefusal(STORED, { ...sentWithoutPay(UNCHANGED), allowanceSen: 20000 }, KEEPER)).toBe(PAY_REFUSAL);
    expect(trainingChangeRefusal(STORED, { ...sentWithoutPay(UNCHANGED), minOptional: 0 }, KEEPER)).toBe(PAY_REFUSAL);
    expect(trainingChangeRefusal(STORED, sentWithoutPay([UNCHANGED[0], { ...UNCHANGED[1], countsToAllowance: true }]), KEEPER)).toBe(PAY_REFUSAL);
    expect(trainingChangeRefusal(STORED, sentWithoutPay([{ ...UNCHANGED[0], countsToAllowance: false }, UNCHANGED[1]]), KEEPER)).toBe(PAY_REFUSAL);
    expect(trainingChangeRefusal(STORED, sentWithoutPay([
      ...UNCHANGED, { name: 'Child protection', mandatory: true, frequency: 'ONCE', positionIds: 'ALL', countsToAllowance: true },
    ]), KEEPER)).toBe(PAY_REFUSAL);
  });

  it('refuses a training list keeper without pay who sends the allowance amount, the minimum or any “Counts toward the training allowance” tick at all — even the stored value, and even a new course left unticked', () => {
    const sent: [string, unknown][] = [
      ['the stored amount', { ...sentWithoutPay(UNCHANGED), allowanceSen: 10000 }],
      ['the stored minimum', { ...sentWithoutPay(UNCHANGED), minOptional: 1 }],
      ['a listed course’s stored tick (on)', sentWithoutPay([{ ...UNCHANGED[0], countsToAllowance: true }, UNCHANGED[1]])],
      ['a listed course’s stored tick (off)', sentWithoutPay([UNCHANGED[0], { ...UNCHANGED[1], countsToAllowance: false }])],
      ['a new course unticked', sentWithoutPay([
        ...UNCHANGED, { name: 'Child protection', mandatory: true, frequency: 'ONCE', positionIds: 'ALL', countsToAllowance: false },
      ])],
    ];
    for (const [what, next] of sent) expect(trainingChangeRefusal(STORED, next as never, KEEPER), what).toBe(PAY_REFUSAL);
  });

  it('lets someone with pay but not the list function change only the allowance amount, the minimum and the ticks — any other change to the list is refused', () => {
    expect(trainingChangeRefusal(STORED, withPay(), PAY_ONLY)).toBeNull();
    expect(trainingChangeRefusal(STORED, withPay({ allowanceSen: 25000, minOptional: 0, ticks: [false, true] }), PAY_ONLY)).toBeNull();
    const [firstAid, phonics] = withPay().courses;
    const refused: [string, SentCourse[]][] = [
      ['a rename', [{ ...firstAid, name: 'First aid' }, phonics]],
      ['a new order', [phonics, firstAid]],
      ['a new course', [firstAid, phonics, { name: 'Child protection', mandatory: true, frequency: 'ONCE', positionIds: 'ALL', countsToAllowance: false }]],
      ['a removal', [firstAid]],
      ['other positions', [{ ...firstAid, positionIds: ['P-TCH'] }, phonics]],
      ['another frequency', [{ ...firstAid, frequency: 'YEAR' }, phonics]],
      ['mandatory to optional', [{ ...firstAid, mandatory: false }, phonics]],
    ];
    for (const [what, courses] of refused) expect(trainingChangeRefusal(STORED, withPay({ courses }), PAY_ONLY), what).toBe(LIST_REFUSAL);
  });

  it('lets an admin change every part of the list at once', () => {
    const everything = withPay({
      allowanceSen: 30000, minOptional: 0, courses: [
        { id: 'c-phonics', name: 'Phonics & reading', mandatory: true, frequency: 'YEAR', positionIds: ['P-TCH'], countsToAllowance: true },
        { name: 'Child protection', mandatory: true, frequency: 'ONCE', positionIds: 'ALL', countsToAllowance: true },
      ],
    });
    expect(trainingChangeRefusal(STORED, everything, ADMIN)).toBeNull();
  });
});
