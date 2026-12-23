import { describe, it, expect } from 'vitest';
import { existsSync, readFileSync } from 'fs';
import path from 'path';
import {
  CLINIC_MAX, MAX_RECEIPT_BYTES, MAX_RECEIPTS, MAX_SEN, NOTE_MAX, NOT_PAID_REASON_MAX, RECEIPT_DOCUMENT_TYPES, RECEIPT_PHOTO_TYPES, REFERENCE_MAX,
} from '../../services/medicalClaims.logic.js';

// The medical claim forms keep Save off with the reason before anything is sent (kindercore-frontend
// api/medicalClaims.ts MEDICAL_CLAIM_LIMITS; medicalClaims.logic.ts says a parity test keeps them in step; ADR 0059). If a
// limit drifted, HR would see Save on and be refused, or Save off for what the server takes. This reads the form's limits
// from its source (the file imports the browser's API client, so it isn't loaded) and checks each against the server's.
// Skipped where the frontend source isn't present (e.g. the test server).

// Tests run from the kindercore-backend folder.
const FORM = path.resolve('../kindercore-frontend/src/api/medicalClaims.ts');
const MB = 1024 * 1024;

/** The MEDICAL_CLAIM_LIMITS object as written in the form's source, worked out (its comments and type casts taken off). */
function formLimits(): Record<string, unknown> {
  const body = readFileSync(FORM, 'utf8').match(/export const MEDICAL_CLAIM_LIMITS = \{([\s\S]*?)\n\} as const;/)?.[1];
  if (!body) throw new Error('MEDICAL_CLAIM_LIMITS not found in api/medicalClaims.ts');
  const plain = body.replace(/\/\*\*[\s\S]*?\*\//g, '').replace(/\/\/.*$/gm, '').replace(/ as readonly string\[\]/g, '');
  return new Function('MB', `return {${plain}};`)(MB) as Record<string, unknown>;
}

describe.skipIf(!existsSync(FORM))('Medical claims — the forms’ limits are the server’s', () => {
  it('has the server’s money and text limits: RM 99,999.99, a clinic of 120, a note of 500, a reference of 60, a reason of 500', () => {
    const form = formLimits();
    expect([form.maxSen, form.clinicMax, form.noteMax, form.referenceMax, form.reasonMax])
      .toEqual([MAX_SEN, CLINIC_MAX, NOTE_MAX, REFERENCE_MAX, NOT_PAID_REASON_MAX]);
  });

  it('takes the server’s receipts: up to 3, each at most 10 MB, photos or PDF only', () => {
    const form = formLimits();
    expect([form.maxReceipts, form.receiptBytes]).toEqual([MAX_RECEIPTS, MAX_RECEIPT_BYTES]);
    expect(form.photoTypes).toEqual([...RECEIPT_PHOTO_TYPES]);
    expect(form.documentTypes).toEqual([...RECEIPT_DOCUMENT_TYPES]);
  });
});
