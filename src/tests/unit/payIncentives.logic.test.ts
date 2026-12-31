import { describe, it, expect } from 'vitest';
import {
  MAX_AMOUNT_SEN, NO_TRAINING, PAST_SEMESTERS, ownIncentiveRefusal, recentSemesters, recordSemesterProblem, requiredTrainingOf,
  requiredTrainingProblem, semesterOn, semesterProblem, tiersOf, tiersProblem,
} from '../../services/payIncentives.logic.js';

// Pay incentives — the pure rules (payIncentives.logic.ts, 1.268.0). HR sets the required training behind the
// per-semester allowance (an allowance, a course list with mandatory / optional courses, and "at least N optional"), and
// the qualification tiers (name, condition, monthly amount). Semesters are January–June (S1) and July–December (S2) by
// the Malaysian date. Amounts are whole sen, 0 to RM 99,999.99. Names are at most 120 characters, two of the same name
// (ignoring case) are refused, and nobody changes their own training or tier.

const course = (name: string, mandatory = false) => ({ name, mandatory });
const training = (over: Partial<{ allowanceSen: unknown; minOptional: unknown; courses: { name: string; mandatory: boolean }[] }> = {}) =>
  ({ allowanceSen: 20000, minOptional: 1, courses: [course('First aid', true), course('Phonics'), course('Montessori')], ...over });
const tier = (name: string, amountSen: unknown = 10000, condition = '') => ({ name, condition, amountSen });

describe('Pay incentives — which semester a day is in (Malaysian date)', () => {
  it('puts January to June in S1 and July to December in S2, by the Malaysian date — 30 June 11:59 pm is S1, 1 July 12 am is S2', () => {
    expect(semesterOn(new Date('2026-01-15T04:00:00Z'))).toBe('2026-S1');
    expect(semesterOn(new Date('2026-06-30T15:59:59Z'))).toBe('2026-S1'); // 30 Jun, 11:59 pm in Malaysia
    expect(semesterOn(new Date('2026-06-30T16:00:00Z'))).toBe('2026-S2'); // 1 Jul, 12:00 am in Malaysia
    expect(semesterOn(new Date('2026-12-31T15:59:59Z'))).toBe('2026-S2');
  });

  it('starts the next year’s S1 at midnight on 1 January in Malaysia, while it is still 31 December in UTC', () => {
    expect(semesterOn(new Date('2026-12-31T16:00:00Z'))).toBe('2027-S1');
  });

  it('offers this semester and the 5 before it, newest first, across a year end', () => {
    expect(PAST_SEMESTERS).toBe(5);
    expect(recentSemesters('2026-S2')).toEqual(['2026-S2', '2026-S1', '2025-S2', '2025-S1', '2024-S2', '2024-S1']);
    expect(recentSemesters('2027-S1')).toEqual(['2027-S1', '2026-S2', '2026-S1', '2025-S2', '2025-S1', '2024-S2']);
    expect(recentSemesters('2026-S1', 1)).toEqual(['2026-S1', '2025-S2']);
  });

  it('refuses a semester that isn’t one, or one that hasn’t started — and reads any past one', () => {
    for (const bad of ['', '2026', '2026-S3', '2026-S0', '26-S1', '2026-s1', ' 2026-S1', null, 202601]) {
      expect(semesterProblem(bad, '2026-S2'), String(bad)).toBe('Choose a semester.');
    }
    expect(semesterProblem('2027-S1', '2026-S2')).toBe('Training can’t be recorded for a semester that hasn’t started.');
    expect(semesterProblem('2026-S2', '2026-S1')).toBe('Training can’t be recorded for a semester that hasn’t started.');
    expect(semesterProblem('2026-S2', '2026-S2')).toBeNull();
    expect(semesterProblem('2019-S1', '2026-S2')).toBeNull();
  });

  it('records training only for this semester and the 5 before it — the 6th one back is read-only', () => {
    expect(recordSemesterProblem('2026-S2', '2026-S2')).toBeNull();
    expect(recordSemesterProblem('2024-S1', '2026-S2')).toBeNull(); // 5 back
    expect(recordSemesterProblem('2023-S2', '2026-S2')).toBe('Training can only be recorded for this semester and the 5 before it.');
    expect(recordSemesterProblem('2027-S1', '2026-S2')).toBe('Training can’t be recorded for a semester that hasn’t started.');
    expect(recordSemesterProblem('2026-S9', '2026-S2')).toBe('Choose a semester.');
  });
});

describe('Pay incentives — nobody changes their own', () => {
  it('refuses a change to one’s own training or tier, and lets one through for someone else or for a caller with no staff record', () => {
    expect(ownIncentiveRefusal('t-hana', 't-hana')).toBe('You can’t change your own training or tier.');
    expect(ownIncentiveRefusal('t-hana', 't-ann')).toBeNull();
    expect(ownIncentiveRefusal(null, 't-ann')).toBeNull();
    expect(ownIncentiveRefusal(undefined, 't-ann')).toBeNull();
  });
});

describe('Pay incentives — reading the stored settings', () => {
  it('reads nothing set up when the setting is missing, not readable or the wrong shape', () => {
    for (const raw of [null, undefined, '', 'not json', '[]', [], 42, { tiers: 'x' }]) {
      expect(requiredTrainingOf(raw), String(raw)).toEqual(NO_TRAINING);
    }
    expect(NO_TRAINING).toEqual({ allowanceSen: 0, minOptional: 0, courses: [] });
    for (const raw of [null, undefined, '', 'not json', [], { tiers: 'x' }, { tiers: {} }]) {
      expect(tiersOf(raw), String(raw)).toEqual([]);
    }
  });

  it('reads the training from stored JSON text or an object, keeping the order, a removed course and its flags — and drops rows it can’t read', () => {
    const stored = {
      allowanceSen: 20000, minOptional: 1, courses: [
        { id: 'c1', name: 'First aid', mandatory: true },
        { id: 'c2', name: 'Phonics', mandatory: false, removed: true },
        { id: 'c3', name: 'Montessori', mandatory: 'yes' },
        { name: 'No id' }, { id: 'c4' }, 'junk', null,
      ],
    };
    // Stored without a frequency, positions or allowance tick, each course reads as Once a semester, All positions and
    // counted (external training, BR-TRN-7).
    const asBefore = { frequency: 'SEMESTER', positionIds: 'ALL', countsToAllowance: true };
    const want = {
      allowanceSen: 20000, minOptional: 1, courses: [
        { id: 'c1', name: 'First aid', mandatory: true, removed: false, ...asBefore },
        { id: 'c2', name: 'Phonics', mandatory: false, removed: true, ...asBefore },
        { id: 'c3', name: 'Montessori', mandatory: false, removed: false, ...asBefore },
      ],
    };
    expect(requiredTrainingOf(stored)).toEqual(want);
    expect(requiredTrainingOf(JSON.stringify(stored))).toEqual(want);
  });

  it('never reads more optional courses needed than are still listed, nor below 0, and reads a bad allowance as RM 0', () => {
    const courses = [{ id: 'c1', name: 'A', mandatory: false }, { id: 'c2', name: 'B', mandatory: false, removed: true }, { id: 'c3', name: 'C', mandatory: true }];
    expect(requiredTrainingOf({ allowanceSen: 100, minOptional: 3, courses }).minOptional).toBe(1);
    expect(requiredTrainingOf({ allowanceSen: 100, minOptional: -2, courses }).minOptional).toBe(0);
    expect(requiredTrainingOf({ allowanceSen: 100, minOptional: 1.5, courses }).minOptional).toBe(0);
    for (const bad of [-1, 12.5, MAX_AMOUNT_SEN + 1, '200', null]) {
      expect(requiredTrainingOf({ allowanceSen: bad, minOptional: 0, courses }).allowanceSen, String(bad)).toBe(0);
    }
    expect(requiredTrainingOf({ allowanceSen: MAX_AMOUNT_SEN, minOptional: 0, courses }).allowanceSen).toBe(9_999_999);
  });

  it('reads the tiers in order, with an empty condition when none is stored — and drops a tier without an id, a name or a whole-sen amount', () => {
    const stored = {
      tiers: [
        { id: 't1', name: 'Diploma', condition: 'CGPA > 3', amountSen: 10000 },
        { id: 't2', name: 'Degree', amountSen: 30000 },
        { id: 't3', name: 'Half sen', amountSen: 100.5 },
        { id: 't4', name: 'Too much', amountSen: MAX_AMOUNT_SEN + 1 },
        { name: 'No id', amountSen: 100 }, { id: 't5', amountSen: 100 }, { id: 't6', name: 'Negative', amountSen: -1 },
      ],
    };
    const want = [
      { id: 't1', name: 'Diploma', condition: 'CGPA > 3', amountSen: 10000 },
      { id: 't2', name: 'Degree', condition: '', amountSen: 30000 },
    ];
    expect(tiersOf(stored)).toEqual(want);
    expect(tiersOf(JSON.stringify(stored))).toEqual(want);
  });
});

describe('External training — the course list stored before the release (AC-TRN-1)', () => {
  // The `required_training` setting exactly as the release before stores it: no frequency, positions or allowance tick.
  const LEGACY = {
    allowanceSen: 10000, minOptional: 1, courses: [
      { id: 'c-first-aid', name: 'First aid & CPR', mandatory: true },
      { id: 'c-phonics', name: 'Phonics', mandatory: false },
      { id: 'c-old', name: 'Old workshop', mandatory: false, removed: true },
      { id: 'c-montessori', name: 'Montessori', mandatory: false },
    ],
  };

  it('reads every course stored before the release as Once a semester, All positions and counted, keeping its name, mandatory or optional, removed flag and order — RM 100 and at least 1 optional, as stored', () => {
    const want = {
      allowanceSen: 10000, minOptional: 1, courses: [
        { id: 'c-first-aid', name: 'First aid & CPR', mandatory: true, removed: false, frequency: 'SEMESTER', positionIds: 'ALL', countsToAllowance: true },
        { id: 'c-phonics', name: 'Phonics', mandatory: false, removed: false, frequency: 'SEMESTER', positionIds: 'ALL', countsToAllowance: true },
        { id: 'c-old', name: 'Old workshop', mandatory: false, removed: true, frequency: 'SEMESTER', positionIds: 'ALL', countsToAllowance: true },
        { id: 'c-montessori', name: 'Montessori', mandatory: false, removed: false, frequency: 'SEMESTER', positionIds: 'ALL', countsToAllowance: true },
      ],
    };
    expect(requiredTrainingOf(LEGACY)).toEqual(want);
    // Stored as JSON text (as MariaDB hands it back), it reads the same.
    expect(requiredTrainingOf(JSON.stringify(LEGACY))).toEqual(want);
  });
});

describe('Pay incentives — what stops the required training being saved', () => {
  it('lets a good list through — including no courses at all, RM 0 and the top amount', () => {
    expect(requiredTrainingProblem(training())).toBeNull();
    expect(requiredTrainingProblem(training({ courses: [], minOptional: 0, allowanceSen: 0 }))).toBeNull();
    expect(requiredTrainingProblem(training({ allowanceSen: MAX_AMOUNT_SEN }))).toBeNull();
  });

  it('says what’s wrong with the allowance: missing, not whole sen, below RM 0 or above RM 99,999.99', () => {
    expect(requiredTrainingProblem(training({ allowanceSen: undefined }))).toBe('Enter the allowance.');
    expect(requiredTrainingProblem(training({ allowanceSen: Number.NaN }))).toBe('Enter the allowance.');
    expect(requiredTrainingProblem(training({ allowanceSen: '200' }))).toBe('Enter the allowance.');
    expect(requiredTrainingProblem(training({ allowanceSen: 100.5 }))).toBe('Enter the allowance in ringgit and sen.');
    expect(requiredTrainingProblem(training({ allowanceSen: -1 }))).toBe('The allowance can’t be below RM 0.');
    expect(requiredTrainingProblem(training({ allowanceSen: MAX_AMOUNT_SEN + 1 }))).toBe('The allowance can’t be more than RM 99,999.99.');
  });

  it('allows 100 courses but not 101, and needs a name of at most 120 characters on every course', () => {
    const many = (n: number) => Array.from({ length: n }, (_, i) => course(`Course ${i + 1}`));
    expect(requiredTrainingProblem(training({ courses: many(100) }))).toBeNull();
    expect(requiredTrainingProblem(training({ courses: many(101) }))).toBe('List at most 100 courses.');
    expect(requiredTrainingProblem(training({ courses: [course('First aid', true), course('   ')] }))).toBe('Give every course a name.');
    expect(requiredTrainingProblem(training({ courses: [course('x'.repeat(120))], minOptional: 0 }))).toBeNull();
    expect(requiredTrainingProblem(training({ courses: [course('x'.repeat(121))], minOptional: 0 }))).toBe('Course names can be at most 120 characters.');
    // The name is trimmed before it is measured.
    expect(requiredTrainingProblem(training({ courses: [course(`  ${'x'.repeat(120)}  `)], minOptional: 0 }))).toBeNull();
  });

  it('refuses two courses with the same name, ignoring case and spaces, and names the second as typed', () => {
    expect(requiredTrainingProblem(training({ courses: [course('First aid', true), course(' first AID ')] })))
      .toBe('Two courses are called “first AID”.');
  });

  it('needs “at least N optional” to be a whole number from 0 up to the number of optional courses — with 1 said as 1', () => {
    for (const bad of [-1, 1.5, '1', null, undefined]) {
      expect(requiredTrainingProblem(training({ minOptional: bad })), String(bad)).toBe('Enter how many optional courses are needed, 0 or more.');
    }
    expect(requiredTrainingProblem(training({ minOptional: 2 }))).toBeNull();
    expect(requiredTrainingProblem(training({ minOptional: 3 }))).toBe('There are only 2 optional courses, so at most 2 can be needed.');
    expect(requiredTrainingProblem(training({ courses: [course('First aid', true), course('Phonics')], minOptional: 2 })))
      .toBe('There’s only 1 optional course, so at most 1 can be needed.');
    expect(requiredTrainingProblem(training({ courses: [course('First aid', true)], minOptional: 1 })))
      .toBe('There are only 0 optional courses, so at most 0 can be needed.');
  });
});

describe('Pay incentives — what stops the qualification tiers being saved', () => {
  it('lets good tiers through — including none, RM 0 and a condition of 120 characters', () => {
    expect(tiersProblem([tier('Diploma', 10000, 'CGPA > 3'), tier('Degree', 30000)])).toBeNull();
    expect(tiersProblem([])).toBeNull();
    expect(tiersProblem([tier('Certificate', 0, 'c'.repeat(120))])).toBeNull();
  });

  it('allows 20 tiers but not 21, and needs a qualification name of at most 120 characters and a condition of at most 120', () => {
    const many = (n: number) => Array.from({ length: n }, (_, i) => tier(`Tier ${i + 1}`));
    expect(tiersProblem(many(20))).toBeNull();
    expect(tiersProblem(many(21))).toBe('List at most 20 tiers.');
    expect(tiersProblem([tier('Diploma'), tier('  ')])).toBe('Give every tier a qualification name.');
    expect(tiersProblem([tier('x'.repeat(121))])).toBe('Qualification names can be at most 120 characters.');
    expect(tiersProblem([tier('Diploma', 100, 'c'.repeat(121))])).toBe('Conditions can be at most 120 characters.');
  });

  it('names the tier whose amount is wrong: missing, not whole sen, below RM 0 or above RM 99,999.99', () => {
    expect(tiersProblem([tier('Diploma'), tier(' Degree ', null)])).toBe('Enter the amount for Degree.');
    expect(tiersProblem([tier('Degree', 50.5)])).toBe('Enter the amount for Degree in ringgit and sen.');
    expect(tiersProblem([tier('Degree', -100)])).toBe('The amount for Degree can’t be below RM 0.');
    expect(tiersProblem([tier('Degree', MAX_AMOUNT_SEN + 1)])).toBe('The amount for Degree can’t be more than RM 99,999.99.');
  });

  it('refuses two tiers with the same name, ignoring case and spaces', () => {
    expect(tiersProblem([tier('Degree', 30000), tier('DEGREE ', 40000)])).toBe('Two tiers are called “DEGREE”.');
  });
});
