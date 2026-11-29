# 0002. Access = modules + functions through access roles — never by job title

- **Status:** Accepted
- **Recorded:** 2026-11-29

## Context
Kindergartens organise people differently, and job titles change (a teacher acts as supervisor, a principal
covers HR). Code that says "if position is Supervisor" breaks every time, and can't be fixed without a deploy.

## Decision
- **Modules** (`constants/authModules.ts`) are the big areas — one per Navbar menu (Marketing, Students, HR,
  Finance, Operation, Analysis, Tools). **Functions** (`constants/accessRoles.ts` `ACCESS_FUNCTIONS`) are finer
  actions inside a module, checked with `requireView` / `hasView`.
- An **access role** grants modules + functions. Built-in roles live in code; admins build their own in Settings.
  A person can hold **any number of roles** (`UserAuthRole`), plus their position's role (`Position.authRoleId`).
- Every signed-in endpoint has a **"who" rule** after `authMiddleware` (module, function, self / team, or admin).
  The few endpoints open to any signed-in user are listed, with a reason, in `src/tests/securityPolicy.ts`.
- A function is added to `ACCESS_FUNCTIONS` only once a check for it exists; a built-in role only when what
  makes it different is really checked.

## Consequences
- Admins change who can do what without a deploy.
- Every new endpoint must pick its rule deliberately — the security tests fail otherwise.
- Settings / Admin / Developer pages stay ADMIN / SUPERADMIN only (above the role system).

## Alternatives rejected
- **Rules by position / job title** — brittle, not configurable.
- **A free-form, admin-edited permissions catalog** (the old `AuthView`) — it could promise access the code
  never checked; retired in favour of the code-defined list.
