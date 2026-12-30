import { describe, it, expect } from 'vitest';
import { existsSync, readFileSync } from 'fs';
import path from 'path';
import { BOARD_SWITCH_KEYS, NOTICE_KINDS } from '../../services/noticeKinds.logic.js';

// The notice board's system kinds (ADR 0075): the server keeps their looks (noticeKinds.logic.ts NOTICE_KINDS, carried on
// every board item) and the switch keys; Settings → Staff notices draws each switch with a copy of the same look
// (pages/staffNotices/noticeKinds.ts BOARD_SWITCHES). If they drifted, a switch would show one icon or colour and the board
// another, or save a key the server never reads. This reads the browser's list from its source. Skipped where the frontend
// source isn't present (e.g. the test server).

// Tests run from the kindercore-backend folder.
const FRONTEND = path.resolve('../kindercore-frontend/src');
const LIST = path.join(FRONTEND, 'pages/staffNotices/noticeKinds.ts');

interface BrowserSwitch { key: string; id: string; name: string; icon: string; color: string }

/** BOARD_SWITCHES as written in the browser's source, in order — a key written as a constant resolved from its own file. */
function browserSwitches(): BrowserSwitch[] {
  const body = readFileSync(LIST, 'utf8').match(/export const BOARD_SWITCHES[^=]*= \[([\s\S]*?)\n\];/)?.[1];
  if (!body) throw new Error('BOARD_SWITCHES not found in pages/staffNotices/noticeKinds.ts');
  const enrolmentKey = readFileSync(path.join(FRONTEND, 'api/schoolNews.ts'), 'utf8').match(/export const ENROLMENT_NEWS_SETTING = '([^']+)'/)?.[1];
  return [...body.matchAll(/\{ key: ('([^']+)'|ENROLMENT_NEWS_SETTING), label: '[^']*', kind: \{ id: '([^']+)', name: '([^']+)', icon: '([^']+)', color: '([^']+)' \} \}/g)]
    .map(m => ({ key: m[2] ?? enrolmentKey!, id: m[3], name: m[4], icon: m[5], color: m[6] }));
}

describe.skipIf(!existsSync(LIST))('Notice kinds — the switches in Settings look like the board’s kinds and save the keys the server reads', () => {
  it('has a switch for each system kind — every kind but Announcement — and only those', () => {
    expect(browserSwitches().map(s => s.id).sort()).toEqual(Object.keys(BOARD_SWITCH_KEYS).sort());
    expect(browserSwitches().map(s => s.id)).not.toContain('ANNOUNCEMENT');
  });

  it('gives each switch the server’s name, icon and colour for its kind', () => {
    for (const s of browserSwitches()) {
      const kind = NOTICE_KINDS[s.id as keyof typeof NOTICE_KINDS];
      expect({ id: s.id, name: s.name, icon: s.icon, color: s.color }, s.id).toEqual(kind);
    }
  });

  it('saves each switch under the key the server reads for that kind', () => {
    for (const s of browserSwitches()) expect(s.key, s.id).toBe(BOARD_SWITCH_KEYS[s.id as keyof typeof BOARD_SWITCH_KEYS]);
  });
});
