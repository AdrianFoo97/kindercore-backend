import { index,
  mysqlTable,
  varchar,
  datetime,
  int,
  boolean,
  text,
  json,
  bigint,
  float,
  decimal,
  mysqlEnum,
  primaryKey,
  uniqueIndex,
  double,
  date,
  smallint,
} from 'drizzle-orm/mysql-core';
// Every JSON column but SystemSetting.value (it has its own reading) — see jsonColumn.
import { jsonColumn } from './jsonColumn.js';
import { customType } from 'drizzle-orm/mysql-core';

/** A private uploaded file (privateUploads.service StoredAttachment) — each upload says which kinds it takes. */
type StoredFile = { id: string; kind: 'image' | 'video' | 'pdf'; mime: string; size: number; name: string };

/** Raw bytes (up to 16 MB) — for images kept in the database. */
const mediumBlob = customType<{ data: Buffer; driverData: Buffer }>({ dataType() { return 'mediumblob'; } });

export const users = mysqlTable('User', {
  id: varchar('id', { length: 36 }).primaryKey(),
  email: varchar('email', { length: 191 }).notNull(),
  name: varchar('name', { length: 191 }).notNull(),
  passwordHash: varchar('passwordHash', { length: 191 }).notNull(),
  role: mysqlEnum('role', ['SUPERADMIN', 'ADMIN', 'USER']).notNull().default('USER'),
  inviteToken: varchar('inviteToken', { length: 191 }),
  inviteExpiresAt: datetime('inviteExpiresAt', { mode: 'date', fsp: 3 }),
  activated: boolean('activated').notNull().default(false),
  // Links this login identity to its HR/career profile (Teacher). Nullable
  // — an admin-only login may have no Teacher record — and unique at the
  // DB level (see server.ts migration) so one Teacher can't be claimed by
  // two Users.
  teacherId: varchar('teacherId', { length: 36 }),
  // Direct AuthRole grant, independent of the teacherId→Position chain —
  // for admin-portal team members who aren't teaching staff (no career
  // ladder position to hang an AuthRole off of). resolveGrants unions
  // whatever this resolves to with whatever the teacher/position chain
  // resolves to, so a user can have either, both, or neither.
  authRoleId: varchar('authRoleId', { length: 36 }),
  // Their own profile photo (StoredImage, kind 'profile') — set on My Profile.
  photoImageId: varchar('photoImageId', { length: 36 }),
  // What the app calls them (My Profile) — null = their full name. Records (requested by,
  // signed off by…) always keep the full name.
  displayName: varchar('displayName', { length: 60 }),
  // Activity for Settings → Team Members: last successful sign-in, and the
  // last signed-in request (stamped by authMiddleware, at most once a minute).
  lastLoginAt: datetime('lastLoginAt', { mode: 'date', fsp: 3 }),
  lastSeenAt: datetime('lastSeenAt', { mode: 'date', fsp: 3 }),
  createdAt: datetime('createdAt', { mode: 'date', fsp: 3 }).notNull(),
  updatedAt: datetime('updatedAt', { mode: 'date', fsp: 3 }).notNull(),
});

export const leads = mysqlTable('Lead', {
  id: varchar('id', { length: 36 }).primaryKey(),
  submittedAt: datetime('submittedAt', { mode: 'date', fsp: 3 }).notNull(),
  childName: varchar('childName', { length: 191 }).notNull(),
  parentPhone: varchar('parentPhone', { length: 191 }).notNull(),
  childDob: datetime('childDob', { mode: 'date', fsp: 3 }).notNull(),
  enrolmentYear: int('enrolmentYear').notNull(),
  status: mysqlEnum('status', ['NEW', 'CONTACTED', 'APPOINTMENT_BOOKED', 'FOLLOW_UP', 'ENROLLED', 'LOST', 'REJECTED'])
    .notNull()
    .default('NEW'),
  notes: text('notes'),
  appointmentStart: datetime('appointmentStart', { mode: 'date', fsp: 3 }),
  appointmentEnd: datetime('appointmentEnd', { mode: 'date', fsp: 3 }),
  googleEventId: varchar('googleEventId', { length: 191 }),
  googleEventLink: text('googleEventLink'),
  appointmentCreatedByUserId: varchar('appointmentCreatedByUserId', { length: 36 }),
  appointmentIsPlaceholder: boolean('appointmentIsPlaceholder').notNull().default(false),
  attended: boolean('attended').notNull().default(false),
  // Explicit analytics columns — source of truth for Lead Quality & visit
  // outcome. Derived by the backend on every write from status/lostReason/
  // attended so the frontend never has to recompute.
  //   isQualified = false only when status=REJECTED or LOST+cold-system-reason
  //   visitOutcome = 'ATTENDED' stored when the visit happened
  //   visitOutcome = 'NO_SHOW'  only derived at query time (past appointment,
  //                             no ATTENDED outcome, not in a state that
  //                             implies the visit)
  isQualified: boolean('isQualified').notNull().default(true),
  visitOutcome: mysqlEnum('visitOutcome', ['ATTENDED', 'NO_SHOW']),
  statusChangedAt: datetime('statusChangedAt', { mode: 'date', fsp: 3 }),
  lostReason: text('lostReason'),
  relationship: varchar('relationship', { length: 191 }),
  programme: varchar('programme', { length: 191 }),
  preferredAppointmentTime: varchar('preferredAppointmentTime', { length: 191 }),
  addressLocation: varchar('addressLocation', { length: 191 }),
  needsTransport: boolean('needsTransport'),
  howDidYouKnow: varchar('howDidYouKnow', { length: 191 }),
  ctaSource: varchar('ctaSource', { length: 50 }),
  utmSource: varchar('utmSource', { length: 191 }),
  leadTemperature: mysqlEnum('leadTemperature', ['COOL', 'WARM', 'HOT']),
  deletedAt: datetime('deletedAt', { mode: 'date', fsp: 3 }),
  // Whatever the enquirer typed on the public form, stored as-is (uppercased)
  // regardless of whether it matched a known MarketingCampaign — the public
  // check endpoint blocks submission on an unrecognized/expired code, so by
  // the time this lands here it should already be real, but this isn't a
  // foreign key: a campaign can be deleted later without orphaning
  // historical leads.
  promoCode: varchar('promoCode', { length: 50 }),
});

export const marketingCampaigns = mysqlTable('MarketingCampaign', {
  id: varchar('id', { length: 36 }).primaryKey(),
  name: varchar('name', { length: 191 }).notNull(),
  // Always stored uppercase — the public check endpoint uppercases
  // whatever it's given before comparing, so this keeps matching a plain
  // equality check instead of a SQL UPPER()/LOWER() call.
  code: varchar('code', { length: 50 }).notNull(),
  // Validity window — a code only passes the public check while today
  // falls within [startDate, endDate] inclusive. No separate active flag:
  // the date range *is* the on/off switch, so there's only one place to
  // look to know whether a code currently works.
  startDate: datetime('startDate', { mode: 'date', fsp: 3 }).notNull(),
  endDate: datetime('endDate', { mode: 'date', fsp: 3 }).notNull(),
  createdAt: datetime('createdAt', { mode: 'date', fsp: 3 }).notNull(),
  updatedAt: datetime('updatedAt', { mode: 'date', fsp: 3 }).notNull(),
});

export const leadLabels = mysqlTable('LeadLabel', {
  id: varchar('id', { length: 36 }).primaryKey(),
  name: varchar('name', { length: 100 }).notNull(),
  color: varchar('color', { length: 20 }).notNull(),
  createdAt: datetime('createdAt', { mode: 'date', fsp: 3 }).notNull(),
  updatedAt: datetime('updatedAt', { mode: 'date', fsp: 3 }).notNull(),
});

// Many-to-many — a lead can carry several labels (VIP + Needs Callback,
// etc.), same shape as AuthRoleModule/AuthRoleView.
export const leadLabelAssignments = mysqlTable('LeadLabelAssignment', {
  id: varchar('id', { length: 36 }).primaryKey(),
  leadId: varchar('leadId', { length: 36 }).notNull(),
  labelId: varchar('labelId', { length: 36 }).notNull(),
  createdAt: datetime('createdAt', { mode: 'date', fsp: 3 }).notNull(),
});

export const googleConnections = mysqlTable('GoogleConnection', {
  id: varchar('id', { length: 36 }).primaryKey(),
  accessToken: text('accessToken').notNull(),
  refreshToken: text('refreshToken').notNull(),
  expiryDate: bigint('expiryDate', { mode: 'bigint' }).notNull(),
  scope: text('scope').notNull(),
  createdAt: datetime('createdAt', { mode: 'date', fsp: 3 }).notNull(),
  updatedAt: datetime('updatedAt', { mode: 'date', fsp: 3 }).notNull(),
});

export const systemSettings = mysqlTable('SystemSetting', {
  id: varchar('id', { length: 36 }).primaryKey(),
  key: varchar('key', { length: 191 }).notNull(),
  value: json('value').notNull(),
  description: varchar('description', { length: 191 }),
  updatedAt: datetime('updatedAt', { mode: 'date', fsp: 3 }).notNull(),
});

export const packages = mysqlTable('Package', {
  id: varchar('id', { length: 36 }).primaryKey(),
  year: int('year').notNull(),
  programme: varchar('programme', { length: 191 }).notNull(),
  age: int('age').notNull(),
  name: varchar('name', { length: 191 }).notNull(),
  price: float('price'),
  updatedAt: datetime('updatedAt', { mode: 'date', fsp: 3 }).notNull(),
});

export const students = mysqlTable('Student', {
  id: varchar('id', { length: 36 }).primaryKey(),
  leadId: varchar('leadId', { length: 36 }).notNull(),
  enrolmentYear: int('enrolmentYear').notNull(),
  enrolmentMonth: int('enrolmentMonth').notNull(),
  packageId: varchar('packageId', { length: 36 }).notNull(),
  enrolledAt: datetime('enrolledAt', { mode: 'date', fsp: 3 }).notNull(),
  startDate: datetime('startDate', { mode: 'date', fsp: 3 }),
  notes: text('notes'),
  monthlyFee: float('monthlyFee'),
  feeOverridden: boolean('feeOverridden').notNull().default(false),
  ageOffset: int('ageOffset').notNull().default(0),
  childName: varchar('childName', { length: 191 }),
  childDob: datetime('childDob', { mode: 'date', fsp: 3 }),
  onboardingProgress: jsonColumn('onboardingProgress'),
  onboardingCompleted: boolean('onboardingCompleted').notNull().default(false),
  withdrawnAt: datetime('withdrawnAt', { mode: 'date', fsp: 3 }),
  withdrawReason: varchar('withdrawReason', { length: 191 }),
  // RFID card identifier — when a student taps their card on a reader, the
  // server looks up the student by this value and records an attendance row.
  // Unique across active rows (NULL allowed for unassigned cards).
  rfid: varchar('rfid', { length: 50 }),
  createdAt: datetime('createdAt', { mode: 'date', fsp: 3 }).notNull(),
});

// Attendance log. Created when a student taps their RFID card on a
// physical reader (POST /api/attendance/scan) — one row per unique tap.
// Same-card double-taps within a short window are de-duplicated by the
// scan controller so a single tap doesn't accidentally produce duplicates.
export const studentAttendance = mysqlTable('StudentAttendance', {
  id: varchar('id', { length: 36 }).primaryKey(),
  studentId: varchar('studentId', { length: 36 }).notNull(),
  scannedAt: datetime('scannedAt', { mode: 'date', fsp: 3 }).notNull(),
  // 'rfid' for card taps, 'manual' for admin entries.
  source: varchar('source', { length: 20 }).notNull().default('rfid'),
  // Optional human note (e.g. "card found", "manual entry — bus")
  notes: text('notes'),
  createdAt: datetime('createdAt', { mode: 'date', fsp: 3 }).notNull(),
});

// One generated attendance-greeting clip per student (ElevenLabs TTS,
// wrapped to a 16kHz mono PCM16 WAV file in the PRIVATE folder speech/ —
// filePath is the stored file name only; speechClips.service.ts).
// Regenerating replaces this row; the RFID scan endpoint hands the physical
// reader a short-lived signed link to fetch and play it.
export const speechClips = mysqlTable('SpeechClip', {
  id: varchar('id', { length: 36 }).primaryKey(),
  studentId: varchar('studentId', { length: 36 }).notNull(),
  text: varchar('text', { length: 500 }).notNull(),
  voiceId: varchar('voiceId', { length: 100 }).notNull(),
  filePath: varchar('filePath', { length: 500 }).notNull(),
  sampleRate: int('sampleRate').notNull().default(16000),
  createdAt: datetime('createdAt', { mode: 'date', fsp: 3 }).notNull(),
  updatedAt: datetime('updatedAt', { mode: 'date', fsp: 3 }).notNull(),
});

// One package-enrollment period for a student. Multiple rows form a
// non-overlapping timeline; the row with `endDate=null` is the current
// enrollment. Past rows are immutable history. Revenue for a given month
// is computed from whichever row covers the month-end cutoff.
//
// On the Student row, `packageId`/`monthlyFee`/`feeOverridden` are kept
// in sync with the latest active enrollment (denormalized for fast list
// queries), but enrollments is the source of truth for history.
export const studentEnrollments = mysqlTable('StudentEnrollment', {
  id: varchar('id', { length: 36 }).primaryKey(),
  studentId: varchar('studentId', { length: 36 }).notNull(),
  packageId: varchar('packageId', { length: 36 }).notNull(),
  monthlyFee: float('monthlyFee').notNull(),
  feeOverridden: boolean('feeOverridden').notNull().default(false),
  // Inclusive start. `endDate` is exclusive; null = currently active.
  startDate: datetime('startDate', { mode: 'date', fsp: 3 }).notNull(),
  endDate: datetime('endDate', { mode: 'date', fsp: 3 }),
  reason: varchar('reason', { length: 191 }),
  createdAt: datetime('createdAt', { mode: 'date', fsp: 3 }).notNull(),
});

export const departments = mysqlTable('Department', {
  departmentId: varchar('departmentId', { length: 20 }).primaryKey(),
  name: varchar('name', { length: 191 }).notNull(),
  sortOrder: int('sortOrder').notNull().default(0),
  // Whether positions in this department can be part of a career
  // progression ladder at all. Off for departments with no promotion
  // ladder (e.g. a single flat "Admin" role) — new positions created
  // under such a department default inCareerProgression to false.
  hasCareerPath: boolean('hasCareerPath').notNull().default(true),
  // Organisational structure: the department's head position — the one that reports outside it
  // (e.g. Academic's Supervisor → Management's Principal). Null = not set.
  headPositionId: varchar('headPositionId', { length: 10 }),
  // A management department (e.g. Management: Principal, Shadow Principal): other departments' heads report to it.
  isManagement: boolean('isManagement').notNull().default(false),
  createdAt: datetime('createdAt', { mode: 'date', fsp: 3 }).notNull(),
  updatedAt: datetime('updatedAt', { mode: 'date', fsp: 3 }).notNull(),
});

export const positions = mysqlTable('Position', {
  positionId: varchar('positionId', { length: 10 }).primaryKey(),
  // References Department.departmentId. Nullable to match the existing
  // looseness of other FK-ish columns (e.g. teachers.positionId) — every
  // row is backfilled to 'ACADEMIC' by the migration in server.ts.
  departmentId: varchar('departmentId', { length: 20 }),
  name: varchar('name', { length: 191 }).notNull(),
  // Up to 2 decimals (e.g. 1.25) — the profit-sharing weight multiplier.
  titleWeight: double('titleWeight').notNull().default(0),
  basicSalary: float('basicSalary').notNull().default(0),
  // Total pay range — basic plus every allowance and incentive (null = not set). Basic has no allowances.
  payRangeMin: float('payRangeMin'),
  payRangeMax: float('payRangeMax'),
  maxLevel: int('maxLevel').notNull().default(5),
  sortOrder: int('sortOrder').notNull().default(0),
  // Whether this position is part of the teacher's career progression
  // ladder. Off for "support"/"non-progression" roles like "Staff" that
  // should be excluded from the Career Journey Map. Defaults true.
  inCareerProgression: boolean('inCareerProgression').notNull().default(true),
  // Optional title-badge image URL — shown beside the Career Journey on
  // the teacher career page. Admin uploads/sets this per position.
  badgeUrl: varchar('badgeUrl', { length: 500 }),
  // Star color (hex, e.g. "#C0C0C0" for silver, "#FFD700" for gold) —
  // when a teacher completes all missions in an achievement category at
  // this position, the achievement is rendered with a star in this color.
  // Lets each tier feel distinct (silver → gold → blue → ...).
  starColor: varchar('starColor', { length: 20 }),
  // Short headline that names what this rank is mainly responsible for
  // (e.g. "Overall School Management", "Classroom Instruction"). Shown
  // as a bold lead above the description on the teacher career page.
  roleFocus: varchar('roleFocus', { length: 191 }),
  // Free-form description shown on the position edit page and (later)
  // on the teacher-facing career journey to explain what the rank
  // represents. Plain text, multi-line, optional.
  description: text('description'),
  // Which AuthRole (access-control tier) teachers holding this position
  // get — separate from the career-ladder meaning of Position itself.
  // Nullable, matching the existing looseness of departmentId above; a
  // freshly created Position with no AuthRole assigned yet fails closed
  // (no module access) until an admin assigns one. Every *existing*
  // Position gets backfilled onto a seeded "All Access" AuthRole by the
  // migration in server.ts, so nothing loses access on rollout.
  authRoleId: varchar('authRoleId', { length: 36 }),
  // Organisational structure: the position this one reports to (e.g. Junior EI → Supervisor). Null = top of its line.
  // A staff member's own "reports to" (Teacher.reportsToTeacherId) is suggested from it and can differ.
  reportsToPositionId: varchar('reportsToPositionId', { length: 10 }),
  createdAt: datetime('createdAt', { mode: 'date', fsp: 3 }).notNull(),
  updatedAt: datetime('updatedAt', { mode: 'date', fsp: 3 }).notNull(),
});

// ── Access control ──────────────────────────────────────────────────────────
// AuthRole answers "what can you access" — a separate axis from Position
// ("what job do you do"). Positions get assigned one AuthRole (see
// positions.authRoleId above); an AuthRole is granted a set of Modules
// (top-level nav sections) and, within those, a set of finer-grained Views
// (specific gated actions). See kindercore-backend/src/constants/authModules.ts
// for the fixed Module/View catalog these join tables reference by key.
export const authRoles = mysqlTable('AuthRole', {
  id: varchar('id', { length: 36 }).primaryKey(),
  name: varchar('name', { length: 191 }).notNull(),
  description: text('description'),
  sortOrder: int('sortOrder').notNull().default(0),
  createdAt: datetime('createdAt', { mode: 'date', fsp: 3 }).notNull(),
  updatedAt: datetime('updatedAt', { mode: 'date', fsp: 3 }).notNull(),
});

// `module` is a fixed code-level constant key (ModuleKey), not a row in
// any table — this join table just records which AuthRoles have which
// modules turned on. Modeled on the SopTemplateCategory join-table idiom.
export const authRoleModules = mysqlTable('AuthRoleModule', {
  id: varchar('id', { length: 36 }).primaryKey(),
  authRoleId: varchar('authRoleId', { length: 36 }).notNull(),
  module: varchar('module', { length: 50 }).notNull(),
  createdAt: datetime('createdAt', { mode: 'date', fsp: 3 }).notNull(),
});

export const authRoleViews = mysqlTable('AuthRoleView', {
  id: varchar('id', { length: 36 }).primaryKey(),
  authRoleId: varchar('authRoleId', { length: 36 }).notNull(),
  view: varchar('view', { length: 50 }).notNull(),
  createdAt: datetime('createdAt', { mode: 'date', fsp: 3 }).notNull(),
});

// In-app notifications (the bell). One row per recipient so read / unread is
// per person. `link` is the page that opens when it's clicked.
export const notifications = mysqlTable('Notification', {
  id: varchar('id', { length: 36 }).primaryKey(),
  userId: varchar('userId', { length: 36 }).notNull(),
  kind: varchar('kind', { length: 30 }).notNull(),
  title: varchar('title', { length: 191 }).notNull(),
  body: varchar('body', { length: 300 }),
  link: varchar('link', { length: 500 }).notNull(),
  createdAt: datetime('createdAt', { mode: 'date', fsp: 3 }).notNull(),
  readAt: datetime('readAt', { mode: 'date', fsp: 3 }),
}, (t) => ({
  userCreated: index('Notification_user_created_idx').on(t.userId, t.createdAt),
}));

// Notification events a person has switched off (Settings → Notifications).
// Only "off" is stored, so everything is on until someone opts out.
export const notificationMutes = mysqlTable('NotificationMute', {
  id: varchar('id', { length: 36 }).primaryKey(),
  userId: varchar('userId', { length: 36 }).notNull(),
  kind: varchar('kind', { length: 30 }).notNull(),
  createdAt: datetime('createdAt', { mode: 'date', fsp: 3 }).notNull(),
}, (t) => ({
  userKind: uniqueIndex('NotificationMute_user_kind_key').on(t.userId, t.kind),
}));

// A person's access roles — any number (e.g. Principal + HR Director). Their
// access is all of these plus their position's role (resolveGrants). The old
// single User.authRoleId is copied in here at startup and then cleared.
export const userAuthRoles = mysqlTable('UserAuthRole', {
  id: varchar('id', { length: 36 }).primaryKey(),
  userId: varchar('userId', { length: 36 }).notNull(),
  authRoleId: varchar('authRoleId', { length: 36 }).notNull(),
  createdAt: datetime('createdAt', { mode: 'date', fsp: 3 }).notNull(),
}, (t) => ({
  userRole: uniqueIndex('UserAuthRole_user_role_key').on(t.userId, t.authRoleId),
}));

// The catalog of views themselves — what AuthRoleView.view's string actually
// means. `key` is what a developer hardcodes into requireView(...)/hasView(...)
// call sites, so it's immutable after creation (enforced in the controller,
// not just the UI): renaming it later would silently break any check already
// wired to the old string. Creating a view here does nothing on its own —
// it only becomes a real gate once a developer writes the matching
// requireView/hasView call in code and deploys. Which module(s) it belongs
// to lives in authViewModules below, not here — a view can surface under
// more than one module.
export const authViews = mysqlTable('AuthView', {
  id: varchar('id', { length: 36 }).primaryKey(),
  key: varchar('key', { length: 50 }).notNull().unique(),
  label: varchar('label', { length: 191 }).notNull(),
  description: text('description'),
  createdAt: datetime('createdAt', { mode: 'date', fsp: 3 }).notNull(),
  updatedAt: datetime('updatedAt', { mode: 'date', fsp: 3 }).notNull(),
});

// `module` is a loose reference to the hardcoded ModuleKey catalog
// (authModules.ts), same no-FK convention as AuthRoleModule.module. A view
// can have more than one row here — it's offered on a role once any one of
// its modules is granted.
export const authViewModules = mysqlTable('AuthViewModule', {
  id: varchar('id', { length: 36 }).primaryKey(),
  authViewId: varchar('authViewId', { length: 36 }).notNull(),
  module: varchar('module', { length: 50 }).notNull(),
  createdAt: datetime('createdAt', { mode: 'date', fsp: 3 }).notNull(),
});

export const levelIncentives = mysqlTable('LevelIncentive', {
  id: varchar('id', { length: 36 }).primaryKey(),
  positionId: varchar('positionId', { length: 10 }).notNull(),
  level: int('level').notNull(),
  amount: float('amount').notNull().default(0),
  updatedAt: datetime('updatedAt', { mode: 'date', fsp: 3 }).notNull(),
});

// ── Points & Rewards ─────────────────────────────────────────────────────────
// Points are always granted manually by a supervisor (no auto-earn).
// Earning rules are an admin-curated reference / grant-template list
// shown to teachers ("here's how you can earn") and used to prefill a
// manual grant. The reward catalog + redemptions drive the spend side.

// Admin-managed global list. `icon` stores an icon NAME (resolved to a
// FontAwesome glyph on the frontend), not the glyph itself.
export const pointsEarningRules = mysqlTable('PointsEarningRule', {
  id: varchar('id', { length: 36 }).primaryKey(),
  icon: varchar('icon', { length: 40 }).notNull(),
  label: varchar('label', { length: 191 }).notNull(),
  // Its optional Chinese name (ADR 0099 §1): kept for a later EN / 中文 switch; staff see the English name everywhere.
  labelZh: varchar('labelZh', { length: 191 }),
  description: text('description'),
  amount: int('amount').notNull(),
  // The core values it's linked to, by id (ADR 0044); null = none. The database still has an unused `category` column:
  // an older server running during a deploy reads it, so it is dropped one release later.
  coreValueIds: jsonColumn('coreValueIds'),
  // Staff may ask for it for a colleague (ADR 0045). Off at first.
  staffCanRequest: boolean('staffCanRequest').notNull().default(false),
  // How often one person may ask for the same colleague under it in a Malaysian month; null = no limit (ADR 0049).
  requestLimit: int('requestLimit').default(1),
  // Staff may ask for it for themselves (ADR 0055), with its own limit, counted apart from the colleague one. Off at first.
  staffCanRequestSelf: boolean('staffCanRequestSelf').notNull().default(false),
  selfRequestLimit: int('selfRequestLimit').default(1),
  // The most times one person may be given it in a Malaysian month, however it happens; null = no limit (ADR 0071).
  receiveLimit: int('receiveLimit'),
  // A nomination under it needs at least one photo, video or PDF (ADR 0081), for a colleague or yourself. Optional at first.
  evidenceRequired: boolean('evidenceRequired').notNull().default(false),
  active: boolean('active').notNull().default(true),
  createdAt: datetime('createdAt', { mode: 'date', fsp: 3 }).notNull(),
  updatedAt: datetime('updatedAt', { mode: 'date', fsp: 3 }).notNull(),
});

// A colleague's points request (ADR 0045; points-rewards.md §6.14): who asked, for whom, which rule and what they saw.
// Final once it leaves WAITING. `sentMonth` (the Malaysian month sent) is never cleared: whether a request counts towards
// its rule's limit is read from its status (ADR 0049).
export const pointsRequests = mysqlTable('PointsRequest', {
  id: varchar('id', { length: 36 }).primaryKey(),
  requesterUserId: varchar('requesterUserId', { length: 36 }).notNull(),
  requesterTeacherId: varchar('requesterTeacherId', { length: 36 }).notNull(),
  requesterName: varchar('requesterName', { length: 191 }).notNull(),
  teacherId: varchar('teacherId', { length: 36 }).notNull(),
  ruleId: varchar('ruleId', { length: 36 }).notNull(),
  ruleLabel: varchar('ruleLabel', { length: 191 }).notNull(),
  note: varchar('note', { length: 500 }).notNull(),
  status: mysqlEnum('status', ['WAITING', 'APPROVED', 'DECLINED', 'WITHDRAWN', 'CLOSED']).notNull().default('WAITING'),
  sentMonth: varchar('sentMonth', { length: 7 }).notNull(),
  endedAt: datetime('endedAt', { mode: 'date', fsp: 3 }),
  decidedByUserId: varchar('decidedByUserId', { length: 36 }),
  decidedByName: varchar('decidedByName', { length: 191 }),
  reason: varchar('reason', { length: 500 }),
  amount: int('amount'),
  transactionId: varchar('transactionId', { length: 36 }),
  /** Sent after the form said "⟨name⟩ will see what you write." (ADR 0080): only then does the receiver read the note. */
  receiverSeesNote: boolean('receiverSeesNote').notNull().default(false),
  createdAt: datetime('createdAt', { mode: 'date', fsp: 3 }).notNull(),
  updatedAt: datetime('updatedAt', { mode: 'date', fsp: 3 }).notNull(),
}, t => ({
  byCount: index('PointsRequest_count_idx').on(t.requesterTeacherId, t.teacherId, t.ruleId, t.sentMonth),
  byRequester: index('PointsRequest_requester_idx').on(t.requesterTeacherId, t.createdAt),
  byStatus: index('PointsRequest_status_idx').on(t.status, t.createdAt),
  byTransaction: index('PointsRequest_transaction_idx').on(t.transactionId),
}));

// A points request's photo or video (ADR 0054): owned by the request until it's approved, then by the grant
// (transactionId). The row outlives the file (goneAt) so screens can say it's no longer available; fileName and who took
// it down never leave the server.
export const pointsRequestFiles = mysqlTable('PointsRequestFile', {
  id: varchar('id', { length: 36 }).primaryKey(),
  fileName: varchar('fileName', { length: 64 }).notNull(),
  requestId: varchar('requestId', { length: 36 }).notNull(),
  teacherId: varchar('teacherId', { length: 36 }).notNull(),
  transactionId: varchar('transactionId', { length: 36 }),
  kind: mysqlEnum('kind', ['image', 'video', 'pdf']).notNull(),
  mime: varchar('mime', { length: 100 }).notNull(),
  size: int('size').notNull(),
  name: varchar('name', { length: 120 }).notNull(),
  position: int('position').notNull(),
  createdAt: datetime('createdAt', { mode: 'date', fsp: 3 }).notNull(),
  goneAt: datetime('goneAt', { mode: 'date', fsp: 3 }),
  // When the clean-up first found its person switched off with no Last Working Day saved: it ends 30 days later
  // (BR-PTS-239). Cleared if they're current again.
  leaverSeenAt: datetime('leaverSeenAt', { mode: 'date', fsp: 3 }),
  removedByUserId: varchar('removedByUserId', { length: 36 }),
  removedByName: varchar('removedByName', { length: 191 }),
}, t => ({
  byRequest: index('PointsRequestFile_request_idx').on(t.requestId),
  byTransaction: index('PointsRequestFile_transaction_idx').on(t.transactionId),
  byTeacher: index('PointsRequestFile_teacher_idx').on(t.teacherId, t.transactionId),
  byGone: index('PointsRequestFile_gone_idx').on(t.goneAt),
}));

// Admin-managed global redeemable catalog.
export const pointsRewardItems = mysqlTable('PointsRewardItem', {
  id: varchar('id', { length: 36 }).primaryKey(),
  icon: varchar('icon', { length: 40 }).notNull(),
  label: varchar('label', { length: 191 }).notNull(),
  sub: varchar('sub', { length: 191 }),
  cost: int('cost').notNull(),
  // What it's worth in ringgit (BR-PTS-26): Whole-school HR and admins only, never sent to staff. Null on a reward made
  // before B9 until HR sets it; once set, only ticking "No money value" clears it.
  rmValue: decimal('rmValue', { precision: 10, scale: 2 }),
  // "No money value" (ADR 0098 §5): no RM value, the cost typed by hand (half-day leave). Ticking it clears the RM value —
  // the one way to; past redemptions keep theirs. Never with a receipt.
  noMoneyValue: boolean('noMoneyValue').notNull().default(false),
  // Set by the server on save: the cost saved isn't the suggested cost (both settings and an RM value set). Nothing
  // reprices by itself (BR-PTS-392).
  costByHand: boolean('costByHand').notNull().default(false),
  stock: mysqlEnum('stock', ['in', 'limited', 'out']).notNull().default('in'),
  category: varchar('category', { length: 20 }).notNull().default('other'),
  // Days a received one may be used within (1–3650), counted from the day it's delivered; null = no limit. Delivering
  // copies the date onto the redemption (expiresOn), so a later change here never moves it.
  useWithinDays: int('useWithinDays'),
  // The three switches (ADR 0073): HR’s OK to use (on at first), ready at once, needs a receipt. Ready at once and a
  // receipt each need the OK on, and a receipt an RM value above 0 (rewardSwitchProblem). Copied onto each redemption.
  needsUseApproval: boolean('needsUseApproval').notNull().default(true),
  readyAtOnce: boolean('readyAtOnce').notNull().default(false),
  needsReceipt: boolean('needsReceipt').notNull().default(false),
  active: boolean('active').notNull().default(true),
  createdAt: datetime('createdAt', { mode: 'date', fsp: 3 }).notNull(),
  updatedAt: datetime('updatedAt', { mode: 'date', fsp: 3 }).notNull(),
});

// Per-teacher ledger. `delta` is positive for grants, negative for
// redemptions/adjustments. `balanceAfter` is the running balance at
// the time the row was written (for fast history display).
export const pointsTransactions = mysqlTable('PointsTransaction', {
  id: varchar('id', { length: 36 }).primaryKey(),
  teacherId: varchar('teacherId', { length: 36 }).notNull(),
  kind: mysqlEnum('kind', ['earned', 'redeemed', 'deducted', 'refunded', 'lapsed']).notNull(), // = LEDGER_KINDS (points.logic.ts); only 'earned' is a grant
  label: varchar('label', { length: 191 }).notNull(),
  delta: int('delta').notNull(),
  balanceAfter: int('balanceAfter').notNull(),
  date: varchar('date', { length: 10 }).notNull(), // YYYY-MM-DD
  ruleId: varchar('ruleId', { length: 36 }),
  redemptionId: varchar('redemptionId', { length: 36 }),
  note: text('note'),
  createdBy: varchar('createdBy', { length: 191 }), // who wrote it, by email: kept for the record, never sent out
  // Who wrote it, by name, kept at the time (B8): the granter, the owner for a redemption, the canceller for a refund;
  // null for a lapse, or when they had no name. Never their email.
  createdByName: varchar('createdByName', { length: 191 }),
  // Who granted or deducted, by account id; null on other rows, dummy ones and those from before it was kept. Never sent out.
  createdByUserId: varchar('createdByUserId', { length: 36 }),
  // [{ id, name }]: the core values of the rule it was granted from, as they were that day; nothing changes them later.
  coreValues: jsonColumn('coreValues'),
  // Who suggested it, when it came from a colleague's request (ADR 0045): their account id (never sent out) and their name,
  // which everyone reading the person's points sees, the person included (BR-PTS-171).
  suggestedByUserId: varchar('suggestedByUserId', { length: 36 }),
  suggestedByName: varchar('suggestedByName', { length: 191 }),
  // Approved from the person's own nomination (ADR 0055): "Self-nominated", never "Nominated by"; a moment like any other, recognised by themselves.
  selfRequested: boolean('selfRequested').notNull().default(false),
  createdAt: datetime('createdAt', { mode: 'date', fsp: 3 }).notNull(),
}, (t) => [
  index('PointsTransaction_rule_idx').on(t.ruleId, t.kind, t.date),
]);

// Every correction or removal of a grant or deduction, append-only: written in the same transaction as the change,
// never updated or deleted (BR-PTS-36). `newDelta` / `newLabel` are null when the row was removed.
export const pointsTransactionChanges = mysqlTable('PointsTransactionChange', {
  id: varchar('id', { length: 36 }).primaryKey(),
  transactionId: varchar('transactionId', { length: 36 }).notNull(),
  teacherId: varchar('teacherId', { length: 36 }).notNull(),
  action: mysqlEnum('action', ['corrected', 'removed']).notNull(),
  oldDelta: int('oldDelta').notNull(),
  newDelta: int('newDelta'),
  oldLabel: varchar('oldLabel', { length: 191 }).notNull(),
  newLabel: varchar('newLabel', { length: 191 }),
  reason: varchar('reason', { length: 500 }).notNull(),
  changedByUserId: varchar('changedByUserId', { length: 36 }),
  /** Their name at the time; null when their account has no name — never their email (a screen shows it). */
  changedByName: varchar('changedByName', { length: 191 }),
  changedAt: datetime('changedAt', { mode: 'date', fsp: 3 }).notNull(),
});

// Per-teacher claimed rewards ("My rewards"). Lifecycle (BR-PTS-14, 25):
//   redeemed → pending → delivered, or → cancelled from redeemed / pending. Cancelled is final.
//   delivered → use_requested (the owner asks) → used (HR approves; final), or back to delivered (declined / withdrawn).
//   A delivered one past expiresOn can't be asked to use ("expired" is worked out from the date, never stored).
// 'redeemed' = sits in teacher's account; 'pending' = teacher applied
// to use it, awaiting HR; 'delivered' = HR delivered the item or
// approved the application; 'cancelled' = HR cancelled it and its cost came back as a 'refunded' ledger row.
export const rewardRedemptions = mysqlTable('RewardRedemption', {
  id: varchar('id', { length: 36 }).primaryKey(),
  teacherId: varchar('teacherId', { length: 36 }).notNull(),
  rewardId: varchar('rewardId', { length: 36 }).notNull(),
  label: varchar('label', { length: 191 }).notNull(),
  icon: varchar('icon', { length: 40 }).notNull(),
  pointsSpent: int('pointsSpent').notNull(),
  // The reward's RM value on the day it was redeemed — null if it had none then (BR-PTS-15). Never sent to staff.
  rmValue: decimal('rmValue', { precision: 10, scale: 2 }),
  status: mysqlEnum('status', ['redeemed', 'pending', 'delivered', 'use_requested', 'used', 'cancelled'])
    .notNull().default('redeemed'),
  voucherCode: varchar('voucherCode', { length: 60 }),
  redemptionCode: varchar('redemptionCode', { length: 40 }).notNull(),
  instructions: text('instructions'),
  redeemedDate: varchar('redeemedDate', { length: 10 }).notNull(), // YYYY-MM-DD
  createdAt: datetime('createdAt', { mode: 'date', fsp: 3 }).notNull(),
  updatedAt: datetime('updatedAt', { mode: 'date', fsp: 3 }).notNull(),
  /** Why HR cancelled it (required to cancel — BR-PTS-25). */
  cancelReason: varchar('cancelReason', { length: 500 }),
  cancelledAt: datetime('cancelledAt', { mode: 'date', fsp: 3 }),
  /** Their name at the time; null when their account has no name — never their email. */
  cancelledByName: varchar('cancelledByName', { length: 191 }),
  cancelledByUserId: varchar('cancelledByUserId', { length: 36 }),
  deliveredAt: datetime('deliveredAt', { mode: 'date', fsp: 3 }),
  /** Their name at the time; null when their account has no name — never their email. */
  deliveredByName: varchar('deliveredByName', { length: 191 }),
  deliveredByUserId: varchar('deliveredByUserId', { length: 36 }),
  /** Last Malaysian day it may be asked to use (deliveredDay + the reward's useWithinDays); null = no limit. */
  expiresOn: varchar('expiresOn', { length: 10 }),
  /** The owner's ask to use it: the day they want (optional), their note, and when they asked. Kept after HR answers. */
  useOn: varchar('useOn', { length: 10 }),
  useNote: varchar('useNote', { length: 500 }),
  useRequestedAt: datetime('useRequestedAt', { mode: 'date', fsp: 3 }),
  /** Why HR declined the last ask to use it (it went back to delivered). */
  useDeclineReason: varchar('useDeclineReason', { length: 500 }),
  usedAt: datetime('usedAt', { mode: 'date', fsp: 3 }),
  /** Who approved the use: their name at the time (never their email) and their account (never sent out). */
  usedByName: varchar('usedByName', { length: 191 }),
  usedByUserId: varchar('usedByUserId', { length: 36 }),
  // The reward’s switches when it was redeemed (ADR 0073): they decide its path from then on. Switching HR’s OK off on
  // the reward frees open ones (freedBySwitchOff), the one exception. Redemptions made before them count as the OK on.
  needsUseApproval: boolean('needsUseApproval').notNull().default(true),
  readyAtOnce: boolean('readyAtOnce').notNull().default(false),
  needsReceipt: boolean('needsReceipt').notNull().default(false),
}, (t) => [
  index('RewardRedemption_status_idx').on(t.status, t.redeemedDate),
  index('RewardRedemption_reward_idx').on(t.rewardId, t.status, t.redeemedDate),
]);

export const teachers = mysqlTable('Teacher', {
  id: varchar('id', { length: 36 }).primaryKey(),
  name: varchar('name', { length: 191 }).notNull(),
  color: varchar('color', { length: 7 }).notNull(),
  isActive: boolean('isActive').notNull().default(true),
  allowedSubjectIds: jsonColumn('allowedSubjectIds'),
  allowedClassroomIds: jsonColumn('allowedClassroomIds'),
  /** Branches they work at (Settings → Company → Branches, by id) — the Planner only offers them there. */
  branchIds: jsonColumn('branchIds'),
  workStartMinute: int('workStartMinute'),
  workEndMinute: int('workEndMinute'),
  workDays: jsonColumn('workDays'),
  /** Lunch break in minutes; null = the school's default. HR's (ADR 0053). Taken off their time to teach each day. */
  lunchBreakMinutes: int('lunchBreakMinutes'),
  /** How many equal parts their lunch is planned in, 1 to 3 — the planners' (ADR 0053); one break when it no longer fits. */
  lunchParts: int('lunchParts').notNull().default(1),
  positionId: varchar('positionId', { length: 10 }),
  level: int('level').default(0),
  isFixedSalary: boolean('isFixedSalary').notNull().default(false),
  fixedSalaryAmount: float('fixedSalaryAmount'),
  salaryType: varchar('salaryType', { length: 20 }).default('formula'),
  hourlyRate: float('hourlyRate'),
  excludeFromProfitShare: boolean('excludeFromProfitShare').notNull().default(false),
  // Distinct from excludeFromProfitShare: that only removes the teacher from
  // the profit-share weight/pool distribution. This removes their salary
  // (and its employer contributions) from the Staff Cost total that feeds
  // Finance's profit/margin — e.g. a grant-funded or sponsored role whose
  // pay shouldn't count against the school's own cost base.
  excludeFromStaffCost: boolean('excludeFromStaffCost').notNull().default(false),
  // Switched off in the Planner's Staff to plan (ADR 0041): not planned, not given blocks, skipped by Auto-plan.
  // Set only by planners (PUT /api/planner/staff-to-plan), never from the staff record forms. New staff are planned.
  excludeFromPlanner: boolean('excludeFromPlanner').notNull().default(false),
  // On the Leaderboard (ADR 0042): ticked on the staff record by whole-school HR or an admin. New staff are on. Points
  // and rewards work either way.
  onLeaderboard: boolean('onLeaderboard').notNull().default(true),
  overrideProfitShareWeight: boolean('overrideProfitShareWeight').notNull().default(false),
  customProfitShareWeight: float('customProfitShareWeight'),
  hasEpf: boolean('hasEpf').notNull().default(true),
  hasSocso: boolean('hasSocso').notNull().default(true),
  hasEis: boolean('hasEis').notNull().default(true),
  phone: varchar('phone', { length: 50 }),
  dob: datetime('dob', { mode: 'date', fsp: 3 }),
  employmentType: varchar('employmentType', { length: 20 }).default('full-time'),
  resignedAt: datetime('resignedAt', { mode: 'date', fsp: 3 }),
  // The day probation ended and they were confirmed (staff-records.md BR-STAFF-19) — optional; between join date and last
  // working day, never in the future. Career History shows it as a "Confirmed" dot; the seniority wages increment may
  // count from it (§14.6).
  confirmedAt: datetime('confirmedAt', { mode: 'date', fsp: 3 }),
  // Who this staff member reports to (another Teacher row) — drives "their
  // own team" scopes, e.g. who may assess their appraisal.
  reportsToTeacherId: varchar('reportsToTeacherId', { length: 36 }),
  // Drives the "new grants" banner on the teacher's Rewards hub — earned
  // transactions newer than this timestamp are "new". Set via POST
  // /teachers/:teacherId/points/seen.
  pointsLastSeenAt: datetime('pointsLastSeenAt', { mode: 'date', fsp: 3 }),
  // HR → Onboarding checklist, copied from the staff_onboarding_tasks setting
  // when the staff record is created: [{ task, done }]. Staff who were here
  // before onboarding existed default to completed, so they never show up.
  onboardingProgress: jsonColumn('onboardingProgress'),
  onboardingCompleted: boolean('onboardingCompleted').notNull().default(true),
  // The new joiner's OWN checklist (handbook, guides…), ticked in their app's
  // "My onboarding" card — copied from staff_self_onboarding_tasks. Both this
  // and HR's list above must be done before onboarding can be completed.
  selfOnboardingProgress: jsonColumn('selfOnboardingProgress'),
  // The day "Create Onboarding Tasks" set them up (Malaysian date) — day 1 when later than their start date (BR-ONB-14;
  // ADR 0043). Empty for a normal joiner.
  onboardingTasksCreatedOn: date('onboardingTasksCreatedOn', { mode: 'string' }),
  // The last day an onboarding reminder about them went out — at most one a day (BR-ONB-43; ADR 0043).
  onboardingRemindedOn: date('onboardingRemindedOn', { mode: 'string' }),
  createdAt: datetime('createdAt', { mode: 'date', fsp: 3 }).notNull(),
  updatedAt: datetime('updatedAt', { mode: 'date', fsp: 3 }).notNull(),
});

export const allowanceTypes = mysqlTable('AllowanceType', {
  id: varchar('id', { length: 36 }).primaryKey(),
  name: varchar('name', { length: 191 }).notNull(),
  isDefault: boolean('isDefault').notNull().default(false),
  sortOrder: int('sortOrder').notNull().default(0),
  // FontAwesome icon name (without the `fa` prefix), e.g. 'gift',
  // 'gauge-high'. Drives the card icon on the Compensation page.
  icon: varchar('icon', { length: 50 }).notNull().default('gift'),
  // True = always paid once configured (Guaranteed badge on comp
  // page). False = conditional/confirmed-when-met (primary-blue
  // badge).
  isGuaranteed: boolean('isGuaranteed').notNull().default(true),
  // Parent allowance type's id — null for top-level types. Used to
  // group sub-types under a category (e.g. Training Completion is a
  // child of Other Allowance). Parent's amount = sum of children.
  parentId: varchar('parentId', { length: 36 }),
  createdAt: datetime('createdAt', { mode: 'date', fsp: 3 }).notNull(),
});

export const teacherAllowances = mysqlTable('TeacherAllowance', {
  id: varchar('id', { length: 36 }).primaryKey(),
  teacherId: varchar('teacherId', { length: 36 }).notNull(),
  allowanceTypeId: varchar('allowanceTypeId', { length: 36 }).notNull(),
  amount: float('amount').notNull().default(0),
  updatedAt: datetime('updatedAt', { mode: 'date', fsp: 3 }).notNull(),
});

/** A seniority wages increment (staff-records.md §15): RM a month (per hour for hourly staff) from `effectiveDate`. */
export const seniorityIncrements = mysqlTable('SeniorityIncrement', {
  id: varchar('id', { length: 36 }).primaryKey(),
  teacherId: varchar('teacherId', { length: 36 }).notNull(),
  amount: double('amount').notNull(),
  effectiveDate: datetime('effectiveDate', { mode: 'date', fsp: 3 }).notNull(),
  note: varchar('note', { length: 500 }),
  createdAt: datetime('createdAt', { mode: 'date', fsp: 3 }).notNull(),
  createdByName: varchar('createdByName', { length: 191 }),
}, t => ({ byTeacher: index('SeniorityIncrement_teacher_idx').on(t.teacherId, t.effectiveDate) }));

export const careerRecords = mysqlTable('CareerRecord', {
  id: varchar('id', { length: 36 }).primaryKey(),
  teacherId: varchar('teacherId', { length: 36 }).notNull(),
  positionId: varchar('positionId', { length: 10 }).notNull(),
  level: int('level').notNull().default(0),
  effectiveDate: datetime('effectiveDate', { mode: 'date', fsp: 3 }).notNull(),
  notes: text('notes'),
  createdAt: datetime('createdAt', { mode: 'date', fsp: 3 }).notNull(),
});

// Mission categories — admin-managed capability buckets that drive the
// achievement badges on the teacher's career page. Code is the stable
// identifier used by careerMissions; presentation (name, achievementName,
// icon, color) is editable from the settings UI.
export const missionCategories = mysqlTable('MissionCategory', {
  code: varchar('code', { length: 50 }).primaryKey(),
  name: varchar('name', { length: 191 }).notNull(),
  achievementName: varchar('achievementName', { length: 191 }).notNull(),
  description: text('description'),
  icon: varchar('icon', { length: 50 }).notNull(),
  color: varchar('color', { length: 20 }).notNull(),
  sortOrder: int('sortOrder').notNull().default(0),
  createdAt: datetime('createdAt', { mode: 'date', fsp: 3 }).notNull(),
  updatedAt: datetime('updatedAt', { mode: 'date', fsp: 3 }).notNull(),
});

// Capability missions configured per position. Defines what a teacher must
// demonstrate before they can be promoted from this position. Soft-deleted
// when their position is removed so historical TeacherMissionProgress rows
// can still resolve the mission name.
//
// `category` references MissionCategory.code as a free-string FK. Loosened
// from an enum so admins can add categories without a code deploy.
export const careerMissions = mysqlTable('CareerMission', {
  id: varchar('id', { length: 36 }).primaryKey(),
  positionId: varchar('positionId', { length: 10 }).notNull(),
  title: varchar('title', { length: 191 }).notNull(),
  category: varchar('category', { length: 50 }).notNull(),
  description: text('description'),
  // Promotion-rationale copy: WHY completing this mission moves the teacher
  // closer to the next position. Distinct from `description` ("what to do").
  whyItMatters: text('whyItMatters'),
  difficulty: mysqlEnum('difficulty', ['BASIC', 'INTERMEDIATE', 'ADVANCED']).notNull().default('BASIC'),
  evidenceRequirements: text('evidenceRequirements'),
  required: boolean('required').notNull().default(true),
  // High-priority missions surface a "Priority" badge on the teacher's
  // Mission Board so they're visually pulled to the top of the list.
  highPriority: boolean('highPriority').notNull().default(false),
  requiresApproval: boolean('requiresApproval').notNull().default(true),
  displayOrder: int('displayOrder').notNull().default(0),
  deletedAt: datetime('deletedAt', { mode: 'date', fsp: 3 }),
  createdAt: datetime('createdAt', { mode: 'date', fsp: 3 }).notNull(),
  updatedAt: datetime('updatedAt', { mode: 'date', fsp: 3 }).notNull(),
});

// SOP (standard operating procedure) template — a flat, organization-wide
// library (not scoped per position: many SOPs apply to everyone). Mirrors
// the careerMissions loose-FK/soft-delete conventions above.
export const sopTemplates = mysqlTable('SopTemplate', {
  id: varchar('id', { length: 36 }).primaryKey(),
  title: varchar('title', { length: 191 }).notNull(),
  goal: text('goal'),
  // External link (YouTube/Vimeo/Drive/etc.) — deliberately a URL, not an
  // uploaded file. Self-hosting video means owning storage, bandwidth, and
  // re-encoding, which is a lot of infra for a training library at this
  // scale; linking out keeps that cost with the hosting provider instead.
  videoUrl: varchar('videoUrl', { length: 500 }),
  // Bumped only when a revision is approved (see sopTemplateRevisions) —
  // never on a direct admin edit, since a direct edit isn't a versioned
  // change, it's just correcting the current version in place.
  currentVersion: int('currentVersion').notNull().default(1),
  // FA icon name (with the `fa` prefix, e.g. 'faClipboardCheck') — see
  // ALLOWED_ICONS in sop-templates.controller.ts for the picker allow-list.
  icon: varchar('icon', { length: 50 }).notNull().default('faClipboardCheck'),
  // The AI-drawn poster (StoredImage, kind 'guide-poster') — made once on request
  // and reused; posterVersion is the guide version it was drawn from, so an
  // older poster can be flagged. posterDraftImageId: a new one waiting to be
  // checked (Use this / Try again) before it replaces the poster.
  posterImageId: varchar('posterImageId', { length: 36 }),
  posterVersion: int('posterVersion'),
  posterMadeAt: datetime('posterMadeAt', { mode: 'date', fsp: 3 }),
  posterDraftImageId: varchar('posterDraftImageId', { length: 36 }),
  displayOrder: int('displayOrder').notNull().default(0),
  deletedAt: datetime('deletedAt', { mode: 'date', fsp: 3 }),
  createdAt: datetime('createdAt', { mode: 'date', fsp: 3 }).notNull(),
  updatedAt: datetime('updatedAt', { mode: 'date', fsp: 3 }).notNull(),
});

// A teacher-proposed (or admin-proposed) change to a SOP — either editing
// an existing one (sopTemplateId set) or drafting a brand-new one
// (sopTemplateId null, since there's no live template to attach to until
// approved). Stores a full content snapshot rather than a diff — steps
// live in their own table for the *live* document, but a pending proposal
// isn't live yet, so its steps are just a JSON array here until approval
// promotes them into real SopStep rows. Approving one is what actually
// creates/updates the live SopTemplate + SopStep rows and bumps
// currentVersion; this row itself is never mutated afterward except to
// flip status and stamp reviewer info — it's the permanent version record.
export const sopTemplateRevisions = mysqlTable('SopTemplateRevision', {
  id: varchar('id', { length: 36 }).primaryKey(),
  sopTemplateId: varchar('sopTemplateId', { length: 36 }),
  title: varchar('title', { length: 191 }).notNull(),
  goal: text('goal'),
  videoUrl: varchar('videoUrl', { length: 500 }),
  // Proposer's suggested icon (see ALLOWED_ICONS in sop-templates.controller.ts).
  // Nullable — old rows predate this column; approval falls back to the
  // current template's icon (edit) or the default (new proposal).
  icon: varchar('icon', { length: 50 }),
  stepsJson: jsonColumn('stepsJson').notNull(),
  // Why the proposer wants to change an existing guide (a list of short
  // reasons) — step 1 of a teacher's "Suggest an improvement", shown to the
  // reviewer. Null on new-guide proposals, supervisors' own edits and older rows.
  improvementReasonsJson: jsonColumn('improvementReasonsJson'),
  categoryIdsJson: jsonColumn('categoryIdsJson'),
  // CHANGES_REQUESTED: a reviewer sent it back with feedback (reviewNote); the
  // proposer edits and resubmits, which puts it back to PENDING.
  // TRIAL: looks right on paper — the supervisor is trying it in practice before deciding.
  status: mysqlEnum('status', ['DRAFT', 'PENDING', 'TRIAL', 'CHANGES_REQUESTED', 'APPROVED', 'REJECTED']).notNull().default('PENDING'),
  trialStartedAt: datetime('trialStartedAt', { mode: 'date', fsp: 3 }),
  trialStartedByName: varchar('trialStartedByName', { length: 191 }),
  // Set only on approval — the version number this proposal became.
  versionNumber: int('versionNumber'),
  proposedByUserId: varchar('proposedByUserId', { length: 36 }).notNull(),
  proposedByName: varchar('proposedByName', { length: 191 }).notNull(),
  reviewedByUserId: varchar('reviewedByUserId', { length: 36 }),
  reviewedByName: varchar('reviewedByName', { length: 191 }),
  reviewedAt: datetime('reviewedAt', { mode: 'date', fsp: 3 }),
  reviewNote: text('reviewNote'),
  // A send-back's comments on individual steps, written while going through
  // them one by one: [{ section, stepTitle, comment }], in step order.
  reviewCommentsJson: jsonColumn('reviewCommentsJson'),
  createdAt: datetime('createdAt', { mode: 'date', fsp: 3 }).notNull(),
  updatedAt: datetime('updatedAt', { mode: 'date', fsp: 3 }).notNull(),
});

// Free-text bug reports — any signed-in user can submit one (currently
// only exposed from the teacher mobile app's Settings page), an admin
// triages them from Tools. Deliberately simple: no category, no severity,
// no attachments — just what happened, from where, and who to ask if it
// needs more detail.
export const bugReports = mysqlTable('BugReport', {
  id: varchar('id', { length: 36 }).primaryKey(),
  // Short summary ("Can't save a leave request"); null on reports sent before titles existed.
  title: varchar('title', { length: 120 }),
  // The description: what went wrong and what they were doing.
  message: text('message').notNull(),
  // Where they were when they hit the issue — a path+query string, not a
  // full URL (this app has no need to distinguish hosts/origins).
  pageUrl: varchar('pageUrl', { length: 500 }),
  appVersion: varchar('appVersion', { length: 20 }),
  reportedByUserId: varchar('reportedByUserId', { length: 36 }).notNull(),
  reportedByName: varchar('reportedByName', { length: 191 }).notNull(),
  // Up to 4 screenshot URLs (e.g. `/uploads/bug-reports/xxx.jpg`), same
  // relative-path convention as Position.badgeUrl.
  photoUrls: jsonColumn('photoUrls').$type<string[]>(),
  status: mysqlEnum('status', ['OPEN', 'RESOLVED']).notNull().default('OPEN'),
  createdAt: datetime('createdAt', { mode: 'date', fsp: 3 }).notNull(),
  updatedAt: datetime('updatedAt', { mode: 'date', fsp: 3 }).notNull(),
});

// Profit sharing — each publish / unpublish of one month (Analysis → Profit
// Sharing, Finance Manager only): its team pool and annual-bonus contribution
// together. The latest row for a month is its state; staff see that month on
// Pay (Pools and Annual Bonus) only while it's published, at the amounts frozen here.
export const profitSharePublications = mysqlTable('ProfitSharePublication', {
  id: varchar('id', { length: 36 }).primaryKey(),
  year: int('year').notNull(),
  /** 0 = January. */
  month: int('month').notNull(),
  action: mysqlEnum('action', ['PUBLISHED', 'UNPUBLISHED']).notNull(),
  /** The month's profit-sharing pool as published (RM): the suggestion, or what Finance chose instead; null on an unpublish. */
  poolAmount: decimal('poolAmount', { precision: 12, scale: 2 }),
  /** The month's annual-bonus contribution, frozen in the same publish (RM); null on an unpublish. */
  annualBonusAmount: decimal('annualBonusAmount', { precision: 12, scale: 2 }),
  /** Whether the month met the expense target, as published (its pool is RM 0 when it didn't). */
  hit: boolean('hit'),
  /** The suggestion shown when it was published (ADR 0069): the target result, and the pool and annual-bonus amounts it
   *  gave for it. Null on an unpublish and on rows from before. The three columns above are what Finance chose. */
  suggestedHit: boolean('suggestedHit'),
  suggestedPoolAmount: decimal('suggestedPoolAmount', { precision: 12, scale: 2 }),
  suggestedAnnualBonusAmount: decimal('suggestedAnnualBonusAmount', { precision: 12, scale: 2 }),
  /** On an unpublish, why it was taken back (required). On a publish, why Finance changed the suggestion (required when anything differs; kept if given anyway). */
  reason: varchar('reason', { length: 500 }),
  byUserId: varchar('byUserId', { length: 36 }).notNull(),
  byName: varchar('byName', { length: 191 }).notNull(),
  createdAt: datetime('createdAt', { mode: 'date', fsp: 3 }).notNull(),
}, t => ({ byMonth: index('ProfitSharePublication_year_month_idx').on(t.year, t.month) }));

// The annual bonus, published month by month on its own (ADR 0090): one row per publish or take-back, shaped like
// ProfitSharePublication; the latest row for a month is its state. New team-pool rows no longer carry the bonus.
export const annualBonusPublications = mysqlTable('AnnualBonusPublication', {
  id: varchar('id', { length: 36 }).primaryKey(),
  year: int('year').notNull(),
  /** 0 = January. */
  month: int('month').notNull(),
  action: mysqlEnum('action', ['PUBLISHED', 'UNPUBLISHED']).notNull(),
  /** The month's annual-bonus contribution as published (RM): the suggestion, or what Finance chose instead; null on an unpublish. */
  amount: decimal('amount', { precision: 12, scale: 2 }),
  /** Whether the month met the expense target, as published for the bonus (its amount is RM 0 when it didn't). */
  hit: boolean('hit'),
  /** The suggestion shown when it was published; null on an unpublish (and on a carried-over row that had none). */
  suggestedHit: boolean('suggestedHit'),
  suggestedAmount: decimal('suggestedAmount', { precision: 12, scale: 2 }),
  /** On an unpublish, why it was taken back (required). On a publish, why Finance changed the suggestion. */
  reason: varchar('reason', { length: 500 }),
  byUserId: varchar('byUserId', { length: 36 }).notNull(),
  byName: varchar('byName', { length: 191 }).notNull(),
  /** The joint ProfitSharePublication row it was carried over from at the split; null on every new row. Never sent to staff. */
  copiedFromId: varchar('copiedFromId', { length: 36 }),
  createdAt: datetime('createdAt', { mode: 'date', fsp: 3 }).notNull(),
}, t => ({ byMonth: index('AnnualBonusPublication_year_month_idx').on(t.year, t.month) }));

// School news on everyone's Home (first kind: a new child enrols). Only safe,
// celebratory text — the class and start date, never the child's name. One
// post per source record (`kind` + `sourceId`, unique), so it's never posted twice.
export const schoolNews = mysqlTable('SchoolNews', {
  id: varchar('id', { length: 36 }).primaryKey(),
  kind: mysqlEnum('kind', ['ENROLMENT']).notNull(),
  /** The record it's about (for ENROLMENT, the student) — kept for de-duplication, never shown. */
  sourceId: varchar('sourceId', { length: 36 }).notNull(),
  title: varchar('title', { length: 191 }).notNull(),
  body: varchar('body', { length: 300 }).notNull(),
  postedAt: datetime('postedAt', { mode: 'date', fsp: 3 }).notNull(),
  hiddenAt: datetime('hiddenAt', { mode: 'date', fsp: 3 }),
  hiddenByUserId: varchar('hiddenByUserId', { length: 36 }),
}, t => ({
  oncePerSource: uniqueIndex('SchoolNews_kind_sourceId_key').on(t.kind, t.sourceId),
  // The board, Past notices and the badge each read a postedAt range (ADR 0075).
  byPosted: index('SchoolNews_postedAt_idx').on(t.postedAt),
}));

// Staff noticeboard (requirement staff-noticeboard.md, ADR 0018). Who a notice reaches is a rule (everyone, or branches
// and/or departments) worked out live on every read — never a stored list of people.
export const staffNotices = mysqlTable('StaffNotice', {
  id: varchar('id', { length: 36 }).primaryKey(),
  /** Unused since ADR 0075 (every notice is an Announcement); dropped in the next release. */
  categoryId: varchar('categoryId', { length: 36 }),
  status: mysqlEnum('status', ['DRAFT', 'POSTED', 'WITHDRAWN']).notNull(),
  title: varchar('title', { length: 120 }).notNull(),
  body: text('body').notNull(),
  /** Photos / PDFs — files in the private upload root (staffNoticeAttachments.service), served only to the audience. */
  attachments: jsonColumn('attachments').$type<StoredFile[]>(),
  audienceEveryone: boolean('audienceEveryone').notNull().default(true),
  audienceBranchIds: jsonColumn('audienceBranchIds').$type<string[]>(),
  audienceDepartmentIds: jsonColumn('audienceDepartmentIds').$type<string[]>(),
  pinned: boolean('pinned').notNull().default(false),
  asksConfirm: boolean('asksConfirm').notNull().default(false),
  /** Last Malaysian day it shows ('YYYY-MM-DD'); null = no end. */
  showUntil: date('showUntil', { mode: 'string' }),
  /** The day what it announces takes effect ('YYYY-MM-DD', Malaysia); null = none. Shown only — changes nothing else (BR-NB-143–147). */
  effectiveFrom: date('effectiveFrom', { mode: 'string' }),
  /** Raised by every write a form could clash with — a save from an older version gets 409 (ADR 0018). */
  version: int('version').notNull().default(1),
  createdByUserId: varchar('createdByUserId', { length: 36 }).notNull(),
  createdAt: datetime('createdAt', { mode: 'date', fsp: 3 }).notNull(),
  postedByUserId: varchar('postedByUserId', { length: 36 }),
  postedByName: varchar('postedByName', { length: 191 }),
  postedAt: datetime('postedAt', { mode: 'date', fsp: 3 }),
  editedAt: datetime('editedAt', { mode: 'date', fsp: 3 }),
  lastRemindedAt: datetime('lastRemindedAt', { mode: 'date', fsp: 3 }),
  withdrawnAt: datetime('withdrawnAt', { mode: 'date', fsp: 3 }),
  withdrawnByUserId: varchar('withdrawnByUserId', { length: 36 }),
  /** The last version-raising write: when and by whom (the 409 says it). */
  updatedAt: datetime('updatedAt', { mode: 'date', fsp: 3 }).notNull(),
  updatedByUserId: varchar('updatedByUserId', { length: 36 }),
  updatedByName: varchar('updatedByName', { length: 191 }),
}, t => ({ byStatus: index('StaffNotice_status_postedAt_idx').on(t.status, t.postedAt), byCategory: index('StaffNotice_categoryId_idx').on(t.categoryId) }));

/** Notice categories (ADR 0020, 0022): the school's list; `builtIn` marks the default (General), New students and Events — never their names. */
export const staffNoticeCategories = mysqlTable('StaffNoticeCategory', {
  id: varchar('id', { length: 36 }).primaryKey(),
  name: varchar('name', { length: 191 }).notNull(),
  icon: varchar('icon', { length: 40 }).notNull(),
  color: varchar('color', { length: 7 }).notNull(),
  builtIn: mysqlEnum('builtIn', ['DEFAULT', 'SCHOOL_NEWS', 'EVENTS']),
  newNoticesAskConfirm: boolean('newNoticesAskConfirm').notNull().default(false),
  newNoticesNoEnd: boolean('newNoticesNoEnd').notNull().default(false),
  sortOrder: int('sortOrder').notNull().default(0),
  createdAt: datetime('createdAt', { mode: 'date', fsp: 3 }).notNull(),
  updatedAt: datetime('updatedAt', { mode: 'date', fsp: 3 }).notNull(),
}, t => ({ oneEach: uniqueIndex('StaffNoticeCategory_builtIn_key').on(t.builtIn) }));

/** Who has seen / confirmed a notice, and seen a school-news post or a school event — one row per person per item. */
export const staffNoticeSeen = mysqlTable('StaffNoticeSeen', {
  id: varchar('id', { length: 36 }).primaryKey(),
  itemKind: mysqlEnum('itemKind', ['NOTICE', 'SCHOOL_NEWS', 'EVENT']).notNull(),
  itemId: varchar('itemId', { length: 36 }).notNull(),
  teacherId: varchar('teacherId', { length: 36 }).notNull(),
  seenAt: datetime('seenAt', { mode: 'date', fsp: 3 }).notNull(),
  confirmedAt: datetime('confirmedAt', { mode: 'date', fsp: 3 }),
}, t => ({
  onePerPerson: uniqueIndex('StaffNoticeSeen_item_teacher_key').on(t.itemKind, t.itemId, t.teacherId),
  byTeacher: index('StaffNoticeSeen_teacher_idx').on(t.teacherId),
}));

/** What staff were told about an event's when and where (ADR 0022) — days 'YYYY-MM-DD', minutes after midnight (Malaysia). */
export type EventTold = { firstDay: string; lastDay: string; startMinute: number | null; endMinute: number | null; place: string | null; monthOnly?: boolean };

/** School events (school-events.md; ADR 0022, 0023): planned privately, confirmed to an audience of staff. Past is worked out on read. */
export const schoolEvents = mysqlTable('SchoolEvent', {
  id: varchar('id', { length: 36 }).primaryKey(),
  status: mysqlEnum('status', ['PLANNING', 'CONFIRMED', 'CANCELLED']).notNull(),
  title: varchar('title', { length: 120 }).notNull(),
  body: text('body'),
  place: varchar('place', { length: 120 }),
  firstDay: date('firstDay', { mode: 'string' }).notNull(),
  lastDay: date('lastDay', { mode: 'string' }).notNull(),
  /** Minutes after midnight, the same on every day; null = no times. */
  startMinute: smallint('startMinute'),
  endMinute: smallint('endMinute'),
  audienceEveryone: boolean('audienceEveryone').notNull().default(true),
  audienceBranchIds: jsonColumn('audienceBranchIds').$type<string[]>(),
  audienceDepartmentIds: jsonColumn('audienceDepartmentIds').$type<string[]>(),
  /** Person in charge (Teacher.id; optional; checked in code, no foreign key). */
  inChargeTeacherId: varchar('inChargeTeacherId', { length: 36 }),
  /** What staff were last told — set at Confirm and every change that tells them. */
  announced: jsonColumn('announced').$type<EventTold>(),
  /** The previous `announced` at the latest change that told staff — the "Was …" note. */
  changedFrom: jsonColumn('changedFrom').$type<EventTold>(),
  /** When staff were last told (the board's order). */
  lastToldAt: datetime('lastToldAt', { mode: 'date', fsp: 3 }),
  /** The cancel reason (older rows: a postpone reason, kept when moved to Cancelled — ADR 0025). */
  reason: varchar('reason', { length: 500 }),
  confirmedAt: datetime('confirmedAt', { mode: 'date', fsp: 3 }),
  cancelledAt: datetime('cancelledAt', { mode: 'date', fsp: 3 }),
  /** A cancelled event's last Malaysian day on the board's current list (BR-EV-19). */
  boardUntil: date('boardUntil', { mode: 'string' }),
  /** Reminder claims (ADR 0023): the first day each reminder was sent for — moving the dates sends again. */
  remindedWeekFor: date('remindedWeekFor', { mode: 'string' }),
  remindedDayFor: date('remindedDayFor', { mode: 'string' }),
  version: int('version').notNull().default(1),
  createdByUserId: varchar('createdByUserId', { length: 36 }).notNull(),
  createdAt: datetime('createdAt', { mode: 'date', fsp: 3 }).notNull(),
  updatedAt: datetime('updatedAt', { mode: 'date', fsp: 3 }).notNull(),
  updatedByUserId: varchar('updatedByUserId', { length: 36 }),
  updatedByName: varchar('updatedByName', { length: 191 }),
  /** A month-only event (BR-EV-34; ADR 0024): stored as its month's first and last day, no times; sent as the month. */
  monthOnly: boolean('monthOnly').notNull().default(false),
  /** Its current preparation stage (SchoolEventStage.id; BR-EV-40) — a past one shows Completed, a cancelled one none. */
  stageId: varchar('stageId', { length: 36 }),
  /** Managers' notes (BR-EV-46) — never in a staff payload. */
  notes: text('notes'),
  notesUpdatedAt: datetime('notesUpdatedAt', { mode: 'date', fsp: 3 }),
  notesUpdatedByName: varchar('notesUpdatedByName', { length: 191 }),
  /** The event this was copied from by Copy plan (BR-EV-45). */
  copiedFromId: varchar('copiedFromId', { length: 36 }),
}, t => ({ byStatus: index('SchoolEvent_status_lastDay_idx').on(t.status, t.lastDay), byStage: index('SchoolEvent_stageId_idx').on(t.stageId) }));

/** The school's preparation stages for events (BR-EV-39; ADR 0024) — an ordered list kept in Settings. "Completed" isn't a row. */
export const schoolEventStages = mysqlTable('SchoolEventStage', {
  id: varchar('id', { length: 36 }).primaryKey(),
  name: varchar('name', { length: 60 }).notNull(),
  sortOrder: int('sortOrder').notNull().default(0),
  createdAt: datetime('createdAt', { mode: 'date', fsp: 3 }).notNull(),
  updatedAt: datetime('updatedAt', { mode: 'date', fsp: 3 }).notNull(),
});

/** An event's history — append-only; who is null for the system (reminders). Deleting a Planning event deletes it too. */
export const schoolEventHistory = mysqlTable('SchoolEventHistory', {
  id: varchar('id', { length: 36 }).primaryKey(),
  eventId: varchar('eventId', { length: 36 }).notNull(),
  kind: varchar('kind', { length: 30 }).notNull(),
  byUserId: varchar('byUserId', { length: 36 }),
  byName: varchar('byName', { length: 191 }),
  at: datetime('at', { mode: 'date', fsp: 3 }).notNull(),
  detail: jsonColumn('detail').$type<Record<string, unknown>>(),
}, t => ({ byEvent: index('SchoolEventHistory_event_at_idx').on(t.eventId, t.at) }));

/** A notice's history, append-only: posted, edited, asked again (with the earlier words and records), pinned, reminded… */
export const staffNoticeEvents = mysqlTable('StaffNoticeEvent', {
  id: varchar('id', { length: 36 }).primaryKey(),
  noticeId: varchar('noticeId', { length: 36 }).notNull(),
  kind: varchar('kind', { length: 30 }).notNull(),
  byUserId: varchar('byUserId', { length: 36 }),
  byName: varchar('byName', { length: 191 }),
  at: datetime('at', { mode: 'date', fsp: 3 }).notNull(),
  detail: jsonColumn('detail'),
}, t => ({ byNotice: index('StaffNoticeEvent_notice_at_idx').on(t.noticeId, t.at) }));

/** What's left of a deleted notice (BR-NB-31): who, when and the counts — no text, no reader names. */
export const staffNoticeDeletions = mysqlTable('StaffNoticeDeletion', {
  id: varchar('id', { length: 36 }).primaryKey(),
  title: varchar('title', { length: 120 }).notNull(),
  postedByUserId: varchar('postedByUserId', { length: 36 }),
  postedByName: varchar('postedByName', { length: 191 }),
  postedAt: datetime('postedAt', { mode: 'date', fsp: 3 }),
  deletedByUserId: varchar('deletedByUserId', { length: 36 }).notNull(),
  deletedByName: varchar('deletedByName', { length: 191 }).notNull(),
  deletedAt: datetime('deletedAt', { mode: 'date', fsp: 3 }).notNull(),
  audienceCount: int('audienceCount').notNull(),
  seenCount: int('seenCount').notNull(),
  confirmedCount: int('confirmedCount').notNull(),
  asksConfirm: boolean('asksConfirm').notNull(),
});

/**
 * A staff member's own plan on their timetable (personal-tasks.md, ADR 0033): a weekday (0 = Monday) and a time, shown every
 * week, inside their working hours. Only the owner writes; the line above reads. Never read by the planner.
 */
export const personalTasks = mysqlTable('PersonalTask', {
  id: varchar('id', { length: 36 }).primaryKey(),
  teacherId: varchar('teacherId', { length: 36 }).notNull(),
  title: varchar('title', { length: 80 }).notNull(),
  dayOfWeek: int('dayOfWeek').notNull(),
  startMinute: int('startMinute').notNull(),
  durationMinutes: int('durationMinutes').notNull(),
  createdAt: datetime('createdAt', { mode: 'date', fsp: 3 }).notNull(),
  updatedAt: datetime('updatedAt', { mode: 'date', fsp: 3 }).notNull(),
}, t => ({ byTeacher: index('PersonalTask_teacher_idx').on(t.teacherId, t.dayOfWeek) }));

/**
 * Shadowing (operations-planner.md §14, ADR 0079): `teacherId` (A) sees `shadowedTeacherId`'s (B's) published lessons on
 * A's own Timetable. Set by planners and whole-school HR; no dates (until removed); a link counts only while both are
 * current staff. No foreign keys, like PersonalTask: staff rows are never deleted, and ids are checked on write.
 */
export const staffShadows = mysqlTable('StaffShadow', {
  id: varchar('id', { length: 36 }).primaryKey(),
  teacherId: varchar('teacherId', { length: 36 }).notNull(),
  shadowedTeacherId: varchar('shadowedTeacherId', { length: 36 }).notNull(),
  createdAt: datetime('createdAt', { mode: 'date', fsp: 3 }).notNull(),
  createdByUserId: varchar('createdByUserId', { length: 36 }),
  createdByName: varchar('createdByName', { length: 191 }),
}, t => ({
  pair: uniqueIndex('StaffShadow_pair_key').on(t.teacherId, t.shadowedTeacherId),
  byShadowed: index('StaffShadow_shadowed_idx').on(t.shadowedTeacherId),
}));

// Medical claims (medical-claims.md; ADR 0059): HR records a staff member's claim; what it approves is worked out once,
// under the person's lock, when it's saved. Money in whole sen. The status is worked out (statusOf), never stored.
export const medicalClaims = mysqlTable('MedicalClaim', {
  id: varchar('id', { length: 36 }).primaryKey(),
  teacherId: varchar('teacherId', { length: 36 }).notNull(),
  visitDate: date('visitDate', { mode: 'string' }).notNull(),
  clinic: varchar('clinic', { length: 120 }).notNull(),
  amountSen: int('amountSen').notNull(),
  approvedSen: int('approvedSen').notNull(),
  /** Shown to the staff member. No diagnosis field anywhere (BR-MED-8). */
  note: varchar('note', { length: 500 }).notNull().default(''),
  paidOn: date('paidOn', { mode: 'string' }),
  paidReference: varchar('paidReference', { length: 60 }),
  paidAt: datetime('paidAt', { mode: 'date', fsp: 3 }),
  paidByUserId: varchar('paidByUserId', { length: 36 }),
  paidByName: varchar('paidByName', { length: 191 }),
  recordedAt: datetime('recordedAt', { mode: 'date', fsp: 3 }).notNull(),
  recordedByUserId: varchar('recordedByUserId', { length: 36 }).notNull(),
  recordedByName: varchar('recordedByName', { length: 191 }).notNull(),
  updatedAt: datetime('updatedAt', { mode: 'date', fsp: 3 }).notNull(),
  version: int('version').notNull().default(1),
  /** The browser's key for one Record claim pop-up: a retry after a lost answer finds this claim, not a second one. */
  createKey: varchar('createKey', { length: 64 }),
}, t => ({
  byTeacher: index('MedicalClaim_teacher_visit_idx').on(t.teacherId, t.visitDate),
  createKey: uniqueIndex('MedicalClaim_createKey_key').on(t.createKey),
}));

/** A claim's receipts (optional, up to 3): private files, served only through signed-in routes without an extension. */
export const medicalClaimFiles = mysqlTable('MedicalClaimFile', {
  /** The stored file name's stem — the id in the download address. */
  id: varchar('id', { length: 36 }).primaryKey(),
  fileName: varchar('fileName', { length: 64 }).notNull(),
  claimId: varchar('claimId', { length: 36 }).notNull(),
  kind: mysqlEnum('kind', ['image', 'pdf']).notNull(),
  mime: varchar('mime', { length: 100 }).notNull(),
  size: int('size').notNull(),
  name: varchar('name', { length: 120 }).notNull(),
  position: int('position').notNull(),
  createdAt: datetime('createdAt', { mode: 'date', fsp: 3 }).notNull(),
}, t => ({ byClaim: index('MedicalClaimFile_claim_idx').on(t.claimId) }));

/**
 * One "Use with receipt" on a receipt reward (ADR 0073): what was spent, exactly as typed, in whole sen; what is paid,
 * fixed once at approval; and whether HR has marked it paid. A decline then a new ask makes a new row. Its state is
 * read from here (receiptStateOf), never stored on the redemption.
 */
export const rewardReceipts = mysqlTable('RewardReceipt', {
  id: varchar('id', { length: 36 }).primaryKey(),
  redemptionId: varchar('redemptionId', { length: 36 }).notNull(),
  teacherId: varchar('teacherId', { length: 36 }).notNull(),
  status: mysqlEnum('status', ['SUBMITTED', 'APPROVED', 'DECLINED']).notNull(),
  spentSen: int('spentSen').notNull(),
  receiptDate: date('receiptDate', { mode: 'string' }).notNull(),
  /** min(spentSen, the redemption's RM value in sen): set once, at approval. */
  payableSen: int('payableSen'),
  note: varchar('note', { length: 500 }),
  declineReason: varchar('declineReason', { length: 500 }),
  decidedAt: datetime('decidedAt', { mode: 'date', fsp: 3 }),
  decidedByUserId: varchar('decidedByUserId', { length: 36 }),
  decidedByName: varchar('decidedByName', { length: 191 }),
  paidOn: date('paidOn', { mode: 'string' }),
  /** HR's screens only — never sent to staff, the owner included (BR-PTS-320). */
  paidReference: varchar('paidReference', { length: 60 }),
  paidAt: datetime('paidAt', { mode: 'date', fsp: 3 }),
  paidByUserId: varchar('paidByUserId', { length: 36 }),
  paidByName: varchar('paidByName', { length: 191 }),
  submittedAt: datetime('submittedAt', { mode: 'date', fsp: 3 }).notNull(),
}, t => ({
  byRedemption: index('RewardReceipt_redemption_idx').on(t.redemptionId, t.submittedAt),
  byStatus: index('RewardReceipt_status_idx').on(t.status, t.decidedAt),
  byPaidOn: index('RewardReceipt_paidOn_idx').on(t.paidOn),
}));

/** A reward receipt's files (1 to 3, a photo or a PDF): private, served only through signed-in routes without an extension. */
export const rewardReceiptFiles = mysqlTable('RewardReceiptFile', {
  /** The stored file name's stem — the id in the download address. */
  id: varchar('id', { length: 36 }).primaryKey(),
  fileName: varchar('fileName', { length: 64 }).notNull(),
  receiptId: varchar('receiptId', { length: 36 }).notNull(),
  kind: mysqlEnum('kind', ['image', 'pdf']).notNull(),
  mime: varchar('mime', { length: 100 }).notNull(),
  size: int('size').notNull(),
  name: varchar('name', { length: 120 }).notNull(),
  position: int('position').notNull(),
  createdAt: datetime('createdAt', { mode: 'date', fsp: 3 }).notNull(),
}, t => ({ byReceipt: index('RewardReceiptFile_receipt_idx').on(t.receiptId) }));

/** Append-only (ADR 0073): each Mark as paid and Mark as not paid on a receipt reward. Never updated; no foreign key. */
export const rewardPayments = mysqlTable('RewardPayment', {
  id: varchar('id', { length: 36 }).primaryKey(),
  redemptionId: varchar('redemptionId', { length: 36 }).notNull(),
  receiptId: varchar('receiptId', { length: 36 }).notNull(),
  teacherId: varchar('teacherId', { length: 36 }).notNull(),
  kind: mysqlEnum('kind', ['PAID', 'NOT_PAID']).notNull(),
  amountSen: int('amountSen').notNull(),
  /** The date set, or (NOT_PAID) the one being undone. */
  paidOn: date('paidOn', { mode: 'string' }).notNull(),
  reference: varchar('reference', { length: 60 }),
  reason: varchar('reason', { length: 500 }),
  byUserId: varchar('byUserId', { length: 36 }).notNull(),
  byName: varchar('byName', { length: 191 }),
  at: datetime('at', { mode: 'date', fsp: 3 }).notNull(),
}, t => ({ byReceipt: index('RewardPayment_receipt_idx').on(t.receiptId) }));

/**
 * A staff member's Done record for an external-training course (ADR 0095 §2): `semester` is the semester it was done in
 * (`2026-S1` = Jan–Jun) — the course's frequency decides which semesters that counts for. A row = done.
 */
export const trainingCompletions = mysqlTable('TrainingCompletion', {
  teacherId: varchar('teacherId', { length: 36 }).notNull(),
  /** The course's id in the `required_training` setting — kept when the course is renamed or removed. */
  courseId: varchar('courseId', { length: 36 }).notNull(),
  semester: varchar('semester', { length: 7 }).notNull(),
  recordedBy: varchar('recordedBy', { length: 36 }).notNull(),
  recordedAt: datetime('recordedAt', { mode: 'date', fsp: 3 }).notNull(),
  /** Ticked by a recorder, or approved from the person's proof. Every record before external training is a tick. */
  source: mysqlEnum('source', ['TICK', 'PROOF']).notNull().default('TICK'),
  /** The approved proof it came from (source PROOF). */
  proofId: varchar('proofId', { length: 36 }),
  /** The proof's date attended (source PROOF); a tick shows `recordedAt`. */
  attendedOn: date('attendedOn', { mode: 'string' }),
}, t => ({
  pk: primaryKey({ columns: [t.teacherId, t.courseId, t.semester] }),
  bySemester: index('TrainingCompletion_teacher_semester_idx').on(t.teacherId, t.semester),
}));

/**
 * A staff member's proof that they attended a course (external-training.md BR-TRN-13 to 19; ADR 0095 §3): the date
 * attended decides its semester. It waits until whoever may record their training approves it (the course is then Done
 * from it — TrainingCompletion source PROOF) or rejects it with a reason; ticking the course approves it too
 * (decidedByTick). Withdrawn proofs are deleted. Decided proofs stay with the staff record.
 */
export const trainingProofs = mysqlTable('TrainingProof', {
  id: varchar('id', { length: 36 }).primaryKey(),
  teacherId: varchar('teacherId', { length: 36 }).notNull(),
  /** The course's id in the `required_training` setting. */
  courseId: varchar('courseId', { length: 36 }).notNull(),
  /** The semester of `attendedOn`. */
  semester: varchar('semester', { length: 7 }).notNull(),
  attendedOn: date('attendedOn', { mode: 'string' }).notNull(),
  note: varchar('note', { length: 500 }),
  status: mysqlEnum('status', ['WAITING', 'APPROVED', 'REJECTED']).notNull().default('WAITING'),
  /** Why it was rejected. */
  reason: varchar('reason', { length: 500 }),
  sentAt: datetime('sentAt', { mode: 'date', fsp: 3 }).notNull(),
  decidedByUserId: varchar('decidedByUserId', { length: 36 }),
  decidedByName: varchar('decidedByName', { length: 191 }),
  decidedAt: datetime('decidedAt', { mode: 'date', fsp: 3 }),
  /** Approved by ticking the course Done on the staff record (BR-TRN-17). */
  decidedByTick: boolean('decidedByTick').notNull().default(false),
}, t => ({
  byCourse: index('TrainingProof_teacher_course_idx').on(t.teacherId, t.courseId),
  byStatus: index('TrainingProof_status_idx').on(t.status),
}));

/** A photo or PDF on a training proof — up to 3, private (certificates carry IC numbers; ADR 0095 §4). */
export const trainingProofFiles = mysqlTable('TrainingProofFile', {
  /** The stored file name's stem — the id in the download address. */
  id: varchar('id', { length: 36 }).primaryKey(),
  fileName: varchar('fileName', { length: 64 }).notNull(),
  proofId: varchar('proofId', { length: 36 }).notNull(),
  teacherId: varchar('teacherId', { length: 36 }).notNull(),
  kind: mysqlEnum('kind', ['image', 'pdf']).notNull(),
  mime: varchar('mime', { length: 100 }).notNull(),
  size: int('size').notNull(),
  name: varchar('name', { length: 120 }).notNull(),
  position: int('position').notNull(),
  createdAt: datetime('createdAt', { mode: 'date', fsp: 3 }).notNull(),
}, t => ({ byProof: index('TrainingProofFile_proof_idx').on(t.proofId) }));

/** Every step of a person's external training — ticked, unticked, a proof sent, withdrawn, approved or rejected. Never changed. */
export const trainingHistory = mysqlTable('TrainingHistory', {
  id: varchar('id', { length: 36 }).primaryKey(),
  teacherId: varchar('teacherId', { length: 36 }).notNull(),
  courseId: varchar('courseId', { length: 36 }).notNull(),
  semester: varchar('semester', { length: 7 }).notNull(),
  action: mysqlEnum('action', ['TICKED', 'UNTICKED', 'PROOF_SENT', 'PROOF_WITHDRAWN', 'PROOF_APPROVED', 'PROOF_REJECTED']).notNull(),
  proofId: varchar('proofId', { length: 36 }),
  reason: varchar('reason', { length: 500 }),
  byUserId: varchar('byUserId', { length: 36 }).notNull(),
  byName: varchar('byName', { length: 191 }).notNull(),
  at: datetime('at', { mode: 'date', fsp: 3 }).notNull(),
}, t => ({ byTeacher: index('TrainingHistory_teacher_at_idx').on(t.teacherId, t.at) }));

/** The qualification incentive tier HR picked for a staff member (an id in the `qualification_tiers` setting). No row = none. */
export const teacherQualificationTiers = mysqlTable('TeacherQualificationTier', {
  teacherId: varchar('teacherId', { length: 36 }).primaryKey(),
  tierId: varchar('tierId', { length: 36 }).notNull(),
  updatedBy: varchar('updatedBy', { length: 36 }).notNull(),
  updatedAt: datetime('updatedAt', { mode: 'date', fsp: 3 }).notNull(),
});

/** A staff member's own limit (BR-MED-3): replaces the school's, with the school's period. 0 = not covered. */
export const medicalClaimLimits = mysqlTable('MedicalClaimLimit', {
  teacherId: varchar('teacherId', { length: 36 }).primaryKey(),
  amountSen: int('amountSen').notNull(),
  updatedAt: datetime('updatedAt', { mode: 'date', fsp: 3 }).notNull(),
});

/** Append-only (BR-MED-26): every claim step, and every change to the school's or a person's limit. Outlives a deleted claim. */
export const medicalClaimHistory = mysqlTable('MedicalClaimHistory', {
  id: varchar('id', { length: 36 }).primaryKey(),
  kind: mysqlEnum('kind', ['RECORDED', 'EDITED', 'PAID', 'NOT_PAID', 'DELETED', 'SCHOOL_LIMIT', 'OWN_LIMIT']).notNull(),
  /** Null for the school's limit. */
  teacherId: varchar('teacherId', { length: 36 }),
  /** No foreign key: the line stays once the claim is deleted. */
  claimId: varchar('claimId', { length: 36 }),
  before: json('before'),
  after: json('after'),
  reason: varchar('reason', { length: 500 }),
  byUserId: varchar('byUserId', { length: 36 }).notNull(),
  byName: varchar('byName', { length: 191 }).notNull(),
  at: datetime('at', { mode: 'date', fsp: 3 }).notNull(),
}, t => ({
  byClaim: index('MedicalClaimHistory_claim_idx').on(t.claimId),
  byTeacher: index('MedicalClaimHistory_teacher_idx').on(t.teacherId),
}));

// Feature ideas sent from the ⋯ menu (Request a feature). Admins review them in
// Tools → Feature requests; the sender only gets a "sent" confirmation — no status to follow.
export const featureRequests = mysqlTable('FeatureRequest', {
  id: varchar('id', { length: 36 }).primaryKey(),
  title: varchar('title', { length: 120 }).notNull(),
  message: text('message').notNull(),
  // Where they were when they sent it (path + query).
  pageUrl: varchar('pageUrl', { length: 500 }),
  appVersion: varchar('appVersion', { length: 20 }),
  requestedByUserId: varchar('requestedByUserId', { length: 36 }).notNull(),
  requestedByName: varchar('requestedByName', { length: 191 }).notNull(),
  status: mysqlEnum('status', ['NEW', 'REVIEWED']).notNull().default('NEW'),
  createdAt: datetime('createdAt', { mode: 'date', fsp: 3 }).notNull(),
  updatedAt: datetime('updatedAt', { mode: 'date', fsp: 3 }).notNull(),
});

// Incident reports (Operation → Incidents) — replaces the old Google Form.
// Any staff member can file one (teachers from their mobile app); the
// Operation module follows it up: OPEN → PARENT_INFORMED → RESOLVED.
// Date and time are kept exactly as reported ('YYYY-MM-DD' / 'HH:MM'),
// not as a datetime, so no timezone shift can move an incident's day.
export const incidentReports = mysqlTable('IncidentReport', {
  id: varchar('id', { length: 36 }).primaryKey(),
  incidentDate: varchar('incidentDate', { length: 10 }).notNull(),
  incidentTime: varchar('incidentTime', { length: 5 }).notNull(),
  location: varchar('location', { length: 191 }).notNull(),
  description: text('description').notNull(),
  actionsTaken: text('actionsTaken').notNull(),
  // Children involved who aren't enrolled students (e.g. a visiting
  // sibling) — enrolled ones are linked via IncidentReportStudent.
  otherChildren: varchar('otherChildren', { length: 500 }),
  status: mysqlEnum('status', ['OPEN', 'PARENT_INFORMED', 'RESOLVED']).notNull().default('OPEN'),
  // How it was followed up lives in IncidentReportLog (a timestamped log).
  reportedByUserId: varchar('reportedByUserId', { length: 36 }).notNull(),
  reportedByName: varchar('reportedByName', { length: 191 }).notNull(),
  statusUpdatedByName: varchar('statusUpdatedByName', { length: 191 }),
  statusUpdatedAt: datetime('statusUpdatedAt', { mode: 'date', fsp: 3 }),
  createdAt: datetime('createdAt', { mode: 'date', fsp: 3 }).notNull(),
  updatedAt: datetime('updatedAt', { mode: 'date', fsp: 3 }).notNull(),
});

// Which enrolled students an incident involved. childName is a snapshot
// taken when the report was filed, so the report still reads correctly if
// the child is later renamed or withdrawn.
export const incidentReportStudents = mysqlTable('IncidentReportStudent', {
  incidentReportId: varchar('incidentReportId', { length: 36 }).notNull(),
  studentId: varchar('studentId', { length: 36 }).notNull(),
  childName: varchar('childName', { length: 191 }).notNull(),
}, t => ({
  pk: primaryKey({ columns: [t.incidentReportId, t.studentId] }),
}));

// The follow-up log of an incident — append-only, so opening a report
// shows exactly how it was handled and by whom. kind: NOTE = a comment
// from a supervisor/principal; STATUS = the status moved (statusFrom →
// statusTo, with an optional comment in `body`); EDIT = the report's
// details were corrected (body lists what changed).
export const incidentReportLogs = mysqlTable('IncidentReportLog', {
  id: varchar('id', { length: 36 }).primaryKey(),
  incidentReportId: varchar('incidentReportId', { length: 36 }).notNull(),
  kind: mysqlEnum('kind', ['NOTE', 'STATUS', 'EDIT']).notNull(),
  body: text('body'),
  statusFrom: varchar('statusFrom', { length: 20 }),
  statusTo: varchar('statusTo', { length: 20 }),
  // How satisfied the parent was at the time of this entry — optional, set
  // alongside a comment: SATISFIED | NEUTRAL | CONCERNED | UPSET. Across a
  // child's incidents it shows whether repeat incidents are wearing on them.
  parentReaction: varchar('parentReaction', { length: 20 }),
  authorUserId: varchar('authorUserId', { length: 36 }).notNull(),
  authorName: varchar('authorName', { length: 191 }).notNull(),
  createdAt: datetime('createdAt', { mode: 'date', fsp: 3 }).notNull(),
});

// Facility issues (Operation → Facilities): any staff member reports
// something broken (door, leaking pipe, aircon…); facility managers move it
// OPEN → IN_PROGRESS → RESOLVED. statusNote is the latest word from the
// office ("plumber coming Thursday"), shown to the reporter too.
export const facilityIssues = mysqlTable('FacilityIssue', {
  id: varchar('id', { length: 36 }).primaryKey(),
  title: varchar('title', { length: 191 }).notNull(),
  category: varchar('category', { length: 20 }).notNull(),
  location: varchar('location', { length: 191 }).notNull(),
  description: text('description'),
  urgency: mysqlEnum('urgency', ['NORMAL', 'URGENT']).notNull().default('NORMAL'),
  status: mysqlEnum('status', ['OPEN', 'IN_PROGRESS', 'RESOLVED']).notNull().default('OPEN'),
  statusNote: varchar('statusNote', { length: 1000 }),
  // Photos / videos from the reporter — files live in the private upload
  // root (facilityAttachments.service), served only to reporter + managers.
  attachments: jsonColumn('attachments').$type<StoredFile[]>(),
  reportedByUserId: varchar('reportedByUserId', { length: 36 }).notNull(),
  reportedByName: varchar('reportedByName', { length: 191 }).notNull(),
  statusUpdatedByName: varchar('statusUpdatedByName', { length: 191 }),
  statusUpdatedAt: datetime('statusUpdatedAt', { mode: 'date', fsp: 3 }),
  resolvedAt: datetime('resolvedAt', { mode: 'date', fsp: 3 }),
  createdAt: datetime('createdAt', { mode: 'date', fsp: 3 }).notNull(),
  updatedAt: datetime('updatedAt', { mode: 'date', fsp: 3 }).notNull(),
});

// Purchase requests (Operation → Shopping List): any staff member asks for
// something to be bought; the supervisor works through the weekly list,
// ticking items Bought (optional cost + receipt photo) or Not buying (with a
// reason the requester sees). Unbought items carry over week to week.
export const purchaseRequests = mysqlTable('PurchaseRequest', {
  id: varchar('id', { length: 36 }).primaryKey(),
  item: varchar('item', { length: 191 }).notNull(),
  quantity: varchar('quantity', { length: 50 }).notNull(),
  purpose: varchar('purpose', { length: 191 }).notNull(),
  note: text('note'),
  link: varchar('link', { length: 500 }),
  status: mysqlEnum('status', ['REQUESTED', 'APPROVED', 'BOUGHT', 'NOT_BUYING', 'CANCELLED']).notNull().default('REQUESTED'),
  // Who will buy it: the supervisor (default), or the requester themselves
  // (after approval they tick it bought with cost + receipt, to be paid back).
  buyer: mysqlEnum('buyer', ['SUPERVISOR', 'SELF']).notNull().default('SUPERVISOR'),
  cost: decimal('cost', { precision: 10, scale: 2 }),
  // Receipt photo — private upload root (purchaseReceipts.service), managers only.
  // Photos the requester attached (e.g. the exact product) — private files, see purchasePhotos.service.
  photos: jsonColumn('photos').$type<StoredFile[]>(),
  receipt: jsonColumn('receipt').$type<StoredFile>(),
  declineReason: varchar('declineReason', { length: 500 }),
  // The supervisor's note on the item ("Out of stock at MR DIY, trying again
  // next week") — shown on the list and to the requester.
  supervisorNote: varchar('supervisorNote', { length: 500 }),
  supervisorNoteByName: varchar('supervisorNoteByName', { length: 191 }),
  requestedByUserId: varchar('requestedByUserId', { length: 36 }).notNull(),
  requestedByName: varchar('requestedByName', { length: 191 }).notNull(),
  handledByName: varchar('handledByName', { length: 191 }),
  handledAt: datetime('handledAt', { mode: 'date', fsp: 3 }),
  createdAt: datetime('createdAt', { mode: 'date', fsp: 3 }).notNull(),
  updatedAt: datetime('updatedAt', { mode: 'date', fsp: 3 }).notNull(),
});

// Every step a purchase request goes through — submitted, ticked bought,
// unticked, cost added, noted, turned down — with who and when. Only ever
// added to (never edited or deleted), so it settles "I asked for it on
// Monday" / "it was bought on Wednesday" questions.
export const purchaseRequestLogs = mysqlTable('PurchaseRequestLog', {
  id: varchar('id', { length: 36 }).primaryKey(),
  purchaseRequestId: varchar('purchaseRequestId', { length: 36 }).notNull(),
  kind: mysqlEnum('kind', ['REQUESTED', 'EDITED', 'CANCELLED', 'APPROVED', 'BOUGHT', 'BACK_TO_LIST', 'NOT_BUYING', 'COST', 'NOTE']).notNull(),
  detail: varchar('detail', { length: 500 }),
  authorUserId: varchar('authorUserId', { length: 36 }).notNull(),
  authorName: varchar('authorName', { length: 191 }).notNull(),
  createdAt: datetime('createdAt', { mode: 'date', fsp: 3 }).notNull(),
});

// New staff who didn't come through Recruitment fill in the public "New
// staff" form (/join); HR approves (creating their staff record via
// staffRecord.service) or rejects it under HR → New Staff.
export const staffJoinRequests = mysqlTable('StaffJoinRequest', {
  id: varchar('id', { length: 36 }).primaryKey(),
  fullName: varchar('fullName', { length: 191 }).notNull(),
  phone: varchar('phone', { length: 50 }).notNull(),
  dob: varchar('dob', { length: 10 }).notNull(),          // YYYY-MM-DD
  // Gmail preferred — it's what they'll use to sign in to the app.
  email: varchar('email', { length: 191 }).notNull(),
  note: text('note'),
  status: mysqlEnum('status', ['PENDING', 'APPROVED', 'REJECTED']).notNull().default('PENDING'),
  // Set on approval — the staff record this request became.
  teacherId: varchar('teacherId', { length: 36 }),
  rejectionReason: varchar('rejectionReason', { length: 500 }),
  reviewedByUserId: varchar('reviewedByUserId', { length: 36 }),
  reviewedByName: varchar('reviewedByName', { length: 191 }),
  reviewedAt: datetime('reviewedAt', { mode: 'date', fsp: 3 }),
  createdAt: datetime('createdAt', { mode: 'date', fsp: 3 }).notNull(),
});

// Org-wide list of section names a step can belong to (e.g. "Pre-shift
// Preparation", "Main Process") — admin-managed in Settings, same shape as
// sopCategories below. SopStep.section stores the name directly (not an FK,
// same loose-reference idiom used across this app) rather than an id, so a
// step's group label still resolves even if the section is later renamed
// or removed from the picker.
export const sopSections = mysqlTable('SopSection', {
  id: varchar('id', { length: 36 }).primaryKey(),
  name: varchar('name', { length: 100 }).notNull(),
  displayOrder: int('displayOrder').notNull().default(0),
  deletedAt: datetime('deletedAt', { mode: 'date', fsp: 3 }),
  createdAt: datetime('createdAt', { mode: 'date', fsp: 3 }).notNull(),
  updatedAt: datetime('updatedAt', { mode: 'date', fsp: 3 }).notNull(),
});

// Org-wide label taxonomy for SOPs — unlike a step's `section` (free-typed,
// local to one document), this is a shared lookup so the same label means
// the same thing across every SOP. Many-to-many with sopTemplates via
// sopTemplateCategories below (one SOP can carry several labels).
export const sopCategories = mysqlTable('SopCategory', {
  id: varchar('id', { length: 36 }).primaryKey(),
  name: varchar('name', { length: 100 }).notNull(),
  color: varchar('color', { length: 20 }).notNull(),
  displayOrder: int('displayOrder').notNull().default(0),
  // Open to every position, now and later (ADR 0076). Off = only the positions in SopCategoryPosition.
  allPositions: boolean('allPositions').notNull().default(false),
  deletedAt: datetime('deletedAt', { mode: 'date', fsp: 3 }),
  createdAt: datetime('createdAt', { mode: 'date', fsp: 3 }).notNull(),
  updatedAt: datetime('updatedAt', { mode: 'date', fsp: 3 }).notNull(),
});

// "This position may see this guide category" (ADR 0076). Replaced whole with the category's save; no foreign keys,
// like SopTemplateCategory. Ignored (but kept) while the category is allPositions.
export const sopCategoryPositions = mysqlTable('SopCategoryPosition', {
  id: varchar('id', { length: 36 }).primaryKey(),
  categoryId: varchar('categoryId', { length: 36 }).notNull(),
  positionId: varchar('positionId', { length: 10 }).notNull(),
  createdAt: datetime('createdAt', { mode: 'date', fsp: 3 }).notNull(),
}, t => ({
  categoryPosition: uniqueIndex('SopCategoryPosition_category_position_key').on(t.categoryId, t.positionId),
  byPosition: index('SopCategoryPosition_positionId_idx').on(t.positionId),
}));

// Join rows are fully replaced on every assignment (delete-then-insert, see
// setTemplateCategories) rather than soft-deleted — there's no history worth
// keeping for "this SOP had this label." A dangling row (pointing at a
// since-deleted category) is harmless: listTemplates joins with
// isNull(sopCategories.deletedAt), so it just stops resolving.
// A person's favourite How-To Guides — the Guides page opens on these.
export const sopFavorites = mysqlTable('SopFavorite', {
  id: varchar('id', { length: 36 }).primaryKey(),
  userId: varchar('userId', { length: 36 }).notNull(),
  sopTemplateId: varchar('sopTemplateId', { length: 36 }).notNull(),
  createdAt: datetime('createdAt', { mode: 'date', fsp: 3 }).notNull(),
}, t => ({
  userGuide: uniqueIndex('SopFavorite_user_guide_key').on(t.userId, t.sopTemplateId),
}));

export const sopTemplateCategories = mysqlTable('SopTemplateCategory', {
  id: varchar('id', { length: 36 }).primaryKey(),
  sopTemplateId: varchar('sopTemplateId', { length: 36 }).notNull(),
  categoryId: varchar('categoryId', { length: 36 }).notNull(),
  createdAt: datetime('createdAt', { mode: 'date', fsp: 3 }).notNull(),
});

// Steps within one SOP template. `section` is a free-typed grouping label
// (e.g. "Pre-shift Prep", "Main Process") local to this one document — not a
// cross-document taxonomy, so unlike missionCategories it isn't a separate
// admin-managed lookup table.
export const sopSteps = mysqlTable('SopStep', {
  id: varchar('id', { length: 36 }).primaryKey(),
  sopTemplateId: varchar('sopTemplateId', { length: 36 }).notNull(),
  section: varchar('section', { length: 100 }).notNull(),
  title: varchar('title', { length: 191 }).notNull(),
  detail: text('detail'),
  // Optional hand-off to another SOP document (e.g. "if quantity doesn't
  // match, follow the Exception Handling SOP"). Loose FK, same convention
  // as sopTemplateId above — not validated at the DB level, just app-side.
  // Left dangling (not nulled out) if the target is later deleted; the
  // frontend only renders the link when it can still resolve a title.
  linkedTemplateId: varchar('linkedTemplateId', { length: 36 }),
  // Optional photo for the step (StoredImage, kind 'guide-step') — shown on the
  // guide and its poster. Never changed in place: a new photo is a new id, so
  // older revisions keep the picture they had.
  imageId: varchar('imageId', { length: 36 }),
  displayOrder: int('displayOrder').notNull().default(0),
  deletedAt: datetime('deletedAt', { mode: 'date', fsp: 3 }),
  createdAt: datetime('createdAt', { mode: 'date', fsp: 3 }).notNull(),
  updatedAt: datetime('updatedAt', { mode: 'date', fsp: 3 }).notNull(),
});

// One real observation of a teacher performing a SOP. Status advances
// sequentially through 2 sign-off stages (trainer observation → assessor
// certification), each recording who signed and when. Terminal state is
// CERTIFIED.
export const sopObservations = mysqlTable('SopObservation', {
  id: varchar('id', { length: 36 }).primaryKey(),
  teacherId: varchar('teacherId', { length: 36 }).notNull(),
  sopTemplateId: varchar('sopTemplateId', { length: 36 }).notNull(),
  // Who's assigned to run the observation — set at creation, distinct from
  // trainerName/trainerAt below (the actual sign-off, recorded once the
  // trainer completes the checklist — usually the same person, but not
  // enforced, since the assigned trainer might hand it off).
  trainerId: varchar('trainerId', { length: 36 }),
  status: mysqlEnum('status', [
    'PENDING_TRAINER', 'PENDING_ASSESSOR', 'CERTIFIED',
  ]).notNull().default('PENDING_TRAINER'),
  trainerName: varchar('trainerName', { length: 191 }),
  trainerAt: datetime('trainerAt', { mode: 'date', fsp: 3 }),
  assessorName: varchar('assessorName', { length: 191 }),
  assessorAt: datetime('assessorAt', { mode: 'date', fsp: 3 }),
  notes: text('notes'),
  /** How its steps are marked, copied from Settings → Practice observations when assigned (null = pass / fail / N/A). */
  marking: jsonColumn('marking'),
  createdAt: datetime('createdAt', { mode: 'date', fsp: 3 }).notNull(),
  updatedAt: datetime('updatedAt', { mode: 'date', fsp: 3 }).notNull(),
});

// Per-step checklist result for one observation. Pre-created (status NA) for
// every active step when the observation is created, then marked by the
// assessor at the PENDING_ASSESSOR stage — the trainer trains against the
// checklist but doesn't score it.
export const sopObservationStepResults = mysqlTable('SopObservationStepResult', {
  id: varchar('id', { length: 36 }).primaryKey(),
  observationId: varchar('observationId', { length: 36 }).notNull(),
  sopStepId: varchar('sopStepId', { length: 36 }).notNull(),
  passed: mysqlEnum('passed', ['PASS', 'FAIL', 'NA']).notNull().default('NA'),
  /** Marked on levels: which one (its position); passed is then worked out against the pass mark. null = pass / fail, or N/A. */
  level: int('level'),
  note: text('note'),
  createdAt: datetime('createdAt', { mode: 'date', fsp: 3 }).notNull(),
  updatedAt: datetime('updatedAt', { mode: 'date', fsp: 3 }).notNull(),
});

// Monthly appraisal score per teacher. Average of recent months drives the
// "average appraisal needed" promotion gate (Settings → Grow my pay) on the Teacher Career Page.
// One row per (teacherId, year, month) pair; month is 0–11 to match JS.
export const teacherAppraisals = mysqlTable('TeacherAppraisal', {
  id: varchar('id', { length: 36 }).primaryKey(),
  teacherId: varchar('teacherId', { length: 36 }).notNull(),
  year: int('year').notNull(),
  month: int('month').notNull(),
  score: float('score').notNull(),
  notes: text('notes'),
  evaluatedBy: varchar('evaluatedBy', { length: 191 }),
  /** Set when this month's score came from an appraisal done with a form (Appraisal.id) — not copied back into the engine. */
  engineAppraisalId: varchar('engineAppraisalId', { length: 36 }),
  createdAt: datetime('createdAt', { mode: 'date', fsp: 3 }).notNull(),
  updatedAt: datetime('updatedAt', { mode: 'date', fsp: 3 }).notNull(),
});

// Who looked at sensitive records (pay, finance, appraisals, applicants) and
// when — Admin → Access Log. Add-only; one row per person, area and page per
// few minutes (see accessLog.service), kept for a year.
export const sensitiveAccessLogs = mysqlTable('SensitiveAccessLog', {
  id: varchar('id', { length: 36 }).primaryKey(),
  userId: varchar('userId', { length: 36 }).notNull(),
  userEmail: varchar('userEmail', { length: 191 }).notNull(),
  /** A key from ACCESS_AREAS (FINANCE, PAYROLL, STAFF_PAY…). */
  area: varchar('area', { length: 30 }).notNull(),
  /** What was opened, e.g. "GET /api/salary/teachers". */
  action: varchar('action', { length: 191 }).notNull(),
  /** Whose record it was, when it was one staff member's. */
  subjectTeacherId: varchar('subjectTeacherId', { length: 36 }),
  ip: varchar('ip', { length: 64 }),
  createdAt: datetime('createdAt', { mode: 'date', fsp: 3 }).notNull(),
});

// ── Customizable appraisals (template engine) ───────────────────────────────
// A template says WHAT an appraisal measures (weighted sections → weighted
// criteria, each manual or auto from a metric source) and WHO handles it
// (stages assigned to positions). Editing a template makes a new version;
// appraisals keep the version they were scored on. Scoring lives in one
// place: services/appraisalScoring.service.ts.
export const appraisalTemplates = mysqlTable('AppraisalTemplate', {
  id: varchar('id', { length: 36 }).primaryKey(),
  name: varchar('name', { length: 191 }).notNull(),
  description: text('description'),
  // MANUAL = no schedule: an appraisal with this form is started by hand when needed.
  frequency: mysqlEnum('frequency', ['MONTHLY', 'QUARTERLY', 'YEARLY', 'MANUAL']).notNull().default('MONTHLY'),
  status: mysqlEnum('status', ['DRAFT', 'ACTIVE', 'RETIRED']).notNull().default('DRAFT'),
  version: int('version').notNull().default(1),
  // Every version of one template shares the id of its first version.
  familyId: varchar('familyId', { length: 36 }).notNull(),
  // What a missing criterion does to the total: block submitting, or spread
  // its weight over the rest.
  missingPolicy: mysqlEnum('missingPolicy', ['REQUIRE_ALL', 'REWEIGHT']).notNull().default('REQUIRE_ALL'),
  // The built-in one-criterion template that holds appraisals from before the engine.
  isLegacy: boolean('isLegacy').notNull().default(false),
  createdAt: datetime('createdAt', { mode: 'date', fsp: 3 }).notNull(),
  updatedAt: datetime('updatedAt', { mode: 'date', fsp: 3 }).notNull(),
});

export const appraisalSections = mysqlTable('AppraisalSection', {
  id: varchar('id', { length: 36 }).primaryKey(),
  templateId: varchar('templateId', { length: 36 }).notNull(),
  name: varchar('name', { length: 191 }).notNull(),
  /** % of the total (sections of a template add up to 100). */
  weight: float('weight').notNull(),
  sortOrder: int('sortOrder').notNull().default(0),
});

export const appraisalCriteria = mysqlTable('AppraisalCriterion', {
  id: varchar('id', { length: 36 }).primaryKey(),
  sectionId: varchar('sectionId', { length: 36 }).notNull(),
  name: varchar('name', { length: 191 }).notNull(),
  description: text('description'),
  /** % of its section (criteria of a section add up to 100). */
  weight: float('weight').notNull(),
  // POINTS = scored as the average of its points (AppraisalCriterionPoint), each scored its own way.
  // FORM = scored as a scoring form's weighted total — scaleConfig holds a copy: { scoringFormId, name, sections }.
  inputType: mysqlEnum('inputType', ['RATING', 'PERCENT', 'YES_NO', 'PASS_FAIL', 'LEVELS', 'NUMBER', 'AUTO', 'POINTS', 'FORM']).notNull(),
  // RATING: { max, levels: [{ value, label, description }] } · NUMBER: { target, higherIsBetter }
  // AUTO: { bands?: [{ upTo, score }] } — see appraisalScoring.service.
  scaleConfig: jsonColumn('scaleConfig'),
  // AUTO only — a key in the metric-source registry (e.g. "sop_observation_pass_rate").
  metricSource: varchar('metricSource', { length: 64 }),
  sortOrder: int('sortOrder').notNull().default(0),
});

// Optional third level: the points a criterion is judged on (e.g. "Love and
// patience" → "Speaks calmly", "Doesn't scold"). Each point is scored its own
// way (a rating, yes/no…); the criterion's score is the average of their
// 0–100 scores. A criterion with no points is scored directly.
export const appraisalCriterionPoints = mysqlTable('AppraisalCriterionPoint', {
  id: varchar('id', { length: 36 }).primaryKey(),
  criterionId: varchar('criterionId', { length: 36 }).notNull(),
  name: varchar('name', { length: 191 }).notNull(),
  // How this point is scored; null (points saved before this existed) = the criterion's own way.
  inputType: mysqlEnum('inputType', ['RATING', 'PERCENT', 'YES_NO', 'PASS_FAIL', 'LEVELS', 'NUMBER']),
  scaleConfig: jsonColumn('scaleConfig'),
  sortOrder: int('sortOrder').notNull().default(0),
});

// Rating scales to pick from when a criterion (or point) is scored on a rating:
// a name and a word + "what it looks like" for each level. A criterion takes a
// COPY of the levels, so changing a scale never changes a form already built.
// Exactly one is the default (preselected for new criteria).
export const appraisalRatingScales = mysqlTable('AppraisalRatingScale', {
  id: varchar('id', { length: 36 }).primaryKey(),
  name: varchar('name', { length: 100 }).notNull(),
  /** Levels 1…max. */
  max: int('max').notNull(),
  /** [{ value, label, description? }], one per level. */
  levels: jsonColumn('levels').notNull(),
  isDefault: boolean('isDefault').notNull().default(false),
  /** Inactive = kept, but not offered when picking a scale. The default is always active. */
  isActive: boolean('isActive').notNull().default(true),
  createdAt: datetime('createdAt', { mode: 'date', fsp: 3 }).notNull(),
  updatedAt: datetime('updatedAt', { mode: 'date', fsp: 3 }).notNull(),
});

// Scoring forms: reusable "What's scored" bodies — weighted sections and
// criteria, built like an appraisal form's — that an appraisal criterion can be
// scored from. The criterion keeps a copy, so editing one never changes a form.
export const appraisalScoringForms = mysqlTable('AppraisalScoringForm', {
  id: varchar('id', { length: 36 }).primaryKey(),
  name: varchar('name', { length: 100 }).notNull(),
  /** [{ name, weight, criteria: [{ name, weight, inputType, scaleConfig, points }] }] — same shape as an appraisal form's. */
  sections: jsonColumn('sections').notNull(),
  /** Optional: which positions it's meant for (a hint when picking it — not a restriction). */
  positionIds: jsonColumn('positionIds'),
  /** Made from SOPs (each step pass / fail / N/A, as in an SOP observation): their ids. Its steps aren't edited by hand. */
  sopTemplateIds: jsonColumn('sopTemplateIds'),
  /** Inactive = kept, but not offered when picking a scoring form. */
  isActive: boolean('isActive').notNull().default(true),
  createdAt: datetime('createdAt', { mode: 'date', fsp: 3 }).notNull(),
  updatedAt: datetime('updatedAt', { mode: 'date', fsp: 3 }).notNull(),
});

// Who handles an appraisal, in order: e.g. 1 Assess (Supervisor, Assistant
// Supervisor — their own team) → 2 Sign off (Principal — anyone) → 3 Acknowledge
// (the staff member). Stages are rows, so the chain is set in Settings.
export const appraisalStages = mysqlTable('AppraisalStage', {
  id: varchar('id', { length: 36 }).primaryKey(),
  templateId: varchar('templateId', { length: 36 }).notNull(),
  name: varchar('name', { length: 100 }).notNull(),
  kind: mysqlEnum('kind', ['ASSESS', 'SIGN_OFF', 'ACKNOWLEDGE']).notNull(),
  /** ANYONE in the positions, or only those the staff member reports to. Ignored for ACKNOWLEDGE. */
  scope: mysqlEnum('scope', ['ANYONE', 'OWN_TEAM']).notNull().default('ANYONE'),
  sortOrder: int('sortOrder').notNull().default(0),
});

export const appraisalStagePositions = mysqlTable('AppraisalStagePosition', {
  id: varchar('id', { length: 36 }).primaryKey(),
  stageId: varchar('stageId', { length: 36 }).notNull(),
  positionId: varchar('positionId', { length: 10 }).notNull(),
});

// Which template applies to whom: a position, or one staff member (overrides their position's).
export const appraisalAssignments = mysqlTable('AppraisalAssignment', {
  id: varchar('id', { length: 36 }).primaryKey(),
  /** The template family — the active version at the time an appraisal starts is used. */
  templateFamilyId: varchar('templateFamilyId', { length: 36 }).notNull(),
  positionId: varchar('positionId', { length: 10 }),
  teacherId: varchar('teacherId', { length: 36 }),
  createdAt: datetime('createdAt', { mode: 'date', fsp: 3 }).notNull(),
});

export const appraisals = mysqlTable('Appraisal', {
  id: varchar('id', { length: 36 }).primaryKey(),
  teacherId: varchar('teacherId', { length: 36 }).notNull(),
  /** The exact template version it was scored on. */
  templateId: varchar('templateId', { length: 36 }).notNull(),
  periodYear: int('periodYear').notNull(),
  /** 0–11 for monthly; first month of the period otherwise. */
  periodMonth: int('periodMonth').notNull(),
  /** The period it covers: MONTHLY / QUARTERLY / YEARLY / ONCE (a month), from its schedule. Null = a month. */
  periodType: varchar('periodType', { length: 10 }),
  status: mysqlEnum('status', ['IN_PROGRESS', 'SENT_BACK', 'AWAITING_SIGN_OFF', 'AWAITING_ACKNOWLEDGEMENT', 'COMPLETED']).notNull().default('IN_PROGRESS'),
  /** Which stage it's at (AppraisalStage.sortOrder); null once completed. */
  currentStageOrder: int('currentStageOrder'),
  /** 0–100, set when scored (one decimal). */
  totalScore: float('totalScore'),
  comments: text('comments'),
  assessedByUserId: varchar('assessedByUserId', { length: 36 }),
  assessedByName: varchar('assessedByName', { length: 191 }),
  /** The TeacherAppraisal row this came from, for appraisals from before the engine. */
  legacyAppraisalId: varchar('legacyAppraisalId', { length: 36 }),
  completedAt: datetime('completedAt', { mode: 'date', fsp: 3 }),
  createdAt: datetime('createdAt', { mode: 'date', fsp: 3 }).notNull(),
  updatedAt: datetime('updatedAt', { mode: 'date', fsp: 3 }).notNull(),
});

/**
 * HRMS → Appraisal schedule: one staff member on one appraisal form, repeating (every month / quarter /
 * year on a day) or once on a date. The scheduler creates each appraisal when its day comes.
 */
export const appraisalSchedules = mysqlTable('AppraisalSchedule', {
  id: varchar('id', { length: 36 }).primaryKey(),
  teacherId: varchar('teacherId', { length: 36 }).notNull(),
  /** The form family — its live version when each appraisal is created. */
  templateFamilyId: varchar('templateFamilyId', { length: 36 }).notNull(),
  repeatEvery: mysqlEnum('repeatEvery', ['ONCE', 'MONTHLY', 'QUARTERLY', 'YEARLY']).notNull(),
  /** 1–28. */
  dayOfMonth: int('dayOfMonth').notNull().default(1),
  /** YEARLY: which month (0–11). */
  monthOfYear: int('monthOfYear'),
  /** 'YYYY-MM-DD' — nothing before this day (ONCE: the day). */
  startsOn: varchar('startsOn', { length: 10 }).notNull(),
  /** The last period it created one for (year*12+month), so it never makes the same one twice. */
  lastPeriodKey: int('lastPeriodKey'),
  createdByUserId: varchar('createdByUserId', { length: 36 }),
  createdAt: datetime('createdAt', { mode: 'date', fsp: 3 }).notNull(),
  updatedAt: datetime('updatedAt', { mode: 'date', fsp: 3 }).notNull(),
});

export const appraisalScores = mysqlTable('AppraisalScore', {
  id: varchar('id', { length: 36 }).primaryKey(),
  appraisalId: varchar('appraisalId', { length: 36 }).notNull(),
  criterionId: varchar('criterionId', { length: 36 }).notNull(),
  /** Set when this is the score for one point of the criterion; null = the criterion as a whole. */
  pointId: varchar('pointId', { length: 36 }),
  /** What the assessor entered (rating level, %, 0/1, number) — or the accepted auto value. */
  rawValue: float('rawValue'),
  /** AUTO criteria: the value pulled from data when the appraisal started (kept even if overridden). */
  autoValue: float('autoValue'),
  /** Required when rawValue differs from autoValue. */
  overrideReason: varchar('overrideReason', { length: 500 }),
  /** 0–100. */
  normalised: float('normalised'),
  comment: text('comment'),
});

// Add-only record of every step (started, scored, sent back, signed off, acknowledged).
export const appraisalLogs = mysqlTable('AppraisalLog', {
  id: varchar('id', { length: 36 }).primaryKey(),
  appraisalId: varchar('appraisalId', { length: 36 }).notNull(),
  kind: varchar('kind', { length: 30 }).notNull(),
  detail: varchar('detail', { length: 500 }),
  authorUserId: varchar('authorUserId', { length: 36 }),
  authorName: varchar('authorName', { length: 191 }).notNull(),
  createdAt: datetime('createdAt', { mode: 'date', fsp: 3 }).notNull(),
});

// Per-teacher progress on a single mission. One row per (teacherId, missionId)
// pair. Rows persist even after a mission is soft-deleted so we can show
// historical career progression on the teacher's profile.
export const teacherMissionProgress = mysqlTable('TeacherMissionProgress', {
  id: varchar('id', { length: 36 }).primaryKey(),
  teacherId: varchar('teacherId', { length: 36 }).notNull(),
  missionId: varchar('missionId', { length: 36 }).notNull(),
  status: mysqlEnum('status', ['PENDING', 'IN_PROGRESS', 'UNDER_REVIEW', 'COMPLETED']).notNull().default('PENDING'),
  evidenceCount: int('evidenceCount').notNull().default(0),
  evidenceTotal: int('evidenceTotal').notNull().default(0),
  // Teacher-pinned focus flag — when true the mission appears in the
  // Career page's "Current Targets" list. Independent of status: a
  // target can be Not Started, In Progress, or Awaiting Review.
  isTargeted: boolean('isTargeted').notNull().default(false),
  notes: text('notes'),
  startedAt: datetime('startedAt', { mode: 'date', fsp: 3 }),
  submittedAt: datetime('submittedAt', { mode: 'date', fsp: 3 }),
  approvedAt: datetime('approvedAt', { mode: 'date', fsp: 3 }),
  approvedBy: varchar('approvedBy', { length: 36 }),
  createdAt: datetime('createdAt', { mode: 'date', fsp: 3 }).notNull(),
  updatedAt: datetime('updatedAt', { mode: 'date', fsp: 3 }).notNull(),
});

export const operatingCostCategoryGroups = mysqlTable('OperatingCostCategoryGroup', {
  id: varchar('id', { length: 36 }).primaryKey(),
  name: varchar('name', { length: 191 }).notNull(),
  sortOrder: int('sortOrder').notNull().default(0),
  isProtected: boolean('isProtected').notNull().default(false),
  // Group-level override: when false, every category under this group is
  // excluded from the operating cost sum regardless of its own flag — the
  // effective inclusion is (group.include AND category.include).
  includeInOperatingCostSum: boolean('includeInOperatingCostSum').notNull().default(true),
  createdAt: datetime('createdAt', { mode: 'date', fsp: 3 }).notNull(),
  updatedAt: datetime('updatedAt', { mode: 'date', fsp: 3 }).notNull(),
});

export const operatingCostCategories = mysqlTable('OperatingCostCategory', {
  id: varchar('id', { length: 36 }).primaryKey(),
  name: varchar('name', { length: 191 }).notNull(),
  groupId: varchar('groupId', { length: 36 }).notNull(),
  sortOrder: int('sortOrder').notNull().default(0),
  defaultAmount: float('defaultAmount'),
  monthlyBudget: float('monthlyBudget'),
  // Whether entries under this category count toward the monthly operating
  // cost total that feeds the Expense Ratio Target (Finance settings) and
  // therefore profit-share/bonus-pool eligibility. Defaults true so existing
  // categories keep today's behavior; admins flip specific line items (e.g.
  // one-off HR benefits) out of the ratio without losing the record itself.
  includeInOperatingCostSum: boolean('includeInOperatingCostSum').notNull().default(true),
  createdAt: datetime('createdAt', { mode: 'date', fsp: 3 }).notNull(),
  updatedAt: datetime('updatedAt', { mode: 'date', fsp: 3 }).notNull(),
});

export const operatingCosts = mysqlTable('OperatingCost', {
  id: varchar('id', { length: 36 }).primaryKey(),
  year: int('year').notNull(),
  month: int('month').notNull(),
  categoryId: varchar('categoryId', { length: 36 }).notNull(),
  amount: float('amount').notNull().default(0),
  notes: text('notes'),
  // Per-entry override: when false, this specific (category, month) entry is
  // excluded from the operating cost sum even though its category/group are
  // otherwise included — e.g. a one-off spend that shouldn't count against
  // that month's ratio. Effective inclusion = group.include AND
  // category.include AND entry.include.
  includeInOperatingCostSum: boolean('includeInOperatingCostSum').notNull().default(true),
  // The P&L import that filled this amount (null = typed in). Cleared when someone changes the amount.
  importId: varchar('importId', { length: 36 }),
  createdAt: datetime('createdAt', { mode: 'date', fsp: 3 }).notNull(),
  updatedAt: datetime('updatedAt', { mode: 'date', fsp: 3 }).notNull(),
});

/**
 * What to do with a P&L line by its name, remembered from earlier imports
 * (or set up front — payroll lines are always skipped). `lineKey` is the
 * normalised name (pnlImport.logic normaliseLineName).
 */
export const operatingCostImportRules = mysqlTable('OperatingCostImportRule', {
  id: varchar('id', { length: 36 }).primaryKey(),
  lineKey: varchar('lineKey', { length: 191 }).notNull(),
  lineName: varchar('lineName', { length: 191 }).notNull(),
  action: mysqlEnum('action', ['RECORD', 'SKIP']).notNull(),
  categoryId: varchar('categoryId', { length: 36 }),
  createdAt: datetime('createdAt', { mode: 'date', fsp: 3 }).notNull(),
  updatedAt: datetime('updatedAt', { mode: 'date', fsp: 3 }).notNull(),
}, t => ({ lineKey: uniqueIndex('OperatingCostImportRule_lineKey_key').on(t.lineKey) }));

/** Every AI request, from every feature — for the monthly limit, usage in Settings → AI, and comparing providers. */
export const aiRequests = mysqlTable('AiRequest', {
  id: varchar('id', { length: 36 }).primaryKey(),
  /** The AI feature (services/ai/registry AI_FEATURES), e.g. 'pnl-reading'. */
  feature: varchar('feature', { length: 40 }).notNull(),
  provider: varchar('provider', { length: 40 }).notNull(),
  model: varchar('model', { length: 80 }).notNull(),
  userId: varchar('userId', { length: 36 }).notNull(),
  /** The answer fitted the feature's format (it may still fail the feature's checks). */
  ok: boolean('ok').notNull(),
  /** It also passed the feature's own checks (P&L reading: amounts printed, sections add up). */
  passedChecks: boolean('passedChecks').notNull().default(false),
  inputTokens: int('inputTokens'),
  outputTokens: int('outputTokens'),
  createdAt: datetime('createdAt', { mode: 'date', fsp: 3 }).notNull(),
}, t => ({
  providerCreated: index('AiRequest_provider_created_idx').on(t.provider, t.createdAt),
  featureCreated: index('AiRequest_feature_created_idx').on(t.feature, t.createdAt),
}));

/** One line of a P&L that wasn't recorded, and why — shown on that month until dismissed. */
export interface NotImportedLine { name: string; section: string; amount: number; reason: string }

/** Each P&L imported into Operating Costs: who, which month, which reader, and what was left out. */
export const operatingCostImports = mysqlTable('OperatingCostImport', {
  id: varchar('id', { length: 36 }).primaryKey(),
  year: int('year').notNull(),
  month: int('month').notNull(), // 0-11, as OperatingCost
  fileName: varchar('fileName', { length: 191 }).notNull(),
  provider: varchar('provider', { length: 40 }).notNull(),
  model: varchar('model', { length: 80 }).notNull(),
  instructionsVersion: int('instructionsVersion').notNull(),
  importedByUserId: varchar('importedByUserId', { length: 36 }).notNull(),
  importedByName: varchar('importedByName', { length: 191 }).notNull(),
  recordedCount: int('recordedCount').notNull(),
  recordedTotal: double('recordedTotal').notNull(),
  notImported: jsonColumn('notImported').$type<NotImportedLine[]>().notNull(),
  dismissedAt: datetime('dismissedAt', { mode: 'date', fsp: 3 }),
  createdAt: datetime('createdAt', { mode: 'date', fsp: 3 }).notNull(),
}, t => ({ month: index('OperatingCostImport_year_month_idx').on(t.year, t.month) }));

export const classrooms = mysqlTable('Classroom', {
  id: varchar('id', { length: 36 }).primaryKey(),
  name: varchar('name', { length: 191 }).notNull(),
  capacity: int('capacity'),
  startMinute: int('startMinute'),
  endMinute: int('endMinute'),
  daysOfWeek: jsonColumn('daysOfWeek'),
  /** The branch it's at (Settings → Company → Branches, by id). */
  branchId: varchar('branchId', { length: 36 }),
  isActive: boolean('isActive').notNull().default(true),
  createdAt: datetime('createdAt', { mode: 'date', fsp: 3 }).notNull(),
  updatedAt: datetime('updatedAt', { mode: 'date', fsp: 3 }).notNull(),
});

export const subjects = mysqlTable('Subject', {
  id: varchar('id', { length: 36 }).primaryKey(),
  name: varchar('name', { length: 191 }).notNull(),
  color: varchar('color', { length: 7 }).notNull(),
  lessonsPerWeek: int('lessonsPerWeek'),
  defaultDuration: int('defaultDuration').default(60),
  classLessons: jsonColumn('classLessons'),
  /** Most lessons of it a class has in one day; null = 1 (no repeats in a day). */
  maxPerDay: int('maxPerDay'),
  /** Each class's preferred days (FB-121, ADR 0048): class id → weekdays, 0 = Monday. A wish Auto-plan tries first; null = none. */
  classPreferredDays: jsonColumn('classPreferredDays'),
  /** Its allowed time (FB-135, ADR 0058): one window for every class and day, minutes from midnight; both null = any time. A hard rule. */
  allowedStartMinute: int('allowedStartMinute'),
  allowedEndMinute: int('allowedEndMinute'),
  /** The branch it's taught at (Settings → Company → Branches, by id). */
  branchId: varchar('branchId', { length: 36 }),
  createdAt: datetime('createdAt', { mode: 'date', fsp: 3 }).notNull(),
});

/** Task categories — the school's own list (Settings → Task categories; FB-16, ADR 0017). A task's colour is its category's. */
export const plannerTaskCategories = mysqlTable('PlannerTaskCategory', {
  id: varchar('id', { length: 36 }).primaryKey(),
  name: varchar('name', { length: 191 }).notNull(),
  color: varchar('color', { length: 7 }).notNull(),
  /** Whether a NEW task in it starts as counting as working time (off for Break) — only a starting value. */
  newTasksUseWorkTime: boolean('newTasksUseWorkTime').notNull().default(true),
  sortOrder: int('sortOrder').notNull().default(0),
  createdAt: datetime('createdAt', { mode: 'date', fsp: 3 }).notNull(),
  updatedAt: datetime('updatedAt', { mode: 'date', fsp: 3 }).notNull(),
});

export const plannerTasks = mysqlTable('PlannerTask', {
  id: varchar('id', { length: 36 }).primaryKey(),
  name: varchar('name', { length: 191 }).notNull(),
  /** Its category (PlannerTaskCategory.id) — the colour comes from there. */
  categoryId: varchar('categoryId', { length: 36 }).notNull(),
  /** @deprecated The old fixed category code — kept one release for rollback (ADR 0017), then dropped. Never written. */
  category: varchar('category', { length: 16 }),
  /** @deprecated The task's own colour — replaced by the category's; kept one release, then dropped. Never written. */
  color: varchar('color', { length: 7 }),
  defaultDuration: int('defaultDuration').notNull().default(30),
  /** How many times a week it's done (per teacher when `requiredForAll`, else for the branch); null = no set number. */
  timesPerWeek: int('timesPerWeek'),
  /** The days it may be done (0 = Monday); null / empty = any working day. */
  daysOfWeek: jsonColumn('daysOfWeek'),
  /** Every teacher needs it (e.g. a lunch break) — `timesPerWeek` counts per teacher. */
  requiredForAll: boolean('requiredForAll').notNull().default(false),
  /** Counts as working time — off for e.g. a lunch break: it doesn't use up the teacher's hours (they're still busy then). */
  usesWorkTime: boolean('usesWorkTime').notNull().default(true),
  /** Auto-plan plans it (its times a week, on its days); off = only planned by hand. */
  autoPlanned: boolean('autoPlanned').notNull().default(true),
  /** How many times on each of its days (per teacher when `requiredForAll`); null = no set number. */
  timesPerDay: int('timesPerDay'),
  /** Its icon on the timetable (a key from the planner's icon set); null = the default task icon. */
  icon: varchar('icon', { length: 32 }),
  /** When in the day it may be done — [{ start, end }] in minutes (e.g. lunch 11 AM–3 PM); null / empty = any time. */
  timeWindows: jsonColumn('timeWindows'),
  /** At most this many can be doing it at the same time (e.g. 2 on lunch at once); null = no limit. */
  maxAtOnce: int('maxAtOnce'),
  /** The lunch break (ADR 0053): at most one task. Each teacher's lunch parts are its blocks, in its time windows. */
  isLunch: boolean('isLunch').notNull().default(false),
  createdAt: datetime('createdAt', { mode: 'date', fsp: 3 }).notNull(),
});

/** A stand-in teacher for planning ahead (not hired yet) — planner only: never in HR, payroll or staff lists. */
export const placeholderTeachers = mysqlTable('PlaceholderTeacher', {
  id: varchar('id', { length: 36 }).primaryKey(),
  name: varchar('name', { length: 191 }).notNull(),
  color: varchar('color', { length: 7 }).notNull(),
  branchIds: jsonColumn('branchIds'),
  allowedSubjectIds: jsonColumn('allowedSubjectIds'),
  allowedClassroomIds: jsonColumn('allowedClassroomIds'),
  workStartMinute: int('workStartMinute').notNull(),
  workEndMinute: int('workEndMinute').notNull(),
  workDays: jsonColumn('workDays'),
  /** null = the default lunch break. The planner's for a placeholder (BR-PLAN-99). */
  lunchBreakMinutes: int('lunchBreakMinutes'),
  /** How many equal parts its lunch is planned in, 1 to 3 (ADR 0053). */
  lunchParts: int('lunchParts').notNull().default(1),
  createdAt: datetime('createdAt', { mode: 'date', fsp: 3 }).notNull(),
});

export const scheduleBlocks = mysqlTable('ScheduleBlock', {
  id: varchar('id', { length: 36 }).primaryKey(),
  weekDate: datetime('weekDate', { mode: 'date', fsp: 3 }).notNull(),
  dayOfWeek: int('dayOfWeek').notNull(),
  startMinute: int('startMinute').notNull(),
  durationMinutes: int('durationMinutes').notNull().default(30),
  teacherId: varchar('teacherId', { length: 36 }),
  subjectId: varchar('subjectId', { length: 36 }),
  taskId: varchar('taskId', { length: 36 }),
  classroomId: varchar('classroomId', { length: 36 }),
  assignedTeacherIds: jsonColumn('assignedTeacherIds'),
  notes: text('notes'),
  /** Locked: Auto-plan keeps it exactly as it is and plans the rest around it. Just a flag — it can still be edited by hand. */
  isLocked: boolean('isLocked').notNull().default(false),
  /** The branch it's planned for — the Planner works on one branch at a time. */
  branchId: varchar('branchId', { length: 36 }),
  createdAt: datetime('createdAt', { mode: 'date', fsp: 3 }).notNull(),
  updatedAt: datetime('updatedAt', { mode: 'date', fsp: 3 }).notNull(),
}, t => ({ byWeek: index('ScheduleBlock_weekDate_branchId_idx').on(t.weekDate, t.branchId) }));

export const savedTimetables = mysqlTable('SavedTimetable', {
  id: varchar('id', { length: 36 }).primaryKey(),
  name: varchar('name', { length: 191 }).notNull(),
  blocks: jsonColumn('blocks').notNull(),
  /** The branch whose timetable it is — loading it replaces only that branch's week. */
  branchId: varchar('branchId', { length: 36 }),
  /** draft | scheduled | published | past — at most one published per branch; the one before becomes past. */
  status: varchar('status', { length: 16 }).notNull().default('draft'),
  publishedAt: datetime('publishedAt', { mode: 'date', fsp: 3 }),
  /** When a scheduled timetable goes live by itself (e.g. 1 Jan next year). */
  publishAt: datetime('publishAt', { mode: 'date', fsp: 3 }),
  /** Who last published / scheduled / unpublished it, and when (BR-PLAN-59) — PUBLISHED | SCHEDULED | UNPUBLISHED | UNSCHEDULED. */
  lastActionKind: varchar('lastActionKind', { length: 16 }),
  /** Kept for the record; never sent to a screen. */
  lastActionByUserId: varchar('lastActionByUserId', { length: 36 }),
  /** Their name at the time — a renamed or deleted account keeps it. */
  lastActionByName: varchar('lastActionByName', { length: 191 }),
  lastActionAt: datetime('lastActionAt', { mode: 'date', fsp: 3 }),
  createdAt: datetime('createdAt', { mode: 'date', fsp: 3 }).notNull(),
  updatedAt: datetime('updatedAt', { mode: 'date', fsp: 3 }).notNull(),
});

/** Job candidates / recruitment pipeline. Same flavour as `leads`: a public
 *  form posts a row in NEW, admin works it through CONTACTED → INTERVIEWING
 *  → HIRED/REJECTED. positionId is nullable so a candidate can express open
 *  interest without picking a specific rank. */
export const candidates = mysqlTable('Candidate', {
  id: varchar('id', { length: 36 }).primaryKey(),
  submittedAt: datetime('submittedAt', { mode: 'date', fsp: 3 }).notNull(),
  fullName: varchar('fullName', { length: 191 }).notNull(),
  phone: varchar('phone', { length: 50 }).notNull(),
  dob: datetime('dob', { mode: 'date', fsp: 3 }),
  /** Where the candidate plans to stay while working with us. Free text
   *  (e.g. "Bukit Indah") — paired with commuteTime as self-reported
   *  context for the admin reviewing the application. */
  addressLocation: varchar('addressLocation', { length: 191 }),
  /** Self-reported one-way commute time from where they'll stay to our
   *  school. Coarse buckets so the admin can quickly filter for short
   *  commutes without needing geocoding / distance APIs. */
  commuteTime: mysqlEnum('commuteTime', [
    'UNDER_15', 'MIN_15_30', 'MIN_30_45', 'MIN_45_60', 'OVER_60', 'WILL_MOVE',
  ]),
  /** Role the candidate is applying for — free-text name pulled from the
   *  admin-curated `recruitment_positions` setting (intentionally NOT a FK
   *  to Position so the public list can differ from internal career-path
   *  ranks like "Shadow Principal"). */
  desiredPosition: varchar('desiredPosition', { length: 191 }),
  expectedSalary: float('expectedSalary'),
  /** Upper bound of the salary ask when the applicant gave a range
   *  (e.g. "RM 2,500 – RM 2,800"). Null when the applicant named a
   *  single number. Import path sets both min + max; the public
   *  /apply flow only sets expectedSalary. */
  expectedSalaryMax: float('expectedSalaryMax'),
  /** Earliest date the candidate can start. */
  availableFrom: datetime('availableFrom', { mode: 'date', fsp: 3 }),
  /** Preferred start date — separate from `availableFrom` (the absolute
   *  earliest). This is the date the candidate would *prefer* to start. */
  preferredStartDate: datetime('preferredStartDate', { mode: 'date', fsp: 3 }),
  /** Experience bucket label from `recruitment_experience_ranges` setting
   *  (e.g. "1 – 2 years"). String, not number — the admin curates the
   *  buckets and we don't impose granularity the candidate can't honestly
   *  give us. */
  experienceRange: varchar('experienceRange', { length: 191 }),
  /** Highest qualification — one of `recruitment_qualifications` setting
   *  values (SPM, Diploma, Bachelor, Others, …). Stored as the bucket
   *  label so admin filters by "Others" still group correctly. */
  qualification: varchar('qualification', { length: 191 }),
  /** Free-text detail used only when `qualification === 'Others'` — what
   *  the candidate actually wrote when they picked "Others" on the form. */
  qualificationOther: varchar('qualificationOther', { length: 191 }),
  /** Follow-up to `expectedSalary` — required when the candidate names
   *  a number. Filters candidates asking for pay their experience can't
   *  back up. Free-text, admin reads it against the position's band. */
  salaryJustification: text('salaryJustification'),
  /** Screening question 1 — long answer. Required by the form because
   *  it's the primary signal used to filter out low-effort applicants
   *  who paste generic phrases instead of writing a specific answer. */
  careerGoals: text('careerGoals'),
  /** Screening question 2 — long answer. Required by the form. Filters
   *  candidates who applied to any teaching job vs. those who chose
   *  kindergarten-age children on purpose. */
  whyKindergartenTeacher: text('whyKindergartenTeacher'),
  /** Path to the resume file under PRIVATE_UPLOAD_ROOT — NOT a URL.
   *  Resumes are NEVER served by the static `/uploads` route; access goes
   *  through GET /api/candidates/:id/resume (auth-gated, streamed). */
  resumePath: varchar('resumePath', { length: 500 }),
  /** Original filename the candidate uploaded — used as the download
   *  filename so the admin gets back something readable. */
  resumeOriginalName: varchar('resumeOriginalName', { length: 255 }),
  /** External URL to the resume — populated by the Google Form / Apps
   *  Script bridge because Forms uploads land in Drive, not our
   *  `PRIVATE_UPLOAD_ROOT`. When set, the admin's "Open Resume"
   *  button opens this URL directly in a new tab (auth-gated
   *  fetch is skipped). Mutually exclusive with `resumePath`
   *  in practice; if both are set, `resumeUrl` wins. */
  resumeUrl: text('resumeUrl'),
  howDidYouKnow: varchar('howDidYouKnow', { length: 191 }),
  status: mysqlEnum('status', ['NEW', 'CONTACTED', 'INTERVIEWING', 'PENDING_DECISION', 'OFFER_SENT', 'HIRED', 'REJECTED', 'TALENT_BANK'])
    .notNull()
    .default('NEW'),
  /** Admin's "worth interviewing" toggle — decoupled from status so
   *  candidates can be shortlisted from Inbox without pretending they
   *  were already contacted. */
  isShortlisted: boolean('isShortlisted').notNull().default(false),
  statusChangedAt: datetime('statusChangedAt', { mode: 'date', fsp: 3 }),
  interviewStart: datetime('interviewStart', { mode: 'date', fsp: 3 }),
  interviewEnd: datetime('interviewEnd', { mode: 'date', fsp: 3 }),
  interviewLocation: varchar('interviewLocation', { length: 191 }),
  interviewNotes: text('interviewNotes'),
  // Google Calendar event bookkeeping — set when the interview is
  // scheduled via the API, cleared on unschedule. `interviewEventLink`
  // points at the event in the admin's calendar so HR can click through.
  interviewEventId: varchar('interviewEventId', { length: 191 }),
  interviewEventLink: text('interviewEventLink'),
  // Which Google calendar the event was booked on — the admin picks per
  // interview, and reschedule/rename/unschedule need this to find the
  // event again (falling back to shared_calendar_id if null).
  interviewCalendarId: varchar('interviewCalendarId', { length: 191 }),
  rejectionReason: text('rejectionReason'),
  hiredAt: datetime('hiredAt', { mode: 'date', fsp: 3 }),
  // `notes` — the candidate's own free-text ("Anything else…?" on the
  // apply form). Read-only from the admin's perspective.
  notes: text('notes'),
  // `adminNotes` — private internal notes the HR admin scribbles about
  // the candidate. Not visible to the candidate. Editable from the
  // row's kebab menu.
  adminNotes: text('adminNotes'),
  // Which channel the application arrived through. `apply_form` is the
  // native /apply flow; `google_form` is the Apps Script bridge from
  // an external Google Form. Null on legacy rows — treated as apply_form
  // for display purposes.
  submissionSource: varchar('submissionSource', { length: 32 }),
  // Marketing attribution — captured from ?utm_source= on the apply URL.
  // Distinct from `howDidYouKnow` (what the applicant self-reports);
  // this is the source of truth for which job-board link they clicked
  // (e.g. 'jobstreet', 'indeed', 'maukerja'). Null when the URL had
  // no utm_source param.
  utmSource: varchar('utmSource', { length: 191 }),
  deletedAt: datetime('deletedAt', { mode: 'date', fsp: 3 }),
});

// Images kept in the database rather than on disk (position badges): the host
// builds every deploy into a fresh folder, so files on disk vanish on deploy.
// Served publicly at /uploads/<kind>s/<id>.<ext> (badges are shown to everyone).
export const storedImages = mysqlTable('StoredImage', {
  id: varchar('id', { length: 36 }).primaryKey(),
  kind: varchar('kind', { length: 32 }).notNull(),
  mimeType: varchar('mimeType', { length: 64 }).notNull(),
  data: mediumBlob('data').notNull(),
  createdAt: datetime('createdAt', { mode: 'date', fsp: 3 }).notNull(),
});
