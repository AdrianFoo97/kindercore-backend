import { describe, it, expect } from 'vitest';
import { existsSync } from 'fs';
import path from 'path';
import { MAX_SEN, REFERENCE_MAX } from '../../services/medicalClaims.logic.js';
import { markPaidProblem, payableSen, receiptProblem, rewardSwitchProblem, rmToSen } from '../../services/rewardUse.logic.js';

// A receipt reward is checked twice (ADR 0073, points-rewards.md §6.21–6.24): the browser keeps Send / Save / Mark as paid
// off with a reason while what was typed is wrong (kindercore-frontend api/rewardReceipts.ts), and the server refuses what
// it can't take (rewardUse.logic.ts). The browser copies the server's words; if the two ever differ, staff and HR read one
// reason in the form and another from the server, or are let through only to be refused. This runs the browser's own code
// next to the server's over the same inputs. Skipped where the frontend source isn't present (e.g. the test server).

// Tests run from the kindercore-backend folder.
const BROWSER = path.resolve('../kindercore-frontend/src/api/rewardReceipts.ts');

interface Switches { needsUseApproval: boolean; readyAtOnce: boolean; needsReceipt: boolean }
/** What the test uses from the browser's copy (typed here: the backend can't type-check the frontend's files). */
interface BrowserChecks {
  REWARD_RECEIPT_LIMITS: { spentMaxSen: number; referenceMax: number };
  rmToSen(rm: string): number;
  payableSen(spentSen: number, rmValue: string): number;
  spentProblem(text: string): string | null;
  receiptDateProblem(day: string, o: { theirsSince: string; lastDay: string | null; today: string }): string | null;
  rewardSwitchProblem(s: Switches, rmValue: string): string | null;
  paidOnProblem(day: string, o: { approvedDay: string | null; today: string }): string | null;
}
// A plain path: a file URL would encode the space in the folder name, which the test runner can't load.
const loadBrowser = async () => (await import(/* @vite-ignore */ BROWSER.split(path.sep).join('/'))) as BrowserChecks;

const FILE = [{ mimetype: 'image/png', size: 1000 }];
const TODAY = '2027-03-20';
/** The server's answer to just this amount spent (a good file and date, so only the amount can be wrong). */
const serverSpent = (spent: string) => receiptProblem({ spent, receiptDate: '2027-03-10', files: FILE },
  { theirsSince: '2027-03-01', expiresOn: '2027-03-31', today: TODAY });
/** The server's answer to just this receipt date. */
const serverDate = (receiptDate: string, f: { theirsSince: string; expiresOn: string | null }) =>
  receiptProblem({ spent: '12.00', receiptDate, files: FILE }, { ...f, today: TODAY });

/** Amounts staff might type: whole, decimals, zero, the most, and every kind of mistake. */
const SPENT = [
  '', '   ', '0', '0.00', '0.01', '1', '12', '12.5', '12.50', ' 12.50 ', '007', '99999.99', '100000', '100000.00',
  '99999.999', '-1', '-0.50', '1.234', '12.', '.5', '1,200', 'RM12', 'RM 12', '12RM', 'abc', '1e3', '0x10', '+12', '１２',
];

describe.skipIf(!existsSync(BROWSER))('A receipt reward — the browser and the server agree', () => {
  it('has the same most for an amount spent (RM 99,999.99) and for a payment reference (60 characters) on both sides', async () => {
    const b = await loadBrowser();
    expect(b.REWARD_RECEIPT_LIMITS.spentMaxSen).toBe(MAX_SEN);
    expect(b.REWARD_RECEIPT_LIMITS.referenceMax).toBe(REFERENCE_MAX);
  });

  it('gives the same answer, word for word, to every amount spent staff might type', async () => {
    const b = await loadBrowser();
    for (const spent of SPENT) expect([spent, b.spentProblem(spent)]).toEqual([spent, serverSpent(spent)]);
  });

  it('gives the same answer, word for word, to a receipt dated before the reward was theirs, in the future, after its last day, or fine', async () => {
    const b = await loadBrowser();
    const cases: [string, { theirsSince: string; expiresOn: string | null }][] = [
      ['', { theirsSince: '2027-03-01', expiresOn: '2027-03-31' }],
      ['2027-02-28', { theirsSince: '2027-03-01', expiresOn: '2027-03-31' }],
      ['2027-03-01', { theirsSince: '2027-03-01', expiresOn: '2027-03-31' }],
      ['2027-03-20', { theirsSince: '2027-03-01', expiresOn: '2027-03-31' }],
      ['2027-03-21', { theirsSince: '2027-03-01', expiresOn: '2027-03-31' }],
      ['2027-03-15', { theirsSince: '2027-03-01', expiresOn: '2027-03-14' }],
      ['2027-03-14', { theirsSince: '2027-03-01', expiresOn: '2027-03-14' }],
      ['2027-03-19', { theirsSince: '2027-03-01', expiresOn: null }],
      ['2026-12-31', { theirsSince: '2027-01-01', expiresOn: null }],
    ];
    for (const [day, f] of cases) {
      expect([day, f, b.receiptDateProblem(day, { theirsSince: f.theirsSince, lastDay: f.expiresOn, today: TODAY })])
        .toEqual([day, f, serverDate(day, f)]);
    }
  });

  it('pays back the same: what was spent, up to the reward’s RM value', async () => {
    const b = await loadBrowser();
    for (const [spent, rm] of [[1200, '15.00'], [1500, '15.00'], [1501, '15.00'], [1, '0.01'], [999, '9.5'], [2000, '15']] as const) {
      expect([spent, rm, b.payableSen(spent, rm)]).toEqual([spent, rm, payableSen(spent, rm)]);
      expect(b.rmToSen(rm)).toBe(rmToSen(rm));
    }
  });

  it('refuses the same switches with the same words: ready at once or a receipt without HR’s OK, and a receipt without an RM value above RM 0.00', async () => {
    const b = await loadBrowser();
    const all: Switches[] = [];
    for (const needsUseApproval of [true, false]) for (const readyAtOnce of [true, false]) for (const needsReceipt of [true, false]) {
      all.push({ needsUseApproval, readyAtOnce, needsReceipt });
    }
    for (const s of all) for (const rm of ['', '0', '0.00', '0.01', '15', '15.00', 'abc', '-5']) {
      expect([s, rm, b.rewardSwitchProblem(s, rm)]).toEqual([s, rm, rewardSwitchProblem(s, rm)]);
    }
  });

  it('gives the same answer, word for word, to a date paid that is missing, in the future, before it was approved, or fine', async () => {
    const b = await loadBrowser();
    for (const day of ['', '2027-03-21', '2027-03-04', '2027-03-05', '2027-03-20']) {
      expect([day, b.paidOnProblem(day, { approvedDay: '2027-03-05', today: TODAY })])
        .toEqual([day, markPaidProblem({ paidOn: day, reference: '' }, { approvedDay: '2027-03-05', paidOn: null }, TODAY)]);
    }
  });
});
