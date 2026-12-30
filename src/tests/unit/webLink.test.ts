import { describe, it, expect } from 'vitest';
import { isWebLink, webLink } from '../../validators/webLink.js';
import { createCandidateSchema } from '../../validators/candidate.validator.js';

// A link people open from the app (a guide's video): https only. A javascript: or data: link would run in the reader's
// browser when they open it; the browser draws only https links, so an http or ftp one would be saved and never shown.

describe('A web link people open from the app', () => {
  it('takes an https link, whatever its case, and nothing else — not http, ftp, javascript: or data:', () => {
    expect(isWebLink('https://youtu.be/abc')).toBe(true);
    expect(isWebLink('HTTPS://Example.com/video')).toBe(true);
    for (const u of ['http://example.com', 'ftp://files.example.com/a.mp4', 'javascript:alert(1)', 'data:text/html,hi', 'youtu.be/abc', '']) {
      expect(isWebLink(u), u).toBe(false);
    }
  });

  it('saves an https link with the spaces around it dropped, and refuses the rest with “Use a link that starts with https://”', () => {
    const link = webLink(500);
    expect(link.parse('  https://youtu.be/abc  ')).toBe('https://youtu.be/abc');
    for (const u of ['javascript:alert(1)', 'data:text/html,<script>alert(1)</script>', 'ftp://files.example.com/a.mp4', 'http://example.com', 'not a link']) {
      const r = link.safeParse(u);
      expect(r.success, u).toBe(false);
      if (!r.success) expect(r.error.issues.map(i => i.message), u).toContain('Use a link that starts with https://');
    }
  });

  it('refuses an applicant’s resume link that starts with http:// — “Must be an https:// link” — and keeps an https one', () => {
    const resume = createCandidateSchema.shape.resumeUrl;
    for (const u of ['http://drive.google.com/file/d/1', 'javascript:alert(1)', 'drive.google.com/file/d/1']) {
      const r = resume.safeParse(u);
      expect(r.success, u).toBe(false);
      if (!r.success) expect(r.error.issues.map(i => i.message), u).toContain('Must be an https:// link');
    }
    expect(resume.parse(' https://drive.google.com/open?id=abc ')).toBe('https://drive.google.com/open?id=abc');
    expect(resume.parse(undefined)).toBeUndefined(); // no resume link is fine
  });

  it('refuses a link longer than the column holds, and uses the caller’s own wording when it gives one', () => {
    expect(webLink(30).safeParse(`https://example.com/${'a'.repeat(20)}`).success).toBe(false);
    expect(webLink(30).safeParse('https://example.com/a').success).toBe(true);
    const r = webLink(500, 'Paste the shop’s https link.').safeParse('javascript:alert(1)');
    expect(r.success).toBe(false);
    if (!r.success) expect(r.error.issues.map(i => i.message)).toContain('Paste the shop’s https link.');
  });
});
