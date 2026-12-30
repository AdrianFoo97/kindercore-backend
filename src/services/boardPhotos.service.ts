import { and, eq, inArray, isNotNull } from 'drizzle-orm';
import { db } from '../db/client.js';
import { teachers, users } from '../db/schema.js';
import { PROFILE_PHOTO_KIND } from './profilePhoto.service.js';
import type { StandingsResponse } from './pointsStandings.service.js';
import type { BoardRow, Standings } from './pointsStandings.logic.js';
import { boardPhotoUrl } from './boardPhotoLink.logic.js';
import { isCurrentStaff } from './staffAccess.service.js';
import { ALLOWED_PHOTO_MIME, findImage } from './storedImage.service.js';

// Profile photos on the Leaderboard and Nominate (BR-PTS-57, 58, 60, 346; ADR 0038, 0074). The response that shows a person
// decides whose photo may be loaded: each person it shows comes with a link signed for the one looking, and the photo
// route serves nothing without it.

/** `id` changes with every upload, so the browser keeps a photo by it; `url` is the link for this viewer. */
export interface BoardPhoto { id: string; url: string }
type WithPhoto<T> = T & { photo: BoardPhoto | null };
export interface StandingsWithPhotos extends Omit<StandingsResponse, 'rows' | 'me' | 'climbers'> {
  rows: WithPhoto<BoardRow>[];
  me: WithPhoto<BoardRow> | null;
  climbers: WithPhoto<Standings['climbers'][number]>[];
}

/** Each person's photo now — nobody without one, and nobody who isn't current staff: left, or their record removed (BR-PTS-60; ADR 0074). */
async function currentPhotoIds(teacherIds: string[], now: Date): Promise<Map<string, string>> {
  if (teacherIds.length === 0) return new Map();
  const found = await db.select({
    teacherId: teachers.id, photoId: users.photoImageId, isActive: teachers.isActive, resignedAt: teachers.resignedAt,
  })
    .from(teachers).innerJoin(users, eq(users.teacherId, teachers.id))
    .where(and(inArray(teachers.id, teacherIds), isNotNull(users.photoImageId)));
  const byTeacher = new Map<string, string>();
  for (const r of found) {
    if (r.photoId && isCurrentStaff(r, now)) byTeacher.set(r.teacherId, r.photoId);
  }
  return byTeacher;
}

/** Adds to each person their photo link for the account looking — one copy of "whose photo, which version, which link". */
async function photoAdder(teacherIds: string[], viewerUserId: string, now: Date) {
  const photoIds = await currentPhotoIds([...new Set(teacherIds)], now);
  return <T extends { teacherId: string }>(p: T): WithPhoto<T> => {
    const id = photoIds.get(p.teacherId);
    return { ...p, photo: id ? { id, url: boardPhotoUrl(viewerUserId, p.teacherId, id, now) } : null };
  };
}

/** The board with a photo link for each person it shows, for the account looking. */
export async function withBoardPhotos(board: StandingsResponse, viewerUserId: string, now = new Date()): Promise<StandingsWithPhotos> {
  const shown = [...board.rows, ...(board.me ? [board.me] : []), ...board.climbers].map(p => p.teacherId);
  const add = await photoAdder(shown, viewerUserId, now);
  return { ...board, rows: board.rows.map(add), me: board.me && add(board.me), climbers: board.climbers.map(add) };
}

/** The colleagues Nominate shows, each with their photo link for the account looking (ADR 0074). Who is passed is the
 *  caller's rule (BR-PTS-346): every one of them gets their photo, or null when they have none. */
export async function withColleaguePhotos<T extends { teacherId: string }>(colleagues: T[], viewerUserId: string, now = new Date()): Promise<WithPhoto<T>[]> {
  const add = await photoAdder(colleagues.map(c => c.teacherId), viewerUserId, now);
  return colleagues.map(add);
}

/** The photo itself — null once it has been changed or removed, or the person is no longer current staff. */
export async function boardPhoto(teacherId: string, photoId: string, now = new Date()): Promise<{ mimeType: string; data: Buffer } | null> {
  if ((await currentPhotoIds([teacherId], now)).get(teacherId) !== photoId) return null;
  const image = await findImage(PROFILE_PHOTO_KIND, photoId);
  return image && ALLOWED_PHOTO_MIME.has(image.mimeType) ? image : null;
}
