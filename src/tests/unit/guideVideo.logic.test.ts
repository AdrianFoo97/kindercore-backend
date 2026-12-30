import { describe, it, expect } from 'vitest';
import { MAX_VIDEO_URL, videoUrlProblem } from '../../services/guideVideo.logic.js';

// A how-to guide's video link (guideVideo.logic.ts; SECURITY.md, stored links are https only): a new or changed link must
// be a full https link, but the one already stored may be sent back unchanged, even an http one saved before that rule.
// Over real HTTP (suggestions, a reviewer's edit, a resubmit, a guide saved directly): operation.guideRevisions.

const REFUSED = 'Use a link that starts with https://';
const OLD_HTTP = 'http://example.com/drop-off';

describe('A guide’s video link', () => {
  it('lets an old http link through when it is sent back unchanged, spaces around it ignored', () => {
    expect(videoUrlProblem(OLD_HTTP, OLD_HTTP)).toBeNull();
    expect(videoUrlProblem(`  ${OLD_HTTP} `, OLD_HTTP)).toBeNull();
  });

  it('refuses an http link that is new or changed', () => {
    expect(videoUrlProblem('http://example.com/fire-drill', OLD_HTTP)).toBe(REFUSED);
    expect(videoUrlProblem(OLD_HTTP, null)).toBe(REFUSED);
    expect(videoUrlProblem(OLD_HTTP, 'https://youtu.be/abc')).toBe(REFUSED);
  });

  it('refuses links that run code or aren’t links, however they are written', () => {
    for (const link of ['javascript:alert(1)', 'data:text/html,hi', 'ftp://files.example.com/a.mp4', 'https://', 'youtu.be/abc']) {
      expect(videoUrlProblem(link, null), link).toBe(REFUSED);
    }
  });

  it('takes a new or changed https link, in any case', () => {
    expect(videoUrlProblem('https://youtu.be/abc', null)).toBeNull();
    expect(videoUrlProblem('HTTPS://youtu.be/abc', OLD_HTTP)).toBeNull();
  });

  it('takes a blank link — it clears the video', () => {
    for (const blank of ['', '   ', null, undefined]) expect(videoUrlProblem(blank, OLD_HTTP)).toBeNull();
  });

  it('refuses an https link longer than the column holds, and takes one exactly that long', () => {
    const base = 'https://youtu.be/';
    expect(videoUrlProblem(base + 'a'.repeat(MAX_VIDEO_URL - base.length), null)).toBeNull();
    expect(videoUrlProblem(base + 'a'.repeat(MAX_VIDEO_URL - base.length + 1), null)).toBe(REFUSED);
  });
});
