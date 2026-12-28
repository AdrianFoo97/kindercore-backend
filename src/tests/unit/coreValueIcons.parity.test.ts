import { describe, it, expect } from 'vitest';
import { existsSync, readFileSync } from 'fs';
import path from 'path';
import { CORE_VALUE_ICONS, DEFAULT_CORE_VALUE_ICON } from '../../services/coreValues.logic.js';

// A core value's icon is a key from one fixed set (ADR 0056; BR-PTS-271). The server keeps the keys and refuses any other;
// the browser (kindercore-frontend constants/coreValueIcons.ts) maps each key to its picture and word label, in the
// picker's order. If the two lists drift, an admin could pick an icon the server refuses, or a saved icon would show as
// the heart. This reads the browser's list from its source and checks it against the server's, key by key, in order.
// Skipped where the frontend source isn't present (e.g. the test server).

// Tests run from the kindercore-backend folder.
const ICONS = path.resolve('../kindercore-frontend/src/constants/coreValueIcons.ts');

const source = () => readFileSync(ICONS, 'utf8');
const browserKeys = () => {
  const list = source().match(/export const CORE_VALUE_ICONS[^=]*= \[([\s\S]*?)\n\];/)?.[1];
  if (!list) throw new Error('CORE_VALUE_ICONS not found in constants/coreValueIcons.ts');
  return [...list.matchAll(/key: '([^']+)'/g)].map(m => m[1]);
};

describe.skipIf(!existsSync(ICONS))('Core value icons — the picker’s set is the server’s', () => {
  it('lists the same 62 keys as the server, in the same order', () => {
    expect(browserKeys()).toEqual([...CORE_VALUE_ICONS]);
    expect(browserKeys()).toHaveLength(62);
  });

  it('falls back to the same icon as the server for a missing or unknown key: the heart', () => {
    expect(source()).toMatch(new RegExp(`export const DEFAULT_CORE_VALUE_ICON = '${DEFAULT_CORE_VALUE_ICON}';`));
    expect(DEFAULT_CORE_VALUE_ICON).toBe('heart');
  });
});
