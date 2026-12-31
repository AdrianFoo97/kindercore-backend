// A person's career records (position and level changes, each from a date). The one in effect on a day is the latest one
// that has started by then: what their pay uses. Pure.

interface DatedCareerRecord { effectiveDate: Date | string }

/** The career record in effect on the given day — the latest started by then — or null when none has started. */
export function careerRecordInEffect<R extends DatedCareerRecord>(records: R[], asOf: Date): R | null {
  let inEffect: R | null = null;
  for (const rec of records) {
    const starts = new Date(rec.effectiveDate);
    if (starts <= asOf && (!inEffect || starts > new Date(inEffect.effectiveDate))) inEffect = rec;
  }
  return inEffect;
}
