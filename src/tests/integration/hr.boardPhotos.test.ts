import { describe, it, expect, vi, beforeAll, afterAll } from 'vitest';
import { eq } from 'drizzle-orm';
import { db, pool } from '../../db/client.js';
import { departments, pointsTransactions, positions, storedImages, teachers, userAuthRoles, users } from '../../db/schema.js';
import { APP_REQUEST_HEADER, APP_REQUEST_VALUE } from '../../services/session.service.js';
import { resetTables } from './testDb.js';
import { signIn, startLiveServer, type Caller, type LiveServer } from './liveServer.js';
import { PASSWORD, activeUser } from '../fixtures/users.js';

// Profile photos on the Leaderboard, over real HTTP and the real login (points-rewards.md BR-PTS-57, 58, 60; AC-PTS-53, 55;
// ADR 0038). The board gives each person it shows a link signed for the account looking; the photo loads only by it. The
// clock is faked (dates only), and Ann signs in again when it moves. The link's own rules: boardPhotoLink.logic.
//
// December's points, and who has a photo:
//   Ann 50 (photo) · Ben 40 (photo) · Cal 30 (none) · Lea 20 (photo; her last working day is 10 December) · Eve 20 (photo) — tied 4th with Lea, as in November
//   Lou 5 (photo) — 1 on 2 December and 4 on 14 December: 7th at the end of last week (Sunday 13th), 6th now — up one
//     place this week, the one climber shown (off the list) (ADR 0082); and 1st on All time
//   Zed 2 (photo) — 7th on This month, 6th on All time: never shown to anyone else
//   Lee Lead (Team Lead, above Ann) and Ada (admin): off the board.

const NOW = new Date('2026-01-01T00:00:00Z');
const malaysia = (day: string, time: string) => new Date(`2026-12-${day}T${time}+08:00`);
const START = malaysia('15', '12:10:00');
const REFUSED = { message: 'This link has expired or isn’t valid.' };
const NO_PHOTO = { message: 'No photo' };
/** A real 1×1 PNG, for a photo changed through My Profile. */
const PNG = Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8BQDwAEhQGAhKmMIQAAAABJRU5ErkJggg==', 'base64');

const WHO = ['ann', 'ben', 'eve', 'zed', 'lead', 'ada'] as const;
const WITH_PHOTO = ['ann', 'ben', 'lea', 'eve', 'lou', 'zed'];
const as = {} as Record<(typeof WHO)[number], Caller>;
let server: LiveServer;

const signInAs = (who: string) => signIn(server.base, `${who}@kindertech.test`, PASSWORD);
/** Moves the clock and signs Ann in under it. Put the clock back to START afterwards. */
async function annAt(time: Date): Promise<Caller> {
  vi.setSystemTime(time);
  return signInAs('ann');
}

beforeAll(async () => {
  vi.useFakeTimers({ toFake: ['Date'] });
  vi.setSystemTime(START);
  await resetTables(pointsTransactions, storedImages, userAuthRoles, users, teachers, positions, departments);
  const teacher = (who: string, name: string, extra: Partial<typeof teachers.$inferInsert> = {}) =>
    ({ id: `t-${who}`, name, color: '#7c3aed', createdAt: NOW, updatedAt: NOW, ...extra });
  await db.insert(teachers).values([
    teacher('lead', 'Lee Lead', { onLeaderboard: false }), teacher('ann', 'Ann Tan', { reportsToTeacherId: 't-lead' }), teacher('ben', 'Ben Lim'),
    teacher('cal', 'Cal Ng'), teacher('lea', 'Lea Leaver', { resignedAt: new Date('2026-12-10T00:00:00Z') }), teacher('eve', 'Eve Ho'),
    teacher('lou', 'Lou Low'), teacher('zed', 'Zed Zain'),
  ]);
  let n = 0;
  const grant = (who: string, date: string, delta: number) =>
    ({ id: `tx-${++n}`, teacherId: `t-${who}`, kind: 'earned' as const, label: 'Grant', delta, balanceAfter: 0, date, createdAt: NOW });
  await db.insert(pointsTransactions).values([
    ...Object.entries({ ann: 50, ben: 40, cal: 30, lea: 20, eve: 20, lou: 1, zed: 2 }).map(([who, pts]) => grant(who, '2026-12-02', pts)),
    grant('lou', '2026-12-14', 4),
    ...Object.entries({ ann: 50, ben: 40, cal: 30, lea: 20, eve: 20, zed: 10, lou: 1 }).map(([who, pts]) => grant(who, '2026-11-02', pts)),
    grant('lou', '2026-10-02', 100),
  ]);
  await db.insert(storedImages).values(WITH_PHOTO.map(who =>
    ({ id: `photo-${who}`, kind: 'profile', mimeType: 'image/jpeg', data: Buffer.from(`jpeg of ${who}`), createdAt: NOW })));
  const account = (who: string, extra: Partial<typeof users.$inferInsert> = {}) => activeUser({
    id: `u-${who}`, email: `${who}@kindertech.test`, role: 'USER', teacherId: `t-${who}`, photoImageId: WITH_PHOTO.includes(who) ? `photo-${who}` : null, ...extra,
  });
  await db.insert(users).values(await Promise.all([
    ...['ann', 'ben', 'cal', 'lea', 'eve', 'lou', 'zed'].map(who => account(who)),
    account('lead', { authRoleId: 'builtin:TEAM_LEAD' }), account('ada', { role: 'ADMIN', teacherId: null }),
  ]));
  server = await startLiveServer();
  for (const who of WHO) as[who] = await signInAs(who);
}, 120_000);
afterAll(async () => { vi.useRealTimers(); await server?.close(); await pool.end(); });

interface Shown { teacherId: string; photo: { id: string; url: string } | null }
interface Board { rows: Shown[]; me: Shown | null; climbers: Shown[] }
async function boardOf(who: Caller, teacherId: string, period = 'current'): Promise<Board> {
  const r = await who.call('GET', `/api/teachers/${teacherId}/points/standings?period=${period}`);
  expect(r.status).toBe(200);
  return r.body as Board;
}
/** The link this person's board gives for `teacherId`'s photo. */
async function linkTo(teacherId: string, who = as.ann, boardOwner = 't-ann'): Promise<string> {
  const { rows } = await boardOf(who, boardOwner);
  return rows.find(r => r.teacherId === teacherId)!.photo!.url;
}
const photoIds = (shown: Shown[]) => shown.map(s => [s.teacherId, s.photo?.id ?? null]);
/** A photo asked for as the browser does, with its session. */
const load = (url: string, who: Caller | null, headers: Record<string, string> = {}) =>
  fetch(`${server.base}${url}`, { headers: { ...(who ? { cookie: who.cookie! } : {}), ...headers } });
const answer = async (url: string, who: Caller) => { const r = await load(url, who); return { status: r.status, body: await r.json() as unknown }; };
/** "Only if it changed since this version". Node's fetch would otherwise add `no-cache`, which a browser doesn't here. */
const ifChangedFrom = (photoId: string) => ({ 'if-none-match': `"${photoId}"`, 'cache-control': 'max-age=0' });

describe('Leaderboard photos — whose photo the board gives', () => {
  it('gives each person shown — the list, the climbers and your own place, on both periods — their photo, and null without one (AC-PTS-53)', async () => {
    const month = await boardOf(as.ann, 't-ann');
    // Only 1st to 4th are listed (user, 2026-12-24): Eve and Lea share 4th.
    expect(photoIds(month.rows)).toEqual([['t-ann', 'photo-ann'], ['t-ben', 'photo-ben'], ['t-cal', null], ['t-eve', 'photo-eve'], ['t-lea', null]]);
    expect(photoIds(month.climbers)).toEqual([['t-lou', 'photo-lou']]);
    const all = await boardOf(as.ann, 't-ann', 'all');
    expect(photoIds(all.rows)).toEqual([['t-lou', 'photo-lou'], ['t-ann', 'photo-ann'], ['t-ben', 'photo-ben'], ['t-cal', null]]);
    for (const period of ['current', 'all']) expect((await boardOf(as.zed, 't-zed', period)).me, period).toMatchObject({ teacherId: 't-zed', photo: { id: 'photo-zed' } });
  });

  it('loads the right person’s photo by each link, kept privately by the browser and never guessed as another type', async () => {
    const { rows, climbers } = await boardOf(as.ann, 't-ann');
    for (const { teacherId, photo } of [...rows, ...climbers].filter(s => s.photo)) {
      const r = await load(photo!.url, as.ann);
      expect(r.status, teacherId).toBe(200);
      expect(await r.text()).toBe(`jpeg of ${teacherId.slice(2)}`);
      expect(['content-type', 'cache-control', 'etag', 'x-content-type-options'].map(h => r.headers.get(h)))
        .toEqual(['image/jpeg', 'private, no-cache', `"${photo!.id}"`, 'nosniff']);
    }
  });

  it('never mentions the photo of someone the board doesn’t show, and refuses a made-up or borrowed link to it (AC-PTS-53)', async () => {
    for (const period of ['current', 'all']) expect(JSON.stringify(await boardOf(as.ann, 't-ann', period)), period).not.toContain('zed');
    const [, , , , teacherId, photoId, exp, sig] = (await linkTo('t-ben')).split('/');
    expect([teacherId, photoId]).toEqual(['t-ben', 'photo-ben']);
    for (const url of [`t-zed/photo-zed/${exp}/${sig}`, `t-zed/photo-zed/${exp}/${'0'.repeat(64)}`, 't-zed/photo-zed/1/x']) {
      expect(await answer(`/api/points/board-photos/${url}`, as.ann), url).toEqual({ status: 403, body: REFUSED });
    }
  });
});

describe('Leaderboard photos — a link works only for the account it was given to', () => {
  it('refuses Ann’s link to a colleague, the person in the photo, her Team Lead, an admin, and someone not signed in', async () => {
    const url = await linkTo('t-ben');
    expect((await load(url, as.ann)).status).toBe(200);
    for (const who of ['ben', 'eve', 'lead', 'ada'] as const) expect(await answer(url, as[who]), who).toEqual({ status: 403, body: REFUSED });
    expect((await load(url, null)).status).toBe(401);
  });

  it('signs a Team Lead’s view of Ann’s board for the Team Lead, not for Ann', async () => {
    const url = await linkTo('t-ben', as.lead);
    expect((await load(url, as.lead)).status).toBe(200);
    expect(await answer(url, as.ann)).toEqual({ status: 403, body: REFUSED });
  });

  it('refuses a link changed in any part — the person, the photo, the expiry or the signature', async () => {
    const url = await linkTo('t-ben');
    const [teacherId, photoId, exp, sig] = url.split('/').slice(4);
    const changed = {
      person: ['t-eve', photoId, exp, sig], photo: [teacherId, 'photo-eve', exp, sig], expiry: [teacherId, photoId, String(Number(exp) + 3600), sig],
      signature: [teacherId, photoId, exp, `${sig.slice(0, 63)}${sig.endsWith('0') ? '1' : '0'}`],
    };
    for (const [part, parts] of Object.entries(changed)) {
      expect(await answer(`/api/points/board-photos/${parts.join('/')}`, as.ann), part).toEqual({ status: 403, body: REFUSED });
    }
  });
});

describe('Leaderboard photos — how long a link works', () => {
  it('gives the same link all through an hour, which works until the end of the next hour and is refused from then on', async () => {
    const url = await linkTo('t-ben');
    try {
      expect(await linkTo('t-ben', await annAt(malaysia('15', '12:59:59')))).toBe(url);
      let ann = await annAt(malaysia('15', '13:59:59'));
      expect((await load(url, ann)).status).toBe(200);
      expect(await linkTo('t-ben', ann)).not.toBe(url);
      ann = await annAt(malaysia('15', '14:00:00'));
      expect(await answer(url, ann)).toEqual({ status: 403, body: REFUSED });
      // Not even "unchanged" for a browser that still holds the photo.
      expect((await load(url, ann, ifChangedFrom('photo-ben'))).status).toBe(403);
    } finally {
      vi.setSystemTime(START);
    }
  });
});

describe('Leaderboard photos — only the photo someone has now', () => {
  it('shows Lea’s photo on her last working day, and from midnight in Malaysia her initial: no link, and the old link finds nothing (AC-PTS-55)', async () => {
    try {
      let ann = await annAt(malaysia('10', '23:59:00'));
      const url = await linkTo('t-lea', ann);
      expect((await load(url, ann)).status).toBe(200);
      ann = await annAt(malaysia('11', '00:00:00'));
      const { rows } = await boardOf(ann, 't-ann');
      expect(rows.find(r => r.teacherId === 't-lea')).toMatchObject({ rank: 4, photo: null }); // still in the top 4
      expect(await answer(url, ann)).toEqual({ status: 404, body: NO_PHOTO });
      expect((await load(url, ann, ifChangedFrom('photo-lea'))).status).toBe(404);
    } finally {
      vi.setSystemTime(START);
    }
  });

  it('answers “unchanged” (304) only for the photo someone has now — a replaced or removed one is not found, and the board moves to the new one', async () => {
    const first = await linkTo('t-eve');
    const same = await load(first, as.ann, ifChangedFrom('photo-eve'));
    expect([same.status, await same.text()]).toEqual([304, '']);
    expect((await load(first, as.ann, ifChangedFrom('an-older-photo'))).status).toBe(200);
    try {
      // The check is whose photo it is now, not just that the picture has been deleted: here the old one is still stored.
      await db.update(users).set({ photoImageId: 'photo-lou' }).where(eq(users.id, 'u-eve'));
      expect(await answer(first, as.ann)).toEqual({ status: 404, body: NO_PHOTO });
      await db.update(users).set({ photoImageId: 'photo-eve' }).where(eq(users.id, 'u-eve'));

      const form = new FormData();
      form.append('photo', new Blob([PNG], { type: 'image/png' }), 'me.png');
      const put = await fetch(`${server.base}/api/auth/me/photo`, { method: 'PUT', body: form, headers: { cookie: as.eve.cookie!, [APP_REQUEST_HEADER]: APP_REQUEST_VALUE } });
      expect(put.status).toBe(200);
      expect(await answer(first, as.ann)).toEqual({ status: 404, body: NO_PHOTO });
      expect((await load(first, as.ann, ifChangedFrom('photo-eve'))).status).toBe(404);

      const second = await linkTo('t-eve');
      expect(second).not.toBe(first);
      const changed = await load(second, as.ann);
      expect([changed.status, changed.headers.get('content-type')]).toEqual([200, 'image/png']);
      expect(Buffer.from(await changed.arrayBuffer()).equals(PNG)).toBe(true);

      expect((await as.eve.call('DELETE', '/api/auth/me/photo')).status).toBe(200);
      expect(await answer(second, as.ann)).toEqual({ status: 404, body: NO_PHOTO });
      expect((await boardOf(as.ann, 't-ann')).rows.find(r => r.teacherId === 't-eve')!.photo).toBeNull();
    } finally {
      await db.insert(storedImages).values({ id: 'photo-eve', kind: 'profile', mimeType: 'image/jpeg', data: Buffer.from('jpeg of eve'), createdAt: NOW }).onDuplicateKeyUpdate({ set: { kind: 'profile' } });
      await db.update(users).set({ photoImageId: 'photo-eve' }).where(eq(users.id, 'u-eve'));
    }
  });

  it('sends only a real profile photo — never another kind of stored picture, or a type that can carry code (SVG)', async () => {
    const url = await linkTo('t-ben');
    const ben = eq(storedImages.id, 'photo-ben');
    try {
      await db.update(storedImages).set({ kind: 'badge' }).where(ben);
      expect(await answer(url, as.ann)).toEqual({ status: 404, body: NO_PHOTO });
      await db.update(storedImages).set({ kind: 'profile', mimeType: 'image/svg+xml' }).where(ben);
      expect(await answer(url, as.ann)).toEqual({ status: 404, body: NO_PHOTO });
    } finally {
      await db.update(storedImages).set({ kind: 'profile', mimeType: 'image/jpeg' }).where(ben);
    }
    expect((await load(url, as.ann)).status).toBe(200);
  });
});
