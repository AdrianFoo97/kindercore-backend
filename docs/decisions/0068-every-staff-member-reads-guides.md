# 0068. Every staff member reads the how-to guides and keeps their own favourites, whatever their access role

- **Status:** Accepted, superseded in part by 0076 (2026-12-31: which guides each reader gets). Accepted (the user, 2026-12-29: Guides was missing from one person's bottom bar because her access role
  has no Operation module; asked how it should work, "Every staff member gets Guides". Built 2026-12-29 on `dev`).
  A narrow exception to 0002 (access by access roles): reading guides follows having a staff record, not a role.
  **Superseding in part proposed: 0076** (which guides a reader sees, by category and position; the gate stays).
- **Recorded:** 2026-12-29

## Context
The staff app's bottom bar showed Guides only to people whose access role included the Operation module, so some staff
had four tabs and others five. The guide reads themselves (`/sop-templates`, `/sop-steps`, `/sop-sections`,
`/sop-categories`, `/sop-revisions`) were already open to any signed-in user. Only the favourites
(`/sop-favorites`) and the frontend routes were behind the Operation module.

## Decision
- **One gate, `guidesReader()`** (`src/middlewares/auth.middleware.ts`). It lets in anyone with a staff record
  (`req.user.teacherId`) and admins. Anyone else needs the Operation module, with the same 403 as `requireModule`.
- **What it covers:** `GET` / `PUT` / `DELETE /api/sop-favorites…` (`src/routes/sop-favorites.routes.ts`). The handlers
  only ever touch the caller's own favourites.
- **Frontend:**
  - The Guides tab is no longer behind the Operation module (`components/common/TeacherMobileNav.tsx`).
  - `RequireGuides` (`components/common/RequireModule.tsx`) gates `/operations/sops`, `/operations/sops/:templateId`
    and `…/poster`. It lets in a staff record, a View Staff App window, or the Operation module.
- **Unchanged:** writing, authoring (`/operations/sops/author`), propose and My suggestions keep the Operation module
  gate. The guide reads stay open to any signed-in user.

## Consequences
- Every staff member has the same bottom tabs, and a new hire can read guides on day one without a role being set up.
- "Has a staff record" is now a reason to read something. It is not a job title (0002 still holds), but it is not
  configurable either: a school can't hide guides from some staff. Guides hold how-to steps, not personal data.
- The security matrix's "no-module teacher" case now expects 200 on `/sop-favorites`, not 403.
- In View Staff App (0067) the favourites read answers as the person; adding or removing one is refused as a write.

## Alternatives rejected
- **Give the Operation module to every role:** it would also open Operation's other screens (incidents management,
  the planner, events) to everyone.
- **A separate "Read guides" function on each role:** configurable, but every role would need it ticked to give the
  same tabs everyone. The user wanted Guides for all staff.
