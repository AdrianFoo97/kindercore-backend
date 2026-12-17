// Dummy points for trying the Leaderboard, Rewards and HR's screens on dev and the test site (Settings → Test). Never
// on production: the route is testEnvOnly. Pure — what to write; pointsDummy.service.ts writes it.

/** Marks every dummy ledger row (createdBy), so a second run replaces only its own rows. */
export const DUMMY_CREATED_BY = 'dummy-data@kindercore.test';
/** Marks every dummy redemption (its code), for the same reason. */
export const DUMMY_CODE_PREFIX = 'DMY-';

/** Used when the school has no live earning rules yet. */
const FALLBACK_RULES = [
  { id: null, label: 'Perfect monthly attendance', amount: 30 },
  { id: null, label: 'Helped at the open day', amount: 20 },
  { id: null, label: 'Parent compliment', amount: 15 },
  { id: null, label: 'Mentored a new teacher', amount: 25 },
];
const DEDUCTION = { label: 'Late without notice', amount: 10 };
/** Each person gets 0 to this many minus one grants a month — some none, so the board has gaps and movement. */
const GRANT_SLOTS = 4;
/** About one person in six loses a few points this month. */
const DEDUCTION_CHANCE = 1 / 6;
/** Said on the grant that keeps a ledger from going below zero once earlier dummy points are taken away. It is a grant
 *  (earned), so it counts on the Leaderboard like the rest of the dummy points. */
export const OPENING_LABEL = 'Opening points';
/** The most redemptions made, one each for the people with the most points; their states take turns. */
const REDEMPTIONS = 4;
const REDEMPTION_STATES = ['redeemed', 'pending', 'delivered', 'cancelled'] as const;
/** Said on a dummy cancelled redemption — its reason and who cancelled it. */
export const DUMMY_CANCEL_REASON = 'Dummy data — cancelled to show how it looks.';
export const DUMMY_BY_NAME = 'Dummy data';

export interface DummyRule { id: string | null; label: string; amount: number }
export interface DummyReward { id: string; label: string; icon: string; cost: number; rmValue: string | null }
export interface DummyGrant { teacherId: string; ruleId: string | null; label: string; delta: number; date: string; kind: 'earned' | 'deducted' }
export interface DummyRedemption { teacherId: string; reward: DummyReward; date: string; status: typeof REDEMPTION_STATES[number] }
export interface DummyPlan { grants: DummyGrant[]; redemptions: DummyRedemption[] }

/** A small seeded random number generator (mulberry32), so a test can pin a run. */
export function seededRandom(seed: number): () => number {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

const pad = (n: number) => String(n).padStart(2, '0');

export interface LedgerRow { delta: number; date: string; createdAt: Date }
export interface OpeningTopUp { amount: number; date: string; createdAt: Date }

/**
 * What one person's ledger needs so its running balance never goes below zero (BR-PTS-3) once earlier dummy points are
 * taken away — e.g. a real redemption paid with them. Read in the ledger's order (date, then when written, as
 * replayBalances); the top-up goes just before the first row. Null when nothing dips below zero.
 */
export function openingTopUp(rows: LedgerRow[]): OpeningTopUp | null {
  const ordered = [...rows].sort((a, b) => a.date.localeCompare(b.date) || a.createdAt.getTime() - b.createdAt.getTime());
  let running = 0;
  let lowest = 0;
  for (const r of ordered) {
    running += r.delta;
    lowest = Math.min(lowest, running);
  }
  if (lowest >= 0) return null;
  return { amount: -lowest, date: ordered[0].date, createdAt: new Date(ordered[0].createdAt.getTime() - 1) };
}

/**
 * Grants over last month and this month up to `today` (Malaysian 'YYYY-MM-DD'), a few deductions, and up to four
 * redemptions today. `balances` is each person's balance from their real rows (with any opening top-up, so never below
 * zero); spends are planned only from what they have, so nobody ends below zero.
 */
export function planDummyPoints(p: {
  people: string[]; rules: DummyRule[]; rewards: DummyReward[]; balances: Map<string, number>; today: string; rand: () => number;
}): DummyPlan {
  const rules = p.rules.length ? p.rules : FALLBACK_RULES;
  const pick = <T>(xs: readonly T[]): T => xs[Math.floor(p.rand() * xs.length)];
  const [y, m, d] = p.today.split('-').map(Number);
  const prev = m === 1 ? { y: y - 1, m: 12 } : { y, m: m - 1 };
  const prevDays = new Date(Date.UTC(prev.y, prev.m, 0)).getUTCDate();
  const months = [
    { prefix: `${prev.y}-${pad(prev.m)}`, lastDay: prevDays },
    { prefix: `${y}-${pad(m)}`, lastDay: d },
  ];

  const grants: DummyGrant[] = [];
  const balance = new Map(p.people.map(id => [id, p.balances.get(id) ?? 0]));
  for (const teacherId of p.people) {
    for (const month of months) {
      const count = Math.floor(p.rand() * GRANT_SLOTS);
      for (let i = 0; i < count; i++) {
        const rule = pick(rules);
        const date = `${month.prefix}-${pad(1 + Math.floor(p.rand() * month.lastDay))}`;
        grants.push({ teacherId, ruleId: rule.id, label: rule.label, delta: rule.amount, date, kind: 'earned' });
        balance.set(teacherId, balance.get(teacherId)! + rule.amount);
      }
    }
    // Only when they have the points.
    if (p.rand() < DEDUCTION_CHANCE && balance.get(teacherId)! >= DEDUCTION.amount) {
      grants.push({ teacherId, ruleId: null, label: DEDUCTION.label, delta: -DEDUCTION.amount, date: p.today, kind: 'deducted' });
      balance.set(teacherId, balance.get(teacherId)! - DEDUCTION.amount);
    }
  }

  const redemptions: DummyRedemption[] = [];
  const cheapestFirst = [...p.rewards].sort((a, b) => a.cost - b.cost);
  const richestFirst = [...p.people].sort((a, b) => balance.get(b)! - balance.get(a)! || a.localeCompare(b));
  for (const teacherId of richestFirst) {
    if (redemptions.length >= REDEMPTIONS) break;
    const reward = cheapestFirst.find(r => r.cost <= balance.get(teacherId)!);
    if (!reward) continue;
    const status = REDEMPTION_STATES[redemptions.length % REDEMPTION_STATES.length];
    redemptions.push({ teacherId, reward, date: p.today, status });
    // A cancelled one's cost came back (a refund row right after it).
    if (status !== 'cancelled') balance.set(teacherId, balance.get(teacherId)! - reward.cost);
  }
  return { grants, redemptions };
}

export interface DummyPointsCounts { people: number; grants: number; deductions: number; redemptions: number; openings: number }

const count = (n: number, word: string) => `${n} ${word}${n === 1 ? '' : 's'}`;

/** What Settings → Test says after a run. */
export function dummyPointsMessage(r: DummyPointsCounts): string {
  return `Dummy points for ${r.people} staff: ${count(r.grants, 'grant')}, ${count(r.deductions, 'deduction')}, ${count(r.redemptions, 'redemption')}.`
    + (r.openings ? ` Opening points added for ${r.openings} staff, so no balance goes below zero.` : '');
}
