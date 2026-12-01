// A JSON list of ids (e.g. Teacher.branchIds) as strings — stored JSON text or an array; anything unreadable is an
// empty list, never a crash. The one copy (staff timetable, appraisal analysis, staff notices' audience).

export function parseList(v: unknown): string[] {
  let x = v;
  if (typeof x === 'string') { try { x = JSON.parse(x); } catch { return []; } }
  return Array.isArray(x) ? x.filter((s): s is string => typeof s === 'string') : [];
}
