import { z } from 'zod';

// A link people open from the app (a guide's video, a shop link, a branch's map): https only — the browser draws only
// https links (isSafeExternalUrl), so an http one would be saved and never shown. zod's `.url()` alone also takes
// `javascript:`, `data:` and the like, which would run in the reader's browser when the link is opened.

export const WEB_LINK_MESSAGE = 'Use a link that starts with https://';

/** Whether `u` starts with https:// (any case). */
export const isWebLink = (u: string): boolean => /^https:\/\//i.test(u);

/** Whether `u` is a whole https link (starts with https:// and reads as a web address) — what `webLink` takes. */
export function isFullWebLink(u: string): boolean {
  if (!isWebLink(u)) return false;
  try { new URL(u); return true; } catch { return false; }
}

/** An https link of at most `max` characters (spaces around it dropped), refused with a plain reason otherwise. */
export const webLink = (max: number, message = WEB_LINK_MESSAGE) =>
  z.string().trim().max(max).url(message).refine(isWebLink, message);
