# 0084. Every async gate is wrapped in `asyncMiddleware`; Express 4 stays for now

- **Status:** Accepted (architect, 2026-12-31). Built in 1.270.1 on `dev`, as a fix from the full security audit. Not yet
  committed or released.
- **Recorded:** 2026-12-31

## Context
Express 4 (`package.json`: `^4.19.2`) never looks at the promise an async middleware or handler returns. When one throws,
nothing calls `next(err)`, so either:
- the request hangs with no reply; or
- the rejection reaches `startup.ts`, which exits the process on `unhandledRejection`. The whole school's API, the public
  forms and the door readers then go down.

Controllers have always been wrapped in `asyncHandler` (`utils/asyncHandler.ts`). Most gates were not. The full audit
(2026-12-31, finding 3) showed one request taking the server down: `PATCH /api/settings/constructor` made `settingKeyOwner`
throw (`settingKeyAccess` found the prototype's `constructor`), and the rejection went unhandled. That bug is fixed with
`Object.hasOwn`. Any other throw in a gate (a database error, a missing field) would have done the same.

## Decision
- **`asyncMiddleware(fn)`** in `src/utils/asyncHandler.ts` wraps an async middleware: `fn(req, res, next).catch(next)`. A
  failure goes to the error handler in `app.ts`, which answers 500.
- **Every async gate is built with it.** That is 19 today: five in `auth.middleware.ts` (`requireModule`, `requireAnyModule`,
  `requireView`, `selfOrModule`, `guidesReader`), `settingKeyOwner`, and 13 in `teamAccess.middleware.ts` (`teamRule`, so
  `selfOrTeam` / `teamMember` / `teamPay` / `selfOrTeamPay`, and every other async gate there).
- **Controllers keep `asyncHandler`.** It is the same wrapper without `next` for the handler, and the architecture reader
  (`src/architecture/analyze.ts`) expects it.
- **A middleware may catch its own errors instead,** with `try / catch` → `next(err)`, as `authMiddleware` and
  `readerOrStaffMiddleware` do. Nothing else is allowed: an async function passed to Express unwrapped is a bug.
- **A synchronous gate stays synchronous** (`ownTeacher`, `boardPhotoLink`, `logSensitiveAccess`). Express 4 catches a
  synchronous throw.

## Consequences
- A failing gate answers 500 like a failing controller, and the process keeps running.
- Every new async gate must remember the wrapper. Nothing checks it yet. A unit test that scans `src/middlewares/` and the
  route files for an `async` middleware that isn't inside `asyncMiddleware` (or a `try / catch` that calls `next`) would make
  this a check. That test is the tester's to add.
- Moving to Express 5, which passes a rejected promise to `next` itself, would make both wrappers unnecessary. They do no
  harm there, so they can be removed later, in one change.

## Alternatives rejected
- **Upgrade to Express 5 now.** It would fix this everywhere at once, but it changes path matching (`path-to-regexp` 8),
  `req.query`, and other things across every route file (about 535 `asyncHandler(` uses) and the architecture reader. That is too large for a security fix.
  Plan it on its own.
- **`express-async-errors`** (a package that patches Express's router). It changes Express behind the code's back, and it
  is one more dependency to keep safe. An explicit wrapper is plain to read and review.
- **A `try / catch` in every gate.** It repeats the same lines 19 times, and a new gate can forget it just as easily.
