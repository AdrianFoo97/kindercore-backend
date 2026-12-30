import { describe, it, expect } from 'vitest';
import { existsSync, readFileSync } from 'fs';
import path from 'path';
import { DEFAULT_PROFILE_ICON, PROFILE_ICONS } from '../../services/profileIcon.logic.js';

// The favourite icon on a staff member's Home card (ADR 0078): the server keeps the keys it accepts (profileIcon.logic.ts
// PROFILE_ICONS), the browser the pictures for the same keys (constants/favouriteIcons.ts FAVOURITE_ICONS), both saying a
// parity test keeps them equal. If they drifted, the picker would offer an icon the server refuses ("Choose an icon from
// the list.") or the server would keep a key Home draws as the seedling. This reads the browser's keys from its source (the
// file imports Font Awesome, so it isn't loaded). Skipped where the frontend source isn't present (e.g. the test server).

// Tests run from the kindercore-backend folder.
const LIST = path.resolve('../kindercore-frontend/src/constants/favouriteIcons.ts');

/** The keys of FAVOURITE_ICONS as written in the browser's source, in order. */
function browserKeys(): string[] {
  const body = readFileSync(LIST, 'utf8').match(/export const FAVOURITE_ICONS[^=]*= \[([\s\S]*?)\n\];/)?.[1];
  if (!body) throw new Error('FAVOURITE_ICONS not found in constants/favouriteIcons.ts');
  return [...body.matchAll(/\{ key: '([^']+)'/g)].map(m => m[1]);
}

describe.skipIf(!existsSync(LIST))('Favourite icon — the picker offers exactly the icons the server keeps', () => {
  it('has the same 42 keys in the same order on both sides', () => {
    expect(browserKeys()).toEqual([...PROFILE_ICONS]);
    expect(PROFILE_ICONS).toHaveLength(42);
  });

  it('falls back to the same icon: the seedling', () => {
    const fallback = readFileSync(LIST, 'utf8').match(/export const DEFAULT_FAVOURITE_ICON = '([^']+)'/)?.[1];
    expect(fallback).toBe(DEFAULT_PROFILE_ICON);
  });
});
