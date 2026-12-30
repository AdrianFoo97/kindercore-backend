import { z } from 'zod';
import { isFullWebLink, WEB_LINK_MESSAGE } from '../validators/webLink.js';

// A how-to guide's video link (SECURITY.md, stored links are https only). A new or changed link must be a full https
// link; the one already stored on the guide or suggestion may stay as it is, even an http one saved before that rule —
// improving a guide carries its old link along, and refusing the whole suggestion for it isn't the person's fault.

/** The longest video link kept (the column's size). */
export const MAX_VIDEO_URL = 500;

/**
 * Why `next` can't be saved as the video link, or null when it can: blank (clears it), the same as `current` (spaces
 * around either ignored), or a full https link of at most MAX_VIDEO_URL characters.
 */
export function videoUrlProblem(next: string | null | undefined, current: string | null | undefined): string | null {
  const typed = next?.trim() ?? '';
  if (!typed || typed === (current?.trim() ?? '')) return null;
  return typed.length <= MAX_VIDEO_URL && isFullWebLink(typed) ? null : WEB_LINK_MESSAGE;
}

/** The 400 body for a refused video link, in the shape a validation error has (the form shows it under the field). */
export const videoUrlRefusal = (message: string) => ({ message: 'Validation error', errors: [{ path: ['videoUrl'], message }] });

/**
 * The video link field of a guide edit or suggestion: only its size is checked here, so an unchanged old link gets
 * through to videoUrlProblem, which judges it against the stored one. A brand-new guide uses webLink instead.
 */
export const videoUrlField = z.string().trim().max(MAX_VIDEO_URL).nullable().optional();
