import { describe, it, expect } from 'vitest';
import { existsSync, readFileSync } from 'fs';
import path from 'path';
import { ENROLMENT_NEWS_SETTING, NEWS_MAX_PAST_START_DAYS } from '../../services/schoolNews.logic.js';

// “Announce the good news to staff” works its starting tick out in the browser (announceRules.ts), while the server decides
// by its own copy of the same rules (staff-noticeboard.md BR-NB-73). This fails if the two ever differ. Skipped where the
// frontend source isn't present (e.g. the test server).

// Tests run from the kindercore-backend folder.
const FRONTEND = path.resolve('../kindercore-frontend/src');
const FORM_RULES = path.join(FRONTEND, 'components/students/announceRules.ts');
const TICK_BOX = path.join(FRONTEND, 'components/students/AnnounceToStaff.tsx');
const SETTINGS_PAGE = path.join(FRONTEND, 'pages/settings/SchoolNewsSettingsPage.tsx');
const NEWS_API = path.join(FRONTEND, 'api/schoolNews.ts');
const CONTROLLER = path.resolve('src/controllers/students.controller.ts');

const read = (file: string) => readFileSync(file, 'utf8');

describe.skipIf(!existsSync(FORM_RULES))('Announce to staff — the forms and the server use the same rules', () => {
  it('counts a first day as old after the same number of days on the forms as on the server — and says that number', () => {
    expect(read(FORM_RULES).match(/const MAX_PAST_START_DAYS = (\d+);/)?.[1]).toBe(String(NEWS_MAX_PAST_START_DAYS));
    for (const file of [TICK_BOX, SETTINGS_PAGE]) {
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
});
