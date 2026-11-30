import { z } from 'zod';

// Edit ("PATCH") schemas: every field optional, and a field that isn't sent stays out of the result.
// Use this instead of `.partial()` — in zod 4, `.partial()` still fills in each field's `.default(...)`, so an edit that
// doesn't mention a field would overwrite the stored value with the default (e.g. an incident's children wiped to []).

type Unwrapped<T> = T extends z.ZodDefault<infer Inner> ? Inner : T;
type PatchShape<S extends z.ZodRawShape> = { [K in keyof S]: z.ZodOptional<Unwrapped<S[K]>> };

/** `schema` with every field optional and no defaults — for updates. */
export function patchOf<S extends z.ZodRawShape>(schema: z.ZodObject<S>): z.ZodObject<PatchShape<S>> {
  const shape: Record<string, z.ZodType> = {};
  for (const [key, field] of Object.entries(schema.shape)) {
    const inner = field instanceof z.ZodDefault ? field.unwrap() : field;
    shape[key] = (inner as z.ZodType).optional();
  }
  return z.object(shape) as unknown as z.ZodObject<PatchShape<S>>;
}
