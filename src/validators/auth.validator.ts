import { z } from 'zod';

/**
 * Signing in only needs something typed in each box. Rules about what a
 * password must look like belong to *setting* one (activate / reset) — here a
 * too-short or oddly-shaped entry is simply a wrong email or password (401),
 * never an error.
 */
export const loginSchema = z.object({
  email: z.string().trim().min(1, 'Enter your email'),
  password: z.string().min(1, 'Enter your password'),
});

/** An invite token as createInvite makes it: 32 random bytes in lowercase hex. */
const INVITE_TOKEN = /^[0-9a-f]{64}$/;
export const isInviteToken = (token: unknown): token is string => typeof token === 'string' && INVITE_TOKEN.test(token);

const REQUIRED = 'All fields are required';
/** The User table's name column. */
const NAME_MAX = 191;
/** bcrypt reads only the first 72 bytes: a longer password would match on its first 72 alone. */
const PASSWORD_MAX_BYTES = 72;

/** Setting a password from an invite (POST /api/auth/activate). Anything missing, or not text, is one "All fields are required". */
export const activateSchema = z.object({
  token: z.string({ error: REQUIRED }).refine(isInviteToken, REQUIRED),
  name: z.string({ error: REQUIRED }).trim().min(1, REQUIRED).max(NAME_MAX, `Your name is too long — use ${NAME_MAX} characters or fewer.`),
  password: z.string({ error: REQUIRED }).min(1, REQUIRED).min(8, 'Password must be at least 8 characters')
    .refine(p => Buffer.byteLength(p, 'utf8') <= PASSWORD_MAX_BYTES, 'Password is too long — please use a shorter one.'),
});

/** Linking an account to a staff record (PATCH /api/auth/users/:id/teacher): its id, or null (or empty) for none. */
export const linkTeacherSchema = z.object({
  teacherId: z.string().max(NAME_MAX).nullable(),
});
