# KinderCore — Known debt and gaps

> Maintained by the **`architect` agent**. Real smells in the current code: don't be surprised by them, don't make them
> worse, fix them when you're already in the area (and remove the entry when fixed).

## Debt

### `compensationData` is module-level mutable state
`TeacherCompensationPage.tsx` exports a `compensationData` object that `useCompensationData()` **mutates during render**;
`TeacherPayPage` reads from it — rendering one component mutates state another depends on (race conditions, stale reads,
untestable). **Fix direction:** each consumer owns its state via React Query; kill the module-level object.

### Paired admin / teacher pages drift independently
`TeacherCareerPage` ↔ `TeacherMyCareerPage`; `TeacherCompensationPage` ↔ `TeacherPayPage` — same data, two JSX trees, two
evolution paths. **Fix direction:** one data hook per domain + two thin views (admin desktop / teacher mobile).

### Per-file palettes / inline-style drift
Many pages define their own `const C = { violet: '#7c3aed', … }` with subtle drift. **Fix direction:** one source of truth —
CSS variables in a `tokens.css`, or one TS module everyone imports (see `kindercore-frontend/docs/UI-CONVENTIONS.md` §2).

### Nested component definitions cause subtree remount
Some pages (e.g. `TeacherProfitBonusPoolsPage`) declare child components inside the render function → React remounts the
subtree on every state change. The `kc-stagger` one-shot is a symptom patch. **Fix:** move them to module scope.

### `/teachers/:id/*` serves two audiences
`/teachers/:id` is the admin edit page; `/teachers/:id/home` is the staff app — same prefix, different audiences, kept apart
only by authorisation. **Future:** `/admin/teachers/:id` for editing, `/app/:teacherId/…` for the app. Big refactor — flag
risk before touching call sites.

### `mock: true` flags ship to production
Career readiness ships `supervisorApproval: { approved: false, mock: true }` (and similar on `safety`). **Either** build the
real feature **or** hide the gate when `mock` is true — never ship a visibly fake gate.

### Migrations live in `server.ts`
See decision record 0009 — no migration history, a very long `server.ts`. Revisit if the team or data grows.

### Vulnerable packages (found 2026-11-30 by the security check)
`npm audit` (production dependencies) — high / critical issues, most with a fix available:
- **Backend (9 high, 1 critical):** proxy-addr (critical), body-parser, brace-expansion, drizzle-orm, ip-address, multer, mysql2,
  nodemailer, path-to-regexp, zod.
- **Frontend (9 high):** vite, react-router / react-router-dom, postcss, nanoid, browserslist, source-map-js, zod, **xlsx (no fix —
  consider replacing it, e.g. with `exceljs`, or isolating its use)**.
**Fix direction:** upgrade in a dedicated change (some are major versions — vite, react-router — so run the full suite), then
re-run the security check. Until then pushes are blocked unless the user accepts them as known debt
(`security-check.cjs --accept-current-packages` → `.claude/security-baseline.json`).

## Missing features
Moved to the product backlog — [`requirements/BACKLOG.md`](requirements/BACKLOG.md) (owned by the business-analyst).
