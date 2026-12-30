import fs from 'fs';
import path from 'path';
import { randomUUID } from 'crypto';
import multer from 'multer';
import type { NextFunction, Request, Response } from 'express';
import { eq } from 'drizzle-orm';
import { db } from '../db/client.js';
import { positions, storedImages } from '../db/schema.js';
// Not privateUploads' MB: it loads upload.routes, which loads this file — an import loop (uploadImports.test).
const MB = 1024 * 1024;

// Position badges live in the database (StoredImage), so a deploy that starts
// from a fresh folder can't lose them. Their URL keeps the old shape —
// /uploads/badges/<id>.<ext> — so nothing that shows a badge had to change.

export const BADGE_KIND = 'badge';
export const BADGE_URL_PREFIX = '/uploads/badges/';

/** The id in a stored file name: "<uuid>.png" → "<uuid>". */
export const idFromFileName = (name: string) => name.replace(/\.[a-z0-9]+$/i, '');

/** Keep an image; returns its id. */
export async function saveImage(kind: string, mimeType: string, data: Buffer): Promise<string> {
  const id = randomUUID();
  await db.insert(storedImages).values({ id, kind, mimeType, data, createdAt: new Date() });
  return id;
}

export async function findImage(kind: string, id: string): Promise<{ mimeType: string; data: Buffer } | null> {
  const [row] = await db.select({ kind: storedImages.kind, mimeType: storedImages.mimeType, data: storedImages.data }).from(storedImages).where(eq(storedImages.id, id));
  return row && row.kind === kind ? { mimeType: row.mimeType, data: Buffer.from(row.data) } : null;
}

/** A photo kept here (profile photo, vision banner — ADR 0077): JPG, PNG or WebP, at most 5 MB. No SVG. */
export const MAX_PHOTO_BYTES = 5 * MB;
export const ALLOWED_PHOTO_MIME = new Set(['image/jpeg', 'image/png', 'image/webp']);

const upload = multer({
  storage: multer.memoryStorage(),
  limits: { fileSize: MAX_PHOTO_BYTES, files: 1 },
  fileFilter: (_req, file, cb) => {
    if (!ALLOWED_PHOTO_MIME.has(file.mimetype)) { cb(new Error('Choose a photo (JPG, PNG or WebP)')); return; }
    cb(null, true);
  },
});

/** One photo under "photo", read into memory (it goes into the database) — the one copy for every stored photo. */
export function photoUpload(req: Request, res: Response, next: NextFunction): void {
  upload.single('photo')(req, res, err => {
    if (!err) { next(); return; }
    const code = err instanceof multer.MulterError ? err.code : null;
    res.status(400).json({
      message: code === 'LIMIT_FILE_SIZE' ? `The photo must be under ${MAX_PHOTO_BYTES / MB} MB`
        : code ? 'Choose one photo'
        : err instanceof Error ? err.message : 'Upload failed',
    });
  });
}

const MIME_BY_EXT: Record<string, string> = { '.png': 'image/png', '.jpg': 'image/jpeg', '.jpeg': 'image/jpeg', '.webp': 'image/webp', '.svg': 'image/svg+xml' };

/**
 * Badges uploaded before they lived in the database: copy each one a position
 * still uses from the badges folder into StoredImage (same id, so its URL
 * keeps working). Harmless to rerun. Returns how many were copied.
 */
export async function copyBadgeFilesIntoDb(badgesDir: string): Promise<number> {
  const rows = await db.select({ badgeUrl: positions.badgeUrl }).from(positions);
  let copied = 0;
  for (const { badgeUrl } of rows) {
    if (!badgeUrl?.startsWith(BADGE_URL_PREFIX)) continue;
    const file = path.basename(badgeUrl);
    const id = idFromFileName(file);
    const mimeType = MIME_BY_EXT[path.extname(file).toLowerCase()];
    const onDisk = path.join(badgesDir, file);
    if (!mimeType || !fs.existsSync(onDisk)) continue;
    const [already] = await db.select({ id: storedImages.id }).from(storedImages).where(eq(storedImages.id, id));
    if (already) continue;
    await db.insert(storedImages).values({ id, kind: BADGE_KIND, mimeType, data: fs.readFileSync(onDisk), createdAt: new Date() });
    copied++;
  }
  return copied;
}
