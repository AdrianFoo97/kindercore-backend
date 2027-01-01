import { describe, it, expect } from 'vitest';
import * as rules from '../../services/externalTraining.logic.js';

// External training, slice 4 — the staff's own pages (ADR 0095 §8; external-training.md BR-TRN-15, 18, 24). Pure rules,
// one copy each:
//   • `staffCourseStatus`: a course's status for semester S as staff see it — Done, Waiting, Not done (history, or the
//     period is over), Not approved (the latest proof counting for S was rejected, with its reason), else To do — with
//     how it was done ({ source, on }, never who) and a waiting proof that counts for another period (`waitingFor`);
//   • `trainingSummary`: the My training card's counts over the live courses — mandatory and optional, each done /
//     waiting / to do (AC-TRN-4);
//   • `sendWindow(frequency, today)`: the semesters a proof may be dated in, oldest first, each from its first day to its
//     last (or today) — once only: any day (null). `proofDateProblem` is built on it, so the screen and the server agree.
//
// The rules are read off the module (`rules.x`) so a missing one fails as "not a function", not as a load error.
// The argument shapes are the tester's proposal for the builder (ADR 0095 §8 names the rules and their results):
//   staffCourseStatus({ semester, current, frequency, removed, records, proofs })
//     records: { semester, source, attendedOn, recordedAt }   proofs: { semester, status, sentAt, reason }

type Frequency = 'SEMESTER' | 'YEAR' | 'ONCE';
type Rec = { semester: string; source: 'TICK' | 'PROOF'; attendedOn: string | null; recordedAt: Date };
type Proof = { semester: string; status: 'WAITING' | 'APPROVED' | 'REJECTED'; sentAt: Date; reason: string | null };
type Status = { status: string; done: { source: string; on: string } | null; reason: string | null; waitingFor: string | null };
const r = rules as unknown as {
  staffCourseStatus: (c: { semester: string; current: string; frequency: Frequency; removed: boolean; records: Rec[]; proofs: Proof[] }) => Status;
  trainingSummary: (courses: { mandatory: boolean; removed: boolean; status: string }[]) => unknown;
  sendWindow: (frequency: Frequency, today: string) => { semester: string; from: string; to: string }[] | null;
  proofDateProblem: (attendedOn: string, frequency: Frequency, today: string) => string | null;
};

const CURRENT = '2027-S1';
const tick = (semester: string, recordedAt = '2027-02-02T20:00:00.000Z'): Rec => ({ semester, source: 'TICK', attendedOn: null, recordedAt: new Date(recordedAt) });
const fromProof = (semester: string, attendedOn: string): Rec => ({ semester, source: 'PROOF', attendedOn, recordedAt: new Date('2027-03-05T02:00:00.000Z') });
const proof = (semester: string, status: Proof['status'], sentAt: string, reason: string | null = null): Proof => ({ semester, status, sentAt: new Date(sentAt), reason });
const statusOf = (over: { semester?: string; current?: string; frequency?: Frequency; removed?: boolean; records?: Rec[]; proofs?: Proof[] }) =>
  r.staffCourseStatus({ semester: CURRENT, current: CURRENT, frequency: 'SEMESTER', removed: false, records: [], proofs: [], ...over });

describe('External training — a course’s status on the staff pages (ADR 0095 §8; BR-TRN-18)', () => {
  it('reads Done from a record making the course Done for the semester — a tick on the Malaysian day it was recorded, a proof on its date attended — and never who', () => {
    expect(statusOf({ records: [tick(CURRENT)] })).toEqual({ status: 'DONE', done: { source: 'TICK', on: '2027-02-03' }, reason: null, waitingFor: null });
    expect(statusOf({ records: [fromProof(CURRENT, '2027-02-12')] })).toEqual({ status: 'DONE', done: { source: 'PROOF', on: '2027-02-12' }, reason: null, waitingFor: null });
    // A yearly course done last semester of the same year, and a once-only course done years ago, are Done now.
    expect(statusOf({ semester: '2027-S2', current: '2027-S2', frequency: 'YEAR', records: [tick('2027-S1')] }).status).toBe('DONE');
    expect(statusOf({ frequency: 'ONCE', records: [tick('2024-S1')] }).status).toBe('DONE');
  });

  it('reads Waiting when a waiting proof counts for the semester — Done comes first', () => {
    expect(statusOf({ proofs: [proof(CURRENT, 'WAITING', '2027-03-03T02:00:00Z')] })).toEqual({ status: 'WAITING', done: null, reason: null, waitingFor: null });
    expect(statusOf({ records: [tick(CURRENT)], proofs: [proof(CURRENT, 'WAITING', '2027-03-03T02:00:00Z')] }).status).toBe('DONE');
  });

  it('reads Not approved, with the reason, when the latest proof counting for the semester was rejected — a later waiting one comes first', () => {
    const rejected = proof(CURRENT, 'REJECTED', '2027-03-03T02:00:00Z', 'Blurry photo');
    expect(statusOf({ proofs: [rejected] })).toEqual({ status: 'NOT_APPROVED', done: null, reason: 'Blurry photo', waitingFor: null });
    expect(statusOf({ proofs: [rejected, proof(CURRENT, 'WAITING', '2027-03-09T02:00:00Z')] }).status).toBe('WAITING');
    // Only the latest counts: an older rejection before a newer one with another reason.
    expect(statusOf({ proofs: [proof(CURRENT, 'REJECTED', '2027-03-01T02:00:00Z', 'Old'), proof(CURRENT, 'REJECTED', '2027-03-08T02:00:00Z', 'New')] }).reason).toBe('New');
  });

  it('reads Not done for a course no longer on the list, and for a period that is over — once a semester: not this semester; once a year: not this year; once only: not this semester', () => {
    expect(statusOf({ removed: true }).status).toBe('NOT_DONE');
    expect(statusOf({ removed: true, proofs: [proof(CURRENT, 'REJECTED', '2027-03-03T02:00:00Z', 'Blurry')] }).status).toBe('NOT_DONE');
    // Done and Waiting still come first for one no longer on the list (the history rows show “Done 12 Feb” or “Waiting for approval”).
    expect(statusOf({ removed: true, records: [tick(CURRENT)] }).status).toBe('DONE');
    expect(statusOf({ removed: true, proofs: [proof(CURRENT, 'WAITING', '2027-03-03T02:00:00Z')] }).status).toBe('WAITING');
    expect(statusOf({ semester: '2026-S2' }).status).toBe('NOT_DONE');
    expect(statusOf({ semester: '2026-S2', frequency: 'YEAR' }).status).toBe('NOT_DONE');
    expect(statusOf({ semester: '2026-S2', frequency: 'ONCE' }).status).toBe('NOT_DONE');
    // A once-only course done later doesn't count for an earlier semester.
    expect(statusOf({ semester: '2026-S2', frequency: 'ONCE', records: [tick(CURRENT)] }).status).toBe('NOT_DONE');
  });

  it('reads To do otherwise — and says which other period a waiting proof is for (“sent in July for June”)', () => {
    expect(statusOf({})).toEqual({ status: 'TO_DO', done: null, reason: null, waitingFor: null });
    expect(statusOf({ frequency: 'YEAR' }).status).toBe('TO_DO');
    expect(statusOf({ proofs: [proof('2026-S2', 'WAITING', '2027-01-05T02:00:00Z')] })).toEqual({ status: 'TO_DO', done: null, reason: null, waitingFor: '2026-S2' });
  });
});

describe('External training — the My training card’s counts (ADR 0095 §8; BR-TRN-24, AC-TRN-4)', () => {
  it('counts the live mandatory and optional courses done, waiting and to do — Not approved and Not done are to do, history never counts', () => {
    const course = (mandatory: boolean, status: string, removed = false) => ({ mandatory, removed, status });
    expect(r.trainingSummary([
      course(true, 'DONE'), course(true, 'WAITING'), course(true, 'TO_DO'),
      course(false, 'NOT_APPROVED'), course(false, 'NOT_DONE'), course(false, 'WAITING'),
      course(true, 'DONE', true), course(false, 'WAITING', true),
    ])).toEqual({
      mandatory: { total: 3, done: 1, waiting: 1, toDo: 1 },
      optional: { total: 3, done: 0, waiting: 1, toDo: 2 },
    });
    expect(r.trainingSummary([])).toEqual({ mandatory: { total: 0, done: 0, waiting: 0, toDo: 0 }, optional: { total: 0, done: 0, waiting: 0, toDo: 0 } });
  });
});

describe('External training — the days a proof may be dated (ADR 0095 §8; BR-TRN-15)', () => {
  it('gives a once-a-semester course the semester before and this one, up to today', () => {
    expect(r.sendWindow('SEMESTER', '2027-03-15')).toEqual([
      expect.objectContaining({ semester: '2026-S2', from: '2026-07-01', to: '2026-12-31' }),
      expect.objectContaining({ semester: '2027-S1', from: '2027-01-01', to: '2027-03-15' }),
    ]);
    expect(r.sendWindow('SEMESTER', '2027-08-10')).toEqual([
      expect.objectContaining({ semester: '2027-S1', from: '2027-01-01', to: '2027-06-30' }),
      expect.objectContaining({ semester: '2027-S2', from: '2027-07-01', to: '2027-08-10' }),
    ]);
  });

  it('gives a once-a-year course this year up to today — and last year’s two semesters too during January–June', () => {
    expect(r.sendWindow('YEAR', '2027-03-15')).toEqual([
      expect.objectContaining({ semester: '2026-S1', from: '2026-01-01', to: '2026-06-30' }),
      expect.objectContaining({ semester: '2026-S2', from: '2026-07-01', to: '2026-12-31' }),
      expect.objectContaining({ semester: '2027-S1', from: '2027-01-01', to: '2027-03-15' }),
    ]);
    expect(r.sendWindow('YEAR', '2027-08-10')).toEqual([
      expect.objectContaining({ semester: '2027-S1', from: '2027-01-01', to: '2027-06-30' }),
      expect.objectContaining({ semester: '2027-S2', from: '2027-07-01', to: '2027-08-10' }),
    ]);
  });

  it('gives a once-only course any day up to today (no window)', () => {
    expect(r.sendWindow('ONCE', '2027-03-15')).toBeNull();
  });

  it('agrees with the server’s date check on every day — a date is refused exactly when it falls outside the window or after today', () => {
    const day = (from: string, n: number) => new Date(Date.parse(`${from}T00:00:00Z`) + n * 86_400_000).toISOString().slice(0, 10);
    const todays = ['2027-01-01', '2027-03-15', '2027-06-30', '2027-07-01', '2027-12-31', '2028-02-29'];
    const disagreements: string[] = [];
    for (const frequency of ['SEMESTER', 'YEAR', 'ONCE'] as const) {
      for (const today of todays) {
        const window = r.sendWindow(frequency, today);
        for (let n = -800; n <= 2; n++) {
          const attendedOn = day(today, n);
          const inWindow = attendedOn <= today && (window === null || window.some(w => w.from <= attendedOn && attendedOn <= w.to));
          const accepted = r.proofDateProblem(attendedOn, frequency, today) === null;
          if (inWindow !== accepted) disagreements.push(`${frequency} ${today} ${attendedOn}: window ${inWindow}, server ${accepted}`);
        }
      }
    }
    expect(disagreements.slice(0, 5)).toEqual([]);
  });
});
