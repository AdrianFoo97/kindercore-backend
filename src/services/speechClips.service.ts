import fs from 'fs';
import path from 'path';
import { eq, like } from 'drizzle-orm';
import { db } from '../db/client.js';
import { speechClips } from '../db/schema.js';
import { privateFolder } from './privateUploads.service.js';
import { linkKey, signLink } from './signedLink.logic.js';
import { UPLOAD_ROOT } from '../routes/upload.routes.js';

// Greeting voice clips ("Good morning, <child>!") — private files: a child's name in a voice. Staff play them
// signed in (GET /students/:id/speech/audio); the attendance reader, which can't sign in, gets a short-lived
// signed link from the gated scan (SECURITY.md). SpeechClip.filePath holds only the stored file name.

export const SPEECH_DIR = privateFolder('speech');
export const SPEECH_LINK_PURPOSE = 'speech';
export const SPEECH_LINK_SECONDS = 300;

/** Where clips lived before they were private (the public /uploads mount). */
const OLD_PUBLIC_DIR = path.join(UPLOAD_ROOT, 'speech');
const OLD_PUBLIC_PREFIX = '/uploads/speech/';

/** The reader's link to one clip: extension-less, expiring in 5 minutes. */
export function readerSpeechUrl(clipId: string, nowMs = Date.now()): string {
  const exp = Math.floor(nowMs / 1000) + SPEECH_LINK_SECONDS;
  return `/api/attendance/speech/${clipId}/${exp}/${signLink(SPEECH_LINK_PURPOSE, clipId, exp, linkKey())}`;
}

/** Removes a clip's file (a replaced clip). Best effort; only a plain file name inside the folder. */
export function deleteClipFile(fileName: string): void {
  if (path.basename(fileName) !== fileName) return;
  fs.rm(path.join(SPEECH_DIR, fileName), { force: true }, () => { /* best effort */ });
}

/**
 * One-time move of clips made while they were public: each file goes to the private folder (copy, then delete —
 * the two roots may be on different disks), its row keeps only the file name, and public leftovers no row
 * points to are deleted. A row whose file is gone is still rewritten (the page says so; an admin regenerates).
 * Safe to run on every start.
 */
export async function moveSpeechClipsPrivate(): Promise<{ moved: number; missing: number; orphans: number }> {
  // Misconfigured server (both roots the same folder): moving would delete every clip's only copy.
  if (path.resolve(OLD_PUBLIC_DIR) === path.resolve(SPEECH_DIR)) return { moved: 0, missing: 0, orphans: 0 };
  const rows = await db.select({ id: speechClips.id, filePath: speechClips.filePath })
    .from(speechClips).where(like(speechClips.filePath, `${OLD_PUBLIC_PREFIX}%`));
  let moved = 0, missing = 0;
  for (const row of rows) {
    const name = path.basename(row.filePath);
    const from = path.join(OLD_PUBLIC_DIR, name);
    const to = path.join(SPEECH_DIR, name);
    if (!fs.existsSync(to) && fs.existsSync(from)) {
      // Copy under a temporary name, then rename (same folder, atomic): a copy cut short never counts as moved.
      fs.copyFileSync(from, `${to}.part`);
      fs.renameSync(`${to}.part`, to);
    }
    if (fs.existsSync(to)) moved++; else missing++;
    await db.update(speechClips).set({ filePath: name }).where(eq(speechClips.id, row.id));
    fs.rmSync(from, { force: true });
  }
  let orphans = 0;
  if (fs.existsSync(OLD_PUBLIC_DIR)) {
    for (const f of fs.readdirSync(OLD_PUBLIC_DIR)) {
      if (!f.toLowerCase().endsWith('.wav')) continue;
      fs.rmSync(path.join(OLD_PUBLIC_DIR, f), { force: true });
      orphans++;
    }
    if (fs.readdirSync(OLD_PUBLIC_DIR).length === 0) fs.rmdirSync(OLD_PUBLIC_DIR);
  }
  return { moved, missing, orphans };
}
