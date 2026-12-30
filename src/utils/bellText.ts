// How a server-written sentence (a refusal, a bell) names an amount — one copy. The screens use their own formatMoney.

/** "5 happiness points", "1 happiness point": what the school calls points (the user, 2026-12-30: English name only). */
export function happinessPointsText(n: number): string {
  return `${n} happiness point${n === 1 ? '' : 's'}`;
}

/** "RM 1,234.50" from whole sen. */
export function rmText(sen: number): string {
  const ringgit = String(Math.floor(sen / 100)).replace(/\B(?=(\d{3})+(?!\d))/g, ',');
  return `RM ${ringgit}.${String(sen % 100).padStart(2, '0')}`;
}
