import { Request, Response } from 'express';
import bcrypt from 'bcryptjs';
import { clearSession, issueSession } from '../services/session.service.js';
import { randomUUID, randomBytes } from 'crypto';
import { and, eq, ne } from 'drizzle-orm';
import { db } from '../db/client.js';
import { teachers, users } from '../db/schema.js';
import { hasLeft, STAFF_LEFT_MESSAGE, STAFF_LEFT_CODE } from '../services/staffAccess.service.js';
import { activateSchema, isInviteToken, linkTeacherSchema, loginSchema } from '../validators/auth.validator.js';
import { STAFF_GONE, storedTeacherId } from '../services/storedTeacherId.service.js';
import { accessRolesProblem, rolesByUser, setUserRoles } from '../services/accessRoles.service.js';

/** Same cost as real password hashes (activate uses 10 rounds), so a check against it takes as long. */
const PASSWORD_HASH_ROUNDS = 10;
let dummy: Promise<string> | null = null;
/** A hash no password matches — checked when there's no account, to keep login timing even. */
const dummyHash = () => (dummy ??= bcrypt.hash(randomBytes(32).toString('hex'), PASSWORD_HASH_ROUNDS));
/** How many rows a MySQL UPDATE changed. */
const affectedRows = (result: unknown) => (result as [{ affectedRows?: number }])[0]?.affectedRows ?? 0;

/**
 * The account's staff record as stored — its own id and last working day — or null when the link finds none. The id goes
 * in the session and to the browser, never the link column: MySQL finds "T-MEI" as t-mei, but own-record checks and the
 * app's addresses need the stored spelling (ADR 0093).
 */
async function linkedStaffOf(link: string | null) {
  if (!link) return null;
  const [staff] = await db.select({ id: teachers.id, resignedAt: teachers.resignedAt }).from(teachers).where(eq(teachers.id, link)).limit(1);
  return staff ?? null;
}

export async function login(req: Request, res: Response): Promise<void> {
  const parsed = loginSchema.safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({ message: 'Validation error', errors: parsed.error.issues });
    return;
  }

  const { email, password } = parsed.data;
  const [user] = await db.select().from(users).where(eq(users.email, email)).limit(1);
  // Always run one real password check — against a dummy hash when there's no
  // account (or no password yet) — so the answer takes the same time either
  // way and timing can't reveal which emails have accounts.
  const hash = user?.passwordHash || await dummyHash();
  const valid = await bcrypt.compare(password, hash);
  if (!user || !user.passwordHash || !valid) {
    res.status(401).json({ message: 'Invalid credentials' });
    return;
  }

  // Staff past their last working day can't sign in. Checked only after the
  // password, so this answer never reveals anything to someone guessing.
  const staff = await linkedStaffOf(user.teacherId);
  if (hasLeft(staff?.resignedAt)) {
    res.status(403).json({ message: STAFF_LEFT_MESSAGE, code: STAFF_LEFT_CODE });
    return;
  }
  const teacherId = staff?.id ?? null;

  // The session goes in an httpOnly cookie — never in the response body,
  // so the page's scripts never hold it (see session.service).
  issueSession(res, { id: user.id, email: user.email, role: user.role, teacherId });

  const now = new Date();
  await db.update(users).set({ lastLoginAt: now, lastSeenAt: now }).where(eq(users.id, user.id));

  res.json({
    user: { id: user.id, email: user.email, name: user.name, displayName: user.displayName ?? null, role: user.role, teacherId },
  });
}

// ── Sign out ──────────────────────────────────────────────────────────────
/** Clears this browser's session cookie. Open to anyone: it only ever signs the caller out. */
export async function logout(_req: Request, res: Response): Promise<void> {
  clearSession(res);
  res.status(204).end();
}

// ── Create invite ─────────────────────────────────────────────────────────
export async function createInvite(req: Request, res: Response): Promise<void> {
  const { email, role } = req.body as { email: string; role?: 'ADMIN' | 'USER' };
  if (!email?.trim()) { res.status(400).json({ message: 'Email is required' }); return; }
  const resolvedRole = role ?? 'USER';
  // Resend (ManageUsersPage's "Resend" button) re-posts { email, role } with
  // no authRoleIds at all — omitted, not cleared — so their roles are kept.
  const rolesProvided = 'authRoleIds' in req.body;
  // Only meaningful for USER — ADMIN/SUPERADMIN bypass access roles entirely.
  const resolvedRoleIds = resolvedRole === 'USER' && Array.isArray(req.body.authRoleIds)
    ? (req.body.authRoleIds as unknown[]).filter((x): x is string => typeof x === 'string' && !!x) : [];
  const roleProblem = await accessRolesProblem(resolvedRoleIds);
  if (roleProblem) { res.status(400).json({ message: roleProblem }); return; }

  // Check if user already exists and is activated
  const [existing] = await db.select().from(users).where(eq(users.email, email.trim().toLowerCase())).limit(1);
  if (existing?.activated) { res.status(409).json({ message: 'User already exists and is active' }); return; }

  const inviteToken = randomBytes(32).toString('hex');
  const inviteExpiresAt = new Date(Date.now() + 7 * 24 * 60 * 60 * 1000); // 7 days
  const now = new Date();

  if (existing) {
    // Update existing pending invite
    await db.update(users).set({
      inviteToken, inviteExpiresAt, role: resolvedRole, updatedAt: now,
    }).where(eq(users.id, existing.id));
    if (rolesProvided) await setUserRoles(existing.id, resolvedRoleIds);
  } else {
    // Create new pending user
    const newId = randomUUID();
    await db.insert(users).values({
      id: newId,
      email: email.trim().toLowerCase(),
      name: '',
      passwordHash: '',
      role: resolvedRole,
      inviteToken,
      inviteExpiresAt,
      activated: false,
      createdAt: now,
      updatedAt: now,
    });
    await setUserRoles(newId, resolvedRoleIds);
  }

  const frontendUrl = process.env.FRONTEND_URL ?? 'http://localhost:5173';
  const inviteLink = `${frontendUrl}/setup?token=${inviteToken}`;

  // Send invite email (non-blocking — don't fail if email fails)
  const { sendInviteEmail } = await import('../utils/email.js');
  const emailSent = await sendInviteEmail(email.trim().toLowerCase(), inviteLink, role ?? 'USER');

  res.json({ inviteLink, expiresAt: inviteExpiresAt, emailSent });
}

// ── Verify invite token ───────────────────────────────────────────────────
export async function verifyInvite(req: Request, res: Response): Promise<void> {
  const { token } = req.params;
  if (!isInviteToken(token)) { res.status(404).json({ message: 'Invalid invite link' }); return; }
  const [user] = await db.select().from(users).where(eq(users.inviteToken, token)).limit(1);

  if (!user) { res.status(404).json({ message: 'Invalid invite link' }); return; }
  if (user.activated) { res.status(410).json({ message: 'This invite has already been used' }); return; }
  if (user.inviteExpiresAt && user.inviteExpiresAt < new Date()) {
    res.status(410).json({ message: 'This invite link has expired' });
    return;
  }

  res.json({ email: user.email, role: user.role });
}

// ── Activate account ──────────────────────────────────────────────────────
export async function activateAccount(req: Request, res: Response): Promise<void> {
  const parsed = activateSchema.safeParse(req.body ?? {});
  if (!parsed.success) {
    res.status(400).json({ message: parsed.error.issues[0].message });
    return;
  }
  const { token, name, password } = parsed.data;

  const [user] = await db.select().from(users).where(eq(users.inviteToken, token)).limit(1);
  if (!user) { res.status(404).json({ message: 'Invalid invite link' }); return; }
  if (user.activated) { res.status(410).json({ message: 'This invite has already been used' }); return; }
  if (user.inviteExpiresAt && user.inviteExpiresAt < new Date()) {
    res.status(410).json({ message: 'This invite link has expired' });
    return;
  }

  const passwordHash = await bcrypt.hash(password, 10);
  const now = new Date();

  // Only this invite, only while it's unused: of two activations racing on one token, just one changes the row.
  const result = await db.update(users).set({
    name,
    passwordHash,
    activated: true,
    inviteToken: null,
    inviteExpiresAt: null,
    updatedAt: now,
  }).where(and(eq(users.id, user.id), eq(users.inviteToken, token), eq(users.activated, false)));
  if (affectedRows(result) === 0) { res.status(410).json({ message: 'This invite has already been used' }); return; }

  // Signed straight in after setting a password (session cookie, as at login) — with the staff record's stored id.
  const teacherId = user.teacherId ? await storedTeacherId(user.teacherId) : null;
  issueSession(res, { id: user.id, email: user.email, role: user.role, teacherId });

  res.json({
    user: { id: user.id, email: user.email, name, role: user.role, teacherId },
  });
}

// ── List users ────────────────────────────────────────────────────────────
export async function listUsers(_req: Request, res: Response): Promise<void> {
  const frontendUrl = process.env.FRONTEND_URL ?? 'http://localhost:5173';
  const allUsers = await db.select({
    id: users.id,
    email: users.email,
    name: users.name,
    role: users.role,
    activated: users.activated,
    inviteToken: users.inviteToken,
    createdAt: users.createdAt,
    teacherId: users.teacherId,
    lastLoginAt: users.lastLoginAt,
    lastSeenAt: users.lastSeenAt,
  }).from(users);
  const roles = await rolesByUser(allUsers.map(u => u.id));
  const result = allUsers.map(({ inviteToken, ...rest }) => ({
    ...rest,
    authRoleIds: roles.get(rest.id) ?? [],
    inviteLink: inviteToken ? `${frontendUrl}/setup?token=${inviteToken}` : null,
  }));
  res.json(result);
}

// ── Delete user ───────────────────────────────────────────────────────────
export async function deleteUser(req: Request, res: Response): Promise<void> {
  const [target] = await db.select().from(users).where(eq(users.id, req.params.id)).limit(1);
  if (!target) { res.status(404).json({ message: 'User not found' }); return; }
  // The stored id: MySQL finds "U-SAM" or "u-sam " as u-sam, so the address's spelling can't tell own from not (ADR 0093).
  const { id } = target;
  if (id === req.user!.id) { res.status(400).json({ message: 'Cannot delete your own account' }); return; }

  // ADMIN can only delete USER
  if (req.user!.role === 'ADMIN' && target.role !== 'USER') {
    res.status(403).json({ message: 'Admins can only remove regular users' }); return;
  }
  // USER cannot delete anyone
  if (req.user!.role === 'USER') {
    res.status(403).json({ message: 'Insufficient permissions' }); return;
  }

  await setUserRoles(id, []);
  await db.delete(users).where(eq(users.id, id));
  res.json({ success: true });
}

// ── Link/unlink a User to a Teacher ─────────────────────────────────────────
// This is what makes AuthRole resolution possible for that user (see
// resolveGrants in auth.middleware.ts) — no automatic match is possible
// since Teacher has no email column, so this is always a manual admin action.
export async function updateUserTeacher(req: Request, res: Response): Promise<void> {
  const parsed = linkTeacherSchema.safeParse(req.body);
  if (!parsed.success) { res.status(400).json({ message: 'Choose a staff record, or none.' }); return; }

  const [target] = await db.select().from(users).where(eq(users.id, req.params.id)).limit(1);
  if (!target) { res.status(404).json({ message: 'User not found' }); return; }
  const { id } = target;

  // Saved as the staff record spells its id: "T-HANA" would find t-hana, then fail every own-record check (ADR 0093).
  const teacherId = parsed.data.teacherId ? await storedTeacherId(parsed.data.teacherId) : null;
  if (parsed.data.teacherId && !teacherId) { res.status(404).json({ message: STAFF_GONE }); return; }

  if (teacherId) {
    const [conflict] = await db.select().from(users).where(eq(users.teacherId, teacherId)).limit(1);
    if (conflict && conflict.id !== id) {
      res.status(409).json({ message: 'That teacher is already linked to another user' });
      return;
    }
  }

  await db.update(users).set({ teacherId, updatedAt: new Date() }).where(eq(users.id, id));
  res.json({ success: true });
}

// ── A person's access roles ─────────────────────────────────────────────────
// Any number (e.g. Principal + HR Director). resolveGrants adds them to
// whatever their position's role gives. Full replace: send every role they
// should have; [] removes them all.
export async function setUserAuthRoles(req: Request, res: Response): Promise<void> {
  const { id } = req.params;
  const ids = req.body?.authRoleIds;
  if (!Array.isArray(ids) || ids.some(x => typeof x !== 'string')) {
    res.status(400).json({ message: 'authRoleIds must be a list of role ids' });
    return;
  }
  const [target] = await db.select().from(users).where(eq(users.id, id)).limit(1);
  if (!target) { res.status(404).json({ message: 'User not found' }); return; }
  const roleProblem = await accessRolesProblem(ids);
  if (roleProblem) { res.status(400).json({ message: roleProblem }); return; }

  await setUserRoles(id, ids);
  res.json({ success: true, authRoleIds: [...new Set(ids)] });
}
