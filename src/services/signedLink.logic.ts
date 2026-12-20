import { createHash, createHmac, timingSafeEqual } from 'crypto';

// Short-lived signed links: for a device that can't sign in (the attendance reader fetching a greeting clip), and for a
// Leaderboard photo, where the link comes on top of signing in (boardPhotoLink.logic.ts; ADR 0038).
// A link names one file, one purpose and an expiry; the HMAC proves the server handed it out (SECURITY.md).

const SIG_HEX_LENGTH = 64; // HMAC-SHA256 as hex

/** The signing key: derived from JWT_SECRET under its own label — never the raw secret, never a JWT. */
export function linkKey(secret: string | undefined = process.env.JWT_SECRET): Buffer {
  if (!secret) throw new Error('Set JWT_SECRET to sign links');
  return createHash('sha256').update(`kindercore-signed-link:${secret}`).digest();
}

/** Hex HMAC-SHA256 of `purpose:id:exp` (exp in Unix seconds). */
export function signLink(purpose: string, id: string, exp: number, key: Buffer): string {
  return createHmac('sha256', key).update(`${purpose}:${id}:${exp}`).digest('hex');
}

/** True only for a well-formed, unexpired link signed for this purpose and id. Never throws. */
export function linkIsValid(purpose: string, id: string, exp: string, sig: string, nowSec: number, key: Buffer): boolean {
  if (!/^\d{1,12}$/.test(exp) || Number(exp) <= nowSec) return false;
  if (sig.length !== SIG_HEX_LENGTH || !/^[0-9a-f]+$/.test(sig)) return false;
  const expected = Buffer.from(signLink(purpose, id, Number(exp), key), 'hex');
  return timingSafeEqual(expected, Buffer.from(sig, 'hex'));
}
