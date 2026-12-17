# 0035. Selling KinderCore by subscription: one database per kindergarten, a signed licence checked in every gate, a separate vendor app

- **Status:** Proposed — parked (billing out of scope for now; user 2026-12-14). Nothing here is to be built yet. It stays
  the direction, and today's work must not close it off: see "Keep it sellable" in `ARCHITECTURE.md` and the entries tagged
  *Selling* in `KNOWN-DEBT.md`.
- **Recorded:** 2026-12-14 (brought in line with `requirements/subscriptions.md` the same day)
- **Touches:** extends 0001 (session bound to its kindergarten), 0002 (a plan layer above access roles — admins no longer
  bypass it), 0005 (a second test database to prove isolation), 0008 (a vendor-set AI allowance, vendor keys only);
  supersedes 0009 **in part** once step 4 lands (migrations run per kindergarten at deploy, not at start-up) — that step
  gets its own superseding record.
- **Requirement:** `requirements/subscriptions.md` (business-analyst; Draft, BR-SUB-1 to 88). It wins on business rules
  (packaging, prices, lifecycle, who sees what); this record says how. Its §13 listed six places where the first version
  of this record differed — all six now follow the requirement (limits are never caps; what was set keeps running in
  read-only; public forms keep accepting; no payment messages to staff; export and read by the owner and SUPERADMINs, also
  after cancelling; no valid licence leaves the core full).

## Context
The user wants to sell KinderCore to other kindergarten owners in Malaysia as a subscription priced by module. Words used
here: **account** (the owner, who is billed) → **kindergartens** → **branches**. One owner may own several kindergartens.
The vendor sets each customer up (self sign-up later); no trial; 14 days' grace after a missed payment, then paid add-ons
are read-only while the core and data export never lock; on leaving, data is deleted 90 days after the cancellation date.
The packaging (BR-SUB-10 to 24): a **core** that never locks (settings, users and access roles; children's records,
enrolment, attendance with the RFID reader, onboarding; reporting an incident; a basic staff list and the staff app's
Home; Help & feedback; data export) and four add-ons — **Marketing, HR, Operation, Finance & Analysis**. Tools isn't sold:
its forms and templates go with Marketing and HR, bug reports and feature requests become Help & feedback in the core.
Price is per kindergarten by **children band**; branches, staff and sign-ins are unlimited. The number of customers is
unknown and it must scale (plan for hundreds of kindergartens).

What the code is today (checked 2026-12-14):
- **One school per deployment.** No school or tenant id on any of the 95 tables in `src/db/schema.ts`. `db` and `pool`
  are module-level singletons (`src/db/client.ts`, `connectionLimit: 5`), imported by ~190 files.
- Migrations run at start-up (`runMigrations()` in `src/server.ts`, ADR 0009); building a schema from empty takes ~100 s
  (`.claude/scripts/check-migrations.cjs`). Four timed jobs start in `server.ts` (appraisal scheduler, timetable
  publisher, event reminders, personal-task clean-up).
- Access: seven modules (`constants/authModules.ts`), functions in code (`ACCESS_FUNCTIONS`, `constants/accessRoles.ts`),
  worked out once in `rolesHeldBy` → `resolveGrants`. ~224 `requireModule` / `requireAnyModule` / `requireView` /
  `selfOrModule` gates in `src/routes`; `isAdminRole` lets ADMIN / SUPERADMIN past all of them. The frontend reads
  `GET /api/me/permissions` (`usePermissions` → `hasModule` / `hasView`, `RequireModule` / `RequireView`); the Navbar hides
  what isn't granted.
- Per-process state that assumes one school: `sseClients` / `broadcast` (`src/sse.ts`) send to everyone connected;
  `lastRecorded` (`services/accessLog.service.ts`) and `modelLists` (`controllers/ai.controller.ts`) are keyed without a
  school; upload folders are one `UPLOAD_ROOT` / `PRIVATE_UPLOAD_ROOT`; CORS allows one `FRONTEND_URL`; the Google OAuth
  redirect is one `GOOGLE_REDIRECT_URI`; secrets are sealed with one `SECRETS_KEY` / `JWT_SECRET`.
- The school's identity is in the frontend code: name, logo and colours on the public forms, link-preview tags,
  `/enquiry` and the default message templates. There is no school-name or logo setting. The product name KinderTech is
  separate. Found in the 2026-12-14 audit; listed in `KNOWN-DEBT.md`.
- AI (`services/ai/`): four features in `registry.ts` (`pnl-reading`, `message-rewrite`, `guide-poster` — an image,
  `career-mission-reading`), a school-set monthly limit, every request logged (`AiRequest`), keys set in Settings → AI.
- Production: SPA on `www.kindertech-cloud.com`, API on `api.kindertech-cloud.com`, on Hostinger behind its CDN (the two
  traps in `SECURITY.md`); each deploy builds into a new folder.

## Decision

### 1. Keeping customers apart — one database per kindergarten, one shared app
- **The unit of isolation is the kindergarten**: one MySQL database each, holding exactly today's schema (a kindergarten
  is exactly what one deployment is today — a school with branches; BR-SUB-2). The **account** exists only on the vendor
  side (§3): it groups an owner's kindergartens. Branches stay inside the kindergarten's database (`company_branches`).
  Locations run as one business are branches of one kindergarten; separate businesses are separate kindergartens,
  decided at set-up (BR-SUB-4). Today's database simply becomes account 1's first kindergarten — no data is moved.
- **An owner with several kindergartens** has one sign-in per kindergarten at first; one sign-in with a "Switch
  kindergarten" list (read from the vendor side) comes in step 7 (BR-SUB-6). The owner is SUPERADMIN of each (BR-SUB-7).
- **How a request finds its database** (step 4):
  1. Each kindergarten has its own host, `<slug>.<customer domain>`, serving the SPA **and** `/api` on the same origin
     (a reverse proxy routes `/api` to the app). One frontend build for everyone; anything per-kindergarten (name, logo)
     is fetched at run time, so a cached `index.html` is the same for every host.
  2. `tenantMiddleware`, the first thing after the body parsers in `app.ts`: exact-match the `Host` against the registry
     (vendor database, cached ~60 s). Unknown host → 404 without touching any school database. A kindergarten being
     migrated or deleted gets its own plain answer.
  3. A connection pool per kindergarten database from a small LRU (2–3 connections each, closed when idle).
  4. `tenantContext.run({ kindergartenId, db, pool, licence }, next)` (`AsyncLocalStorage`).
  5. `src/db/client.ts` keeps its exports: `db` and `pool` become thin proxies that forward to the current context's
     instances and **throw when there is none** — never a default database. The ~190 importers don't change.
     Transactions already pass `tx` explicitly. Context can be lost across some stream callbacks; that's why the
     middleware sits after the body parsers, and a test proves the context survives every middleware.
- **What else must become per-kindergarten** (all in step 4): SSE clients (a set per kindergarten — today `broadcast`
  would send one school's events to another's screens); the module-level caches above (key by kindergarten); upload
  folders (`<root>/<kindergartenId>/…`); CORS = the request's own host only (never a `*.domain` wildcard — every customer
  is the same "site" for SameSite purposes); rate-limit keys (prefix the kindergarten); the four jobs (`forEachKindergarten`
  runs each job inside each kindergarten's context, a few at a time, and one failure doesn't stop the others).
- **Sessions** (extends 0001): the JWT carries the kindergarten id; `authMiddleware` refuses (401) a token whose
  kindergarten isn't the host's. The cookie stays host-only and becomes `__Host-kc_session` (Secure, `Path=/`, no
  `Domain`), so one customer's host can't set a cookie for another.
- **Secrets**: each kindergarten's secrets are sealed with a key derived from the master key and the kindergarten id, so a
  database copied to the wrong place can't be decrypted.
- **Migrations** (step 4; supersedes 0009 in part): the same idempotent steps from `server.ts`, run per kindergarten at
  deploy by a `migrate --all` command (a few at a time), each recording its `schemaVersion` in the registry. The app serves
  a kindergarten only when its version matches ("Updating — back in a few minutes" otherwise); one failure holds that
  kindergarten, not the others. `check-migrations.cjs` stays the release check (it is per database already).
- **Backups, moving and deleting one customer**: one dump per kindergarten database plus its upload folder; restoring,
  moving or deleting one customer is one database and one folder, then a registry change (the registry records the
  database server, so customers can later be spread over several).
- **When to change this:** spread over more database servers when one server holds a few hundred kindergartens (each is
  95 tables — table cache and open-file limits are the warning sign) or when one customer is much bigger than the rest.
  A shared database with an id on every row is reconsidered only if per-database overhead dominates at thousands of very
  small customers — not expected.

### 2. Entitlements — what a kindergarten has paid for
- **Catalog in code** (`constants/planFeatures.ts`, like `ACCESS_FUNCTIONS`): each sellable feature = key, label, a
  one-line "what it does" (for the lock screen), and the modules and/or single functions it switches on (BR-SUB-21);
  `core: true` for what never locks. Starting entries: `CORE`, `MARKETING`, `HR`, `OPERATION`, `FINANCE_ANALYSIS`.
  A function listed in no feature follows its module's feature. **TOOLS belongs to no feature**: each Tools route names
  its own feature with `requirePlan` (templates and the enquiry form → Marketing, the job application form → HR, bug
  reports and feature requests → core, BR-SUB-14), and the sweep test (below) fails for a Tools route that doesn't.
- **Three states per add-on** (BR-SUB-16, 17): `FULL`, `READ_ONLY`, `LOCKED`. The core is always `FULL` before deletion
  (BR-SUB-12), except in Cancelled (below).
- **The licence** — signed by the vendor, one per kindergarten:
  `{ v, keyId, licenceId, serial, accountId, kindergartenId, host, issuedAt, status: SETUP | ACTIVE | CANCELLED,
  features: [...], paidUntil, readOnlyFrom, cancelledFrom?, deleteOn?, owner: { email }, ai: { usesPerMonth,
  topUps: [{ month, uses }] } }`.
  - **No branch or children limits** (BR-SUB-36, 88): a children band is a price step worked out on the vendor side from
    the count on the invoice date, never a cap. Enrolling, reactivating a child or adding a branch is never refused
    because of the plan.
  - `paidUntil` is the last day covered (a month end for monthly billing, BR-SUB-48). `readOnlyFrom` is set by the vendor
    side: normally the 15th day after the due date (due 1 March → 15 March, BR-SUB-62, 64), later when vendor staff move
    it (BR-SUB-67 — a new licence, recorded on the vendor side). A part payment leaves `paidUntil` where the oldest unpaid
    invoice starts (BR-SUB-51); account 1's RM0 invoices keep it current (BR-SUB-85).
  - Overdue and Read-only aren't stored: worked out from the dates against today in Malaysia (`malaysiaDate`,
    `services/staffAccess.service.ts`), so the change at 00:00 needs no job. `CANCELLED` takes effect on `cancelledFrom`.
- **Where it lives and why the app trusts it:** a one-row `Licence` table in the kindergarten's own database holding the
  payload exactly as signed (text) and an Ed25519 signature (Node `crypto`). The vendor's **private** key lives only on
  the vendor side (step 1: the user's machine, backed up offline); the app holds only the **public** keys, in code, by
  `keyId` so a key can be rotated (an env override only when not production, for tests). Accepted only if the signature
  is good, `kindergartenId` / `host` match, and `serial` is higher than the stored one (no rollback; a bad licence never
  replaces a good one). The licence is self-authenticating, so `PUT /api/licence` can take a new one from anyone; a bad
  one is refused and changes nothing. No kindergarten screen or request can change it (BR-SUB-25, 27). At start-up, a
  licence in the `LICENCE` env var is copied in when newer (how the first one gets installed). The app never needs the
  vendor side to answer a request, so a vendor-side outage never changes a kindergarten's state (§10 of the requirement).
- **No valid licence** (only before the first install, or a damaged row): the **core stays full** and the add-ons are
  `LOCKED`, with a loud `[LICENCE]` warning at start-up and on the Subscription page — never anything that stops
  attendance or incident reporting (BR-SUB-12, 13).
- **One copy of the rule:** pure `services/plan.logic.ts` — `planState(licence, today)` → the kindergarten's state
  (`SETUP`, `ACTIVE`, `OVERDUE`, `READ_ONLY`, `CANCELLED`) and each feature's `FULL` / `READ_ONLY` / `LOCKED`;
  `moduleInPlan`, `functionInPlan`, `aiUsesLeft`. Read once per request (cached per kindergarten ~60 s) into the context.
- **Enforcement — the plan comes before the admin bypass** (BR-SUB-18, 19):
  - `requireModule`, `requireAnyModule`, `requireView`, `selfOrModule` check the plan **first, for everyone including
    ADMIN / SUPERADMIN**, then the role as today. So all ~224 gates enforce it at once.
  - Routes whose "who" rule isn't module-based (team / self rules, `adminMiddleware` settings pages, any-signed-in, the
    public forms) get `requirePlan(FEATURE, …)` in their chain, or are listed as core with a reason in
    `securityPolicy.ts` (`PLAN_CORE`, like `APPROVED_PUBLIC`). A page needing two add-ons (an Analysis report reading
    Marketing data, the Talent matrix needing HR — BR-SUB-23, 24) uses `requirePlan(A, B)`: every one must allow it, and
    the refusal names the missing one.
  - `resolveGrants` drops modules and functions that are `LOCKED`, so everything built on it agrees: team rules,
    notifications' audiences, settings key access, `GET /api/me/permissions`.
  - Refusals are distinct from role refusals: **403 `{ code: 'NOT_IN_PLAN', feature }`** and **403 `{ code:
    'PLAN_READ_ONLY', feature }`**. The server's message is the same for everyone and says nothing about payment
    ("Read-only for now. Ask your admin.", BR-SUB-69); the browser adds the why and how-to-pay only for the people
    allowed to see billing (below).
- **Read-only** (BR-SUB-17, 64, 65): for a `READ_ONLY` feature the plan check lets `GET` / `HEAD` through and refuses
  every other method, except the routes listed in `PLAN_READ_ONLY_ALLOWED` with a reason: `POST`s that only read (search,
  export), and the **public enquiry and job application forms** (`POST /api/leads`, `POST /api/candidates`,
  `POST /api/candidates/:id/resume`), whose entries then wait read-only. Sensitive reads are still logged (BR-SUB-20).
- **Timed jobs and notifications follow what was already set** (BR-SUB-65, 72):
  - Each job declares its feature and a kind. **Carries out what was set** (timetable publisher, event reminders): runs
    when the feature is `FULL` or `READ_ONLY`. **Creates new work** (appraisal scheduler — it makes appraisals someone
    must then fill in): runs only when `FULL` (to be confirmed with the analyst; see Consequences). Neither runs for a
    `LOCKED` feature, and nothing runs on its own once `CANCELLED`. Privacy clean-ups (leavers' personal tasks, old
    notifications, the access log) always run.
  - Each notification event in `notifications.logic.ts` names its feature; `notifyEachPerson` sends nothing for a
    `LOCKED` one. In read-only the only events left are those of what keeps running (a timetable going live, a
    confirmed event's reminder), and they are sent.
- **AI** (BR-SUB-22, 40 to 44; extends 0008): each `AI_FEATURES` entry names its add-on and a `uses` weight (1; the image
  feature `guide-poster` = 5). `runAiTask` refuses when the add-on isn't `FULL` or when this month's weighted uses
  (counted from `AiRequest`, Malaysia month) reach `usesPerMonth` + this month's top-ups — with the reset date; nothing is
  charged automatically. The vendor's keys only: Settings → AI's provider keys become vendor-only (env), and the school's
  own monthly limit can only be lower.
- **Who sees what about the plan** — one server rule, `planViewFor(user)`, shapes the `plan` part of
  `GET /api/me/permissions` ("send only what the screen shows"):
  - **Everyone:** each feature's state, so locked and read-only screens can be drawn — never a price, invoice or payment
    state (BR-SUB-33).
  - **Admins:** also what's included and this month's AI uses and what's left (BR-SUB-26, 43), on a read-only
    **Subscription** page in Settings.
  - **The owner** (the signed-in user whose email is the licence's `owner.email`; BR-SUB-7) and the billing contacts
    (email only, from the vendor side): the overdue and read-only notices, the dates and how to pay.
  - The requirement isn't settled on whether admins also see the overdue banner and how to pay (BR-SUB-63, 69 say yes;
    BR-SUB-33 / Q13 say billing is the owner's): it is one line in `planViewFor` either way.
- **Locked, not hidden** (BR-SUB-28 to 32): a `LOCKED` module stays in the Navbar with a lock for admins, the owner and
  anyone whose roles include it; its pages open a "Not in your plan" screen (the feature's one line, **Ask for an
  upgrade** for admins and the owner — a recorded request passed to the vendor; **Ask my admin** for others — one
  in-app notification per person per add-on per 30 days). People whose roles don't include it see what they see today.
  `READ_ONLY` pages open with their write actions disabled with the reason. The designer specs the look before it is
  built.
- **Access roles page** (BR-SUB-28, 29): `GET /auth-roles/catalog` marks each module / function `inPlan`; saving a role
  or a person's roles refuses to **add** one that isn't (403 `NOT_IN_PLAN`). Grants already stored are kept and do
  nothing while locked (filtered in `resolveGrants`), so buying the module again brings them back.
- **Data export** (core; BR-SUB-71, 78, 79): only the owner and the kindergarten's SUPERADMINs, after signing in again;
  every table by area as spreadsheet files plus the uploaded files, locked add-ons' data included, as one archive built
  in the background; the download link expires after 7 days; every export is logged. Works in every state before
  deletion.
- **Cancelled** (BR-SUB-72 to 75): from `cancelledFrom`, `authMiddleware` admits only the owner and SUPERADMINs; for them
  every feature the kindergarten held, core included, is `READ_ONLY`, export works, and the deletion date shows on every
  screen. The attendance reader is refused and no job runs. On `deleteOn` the vendor side drops the database and upload
  folder and keeps a deletion record without personal data; backups age out within 30 days. Reactivation within the 90
  days is a new licence.
- **Vendor-only pages** (BR-SUB-15, 87): Backend Architecture, Database Design, the Test Catalog and the Settings test
  tools are never served by a production kindergarten, account 1 included — only on dev / test, and later from the
  vendor app.

### 3. The vendor side (control plane)
- **Same repository, separate process, separate database, separate host.** `src/vendor/` with its own entry point,
  database (`kc_vendor`) and host (not under the customers' wildcard; IP-restricted where possible). It reuses the
  migration runner, licence code and types; only this process holds the licence private key and the payment secrets, so a
  compromised customer app can't mint a licence.
- **Holds:** `Account` (exactly one owner, BR-SUB-1), `BillingCompany` (legal name, SSM or business registration number,
  TIN, SST number, address, billing email — the buyer details e-invoicing needs, BR-SUB-45), `Kindergarten` (account,
  its billing company — the account's by default, slug / host, database server and name, status, `schemaVersion`, dates),
  `Subscription` + lines (add-ons, band, term, discount with reason and end date), `Invoice` and `CreditNote` (one invoice
  per kindergarten per period, addressed to its billing company; own number sequence, never changed or deleted; whole sen;
  BR-SUB-46, 47), `Payment` (append-only: method, reference, amount, who recorded it or which provider event),
  `PaymentEvent` (provider event id unique), `Receipt`, `LicenceIssued` (history), `Usage` (active children on each
  invoice date, AI uses), `UpgradeRequest`, `SupportAccess`, `VendorOperator` and `VendorAudit` (append-only; who, when,
  before and after). Invoices, receipts and credit notes are kept after a customer's data is deleted (BR-SUB-58).
- **Usage reaches the vendor without personal data:** the kindergarten app answers a usage request signed by the vendor
  key (same key pair, short-lived) with counts only — active children (`Student` with no `withdrawnAt` and a `startDate`
  on or before the date, BR-SUB-35) and AI uses. Until step 3 the count shows on the Subscription page.
- **Vendor operators are not school users** (BR-SUB-86). They sign in to the vendor app only (password + TOTP; roles
  Owner / Billing / Support) and have no `User` row in any kindergarten. A school's SUPERADMIN never reaches the vendor
  app. Seeing a kindergarten's data needs its owner's or a SUPERADMIN's permission, for 24 hours, read-only, every screen
  logged and readable by its admins (BR-SUB-80, 81) — built after step 4.
- **Provisioning** (manual in step 3, automated in step 6): create the database → run migrations → issue and install the
  licence (`SETUP`) → invite the owner (the existing invite / activate flow) → add the host to the registry and DNS.
  Self sign-up later = a public form calling the same provisioning after the first payment.
- **Help & feedback** (core): bug reports and feature requests stay in the kindergarten's database (its admins see
  their own, Q18) and are forwarded, without personal data beyond the sender's name, to the vendor's support inbox from
  step 3.
- **Migrations on every customer:** §1, run from the vendor side at deploy, with a per-kindergarten result list.

### 4. Payment (technical side)
- **The invoice is the centre**, issued by the vendor app; how it gets paid is a detail. Steps 1 to 3: bank transfer or
  DuitNow against the invoice, then **Mark paid** (reference, date, proof file, who) → a receipt, and a new licence with
  the new `paidUntil` / `readOnlyFrom` issued and pushed.
- **Online payment** (step 5) through one adapter interface (`PaymentProvider`, like `AiClient` in ADR 0008): "pay this
  invoice" by a hosted payment page (FPX / DuitNow / card), then automatic monthly charges (card, or a direct-debit
  mandate) once proven (BR-SUB-50). **Shortlist — to be checked, not assumed:** Stripe (whether a Malaysian account can
  take FPX on invoices or subscriptions, fees, payout time), Curlec by Razorpay (FPX direct-debit mandates for automatic
  monthly charges without a card, card recurring, webhooks, sandbox), Billplz (FPX bills and any recurring option).
  Choose on: FPX and card fees, recurring without a card, signed webhooks, test mode, payout time, merchant sign-up time.
- **Webhooks** reach the vendor app only: verify the provider signature, insert the provider's event id into
  `PaymentEvent` (unique) and process in the same transaction — a repeat is a no-op. Our own calls to the provider carry
  an idempotency key (the invoice id + attempt). The provider is never the source of truth for entitlement: only a
  recorded `Payment` issues a licence. A chargeback makes the invoice unpaid again from its due date (BR-SUB-56) — a new
  licence with earlier dates.
- **A failed payment** changes nothing by itself: the kindergarten runs to `paidUntil`, is Overdue during the grace, then
  read-only from `readOnlyFrom` (worked out from dates). Cancelling for a long debt is never automatic (BR-SUB-68).
  Notices go to the owner and billing contacts (requirement §9). Paying issues a new licence and unlocks within a minute.
- **Tax and e-invoicing — must be checked with the user's accountant:** whether and from when the user's business must
  issue e-invoices through LHDN's MyInvois, and whether service tax applies. The buyer details are collected from day one
  (`BillingCompany`) and invoices are stored as structured data, so submitting them later is an add-on.

### 5. Hosting
- **Steps 1 to 3 stay on Hostinger**, one deployment per customer (§6). Before signing customer 2, check on the user's
  plan: how many Node.js apps and MySQL databases it allows, subdomains and their TLS, and whether the CDN can be kept off
  the API host. The production hosting traps in `SECURITY.md` apply to every customer deployment (no file extension at the end of a
  signed-in API route; uploads outside the build folder — one folder per customer).
- **Step 4 moves to a VPS** (Hostinger's or another; Malaysia or Singapore region — check the PDPA position, R2 in the
  requirement) with nginx: wildcard DNS `*.<customer domain>`, a wildcard certificate (Let's Encrypt by DNS challenge —
  needs a DNS provider with an API), same-origin `/api`, MySQL tuned by us (connections, table cache, binlog for
  point-in-time restore). A shared-hosting plan generally can't create databases from the app or give that control.
- **Managed cloud** (managed MySQL with automatic backups and failover, app on two machines) when customers or a contract
  need an uptime promise, or the VPS runs past about half its memory / CPU at peak.
- **Backups:** nightly dump per kindergarten database + upload folder, encrypted, copied off the server; kept 30 days, so
  data deleted 90 days after the cancellation date is gone from backups by day 120 (BR-SUB-74; the terms must say so).
- **Cost drivers:** server memory (the app ~one Node process; MySQL's buffer pool shared by all databases), storage
  (databases, uploads, off-site backups), AI tokens (the largest variable cost — capped by the allowance), payment fees
  per transaction, email sending, the DNS / certificate setup. Prices to be checked when choosing.

### 6. Order of build — each step ships on its own
1. **Plans in the app + customer 2 on its own deployment.** §2 complete except export (catalog, licence table and checks,
   plan before the admin bypass, `requirePlan` + `PLAN_CORE` + `PLAN_READ_ONLY_ALLOWED`, read-only, jobs / notifications,
   AI allowance, Access roles, locked-not-hidden, the Subscription page, vendor-only pages) and a licence-signing script
   run on the user's machine. The user's school is account 1 with every add-on (RM0 invoices), its licence installed
   **before** the release that enforces it. Customer 2 = a second Hostinger deployment (own host, database, upload
   folders, env, licence). Manual invoices; bank transfer / DuitNow.
2. **Data export and Cancelled** (§2): the export, the Cancelled sign-in rule, deletion at 90 days by a written runbook.
3. **Vendor app v1:** accounts, billing companies, kindergartens, subscriptions, invoices and credit notes, Mark paid,
   receipts, licence issue / push, usage, upgrade requests, Help & feedback inbox, operators with TOTP, audit. Replaces
   the script and the spreadsheet.
4. **Shared app, one database per kindergarten** (§1), on a VPS; existing deployments fold in by pointing the registry
   at their databases — the same schema, no data move. Migrations per kindergarten at deploy (new record superseding
   0009 in part). Isolation tests. Then vendor support access with permission (§3).
5. **Online payment** (§4) and automatic notices; MyInvois if the accountant says so.
6. **Automatic provisioning** from the vendor app; then self sign-up.
7. **Owners with several kindergartens:** one sign-in, switch list (BR-SUB-6), account-wide reports.

## Consequences
- Isolation is by database, so a missed `WHERE` can't show one school's children to another; the risky code is small
  (host → registry → context → proxy) and testable. Backups, restores, moves and deletion are per customer.
- Steps 1 to 3 need no change to how data is reached; step 4's database is the same, so folding deployments in moves no
  data.
- Admins lose their bypass for add-ons not paid for — a deliberate change to 0002's "admins bypass everything".
- Kindergartens grow without a cap; only the price follows (by band, on the vendor side). AI is the one thing that stops
  at a number.
- **Tests to add (Test Catalog entries with each):**
  - Unit: `plan.logic` — grace and read-only boundaries in Malaysia time (due 1 March: full on 14 March, read-only from
    15 March 00:00), a moved `readOnlyFrom`, `SETUP`, `CANCELLED`, the core never locked or read-only before
    cancellation, a function vs a module feature, two-feature pages, weighted AI uses with top-ups; licence checks —
    tampered byte, wrong kindergarten or host, older serial, unknown key id, no licence (core full, add-ons locked);
    `planViewFor` — staff get no billing fields.
  - `security.planMatrix` (style of `security.httpMatrix`), signed in as Admin, as a role holder and as a plain staff
    member under several licences: an add-on locked → its routes 403 `NOT_IN_PLAN` for all; read-only → GETs 200,
    writes 403 `PLAN_READ_ONLY`, the public enquiry and job forms still 201, core writes (attendance scan, incident report,
    enrolment) and export still succeed; full → as today; a 61st child and a new branch always saved; Access roles refuses
    adding a locked module; `/me/permissions` carries no payment fields for staff; export refused to an ADMIN who isn't
    SUPERADMIN or the owner; Cancelled → staff 401, the owner and SUPERADMINs read but can't write, the reader refused.
  - Jobs: a scheduled timetable goes live and a confirmed event's reminder is sent in read-only; nothing runs for a
    locked add-on or once cancelled.
  - `security.planSweep` (style of `security.httpSweep`): every route has a plan decision (a module / function gate,
    `requirePlan`, or `PLAN_CORE` with a reason), and every Tools route names its feature.
  - Step 4, `security.tenantIsolation` with two test databases: a session from A on B's host → 401; the same ids in both
    stay apart; an SSE event in A never reaches B; uploads stay in their folder; an unknown host touches no database;
    `db` used outside a context throws; a job runs in every kindergarten.
- **Risks:** losing the licence private key (can't renew — offline backup) or leaking it (anyone can mint licences —
  rotate by key id); a kindergarten turning read-only because a paid renewal didn't reach its licence (the vendor side
  alerts 7 days before any `readOnlyFrom` of a kindergarten with no unpaid invoice); a forgotten plan decision on a new
  route (the sweep catches it); a read-only kindergarten whose appraisal scheduler would create appraisals nobody can fill
  in (paused, pending the analyst — below); `AsyncLocalStorage` context lost in some library callback (the proxy throws
  rather than guessing); connections — pools × kindergartens against MySQL's `max_connections` (small pools, idle close,
  then a shared pool per server if needed); a deploy that migrates many databases takes longer (a few at a time,
  version-gated serving); one slow customer's job delaying others (bounded concurrency, later a worker process); PDPA —
  the vendor becomes a data processor of children's data for every customer (requirement §8; check with an adviser);
  per-customer integrations (Google Calendar redirect, WhatsApp, email sender, reader key) need a per-kindergarten setup
  or one central callback carrying the kindergarten in its signed state (check Google's redirect rules).
- **For the analyst to settle:** whether admins see the overdue banner and how to pay (BR-SUB-63, 69) or only the owner
  and billing contacts (BR-SUB-33, Q13); whether the appraisal scheduler runs in read-only (this record pauses it);
  whether the public "New staff" form (`POST /api/staff-joins`, HR) keeps accepting in read-only like the job form.
- Today's single-school shape (`sse.ts`, the caches, one upload root, one CORS origin) is **not debt yet** — it is
  correct for one school per deployment and becomes a must-fix list for step 4 (§1).

## Alternatives rejected
- **A shared database with an account id on every row:** every one of hundreds of queries across 95 tables would need the
  filter, unique keys would all change, and MySQL has no row-level security to catch a miss — one forgotten `WHERE` shows
  one school's children to another. Cheapest to run at very large scale; the biggest rewrite and the highest PDPA risk.
- **One deployment per customer for good:** no code change and the strongest separation, so it is step 1's bridge — but
  every customer adds a process, env file, deploy and set of migrations to run; cost and effort grow with each customer.
  Fine to about five customers; not past ten.
- **One database per account, kindergarten as a new level inside it:** would need a kindergarten id above branches
  through school-wide lists, settings, staff and forms — most of the shared-database rewrite — and BR-SUB-2 says nothing
  is shared between kindergartens anyway.
- **Entitlements read live from the vendor database:** couples every request to the vendor side (an outage would change
  what schools can do) and doesn't work for separate deployments; the signed licence works for both.
- **Branch or children limits in the licence:** rejected by BR-SUB-88 — a child at school must always have a record.
- **Read-only = stop everything in the add-on:** rejected by BR-SUB-65 — a published timetable, its scheduled successor,
  confirmed reminders and parents' enquiries keep going.
- **Checking the plan only in the browser, or only by router mount:** the browser isn't a security boundary, and most
  routers are mounted at `/`, so a mount can't say which module a route belongs to.
- **HTTP 402 for "not in your plan":** a distinct `code` on 403 is enough for the app and keeps every client's handling of
  402 out of the question.
