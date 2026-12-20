import { linkIsValid, linkKey, signLink } from './signedLink.logic.js';

// The link to one person's photo on the Leaderboard (BR-PTS-58; ADR 0038). Kept apart from boardPhotos.service so the
// route's gate can check a link without loading the upload code, which loads the gates (an import cycle).

const PURPOSE = 'board-photo';
const HOUR = 3600;

/** Bound to the signed-in account looking, so a copied link is refused for anyone else. */
const linkId = (viewerUserId: string, teacherId: string, photoId: string) => `${viewerUserId}/${teacherId}/${photoId}`;

/** Good until the end of the next whole hour (60 to 120 minutes), and the same within an hour. No file extension (the CDN rule). */
export function boardPhotoUrl(viewerUserId: string, teacherId: string, photoId: string, now: Date): string {
  const exp = (Math.floor(now.getTime() / 1000 / HOUR) + 2) * HOUR;
  return `/api/points/board-photos/${teacherId}/${photoId}/${exp}/${signLink(PURPOSE, linkId(viewerUserId, teacherId, photoId), exp, linkKey())}`;
}

export const boardPhotoLinkIsValid = (
  viewerUserId: string, p: { teacherId: string; photoId: string; exp: string; sig: string }, now = new Date(),
): boolean => linkIsValid(PURPOSE, linkId(viewerUserId, p.teacherId, p.photoId), p.exp, p.sig, Math.floor(now.getTime() / 1000), linkKey());
