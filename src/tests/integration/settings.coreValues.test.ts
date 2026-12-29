import { describe, it, expect, beforeAll, beforeEach, afterAll } from 'vitest';
import { eq } from 'drizzle-orm';
import { db, pool } from '../../db/client.js';
import { systemSettings, userAuthRoles, users } from '../../db/schema.js';
import { ensureCoreValueIds } from '../../services/coreValues.service.js';
import { resetTables } from './testDb.js';
import { signIn, startLiveServer, type Caller, type LiveServer } from './liveServer.js';
import { PASSWORD, activeUser } from '../fixtures/users.js';

// The company's core values, over real HTTP and the real login (ADR 0044 piece 1; points-rewards.md BR-PTS-154, 156, 158,
// 162; AC-PTS-174, 177): only admins save them, through a save of their own that keeps each value's lasting id and never
// undoes someone else's change; the general settings save can't touch them, whatever way the key is written; and start-up
// gives plain names their ids.

const KEY = 'company_core_values';
const PUT = `/api/settings/${KEY}`;
const DAY = new Date('2026-12-01T00:00:00Z');
const INTEGRITY = { id: 'cv-1', name: 'Integrity' };
const KINDNESS = { id: 'cv-2', name: 'Kindness' };
const STORED = [INTEGRITY, KINDNESS];
const OUT_OF_DATE = { code: 'CORE_VALUES_CHANGED', message: 'Someone else changed the core values. Cancel to see the latest list, then make your change again.' };

let server: LiveServer;
let admin: Caller;
const others: Record<string, Caller> = {};
const ROLES = { teacher: 'builtin:TEACHER', lead: 'builtin:TEAM_LEAD', hrm: 'builtin:HR_MANAGER', director: 'builtin:HR_DIRECTOR', marketing: 'builtin:MARKETING_EXECUTIVE' };

beforeAll(async () => {
  await resetTables(systemSettings, userAuthRoles, users);
  await db.insert(users).values([
    await activeUser({ id: 'u-ada', email: 'ada@kindertech.test' }),
    ...await Promise.all(Object.entries(ROLES).map(([who, role]) => activeUser({ id: `u-${who}`, email: `${who}@kindertech.test`, role: 'USER', authRoleId: role }))),
  ]);
  server = await startLiveServer();
  admin = await signIn(server.base, 'ada@kindertech.test', PASSWORD);
  for (const who of Object.keys(ROLES)) others[who] = await signIn(server.base, `${who}@kindertech.test`, PASSWORD);
}, 120_000);
afterAll(async () => { await resetTables(systemSettings); await server?.close(); await pool.end(); });

const put = (body: unknown, who: Caller = admin) => who.call('PUT', PUT, body);
/** Stores a value as an older version, or another admin, left it. */
async function storeRaw(value: unknown) {
  await resetTables(systemSettings);
  await db.insert(systemSettings).values({ id: 's-values', key: KEY, value: value as never, updatedAt: DAY });
}
const row = async () => (await db.select().from(systemSettings).where(eq(systemSettings.key, KEY)))[0];
/** Nothing was written: the same value, with the same "last changed". */
const expectUntouched = async (what: string, value: unknown = STORED) => {
  const now = await row();
  expect({ value: now.value, updatedAt: now.updatedAt }, what).toEqual({ value, updatedAt: DAY });
};

beforeEach(() => storeRaw(STORED));

describe('Core values — who may change them', () => {
  it('refuses a save from someone signed out (401) and from everyone who isn’t an admin, whole-school HR included (403) — and stores nothing (AC-PTS-174)', async () => {
    const body = { values: [{ name: 'Mine' }], before: STORED };
    const signedOut = await fetch(server.base + PUT, { method: 'PUT', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body) });
    expect(signedOut.status).toBe(401);
    for (const [who, caller] of Object.entries(others)) {
      expect((await put(body, caller)).status, who).toBe(403);
      expect((await caller.call('PATCH', PUT, { value: ['Mine'] })).status, `${who}, the general save`).toBe(403);
    }
    await expectUntouched('after every refusal');
  });

  it('lets HR and staff read the list, with each value’s id', async () => {
    for (const who of ['hrm', 'teacher']) expect((await others[who].call('GET', '/api/settings')).body[KEY], who).toEqual(STORED);
  });
});

describe('Core values — an admin’s save', () => {
  it('renames and moves a value without changing its id, adds one with an id of its own, and sends back what was stored (BR-PTS-156)', async () => {
    const r = await put({ values: [{ id: 'cv-2', name: ' Care ' }, { id: 'cv-1', name: 'Integrity' }, { name: 'Love', icon: 'dove' }], before: STORED });
    expect(r.status).toBe(200);
    // Each value is stored with its icon from now on — the heart for these, saved before icons (ADR 0056); a new one brings
    // its own (ADR 0070). No Chinese name was given, so none is stored.
    expect(r.body).toEqual({ key: KEY, value: [
      { id: 'cv-2', name: 'Care', icon: 'heart', nameZh: null }, { ...INTEGRITY, icon: 'heart', nameZh: null },
      { id: expect.stringMatching(/^[0-9a-f-]{36}$/), name: 'Love', icon: 'dove', nameZh: null },
    ] });
    expect((await row()).value).toEqual(r.body.value);
    // Saved again on the list it sent back: one value removed.
    const again = await put({ values: r.body.value.slice(1), before: r.body.value });
    expect([again.status, again.body.value]).toEqual([200, r.body.value.slice(1)]);
  });

  it('saves the first core values of a school that never had any', async () => {
    await resetTables(systemSettings);
    const r = await put({ values: [{ name: 'Integrity', icon: 'scales' }], before: [] });
    expect([r.status, r.body.value]).toEqual([200, [{ id: expect.any(String), name: 'Integrity', icon: 'scales', nameZh: null }]]);
    expect((await row()).value).toEqual(r.body.value);
  });

  it('refuses a save made on an older list, with an unknown id or with an id twice (409) — and stores nothing (BR-PTS-162)', async () => {
    for (const [what, body] of Object.entries({
      'an older name': { values: [{ name: 'Love', icon: 'dove' }], before: [INTEGRITY, { id: 'cv-2', name: 'Care' }] },
      'an older order': { values: STORED, before: [KINDNESS, INTEGRITY] },
      'a value added since': { values: [INTEGRITY], before: [INTEGRITY] },
      'an unknown id': { values: [...STORED, { id: 'cv-9', name: 'Love' }], before: STORED },
      'an id twice': { values: [INTEGRITY, { id: 'cv-1', name: 'Honesty' }], before: STORED },
    })) {
      const r = await put(body);
      expect([r.status, r.body], what).toEqual([409, OUT_OF_DATE]);
      await expectUntouched(what);
    }
  });

  it('refuses a blank name, a name already in the list and a name of 192 characters (400, with the reason) — and stores nothing (AC-PTS-177)', async () => {
    for (const [name, message] of [
      ['  ', 'Every core value needs a name.'], ['kindness ', '“kindness” is already in the list.'], ['x'.repeat(192), 'Keep each core value under 192 characters.'],
    ]) {
      const added = await put({ values: [...STORED, { name }], before: STORED });
      expect([added.status, added.body.message], message).toEqual([400, message]);
      const renamed = await put({ values: [KINDNESS, { id: 'cv-1', name }], before: STORED });
      expect([renamed.status, renamed.body.message], `rename: ${message}`).toEqual([400, message]);
      await expectUntouched(message);
    }
    expect((await put({ values: [INTEGRITY, { id: 'cv-2', name: 'x'.repeat(191) }], before: STORED })).status).toBe(200);
  });

  it('refuses a save that isn’t a list of names with the list it was made on (400)', async () => {
    for (const body of [{}, { values: ['Integrity'], before: STORED }, { values: STORED }, { value: ['Integrity'] }, { values: Array.from({ length: 101 }, (_, i) => ({ name: `v${i}` })), before: STORED }]) {
      expect((await put(body)).status, JSON.stringify(body).slice(0, 60)).toBe(400);
    }
    await expectUntouched('after every refusal');
  });

  it('lets only one of two admins saving at the same moment win; the other is told, and nothing is mixed', async () => {
    for (let round = 0; round < 5; round++) {
      await storeRaw(STORED);
      const [a, b] = await Promise.all([
        put({ values: [{ id: 'cv-1', name: 'Honesty' }, KINDNESS], before: STORED }), put({ values: [INTEGRITY], before: STORED }),
      ]);
      expect([a.status, b.status].sort(), `round ${round}`).toEqual([200, 409]);
      expect((await row()).value, `round ${round}`).toEqual((a.status === 200 ? a : b).body.value);
    }
  });

  it('never replaces a stored value that isn’t a list: the save is refused (409)', async () => {
    const odd = { note: 'typed in by hand' };
    await storeRaw(odd);
    const r = await put({ values: [{ name: 'Integrity', icon: 'scales' }], before: [] });
    expect([r.status, r.body]).toEqual([409, OUT_OF_DATE]);
    await expectUntouched('the odd value', odd);
  });

  it('gives plain names left by an older version their ids when a save finds them, and refuses that save (409) so the page reloads them', async () => {
    await storeRaw(['Integrity', 'Kindness']);
    const r = await put({ values: [{ name: 'Love', icon: 'dove' }], before: [] });
    expect([r.status, r.body]).toEqual([409, OUT_OF_DATE]);
    const now = (await row()).value as { id: string; name: string }[];
    expect(now).toEqual([{ id: expect.any(String), name: 'Integrity' }, { id: expect.any(String), name: 'Kindness' }]);
    expect(now[0].id).not.toBe(now[1].id);
    // On the reloaded list the same change is taken.
    expect((await put({ values: [...now, { name: 'Love', icon: 'dove' }], before: now })).status).toBe(200);
  });
});

// Each core value's icon (ADR 0056; points-rewards.md BR-PTS-270 to 278; AC-PTS-300 to 311): chosen from a set, stored on
// the value, and part of what an older list is checked against.
describe('Core values — each value’s icon', () => {
  const WITH_ICONS = [{ ...INTEGRITY, icon: 'gem' }, { ...KINDNESS, icon: 'hand-heart' }];

  it('saves the icon an admin picks for each value, a new value included, and sends it back as stored (AC-PTS-300, 301)', async () => {
    const r = await put({ values: [{ ...INTEGRITY, icon: 'gem' }, KINDNESS, { name: 'Growth', icon: 'seedling' }], before: STORED });
    expect([r.status, r.body.value]).toEqual([200, [
      { ...INTEGRITY, icon: 'gem', nameZh: null }, { ...KINDNESS, icon: 'heart', nameZh: null }, { id: expect.any(String), name: 'Growth', icon: 'seedling', nameZh: null },
    ]]);
    expect((await row()).value).toEqual(r.body.value);
  });

  it('refuses an icon outside the set, in words, and stores nothing (BR-PTS-271)', async () => {
    for (const icon of ['skull', 'fa-gem', '', 42]) {
      const r = await put({ values: [{ ...INTEGRITY, icon }, KINDNESS], before: STORED });
      expect([r.status, r.body.message], String(icon)).toEqual([400, 'Choose each core value’s icon from the list.']);
    }
    await expectUntouched('after an icon outside the set');
  });

  it('refuses a save made on a list whose icons changed since, even when only an icon changed (409) — and stores nothing (BR-PTS-273; AC-PTS-307)', async () => {
    await storeRaw(WITH_ICONS);
    // The screen loaded Integrity with the heart; another admin has given it the gem since.
    const r = await put({ values: [{ ...INTEGRITY, icon: 'compass' }, KINDNESS], before: [{ ...INTEGRITY, icon: 'heart' }, { ...KINDNESS, icon: 'hand-heart' }] });
    expect([r.status, r.body]).toEqual([409, OUT_OF_DATE]);
    await expectUntouched('after an out-of-date icon', WITH_ICONS);
    // On the list as it is, the same change goes through.
    expect((await put({ values: [{ ...INTEGRITY, icon: 'compass' }, KINDNESS], before: WITH_ICONS })).body.value)
      .toEqual([{ ...INTEGRITY, icon: 'compass', nameZh: null }, { ...KINDNESS, icon: 'hand-heart', nameZh: null }]);
  });

  it('keeps an icon no longer in the set as stored when the value is saved for a rename, until a real pick replaces it (BR-PTS-278; AC-PTS-310)', async () => {
    const OLD = [{ ...INTEGRITY, icon: 'retired-icon' }, KINDNESS];
    await storeRaw(OLD);
    // The screen shows it as the heart, and sends the heart back (or nothing).
    const before = [{ ...INTEGRITY, icon: 'retired-icon' }, { ...KINDNESS, icon: 'heart' }];
    const renamed = await put({ values: [{ id: 'cv-1', name: 'Honesty', icon: 'heart' }, KINDNESS], before });
    expect([renamed.status, renamed.body.value]).toEqual([200, [{ id: 'cv-1', name: 'Honesty', icon: 'retired-icon', nameZh: null }, { ...KINDNESS, icon: 'heart', nameZh: null }]]);
    const picked = await put({ values: [{ id: 'cv-1', name: 'Honesty', icon: 'gem' }, KINDNESS], before: renamed.body.value });
    expect(picked.body.value[0]).toEqual({ id: 'cv-1', name: 'Honesty', icon: 'gem', nameZh: null });
  });
});

// A new value needs an icon, and each value may have a Chinese name (ADR 0070; points-rewards.md BR-PTS-282, 283).
describe('Core values — a new value’s icon and each value’s Chinese name', () => {
  const ZH = [{ ...INTEGRITY, icon: 'scales', nameZh: '诚信' }, { ...KINDNESS, icon: 'hand-heart', nameZh: '仁爱' }];

  it('refuses a new value with no icon chosen — “Choose an icon.” — and stores nothing, while a value already in the list still saves without one (AC-PTS-321)', async () => {
    for (const added of [{ name: 'Teamwork' }, { name: 'Teamwork', nameZh: '团队' }]) {
      const r = await put({ values: [...STORED, added], before: STORED });
      expect([r.status, r.body], JSON.stringify(added)).toEqual([400, { message: 'Choose an icon.' }]);
    }
    await expectUntouched('after a new value with no icon');
    const renamed = await put({ values: [{ id: 'cv-1', name: 'Honesty' }, KINDNESS], before: STORED });
    expect([renamed.status, renamed.body.value[0]]).toEqual([200, { id: 'cv-1', name: 'Honesty', icon: 'heart', nameZh: null }]);
  });

  it('stores a Chinese name trimmed, keeps it when a save leaves it out, clears it when sent blank or empty, and shows it to staff', async () => {
    const r = await put({ values: [{ ...INTEGRITY, nameZh: '  诚信 ' }, KINDNESS], before: STORED });
    expect([r.status, r.body.value.map((v: { nameZh: unknown }) => v.nameZh)]).toEqual([200, ['诚信', null]]);
    expect((await others.teacher.call('GET', '/api/settings')).body[KEY][0]).toEqual({ ...INTEGRITY, icon: 'heart', nameZh: '诚信' });
    const kept = await put({ values: [{ id: 'cv-1', name: 'Integrity' }, KINDNESS], before: r.body.value });
    expect(kept.body.value[0].nameZh).toBe('诚信');
    for (const blank of ['   ', '', null]) {
      await storeRaw(ZH);
      const cleared = await put({ values: [{ ...ZH[0], nameZh: blank }, ZH[1]], before: ZH });
      expect([cleared.status, cleared.body.value.map((v: { nameZh: unknown }) => v.nameZh)], String(blank)).toEqual([200, [null, '仁爱']]);
    }
  });

  it('refuses a Chinese name another value has, compared as English names are — one kept from before included — and one over 191 characters, with the reason, storing nothing (AC-PTS-322)', async () => {
    await storeRaw(ZH);
    for (const [what, values, message] of [
      ['a second value', [ZH[0], { ...ZH[1], nameZh: ' 诚信' }], '诚信 is already a core value.'],
      ['a new value against a kept one', [{ id: 'cv-1', name: 'Integrity' }, ZH[1], { name: 'Love', icon: 'dove', nameZh: '仁爱' }], '仁爱 is already a core value.'],
      ['letters, other capitals', [{ ...ZH[0], nameZh: 'Ren Ai' }, { ...ZH[1], nameZh: 'ren  AI' }], 'ren  AI is already a core value.'],
      ['192 characters', [{ ...ZH[0], nameZh: '诚'.repeat(192) }, ZH[1]], 'Keep each Chinese name under 192 characters.'],
    ] as const) {
      const r = await put({ values, before: ZH });
      expect([r.status, r.body], what).toEqual([400, { message }]);
      await expectUntouched(what, ZH);
    }
    const longest = await put({ values: [{ ...ZH[0], nameZh: '诚'.repeat(191) }, ZH[1]], before: ZH });
    expect(longest.status).toBe(200);
  });

  it('refuses a save made on a list whose Chinese names changed since, even when only a Chinese name changed (409) — and stores nothing', async () => {
    await storeRaw(ZH);
    for (const before of [[ZH[0], { ...ZH[1], nameZh: null }], [ZH[0], { ...ZH[1], nameZh: '慈爱' }], [ZH[0], KINDNESS]]) {
      const r = await put({ values: [ZH[0], { ...ZH[1], name: 'Care' }], before });
      expect([r.status, r.body], JSON.stringify(before[1])).toEqual([409, OUT_OF_DATE]);
      await expectUntouched(JSON.stringify(before[1]), ZH);
    }
  });
});

describe('Core values — the general settings save', () => {
  it('can’t replace the core values: an old page is told to reload (409), and the ids stay', async () => {
    const r = await admin.call('PATCH', PUT, { value: ['Integrity'] });
    expect([r.status, r.body.message]).toEqual([409, 'This page is out of date. Reload it and try again.']);
    await expectUntouched('after the refusal');
  });

  it('refuses a setting written with capitals, accents or odd characters (400) and stores nothing — the database would take it for the real one', async () => {
    for (const key of ['COMPANY_CORE_VALUES', 'Company_core_values', 'compäny_core_values', 'company_core_values ', 'SECRET.x', 'Secret.attendance_reader', 'a b', 'x%y']) {
      const r = await admin.call('PATCH', `/api/settings/${encodeURIComponent(key)}`, { value: ['Mine'] });
      expect([r.status, r.body.message], key).toEqual([400, 'That setting doesn’t exist.']);
    }
    expect((await db.select().from(systemSettings)).map(s => s.key)).toEqual([KEY]);
    await expectUntouched('after every refusal');
  });

  it('still saves ordinary settings, dots, digits and dashes included', async () => {
    for (const key of ['company_vision', 'some.new-setting_2']) expect((await admin.call('PATCH', `/api/settings/${key}`, { value: 'x' })).status, key).toBe(200);
  });
});

describe('Core values — start-up', () => {
  it('gives plain names their ids once: a second start changes nothing', async () => {
    await storeRaw(['Integrity', KINDNESS, ' Love ']);
    expect(await ensureCoreValueIds()).toBe(2);
    const first = await row();
    expect(first.value).toEqual([{ id: expect.any(String), name: 'Integrity' }, KINDNESS, { id: expect.any(String), name: 'Love' }]);
    expect(await ensureCoreValueIds(new Date('2027-01-01T00:00:00Z'))).toBe(0);
    expect(await row()).toEqual(first);
  });

  it('gives each name one id when two servers start at the same moment: the second finds nothing left to do', async () => {
    for (let round = 0; round < 5; round++) {
      await storeRaw(['Integrity', 'Kindness']);
      expect((await Promise.all([ensureCoreValueIds(), ensureCoreValueIds()])).sort(), `round ${round}`).toEqual([0, 2]);
    }
  });

  it('leaves alone a value that isn’t a list, and a school with none', async () => {
    for (const odd of [{ note: 'typed in by hand' }, 'Integrity', []]) {
      await storeRaw(odd);
      expect(await ensureCoreValueIds(), JSON.stringify(odd)).toBe(0);
      await expectUntouched(JSON.stringify(odd), odd);
    }
    await resetTables(systemSettings);
    expect(await ensureCoreValueIds()).toBe(0);
    expect(await row()).toBeUndefined();
  });
});
