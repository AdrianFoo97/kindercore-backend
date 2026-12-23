// How a notification (or any server-written sentence) names an amount or a day — one copy, so a bell and the feature it
// is about word them alike. The screens use their own formatMoney / date words.

const SHORT_MONTHS = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];

/** "RM 1,234.50" from whole sen. */
export function rmText(sen: number): string {
  const ringgit = String(Math.floor(sen / 100)).replace(/\B(?=(\d{3})+(?!\d))/g, ',');
  return `RM ${ringgit}.${String(sen % 100).padStart(2, '0')}`;
}

/** "12 Dec 2026" from 'YYYY-MM-DD'. */
export function dayText(day: string): string {
  return `${Number(day.slice(8, 10))} ${SHORT_MONTHS[Number(day.slice(5, 7)) - 1]} ${day.slice(0, 4)}`;
}
