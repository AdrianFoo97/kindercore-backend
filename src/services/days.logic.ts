// A "number of days" setting's value — one check for every such setting (staff notices, school news). Pure.

/** Why this value can't be saved as whole days from `min` to `max`, or null. Nothing is clamped (house rule). */
export function wholeDaysProblem(value: unknown, min: number, max: number): string | null {
  if (value === '' || value === null || value === undefined) return 'Enter a number of days.';
  if (typeof value === 'string' && value.trim() === '') return 'Enter a number of days.';
  // Whole numbers only for text (a minus sign allowed, so "-5" gets the range reason): Number() would also take "0x5" or "1e1".
  const n = typeof value === 'number' ? value : typeof value === 'string' && /^\s*-?\d+\s*$/.test(value) ? Number(value) : NaN;
  if (!Number.isInteger(n)) return 'Use a whole number of days.';
  return n < min || n > max ? `Use ${min} to ${max} days.` : null;
}

/** The stored setting as days — `fallback` when missing or not a valid value. */
export function storedDays(stored: unknown, min: number, max: number, fallback: number): number {
  const n = typeof stored === 'string' ? Number(stored) : stored;
  return typeof n === 'number' && wholeDaysProblem(n, min, max) === null ? n : fallback;
}
