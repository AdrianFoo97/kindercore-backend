# 0001. Session in an httpOnly cookie; the account is re-read on every request

- **Status:** Accepted
- **Recorded:** 2026-11-29

## Context
The app holds children's records, staff pay and appraisals. A token in `localStorage` can be read by any
script that gets onto the page (XSS), and a token's claims (role, linked teacher, "active") go stale the
moment HR demotes, deactivates or deletes someone.

## Decision
- The session is an **httpOnly cookie** (`kc_session`), set by login / account activation
  (`services/session.service.ts`). The response body carries only the user, never the token.
- **`authMiddleware` re-reads the `User` row on every request** — role, teacher link and "still active"
  come from the database, not the token. Demoting or removing someone takes effect on their next click.
- Requests that change data with the cookie must carry `X-Requested-With: KinderCore`
  (`middlewares/csrf.middleware.ts`); the frontend's `apiFetch` / `withSession()` add it.
- Signing out (`utils/signOut.ts`) clears the cookie and fully reloads the page. Admin screens sign out after 15 minutes idle.

## Consequences
- Scripts can't steal the session; revoking access is immediate.
- One extra database read per request (cheap at this scale).
- Any `fetch` outside `apiFetch` must use `withSession()` or it is refused. Bearer headers still work for scripts and tests.

## Alternatives rejected
- **JWT in localStorage** — exposed to XSS, and its claims are stale until expiry.
- **Trusting JWT claims for role** — a demoted admin keeps admin rights until the token expires.
