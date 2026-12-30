import { describe, it, expect, beforeAll, beforeEach, afterAll } from 'vitest';
import { eq, inArray } from 'drizzle-orm';
import { randomUUID } from 'crypto';
import { db, pool } from '../../db/client.js';
import { authRoleModules, authRoles, authRoleViews, departments, positions, storedImages, systemSettings, teachers, userAuthRoles, users } from '../../db/schema.js';
import { APP_REQUEST_HEADER, APP_REQUEST_VALUE } from '../../services/session.service.js';
import { VISION_BANNER_KIND, VISION_BANNER_SETTING } from '../../services/visionBanner.service.js';
import { MAX_PHOTO_BYTES } from '../../services/storedImage.service.js';
import { resetTables } from './testDb.js';
import { signIn, startLiveServer, type Caller, type LiveServer } from './liveServer.js';
import { NB, NB_PASSWORD, nbRows } from '../fixtures/staffNotices.js';

// The vision banner photo on Our culture (Settings → Company; ADR 0077), over real HTTP: only whoever may change the vision
// (an admin) sets or removes it; everyone signed in loads the current one, by its id, and nothing else; one is kept at a
// time; removing it leaves the vision's words alone. Made-up people.

/** A real 1×1 PNG. */
const PNG = Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8BQDwAEhQGAhKmMIQAAAABJRU5ErkJggg==', 'base64');
const VISION = { text: 'Every child loved, every day.', zh: null };

let server: LiveServer;
const as = {} as Record<'admin' | 'pat' | 'anna', Caller>;

const putBanner = (who: Caller, data: Buffer, type: string, name = 'banner.png') => {
  const form = new FormData();
  form.append('photo', new Blob([data], { type }), name);
  return fetch(`${server.base}/api/settings/vision-banner`, { method: 'PUT', body: form, headers: { cookie: who.cookie!, [APP_REQUEST_HEADER]: APP_REQUEST_VALUE } });
};
const getBanner = (who: Caller, id: string) => fetch(`${server.base}/api/settings/vision-banner/${id}`, { headers: { cookie: who.cookie! } });
const bannerImages = async () => (await db.select({ id: storedImages.id }).from(storedImages).where(eq(storedImages.kind, VISION_BANNER_KIND))).map(r => r.id);
const setting = async (key: string) => (await db.select().from(systemSettings).where(eq(systemSettings.key, key)))[0]?.value;
async function upload(): Promise<string> {
  const res = await putBanner(as.admin, PNG, 'image/png');
  expect(res.status).toBe(200);
  return ((await res.json()) as { imageId: string }).imageId;
}

beforeAll(async () => {
  await resetTables(storedImages, userAuthRoles, users, teachers, positions, departments, authRoleViews, authRoleModules, authRoles);
  const rows = await nbRows();
  await db.insert(departments).values(rows.departments);
  await db.insert(positions).values(rows.positions);
  await db.insert(teachers).values(rows.teachers);
  await db.insert(users).values(rows.users);
  await db.insert(userAuthRoles).values(rows.userAuthRoles);
  await db.insert(authRoles).values(rows.authRoles);
  await db.insert(authRoleModules).values(rows.authRoleModules);
  await db.insert(authRoleViews).values(rows.authRoleViews);
  server = await startLiveServer();
  for (const who of ['admin', 'pat', 'anna'] as const) as[who] = await signIn(server.base, NB[who].email, NB_PASSWORD);
}, 120_000);
beforeEach(async () => {
  await resetTables(storedImages);
  await db.delete(systemSettings).where(inArray(systemSettings.key, [VISION_BANNER_SETTING, 'company_vision']));
});
afterAll(async () => {
  await db.delete(systemSettings).where(inArray(systemSettings.key, [VISION_BANNER_SETTING, 'company_vision']));
  await server?.close();
  await pool.end();
});

describe('Our culture — the vision banner photo (ADR 0077)', () => {
  it('lets only an admin set or remove the banner — not the Principal, not a teacher — and nothing is kept from a refused one', async () => {
    for (const who of ['pat', 'anna'] as const) {
      expect((await putBanner(as[who], PNG, 'image/png')).status, who).toBe(403);
      expect((await as[who].call('DELETE', '/api/settings/vision-banner')).status, who).toBe(403);
    }
    expect(await bannerImages()).toEqual([]);
    expect(await setting(VISION_BANNER_SETTING)).toBeUndefined();
    const id = await upload();
    expect((await as.pat.call('DELETE', '/api/settings/vision-banner')).status).toBe(403);
    expect(await bannerImages()).toEqual([id]);
  });

  it('takes only a JPG, PNG or WebP under 5 MB, saying why — an SVG or a bigger photo is refused and nothing changes', async () => {
    const svg = await putBanner(as.admin, Buffer.from('<svg xmlns="http://www.w3.org/2000/svg"/>'), 'image/svg+xml', 'banner.svg');
    expect(svg.status).toBe(400);
    expect(await svg.json()).toEqual({ message: 'Choose a photo (JPG, PNG or WebP)' });
    const big = await putBanner(as.admin, Buffer.alloc(MAX_PHOTO_BYTES + 1), 'image/png');
    expect(big.status).toBe(400);
    expect(await big.json()).toEqual({ message: 'The photo must be under 5 MB' });
    expect(await bannerImages()).toEqual([]);
    expect(await setting(VISION_BANNER_SETTING)).toBeUndefined();
  });

  it('shows the current banner to everyone signed in, for good in their browser, as the type it was saved as — never sniffed', async () => {
    const id = await upload();
    for (const who of ['anna', 'pat', 'admin'] as const) {
      const res = await getBanner(as[who], id);
      expect(res.status, who).toBe(200);
      expect(res.headers.get('content-type')).toBe('image/png');
      expect(res.headers.get('cache-control')).toBe('private, max-age=31536000, immutable');
      expect(res.headers.get('x-content-type-options')).toBe('nosniff');
      expect(Buffer.from(await res.arrayBuffer()).equals(PNG)).toBe(true);
    }
    expect((await fetch(`${server.base}/api/settings/vision-banner/${id}`)).status).toBe(401);
  });

  it('keeps one banner: a new photo replaces the old, whose address is then not found — and no other kind of image is touched', async () => {
    await db.insert(storedImages).values({ id: 'img-poster', kind: 'guide-poster', mimeType: 'image/png', data: PNG, createdAt: new Date() });
    const first = await upload();
    const second = await upload();
    expect(second).not.toBe(first);
    expect(await bannerImages()).toEqual([second]);
    expect(await setting(VISION_BANNER_SETTING)).toBe(second);
    expect((await getBanner(as.anna, first)).status).toBe(404);
    expect((await getBanner(as.anna, second)).status).toBe(200);
    expect(await db.select().from(storedImages).where(eq(storedImages.id, 'img-poster'))).toHaveLength(1);
  });

  it('answers only the current banner’s own id: another kind’s image, an unknown id, or the id with “.jpg” added are not found', async () => {
    const id = await upload();
    await db.insert(storedImages).values({ id: 'img-poster', kind: 'guide-poster', mimeType: 'image/png', data: PNG, createdAt: new Date() });
    for (const asked of ['img-poster', randomUUID(), `${id}.jpg`]) {
      const res = await getBanner(as.anna, asked);
      expect(res.status, asked).toBe(404);
      expect(await res.json()).toEqual({ message: 'Photo not found' });
    }
    // Even with the setting pointed at another kind's image, that image isn't served.
    await db.update(systemSettings).set({ value: 'img-poster' }).where(eq(systemSettings.key, VISION_BANNER_SETTING));
    expect((await getBanner(as.anna, 'img-poster')).status).toBe(404);
  });

  it('removes the banner — its address then not found, no banner image kept — and leaves the vision’s words as they were; removing again is fine', async () => {
    await db.insert(systemSettings).values({ id: randomUUID(), key: 'company_vision', value: VISION, updatedAt: new Date() });
    const id = await upload();
    expect((await as.admin.call('DELETE', '/api/settings/vision-banner')).status).toBe(200);
    expect((await getBanner(as.anna, id)).status).toBe(404);
    expect(await bannerImages()).toEqual([]);
    expect(await setting(VISION_BANNER_SETTING)).toBeUndefined();
    expect(await setting('company_vision')).toEqual(VISION);
    expect((await as.admin.call('DELETE', '/api/settings/vision-banner')).status).toBe(200);
  });

  it('can’t be set through the ordinary settings save — not even by an admin — so it never points at another image', async () => {
    const id = await upload();
    const res = await as.admin.call('PATCH', `/api/settings/${VISION_BANNER_SETTING}`, { value: 'img-poster' });
    expect(res).toMatchObject({ status: 409, body: { message: 'This page is out of date. Reload it and try again.' } });
    expect(await setting(VISION_BANNER_SETTING)).toBe(id);
  });

  it('still finds the banner when the database hands its id back as JSON text, quotes included, as MariaDB does', async () => {
    const id = await upload();
    // Stored so that the driver returns `"<id>"` — the text MariaDB returns for a JSON string column.
    await db.update(systemSettings).set({ value: JSON.stringify(id) }).where(eq(systemSettings.key, VISION_BANNER_SETTING));
    expect(await setting(VISION_BANNER_SETTING)).toBe(`"${id}"`);
    expect((await getBanner(as.anna, id)).status).toBe(200);
  });
});
