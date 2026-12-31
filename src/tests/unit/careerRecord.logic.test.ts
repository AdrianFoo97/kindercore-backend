import { describe, it, expect } from 'vitest';
import { careerRecordInEffect } from '../../services/careerRecord.logic.js';

// Whose pay is which (salary.controller): a person's career records each start on a date, and the one in effect on a day
// is the latest one that has started by then — a step recorded for a later date changes nothing until that date.

const rec = (id: string, effectiveDate: string) => ({ id, effectiveDate: new Date(effectiveDate) });
const ON_15_JUNE = new Date('2026-06-15T00:00:00Z');

describe('Career records — the one in effect on a day', () => {
  it('uses the latest record that has started by that day', () => {
    const records = [rec('2024', '2024-01-01T00:00:00Z'), rec('2025', '2025-03-01T00:00:00Z'), rec('2026', '2026-02-01T00:00:00Z')];
    expect(careerRecordInEffect(records, ON_15_JUNE)?.id).toBe('2026');
  });

  it('counts a record that starts exactly on that day', () => {
    const records = [rec('old', '2025-01-01T00:00:00Z'), rec('today', '2026-06-15T00:00:00Z')];
    expect(careerRecordInEffect(records, ON_15_JUNE)?.id).toBe('today');
  });

  it('ignores a record that starts later — a move recorded for a future date', () => {
    const records = [rec('now', '2025-01-01T00:00:00Z'), rec('future', '2099-01-01T00:00:00Z')];
    expect(careerRecordInEffect(records, ON_15_JUNE)?.id).toBe('now');
  });

  it('finds the latest started record whatever order the records come in', () => {
    const records = [rec('2025', '2025-03-01T00:00:00Z'), rec('future', '2099-01-01T00:00:00Z'), rec('2026', '2026-02-01T00:00:00Z'), rec('2024', '2024-01-01T00:00:00Z')];
    expect(careerRecordInEffect(records, ON_15_JUNE)?.id).toBe('2026');
  });

  it('keeps the first of two records that start on the same day, in the order given', () => {
    const records = [rec('first', '2026-02-01T00:00:00Z'), rec('second', '2026-02-01T00:00:00Z')];
    expect(careerRecordInEffect(records, ON_15_JUNE)?.id).toBe('first');
  });

  it('gives none when there are no records, or none has started yet', () => {
    expect(careerRecordInEffect([], ON_15_JUNE)).toBeNull();
    expect(careerRecordInEffect([rec('future', '2099-01-01T00:00:00Z')], ON_15_JUNE)).toBeNull();
  });
});
