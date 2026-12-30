import { randomUUID } from 'crypto';
import { eq, inArray } from 'drizzle-orm';
import { db } from '../db/client.js';
import { fromJsonColumn } from '../db/jsonColumn.js';
import { storedImages, systemSettings } from '../db/schema.js';
import { findImage } from './storedImage.service.js';

// The vision banner photo on the Our culture page (Settings → Company; ADR 0077). One StoredImage of its own kind; the
// setting holds its id, which is also its version (a new photo, a new id). Only these functions write the setting — the
// generic PATCH refuses it — so it can never point at another kind's image.

export const VISION_BANNER_KIND = 'vision-banner';
export const VISION_BANNER_SETTING = 'company_vision_banner';

/** The current banner's id, or null when there is no photo. */
async function currentBannerId(): Promise<string | null> {
  const [row] = await db.select({ value: systemSettings.value }).from(systemSettings).where(eq(systemSettings.key, VISION_BANNER_SETTING));
  // MariaDB (test, production) hands the JSON column back as its text, quotes included.
  const v = fromJsonColumn(row?.value);
  return typeof v === 'string' && v ? v : null;
}

/**
 * Every banner image kept now — a peek on `db`, outside the transaction, so the delete inside locks only these rows by
 * their id, never every StoredImage row a `kind` scan would.
 */
async function bannerImageIds(): Promise<string[]> {
  return (await db.select({ id: storedImages.id }).from(storedImages).where(eq(storedImages.kind, VISION_BANNER_KIND))).map(r => r.id);
}

/**
 * Keep a new banner: in one transaction, save the image, point the setting at it and delete the banner images there were
 * before — so at most one is kept, and an orphan from an earlier failure goes too. Returns its id.
 */
export async function setVisionBanner(mimeType: string, data: Buffer): Promise<string> {
  const id = randomUUID();
  const now = new Date();
  const before = await bannerImageIds();
  await db.transaction(async tx => {
    await tx.insert(storedImages).values({ id, kind: VISION_BANNER_KIND, mimeType, data, createdAt: now });
    await tx.insert(systemSettings).values({ id: randomUUID(), key: VISION_BANNER_SETTING, value: id, updatedAt: now })
      .onDuplicateKeyUpdate({ set: { value: id, updatedAt: now } });
    if (before.length) await tx.delete(storedImages).where(inArray(storedImages.id, before));
  });
  return id;
}

/** Remove the banner: the setting and the banner images there are. Nothing to remove is fine. */
export async function removeVisionBanner(): Promise<void> {
  const before = await bannerImageIds();
  await db.transaction(async tx => {
    await tx.delete(systemSettings).where(eq(systemSettings.key, VISION_BANNER_SETTING));
    if (before.length) await tx.delete(storedImages).where(inArray(storedImages.id, before));
  });
}

/** The banner's bytes — only for the current id, and only a banner image (an old version or another kind's id: null). */
export async function currentVisionBanner(imageId: string): Promise<{ mimeType: string; data: Buffer } | null> {
  if (imageId !== (await currentBannerId())) return null;
  return findImage(VISION_BANNER_KIND, imageId);
}
