// Settings → Compensation & Benefits → Grow my pay: the six "Ways your earnings can grow" cards staff see in My pay —
// whether each shows, its words, and the numbers not set anywhere else (user, 2026-12-28: "ensure all these are not
// hardcoded"). Pure — the shapes, the defaults (the cards' words and numbers before this setting existed), reading the
// stored setting with the defaults filled in, the checks, and what's stored. One system setting holds all six.
// Text equal to its default is stored as null, so a later change to a default reaches every school that never changed it.
// A note: null = the default note, '' = no note. Conditions: null = the default lines, [] = none.

export const GROW_MY_PAY_SETTING = 'grow_my_pay';

export const GROW_CARD_KEYS = ['promotion', 'level', 'trainingDay', 'enrolment', 'requiredTraining', 'qualification'] as const;
export type GrowCardKey = typeof GROW_CARD_KEYS[number];
export const isGrowCardKey = (v: string): v is GrowCardKey => (GROW_CARD_KEYS as readonly string[]).includes(v);

export interface GrowCardBase { enabled: boolean; description: string | null; note: string | null }
export interface CommissionTier { enrolments: number; ratePct: number }
export interface GrowCards {
  promotion: GrowCardBase & { appraisalRequired: number; needsSupervisorApproval: boolean };
  level: GrowCardBase;
  trainingDay: GrowCardBase & { perDaySen: number; driveBonusSen: number; conditions: string[] | null };
  enrolment: GrowCardBase & { tiers: CommissionTier[]; conditions: string[] | null };
  requiredTraining: GrowCardBase;
  qualification: GrowCardBase;
}
export type GrowDefaults = { [K in GrowCardKey]: { description: string; note: string } } & {
  trainingDayConditions: string[]; enrolmentConditions: string[];
};

export const GROW_LIMITS = {
  description: 300, note: 150, condition: 120, conditions: 10, tiers: 10, appraisalMin: 1, appraisalMax: 100, rateMax: 100,
  /** RM 99,999.99 — as the medical limit and the pay incentives; stops a typo of many zeros. */
  maxSen: 9_999_999,
} as const;

/** The cards' words as they were written in My pay before this setting (frontend TeacherCompensationPage MoneyQuests). */
export const GROW_DEFAULTS: GrowDefaults = {
  promotion: {
    description: 'Step up to the next career stage to permanently lift your base salary. Earned by clearing the required missions, sustaining a strong appraisal, and supervisor approval.',
    note: 'Promotion is recorded by admin once all gates are met.',
  },
  level: {
    description: 'Within your current position your level allowance can move at each review cycle based on your average appraisal score. Strong scores earn 1 or 2 levels up; the RM amount depends on your current level.',
    note: 'Applied at the next review cycle.',
  },
  trainingDay: {
    description: 'Earn an allowance for each approved training day. Teachers who drive and carpool with others earn an additional bonus per trip — paid above petrol cost.',
    note: 'Submit attendance and trip details to HR.',
  },
  enrolment: {
    description: 'Earn commission for each successfully enrolled student who has made full payment.',
    note: 'Tracked by HR. Higher rates apply for more enrolments per month.',
  },
  requiredTraining: {
    description: 'Allowance paid the following semester after completing this semester’s required training.',
    note: '',
  },
  qualification: {
    description: 'A monthly allowance for an early childhood education qualification, for as long as you hold it.',
    note: 'Submit qualification documents to HR for verification.',
  },
  trainingDayConditions: ['Attended approved training', 'Drives own vehicle (for drive bonus)', 'Carpools with other teachers (for drive bonus)'],
  enrolmentConditions: ['Successfully enrolled student', 'Full payment received'],
};

const BASE: GrowCardBase = { enabled: true, description: null, note: null };

/** Every card on, the default words, and the numbers My pay showed before (RM 20 a day, RM 60 a trip, 15–30%). */
export const DEFAULT_GROW_CARDS: GrowCards = {
  promotion: { ...BASE, appraisalRequired: 75, needsSupervisorApproval: true },
  level: { ...BASE },
  trainingDay: { ...BASE, perDaySen: 2000, driveBonusSen: 6000, conditions: null },
  enrolment: {
    ...BASE, conditions: null,
    tiers: [{ enrolments: 1, ratePct: 15 }, { enrolments: 2, ratePct: 20 }, { enrolments: 3, ratePct: 25 }, { enrolments: 4, ratePct: 30 }],
  },
  requiredTraining: { ...BASE },
  qualification: { ...BASE },
};

// ── Reading the stored setting ───────────────────────────────────────────────────────────────────────────────────────

const isObject = (v: unknown): v is Record<string, unknown> => !!v && typeof v === 'object' && !Array.isArray(v);
const parsed = (raw: unknown): unknown => {
  if (typeof raw !== 'string') return raw;
  try { return JSON.parse(raw); } catch { return null; }
};
const wholeIn = (v: unknown, min: number, max: number): v is number => typeof v === 'number' && Number.isInteger(v) && v >= min && v <= max;
const textOrNull = (v: unknown): string | null => (typeof v === 'string' ? v : null);
const linesOrNull = (v: unknown): string[] | null => (Array.isArray(v) && v.every(x => typeof x === 'string') ? v as string[] : null);

function baseOf(v: Record<string, unknown>): GrowCardBase {
  return { enabled: v.enabled !== false, description: textOrNull(v.description), note: textOrNull(v.note) };
}

/** A stored tier list that still passes today's checks; otherwise the default (a bad list is never half-used). */
function tiersOf(v: unknown): CommissionTier[] {
  if (!Array.isArray(v)) return DEFAULT_GROW_CARDS.enrolment.tiers;
  const tiers = v.flatMap((t): CommissionTier[] => (isObject(t) && typeof t.enrolments === 'number' && typeof t.ratePct === 'number'
    ? [{ enrolments: t.enrolments, ratePct: t.ratePct }] : []));
  return tiers.length === v.length && !tiersProblem(tiers) ? tiers : DEFAULT_GROW_CARDS.enrolment.tiers;
}

/** The stored setting with anything missing or unreadable filled from the defaults (never guessed at). */
export function growCardsOf(raw: unknown): GrowCards {
  const v = parsed(raw);
  const all = isObject(v) ? v : {};
  const card = (key: GrowCardKey): Record<string, unknown> => (isObject(all[key]) ? all[key] as Record<string, unknown> : {});
  const d = DEFAULT_GROW_CARDS;
  const p = card('promotion'), t = card('trainingDay'), e = card('enrolment');
  return {
    promotion: {
      ...baseOf(p),
      appraisalRequired: wholeIn(p.appraisalRequired, GROW_LIMITS.appraisalMin, GROW_LIMITS.appraisalMax) ? p.appraisalRequired : d.promotion.appraisalRequired,
      needsSupervisorApproval: typeof p.needsSupervisorApproval === 'boolean' ? p.needsSupervisorApproval : d.promotion.needsSupervisorApproval,
    },
    level: baseOf(card('level')),
    trainingDay: {
      ...baseOf(t),
      perDaySen: wholeIn(t.perDaySen, 1, GROW_LIMITS.maxSen) ? t.perDaySen : d.trainingDay.perDaySen,
      driveBonusSen: wholeIn(t.driveBonusSen, 0, GROW_LIMITS.maxSen) ? t.driveBonusSen : d.trainingDay.driveBonusSen,
      conditions: linesOrNull(t.conditions),
    },
    enrolment: { ...baseOf(e), tiers: tiersOf(e.tiers), conditions: linesOrNull(e.conditions) },
    requiredTraining: baseOf(card('requiredTraining')),
    qualification: baseOf(card('qualification')),
  };
}

// ── The checks (the server's words; the Settings page says the same before Save) ─────────────────────────────────────

/** Up to 2 decimal places — a commission rate like 12.5%. */
const twoPlaces = (n: number) => Math.abs(Math.round(n * 100) - n * 100) < 1e-9;

export function tiersProblem(tiers: CommissionTier[]): string | null {
  if (tiers.length === 0) return 'Add at least one tier.';
  if (tiers.length > GROW_LIMITS.tiers) return `Up to ${GROW_LIMITS.tiers} tiers.`;
  for (let i = 0; i < tiers.length; i++) {
    const t = tiers[i];
    if (!Number.isInteger(t.enrolments) || t.enrolments < 1) return 'Enrolments must be a whole number from 1.';
    if (i > 0 && t.enrolments <= tiers[i - 1].enrolments) return 'Each tier needs more enrolments than the one above.';
    if (!Number.isFinite(t.ratePct) || t.ratePct <= 0 || t.ratePct > GROW_LIMITS.rateMax) return 'Commission must be more than 0% and at most 100%.';
    if (!twoPlaces(t.ratePct)) return 'Use at most 2 decimal places for the commission.';
  }
  return null;
}

export function conditionsProblem(lines: string[] | null): string | null {
  if (lines === null) return null;
  if (lines.length > GROW_LIMITS.conditions) return `Up to ${GROW_LIMITS.conditions} conditions.`;
  if (lines.some(l => l.trim() === '')) return 'Enter each condition, or remove the empty one.';
  const long = lines.find(l => l.trim().length > GROW_LIMITS.condition);
  if (long) return `Keep each condition to ${GROW_LIMITS.condition} characters (${long.trim().length} now).`;
  return null;
}

function baseProblem(c: GrowCardBase): string | null {
  if (c.description !== null) {
    const d = c.description.trim();
    if (d === '') return 'Enter a description.';
    if (d.length > GROW_LIMITS.description) return `Keep the description to ${GROW_LIMITS.description} characters (${d.length} now).`;
  }
  const n = c.note?.trim() ?? '';
  if (n.length > GROW_LIMITS.note) return `Keep the note to ${GROW_LIMITS.note} characters (${n.length} now).`;
  return null;
}

/** What's wrong with one card as sent, in a plain sentence; null when it can be saved. */
export function growCardProblem<K extends GrowCardKey>(key: K, card: GrowCards[K]): string | null {
  const base = baseProblem(card);
  if (base) return base;
  if (key === 'promotion') {
    const p = card as GrowCards['promotion'];
    if (!wholeIn(p.appraisalRequired, GROW_LIMITS.appraisalMin, GROW_LIMITS.appraisalMax)) return 'The average appraisal needed must be a whole number from 1 to 100.';
  }
  if (key === 'trainingDay') {
    const t = card as GrowCards['trainingDay'];
    if (!Number.isInteger(t.perDaySen) || t.perDaySen <= 0) return 'Enter the allowance a day.';
    if (t.perDaySen > GROW_LIMITS.maxSen) return 'Use RM 99,999.99 or less for the allowance a day.';
    if (!Number.isInteger(t.driveBonusSen) || t.driveBonusSen < 0) return 'The drive bonus can’t be below RM 0.00.';
    if (t.driveBonusSen > GROW_LIMITS.maxSen) return 'Use RM 99,999.99 or less for the drive bonus.';
    return conditionsProblem(t.conditions);
  }
  if (key === 'enrolment') {
    const e = card as GrowCards['enrolment'];
    return tiersProblem(e.tiers) ?? conditionsProblem(e.conditions);
  }
  return null;
}

// ── What's stored ────────────────────────────────────────────────────────────────────────────────────────────────────

const sameLines = (a: string[], b: string[]) => a.length === b.length && a.every((x, i) => x === b[i]);

function storedBase(c: GrowCardBase, d: { description: string; note: string }): GrowCardBase {
  const description = c.description === null ? null : c.description.trim();
  // A note left blank is "no note" — kept as '' unless the default is no note too.
  const note = c.note === null ? null : c.note.trim();
  return {
    enabled: c.enabled,
    description: description === null || description === d.description ? null : description,
    note: note === null || note === d.note ? null : note,
  };
}

function storedLines(lines: string[] | null, d: string[]): string[] | null {
  if (lines === null) return null;
  const trimmed = lines.map(l => l.trim());
  return sameLines(trimmed, d) ? null : trimmed;
}

/** One card as it's stored: trimmed, and null wherever it says what the default says. Checked first (growCardProblem). */
export function storedGrowCard<K extends GrowCardKey>(key: K, card: GrowCards[K]): GrowCards[K] {
  const base = storedBase(card, GROW_DEFAULTS[key]);
  switch (key) {
    case 'promotion': {
      const p = card as GrowCards['promotion'];
      return { ...base, appraisalRequired: p.appraisalRequired, needsSupervisorApproval: p.needsSupervisorApproval } as GrowCards[K];
    }
    case 'trainingDay': {
      const t = card as GrowCards['trainingDay'];
      return { ...base, perDaySen: t.perDaySen, driveBonusSen: t.driveBonusSen, conditions: storedLines(t.conditions, GROW_DEFAULTS.trainingDayConditions) } as GrowCards[K];
    }
    case 'enrolment': {
      const e = card as GrowCards['enrolment'];
      return {
        ...base, tiers: e.tiers.map(t => ({ enrolments: t.enrolments, ratePct: t.ratePct })),
        conditions: storedLines(e.conditions, GROW_DEFAULTS.enrolmentConditions),
      } as GrowCards[K];
    }
    default:
      return base as GrowCards[K];
  }
}
