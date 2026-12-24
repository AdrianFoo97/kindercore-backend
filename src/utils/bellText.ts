// How a server-written sentence (a refusal) names an amount — one copy. The screens use their own formatMoney.

/** "RM 1,234.50" from whole sen. */
export function rmText(sen: number): string {
  const ringgit = String(Math.floor(sen / 100)).replace(/\B(?=(\d{3})+(?!\d))/g, ',');
  return `RM ${ringgit}.${String(sen % 100).padStart(2, '0')}`;
}
