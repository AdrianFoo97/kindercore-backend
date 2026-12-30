# 0026. School events: two functions, Plan (`OPERATION_EVENTS_MANAGE`, kept) and Track (`OPERATION_EVENTS_TRACK`); a function may include another, expanded once in `rolesHeldBy`; a tracker's reads drop Planning events at the source

- **Status:** Accepted 2026-12-03 (`requirements/school-events.md` §15.2, BR-EV-48 to 57, AC-EV-46 to 53; agreed by the user
  2026-12-03). **Built** in v1.230.0 (2026-12-04, `98f4f6c`) and the role editor's "included" display in v1.231.0
  (`03e4c4f`; the catalog sends it as `functionIncludes`); both in production. **Extends 0002** (a function may include another) and **0022 / 0024** (who manages events, the
  stage-move gate, the switch). 0024's "one stage-move endpoint gated in the handler" stands, with a third kind of caller.
  **Superseded in part by 0079, for timetable shadowing only:** a named either-or gate, `shadowingSetter()` (planners or
  whole-school HR; the user's choice 2026-12-30). Every other gate still names one function, and `requireAnyView` stays
  rejected.
- **Recorded:** 2026-12-03

## Context
One function, "Manage school events", lets its holders do everything. The user wants planning (the Principal) apart from
following confirmed events (Supervisor, Operations Manager): trackers see Confirmed, Completed and cancelled events, move
stages, read the history and read / change notes, and never see a Planning event anywhere. Planning includes tracking. Custom
roles already hold `OPERATION_EVENTS_MANAGE` as `AuthRoleView` rows. The route checks (`requireView`) know one function per
route, and the static security check (`security.accessRules`) recognises a fixed list of gates.

## Decision
- **Keys.** `OPERATION_EVENTS_MANAGE` stays and becomes **"Plan school events"** (label and description from BR-EV-48), so
  every custom role that holds it keeps planning with no data change. New **`OPERATION_EVENTS_TRACK`**, "Track upcoming
  school events", Operation module.
- **A function may include others: `FUNCTION_INCLUDES`** in `constants/accessRoles.ts` (`{ OPERATION_EVENTS_MANAGE:
  ['OPERATION_EVENTS_TRACK'] }`), expanded **once, in `rolesHeldBy`** (`services/accessRoles.service.ts`), for built-in and
  custom roles alike. So `resolveGrants`, `requireView`, settings key access, notifications and `GET /me/permissions` all
  agree, and a route needing tracking is a plain `requireView('OPERATION_EVENTS_TRACK')`. An included function must be in the
  same module (a unit test). The role editor shows an included function ticked and fixed ("Included in Plan school events");
  the catalog (`GET /auth-roles/catalog`) carries `includes`.
- **Built-in roles** (code, so they change on deploy): Principal gets both (it holds every function but profit publishing);
  Supervisor gains Track; Operations Manager swaps Manage for Track (it loses planning — BR-EV-50, the user's choice).
- **Who the caller is, once: `eventsAccessOf(user)` → `'plan' | 'track' | null`** in `schoolEvents.service.ts`, replacing
  `mayManageEvents`; admins are `'plan'`. The pure rule `visibleTo(access, e)` (`schoolEvents.logic.ts`): a planner sees
  every event, a tracker every event that isn't Planning.
- **Gates.** Planning-only: `GET /check`, `GET /staff`, `GET|POST /copy-plan`, `POST /`, `PATCH /:id`, `DELETE /:id`,
  `POST /:id/confirm`, `POST /:id/cancel`, stage list writes, the `school_events_in_charge_moves_stage` setting.
  Tracking: `GET /` (every view), `GET /:id/history`, `PUT /:id/notes`, `GET /api/school-event-stages`. Unchanged and
  approved in `securityPolicy.ts`: `GET /coming-up`, `GET /:id`, `POST /:id/seen`, `POST /:id/stage` (their reasons gain
  trackers).
- **Planning never leaves a tracker's read.** Filtered at the source of each read, so everything derived from it (rows,
  counts, clash marks, the "Not confirmed in time" rank) is clean: the managers' list query, the clash pool of the event view,
  the history and notes (a Planning event is 404 "This event isn't available." — the staff wording, no title), the event view
  (a tracker on a Planning event falls through to the staff path, which 404s), the stage move (`moveStageRefusal` takes the
  access: a tracker on a Planning event gets 404, otherwise as a manager). The stage list's `eventCount` (it counts Planning
  events) goes to planners only.
- **The event view tells a tracker what they may do through the server's flags**: `canEdit`, `canConfirm`, `canCancel`,
  `canDelete` are false for a tracker; the screen follows them.
- **Pages** (user, 2026-12-03): **Upcoming Events** keeps `/operations/school-events` (Track; the event page
  `/operations/school-events/:eventId` too, the server deciding what a tracker gets); **Event Planning** is
  `/operations/school-events/planning`, with `/new` and `/:eventId/edit` (Plan). Without the function: the No access page.

## Consequences
- No data migration; no one but the built-in Operations Manager loses anything. A school whose only planner held Operations
  Manager has no planner until an admin gives someone the Principal role or a custom role with Plan (the requirement's edge
  case; only admins plan meanwhile).
- `FUNCTION_INCLUDES` is a new, general mechanism: the next "manage includes view" pair reuses it instead of a route that
  accepts two functions. Keep it shallow (one level, same module).
- The key's name (`…_MANAGE`) no longer matches its label ("Plan"). Accepted: renaming would rewrite `AuthRoleView` rows and
  every reference for no behaviour.
- Every new events read must use `eventsAccessOf` / `visibleTo`; a read that forgets leaks Planning to trackers. The security
  matrix carries one row per route and a tracker-sees-no-Planning sweep.

## Alternatives rejected
- **`requireAnyView(PLAN, TRACK)` on tracking routes.** A new gate the static checks and `arch:gen` must learn, and every
  screen check would repeat "track or plan" — the rule in many places instead of one.
- **A new key for Plan and a migration of `AuthRoleView` rows.** Data work and a rollback hazard for a label.
- **Listing Track on each planning role instead of an include.** A custom role with Plan but not Track would plan but not open
  Upcoming Events (BR-EV-49 says it may), and the two ticks could drift.
- **Refusing `view=year` (403) to trackers instead of filtering.** A second rule per view; filtering at the source covers
  every view, including any added later.
