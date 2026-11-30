import { describe, it, expect } from 'vitest';
import { z } from 'zod';
import { patchOf } from '../../validators/patchOf.js';

// Edit requests: a field the user didn't send must stay untouched — never replaced by its default.

const schema = z.object({
  title: z.string().min(1),
  studentIds: z.array(z.string()).default([]),
  urgent: z.boolean().default(false),
});

describe('Edit schemas (patchOf)', () => {
  it('leaves out every field that wasn\'t sent — defaults are not filled in on an edit', () => {
    expect(patchOf(schema).parse({ title: 'Door broken' })).toEqual({ title: 'Door broken' });
    expect(patchOf(schema).parse({})).toEqual({});
    // The trap it avoids: zod 4's own .partial() fills the defaults in.
    expect(schema.partial().parse({ title: 'Door broken' })).toEqual({ title: 'Door broken', studentIds: [], urgent: false });
  });

  it('still checks every field that is sent', () => {
    expect(patchOf(schema).parse({ urgent: true, studentIds: ['a'] })).toEqual({ urgent: true, studentIds: ['a'] });
    expect(patchOf(schema).safeParse({ title: '' }).success).toBe(false);
    expect(patchOf(schema).safeParse({ urgent: 'yes' }).success).toBe(false);
  });
});
