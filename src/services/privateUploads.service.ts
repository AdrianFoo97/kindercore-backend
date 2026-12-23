import fs from 'fs';
import path from 'path';
import { randomUUID } from 'crypto';
import multer from 'multer';
import type { NextFunction, Request, Response } from 'express';
import { PRIVATE_UPLOAD_ROOT } from '../routes/upload.routes.js';

// Shared plumbing for photos / videos kept in the PRIVATE upload root (never
// the public /uploads mount) and served only through authenticated
// endpoints — facility issue attachments, purchase receipts.

export const MB = 1024 * 1024;

const EXT_BY_MIME: Record<string, string> = {
  'image/jpeg': '.jpg', 'image/png': '.png', 'image/webp': '.webp', 'image/gif': '.gif',
  'video/mp4': '.mp4', 'video/quicktime': '.mov', 'video/webm': '.webm',
  'application/pdf': '.pdf',
};

/** Each upload says which kinds it takes (privateUpload `kinds`) — a PDF only where it's asked for (staff notices). */
export type AttachmentKind = 'image' | 'video' | 'pdf';

export interface StoredAttachment {
  /** Stored file name (uuid + extension) — also its id in the download URL. */
  id: string;
  kind: AttachmentKind;
  mime: string;
  size: number;
  /** The name it had on the sender's phone, for display only. */
  name: string;
}

/** 'image' / 'video' / 'pdf' for a type we accept, otherwise null. */
export function attachmentKind(mime: string): AttachmentKind | null {
  if (!(mime in EXT_BY_MIME)) return null;
  return mime === 'application/pdf' ? 'pdf' : mime.startsWith('video/') ? 'video' : 'image';
}

/**
 * A stored file name without its extension ('abc.jpg' → 'abc'). The app asks for files without it — a CDN answers
 * addresses ending in .jpg/.png/.pdf itself, breaking the signed-in request. The one copy.
 */
export const fileStem = (name: string) => name.replace(/\.[a-z0-9]+$/i, '');

/** A form sent as multipart (a `data` JSON field plus files) or plain JSON: the JSON either way; null when `data` isn't JSON. */
export function formData(req: Request): unknown {
  if (typeof req.body?.data !== 'string') return req.body;
  try { return JSON.parse(req.body.data); } catch { return null; }
}

/** The files multer saved for this request (none for plain JSON). */
export const filesOf = (req: Request): Express.Multer.File[] => (req.files as Express.Multer.File[] | undefined) ?? [];

/**
 * Runs a save; the uploaded files are thrown away unless it saved — refused (`status` other than 'ok') or failed with an
 * error. So nothing is ever kept with part of its files (ADR 0054: all or nothing).
 */
export async function keepFilesOnlyIfSaved<T extends { status: string }>(files: { path: string }[], save: () => Promise<T>): Promise<T> {
  try {
    const r = await save();
    if (r.status !== 'ok') discardUploads(files);
    return r;
  } catch (e) { discardUploads(files); throw e; }
}

/** Deletes uploaded files that won't be kept (the request was refused). */
export function discardUploads(files: { path: string }[]): void {
  for (const f of files) fs.rm(f.path, { force: true }, () => { /* best effort */ });
}

export function toAttachment(f: Express.Multer.File): StoredAttachment {
  return {
    id: f.filename,
    kind: attachmentKind(f.mimetype) ?? 'image',
    mime: f.mimetype,
    size: f.size,
    name: f.originalname.slice(0, 120),
  };
}

/** Shown when a stored file's record exists but the file itself is gone (e.g. storage that didn't survive a redeploy). */
export const FILE_MISSING_MESSAGE = 'This file is no longer on the server.';

/**
 * Sends one private file. If the record points at a file that isn't on disk,
 * answers 404 with a clear reason and logs where it looked — so a missing
 * upload folder on a server shows up in its logs instead of as a broken image.
 */
export function sendPrivateFile(res: Response, dir: string, fileId: string, mime: string): void {
  const full = path.join(dir, fileId);
  if (!fs.existsSync(full)) {
    console.warn(`[uploads] File missing on disk: ${full} (PRIVATE_UPLOAD_ROOT=${PRIVATE_UPLOAD_ROOT})`);
    res.status(404).json({ message: FILE_MISSING_MESSAGE, code: 'FILE_MISSING' });
    return;
  }
  res.setHeader('Cache-Control', 'private, max-age=3600');
  // A failed send is logged with the path, so a server problem shows in its logs.
  res.sendFile(full, { headers: { 'Content-Type': mime } }, err => {
    if (!err) return;
    console.warn(`[uploads] Could not send ${full}: ${err.message}`);
    if (!res.headersSent) res.status(500).json({ message: 'Couldn’t send this file.', code: 'FILE_SEND_FAILED' });
  });
}

/** A private folder under the upload root, created if missing. */
export function privateFolder(name: string): string {
  const dir = path.join(PRIVATE_UPLOAD_ROOT, name);
  fs.mkdirSync(dir, { recursive: true });
  return dir;
}

interface UploadOptions {
  dir: string;
  field: string;
  maxFiles: number;
  /** Multer's hard cap per file; finer per-kind checks belong in the handler. */
  maxBytes: number;
  kinds: AttachmentKind[];
  /** Shown when a file's type isn't allowed. */
  typeMessage: string;
  tooBigMessage: string;
  tooManyMessage: string;
}

/** Express middleware accepting multipart with up to `maxFiles` files under `field`, saved into `dir`. */
export function privateUpload(o: UploadOptions) {
  const upload = multer({
    storage: multer.diskStorage({
      destination: (_req, _file, cb) => cb(null, o.dir),
      filename: (_req, file, cb) => cb(null, `${randomUUID()}${EXT_BY_MIME[file.mimetype] ?? ''}`),
    }),
    limits: { fileSize: o.maxBytes, files: o.maxFiles },
    fileFilter: (_req, file, cb) => {
      const kind = attachmentKind(file.mimetype);
      if (!kind || !o.kinds.includes(kind)) { cb(new Error(o.typeMessage)); return; }
      cb(null, true);
    },
  });
  return (req: Request, res: Response, next: NextFunction): void => {
    upload.array(o.field, o.maxFiles)(req, res, err => {
      if (!err) { next(); return; }
      const code = err instanceof multer.MulterError ? err.code : null;
      res.status(400).json({
        message: code === 'LIMIT_FILE_SIZE' ? o.tooBigMessage
          : code === 'LIMIT_FILE_COUNT' || code === 'LIMIT_UNEXPECTED_FILE' ? o.tooManyMessage
          : err instanceof Error ? err.message : 'Upload failed',
        // One code for every file refusal, so a form can show it beside its files rather than as a general error.
        code: 'FILE_PROBLEM',
      });
    });
  };
}
