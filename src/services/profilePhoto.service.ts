import { and, eq } from 'drizzle-orm';
import { db } from '../db/client.js';
import { storedImages, users } from '../db/schema.js';
import { findImage, saveImage } from './storedImage.service.js';

// A person's own profile photo (My Profile). Kept in the database
// (StoredImage, kind 'profile') like badges, so a redeploy can't lose it.
// Each person sets or removes only their own; the app shrinks it first.

// The upload itself (limits, types) is storedImage.service's photoUpload, shared with the vision banner (ADR 0077).
export const PROFILE_PHOTO_KIND = 'profile';

async function currentPhotoId(userId: string): Promise<string | null> {
  const [row] = await db.select({ photoImageId: users.photoImageId }).from(users).where(eq(users.id, userId));
  return row?.photoImageId ?? null;
}

const dropImage = (id: string | null) => (id ? db.delete(storedImages).where(and(eq(storedImages.id, id), eq(storedImages.kind, PROFILE_PHOTO_KIND))) : null);

/** Set this person's photo (the old one is removed). */
export async function setProfilePhoto(userId: string, mimeType: string, data: Buffer): Promise<void> {
  const before = await currentPhotoId(userId);
  const id = await saveImage(PROFILE_PHOTO_KIND, mimeType, data);
  await db.update(users).set({ photoImageId: id }).where(eq(users.id, userId));
  await dropImage(before);
}

export async function removeProfilePhoto(userId: string): Promise<void> {
  const before = await currentPhotoId(userId);
  if (!before) return;
  await db.update(users).set({ photoImageId: null }).where(eq(users.id, userId));
  await dropImage(before);
}

export async function profilePhoto(userId: string): Promise<{ mimeType: string; data: Buffer } | null> {
  const id = await currentPhotoId(userId);
  return id ? findImage(PROFILE_PHOTO_KIND, id) : null;
}
