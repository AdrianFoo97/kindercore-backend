// View Staff App (ADR 0067; user, 2026-12-28): an admin's window sends `X-View-As: <teacherId>` and every read answers
// as that person, read-only. The rules, without the database: auth.middleware looks the person up and applies them.

/** The header the View Staff App window sends (Express lower-cases header names). */
export const VIEW_AS_HEADER = 'x-view-as';

export const VIEW_AS_READ_ONLY = 'VIEW_AS_READ_ONLY';
export const VIEW_AS_FORBIDDEN = 'VIEW_AS_FORBIDDEN';
export const VIEW_AS_UNAVAILABLE = 'VIEW_AS_UNAVAILABLE';

export const VIEW_AS_MESSAGES = {
  [VIEW_AS_READ_ONLY]: 'View only — nothing can be changed here.',
  [VIEW_AS_FORBIDDEN]: 'Only an admin can view someone’s staff app.',
  [VIEW_AS_UNAVAILABLE]: 'This staff app can’t be viewed.',
} as const;

/**
 * Starts every id given to someone without an activated account. Longer than a User id (36 characters), so it can
 * never match one: their notifications, photo and profile simply come back empty.
 */
export const NOT_SET_UP_USER_PREFIX = 'view-as-no-account:';

const READ_METHODS = new Set(['GET', 'HEAD']);

/** The header's teacher id, or null when the request isn't a view-as one. */
export function viewAsTarget(header: string | string[] | undefined): string | null {
  const value = (Array.isArray(header) ? header[0] : header)?.trim();
  return value ? value : null;
}

/** A view-as request may only read: anything else is refused before routing. */
export function isViewAsWrite(method: string, header: string | string[] | undefined): boolean {
  return viewAsTarget(header) !== null && !READ_METHODS.has(method.toUpperCase());
}

export interface ViewAsPerson {
  teacherId: string;
  resignedAt: Date | null;
  /** Their app account, if they have one. */
  account: { id: string; email: string; role: string; activated: boolean } | null;
}

export interface ViewAsUser { id: string; email: string; role: string; teacherId: string }

export type ViewAsAnswer =
  | { kind: 'swap'; user: ViewAsUser }
  | { kind: 'refuse'; status: 403 | 404; code: typeof VIEW_AS_FORBIDDEN | typeof VIEW_AS_UNAVAILABLE };

const isAdmin = (role: string | undefined) => role === 'ADMIN' || role === 'SUPERADMIN';

/** May this caller look at someone's app at all? Checked before the person is looked up. */
function viewAsCallerRefusal(callerRole: string | undefined): ViewAsAnswer | null {
  return isAdmin(callerRole) ? null : { kind: 'refuse', status: 403, code: VIEW_AS_FORBIDDEN };
}

/**
 * Who the request is for. Admin accounts can't be viewed (an ADMIN would get a SUPERADMIN's reads), nor can people
 * who've left or an unknown id. Someone without an activated account is still shown (user, 2026-12-28: "Open it
 * anyway"), under an id no real account has, so only what's kept against their staff record comes back.
 */
export function decideViewAs(callerRole: string | undefined, person: ViewAsPerson | null, hasLeft: (resignedAt: Date | null) => boolean): ViewAsAnswer {
  const refusal = viewAsCallerRefusal(callerRole);
  if (refusal) return refusal;
  const unavailable: ViewAsAnswer = { kind: 'refuse', status: 404, code: VIEW_AS_UNAVAILABLE };
  if (!person || hasLeft(person.resignedAt)) return unavailable;
  const { account } = person;
  if (account && isAdmin(account.role)) return unavailable;
  if (account?.activated) return { kind: 'swap', user: { id: account.id, email: account.email, role: account.role, teacherId: person.teacherId } };
  return {
    kind: 'swap',
    user: { id: `${NOT_SET_UP_USER_PREFIX}${person.teacherId}`, email: account?.email ?? '', role: 'USER', teacherId: person.teacherId },
  };
}
