import { describe, it, expect } from 'vitest';
import { existsSync, readFileSync } from 'fs';
import path from 'path';
import {
  ENROLMENT_NEWS_SETTING, NEWS_MAX_PAST_START_DAYS, NEWS_SHOW_DAYS_DEFAULT, NEWS_SHOW_DAYS_MAX, NEWS_SHOW_DAYS_MIN, NEWS_SHOW_DAYS_SETTING, enrolmentNews, monthTotalSentence,
} from '../../services/schoolNews.logic.js';

// “Announce the good news to staff” works its starting tick out in the browser (announceRules.ts), while the server decides
// by its own copy of the same rules (staff-noticeboard.md BR-NB-73). This fails if the two ever differ. Skipped where the
// frontend source isn't present (e.g. the test server).

// Tests run from the kindercore-backend folder.
const FRONTEND = path.resolve('../kindercore-frontend/src');
const FORM_RULES = path.join(FRONTEND, 'components/students/announceRules.ts');
const TICK_BOX = path.join(FRONTEND, 'components/students/AnnounceToStaff.tsx');
const NEWS_API = path.join(FRONTEND, 'api/schoolNews.ts');
const NOTICE_DISPLAY = path.join(FRONTEND, 'pages/staffNotices/noticeDisplay.ts');
const CONTROLLER = path.resolve('src/controllers/students.controller.ts');

const read = (file: string) => readFileSync(file, 'utf8');

describe.skipIf(!existsSync(FORM_RULES))('Announce to staff — the forms and the server use the same rules', () => {
  it('counts a first day as old after the same number of days on the forms as on the server — and says that number', () => {
    expect(read(FORM_RULES).match(/const MAX_PAST_START_DAYS = (\d+);/)?.[1]).toBe(String(NEWS_MAX_PAST_START_DAYS));
    // Said by the tick box. (Settings → Students → School news said it too; that page merged into Settings → Staff notices,
    // 2026-12-31, whose note no longer gives the number.)
    for (const file of [TICK_BOX]) {
      const said = [...read(file).matchAll(/more than (\d+) days ago/g)].map(m => m[1]);
      expect(said.length, `${file} no longer says how many days`).toBeGreaterThan(0);
      expect([...new Set(said)], file).toEqual([String(NEWS_MAX_PAST_START_DAYS)]);
    }
  });

  it('refuses the same too-early first days on the forms as on the server', () => {
    const onServer = read(CONTROLLER).match(/const isRealYear = \(day: string\) => day >= '([\d-]+)';/)?.[1];
    expect(onServer).toBeTruthy();
    expect(read(FORM_RULES).match(/const FIRST_REAL_DAY = '([\d-]+)';/)?.[1]).toBe(onServer);
  });

  it('looks at the same School news switch on the forms as on the server', () => {
    expect(read(NEWS_API).match(/ENROLMENT_NEWS_SETTING = '(\w+)'/)?.[1]).toBe(ENROLMENT_NEWS_SETTING);
  });

  it('saves “Show school news for” under the same key, with the same 4-day start and 1-to-30 limits, as the server (BR-NB-77)', () => {
    const api = read(NEWS_API);
    const constant = (name: string) => api.match(new RegExp(`export const ${name} = ([^;]+);`))?.[1]?.trim();
    expect(constant('NEWS_SHOW_DAYS_SETTING')).toBe(`'${NEWS_SHOW_DAYS_SETTING}'`);
    expect(constant('NEWS_SHOW_DAYS_DEFAULT')).toBe(String(NEWS_SHOW_DAYS_DEFAULT));
    expect(constant('NEWS_SHOW_DAYS_MIN')).toBe(String(NEWS_SHOW_DAYS_MIN));
    expect(constant('NEWS_SHOW_DAYS_MAX')).toBe(String(NEWS_SHOW_DAYS_MAX));
  });

  it('finds the month’s total in the screens just as the server writes it, so it shows in bold (BR-NB-87)', () => {
    // The screens' splitMonthTotal pattern, taken from its source and run on the server's own sentences.
    const source = read(NOTICE_DISPLAY).match(/export function splitMonthTotal[\s\S]*?= \/(.+)\/\.exec\(body\);/)?.[1];
    expect(source, 'splitMonthTotal’s pattern not found in noticeDisplay.ts').toBeTruthy();
    const split = new RegExp(source!);
    // The server's own words for the rest of the post (BR-NB-34), both ways round, before the total — as postEnrolmentNews joins them.
    const posted = new Date('2026-12-15T02:00:00Z');
    const samples = [new Date('2027-01-04T00:00:00Z'), new Date('2026-11-30T00:00:00Z')].map(start => enrolmentNews({ programme: 'Full Day', age: 4 }, start, posted)!.body);
    expect(samples).toEqual(['Starts Mon 4 Jan 2027.', 'Started Mon 30 Nov.']);
    for (const sample of samples) for (const [n, total] of [[1, 'first new enrolment'], [3, '3 new enrolments']] as const) {
      const body = `${sample} ${monthTotalSentence(n, 11)}`;
      const m = split.exec(body);
      expect(m?.[2], body).toBe(total);
      expect(`${m?.[1]}${m?.[2]}${m?.[3]}`).toBe(body);
    }
  });
});
