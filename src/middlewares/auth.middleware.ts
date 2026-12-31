import { Request, Response, NextFunction } from 'express';
import { asyncMiddleware } from '../utils/asyncHandler.js';
import jwt from 'jsonwebtoken';
import { eq } from 'drizzle-orm';
import { db } from '../db/client.js';
import { users, teachers } from '../db/schema.js';
import { hasLeft, STAFF_LEFT_MESSAGE, STAFF_LEFT_CODE } from '../services/staffAccess.service.js';
import { sessionToken } from '../services/session.service.js';
import { rolesHeldBy } from '../services/accessRoles.service.js';
import { recordAccess } from '../services/accessLog.service.js';
import { VIEW_AS_HEADER, VIEW_AS_MESSAGES, decideViewAs, viewAsTarget, type ViewAsPerson } from '../services/viewAs.logic.js';
import { MODULES } from '../constants/authModules.js';

export interface AuthUser {
  id: string;
  email: string;
  role: string;
  teacherId?: string | null;
}

declare global {
  namespace Express {
    interface Request {
      user?: AuthUser;
      /** Set in a View Staff App window (ADR 0067): the admin really calling, while `user` is the person shown. */
      viewAs?: { userId: string; email: string };
    }
  }
}

export function adminMiddleware(
  req: Request,
  res: Response,
  next: NextFunction,
): void {
  if (req.user?.role !== 'ADMIN' && req.user?.role !== 'SUPERADMIN') {
    res.status(403).json({ message: 'Forbidden: Admin only' });
    return;
  }
  next();
}

// "Last active" for Settings → Team Members. Written at most once a minute
// per person so busy pages don't turn every request into a write; a failed
// write never blocks the request it rides on.
export const SEEN_EVERY_MS = 60_000;
async function markSeen(userId: string, lastSeenAt: Date | null): Promise<void> {
  const now = new Date();
  if (lastSeenAt && now.getTime() - lastSeenAt.getTime() < SEEN_EVERY_MS) return;
  try {
    await db.update(users).set({ lastSeenAt: now }).where(eq(users.id, userId));
  } catch (err) {
    console.error('[auth] could not record last-seen', err);
  }
}

// The token proves WHO is calling; the account row says what they may do
// right now. Role and teacher link are re-read from the database on every
// request rather than trusted from the token — otherwise demoting, unlinking
// or deleting someone only took effect when their 8-hour token expired.
// (One primary-key lookup per request.)
export async function authMiddleware(
  req: Request,
  res: Response,
  next: NextFunction,
): Promise<void> {
  // The app sends its session as an httpOnly cookie; scripts and tests may
  // still send "Authorization: Bearer …" (see session.service).
  const session = sessionToken(req);
  if (!session) {
    res.status(401).json({ message: 'Unauthorized' });
    return;
  }
  const token = session.token;
  let claims: AuthUser;
  try {
    claims = jwt.verify(token, process.env.JWT_SECRET!, { algorithms: ['HS256'] }) as AuthUser;
  } catch {
    res.status(401).json({ message: 'Invalid token' });
    return;
  }
  try {
    const [account] = await db
      .select({
        // The staff record's own id, not the link column: MySQL joins "T-HANA" to t-hana, and every own-record check
        // compares the stored spelling (ADR 0093). A link to no record is no staff record.
        id: users.id, email: users.email, role: users.role, teacherId: teachers.id, activated: users.activated,
        lastSeenAt: users.lastSeenAt, resignedAt: teachers.resignedAt,
      })
      .from(users)
      .leftJoin(teachers, eq(teachers.id, users.teacherId))
      .where(eq(users.id, claims.id))
      .limit(1);
    if (!account || !account.activated) {
      res.status(401).json({ message: 'Account no longer active' });
      return;
    }
    // Past their last working day — end the session even mid-token.
    if (hasLeft(account.resignedAt)) {
      res.status(401).json({ message: STAFF_LEFT_MESSAGE, code: STAFF_LEFT_CODE });
      return;
    }
    await markSeen(account.id, account.lastSeenAt);
    req.user = { id: account.id, email: account.email, role: account.role, teacherId: account.teacherId };
    const viewed = viewAsTarget(req.headers[VIEW_AS_HEADER]);
    if (viewed && !(await viewAsSwapped(req, res, viewed))) return;
    next();
  } catch (err) {
    next(err);
  }
}

/** The person a View Staff App window shows, with their app account if they have one. */
async function viewAsPerson(teacherId: string): Promise<ViewAsPerson | null> {
  const [row] = await db
    .select({
      teacherId: teachers.id, resignedAt: teachers.resignedAt,
      accountId: users.id, email: users.email, role: users.role, activated: users.activated,
    })
    .from(teachers)
    .leftJoin(users, eq(users.teacherId, teachers.id))
    .where(eq(teachers.id, teacherId))
    .limit(1);
  if (!row) return null;
  const account = row.accountId
    ? { id: row.accountId, email: row.email ?? '', role: row.role ?? 'USER', activated: !!row.activated }
    : null;
  return { teacherId: row.teacherId, resignedAt: row.resignedAt, account };
}

/**
 * View Staff App (ADR 0067): an admin's read answers as the person shown. The whole caller is swapped, so every gate
 * and every "my …" read is theirs; the admin stays on req.viewAs and each read is logged under them. Non-admins are
 * refused before anyone is looked up. False when refused (the answer has been sent).
 */
async function viewAsSwapped(req: Request, res: Response, teacherId: string): Promise<boolean> {
  const admin = req.user!;
  const answer = decideViewAs(admin.role, isAdminRole(admin.role) ? await viewAsPerson(teacherId) : null, hasLeft);
  if (answer.kind === 'refuse') {
    res.status(answer.status).json({ message: VIEW_AS_MESSAGES[answer.code], code: answer.code });
    return false;
  }
  req.viewAs = { userId: admin.id, email: admin.email };
  req.user = answer.user;
  // Logged once the read has been answered, and only when it succeeded — a read the route refuses showed nothing.
  const action = `${req.method} ${req.originalUrl.split('?')[0]}`.slice(0, 191);
  res.on('finish', () => {
    if (res.statusCode >= 400) return;
    void recordAccess({
      userId: admin.id, userEmail: admin.email, area: 'VIEW_AS', action, subjectTeacherId: teacherId, ip: req.ip ?? null,
    });
  });
  return true;
}

// ── AuthRole resolution ──────────────────────────────────────────────────────
// A User's grants are the union of up to two independent sources:
//   1. User.authRoleId — a direct grant, for admin-portal team members who
//      aren't teaching staff (no career-ladder Position to hang an AuthRole
//      off of).
//   2. User.teacherId -> Teacher.positionId -> Position.authRoleId — for
//      teaching staff, whose access is tied to where they sit on the career
//      ladder.
// Either, both, or neither may be present; results are combined, not one
// overriding the other. Resolved live per request (not embedded in the JWT)
// so an admin can grant/revoke immediately without forcing a re-login — this
// only runs on routes that opt into requireModule/requireView, not every
// request.
export async function resolveGrants(userId: string): Promise<{ modules: Set<string>; views: Set<string> }> {
  // Everything their roles grant, together (rolesHeldBy is the one place roles are worked out).
  const modules = new Set<string>();
  const views = new Set<string>();
  for (const role of await rolesHeldBy(userId)) {
    role.modules.forEach(m => modules.add(m));
    role.functions.forEach(v => views.add(v));
  }
  return { modules, views };
}

// Exported (not just used internally by requireModule/requireView) so a
// controller that needs conditional logic rather than a hard gate — e.g.
// listRevisions scoping results to "my own" vs. "everyone's" — can reuse
// the exact same admin-bypass rule instead of redefining it.
export function isAdminRole(role: string | undefined): boolean {
  return role === 'ADMIN' || role === 'SUPERADMIN';
}

// Gates a route behind an AuthRole having the given Module granted.
// ADMIN/SUPERADMIN bypass unconditionally, same as adminMiddleware.
export function requireModule(module: string) {
  return asyncMiddleware(async (req: Request, res: Response, next: NextFunction): Promise<void> => {
    if (isAdminRole(req.user?.role)) { next(); return; }
    const grants = await resolveGrants(req.user!.id);
    if (!grants.modules.has(module)) {
      res.status(403).json({ message: 'Forbidden: module not permitted' });
      return;
    }
    next();
  });
}

/**
 * Guides in the staff app: every staff member reads the guides and keeps their own favourites, whatever their role
 * (same tabs for everyone; user, 2026-12-29). Someone with no staff record still needs the Operation module; writing,
 * editing and approving guides keep their own gates.
 */
export function guidesReader() {
  return asyncMiddleware(async (req: Request, res: Response, next: NextFunction): Promise<void> => {
    if (req.user?.teacherId || isAdminRole(req.user?.role)) { next(); return; }
    const grants = await resolveGrants(req.user!.id);
    if (!grants.modules.has(MODULES.OPERATION)) {
      res.status(403).json({ message: 'Forbidden: module not permitted' });
      return;
    }
    next();
  });
}

// Like requireModule, but any ONE of several modules is enough — for data
// two areas legitimately share (e.g. operating cost: Finance enters it,
// Analysis reports on it).
export function requireAnyModule(...modules: string[]) {
  return asyncMiddleware(async (req: Request, res: Response, next: NextFunction): Promise<void> => {
    if (isAdminRole(req.user?.role)) { next(); return; }
    const grants = await resolveGrants(req.user!.id);
    if (!modules.some(m => grants.modules.has(m))) {
      res.status(403).json({ message: 'Forbidden: module not permitted' });
      return;
    }
    next();
  });
}

/** True when the request is about the signed-in user's own teacher record. */
export function isOwnTeacher(req: Request, param = 'teacherId'): boolean {
  const target = req.params[param];
  return !!target && !!req.user?.teacherId && target === req.user.teacherId;
}

// For a teacher's personal data under /teachers/:teacherId/… (their points,
// rewards, career page, appraisals, allowances): the teacher themselves, or
// staff with the given module (e.g. HR), or an admin. Stops one teacher
// reading or changing another's by editing the id in the URL.
export function selfOrModule(module: string, param = 'teacherId') {
  return asyncMiddleware(async (req: Request, res: Response, next: NextFunction): Promise<void> => {
    if (isAdminRole(req.user?.role) || isOwnTeacher(req, param)) { next(); return; }
    const grants = await resolveGrants(req.user!.id);
    if (!grants.modules.has(module)) {
      res.status(403).json({ message: 'Forbidden: not your record' });
      return;
    }
    next();
  });
}

// Gates a route behind an AuthRole having the given View granted — a
// finer-grained gate than requireModule, for specific actions within a
// module that not every AuthRole sharing that module should get (e.g. the
// Improvement Inbox's approve/reject action within the Operation module).
export function requireView(view: string) {
  return asyncMiddleware(async (req: Request, res: Response, next: NextFunction): Promise<void> => {
    if (isAdminRole(req.user?.role)) { next(); return; }
    const grants = await resolveGrants(req.user!.id);
    if (!grants.views.has(view)) {
      res.status(403).json({ message: 'Forbidden: view not permitted' });
      return;
    }
    next();
  });
}
