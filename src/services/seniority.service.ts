import { db } from '../db/client.js';
import { seniorityIncrements, systemSettings } from '../db/schema.js';
import { inArray } from 'drizzle-orm';
import { SENIORITY_BASIS_SETTING, SENIORITY_OFFSET_SETTING, incrementSettingOf, type Increment, type IncrementSetting } from './seniority.logic.js';

// Seniority wages — reading (staff-records.md §15): every person's increments, and the school's "when it's due" setting.
// The money is worked out by seniority.logic; this only loads.

/** Every increment, by person (one query) — what payroll, staff cost and the salary breakdown add. */
export async function incrementsByTeacher(): Promise<Map<string, Increment[]>> {
  const rows = await db.select({ teacherId: seniorityIncrements.teacherId, amount: seniorityIncrements.amount, effectiveDate: seniorityIncrements.effectiveDate }).from(seniorityIncrements);
  const out = new Map<string, Increment[]>();
  for (const r of rows) { const l = out.get(r.teacherId) ?? []; l.push({ amount: r.amount, effectiveDate: r.effectiveDate }); out.set(r.teacherId, l); }
  return out;
}

/** The school's setting (count from confirmation / join date, + N months), or null until it's set. */
export async function incrementSetting(): Promise<IncrementSetting | null> {
  const rows = await db.select().from(systemSettings).where(inArray(systemSettings.key, [SENIORITY_BASIS_SETTING, SENIORITY_OFFSET_SETTING]));
  const v = new Map(rows.map(r => [r.key, r.value as unknown]));
  return incrementSettingOf(v.get(SENIORITY_BASIS_SETTING), v.get(SENIORITY_OFFSET_SETTING));
}
