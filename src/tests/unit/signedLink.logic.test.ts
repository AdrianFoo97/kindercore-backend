import { describe, it, expect } from 'vitest';
import { linkIsValid, linkKey, signLink } from '../../services/signedLink.logic.js';

// Short-lived signed links (signedLink.logic.ts): the attendance reader can't sign in, so the scan hands it a link to
// one greeting clip that the server signed and that runs out after 5 minutes. A link must only work for the clip,
// purpose and key it was signed for, and only until it expires — and a malformed one must be refused, never crash.

const KEY = linkKey('test-secret');
const NOW = 1_800_000_000; // Unix seconds
const EXP = NOW + 300;
const CLIP = 'clip-1';
const good = signLink('speech', CLIP, EXP, KEY);
const valid = (o: Partial<{ purpose: string; id: string; exp: string; sig: string; now: number; key: Buffer }> = {}) =>
  linkIsValid(o.purpose ?? 'speech', o.id ?? CLIP, o.exp ?? String(EXP), o.sig ?? good, o.now ?? NOW, o.key ?? KEY);

describe('Signed links for the attendance reader', () => {
  it('accepts a link the server signed, before it expires', () => {
    expect(good).toMatch(/^[0-9a-f]{64}$/);
    expect(valid()).toBe(true);
    expect(valid({ now: EXP - 1 })).toBe(true);
  });

  it('refuses a link once it has expired — and at the very second it expires', () => {
    expect(valid({ now: EXP + 1 })).toBe(false);
    expect(valid({ now: EXP })).toBe(false);
  });

  it('refuses an expiry that is not a plain number of seconds, or is impossibly long', () => {
    for (const exp of ['abc', '', '-1', '1e12', `${EXP}.5`, ' 1800000300', '1234567890123']) {
      expect(valid({ exp, sig: signLink('speech', CLIP, Number(exp), KEY) }), exp).toBe(false);
    }
  });

  it('refuses a signature of the wrong length, in capitals or not in hex — without crashing', () => {
    const bad = [good.slice(0, 63), `${good}0`, good.toUpperCase(), `${good.slice(0, 63)}g`, 'z'.repeat(64), ''];
    for (const sig of bad) expect(() => valid({ sig }), sig).not.toThrow();
    for (const sig of bad) expect(valid({ sig }), sig).toBe(false);
  });

  it('refuses a link signed for another clip, another purpose or with another key', () => {
    expect(valid({ id: 'clip-2' })).toBe(false);
    expect(valid({ purpose: 'photo' })).toBe(false);
    expect(valid({ key: linkKey('another-secret') })).toBe(false);
    // A changed expiry breaks the signature too: the link can't be stretched.
    expect(valid({ exp: String(EXP + 3600) })).toBe(false);
  });

  it('derives its own signing key from the server secret, and refuses to sign without one', () => {
    expect(linkKey('test-secret').equals(KEY)).toBe(true);
    expect(linkKey('test-secret').toString('utf8')).not.toContain('test-secret');
    expect(() => linkKey('')).toThrow(/JWT_SECRET/);
  });
});
