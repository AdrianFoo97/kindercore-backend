import { describe, it, expect } from 'vitest';
import { existsSync, readFileSync } from 'fs';
import path from 'path';
import { NOTIFICATION_KINDS } from '../../services/notifications.logic.js';

// The bell refreshes the screens a new notification is about, by its kind (kindercore-frontend api/refresh.ts
// NOTIFICATION_REFRESHES; ARCHITECTURE §8 "How fresh a screen keeps itself"). A kind there the server never sends — a
// typo, or a kind renamed here — would silently refresh nothing. This fails if any of its kinds isn't one the server
// sends. Skipped where the frontend source isn't present (e.g. the test server).

// Tests run from the kindercore-backend folder.
const REFRESH = path.resolve('../kindercore-frontend/src/api/refresh.ts');

describe.skipIf(!existsSync(REFRESH))('Notifications — the bell’s refresh map uses the server’s kinds', () => {
  it('lists only notification kinds the server really sends', () => {
    const block = readFileSync(REFRESH, 'utf8').match(/export const NOTIFICATION_REFRESHES[^=]*= \{([\s\S]*?)\n\};/)?.[1];
    expect(block, 'NOTIFICATION_REFRESHES not found in refresh.ts').toBeTruthy();
    const kinds = [...block!.matchAll(/^\s*([A-Z][A-Z_]*):/gm)].map(m => m[1]);
    expect(kinds.length).toBeGreaterThan(0);
    const unknown = kinds.filter(k => !(NOTIFICATION_KINDS as string[]).includes(k));
    expect(unknown, 'kinds the server never sends').toEqual([]);
  });
});
