import { describe, it, expect } from 'vitest';
import { existsSync, readFileSync } from 'fs';
import path from 'path';
import { MISSIONS_MAX, MISSION_TEXT_MAX, MISSION_TITLE_MAX, MISSION_ZH_MAX, VISION_MAX } from '../../services/companyProfile.logic.js';
import { MAX_CORE_VALUE_NAME } from '../../services/coreValues.logic.js';

// The vision, missions and core value limits are kept twice (ADR 0070): by the server, which refuses a save over them, and
// by Settings → Company (kindercore-frontend utils/companyProfile.ts), which keeps Save off with the reason. If the two
// drift, the page would let an admin type something the server then refuses, or flag text the server would take. This
// reads the page's limits from its source and checks each against the server's. Skipped where the frontend source isn't
// present (e.g. the test server).

// Tests run from the kindercore-backend folder.
const PROFILE = path.resolve('../kindercore-frontend/src/utils/companyProfile.ts');
const limitIn = (name: string) => {
  const found = readFileSync(PROFILE, 'utf8').match(new RegExp(`export const ${name} = (\\d+);`))?.[1];
  if (!found) throw new Error(`${name} not found in utils/companyProfile.ts`);
  return Number(found);
};

describe.skipIf(!existsSync(PROFILE))('Company profile limits — the page’s are the server’s', () => {
  it('has the same limits for the vision, each mission’s text, Chinese text and title, the number of missions and a core value’s name', () => {
    expect({
      VISION_MAX: limitIn('VISION_MAX'), MISSION_TEXT_MAX: limitIn('MISSION_TEXT_MAX'), MISSION_ZH_MAX: limitIn('MISSION_ZH_MAX'),
      MISSION_TITLE_MAX: limitIn('MISSION_TITLE_MAX'), MISSIONS_MAX: limitIn('MISSIONS_MAX'), CORE_VALUE_NAME_MAX: limitIn('CORE_VALUE_NAME_MAX'),
    }).toEqual({ VISION_MAX, MISSION_TEXT_MAX, MISSION_ZH_MAX, MISSION_TITLE_MAX, MISSIONS_MAX, CORE_VALUE_NAME_MAX: MAX_CORE_VALUE_NAME });
  });
});
