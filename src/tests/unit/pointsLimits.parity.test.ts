import { describe, it, expect } from 'vitest';
import { existsSync } from 'fs';
import path from 'path';
import { COST_MAX, GRANT_MAX, REASON_MAX, RULE_MAX, RULE_MIN } from '../../services/points.logic.js';
import { updateReward, updateRule, updateTransaction } from '../../controllers/points.controller.js';
import { updateRedemption } from '../../controllers/redemptions.controller.js';
import { REQUEST_LIMIT_MAX, REQUEST_LIMIT_MIN, REQUEST_NOTE_MAX, limitReachedMessage } from '../../services/pointsRequests.logic.js';
import { reqWith, res } from '../integration/http.js';

// HR's points screens and the Settings forms keep Save off with the reason while what was typed is past a limit
// (kindercore-frontend api/points.ts POINTS_LIMITS; FB-102 F1, F2; FB-119), so HR is never refused on save. If a limit differs from the server's, HR
// either sees Save on and is refused, or Save off for text the server would take. This reads the form's limits and checks
// each against the server: the amounts against points.logic, the text limits against what the handlers really refuse —
// one character over is refused on that field, exactly at the limit isn't. The handlers refuse before reading the
// database, so no rows are needed. Skipped where the frontend source isn't present (e.g. the test server).

// Tests run from the kindercore-backend folder.
const FORM = path.resolve('../kindercore-frontend/src/api/points.ts');
interface FormLimits { POINTS_LIMITS: Record<string, number> }
// A plain path: a file URL would encode the space in the folder name, which the test runner can't load.
const loadForm = async () => ((await import(/* @vite-ignore */ FORM.split(path.sep).join('/'))) as FormLimits).POINTS_LIMITS;

const HR = { id: 'u-hr', email: 'hr@kindertech.test', role: 'USER', teacherId: 't-hr' };
const x = (n: number) => 'x'.repeat(n);
/** The fields a handler's 400 names — the request also carries one field that is always wrong, so it never reaches the database. */
async function refusedFields(handler: typeof updateTransaction, body: Record<string, unknown>): Promise<string[]> {
  const r = res();
  await handler(reqWith({ params: { id: 'nothing-here' }, body, user: HR }), r);
  expect(r.statusCode, JSON.stringify(r.body)).toBe(400);
  return [...new Set<string>((r.body.errors ?? []).map((e: { path: (string | number)[] }) => String(e.path[0])))].sort();
}

describe.skipIf(!existsSync(FORM))('HR’s points screens — the form’s limits are the server’s', () => {
  it('has the server’s amounts: a grant or deduction up to 10,000, a rule worth 1 to 10,000, a reward costing at most 100,000, a reason of 500', async () => {
    const form = await loadForm();
    expect([form.grantMax, form.ruleMin, form.ruleMax, form.costMax, form.reasonMax]).toEqual([GRANT_MAX, RULE_MIN, RULE_MAX, COST_MAX, REASON_MAX]);
    // A reward costs at least 1 on the form, deliberately stricter than the server's 0.
    expect(form.costMin).toBe(1);
  });

  it('refuses a grant’s label and note exactly one character past the form’s limits, and the reason past 500 — and takes each at its limit', async () => {
    const form = await loadForm();
    // amount 0 is always refused, so the call stops at the check.
    expect(await refusedFields(updateTransaction, { amount: 0, label: x(form.labelMax), note: x(form.noteMax), reason: x(form.reasonMax) })).toEqual(['amount']);
    expect(await refusedFields(updateTransaction, { amount: 0, label: x(form.labelMax + 1), note: x(form.noteMax + 1), reason: x(form.reasonMax + 1) }))
      .toEqual(['amount', 'label', 'note', 'reason']);
  });

  it('refuses a delivered reward’s voucher code and instructions exactly one character past the form’s limits — and takes each at its limit', async () => {
    const form = await loadForm();
    // A made-up status is always refused, so the call stops at the check.
    expect(await refusedFields(updateRedemption, { status: 'lost', voucherCode: x(form.voucherCodeMax), instructions: x(form.instructionsMax) })).toEqual(['status']);
    expect(await refusedFields(updateRedemption, { status: 'lost', voucherCode: x(form.voucherCodeMax + 1), instructions: x(form.instructionsMax + 1) }))
      .toEqual(['instructions', 'status', 'voucherCode']);
  });

  it('refuses an earning rule’s and a reward’s name and description exactly one character past the form’s limits — and takes each at its limit', async () => {
    const form = await loadForm();
    // 0 points for a rule and a cost below 0 are always refused, so the calls stop at the check.
    expect(await refusedFields(updateRule, { amount: 0, label: x(form.itemLabelMax), description: x(form.ruleDescriptionMax) })).toEqual(['amount']);
    expect(await refusedFields(updateRule, { amount: 0, label: x(form.itemLabelMax + 1), description: x(form.ruleDescriptionMax + 1) })).toEqual(['amount', 'description', 'label']);
    expect(await refusedFields(updateReward, { cost: -1, label: x(form.itemLabelMax), sub: x(form.rewardDescriptionMax) })).toEqual(['cost']);
    expect(await refusedFields(updateReward, { cost: -1, label: x(form.itemLabelMax + 1), sub: x(form.rewardDescriptionMax + 1) })).toEqual(['cost', 'label', 'sub']);
  });

  it('has the server’s limit on what someone saw, when asking for points for a colleague: 500 (ADR 0045)', async () => {
    expect((await loadForm()).requestNoteMax).toBe(REQUEST_NOTE_MAX);
  });

  it('has the server’s request limit on an earning rule, 1 to 31 a month — one past either end is refused on that field, each end is taken (ADR 0049)', async () => {
    const form = await loadForm();
    expect([form.requestLimitMin, form.requestLimitMax]).toEqual([REQUEST_LIMIT_MIN, REQUEST_LIMIT_MAX]);
    // 0 points for a rule is always refused, so the calls stop at the check.
    for (const limit of [form.requestLimitMin, form.requestLimitMax, null]) {
      expect(await refusedFields(updateRule, { amount: 0, requestLimit: limit }), String(limit)).toEqual(['amount']);
    }
    for (const limit of [form.requestLimitMin - 1, form.requestLimitMax + 1]) {
      expect(await refusedFields(updateRule, { amount: 0, requestLimit: limit }), String(limit)).toEqual(['amount', 'requestLimit']);
    }
  });
});

// The request form says the at-limit words itself, before anything is sent (kindercore-frontend pages/rewards/requestForm.ts
// limitReachedText); the server refuses in the same words (limitReachedMessage). ADR 0049: the two must change together.
const REQUEST_FORM = path.resolve('../kindercore-frontend/src/pages/rewards/requestForm.ts');
type FormWords = { limitReachedText: typeof limitReachedMessage };

describe.skipIf(!existsSync(REQUEST_FORM))('Asking for points for a colleague — the form’s words at the limit are the server’s', () => {
  it('words a limit of 1, a limit above 1, one lowered below what was asked and one lowered to 1 exactly as the server does, in every month (BR-PTS-225)', async () => {
    const { limitReachedText } = (await import(/* @vite-ignore */ REQUEST_FORM.split(path.sep).join('/'))) as FormWords;
    const cases: [number, number][] = [[1, 1], [10, 10], [3, 5], [1, 5], [31, 31]];
    for (let m = 1; m <= 12; m++) {
      const month = `2026-${String(m).padStart(2, '0')}`;
      for (const [limit, used] of cases) {
        expect(limitReachedText('Ali', 'Help a colleague', limit, month, used), `${month} ${limit}/${used}`)
          .toBe(limitReachedMessage('Ali', 'Help a colleague', limit, month, used));
      }
    }
  });
});
