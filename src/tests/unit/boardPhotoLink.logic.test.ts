import { describe, it, expect } from 'vitest';
import { boardPhotoLinkIsValid, boardPhotoUrl } from '../../services/boardPhotoLink.logic.js';
import { linkKey, signLink } from '../../services/signedLink.logic.js';

// The link to one person's photo on the Leaderboard (boardPhotoLink.logic.ts; BR-PTS-58, ADR 0038): made for one signed-in
// account, one person and one version of their photo, good until the end of the next whole hour. The HMAC underneath is
// tested in signedLink.logic; over real HTTP (who gets a link, the photo itself): hr.boardPhotos.

const VIEWER = 'u-ann';
const NOON = new Date('2026-12-15T04:00:00Z');
const after = (minutes: number, seconds = 0) => new Date(NOON.getTime() + (minutes * 60 + seconds) * 1000);
/** The link's parts, as the route reads them. */
const partsOf = (url: string) => {
  const [teacherId, photoId, exp, sig] = url.replace('/api/points/board-photos/', '').split('/');
  return { teacherId, photoId, exp, sig };
};
const url = (now = NOON) => boardPhotoUrl(VIEWER, 't-ben', 'photo-1', now);

describe('The link to a photo on the Leaderboard', () => {
  it('names the person and the photo, and has no file ending, so the website’s CDN never answers it itself', () => {
    expect(url()).toMatch(/^\/api\/points\/board-photos\/t-ben\/photo-1\/\d+\/[0-9a-f]{64}$/);
  });

  it('works for 2 hours when made on the hour and for just over 1 hour when made at its last second — never less than 60 or more than 120 minutes', () => {
    for (const [madeAt, minutes] of [[after(0), 120], [after(30), 90], [after(59, 59), 60]] as const) {
      const p = partsOf(url(madeAt));
      expect(Number(p.exp), String(minutes)).toBe(after(120).getTime() / 1000);
      expect(boardPhotoLinkIsValid(VIEWER, p, after(119, 59)), `${minutes}: last second`).toBe(true);
      expect(boardPhotoLinkIsValid(VIEWER, p, after(120)), `${minutes}: the hour itself`).toBe(false);
    }
  });

  it('is the same link all through a clock hour, and a new one in the next', () => {
    expect(url(after(59, 59))).toBe(url(after(0)));
    expect(url(after(60))).not.toBe(url(after(0)));
  });

  it('is refused for another account, another person, another photo or a longer life', () => {
    const p = partsOf(url());
    expect(boardPhotoLinkIsValid(VIEWER, p, NOON)).toBe(true);
    expect(boardPhotoLinkIsValid('u-ben', p, NOON)).toBe(false);
    expect(boardPhotoLinkIsValid(VIEWER, { ...p, teacherId: 't-cal' }, NOON)).toBe(false);
    expect(boardPhotoLinkIsValid(VIEWER, { ...p, photoId: 'photo-2' }, NOON)).toBe(false);
    expect(boardPhotoLinkIsValid(VIEWER, { ...p, exp: String(Number(p.exp) + 3600) }, NOON)).toBe(false);
  });

  it('is refused when it was signed for something else, such as the door reader’s greeting', () => {
    const p = partsOf(url());
    const forGreeting = signLink('speech', `${VIEWER}/t-ben/photo-1`, Number(p.exp), linkKey());
    expect(boardPhotoLinkIsValid(VIEWER, { ...p, sig: forGreeting }, NOON)).toBe(false);
  });

  it('is refused, never a crash, when its expiry or signature is nonsense', () => {
    const p = partsOf(url());
    for (const bad of [{ exp: 'probe-id' }, { exp: '' }, { exp: '-1' }, { sig: 'probe-id' }, { sig: '' }, { sig: 'z'.repeat(64) }]) {
      expect(boardPhotoLinkIsValid(VIEWER, { ...p, ...bad }, NOON), JSON.stringify(bad)).toBe(false);
    }
  });
});
