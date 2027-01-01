import 'dotenv/config';
import http from 'node:http';
import { createApp } from './app.js';
import { warnIfReaderKeyMissing } from './middlewares/reader.middleware.js';
import { purgeOldAccessLog } from './services/accessLog.service.js';
import { moveSpeechClipsPrivate } from './services/speechClips.service.js';
import { runDueSchedules } from './services/appraisalSchedules.service.js';
import { activateDueTimetables } from './services/planner/publishing.service.js';
import { ensureStarterRatingScale } from './services/appraisalRatingScales.service.js';
import { randomUUID } from 'crypto';
import { DEFAULT_STAFF_ONBOARDING_TASKS, DEFAULT_STAFF_SELF_ONBOARDING_TASKS } from './services/staffOnboarding.service.js';
import { syncLegacyAppraisals } from './services/appraisalLegacy.service.js';
import { pool } from './db/client.js';
import { SYSTEM_LOST_REASONS } from './constants/lostReasons.js';
import { REPLACED_ROLE_NAMES } from './constants/accessRoles.js';
import path from 'path';
import { BADGES_DIR, PRIVATE_UPLOAD_ROOT, UPLOAD_ROOT } from './routes/upload.routes.js';
import { purgeOldNotifications } from './services/notifications.service.js';
import { RETIRED_NOTIFICATION_KINDS } from './services/notifications.logic.js';
import { purgeOldNewsSeen } from './services/staffNoticesWrite.service.js';
import { ensureDefaultImportRules } from './services/pnlImport.service.js';
import { copyBadgeFilesIntoDb } from './services/storedImage.service.js';
import { ensureBranchIds } from './services/branches.service.js';
import { ensureCoreValueIds } from './services/coreValues.service.js';
import { LEGACY_STAFF_TO_PLAN_SETTING, excludedByPositionSetting, onLeaderboardByCareerStep, isUnknownColumn, postponedAsCancelled, savedTimetableRepair, teacherForeignKeysIn, withoutPosition } from './db/migrationSql.logic.js';
import { DEFAULT_TASK_CATEGORIES } from './services/planner/taskCategories.logic.js';
import { DEFAULT_LUNCH_MINUTES, LUNCH_SETTING } from './services/planner/rules.logic.js';
import { lunchSplitsFor } from './services/planner/lunchParts.logic.js';
import { STARTING_STAGES } from './services/schoolEventStages.logic.js';
import { malaysiaDate } from './services/staffAccess.service.js';
import { DUMMY_BY_NAME, DUMMY_CREATED_BY } from './services/pointsDummy.logic.js';
import { EVENT_REMINDERS_EVERY_MS, runEventReminders } from './services/schoolEventReminders.service.js';
import { purgePersonalTasks } from './services/personalTasks.service.js';
import { closeLeaversRequests, purgeEndedRequests } from './services/pointsRequestsJob.service.js';
import { endRequestFiles } from './services/pointsRequestFilesJob.service.js';
import { endRewardReceipts } from './services/rewardReceiptsJob.service.js';
import { carryOverAnnualBonus } from './services/annualBonusCarryOver.service.js';
import { grantExternalTrainingFunctions } from './services/externalTrainingGrant.service.js';

// ── Auto-migrate: create tables if missing, then add new columns ─────────────
async function runMigrations() {
  const createTables = [
    `CREATE TABLE IF NOT EXISTS \`User\` (
      \`id\` VARCHAR(36) NOT NULL,
      \`email\` VARCHAR(191) NOT NULL,
      \`name\` VARCHAR(191) NOT NULL,
      \`passwordHash\` VARCHAR(191) NOT NULL,
      \`role\` ENUM('SUPERADMIN','ADMIN','USER') NOT NULL DEFAULT 'USER',
      \`inviteToken\` VARCHAR(191),
      \`inviteExpiresAt\` DATETIME(3),
      \`activated\` TINYINT(1) NOT NULL DEFAULT 0,
      \`createdAt\` DATETIME(3) NOT NULL,
      \`updatedAt\` DATETIME(3) NOT NULL,
      PRIMARY KEY (\`id\`)
    )`,
    `CREATE TABLE IF NOT EXISTS \`Lead\` (
      \`id\` VARCHAR(36) NOT NULL,
      \`submittedAt\` DATETIME(3) NOT NULL,
      \`childName\` VARCHAR(191) NOT NULL,
      \`parentPhone\` VARCHAR(191) NOT NULL,
      \`childDob\` DATETIME(3) NOT NULL,
      \`enrolmentYear\` INT NOT NULL,
      \`status\` ENUM('NEW','CONTACTED','APPOINTMENT_BOOKED','FOLLOW_UP','ENROLLED','LOST','REJECTED') NOT NULL DEFAULT 'NEW',
      \`notes\` TEXT,
      \`appointmentStart\` DATETIME(3),
      \`appointmentEnd\` DATETIME(3),
      \`googleEventId\` VARCHAR(191),
      \`googleEventLink\` TEXT,
      \`appointmentCreatedByUserId\` VARCHAR(36),
      \`appointmentIsPlaceholder\` TINYINT(1) NOT NULL DEFAULT 0,
      \`attended\` TINYINT(1) NOT NULL DEFAULT 0,
      \`statusChangedAt\` DATETIME(3),
      \`lostReason\` TEXT,
      \`relationship\` VARCHAR(191),
      \`programme\` VARCHAR(191),
      \`preferredAppointmentTime\` VARCHAR(191),
      \`addressLocation\` VARCHAR(191),
      \`needsTransport\` TINYINT(1),
      \`howDidYouKnow\` VARCHAR(191),
      \`ctaSource\` VARCHAR(50),
      \`utmSource\` VARCHAR(191),
      \`leadTemperature\` ENUM('COOL','WARM','HOT'),
      \`deletedAt\` DATETIME(3),
      PRIMARY KEY (\`id\`)
    )`,
    `CREATE TABLE IF NOT EXISTS \`MarketingCampaign\` (
      \`id\` VARCHAR(36) NOT NULL,
      \`name\` VARCHAR(191) NOT NULL,
      \`code\` VARCHAR(50) NOT NULL,
      \`startDate\` DATETIME(3) NOT NULL,
      \`endDate\` DATETIME(3) NOT NULL,
      \`createdAt\` DATETIME(3) NOT NULL,
      \`updatedAt\` DATETIME(3) NOT NULL,
      PRIMARY KEY (\`id\`),
      UNIQUE KEY \`MarketingCampaign_code_uq\` (\`code\`)
    )`,
    `CREATE TABLE IF NOT EXISTS \`LeadLabel\` (
      \`id\` VARCHAR(36) NOT NULL,
      \`name\` VARCHAR(100) NOT NULL,
      \`color\` VARCHAR(20) NOT NULL,
      \`createdAt\` DATETIME(3) NOT NULL,
      \`updatedAt\` DATETIME(3) NOT NULL,
      PRIMARY KEY (\`id\`),
      UNIQUE KEY \`LeadLabel_name_uq\` (\`name\`)
    )`,
    `CREATE TABLE IF NOT EXISTS \`LeadLabelAssignment\` (
      \`id\` VARCHAR(36) NOT NULL,
      \`leadId\` VARCHAR(36) NOT NULL,
      \`labelId\` VARCHAR(36) NOT NULL,
      \`createdAt\` DATETIME(3) NOT NULL,
      PRIMARY KEY (\`id\`),
      UNIQUE KEY \`LeadLabelAssignment_lead_label_uq\` (\`leadId\`, \`labelId\`),
      INDEX \`LeadLabelAssignment_labelId_idx\` (\`labelId\`)
    )`,
    `CREATE TABLE IF NOT EXISTS \`GoogleConnection\` (
      \`id\` VARCHAR(36) NOT NULL,
      \`accessToken\` TEXT NOT NULL,
      \`refreshToken\` TEXT NOT NULL,
      \`expiryDate\` BIGINT NOT NULL,
      \`scope\` TEXT NOT NULL,
      \`createdAt\` DATETIME(3) NOT NULL,
      \`updatedAt\` DATETIME(3) NOT NULL,
      PRIMARY KEY (\`id\`)
    )`,
    `CREATE TABLE IF NOT EXISTS \`SystemSetting\` (
      \`id\` VARCHAR(36) NOT NULL,
      \`key\` VARCHAR(191) NOT NULL,
      \`value\` JSON NOT NULL,
      \`description\` VARCHAR(191),
      \`updatedAt\` DATETIME(3) NOT NULL,
      PRIMARY KEY (\`id\`)
    )`,
    `CREATE TABLE IF NOT EXISTS \`Package\` (
      \`id\` VARCHAR(36) NOT NULL,
      \`year\` INT NOT NULL,
      \`programme\` VARCHAR(191) NOT NULL,
      \`age\` INT NOT NULL,
      \`name\` VARCHAR(191) NOT NULL,
      \`price\` FLOAT,
      \`updatedAt\` DATETIME(3) NOT NULL,
      PRIMARY KEY (\`id\`)
    )`,
    `CREATE TABLE IF NOT EXISTS \`Student\` (
      \`id\` VARCHAR(36) NOT NULL,
      \`leadId\` VARCHAR(36) NOT NULL,
      \`enrolmentYear\` INT NOT NULL,
      \`enrolmentMonth\` INT NOT NULL,
      \`packageId\` VARCHAR(36) NOT NULL,
      \`enrolledAt\` DATETIME(3) NOT NULL,
      \`startDate\` DATETIME(3),
      \`notes\` TEXT,
      \`monthlyFee\` FLOAT,
      \`feeOverridden\` TINYINT(1) NOT NULL DEFAULT 0,
      \`ageOffset\` INT NOT NULL DEFAULT 0,
      \`childName\` VARCHAR(191),
      \`childDob\` DATETIME(3),
      \`onboardingProgress\` JSON,
      \`onboardingCompleted\` TINYINT(1) NOT NULL DEFAULT 0,
      \`withdrawnAt\` DATETIME(3),
      \`withdrawReason\` VARCHAR(191),
      \`rfid\` VARCHAR(50),
      \`createdAt\` DATETIME(3) NOT NULL,
      PRIMARY KEY (\`id\`),
      UNIQUE KEY \`Student_rfid_uq\` (\`rfid\`)
    )`,
    // Attendance log — one row per RFID scan (or manual entry).
    `CREATE TABLE IF NOT EXISTS \`StudentAttendance\` (
      \`id\` VARCHAR(36) NOT NULL,
      \`studentId\` VARCHAR(36) NOT NULL,
      \`scannedAt\` DATETIME(3) NOT NULL,
      \`source\` VARCHAR(20) NOT NULL DEFAULT 'rfid',
      \`notes\` TEXT,
      \`createdAt\` DATETIME(3) NOT NULL,
      PRIMARY KEY (\`id\`),
      INDEX \`StudentAttendance_studentId_idx\` (\`studentId\`),
      INDEX \`StudentAttendance_scannedAt_idx\` (\`scannedAt\`)
    ) DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci`,
    // Generated attendance-greeting clip — one per student. Regenerating
    // deletes + re-inserts this row (see speech.controller.ts).
    `CREATE TABLE IF NOT EXISTS \`SpeechClip\` (
      \`id\` VARCHAR(36) NOT NULL,
      \`studentId\` VARCHAR(36) NOT NULL,
      \`text\` VARCHAR(500) NOT NULL,
      \`voiceId\` VARCHAR(100) NOT NULL,
      \`filePath\` VARCHAR(500) NOT NULL,
      \`sampleRate\` INT NOT NULL DEFAULT 16000,
      \`createdAt\` DATETIME(3) NOT NULL,
      \`updatedAt\` DATETIME(3) NOT NULL,
      PRIMARY KEY (\`id\`),
      UNIQUE KEY \`SpeechClip_studentId_uq\` (\`studentId\`)
    ) DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci`,
    // Per-period enrollment history. Each row owns the package + monthly fee
    // for a contiguous period of the student's life. The row with
    // `endDate IS NULL` is the current enrollment.
    //
    // Collation MUST match the older Student table's `utf8mb4_unicode_ci`,
    // otherwise comparing `e.studentId = s.id` across the two tables throws
    // "Illegal mix of collations" on MySQL 8 (whose default is the newer
    // `utf8mb4_0900_ai_ci`).
    `CREATE TABLE IF NOT EXISTS \`StudentEnrollment\` (
      \`id\` VARCHAR(36) NOT NULL,
      \`studentId\` VARCHAR(36) NOT NULL,
      \`packageId\` VARCHAR(36) NOT NULL,
      \`monthlyFee\` FLOAT NOT NULL,
      \`feeOverridden\` TINYINT(1) NOT NULL DEFAULT 0,
      \`startDate\` DATETIME(3) NOT NULL,
      \`endDate\` DATETIME(3),
      \`reason\` VARCHAR(191),
      \`createdAt\` DATETIME(3) NOT NULL,
      PRIMARY KEY (\`id\`),
      INDEX \`StudentEnrollment_studentId_idx\` (\`studentId\`),
      INDEX \`StudentEnrollment_period_idx\` (\`studentId\`, \`startDate\`, \`endDate\`)
    ) DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci`,
    `CREATE TABLE IF NOT EXISTS \`Department\` (
      \`departmentId\` VARCHAR(20) NOT NULL,
      \`name\` VARCHAR(191) NOT NULL,
      \`sortOrder\` INT NOT NULL DEFAULT 0,
      \`hasCareerPath\` TINYINT(1) NOT NULL DEFAULT 1,
      \`createdAt\` DATETIME(3) NOT NULL,
      \`updatedAt\` DATETIME(3) NOT NULL,
      PRIMARY KEY (\`departmentId\`)
    )`,
    `CREATE TABLE IF NOT EXISTS \`Position\` (
      \`positionId\` VARCHAR(10) NOT NULL,
      \`name\` VARCHAR(191) NOT NULL,
      \`titleWeight\` INT NOT NULL DEFAULT 0,
      \`basicSalary\` FLOAT NOT NULL DEFAULT 0,
      \`maxLevel\` INT NOT NULL DEFAULT 5,
      \`sortOrder\` INT NOT NULL DEFAULT 0,
      \`inCareerProgression\` TINYINT(1) NOT NULL DEFAULT 1,
      \`badgeUrl\` VARCHAR(500),
      \`starColor\` VARCHAR(20),
      \`createdAt\` DATETIME(3) NOT NULL,
      \`updatedAt\` DATETIME(3) NOT NULL,
      PRIMARY KEY (\`positionId\`)
    )`,
    `CREATE TABLE IF NOT EXISTS \`LevelIncentive\` (
      \`id\` VARCHAR(36) NOT NULL,
      \`positionId\` VARCHAR(10) NOT NULL,
      \`level\` INT NOT NULL,
      \`amount\` FLOAT NOT NULL DEFAULT 0,
      \`updatedAt\` DATETIME(3) NOT NULL,
      PRIMARY KEY (\`id\`)
    )`,
    // Access control — see schema.ts's authRoles/authRoleModules/authRoleViews
    // for the design rationale.
    `CREATE TABLE IF NOT EXISTS \`AuthRole\` (
      \`id\` VARCHAR(36) NOT NULL,
      \`name\` VARCHAR(191) NOT NULL,
      \`description\` TEXT,
      \`sortOrder\` INT NOT NULL DEFAULT 0,
      \`createdAt\` DATETIME(3) NOT NULL,
      \`updatedAt\` DATETIME(3) NOT NULL,
      PRIMARY KEY (\`id\`)
    )`,
    `CREATE TABLE IF NOT EXISTS \`AuthRoleModule\` (
      \`id\` VARCHAR(36) NOT NULL,
      \`authRoleId\` VARCHAR(36) NOT NULL,
      \`module\` VARCHAR(50) NOT NULL,
      \`createdAt\` DATETIME(3) NOT NULL,
      PRIMARY KEY (\`id\`),
      INDEX \`AuthRoleModule_authRoleId_idx\` (\`authRoleId\`)
    )`,
    `CREATE TABLE IF NOT EXISTS \`AuthRoleView\` (
      \`id\` VARCHAR(36) NOT NULL,
      \`authRoleId\` VARCHAR(36) NOT NULL,
      \`view\` VARCHAR(50) NOT NULL,
      \`createdAt\` DATETIME(3) NOT NULL,
      PRIMARY KEY (\`id\`),
      INDEX \`AuthRoleView_authRoleId_idx\` (\`authRoleId\`)
    )`,
    // In-app notifications (schema.ts notifications).
    `CREATE TABLE IF NOT EXISTS \`Notification\` (
      \`id\` VARCHAR(36) NOT NULL,
      \`userId\` VARCHAR(36) NOT NULL,
      \`kind\` VARCHAR(30) NOT NULL,
      \`title\` VARCHAR(191) NOT NULL,
      \`body\` VARCHAR(300) NULL,
      \`link\` VARCHAR(500) NOT NULL,
      \`createdAt\` DATETIME(3) NOT NULL,
      \`readAt\` DATETIME(3) NULL,
      PRIMARY KEY (\`id\`),
      INDEX \`Notification_user_created_idx\` (\`userId\`, \`createdAt\`)
    )`,
    // Notification events each person switched off (schema.ts notificationMutes).
    `CREATE TABLE IF NOT EXISTS \`NotificationMute\` (
      \`id\` VARCHAR(36) NOT NULL,
      \`userId\` VARCHAR(36) NOT NULL,
      \`kind\` VARCHAR(30) NOT NULL,
      \`createdAt\` DATETIME(3) NOT NULL,
      PRIMARY KEY (\`id\`),
      UNIQUE INDEX \`NotificationMute_user_kind_key\` (\`userId\`, \`kind\`)
    )`,
    // P&L import: remembered record / skip choices per line name (schema.ts operatingCostImportRules).
    `CREATE TABLE IF NOT EXISTS \`OperatingCostImportRule\` (
      \`id\` VARCHAR(36) NOT NULL,
      \`lineKey\` VARCHAR(191) NOT NULL,
      \`lineName\` VARCHAR(191) NOT NULL,
      \`action\` ENUM('RECORD','SKIP') NOT NULL,
      \`categoryId\` VARCHAR(36) NULL,
      \`createdAt\` DATETIME(3) NOT NULL,
      \`updatedAt\` DATETIME(3) NOT NULL,
      PRIMARY KEY (\`id\`),
      UNIQUE INDEX \`OperatingCostImportRule_lineKey_key\` (\`lineKey\`)
    )`,
    // Every AI request, from every feature — limit, usage, provider comparison (schema.ts aiRequests).
    `CREATE TABLE IF NOT EXISTS \`AiRequest\` (
      \`id\` VARCHAR(36) NOT NULL,
      \`feature\` VARCHAR(40) NOT NULL,
      \`provider\` VARCHAR(40) NOT NULL,
      \`model\` VARCHAR(80) NOT NULL,
      \`userId\` VARCHAR(36) NOT NULL,
      \`ok\` TINYINT(1) NOT NULL,
      \`passedChecks\` TINYINT(1) NOT NULL DEFAULT 0,
      \`inputTokens\` INT NULL,
      \`outputTokens\` INT NULL,
      \`createdAt\` DATETIME(3) NOT NULL,
      PRIMARY KEY (\`id\`),
      INDEX \`AiRequest_provider_created_idx\` (\`provider\`, \`createdAt\`),
      INDEX \`AiRequest_feature_created_idx\` (\`feature\`, \`createdAt\`)
    )`,
    // P&L import history — what each import recorded and left out (schema.ts operatingCostImports).
    `CREATE TABLE IF NOT EXISTS \`OperatingCostImport\` (
      \`id\` VARCHAR(36) NOT NULL,
      \`year\` INT NOT NULL,
      \`month\` INT NOT NULL,
      \`fileName\` VARCHAR(191) NOT NULL,
      \`provider\` VARCHAR(40) NOT NULL,
      \`model\` VARCHAR(80) NOT NULL,
      \`instructionsVersion\` INT NOT NULL,
      \`importedByUserId\` VARCHAR(36) NOT NULL,
      \`importedByName\` VARCHAR(191) NOT NULL,
      \`recordedCount\` INT NOT NULL,
      \`recordedTotal\` DOUBLE NOT NULL,
      \`notImported\` JSON NOT NULL,
      \`dismissedAt\` DATETIME(3) NULL,
      \`createdAt\` DATETIME(3) NOT NULL,
      PRIMARY KEY (\`id\`),
      INDEX \`OperatingCostImport_year_month_idx\` (\`year\`, \`month\`)
    )`,
    // A person's access roles — any number (schema.ts userAuthRoles).
    `CREATE TABLE IF NOT EXISTS \`UserAuthRole\` (
      \`id\` VARCHAR(36) NOT NULL,
      \`userId\` VARCHAR(36) NOT NULL,
      \`authRoleId\` VARCHAR(36) NOT NULL,
      \`createdAt\` DATETIME(3) NOT NULL,
      PRIMARY KEY (\`id\`),
      UNIQUE INDEX \`UserAuthRole_user_role_key\` (\`userId\`, \`authRoleId\`),
      INDEX \`UserAuthRole_authRoleId_idx\` (\`authRoleId\`)
    )`,
    // The catalog of views themselves (key/label/description) — see
    // schema.ts's authViews comment. AuthRoleView.view stores the `key`
    // string loosely, no FK. Which module(s) a view belongs to lives in
    // AuthViewModule below, not here, same split as AuthRole/AuthRoleModule.
    `CREATE TABLE IF NOT EXISTS \`AuthView\` (
      \`id\` VARCHAR(36) NOT NULL,
      \`key\` VARCHAR(50) NOT NULL,
      \`label\` VARCHAR(191) NOT NULL,
      \`description\` TEXT,
      \`createdAt\` DATETIME(3) NOT NULL,
      \`updatedAt\` DATETIME(3) NOT NULL,
      PRIMARY KEY (\`id\`),
      UNIQUE KEY \`AuthView_key_uq\` (\`key\`)
    )`,
    `CREATE TABLE IF NOT EXISTS \`AuthViewModule\` (
      \`id\` VARCHAR(36) NOT NULL,
      \`authViewId\` VARCHAR(36) NOT NULL,
      \`module\` VARCHAR(50) NOT NULL,
      \`createdAt\` DATETIME(3) NOT NULL,
      PRIMARY KEY (\`id\`),
      INDEX \`AuthViewModule_authViewId_idx\` (\`authViewId\`)
    )`,
    `CREATE TABLE IF NOT EXISTS \`Teacher\` (
      \`id\` VARCHAR(36) NOT NULL,
      \`name\` VARCHAR(191) NOT NULL,
      \`color\` VARCHAR(7) NOT NULL,
      \`isActive\` TINYINT(1) NOT NULL DEFAULT 1,
      \`allowedSubjectIds\` JSON,
      \`allowedClassroomIds\` JSON,
      \`workStartMinute\` INT,
      \`workEndMinute\` INT,
      \`workDays\` JSON,
      \`positionId\` VARCHAR(10),
      \`level\` INT DEFAULT 0,
      \`isFixedSalary\` TINYINT(1) NOT NULL DEFAULT 0,
      \`fixedSalaryAmount\` FLOAT,
      \`salaryType\` VARCHAR(20) DEFAULT 'formula',
      \`hourlyRate\` FLOAT,
      \`excludeFromProfitShare\` TINYINT(1) NOT NULL DEFAULT 0,
      \`excludeFromStaffCost\` TINYINT(1) NOT NULL DEFAULT 0,
      \`excludeFromPlanner\` TINYINT(1) NOT NULL DEFAULT 0,
      \`onLeaderboard\` TINYINT(1) NOT NULL DEFAULT 1,
      \`overrideProfitShareWeight\` TINYINT(1) NOT NULL DEFAULT 0,
      \`customProfitShareWeight\` FLOAT,
      \`phone\` VARCHAR(50),
      \`dob\` DATETIME(3),
      \`employmentType\` VARCHAR(20) DEFAULT 'full-time',
      \`resignedAt\` DATETIME(3),
      \`createdAt\` DATETIME(3) NOT NULL,
      \`updatedAt\` DATETIME(3) NOT NULL,
      PRIMARY KEY (\`id\`)
    )`,
    `CREATE TABLE IF NOT EXISTS \`AllowanceType\` (
      \`id\` VARCHAR(36) NOT NULL,
      \`name\` VARCHAR(191) NOT NULL,
      \`isDefault\` TINYINT(1) NOT NULL DEFAULT 0,
      \`sortOrder\` INT NOT NULL DEFAULT 0,
      \`createdAt\` DATETIME(3) NOT NULL,
      PRIMARY KEY (\`id\`)
    )`,
    `CREATE TABLE IF NOT EXISTS \`TeacherAllowance\` (
      \`id\` VARCHAR(36) NOT NULL,
      \`teacherId\` VARCHAR(36) NOT NULL,
      \`allowanceTypeId\` VARCHAR(36) NOT NULL,
      \`amount\` FLOAT NOT NULL DEFAULT 0,
      \`updatedAt\` DATETIME(3) NOT NULL,
      PRIMARY KEY (\`id\`),
      UNIQUE KEY \`uq_teacher_type\` (\`teacherId\`, \`allowanceTypeId\`),
      KEY \`idx_teacher\` (\`teacherId\`)
    )`,
    `CREATE TABLE IF NOT EXISTS \`CareerRecord\` (
      \`id\` VARCHAR(36) NOT NULL,
      \`teacherId\` VARCHAR(36) NOT NULL,
      \`positionId\` VARCHAR(10) NOT NULL,
      \`level\` INT NOT NULL DEFAULT 0,
      \`effectiveDate\` DATETIME(3) NOT NULL,
      \`notes\` TEXT,
      \`createdAt\` DATETIME(3) NOT NULL,
      PRIMARY KEY (\`id\`)
    )`,
    `CREATE TABLE IF NOT EXISTS \`MissionCategory\` (
      \`code\` VARCHAR(50) NOT NULL,
      \`name\` VARCHAR(191) NOT NULL,
      \`achievementName\` VARCHAR(191) NOT NULL,
      \`description\` TEXT,
      \`icon\` VARCHAR(50) NOT NULL,
      \`color\` VARCHAR(20) NOT NULL,
      \`sortOrder\` INT NOT NULL DEFAULT 0,
      \`createdAt\` DATETIME(3) NOT NULL,
      \`updatedAt\` DATETIME(3) NOT NULL,
      PRIMARY KEY (\`code\`)
    ) DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci`,
    `CREATE TABLE IF NOT EXISTS \`CareerMission\` (
      \`id\` VARCHAR(36) NOT NULL,
      \`positionId\` VARCHAR(10) NOT NULL,
      \`title\` VARCHAR(191) NOT NULL,
      \`category\` VARCHAR(50) NOT NULL,
      \`description\` TEXT,
      \`whyItMatters\` TEXT,
      \`difficulty\` ENUM('BASIC','INTERMEDIATE','ADVANCED') NOT NULL DEFAULT 'BASIC',
      \`evidenceRequirements\` TEXT,
      \`required\` TINYINT(1) NOT NULL DEFAULT 1,
      \`highPriority\` TINYINT(1) NOT NULL DEFAULT 0,
      \`requiresApproval\` TINYINT(1) NOT NULL DEFAULT 1,
      \`displayOrder\` INT NOT NULL DEFAULT 0,
      \`deletedAt\` DATETIME(3),
      \`createdAt\` DATETIME(3) NOT NULL,
      \`updatedAt\` DATETIME(3) NOT NULL,
      PRIMARY KEY (\`id\`),
      INDEX \`CareerMission_positionId_idx\` (\`positionId\`)
    ) DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci`,
    `CREATE TABLE IF NOT EXISTS \`SopTemplate\` (
      \`id\` VARCHAR(36) NOT NULL,
      \`title\` VARCHAR(191) NOT NULL,
      \`goal\` TEXT,
      \`videoUrl\` VARCHAR(500),
      \`currentVersion\` INT NOT NULL DEFAULT 1,
      \`icon\` VARCHAR(50) NOT NULL DEFAULT 'faClipboardCheck',
      \`displayOrder\` INT NOT NULL DEFAULT 0,
      \`deletedAt\` DATETIME(3),
      \`createdAt\` DATETIME(3) NOT NULL,
      \`updatedAt\` DATETIME(3) NOT NULL,
      PRIMARY KEY (\`id\`)
    ) DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci`,
    `CREATE TABLE IF NOT EXISTS \`SopTemplateRevision\` (
      \`id\` VARCHAR(36) NOT NULL,
      \`sopTemplateId\` VARCHAR(36),
      \`title\` VARCHAR(191) NOT NULL,
      \`goal\` TEXT,
      \`videoUrl\` VARCHAR(500),
      \`icon\` VARCHAR(50),
      \`stepsJson\` JSON NOT NULL,
      \`categoryIdsJson\` JSON,
      \`status\` ENUM('PENDING','APPROVED','REJECTED') NOT NULL DEFAULT 'PENDING',
      \`versionNumber\` INT,
      \`proposedByUserId\` VARCHAR(36) NOT NULL,
      \`proposedByName\` VARCHAR(191) NOT NULL,
      \`reviewedByUserId\` VARCHAR(36),
      \`reviewedByName\` VARCHAR(191),
      \`reviewedAt\` DATETIME(3),
      \`reviewNote\` TEXT,
      \`createdAt\` DATETIME(3) NOT NULL,
      \`updatedAt\` DATETIME(3) NOT NULL,
      PRIMARY KEY (\`id\`),
      INDEX \`SopTemplateRevision_sopTemplateId_idx\` (\`sopTemplateId\`),
      INDEX \`SopTemplateRevision_status_idx\` (\`status\`)
    ) DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci`,
    `CREATE TABLE IF NOT EXISTS \`SopCategory\` (
      \`id\` VARCHAR(36) NOT NULL,
      \`name\` VARCHAR(100) NOT NULL,
      \`color\` VARCHAR(20) NOT NULL,
      \`displayOrder\` INT NOT NULL DEFAULT 0,
      \`deletedAt\` DATETIME(3),
      \`createdAt\` DATETIME(3) NOT NULL,
      \`updatedAt\` DATETIME(3) NOT NULL,
      PRIMARY KEY (\`id\`)
    ) DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci`,
    `CREATE TABLE IF NOT EXISTS \`SopSection\` (
      \`id\` VARCHAR(36) NOT NULL,
      \`name\` VARCHAR(100) NOT NULL,
      \`displayOrder\` INT NOT NULL DEFAULT 0,
      \`deletedAt\` DATETIME(3),
      \`createdAt\` DATETIME(3) NOT NULL,
      \`updatedAt\` DATETIME(3) NOT NULL,
      PRIMARY KEY (\`id\`)
    ) DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci`,
    `CREATE TABLE IF NOT EXISTS \`SopTemplateCategory\` (
      \`id\` VARCHAR(36) NOT NULL,
      \`sopTemplateId\` VARCHAR(36) NOT NULL,
      \`categoryId\` VARCHAR(36) NOT NULL,
      \`createdAt\` DATETIME(3) NOT NULL,
      PRIMARY KEY (\`id\`),
      INDEX \`SopTemplateCategory_sopTemplateId_idx\` (\`sopTemplateId\`),
      INDEX \`SopTemplateCategory_categoryId_idx\` (\`categoryId\`)
    ) DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci`,
    `CREATE TABLE IF NOT EXISTS \`SopStep\` (
      \`id\` VARCHAR(36) NOT NULL,
      \`sopTemplateId\` VARCHAR(36) NOT NULL,
      \`section\` VARCHAR(100) NOT NULL,
      \`title\` VARCHAR(191) NOT NULL,
      \`detail\` TEXT,
      \`linkedTemplateId\` VARCHAR(36),
      \`displayOrder\` INT NOT NULL DEFAULT 0,
      \`deletedAt\` DATETIME(3),
      \`createdAt\` DATETIME(3) NOT NULL,
      \`updatedAt\` DATETIME(3) NOT NULL,
      PRIMARY KEY (\`id\`),
      INDEX \`SopStep_sopTemplateId_idx\` (\`sopTemplateId\`)
    ) DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci`,
    `CREATE TABLE IF NOT EXISTS \`SopObservation\` (
      \`id\` VARCHAR(36) NOT NULL,
      \`teacherId\` VARCHAR(36) NOT NULL,
      \`sopTemplateId\` VARCHAR(36) NOT NULL,
      \`trainerId\` VARCHAR(36),
      \`status\` ENUM('PENDING_TRAINER','PENDING_ASSESSOR','CERTIFIED') NOT NULL DEFAULT 'PENDING_TRAINER',
      \`trainerName\` VARCHAR(191),
      \`trainerAt\` DATETIME(3),
      \`assessorName\` VARCHAR(191),
      \`assessorAt\` DATETIME(3),
      \`notes\` TEXT,
      \`createdAt\` DATETIME(3) NOT NULL,
      \`updatedAt\` DATETIME(3) NOT NULL,
      PRIMARY KEY (\`id\`),
      INDEX \`SopObservation_teacherId_idx\` (\`teacherId\`),
      INDEX \`SopObservation_sopTemplateId_idx\` (\`sopTemplateId\`)
    ) DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci`,
    `CREATE TABLE IF NOT EXISTS \`SopObservationStepResult\` (
      \`id\` VARCHAR(36) NOT NULL,
      \`observationId\` VARCHAR(36) NOT NULL,
      \`sopStepId\` VARCHAR(36) NOT NULL,
      \`passed\` ENUM('PASS','FAIL','NA') NOT NULL DEFAULT 'NA',
      \`note\` TEXT,
      \`createdAt\` DATETIME(3) NOT NULL,
      \`updatedAt\` DATETIME(3) NOT NULL,
      PRIMARY KEY (\`id\`),
      INDEX \`SopObservationStepResult_observationId_idx\` (\`observationId\`)
    ) DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci`,
    `CREATE TABLE IF NOT EXISTS \`TeacherAppraisal\` (
      \`id\` VARCHAR(36) NOT NULL,
      \`teacherId\` VARCHAR(36) NOT NULL,
      \`year\` INT NOT NULL,
      \`month\` INT NOT NULL,
      \`score\` FLOAT NOT NULL,
      \`notes\` TEXT,
      \`evaluatedBy\` VARCHAR(191),
      \`createdAt\` DATETIME(3) NOT NULL,
      \`updatedAt\` DATETIME(3) NOT NULL,
      PRIMARY KEY (\`id\`),
      UNIQUE KEY \`TeacherAppraisal_period_uq\` (\`teacherId\`, \`year\`, \`month\`),
      INDEX \`TeacherAppraisal_teacherId_idx\` (\`teacherId\`)
    ) DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci`,
    `CREATE TABLE IF NOT EXISTS \`TeacherMissionProgress\` (
      \`id\` VARCHAR(36) NOT NULL,
      \`teacherId\` VARCHAR(36) NOT NULL,
      \`missionId\` VARCHAR(36) NOT NULL,
      \`status\` ENUM('PENDING','IN_PROGRESS','UNDER_REVIEW','COMPLETED') NOT NULL DEFAULT 'PENDING',
      \`evidenceCount\` INT NOT NULL DEFAULT 0,
      \`evidenceTotal\` INT NOT NULL DEFAULT 0,
      \`notes\` TEXT,
      \`startedAt\` DATETIME(3),
      \`submittedAt\` DATETIME(3),
      \`approvedAt\` DATETIME(3),
      \`approvedBy\` VARCHAR(36),
      \`createdAt\` DATETIME(3) NOT NULL,
      \`updatedAt\` DATETIME(3) NOT NULL,
      PRIMARY KEY (\`id\`),
      UNIQUE KEY \`TMP_teacher_mission_uq\` (\`teacherId\`, \`missionId\`),
      INDEX \`TMP_teacherId_idx\` (\`teacherId\`)
    ) DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci`,
    `CREATE TABLE IF NOT EXISTS \`OperatingCostCategoryGroup\` (
      \`id\` VARCHAR(36) NOT NULL,
      \`name\` VARCHAR(191) NOT NULL,
      \`sortOrder\` INT NOT NULL DEFAULT 0,
      \`isProtected\` TINYINT(1) NOT NULL DEFAULT 0,
      \`includeInOperatingCostSum\` TINYINT(1) NOT NULL DEFAULT 1,
      \`createdAt\` DATETIME(3) NOT NULL,
      \`updatedAt\` DATETIME(3) NOT NULL,
      PRIMARY KEY (\`id\`)
    )`,
    `CREATE TABLE IF NOT EXISTS \`OperatingCostCategory\` (
      \`id\` VARCHAR(36) NOT NULL,
      \`name\` VARCHAR(191) NOT NULL,
      \`groupId\` VARCHAR(36) NOT NULL,
      \`sortOrder\` INT NOT NULL DEFAULT 0,
      \`defaultAmount\` FLOAT,
      \`monthlyBudget\` FLOAT,
      \`includeInOperatingCostSum\` TINYINT(1) NOT NULL DEFAULT 1,
      \`createdAt\` DATETIME(3) NOT NULL,
      \`updatedAt\` DATETIME(3) NOT NULL,
      PRIMARY KEY (\`id\`)
    )`,
    `CREATE TABLE IF NOT EXISTS \`OperatingCost\` (
      \`id\` VARCHAR(36) NOT NULL,
      \`year\` INT NOT NULL,
      \`month\` INT NOT NULL,
      \`categoryId\` VARCHAR(36) NOT NULL,
      \`amount\` FLOAT NOT NULL DEFAULT 0,
      \`notes\` TEXT,
      \`includeInOperatingCostSum\` TINYINT(1) NOT NULL DEFAULT 1,
      \`createdAt\` DATETIME(3) NOT NULL,
      \`updatedAt\` DATETIME(3) NOT NULL,
      PRIMARY KEY (\`id\`)
    )`,
    `CREATE TABLE IF NOT EXISTS \`Classroom\` (
      \`id\` VARCHAR(36) NOT NULL,
      \`name\` VARCHAR(191) NOT NULL,
      \`capacity\` INT,
      \`startMinute\` INT,
      \`endMinute\` INT,
      \`daysOfWeek\` JSON,
      \`isActive\` TINYINT(1) NOT NULL DEFAULT 1,
      \`createdAt\` DATETIME(3) NOT NULL,
      \`updatedAt\` DATETIME(3) NOT NULL,
      PRIMARY KEY (\`id\`)
    )`,
    `CREATE TABLE IF NOT EXISTS \`Subject\` (
      \`id\` VARCHAR(36) NOT NULL,
      \`name\` VARCHAR(191) NOT NULL,
      \`color\` VARCHAR(7) NOT NULL,
      \`lessonsPerWeek\` INT,
      \`defaultDuration\` INT DEFAULT 60,
      \`classLessons\` JSON,
      \`createdAt\` DATETIME(3) NOT NULL,
      PRIMARY KEY (\`id\`)
    )`,
    `CREATE TABLE IF NOT EXISTS \`PlannerTaskCategory\` (
      \`id\` VARCHAR(36) NOT NULL,
      \`name\` VARCHAR(191) NOT NULL,
      \`color\` VARCHAR(7) NOT NULL,
      \`newTasksUseWorkTime\` TINYINT(1) NOT NULL DEFAULT 1,
      \`sortOrder\` INT NOT NULL DEFAULT 0,
      \`createdAt\` DATETIME(3) NOT NULL,
      \`updatedAt\` DATETIME(3) NOT NULL,
      PRIMARY KEY (\`id\`)
    ) DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci`,
    // category / color: the old fixed code and the task's own colour — NULL now, never written, dropped next release (ADR 0017).
    `CREATE TABLE IF NOT EXISTS \`PlannerTask\` (
      \`id\` VARCHAR(36) NOT NULL,
      \`name\` VARCHAR(191) NOT NULL,
      \`categoryId\` VARCHAR(36) CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci NULL,
      \`category\` VARCHAR(16) NULL,
      \`color\` VARCHAR(7) NULL,
      \`defaultDuration\` INT NOT NULL DEFAULT 30,
      \`createdAt\` DATETIME(3) NOT NULL,
      PRIMARY KEY (\`id\`)
    )`,
    `CREATE TABLE IF NOT EXISTS \`ScheduleBlock\` (
      \`id\` VARCHAR(36) NOT NULL,
      \`weekDate\` DATETIME(3) NOT NULL,
      \`dayOfWeek\` INT NOT NULL,
      \`startMinute\` INT NOT NULL,
      \`durationMinutes\` INT NOT NULL DEFAULT 30,
      \`teacherId\` VARCHAR(36),
      \`subjectId\` VARCHAR(36),
      \`taskId\` VARCHAR(36),
      \`classroomId\` VARCHAR(36),
      \`assignedTeacherIds\` JSON,
      \`notes\` TEXT,
      \`createdAt\` DATETIME(3) NOT NULL,
      \`updatedAt\` DATETIME(3) NOT NULL,
      PRIMARY KEY (\`id\`)
    )`,
    `CREATE TABLE IF NOT EXISTS \`PlaceholderTeacher\` (
      \`id\` VARCHAR(36) NOT NULL,
      \`name\` VARCHAR(191) NOT NULL,
      \`color\` VARCHAR(7) NOT NULL,
      \`branchIds\` JSON NULL,
      \`allowedSubjectIds\` JSON NULL,
      \`allowedClassroomIds\` JSON NULL,
      \`workStartMinute\` INT NOT NULL,
      \`workEndMinute\` INT NOT NULL,
      \`workDays\` JSON NULL,
      \`lunchBreakMinutes\` INT NULL,
      \`createdAt\` DATETIME(3) NOT NULL,
      PRIMARY KEY (\`id\`)
    )`,
    `CREATE TABLE IF NOT EXISTS \`SavedTimetable\` (
      \`id\` VARCHAR(36) NOT NULL,
      \`name\` VARCHAR(191) NOT NULL,
      \`blocks\` JSON NOT NULL,
      \`createdAt\` DATETIME(3) NOT NULL,
      \`updatedAt\` DATETIME(3) NOT NULL,
      PRIMARY KEY (\`id\`)
    )`,
    `CREATE TABLE IF NOT EXISTS \`Candidate\` (
      \`id\` VARCHAR(36) NOT NULL,
      \`submittedAt\` DATETIME(3) NOT NULL,
      \`fullName\` VARCHAR(191) NOT NULL,
      \`phone\` VARCHAR(50) NOT NULL,
      \`dob\` DATETIME(3) NULL,
      \`addressLocation\` VARCHAR(191) NULL,
      \`commuteTime\` ENUM('UNDER_15','MIN_15_30','MIN_30_45','MIN_45_60','OVER_60','WILL_MOVE') NULL,
      \`desiredPosition\` VARCHAR(191) NULL,
      \`expectedSalary\` FLOAT NULL,
      \`availableFrom\` DATETIME(3) NULL,
      \`preferredStartDate\` DATETIME(3) NULL,
      \`experienceRange\` VARCHAR(191) NULL,
      \`qualification\` VARCHAR(191) NULL,
      \`qualificationOther\` VARCHAR(191) NULL,
      \`salaryJustification\` TEXT NULL,
      \`careerGoals\` TEXT NULL,
      \`whyKindergartenTeacher\` TEXT NULL,
      \`resumePath\` VARCHAR(500) NULL,
      \`resumeOriginalName\` VARCHAR(255) NULL,
      \`howDidYouKnow\` VARCHAR(191) NULL,
      \`status\` ENUM('NEW','CONTACTED','INTERVIEWING','HIRED','REJECTED') NOT NULL DEFAULT 'NEW',
      \`isShortlisted\` TINYINT(1) NOT NULL DEFAULT 0,
      \`statusChangedAt\` DATETIME(3) NULL,
      \`interviewStart\` DATETIME(3) NULL,
      \`interviewEnd\` DATETIME(3) NULL,
      \`interviewLocation\` VARCHAR(191) NULL,
      \`interviewNotes\` TEXT NULL,
      \`rejectionReason\` TEXT NULL,
      \`hiredAt\` DATETIME(3) NULL,
      \`notes\` TEXT NULL,
      \`deletedAt\` DATETIME(3) NULL,
      PRIMARY KEY (\`id\`),
      INDEX \`idx_candidate_status\` (\`status\`),
      INDEX \`idx_candidate_desiredPosition\` (\`desiredPosition\`)
    )`,
    // Points & Rewards — points are always a manual supervisor grant (no
    // auto-earn); earning rules are an admin-curated grant-template list,
    // the reward catalog + redemptions drive the spend side.
    `CREATE TABLE IF NOT EXISTS \`PointsEarningRule\` (
      \`id\` VARCHAR(36) NOT NULL,
      \`icon\` VARCHAR(40) NOT NULL,
      \`label\` VARCHAR(191) NOT NULL,
      \`labelZh\` VARCHAR(191) NULL,
      \`description\` TEXT NULL,
      \`amount\` INT NOT NULL,
      \`category\` VARCHAR(20) NOT NULL DEFAULT 'other',
      \`coreValueIds\` JSON NULL,
      \`staffCanRequestSelf\` TINYINT(1) NOT NULL DEFAULT 0,
      \`selfRequestLimit\` INT NULL DEFAULT 1,
      \`receiveLimit\` INT NULL,
      \`evidenceRequired\` TINYINT(1) NOT NULL DEFAULT 0,
      \`active\` TINYINT(1) NOT NULL DEFAULT 1,
      \`createdAt\` DATETIME(3) NOT NULL,
      \`updatedAt\` DATETIME(3) NOT NULL,
      PRIMARY KEY (\`id\`)
    )`,
    `CREATE TABLE IF NOT EXISTS \`PointsRewardItem\` (
      \`id\` VARCHAR(36) NOT NULL,
      \`icon\` VARCHAR(40) NOT NULL,
      \`label\` VARCHAR(191) NOT NULL,
      \`sub\` VARCHAR(191) NULL,
      \`cost\` INT NOT NULL,
      \`rmValue\` DECIMAL(10,2) NULL,
      \`noMoneyValue\` TINYINT(1) NOT NULL DEFAULT 0,
      \`costByHand\` TINYINT(1) NOT NULL DEFAULT 0,
      \`stock\` ENUM('in','limited','out') NOT NULL DEFAULT 'in',
      \`category\` VARCHAR(20) NOT NULL DEFAULT 'other',
      \`useWithinDays\` INT NULL,
      \`needsUseApproval\` TINYINT(1) NOT NULL DEFAULT 1,
      \`readyAtOnce\` TINYINT(1) NOT NULL DEFAULT 0,
      \`needsReceipt\` TINYINT(1) NOT NULL DEFAULT 0,
      \`active\` TINYINT(1) NOT NULL DEFAULT 1,
      \`createdAt\` DATETIME(3) NOT NULL,
      \`updatedAt\` DATETIME(3) NOT NULL,
      PRIMARY KEY (\`id\`)
    )`,
    `CREATE TABLE IF NOT EXISTS \`PointsTransaction\` (
      \`id\` VARCHAR(36) NOT NULL,
      \`teacherId\` VARCHAR(36) NOT NULL,
      \`kind\` ENUM('earned','redeemed','deducted','refunded','lapsed') NOT NULL,
      \`label\` VARCHAR(191) NOT NULL,
      \`delta\` INT NOT NULL,
      \`balanceAfter\` INT NOT NULL,
      \`date\` VARCHAR(10) NOT NULL,
      \`ruleId\` VARCHAR(36) NULL,
      \`redemptionId\` VARCHAR(36) NULL,
      \`note\` TEXT NULL,
      \`createdBy\` VARCHAR(191) NULL,
      \`createdByName\` VARCHAR(191) NULL,
      \`createdByUserId\` VARCHAR(36) NULL,
      \`coreValues\` JSON NULL,
      \`selfRequested\` TINYINT(1) NOT NULL DEFAULT 0,
      \`createdAt\` DATETIME(3) NOT NULL,
      PRIMARY KEY (\`id\`),
      INDEX \`idx_pt_teacher\` (\`teacherId\`),
      INDEX \`PointsTransaction_kind_date_idx\` (\`kind\`, \`date\`, \`teacherId\`, \`delta\`),
      INDEX \`PointsTransaction_rule_idx\` (\`ruleId\`, \`kind\`, \`date\`)
    )`,
    // The correction log (BR-PTS-36): append-only, written with the change it records.
    `CREATE TABLE IF NOT EXISTS \`PointsTransactionChange\` (
      \`id\` VARCHAR(36) NOT NULL,
      \`transactionId\` VARCHAR(36) NOT NULL,
      \`teacherId\` VARCHAR(36) NOT NULL,
      \`action\` ENUM('corrected','removed') NOT NULL,
      \`oldDelta\` INT NOT NULL,
      \`newDelta\` INT NULL,
      \`oldLabel\` VARCHAR(191) NOT NULL,
      \`newLabel\` VARCHAR(191) NULL,
      \`reason\` VARCHAR(500) NOT NULL,
      \`changedByUserId\` VARCHAR(36) NULL,
      \`changedByName\` VARCHAR(191) NULL,
      \`changedAt\` DATETIME(3) NOT NULL,
      PRIMARY KEY (\`id\`),
      INDEX \`PointsTransactionChange_teacher_idx\` (\`teacherId\`, \`changedAt\`)
    )`,
    // Redeemed (in wallet) → Pending → Delivered, or Cancelled from the first two; Cancelled is final (BR-PTS-14, 25). A
    // delivered one is used: Asked to use → Used (HR approves), or back to Delivered. Who did each, and when, kept with it.
    `CREATE TABLE IF NOT EXISTS \`RewardRedemption\` (
      \`id\` VARCHAR(36) NOT NULL,
      \`teacherId\` VARCHAR(36) NOT NULL,
      \`rewardId\` VARCHAR(36) NOT NULL,
      \`label\` VARCHAR(191) NOT NULL,
      \`icon\` VARCHAR(40) NOT NULL,
      \`pointsSpent\` INT NOT NULL,
      \`rmValue\` DECIMAL(10,2) NULL,
      \`status\` ENUM('redeemed','pending','delivered','use_requested','used','cancelled') NOT NULL DEFAULT 'redeemed',
      \`voucherCode\` VARCHAR(60) NULL,
      \`redemptionCode\` VARCHAR(40) NOT NULL,
      \`instructions\` TEXT NULL,
      \`redeemedDate\` VARCHAR(10) NOT NULL,
      \`createdAt\` DATETIME(3) NOT NULL,
      \`updatedAt\` DATETIME(3) NOT NULL,
      \`cancelReason\` VARCHAR(500) NULL,
      \`cancelledAt\` DATETIME(3) NULL,
      \`cancelledByName\` VARCHAR(191) NULL,
      \`cancelledByUserId\` VARCHAR(36) NULL,
      \`deliveredAt\` DATETIME(3) NULL,
      \`deliveredByName\` VARCHAR(191) NULL,
      \`deliveredByUserId\` VARCHAR(36) NULL,
      \`expiresOn\` VARCHAR(10) NULL,
      \`useOn\` VARCHAR(10) NULL,
      \`useNote\` VARCHAR(500) NULL,
      \`useRequestedAt\` DATETIME(3) NULL,
      \`useDeclineReason\` VARCHAR(500) NULL,
      \`usedAt\` DATETIME(3) NULL,
      \`usedByName\` VARCHAR(191) NULL,
      \`usedByUserId\` VARCHAR(36) NULL,
      \`needsUseApproval\` TINYINT(1) NOT NULL DEFAULT 1,
      \`readyAtOnce\` TINYINT(1) NOT NULL DEFAULT 0,
      \`needsReceipt\` TINYINT(1) NOT NULL DEFAULT 0,
      PRIMARY KEY (\`id\`),
      INDEX \`idx_rr_teacher\` (\`teacherId\`),
      INDEX \`RewardRedemption_status_idx\` (\`status\`, \`redeemedDate\`),
      INDEX \`RewardRedemption_reward_idx\` (\`rewardId\`, \`status\`, \`redeemedDate\`)
    )`,
    // Receipt rewards (ADR 0073): each receipt sent to use one, its files, and the append-only paid / not paid record.
    `CREATE TABLE IF NOT EXISTS \`RewardReceipt\` (
      \`id\` VARCHAR(36) NOT NULL,
      \`redemptionId\` VARCHAR(36) NOT NULL,
      \`teacherId\` VARCHAR(36) NOT NULL,
      \`status\` ENUM('SUBMITTED','APPROVED','DECLINED') NOT NULL,
      \`spentSen\` INT NOT NULL,
      \`receiptDate\` DATE NOT NULL,
      \`payableSen\` INT NULL,
      \`note\` VARCHAR(500) NULL,
      \`declineReason\` VARCHAR(500) NULL,
      \`decidedAt\` DATETIME(3) NULL,
      \`decidedByUserId\` VARCHAR(36) NULL,
      \`decidedByName\` VARCHAR(191) NULL,
      \`paidOn\` DATE NULL,
      \`paidReference\` VARCHAR(60) NULL,
      \`paidAt\` DATETIME(3) NULL,
      \`paidByUserId\` VARCHAR(36) NULL,
      \`paidByName\` VARCHAR(191) NULL,
      \`submittedAt\` DATETIME(3) NOT NULL,
      PRIMARY KEY (\`id\`),
      INDEX \`RewardReceipt_redemption_idx\` (\`redemptionId\`, \`submittedAt\`),
      INDEX \`RewardReceipt_status_idx\` (\`status\`, \`decidedAt\`),
      INDEX \`RewardReceipt_paidOn_idx\` (\`paidOn\`)
    ) DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci`,
    `CREATE TABLE IF NOT EXISTS \`RewardReceiptFile\` (
      \`id\` VARCHAR(36) NOT NULL,
      \`fileName\` VARCHAR(64) NOT NULL,
      \`receiptId\` VARCHAR(36) NOT NULL,
      \`kind\` ENUM('image','pdf') NOT NULL,
      \`mime\` VARCHAR(100) NOT NULL,
      \`size\` INT NOT NULL,
      \`name\` VARCHAR(120) NOT NULL,
      \`position\` INT NOT NULL,
      \`createdAt\` DATETIME(3) NOT NULL,
      PRIMARY KEY (\`id\`),
      INDEX \`RewardReceiptFile_receipt_idx\` (\`receiptId\`)
    ) DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci`,
    `CREATE TABLE IF NOT EXISTS \`RewardPayment\` (
      \`id\` VARCHAR(36) NOT NULL,
      \`redemptionId\` VARCHAR(36) NOT NULL,
      \`receiptId\` VARCHAR(36) NOT NULL,
      \`teacherId\` VARCHAR(36) NOT NULL,
      \`kind\` ENUM('PAID','NOT_PAID') NOT NULL,
      \`amountSen\` INT NOT NULL,
      \`paidOn\` DATE NOT NULL,
      \`reference\` VARCHAR(60) NULL,
      \`reason\` VARCHAR(500) NULL,
      \`byUserId\` VARCHAR(36) NOT NULL,
      \`byName\` VARCHAR(191) NULL,
      \`at\` DATETIME(3) NOT NULL,
      PRIMARY KEY (\`id\`),
      INDEX \`RewardPayment_receipt_idx\` (\`receiptId\`)
    ) DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci`,
    // Free-text bug reports — any signed-in user can submit one (currently
    // only exposed from the teacher mobile app's Settings page), an admin
    // triages them from Tools > Bug Reports.
    `CREATE TABLE IF NOT EXISTS \`BugReport\` (
      \`id\` VARCHAR(36) NOT NULL,
      \`message\` TEXT NOT NULL,
      \`pageUrl\` VARCHAR(500) NULL,
      \`appVersion\` VARCHAR(20) NULL,
      \`reportedByUserId\` VARCHAR(36) NOT NULL,
      \`reportedByName\` VARCHAR(191) NOT NULL,
      \`status\` ENUM('OPEN', 'RESOLVED') NOT NULL DEFAULT 'OPEN',
      \`createdAt\` DATETIME(3) NOT NULL,
      \`updatedAt\` DATETIME(3) NOT NULL,
      PRIMARY KEY (\`id\`)
    )`,
    // Incident reports (Operation → Incidents) — replaces the Google Form.
    `CREATE TABLE IF NOT EXISTS \`IncidentReport\` (
      \`id\` VARCHAR(36) NOT NULL,
      \`incidentDate\` VARCHAR(10) NOT NULL,
      \`incidentTime\` VARCHAR(5) NOT NULL,
      \`location\` VARCHAR(191) NOT NULL,
      \`description\` TEXT NOT NULL,
      \`actionsTaken\` TEXT NOT NULL,
      \`otherChildren\` VARCHAR(500) NULL,
      \`status\` ENUM('OPEN', 'PARENT_INFORMED', 'RESOLVED') NOT NULL DEFAULT 'OPEN',
      \`reportedByUserId\` VARCHAR(36) NOT NULL,
      \`reportedByName\` VARCHAR(191) NOT NULL,
      \`statusUpdatedByName\` VARCHAR(191) NULL,
      \`statusUpdatedAt\` DATETIME(3) NULL,
      \`createdAt\` DATETIME(3) NOT NULL,
      \`updatedAt\` DATETIME(3) NOT NULL,
      PRIMARY KEY (\`id\`),
      KEY \`IncidentReport_incidentDate_idx\` (\`incidentDate\`)
    )`,
    `CREATE TABLE IF NOT EXISTS \`IncidentReportStudent\` (
      \`incidentReportId\` VARCHAR(36) NOT NULL,
      \`studentId\` VARCHAR(36) NOT NULL,
      \`childName\` VARCHAR(191) NOT NULL,
      PRIMARY KEY (\`incidentReportId\`, \`studentId\`),
      KEY \`IncidentReportStudent_studentId_idx\` (\`studentId\`)
    )`,
    // Timestamped follow-up log per incident (notes, status moves, edits).
    `CREATE TABLE IF NOT EXISTS \`IncidentReportLog\` (
      \`id\` VARCHAR(36) NOT NULL,
      \`incidentReportId\` VARCHAR(36) NOT NULL,
      \`kind\` ENUM('NOTE', 'STATUS', 'EDIT') NOT NULL,
      \`body\` TEXT NULL,
      \`statusFrom\` VARCHAR(20) NULL,
      \`statusTo\` VARCHAR(20) NULL,
      \`parentReaction\` VARCHAR(20) NULL,
      \`authorUserId\` VARCHAR(36) NOT NULL,
      \`authorName\` VARCHAR(191) NOT NULL,
      \`createdAt\` DATETIME(3) NOT NULL,
      PRIMARY KEY (\`id\`),
      KEY \`IncidentReportLog_incidentReportId_idx\` (\`incidentReportId\`, \`createdAt\`)
    )`,
    // New staff joining without going through Recruitment — HR approves.
    `CREATE TABLE IF NOT EXISTS \`StaffJoinRequest\` (
      \`id\` VARCHAR(36) NOT NULL,
      \`fullName\` VARCHAR(191) NOT NULL,
      \`phone\` VARCHAR(50) NOT NULL,
      \`dob\` VARCHAR(10) NOT NULL,
      \`email\` VARCHAR(191) NOT NULL,
      \`note\` TEXT NULL,
      \`status\` ENUM('PENDING','APPROVED','REJECTED') NOT NULL DEFAULT 'PENDING',
      \`teacherId\` VARCHAR(36) NULL,
      \`rejectionReason\` VARCHAR(500) NULL,
      \`reviewedByUserId\` VARCHAR(36) NULL,
      \`reviewedByName\` VARCHAR(191) NULL,
      \`reviewedAt\` DATETIME(3) NULL,
      \`createdAt\` DATETIME(3) NOT NULL,
      PRIMARY KEY (\`id\`),
      KEY \`StaffJoinRequest_status_idx\` (\`status\`, \`createdAt\`)
    )`,
    // Facility issues (Operation → Facilities) — broken door, leaking pipe…
    `CREATE TABLE IF NOT EXISTS \`FacilityIssue\` (
      \`id\` VARCHAR(36) NOT NULL,
      \`title\` VARCHAR(191) NOT NULL,
      \`category\` VARCHAR(20) NOT NULL,
      \`location\` VARCHAR(191) NOT NULL,
      \`description\` TEXT NULL,
      \`urgency\` ENUM('NORMAL','URGENT') NOT NULL DEFAULT 'NORMAL',
      \`status\` ENUM('OPEN','IN_PROGRESS','RESOLVED') NOT NULL DEFAULT 'OPEN',
      \`statusNote\` VARCHAR(1000) NULL,
      \`attachments\` JSON NULL,
      \`reportedByUserId\` VARCHAR(36) NOT NULL,
      \`reportedByName\` VARCHAR(191) NOT NULL,
      \`statusUpdatedByName\` VARCHAR(191) NULL,
      \`statusUpdatedAt\` DATETIME(3) NULL,
      \`resolvedAt\` DATETIME(3) NULL,
      \`createdAt\` DATETIME(3) NOT NULL,
      \`updatedAt\` DATETIME(3) NOT NULL,
      PRIMARY KEY (\`id\`),
      KEY \`FacilityIssue_status_idx\` (\`status\`, \`createdAt\`),
      KEY \`FacilityIssue_reportedByUserId_idx\` (\`reportedByUserId\`)
    )`,
    // Purchase requests (Operation → Shopping List).
    `CREATE TABLE IF NOT EXISTS \`PurchaseRequest\` (
      \`id\` VARCHAR(36) NOT NULL,
      \`item\` VARCHAR(191) NOT NULL,
      \`quantity\` VARCHAR(50) NOT NULL,
      \`purpose\` VARCHAR(191) NOT NULL,
      \`note\` TEXT NULL,
      \`link\` VARCHAR(500) NULL,
      \`status\` ENUM('REQUESTED','APPROVED','BOUGHT','NOT_BUYING','CANCELLED') NOT NULL DEFAULT 'REQUESTED',
      \`buyer\` ENUM('SUPERVISOR','SELF') NOT NULL DEFAULT 'SUPERVISOR',
      \`cost\` DECIMAL(10,2) NULL,
      \`receipt\` JSON NULL,
      \`declineReason\` VARCHAR(500) NULL,
      \`supervisorNote\` VARCHAR(500) NULL,
      \`supervisorNoteByName\` VARCHAR(191) NULL,
      \`requestedByUserId\` VARCHAR(36) NOT NULL,
      \`requestedByName\` VARCHAR(191) NOT NULL,
      \`handledByName\` VARCHAR(191) NULL,
      \`handledAt\` DATETIME(3) NULL,
      \`createdAt\` DATETIME(3) NOT NULL,
      \`updatedAt\` DATETIME(3) NOT NULL,
      PRIMARY KEY (\`id\`),
      KEY \`PurchaseRequest_status_idx\` (\`status\`, \`handledAt\`),
      KEY \`PurchaseRequest_requestedByUserId_idx\` (\`requestedByUserId\`)
    )`,
    // Customizable appraisals — template engine (see db/schema.ts).
    `CREATE TABLE IF NOT EXISTS \`AppraisalTemplate\` (
      \`id\` VARCHAR(36) NOT NULL,
      \`name\` VARCHAR(191) NOT NULL,
      \`description\` TEXT NULL,
      \`frequency\` ENUM('MONTHLY','QUARTERLY','YEARLY','MANUAL') NOT NULL DEFAULT 'MONTHLY',
      \`status\` ENUM('DRAFT','ACTIVE','RETIRED') NOT NULL DEFAULT 'DRAFT',
      \`version\` INT NOT NULL DEFAULT 1,
      \`familyId\` VARCHAR(36) NOT NULL,
      \`missingPolicy\` ENUM('REQUIRE_ALL','REWEIGHT') NOT NULL DEFAULT 'REQUIRE_ALL',
      \`isLegacy\` TINYINT(1) NOT NULL DEFAULT 0,
      \`createdAt\` DATETIME(3) NOT NULL,
      \`updatedAt\` DATETIME(3) NOT NULL,
      PRIMARY KEY (\`id\`),
      KEY \`AppraisalTemplate_family_idx\` (\`familyId\`, \`version\`)
    )`,
    `CREATE TABLE IF NOT EXISTS \`AppraisalSection\` (
      \`id\` VARCHAR(36) NOT NULL,
      \`templateId\` VARCHAR(36) NOT NULL,
      \`name\` VARCHAR(191) NOT NULL,
      \`weight\` FLOAT NOT NULL,
      \`sortOrder\` INT NOT NULL DEFAULT 0,
      PRIMARY KEY (\`id\`),
      KEY \`AppraisalSection_template_idx\` (\`templateId\`)
    )`,
    `CREATE TABLE IF NOT EXISTS \`AppraisalCriterion\` (
      \`id\` VARCHAR(36) NOT NULL,
      \`sectionId\` VARCHAR(36) NOT NULL,
      \`name\` VARCHAR(191) NOT NULL,
      \`description\` TEXT NULL,
      \`weight\` FLOAT NOT NULL,
      \`inputType\` ENUM('RATING','PERCENT','YES_NO','NUMBER','AUTO','POINTS') NOT NULL,
      \`scaleConfig\` JSON NULL,
      \`metricSource\` VARCHAR(64) NULL,
      \`sortOrder\` INT NOT NULL DEFAULT 0,
      PRIMARY KEY (\`id\`),
      KEY \`AppraisalCriterion_section_idx\` (\`sectionId\`)
    )`,
    // Which positions may see a guide category (ADR 0076): no rows = closed to staff until HR picks.
    `CREATE TABLE IF NOT EXISTS \`SopCategoryPosition\` (
      \`id\` VARCHAR(36) NOT NULL,
      \`categoryId\` VARCHAR(36) NOT NULL,
      \`positionId\` VARCHAR(10) NOT NULL,
      \`createdAt\` DATETIME(3) NOT NULL,
      PRIMARY KEY (\`id\`),
      UNIQUE KEY \`SopCategoryPosition_category_position_key\` (\`categoryId\`, \`positionId\`),
      INDEX \`SopCategoryPosition_positionId_idx\` (\`positionId\`)
    ) DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci`,
    // A person's favourite How-To Guides (Guides page opens on Favourites).
    `CREATE TABLE IF NOT EXISTS \`SopFavorite\` (
      \`id\` VARCHAR(36) NOT NULL,
      \`userId\` VARCHAR(36) NOT NULL,
      \`sopTemplateId\` VARCHAR(36) NOT NULL,
      \`createdAt\` DATETIME(3) NOT NULL,
      PRIMARY KEY (\`id\`),
      UNIQUE KEY \`SopFavorite_user_guide_key\` (\`userId\`, \`sopTemplateId\`)
    )`,
    // Admin → Access Log: who opened pay / finance / appraisal / applicant records.
    `CREATE TABLE IF NOT EXISTS \`SensitiveAccessLog\` (
      \`id\` VARCHAR(36) NOT NULL,
      \`userId\` VARCHAR(36) NOT NULL,
      \`userEmail\` VARCHAR(191) NOT NULL,
      \`area\` VARCHAR(30) NOT NULL,
      \`action\` VARCHAR(191) NOT NULL,
      \`subjectTeacherId\` VARCHAR(36) NULL,
      \`ip\` VARCHAR(64) NULL,
      \`createdAt\` DATETIME(3) NOT NULL,
      PRIMARY KEY (\`id\`),
      KEY \`SensitiveAccessLog_created_idx\` (\`createdAt\`),
      KEY \`SensitiveAccessLog_user_idx\` (\`userId\`)
    )`,
    // Optional points under a criterion (e.g. "Love and patience" → "Speaks calmly"…),
    // each scored on the criterion's scale; the criterion is their average.
    `CREATE TABLE IF NOT EXISTS \`AppraisalCriterionPoint\` (
      \`id\` VARCHAR(36) NOT NULL,
      \`criterionId\` VARCHAR(36) NOT NULL,
      \`name\` VARCHAR(191) NOT NULL,
      \`sortOrder\` INT NOT NULL DEFAULT 0,
      PRIMARY KEY (\`id\`),
      KEY \`AppraisalCriterionPoint_criterion_idx\` (\`criterionId\`)
    )`,
    // Rating scales a criterion can copy its levels from (one is the default).
    `CREATE TABLE IF NOT EXISTS \`AppraisalRatingScale\` (
      \`id\` VARCHAR(36) NOT NULL,
      \`name\` VARCHAR(100) NOT NULL,
      \`max\` INT NOT NULL,
      \`levels\` JSON NOT NULL,
      \`isDefault\` TINYINT(1) NOT NULL DEFAULT 0,
      \`createdAt\` DATETIME(3) NOT NULL,
      \`updatedAt\` DATETIME(3) NOT NULL,
      PRIMARY KEY (\`id\`)
    )`,
    // Scoring forms: reusable sets of points a criterion can copy.
    `CREATE TABLE IF NOT EXISTS \`AppraisalScoringForm\` (
      \`id\` VARCHAR(36) NOT NULL,
      \`name\` VARCHAR(100) NOT NULL,
      \`sections\` JSON NOT NULL,
      \`createdAt\` DATETIME(3) NOT NULL,
      \`updatedAt\` DATETIME(3) NOT NULL,
      PRIMARY KEY (\`id\`)
    )`,
    `CREATE TABLE IF NOT EXISTS \`AppraisalStage\` (
      \`id\` VARCHAR(36) NOT NULL,
      \`templateId\` VARCHAR(36) NOT NULL,
      \`name\` VARCHAR(100) NOT NULL,
      \`kind\` ENUM('ASSESS','SIGN_OFF','ACKNOWLEDGE') NOT NULL,
      \`scope\` ENUM('ANYONE','OWN_TEAM') NOT NULL DEFAULT 'ANYONE',
      \`sortOrder\` INT NOT NULL DEFAULT 0,
      PRIMARY KEY (\`id\`),
      KEY \`AppraisalStage_template_idx\` (\`templateId\`)
    )`,
    `CREATE TABLE IF NOT EXISTS \`AppraisalStagePosition\` (
      \`id\` VARCHAR(36) NOT NULL,
      \`stageId\` VARCHAR(36) NOT NULL,
      \`positionId\` VARCHAR(10) NOT NULL,
      PRIMARY KEY (\`id\`),
      KEY \`AppraisalStagePosition_stage_idx\` (\`stageId\`)
    )`,
    `CREATE TABLE IF NOT EXISTS \`AppraisalAssignment\` (
      \`id\` VARCHAR(36) NOT NULL,
      \`templateFamilyId\` VARCHAR(36) NOT NULL,
      \`positionId\` VARCHAR(10) NULL,
      \`teacherId\` VARCHAR(36) NULL,
      \`createdAt\` DATETIME(3) NOT NULL,
      PRIMARY KEY (\`id\`),
      KEY \`AppraisalAssignment_position_idx\` (\`positionId\`),
      KEY \`AppraisalAssignment_teacher_idx\` (\`teacherId\`)
    )`,
    `CREATE TABLE IF NOT EXISTS \`Appraisal\` (
      \`id\` VARCHAR(36) NOT NULL,
      \`teacherId\` VARCHAR(36) NOT NULL,
      \`templateId\` VARCHAR(36) NOT NULL,
      \`periodYear\` INT NOT NULL,
      \`periodMonth\` INT NOT NULL,
      \`status\` ENUM('IN_PROGRESS','SENT_BACK','AWAITING_SIGN_OFF','AWAITING_ACKNOWLEDGEMENT','COMPLETED') NOT NULL DEFAULT 'IN_PROGRESS',
      \`currentStageOrder\` INT NULL,
      \`totalScore\` FLOAT NULL,
      \`comments\` TEXT NULL,
      \`assessedByUserId\` VARCHAR(36) NULL,
      \`assessedByName\` VARCHAR(191) NULL,
      \`legacyAppraisalId\` VARCHAR(36) NULL,
      \`completedAt\` DATETIME(3) NULL,
      \`createdAt\` DATETIME(3) NOT NULL,
      \`updatedAt\` DATETIME(3) NOT NULL,
      PRIMARY KEY (\`id\`),
      UNIQUE KEY \`Appraisal_teacher_period_uq\` (\`teacherId\`, \`templateId\`, \`periodYear\`, \`periodMonth\`),
      UNIQUE KEY \`Appraisal_legacy_uq\` (\`legacyAppraisalId\`),
      KEY \`Appraisal_period_idx\` (\`periodYear\`, \`periodMonth\`)
    )`,
    `CREATE TABLE IF NOT EXISTS \`AppraisalScore\` (
      \`id\` VARCHAR(36) NOT NULL,
      \`appraisalId\` VARCHAR(36) NOT NULL,
      \`criterionId\` VARCHAR(36) NOT NULL,
      \`pointId\` VARCHAR(36) NULL,
      \`rawValue\` FLOAT NULL,
      \`autoValue\` FLOAT NULL,
      \`overrideReason\` VARCHAR(500) NULL,
      \`normalised\` FLOAT NULL,
      \`comment\` TEXT NULL,
      PRIMARY KEY (\`id\`),
      UNIQUE KEY \`AppraisalScore_point_uq\` (\`appraisalId\`, \`criterionId\`, \`pointId\`)
    )`,
    // HRMS → Appraisal schedule: a staff member on an appraisal form, repeating or once. The scheduler
    // (appraisalSchedules.service) creates each appraisal when its day comes; lastPeriodKey stops repeats.
    `CREATE TABLE IF NOT EXISTS \`AppraisalSchedule\` (
      \`id\` VARCHAR(36) NOT NULL,
      \`teacherId\` VARCHAR(36) NOT NULL,
      \`templateFamilyId\` VARCHAR(36) NOT NULL,
      \`repeatEvery\` ENUM('ONCE','MONTHLY','QUARTERLY','YEARLY') NOT NULL,
      \`dayOfMonth\` INT NOT NULL DEFAULT 1,
      \`monthOfYear\` INT NULL,
      \`startsOn\` VARCHAR(10) NOT NULL,
      \`lastPeriodKey\` INT NULL,
      \`createdByUserId\` VARCHAR(36) NULL,
      \`createdAt\` DATETIME(3) NOT NULL,
      \`updatedAt\` DATETIME(3) NOT NULL,
      PRIMARY KEY (\`id\`),
      KEY \`AppraisalSchedule_teacher_idx\` (\`teacherId\`),
      KEY \`AppraisalSchedule_family_idx\` (\`templateFamilyId\`)
    )`,
    `CREATE TABLE IF NOT EXISTS \`AppraisalLog\` (
      \`id\` VARCHAR(36) NOT NULL,
      \`appraisalId\` VARCHAR(36) NOT NULL,
      \`kind\` VARCHAR(30) NOT NULL,
      \`detail\` VARCHAR(500) NULL,
      \`authorUserId\` VARCHAR(36) NULL,
      \`authorName\` VARCHAR(191) NOT NULL,
      \`createdAt\` DATETIME(3) NOT NULL,
      PRIMARY KEY (\`id\`),
      KEY \`AppraisalLog_appraisal_idx\` (\`appraisalId\`, \`createdAt\`)
    )`,
    // Add-only history of each purchase request (who did what, when).
    `CREATE TABLE IF NOT EXISTS \`PurchaseRequestLog\` (
      \`id\` VARCHAR(36) NOT NULL,
      \`purchaseRequestId\` VARCHAR(36) NOT NULL,
      \`kind\` ENUM('REQUESTED','EDITED','CANCELLED','APPROVED','BOUGHT','BACK_TO_LIST','NOT_BUYING','COST','NOTE') NOT NULL,
      \`detail\` VARCHAR(500) NULL,
      \`authorUserId\` VARCHAR(36) NOT NULL,
      \`authorName\` VARCHAR(191) NOT NULL,
      \`createdAt\` DATETIME(3) NOT NULL,
      PRIMARY KEY (\`id\`),
      KEY \`PurchaseRequestLog_request_idx\` (\`purchaseRequestId\`, \`createdAt\`)
    )`,
    // Images kept in the database (position badges) — files on disk vanish on deploy.
    `CREATE TABLE IF NOT EXISTS \`StoredImage\` (
      \`id\` VARCHAR(36) NOT NULL,
      \`kind\` VARCHAR(32) NOT NULL,
      \`mimeType\` VARCHAR(64) NOT NULL,
      \`data\` MEDIUMBLOB NOT NULL,
      \`createdAt\` DATETIME(3) NOT NULL,
      PRIMARY KEY (\`id\`)
    )`,
    // Profit sharing — each publish / unpublish of a month's pool (latest row = its state).
    `CREATE TABLE IF NOT EXISTS \`ProfitSharePublication\` (
      \`id\` VARCHAR(36) NOT NULL,
      \`year\` INT NOT NULL,
      \`month\` INT NOT NULL,
      \`action\` ENUM('PUBLISHED', 'UNPUBLISHED') NOT NULL,
      \`poolAmount\` DECIMAL(12,2) NULL,
      \`annualBonusAmount\` DECIMAL(12,2) NULL,
      \`hit\` TINYINT(1) NULL,
      \`suggestedHit\` TINYINT(1) NULL,
      \`suggestedPoolAmount\` DECIMAL(12,2) NULL,
      \`suggestedAnnualBonusAmount\` DECIMAL(12,2) NULL,
      \`reason\` VARCHAR(500) NULL,
      \`byUserId\` VARCHAR(36) NOT NULL,
      \`byName\` VARCHAR(191) NOT NULL,
      \`createdAt\` DATETIME(3) NOT NULL,
      PRIMARY KEY (\`id\`),
      INDEX \`ProfitSharePublication_year_month_idx\` (\`year\`, \`month\`)
    )`,
    // The annual bonus — each publish / unpublish of a month's contribution, on its own (ADR 0090; latest row = its state).
    // copiedFromId: the joint ProfitSharePublication row it was carried over from at the split; null on every new row.
    `CREATE TABLE IF NOT EXISTS \`AnnualBonusPublication\` (
      \`id\` VARCHAR(36) NOT NULL,
      \`year\` INT NOT NULL,
      \`month\` INT NOT NULL,
      \`action\` ENUM('PUBLISHED', 'UNPUBLISHED') NOT NULL,
      \`amount\` DECIMAL(12,2) NULL,
      \`hit\` TINYINT(1) NULL,
      \`suggestedHit\` TINYINT(1) NULL,
      \`suggestedAmount\` DECIMAL(12,2) NULL,
      \`reason\` VARCHAR(500) NULL,
      \`byUserId\` VARCHAR(36) NOT NULL,
      \`byName\` VARCHAR(191) NOT NULL,
      \`copiedFromId\` VARCHAR(36) NULL,
      \`createdAt\` DATETIME(3) NOT NULL,
      PRIMARY KEY (\`id\`),
      INDEX \`AnnualBonusPublication_year_month_idx\` (\`year\`, \`month\`)
    )`,
    // School news on Home — one post per source record (e.g. a new student).
    `CREATE TABLE IF NOT EXISTS \`SchoolNews\` (
      \`id\` VARCHAR(36) NOT NULL,
      \`kind\` ENUM('ENROLMENT') NOT NULL,
      \`sourceId\` VARCHAR(36) NOT NULL,
      \`title\` VARCHAR(191) NOT NULL,
      \`body\` VARCHAR(300) NOT NULL,
      \`postedAt\` DATETIME(3) NOT NULL,
      \`hiddenAt\` DATETIME(3) NULL,
      \`hiddenByUserId\` VARCHAR(36) NULL,
      PRIMARY KEY (\`id\`),
      UNIQUE KEY \`SchoolNews_kind_sourceId_key\` (\`kind\`, \`sourceId\`)
    )`,
    // Notice categories (ADR 0020, 0022): the school's list; three built in, known by a marker (all can be renamed).
    `CREATE TABLE IF NOT EXISTS \`StaffNoticeCategory\` (
      \`id\` VARCHAR(36) NOT NULL,
      \`name\` VARCHAR(191) NOT NULL,
      \`icon\` VARCHAR(40) NOT NULL,
      \`color\` VARCHAR(7) NOT NULL,
      \`builtIn\` ENUM('DEFAULT','SCHOOL_NEWS','EVENTS') NULL,
      \`newNoticesAskConfirm\` TINYINT(1) NOT NULL DEFAULT 0,
      \`newNoticesNoEnd\` TINYINT(1) NOT NULL DEFAULT 0,
      \`sortOrder\` INT NOT NULL DEFAULT 0,
      \`createdAt\` DATETIME(3) NOT NULL,
      \`updatedAt\` DATETIME(3) NOT NULL,
      PRIMARY KEY (\`id\`),
      UNIQUE KEY \`StaffNoticeCategory_builtIn_key\` (\`builtIn\`)
    ) DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci`,
    // Staff noticeboard (ADR 0018): notices, who has seen / confirmed them (and school news), their history, deletion records.
    `CREATE TABLE IF NOT EXISTS \`StaffNotice\` (
      \`id\` VARCHAR(36) NOT NULL,
      \`status\` ENUM('DRAFT','POSTED','WITHDRAWN') NOT NULL,
      \`title\` VARCHAR(120) NOT NULL,
      \`categoryId\` VARCHAR(36) CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci NULL,
      \`body\` TEXT NOT NULL,
      \`attachments\` JSON NULL,
      \`audienceEveryone\` TINYINT(1) NOT NULL DEFAULT 1,
      \`audienceBranchIds\` JSON NULL,
      \`audienceDepartmentIds\` JSON NULL,
      \`pinned\` TINYINT(1) NOT NULL DEFAULT 0,
      \`asksConfirm\` TINYINT(1) NOT NULL DEFAULT 0,
      \`showUntil\` DATE NULL,
      \`effectiveFrom\` DATE NULL,
      \`version\` INT NOT NULL DEFAULT 1,
      \`createdByUserId\` VARCHAR(36) NOT NULL,
      \`createdAt\` DATETIME(3) NOT NULL,
      \`postedByUserId\` VARCHAR(36) NULL,
      \`postedByName\` VARCHAR(191) NULL,
      \`postedAt\` DATETIME(3) NULL,
      \`editedAt\` DATETIME(3) NULL,
      \`lastRemindedAt\` DATETIME(3) NULL,
      \`withdrawnAt\` DATETIME(3) NULL,
      \`withdrawnByUserId\` VARCHAR(36) NULL,
      \`updatedAt\` DATETIME(3) NOT NULL,
      \`updatedByUserId\` VARCHAR(36) NULL,
      \`updatedByName\` VARCHAR(191) NULL,
      PRIMARY KEY (\`id\`),
      INDEX \`StaffNotice_status_postedAt_idx\` (\`status\`, \`postedAt\`)
    ) DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci`,
    `CREATE TABLE IF NOT EXISTS \`StaffNoticeSeen\` (
      \`id\` VARCHAR(36) NOT NULL,
      \`itemKind\` ENUM('NOTICE','SCHOOL_NEWS','EVENT') NOT NULL,
      \`itemId\` VARCHAR(36) NOT NULL,
      \`teacherId\` VARCHAR(36) NOT NULL,
      \`seenAt\` DATETIME(3) NOT NULL,
      \`confirmedAt\` DATETIME(3) NULL,
      PRIMARY KEY (\`id\`),
      UNIQUE KEY \`StaffNoticeSeen_item_teacher_key\` (\`itemKind\`, \`itemId\`, \`teacherId\`),
      INDEX \`StaffNoticeSeen_teacher_idx\` (\`teacherId\`)
    ) DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci`,
    // School events (ADR 0022, 0023): planned privately, confirmed to staff; an append-only history.
    `CREATE TABLE IF NOT EXISTS \`SchoolEvent\` (
      \`id\` VARCHAR(36) NOT NULL,
      \`status\` ENUM('PLANNING','CONFIRMED','CANCELLED') NOT NULL,
      \`title\` VARCHAR(120) NOT NULL,
      \`body\` TEXT NULL,
      \`place\` VARCHAR(120) NULL,
      \`firstDay\` DATE NOT NULL,
      \`lastDay\` DATE NOT NULL,
      \`startMinute\` SMALLINT NULL,
      \`endMinute\` SMALLINT NULL,
      \`audienceEveryone\` TINYINT(1) NOT NULL DEFAULT 1,
      \`audienceBranchIds\` JSON NULL,
      \`audienceDepartmentIds\` JSON NULL,
      \`inChargeTeacherId\` VARCHAR(36) NULL,
      \`announced\` JSON NULL,
      \`changedFrom\` JSON NULL,
      \`lastToldAt\` DATETIME(3) NULL,
      \`reason\` VARCHAR(500) NULL,
      \`confirmedAt\` DATETIME(3) NULL,
      \`cancelledAt\` DATETIME(3) NULL,
      \`boardUntil\` DATE NULL,
      \`remindedWeekFor\` DATE NULL,
      \`remindedDayFor\` DATE NULL,
      \`version\` INT NOT NULL DEFAULT 1,
      \`createdByUserId\` VARCHAR(36) NOT NULL,
      \`createdAt\` DATETIME(3) NOT NULL,
      \`updatedAt\` DATETIME(3) NOT NULL,
      \`updatedByUserId\` VARCHAR(36) NULL,
      \`updatedByName\` VARCHAR(191) NULL,
      \`monthOnly\` TINYINT(1) NOT NULL DEFAULT 0,
      \`stageId\` VARCHAR(36) NULL,
      \`notes\` TEXT NULL,
      \`notesUpdatedAt\` DATETIME(3) NULL,
      \`notesUpdatedByName\` VARCHAR(191) NULL,
      \`copiedFromId\` VARCHAR(36) NULL,
      PRIMARY KEY (\`id\`),
      INDEX \`SchoolEvent_status_lastDay_idx\` (\`status\`, \`lastDay\`),
      INDEX \`SchoolEvent_stageId_idx\` (\`stageId\`)
    ) DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci`,
    // The school's preparation stages for events (BR-EV-39; ADR 0024) — an ordered list kept in Settings.
    `CREATE TABLE IF NOT EXISTS \`SchoolEventStage\` (
      \`id\` VARCHAR(36) NOT NULL,
      \`name\` VARCHAR(60) NOT NULL,
      \`sortOrder\` INT NOT NULL DEFAULT 0,
      \`createdAt\` DATETIME(3) NOT NULL,
      \`updatedAt\` DATETIME(3) NOT NULL,
      PRIMARY KEY (\`id\`)
    ) DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci`,
    `CREATE TABLE IF NOT EXISTS \`SchoolEventHistory\` (
      \`id\` VARCHAR(36) NOT NULL,
      \`eventId\` VARCHAR(36) NOT NULL,
      \`kind\` VARCHAR(30) NOT NULL,
      \`byUserId\` VARCHAR(36) NULL,
      \`byName\` VARCHAR(191) NULL,
      \`at\` DATETIME(3) NOT NULL,
      \`detail\` JSON NULL,
      PRIMARY KEY (\`id\`),
      INDEX \`SchoolEventHistory_event_at_idx\` (\`eventId\`, \`at\`)
    ) DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci`,
    `CREATE TABLE IF NOT EXISTS \`StaffNoticeEvent\` (
      \`id\` VARCHAR(36) NOT NULL,
      \`noticeId\` VARCHAR(36) NOT NULL,
      \`kind\` VARCHAR(30) NOT NULL,
      \`byUserId\` VARCHAR(36) NULL,
      \`byName\` VARCHAR(191) NULL,
      \`at\` DATETIME(3) NOT NULL,
      \`detail\` JSON NULL,
      PRIMARY KEY (\`id\`),
      INDEX \`StaffNoticeEvent_notice_at_idx\` (\`noticeId\`, \`at\`)
    ) DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci`,
    `CREATE TABLE IF NOT EXISTS \`StaffNoticeDeletion\` (
      \`id\` VARCHAR(36) NOT NULL,
      \`title\` VARCHAR(120) NOT NULL,
      \`postedByUserId\` VARCHAR(36) NULL,
      \`postedByName\` VARCHAR(191) NULL,
      \`postedAt\` DATETIME(3) NULL,
      \`deletedByUserId\` VARCHAR(36) NOT NULL,
      \`deletedByName\` VARCHAR(191) NOT NULL,
      \`deletedAt\` DATETIME(3) NOT NULL,
      \`audienceCount\` INT NOT NULL,
      \`seenCount\` INT NOT NULL,
      \`confirmedCount\` INT NOT NULL,
      \`asksConfirm\` TINYINT(1) NOT NULL,
      PRIMARY KEY (\`id\`)
    ) DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci`,
    // Seniority wages increments (staff-records.md §15): each a dated RM amount (per hour for hourly staff); a month's
    // seniority wages = the increments effective by then. Basic pay never changes.
    `CREATE TABLE IF NOT EXISTS \`SeniorityIncrement\` (
      \`id\` VARCHAR(36) NOT NULL,
      \`teacherId\` VARCHAR(36) NOT NULL,
      \`amount\` DOUBLE NOT NULL,
      \`effectiveDate\` DATETIME(3) NOT NULL,
      \`note\` VARCHAR(500) NULL,
      \`createdAt\` DATETIME(3) NOT NULL,
      \`createdByName\` VARCHAR(191) NULL,
      PRIMARY KEY (\`id\`),
      INDEX \`SeniorityIncrement_teacher_idx\` (\`teacherId\`, \`effectiveDate\`)
    ) DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci`,
    // Feature requests — any staff member sends an idea from the ⋯ menu; admins review them.
    `CREATE TABLE IF NOT EXISTS \`FeatureRequest\` (
      \`id\` VARCHAR(36) NOT NULL,
      \`title\` VARCHAR(120) NOT NULL,
      \`message\` TEXT NOT NULL,
      \`pageUrl\` VARCHAR(500) NULL,
      \`appVersion\` VARCHAR(20) NULL,
      \`requestedByUserId\` VARCHAR(36) NOT NULL,
      \`requestedByName\` VARCHAR(191) NOT NULL,
      \`status\` ENUM('NEW', 'REVIEWED') NOT NULL DEFAULT 'NEW',
      \`createdAt\` DATETIME(3) NOT NULL,
      \`updatedAt\` DATETIME(3) NOT NULL,
      PRIMARY KEY (\`id\`)
    )`,
    // A colleague's points request (ADR 0045): counted against its rule's limit by sentMonth, under a range lock (ADR 0049).
    `CREATE TABLE IF NOT EXISTS \`PointsRequest\` (
      \`id\` VARCHAR(36) NOT NULL,
      \`requesterUserId\` VARCHAR(36) NOT NULL,
      \`requesterTeacherId\` VARCHAR(36) NOT NULL,
      \`requesterName\` VARCHAR(191) NOT NULL,
      \`teacherId\` VARCHAR(36) NOT NULL,
      \`ruleId\` VARCHAR(36) NOT NULL,
      \`ruleLabel\` VARCHAR(191) NOT NULL,
      \`note\` VARCHAR(500) NOT NULL,
      \`status\` ENUM('WAITING','APPROVED','DECLINED','WITHDRAWN','CLOSED') NOT NULL DEFAULT 'WAITING',
      \`sentMonth\` VARCHAR(7) NOT NULL,
      \`endedAt\` DATETIME(3) NULL,
      \`decidedByUserId\` VARCHAR(36) NULL,
      \`decidedByName\` VARCHAR(191) NULL,
      \`reason\` VARCHAR(500) NULL,
      \`amount\` INT NULL,
      \`transactionId\` VARCHAR(36) NULL,
      \`createdAt\` DATETIME(3) NOT NULL,
      \`updatedAt\` DATETIME(3) NOT NULL,
      PRIMARY KEY (\`id\`),
      INDEX \`PointsRequest_count_idx\` (\`requesterTeacherId\`, \`teacherId\`, \`ruleId\`, \`sentMonth\`),
      INDEX \`PointsRequest_requester_idx\` (\`requesterTeacherId\`, \`createdAt\`),
      INDEX \`PointsRequest_status_idx\` (\`status\`, \`createdAt\`)
    ) DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci`,
    // A points request's photos and videos (ADR 0054): the request owns them, then the grant (transactionId) once approved.
    `CREATE TABLE IF NOT EXISTS \`PointsRequestFile\` (
      \`id\` VARCHAR(36) NOT NULL,
      \`fileName\` VARCHAR(64) NOT NULL,
      \`requestId\` VARCHAR(36) NOT NULL,
      \`teacherId\` VARCHAR(36) NOT NULL,
      \`transactionId\` VARCHAR(36) NULL,
      \`kind\` ENUM('image','video','pdf') NOT NULL,
      \`mime\` VARCHAR(100) NOT NULL,
      \`size\` INT NOT NULL,
      \`name\` VARCHAR(120) NOT NULL,
      \`position\` INT NOT NULL,
      \`createdAt\` DATETIME(3) NOT NULL,
      \`goneAt\` DATETIME(3) NULL,
      \`leaverSeenAt\` DATETIME(3) NULL,
      \`removedByUserId\` VARCHAR(36) NULL,
      \`removedByName\` VARCHAR(191) NULL,
      PRIMARY KEY (\`id\`),
      INDEX \`PointsRequestFile_request_idx\` (\`requestId\`),
      INDEX \`PointsRequestFile_transaction_idx\` (\`transactionId\`),
      INDEX \`PointsRequestFile_teacher_idx\` (\`teacherId\`, \`transactionId\`),
      INDEX \`PointsRequestFile_gone_idx\` (\`goneAt\`)
    ) DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci`,
    // Personal tasks (personal-tasks.md, ADR 0033): a staff member's own plans on their timetable — a weekday and a time,
    // every week, inside their working hours. Never read by the planner.
    `CREATE TABLE IF NOT EXISTS \`PersonalTask\` (
      \`id\` VARCHAR(36) NOT NULL,
      \`teacherId\` VARCHAR(36) NOT NULL,
      \`title\` VARCHAR(80) NOT NULL,
      \`dayOfWeek\` INT NOT NULL,
      \`startMinute\` INT NOT NULL,
      \`durationMinutes\` INT NOT NULL,
      \`createdAt\` DATETIME(3) NOT NULL,
      \`updatedAt\` DATETIME(3) NOT NULL,
      PRIMARY KEY (\`id\`),
      INDEX \`PersonalTask_teacher_idx\` (\`teacherId\`, \`dayOfWeek\`)
    ) DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci`,
    // Shadowing (operations-planner.md §14, ADR 0079): who sees whose published lessons on their Timetable. One row per
    // pair, no dates, no foreign keys (staff rows are never deleted; ids are checked on write).
    `CREATE TABLE IF NOT EXISTS \`StaffShadow\` (
      \`id\` VARCHAR(36) NOT NULL,
      \`teacherId\` VARCHAR(36) NOT NULL,
      \`shadowedTeacherId\` VARCHAR(36) NOT NULL,
      \`createdAt\` DATETIME(3) NOT NULL,
      \`createdByUserId\` VARCHAR(36) NULL,
      \`createdByName\` VARCHAR(191) NULL,
      PRIMARY KEY (\`id\`),
      UNIQUE INDEX \`StaffShadow_pair_key\` (\`teacherId\`, \`shadowedTeacherId\`),
      INDEX \`StaffShadow_shadowed_idx\` (\`shadowedTeacherId\`)
    ) DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci`,
    // Medical claims (medical-claims.md, ADR 0059): claims in whole sen, their receipts, a person's own limit, and the
    // append-only history (no foreign key to the claim, so it outlives a deleted one).
    `CREATE TABLE IF NOT EXISTS \`MedicalClaim\` (
      \`id\` VARCHAR(36) NOT NULL,
      \`teacherId\` VARCHAR(36) NOT NULL,
      \`visitDate\` DATE NOT NULL,
      \`clinic\` VARCHAR(120) NOT NULL,
      \`amountSen\` INT NOT NULL,
      \`approvedSen\` INT NOT NULL,
      \`note\` VARCHAR(500) NOT NULL DEFAULT '',
      \`paidOn\` DATE NULL,
      \`paidReference\` VARCHAR(60) NULL,
      \`paidAt\` DATETIME(3) NULL,
      \`paidByUserId\` VARCHAR(36) NULL,
      \`paidByName\` VARCHAR(191) NULL,
      \`recordedAt\` DATETIME(3) NOT NULL,
      \`recordedByUserId\` VARCHAR(36) NOT NULL,
      \`recordedByName\` VARCHAR(191) NOT NULL,
      \`updatedAt\` DATETIME(3) NOT NULL,
      \`version\` INT NOT NULL DEFAULT 1,
      \`createKey\` VARCHAR(64) NULL,
      PRIMARY KEY (\`id\`),
      UNIQUE INDEX \`MedicalClaim_createKey_key\` (\`createKey\`),
      INDEX \`MedicalClaim_teacher_visit_idx\` (\`teacherId\`, \`visitDate\`)
    ) DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci`,
    `CREATE TABLE IF NOT EXISTS \`MedicalClaimFile\` (
      \`id\` VARCHAR(36) NOT NULL,
      \`fileName\` VARCHAR(64) NOT NULL,
      \`claimId\` VARCHAR(36) NOT NULL,
      \`kind\` ENUM('image','pdf') NOT NULL,
      \`mime\` VARCHAR(100) NOT NULL,
      \`size\` INT NOT NULL,
      \`name\` VARCHAR(120) NOT NULL,
      \`position\` INT NOT NULL,
      \`createdAt\` DATETIME(3) NOT NULL,
      PRIMARY KEY (\`id\`),
      INDEX \`MedicalClaimFile_claim_idx\` (\`claimId\`)
    ) DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci`,
    `CREATE TABLE IF NOT EXISTS \`MedicalClaimLimit\` (
      \`teacherId\` VARCHAR(36) NOT NULL,
      \`amountSen\` INT NOT NULL,
      \`updatedAt\` DATETIME(3) NOT NULL,
      PRIMARY KEY (\`teacherId\`)
    ) DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci`,
    `CREATE TABLE IF NOT EXISTS \`MedicalClaimHistory\` (
      \`id\` VARCHAR(36) NOT NULL,
      \`kind\` ENUM('RECORDED','EDITED','PAID','NOT_PAID','DELETED','SCHOOL_LIMIT','OWN_LIMIT') NOT NULL,
      \`teacherId\` VARCHAR(36) NULL,
      \`claimId\` VARCHAR(36) NULL,
      \`before\` JSON NULL,
      \`after\` JSON NULL,
      \`reason\` VARCHAR(500) NULL,
      \`byUserId\` VARCHAR(36) NOT NULL,
      \`byName\` VARCHAR(191) NOT NULL,
      \`at\` DATETIME(3) NOT NULL,
      PRIMARY KEY (\`id\`),
      INDEX \`MedicalClaimHistory_claim_idx\` (\`claimId\`),
      INDEX \`MedicalClaimHistory_teacher_idx\` (\`teacherId\`)
    ) DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci`,
    // Pay incentives: HR's record of required training done per semester, and each person's qualification tier.
    `CREATE TABLE IF NOT EXISTS \`TrainingCompletion\` (
      \`teacherId\` VARCHAR(36) NOT NULL,
      \`courseId\` VARCHAR(36) NOT NULL,
      \`semester\` VARCHAR(7) NOT NULL,
      \`recordedBy\` VARCHAR(36) NOT NULL,
      \`recordedAt\` DATETIME(3) NOT NULL,
      PRIMARY KEY (\`teacherId\`, \`courseId\`, \`semester\`),
      INDEX \`TrainingCompletion_teacher_semester_idx\` (\`teacherId\`, \`semester\`)
    ) DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci`,
    `CREATE TABLE IF NOT EXISTS \`TeacherQualificationTier\` (
      \`teacherId\` VARCHAR(36) NOT NULL,
      \`tierId\` VARCHAR(36) NOT NULL,
      \`updatedBy\` VARCHAR(36) NOT NULL,
      \`updatedAt\` DATETIME(3) NOT NULL,
      PRIMARY KEY (\`teacherId\`)
    ) DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci`,
    // External training (ADR 0095 §3): a person's proofs that they attended a course, their files, and every step's history.
    `CREATE TABLE IF NOT EXISTS \`TrainingProof\` (
      \`id\` VARCHAR(36) NOT NULL, \`teacherId\` VARCHAR(36) NOT NULL, \`courseId\` VARCHAR(36) NOT NULL,
      \`semester\` VARCHAR(7) NOT NULL, \`attendedOn\` DATE NOT NULL, \`note\` VARCHAR(500) NULL,
      \`status\` ENUM('WAITING','APPROVED','REJECTED') NOT NULL DEFAULT 'WAITING', \`reason\` VARCHAR(500) NULL,
      \`sentAt\` DATETIME(3) NOT NULL, \`decidedByUserId\` VARCHAR(36) NULL, \`decidedByName\` VARCHAR(191) NULL,
      \`decidedAt\` DATETIME(3) NULL, \`decidedByTick\` TINYINT(1) NOT NULL DEFAULT 0,
      PRIMARY KEY (\`id\`), INDEX \`TrainingProof_teacher_course_idx\` (\`teacherId\`, \`courseId\`), INDEX \`TrainingProof_status_idx\` (\`status\`)
    ) DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci`,
    `CREATE TABLE IF NOT EXISTS \`TrainingProofFile\` (
      \`id\` VARCHAR(36) NOT NULL, \`fileName\` VARCHAR(64) NOT NULL, \`proofId\` VARCHAR(36) NOT NULL, \`teacherId\` VARCHAR(36) NOT NULL,
      \`kind\` ENUM('image','pdf') NOT NULL, \`mime\` VARCHAR(100) NOT NULL, \`size\` INT NOT NULL, \`name\` VARCHAR(120) NOT NULL,
      \`position\` INT NOT NULL, \`createdAt\` DATETIME(3) NOT NULL,
      PRIMARY KEY (\`id\`), INDEX \`TrainingProofFile_proof_idx\` (\`proofId\`)
    ) DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci`,
    `CREATE TABLE IF NOT EXISTS \`TrainingHistory\` (
      \`id\` VARCHAR(36) NOT NULL, \`teacherId\` VARCHAR(36) NOT NULL, \`courseId\` VARCHAR(36) NOT NULL, \`semester\` VARCHAR(7) NOT NULL,
      \`action\` ENUM('TICKED','UNTICKED','PROOF_SENT','PROOF_WITHDRAWN','PROOF_APPROVED','PROOF_REJECTED') NOT NULL,
      \`proofId\` VARCHAR(36) NULL, \`reason\` VARCHAR(500) NULL, \`byUserId\` VARCHAR(36) NOT NULL, \`byName\` VARCHAR(191) NOT NULL,
      \`at\` DATETIME(3) NOT NULL,
      PRIMARY KEY (\`id\`), INDEX \`TrainingHistory_teacher_at_idx\` (\`teacherId\`, \`at\`)
    ) DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci`,
  ];

  const addColumns = [
    // Planner by branch: teachers work at branches; blocks and saved timetables belong to one.
    `ALTER TABLE \`Teacher\` ADD COLUMN \`branchIds\` JSON NULL`,
    `ALTER TABLE \`ScheduleBlock\` ADD COLUMN \`branchId\` VARCHAR(36) NULL`,
    `ALTER TABLE \`ScheduleBlock\` ADD COLUMN \`isLocked\` TINYINT(1) NOT NULL DEFAULT 0`,
    `ALTER TABLE \`SavedTimetable\` ADD COLUMN \`status\` VARCHAR(16) NOT NULL DEFAULT 'draft'`,
    `ALTER TABLE \`SavedTimetable\` ADD COLUMN \`publishedAt\` DATETIME(3) NULL`,
    `ALTER TABLE \`SavedTimetable\` ADD COLUMN \`publishAt\` DATETIME(3) NULL`,
    `ALTER TABLE \`PlannerTask\` ADD COLUMN \`timesPerWeek\` INT NULL`,
    `ALTER TABLE \`PlannerTask\` ADD COLUMN \`daysOfWeek\` JSON NULL`,
    `ALTER TABLE \`PlannerTask\` ADD COLUMN \`requiredForAll\` TINYINT(1) NOT NULL DEFAULT 0`,
    `ALTER TABLE \`PlannerTask\` ADD COLUMN \`usesWorkTime\` TINYINT(1) NOT NULL DEFAULT 1`,
    `ALTER TABLE \`PlannerTask\` ADD COLUMN \`autoPlanned\` TINYINT(1) NOT NULL DEFAULT 1`,
    `ALTER TABLE \`PlannerTask\` ADD COLUMN \`timesPerDay\` INT NULL`,
    `ALTER TABLE \`Subject\` ADD COLUMN \`maxPerDay\` INT NULL`,
    // Each class's preferred days for a subject (FB-121, ADR 0048): none at first.
    `ALTER TABLE \`Subject\` ADD COLUMN \`classPreferredDays\` JSON NULL`,
    `ALTER TABLE \`PlannerTask\` ADD COLUMN \`icon\` VARCHAR(32) NULL`,
    `ALTER TABLE \`PlannerTask\` ADD COLUMN \`timeWindows\` JSON NULL`,
    `ALTER TABLE \`PlannerTask\` ADD COLUMN \`maxAtOnce\` INT NULL`,
    // Task categories (FB-16): filled and made NOT NULL by the task-categories step after this list.
    // Collation stated (as on PlannerTaskCategory.id) so the join never meets "Illegal mix of collations" (ADR 0017).
    `ALTER TABLE \`PlannerTask\` ADD COLUMN \`categoryId\` VARCHAR(36) CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci NULL`,
    `ALTER TABLE \`PlannerTask\` ADD INDEX \`PlannerTask_categoryId_idx\` (\`categoryId\`)`,
    // Notice categories (ADR 0020): a database that already has StaffNotice gets the column; the index keeps a delete-and-move from locking the table.
    `ALTER TABLE \`StaffNotice\` ADD COLUMN \`categoryId\` VARCHAR(36) CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci NULL`,
    `ALTER TABLE \`StaffNotice\` ADD INDEX \`StaffNotice_categoryId_idx\` (\`categoryId\`)`,
    `ALTER TABLE \`ScheduleBlock\` ADD INDEX \`ScheduleBlock_weekDate_branchId_idx\` (\`weekDate\`, \`branchId\`)`,
    // The Leaderboard sums one month of grants per person: an index range read, not a scan of the whole ledger (ADR 0037).
    `ALTER TABLE \`PointsTransaction\` ADD INDEX \`PointsTransaction_kind_date_idx\` (\`kind\`, \`date\`, \`teacherId\`, \`delta\`)`,
    // A cancelled or delivered reward keeps who did it and when (BR-PTS-14, 25); HR's list reads by status (B11).
    `ALTER TABLE \`RewardRedemption\` ADD COLUMN \`cancelReason\` VARCHAR(500) NULL`,
    `ALTER TABLE \`RewardRedemption\` ADD COLUMN \`cancelledAt\` DATETIME(3) NULL`,
    `ALTER TABLE \`RewardRedemption\` ADD COLUMN \`cancelledByName\` VARCHAR(191) NULL`,
    `ALTER TABLE \`RewardRedemption\` ADD COLUMN \`cancelledByUserId\` VARCHAR(36) NULL`,
    `ALTER TABLE \`RewardRedemption\` ADD COLUMN \`deliveredAt\` DATETIME(3) NULL`,
    `ALTER TABLE \`RewardRedemption\` ADD COLUMN \`deliveredByName\` VARCHAR(191) NULL`,
    `ALTER TABLE \`RewardRedemption\` ADD COLUMN \`deliveredByUserId\` VARCHAR(36) NULL`,
    // Who wrote each history row, by name (B8) — HR's history shows it, never the email.
    `ALTER TABLE \`PointsTransaction\` ADD COLUMN \`createdByName\` VARCHAR(191) NULL AFTER \`createdBy\``,
    // A reward's RM value, and the value copied onto each redemption (BR-PTS-15, 26) — HR's only, never sent to staff.
    `ALTER TABLE \`PointsRewardItem\` ADD COLUMN \`rmValue\` DECIMAL(10,2) NULL AFTER \`cost\``,
    `ALTER TABLE \`RewardRedemption\` ADD COLUMN \`rmValue\` DECIMAL(10,2) NULL AFTER \`pointsSpent\``,
    `ALTER TABLE \`RewardRedemption\` ADD INDEX \`RewardRedemption_status_idx\` (\`status\`, \`redeemedDate\`)`,
    `ALTER TABLE \`SavedTimetable\` ADD COLUMN \`branchId\` VARCHAR(36) NULL`,
    // Classes and subjects belong to a branch (Settings → Company → Branches).
    `ALTER TABLE \`Classroom\` ADD COLUMN \`branchId\` VARCHAR(36) NULL`,
    `ALTER TABLE \`Subject\` ADD COLUMN \`branchId\` VARCHAR(36) NULL`,
    // ProfitSharePublication — publishing a month freezes its annual-bonus contribution too.
    `ALTER TABLE \`ProfitSharePublication\` ADD COLUMN \`annualBonusAmount\` DECIMAL(12,2) NULL AFTER \`poolAmount\``,
    // ProfitSharePublication — the suggestion shown when it was published, beside what Finance chose (ADR 0069). Each after
    // the one before, so a database missing all three gets them in this order.
    `ALTER TABLE \`ProfitSharePublication\` ADD COLUMN \`suggestedHit\` TINYINT(1) NULL AFTER \`hit\``,
    `ALTER TABLE \`ProfitSharePublication\` ADD COLUMN \`suggestedPoolAmount\` DECIMAL(12,2) NULL AFTER \`suggestedHit\``,
    `ALTER TABLE \`ProfitSharePublication\` ADD COLUMN \`suggestedAnnualBonusAmount\` DECIMAL(12,2) NULL AFTER \`suggestedPoolAmount\``,
    // User — their own profile photo (StoredImage id). Must come BEFORE displayName, which is placed after it
    // (on a database that had neither, the other order failed: "Unknown column 'photoImageId'").
    `ALTER TABLE \`User\` ADD COLUMN \`photoImageId\` VARCHAR(36) NULL AFTER \`authRoleId\``,
    // User — the name the app shows them by (null = their full name).
    `ALTER TABLE \`User\` ADD COLUMN \`displayName\` VARCHAR(60) NULL AFTER \`photoImageId\``,
    // School news by posting time (ADR 0075): the board, Past notices and the badge each read a postedAt range.
    `ALTER TABLE \`SchoolNews\` ADD INDEX \`SchoolNews_postedAt_idx\` (\`postedAt\`)`,
    // SopStep — an optional photo per How-To Guide step (StoredImage id).
    `ALTER TABLE \`SopStep\` ADD COLUMN \`imageId\` VARCHAR(36) NULL AFTER \`linkedTemplateId\``,
    // SopTemplate — the AI-drawn poster, the guide version it was drawn from, and a new one awaiting review.
    `ALTER TABLE \`SopTemplate\` ADD COLUMN \`posterImageId\` VARCHAR(36) NULL AFTER \`icon\``,
    `ALTER TABLE \`SopTemplate\` ADD COLUMN \`posterVersion\` INT NULL AFTER \`posterImageId\``,
    `ALTER TABLE \`SopTemplate\` ADD COLUMN \`posterMadeAt\` DATETIME(3) NULL AFTER \`posterVersion\``,
    `ALTER TABLE \`SopTemplate\` ADD COLUMN \`posterDraftImageId\` VARCHAR(36) NULL AFTER \`posterMadeAt\``,
    // PurchaseRequest — photos the requester attached.
    `ALTER TABLE \`PurchaseRequest\` ADD COLUMN \`photos\` JSON NULL AFTER \`link\``,
    // OperatingCost — the P&L import that filled this amount (null = typed in).
    `ALTER TABLE \`OperatingCost\` ADD COLUMN \`importId\` VARCHAR(36) NULL AFTER \`includeInOperatingCostSum\``,
    // BugReport — a short title above the description.
    `ALTER TABLE \`BugReport\` ADD COLUMN \`title\` VARCHAR(120) NULL AFTER \`id\``,
    // SopTemplateRevision — why a teacher wants to improve a guide (step 1 of "Suggest an improvement").
    `ALTER TABLE \`SopTemplateRevision\` ADD COLUMN \`improvementReasonsJson\` JSON NULL AFTER \`stepsJson\``,
    // SopTemplateRevision — a send-back's comments on individual steps.
    // SopTemplateRevision — when a supervisor started trying a suggestion in practice, and who.
    `ALTER TABLE \`SopTemplateRevision\` ADD COLUMN \`trialStartedAt\` DATETIME(3) NULL AFTER \`status\``,
    `ALTER TABLE \`SopTemplateRevision\` ADD COLUMN \`trialStartedByName\` VARCHAR(191) NULL AFTER \`trialStartedAt\``,
    `ALTER TABLE \`SopTemplateRevision\` ADD COLUMN \`reviewCommentsJson\` JSON NULL AFTER \`reviewNote\``,
    // Rating scales and scoring forms can be made inactive (kept, but not offered when picking).
    `ALTER TABLE \`AppraisalRatingScale\` ADD COLUMN \`isActive\` TINYINT(1) NOT NULL DEFAULT 1 AFTER \`isDefault\``,
    `ALTER TABLE \`AppraisalScoringForm\` ADD COLUMN \`isActive\` TINYINT(1) NOT NULL DEFAULT 1`,
    // TeacherAppraisal — a month's score written by an appraisal done with a form.
    `ALTER TABLE \`TeacherAppraisal\` ADD COLUMN \`engineAppraisalId\` VARCHAR(36) NULL AFTER \`evaluatedBy\``,
    // AppraisalScoringForm — optional: which positions it's meant for.
    `ALTER TABLE \`AppraisalScoringForm\` ADD COLUMN \`positionIds\` JSON NULL AFTER \`sections\``,
    // Department — organisational structure: its head position (the one that reports outside it).
    `ALTER TABLE \`Department\` ADD COLUMN \`headPositionId\` VARCHAR(10) NULL AFTER \`hasCareerPath\``,
    // Department — a management department: the one other departments' heads report into.
    `ALTER TABLE \`Department\` ADD COLUMN \`isManagement\` TINYINT(1) NOT NULL DEFAULT 0 AFTER \`headPositionId\``,
    // Position — total pay range: basic plus allowances and incentives (null = not set).
    `ALTER TABLE \`Position\` ADD COLUMN \`payRangeMin\` FLOAT NULL AFTER \`basicSalary\``,
    `ALTER TABLE \`Position\` ADD COLUMN \`payRangeMax\` FLOAT NULL AFTER \`payRangeMin\``,
    // Practice observations — how steps are marked (copied when assigned), and each step's level.
    `ALTER TABLE \`SopObservation\` ADD COLUMN \`marking\` JSON NULL AFTER \`notes\``,
    `ALTER TABLE \`SopObservationStepResult\` ADD COLUMN \`level\` INT NULL AFTER \`passed\``,
    // Position — organisational structure: the position it reports to (null = top of its line).
    `ALTER TABLE \`Position\` ADD COLUMN \`reportsToPositionId\` VARCHAR(10) NULL AFTER \`authRoleId\``,
    // AppraisalScoringForm — made from SOPs: which ones (null = built by hand).
    `ALTER TABLE \`AppraisalScoringForm\` ADD COLUMN \`sopTemplateIds\` JSON NULL AFTER \`positionIds\``,
    // AppraisalScore — a score for one point of a criterion (null = the criterion itself).
    `ALTER TABLE \`AppraisalScore\` ADD COLUMN \`pointId\` VARCHAR(36) NULL AFTER \`criterionId\``,
    // Appraisal — the period it covers: a month, quarter or year (from its schedule; null = month).
    `ALTER TABLE \`Appraisal\` ADD COLUMN \`periodType\` VARCHAR(10) NULL AFTER \`periodMonth\``,
    // AppraisalCriterionPoint — each point scored its own way (null = the criterion's way).
    `ALTER TABLE \`AppraisalCriterionPoint\` ADD COLUMN \`inputType\` ENUM('RATING','PERCENT','YES_NO','NUMBER') NULL AFTER \`name\``,
    `ALTER TABLE \`AppraisalCriterionPoint\` ADD COLUMN \`scaleConfig\` JSON NULL AFTER \`inputType\``,
    // Teacher — who they report to (appraisal "own team" scope).
    `ALTER TABLE \`Teacher\` ADD COLUMN \`reportsToTeacherId\` VARCHAR(36) NULL`,
    // PurchaseRequest — who buys it: the supervisor, or the requester themselves.
    `ALTER TABLE \`PurchaseRequest\` ADD COLUMN \`buyer\` ENUM('SUPERVISOR','SELF') NOT NULL DEFAULT 'SUPERVISOR' AFTER \`status\``,
    // PurchaseRequest — the supervisor's note on an item.
    `ALTER TABLE \`PurchaseRequest\` ADD COLUMN \`supervisorNote\` VARCHAR(500) NULL AFTER \`declineReason\``,
    `ALTER TABLE \`PurchaseRequest\` ADD COLUMN \`supervisorNoteByName\` VARCHAR(191) NULL AFTER \`supervisorNote\``,
    // FacilityIssue — photos / videos attached to a report.
    `ALTER TABLE \`FacilityIssue\` ADD COLUMN \`attachments\` JSON NULL AFTER \`statusNote\``,
    // Teacher — HR → Onboarding. Existing staff default to completed (1);
    // new staff get 0 from staffRecord.service.
    `ALTER TABLE \`Teacher\` ADD COLUMN \`onboardingProgress\` JSON NULL`,
    `ALTER TABLE \`Teacher\` ADD COLUMN \`onboardingCompleted\` TINYINT(1) NOT NULL DEFAULT 1`,
    `ALTER TABLE \`Teacher\` ADD COLUMN \`selfOnboardingProgress\` JSON NULL`,
    // User — activity shown on Settings → Team Members
    `ALTER TABLE \`User\` ADD COLUMN \`lastLoginAt\` DATETIME(3) NULL`,
    `ALTER TABLE \`User\` ADD COLUMN \`lastSeenAt\` DATETIME(3) NULL`,
    // Teacher — planner fields
    `ALTER TABLE \`Teacher\` ADD COLUMN \`allowedSubjectIds\` JSON NULL`,
    `ALTER TABLE \`Teacher\` ADD COLUMN \`allowedClassroomIds\` JSON NULL`,
    `ALTER TABLE \`Teacher\` ADD COLUMN \`workStartMinute\` INT NULL`,
    `ALTER TABLE \`Teacher\` ADD COLUMN \`workEndMinute\` INT NULL`,
    `ALTER TABLE \`Teacher\` ADD COLUMN \`workDays\` JSON NULL`,
    `ALTER TABLE \`Teacher\` ADD COLUMN \`lunchBreakMinutes\` INT NULL`,
    // Teacher — salary fields
    `ALTER TABLE \`Teacher\` ADD COLUMN \`positionId\` VARCHAR(10) NULL`,
    `ALTER TABLE \`Teacher\` ADD COLUMN \`level\` INT NULL DEFAULT 0`,
    `ALTER TABLE \`Teacher\` ADD COLUMN \`isFixedSalary\` TINYINT(1) NOT NULL DEFAULT 0`,
    `ALTER TABLE \`Teacher\` ADD COLUMN \`fixedSalaryAmount\` FLOAT NULL`,
    `ALTER TABLE \`Teacher\` ADD COLUMN \`salaryType\` VARCHAR(20) NULL DEFAULT 'formula'`,
    `ALTER TABLE \`Teacher\` ADD COLUMN \`hourlyRate\` FLOAT NULL`,
    // Teacher — HR / profit-share fields
    `ALTER TABLE \`Teacher\` ADD COLUMN \`excludeFromProfitShare\` TINYINT(1) NOT NULL DEFAULT 0`,
    // Excludes the teacher's salary + employer contributions from the Staff
    // Cost total used for Finance profit/margin — separate from
    // excludeFromProfitShare, which only affects the profit-share pool.
    `ALTER TABLE \`Teacher\` ADD COLUMN \`excludeFromStaffCost\` TINYINT(1) NOT NULL DEFAULT 0`,
    `ALTER TABLE \`Teacher\` ADD COLUMN \`overrideProfitShareWeight\` TINYINT(1) NOT NULL DEFAULT 0`,
    `ALTER TABLE \`Teacher\` ADD COLUMN \`customProfitShareWeight\` FLOAT NULL`,
    `ALTER TABLE \`Teacher\` ADD COLUMN \`phone\` VARCHAR(50) NULL`,
    // Date of birth — optional, used to flag birthdays falling in the
    // current month on the Staff list. Nothing back-fills this for
    // existing teachers; it stays NULL until an admin fills it in.
    `ALTER TABLE \`Teacher\` ADD COLUMN \`dob\` DATETIME(3) NULL`,
    `ALTER TABLE \`Teacher\` ADD COLUMN \`employmentType\` VARCHAR(20) NULL DEFAULT 'full-time'`,
    `ALTER TABLE \`Teacher\` ADD COLUMN \`resignedAt\` DATETIME(3) NULL`,
    // Confirmation date — the end of probation (staff-records.md BR-STAFF-19). Optional; nothing back-fills it.
    `ALTER TABLE \`Teacher\` ADD COLUMN \`confirmedAt\` DATETIME(3) NULL`,
    // OperatingCostCategoryGroup
    `ALTER TABLE \`OperatingCostCategoryGroup\` ADD COLUMN \`isProtected\` TINYINT(1) NOT NULL DEFAULT 0`,
    `ALTER TABLE \`Teacher\` ADD COLUMN \`hasEpf\` TINYINT(1) NOT NULL DEFAULT 1`,
    `ALTER TABLE \`Teacher\` ADD COLUMN \`hasSocso\` TINYINT(1) NOT NULL DEFAULT 1`,
    `ALTER TABLE \`Teacher\` ADD COLUMN \`hasEis\` TINYINT(1) NOT NULL DEFAULT 1`,
    // Lead — explicit analytics columns (source of truth for classifiers)
    `ALTER TABLE \`Lead\` ADD COLUMN \`isQualified\` TINYINT(1) NOT NULL DEFAULT 1`,
    `ALTER TABLE \`Lead\` ADD COLUMN \`visitOutcome\` ENUM('ATTENDED','NO_SHOW') DEFAULT NULL`,
    // Lead — promo code entered on the public enquiry form
    `ALTER TABLE \`Lead\` ADD COLUMN \`promoCode\` VARCHAR(50) NULL`,
    // Career progression columns
    `ALTER TABLE \`Position\` ADD COLUMN \`inCareerProgression\` TINYINT(1) NOT NULL DEFAULT 1`,
    `ALTER TABLE \`Position\` ADD COLUMN \`badgeUrl\` VARCHAR(500) NULL`,
    `ALTER TABLE \`Position\` ADD COLUMN \`starColor\` VARCHAR(20) NULL`,
    `ALTER TABLE \`CareerMission\` ADD COLUMN \`whyItMatters\` TEXT`,
    `ALTER TABLE \`CareerMission\` ADD COLUMN \`highPriority\` TINYINT(1) NOT NULL DEFAULT 0`,
    // SopStep — optional link to another SOP document from a specific step
    `ALTER TABLE \`SopStep\` ADD COLUMN \`linkedTemplateId\` VARCHAR(36) NULL`,
    // SopTemplate — optional external video link (YouTube/Vimeo/Drive/etc.)
    `ALTER TABLE \`SopTemplate\` ADD COLUMN \`videoUrl\` VARCHAR(500) NULL`,
    `ALTER TABLE \`SopTemplate\` ADD COLUMN \`currentVersion\` INT NOT NULL DEFAULT 1`,
    `ALTER TABLE \`SopTemplate\` ADD COLUMN \`icon\` VARCHAR(50) NOT NULL DEFAULT 'faClipboardCheck'`,
    `ALTER TABLE \`SopObservation\` ADD COLUMN \`trainerId\` VARCHAR(36) NULL`,
    `ALTER TABLE \`SopTemplateRevision\` ADD COLUMN \`icon\` VARCHAR(50) NULL`,
    // Candidate — columns added AFTER the initial CREATE TABLE. CREATE TABLE
    // IF NOT EXISTS is a no-op if the table is already there, so any DB that
    // ran an earlier version of this branch is missing these. Each ADD is
    // idempotent via the ER_DUP_FIELDNAME catch below.
    `ALTER TABLE \`Candidate\` ADD COLUMN \`commuteTime\` ENUM('UNDER_15','MIN_15_30','MIN_30_45','MIN_45_60','OVER_60','WILL_MOVE') NULL`,
    `ALTER TABLE \`Candidate\` ADD COLUMN \`desiredPosition\` VARCHAR(191) NULL`,
    `ALTER TABLE \`Candidate\` ADD COLUMN \`preferredStartDate\` DATETIME(3) NULL`,
    `ALTER TABLE \`Candidate\` ADD COLUMN \`experienceRange\` VARCHAR(191) NULL`,
    `ALTER TABLE \`Candidate\` ADD COLUMN \`qualificationOther\` VARCHAR(191) NULL`,
    `ALTER TABLE \`Candidate\` ADD COLUMN \`resumePath\` VARCHAR(500) NULL`,
    `ALTER TABLE \`Candidate\` ADD COLUMN \`resumeOriginalName\` VARCHAR(255) NULL`,
    `ALTER TABLE \`Candidate\` ADD COLUMN \`careerGoals\` TEXT NULL`,
    `ALTER TABLE \`Candidate\` ADD COLUMN \`whyKindergartenTeacher\` TEXT NULL`,
    `ALTER TABLE \`Candidate\` ADD COLUMN \`salaryJustification\` TEXT NULL`,
    `ALTER TABLE \`Candidate\` ADD COLUMN \`isShortlisted\` TINYINT(1) NOT NULL DEFAULT 0`,
    // Google Calendar bookkeeping — added later; older test/prod DBs
    // don't have them so INSERT/SELECT would fail without these.
    `ALTER TABLE \`Candidate\` ADD COLUMN \`interviewEventId\` VARCHAR(191) NULL`,
    `ALTER TABLE \`Candidate\` ADD COLUMN \`interviewEventLink\` TEXT NULL`,
    `ALTER TABLE \`Candidate\` ADD COLUMN \`interviewCalendarId\` VARCHAR(191) NULL`,
    // Admin's private notes — separate from the candidate-visible
    // `notes` field. Also missed the initial CREATE TABLE.
    `ALTER TABLE \`Candidate\` ADD COLUMN \`adminNotes\` TEXT NULL`,
    // Which channel the application arrived through
    // (apply_form / google_form / null-legacy).
    `ALTER TABLE \`Candidate\` ADD COLUMN \`submissionSource\` VARCHAR(32) NULL`,
    // Marketing attribution — utm_source from the apply URL query.
    `ALTER TABLE \`Candidate\` ADD COLUMN \`utmSource\` VARCHAR(191) NULL`,
    // External resume URL — populated by the Google Form / Apps Script
    // bridge because Drive-hosted resumes can't live in resumePath.
    `ALTER TABLE \`Candidate\` ADD COLUMN \`resumeUrl\` TEXT NULL`,
    // Upper bound of the salary ask — set by the import path when the
    // applicant answered with a range like "RM 2,500 – RM 2,800".
    `ALTER TABLE \`Candidate\` ADD COLUMN \`expectedSalaryMax\` FLOAT NULL`,
    // Mission target — teacher-pinned focus flag for the Career page's
    // "Current Targets" list. Independent of status.
    `ALTER TABLE \`TeacherMissionProgress\` ADD COLUMN \`isTargeted\` TINYINT(1) NOT NULL DEFAULT 0`,
    // RFID + attendance — added later, top up older databases.
    `ALTER TABLE \`Student\` ADD COLUMN \`rfid\` VARCHAR(50) NULL`,
    `ALTER TABLE \`Student\` ADD UNIQUE KEY \`Student_rfid_uq\` (\`rfid\`)`,
    // AllowanceType — admin-configurable icon and guarantee status.
    // Drives the Compensation page's per-card icon + status badge.
    `ALTER TABLE \`AllowanceType\` ADD COLUMN \`icon\` VARCHAR(50) NOT NULL DEFAULT 'gift'`,
    `ALTER TABLE \`AllowanceType\` ADD COLUMN \`isGuaranteed\` TINYINT(1) NOT NULL DEFAULT 1`,
    // Hierarchy — parent allowance type (null = top-level). Used to
    // group sub-types like Training Completion under Other Allowance.
    `ALTER TABLE \`AllowanceType\` ADD COLUMN \`parentId\` VARCHAR(36) NULL`,
    // Position description — free-form text shown on the position edit
    // page and on the teacher-facing career journey to explain what the
    // rank represents.
    `ALTER TABLE \`Position\` ADD COLUMN \`description\` TEXT NULL`,
    // Position role focus — short headline (e.g. "Overall School
    // Management") that captures the rank's main responsibility.
    // Shown bolded above the description on the teacher career page.
    `ALTER TABLE \`Position\` ADD COLUMN \`roleFocus\` VARCHAR(191) NULL`,
    // Department — which department this position belongs to (e.g.
    // Academic, Admin). Backfilled to 'ACADEMIC' below for existing rows.
    `ALTER TABLE \`Position\` ADD COLUMN \`departmentId\` VARCHAR(20) NULL`,
    // Whether this department has a career progression ladder at all.
    // Defaults true so existing departments (Academic) keep working as-is.
    `ALTER TABLE \`Department\` ADD COLUMN \`hasCareerPath\` TINYINT(1) NOT NULL DEFAULT 1`,
    // Whether this category's entries count toward the monthly operating
    // cost total used for the Expense Ratio Target / profit-share
    // eligibility. Defaults true so existing categories keep working as-is.
    `ALTER TABLE \`OperatingCostCategory\` ADD COLUMN \`includeInOperatingCostSum\` TINYINT(1) NOT NULL DEFAULT 1`,
    // Group-level override for the same flag — off cascades to every
    // category under the group (see computeMonthlyOperatingCost).
    `ALTER TABLE \`OperatingCostCategoryGroup\` ADD COLUMN \`includeInOperatingCostSum\` TINYINT(1) NOT NULL DEFAULT 1`,
    // Entry-level override — excludes one specific (category, month) row
    // from the sum without touching the category/group flag.
    `ALTER TABLE \`OperatingCost\` ADD COLUMN \`includeInOperatingCostSum\` TINYINT(1) NOT NULL DEFAULT 1`,
    // Links a login identity to its HR/career profile — without this
    // there's no way to resolve "who is this person" beyond their bare
    // User.role. Nullable (an admin-only login may have no Teacher
    // profile) and unique (one Teacher can't be claimed by two Users).
    `ALTER TABLE \`User\` ADD COLUMN \`teacherId\` VARCHAR(36) NULL`,
    `ALTER TABLE \`User\` ADD UNIQUE KEY \`User_teacherId_uq\` (\`teacherId\`)`,
    // Direct AuthRole grant for a User — see the matching comment on the
    // Drizzle schema. Not unique: more than one User can share an
    // AuthRole directly, same as Position can.
    `ALTER TABLE \`User\` ADD COLUMN \`authRoleId\` VARCHAR(36) NULL`,
    // Which AuthRole this position's teachers get. Null fails closed (no
    // modules) until an admin explicitly assigns one — deliberately not
    // backfilled onto an "everything granted" default, which only fights
    // an admin who wants a Position to genuinely have no access.
    `ALTER TABLE \`Position\` ADD COLUMN \`authRoleId\` VARCHAR(36) NULL`,
    // Drives the "new grants" banner on the teacher's Rewards hub —
    // earned transactions newer than this are "new". Set via POST
    // /teachers/:teacherId/points/seen.
    `ALTER TABLE \`Teacher\` ADD COLUMN \`pointsLastSeenAt\` DATETIME(3) NULL`,
    `ALTER TABLE \`BugReport\` ADD COLUMN \`photoUrls\` JSON NULL`,
    // Year planning (school-events.md §15; ADR 0024): a month-only event, its stage, managers' notes, what it was copied from.
    `ALTER TABLE \`SchoolEvent\` ADD COLUMN \`monthOnly\` TINYINT(1) NOT NULL DEFAULT 0`,
    `ALTER TABLE \`SchoolEvent\` ADD COLUMN \`stageId\` VARCHAR(36) NULL`,
    `ALTER TABLE \`SchoolEvent\` ADD COLUMN \`notes\` TEXT NULL`,
    `ALTER TABLE \`SchoolEvent\` ADD COLUMN \`notesUpdatedAt\` DATETIME(3) NULL`,
    `ALTER TABLE \`SchoolEvent\` ADD COLUMN \`notesUpdatedByName\` VARCHAR(191) NULL`,
    `ALTER TABLE \`SchoolEvent\` ADD COLUMN \`copiedFromId\` VARCHAR(36) NULL`,
    // A stage's events, locked by stage (delete-and-move) — without it that write locks every event (ADR 0024).
    `ALTER TABLE \`SchoolEvent\` ADD INDEX \`SchoolEvent_stageId_idx\` (\`stageId\`)`,
    // Who published, scheduled or unpublished a timetable, and when (operations-planner.md BR-PLAN-59; ADR 0034) — the
    // last action only, the name kept as it was then.
    `ALTER TABLE \`SavedTimetable\` ADD COLUMN \`lastActionKind\` VARCHAR(16) NULL`,
    `ALTER TABLE \`SavedTimetable\` ADD COLUMN \`lastActionByUserId\` VARCHAR(36) NULL`,
    `ALTER TABLE \`SavedTimetable\` ADD COLUMN \`lastActionByName\` VARCHAR(191) NULL`,
    `ALTER TABLE \`SavedTimetable\` ADD COLUMN \`lastActionAt\` DATETIME(3) NULL`,
    // Staff to plan, per person (ADR 0041): switched off in the Planner. New staff are planned (0).
    `ALTER TABLE \`Teacher\` ADD COLUMN \`excludeFromPlanner\` TINYINT(1) NOT NULL DEFAULT 0`,
    // On the Leaderboard, per person (ADR 0042): added empty — NULL = not carried over yet — and made NOT NULL DEFAULT 1
    // by the carry-over below.
    `ALTER TABLE \`Teacher\` ADD COLUMN \`onLeaderboard\` TINYINT(1) NULL`,
    // The core values an earning rule is linked to, by id (ADR 0044).
    `ALTER TABLE \`PointsEarningRule\` ADD COLUMN \`coreValueIds\` JSON NULL`,
    // Staff may ask for a rule for a colleague (ADR 0045): off for every rule at first.
    `ALTER TABLE \`PointsEarningRule\` ADD COLUMN \`staffCanRequest\` TINYINT(1) NOT NULL DEFAULT 0`,
    // How often one person may ask for the same colleague under it each month; null = no limit (ADR 0049). 1 at first.
    `ALTER TABLE \`PointsEarningRule\` ADD COLUMN \`requestLimit\` INT NULL DEFAULT 1`,
    // Staff may ask for a rule for themselves, with its own limit (ADR 0055): off, and 1, for every rule at first.
    `ALTER TABLE \`PointsEarningRule\` ADD COLUMN \`staffCanRequestSelf\` TINYINT(1) NOT NULL DEFAULT 0`,
    `ALTER TABLE \`PointsEarningRule\` ADD COLUMN \`selfRequestLimit\` INT NULL DEFAULT 1`,
    // The most times one person may be given a rule in a Malaysian month; null = no limit, for every rule at first (ADR 0071).
    `ALTER TABLE \`PointsEarningRule\` ADD COLUMN \`receiveLimit\` INT NULL`,
    // What a grant keeps of its rule's core values, and who wrote it by account id (ADR 0044).
    `ALTER TABLE \`PointsTransaction\` ADD COLUMN \`createdByUserId\` VARCHAR(36) NULL AFTER \`createdByName\``,
    `ALTER TABLE \`PointsTransaction\` ADD COLUMN \`coreValues\` JSON NULL AFTER \`createdByUserId\``,
    // Who suggested a grant made from a colleague's request (ADR 0045).
    `ALTER TABLE \`PointsTransaction\` ADD COLUMN \`suggestedByUserId\` VARCHAR(36) NULL AFTER \`coreValues\``,
    `ALTER TABLE \`PointsTransaction\` ADD COLUMN \`suggestedByName\` VARCHAR(191) NULL AFTER \`suggestedByUserId\``,
    // A grant approved from the person's own request (ADR 0055): none of the existing ones was.
    `ALTER TABLE \`PointsTransaction\` ADD COLUMN \`selfRequested\` TINYINT(1) NOT NULL DEFAULT 0 AFTER \`suggestedByName\``,
    // How often each rule and reward is used, for HR's Settings (ADR 0046): counted from the index alone.
    `ALTER TABLE \`PointsTransaction\` ADD INDEX \`PointsTransaction_rule_idx\` (\`ruleId\`, \`kind\`, \`date\`)`,
    `ALTER TABLE \`RewardRedemption\` ADD INDEX \`RewardRedemption_reward_idx\` (\`rewardId\`, \`status\`, \`redeemedDate\`)`,
    // Staff onboarding due times (ADR 0043): day 1 for someone given tasks after they started, and the reminder day.
    `ALTER TABLE \`Teacher\` ADD COLUMN \`onboardingTasksCreatedOn\` DATE NULL`,
    `ALTER TABLE \`Teacher\` ADD COLUMN \`onboardingRemindedOn\` DATE NULL`,
    // The lunch break (ADR 0053): the one lunch task, and each teacher's split. lunchParts starts NULL so the split can be
    // carried over once (below); that step then makes it NOT NULL DEFAULT 1, which marks it done.
    `ALTER TABLE \`PlannerTask\` ADD COLUMN \`isLunch\` TINYINT(1) NOT NULL DEFAULT 0`,
    `ALTER TABLE \`Teacher\` ADD COLUMN \`lunchParts\` TINYINT NULL`,
    `ALTER TABLE \`PlaceholderTeacher\` ADD COLUMN \`lunchParts\` TINYINT NULL`,
    // A subject's allowed time (FB-135, ADR 0058): one window, minutes from midnight; none at first (any time).
    `ALTER TABLE \`Subject\` ADD COLUMN \`allowedStartMinute\` INT NULL`,
    `ALTER TABLE \`Subject\` ADD COLUMN \`allowedEndMinute\` INT NULL`,
    // Using a received reward (HR approves) and its expiry: the reward's 'use within N days', copied as a date on delivery.
    `ALTER TABLE \`PointsRewardItem\` ADD COLUMN \`useWithinDays\` INT NULL AFTER \`category\``,
    `ALTER TABLE \`RewardRedemption\` ADD COLUMN \`expiresOn\` VARCHAR(10) NULL`,
    `ALTER TABLE \`RewardRedemption\` ADD COLUMN \`useOn\` VARCHAR(10) NULL`,
    `ALTER TABLE \`RewardRedemption\` ADD COLUMN \`useNote\` VARCHAR(500) NULL`,
    `ALTER TABLE \`RewardRedemption\` ADD COLUMN \`useRequestedAt\` DATETIME(3) NULL`,
    `ALTER TABLE \`RewardRedemption\` ADD COLUMN \`useDeclineReason\` VARCHAR(500) NULL`,
    `ALTER TABLE \`RewardRedemption\` ADD COLUMN \`usedAt\` DATETIME(3) NULL`,
    `ALTER TABLE \`RewardRedemption\` ADD COLUMN \`usedByName\` VARCHAR(191) NULL`,
    `ALTER TABLE \`RewardRedemption\` ADD COLUMN \`usedByUserId\` VARCHAR(36) NULL`,
    // A reward's three switches, copied onto each redemption (ADR 0073). HR's OK starts on for every reward and every
    // redemption already made, so nothing behaves differently until HR switches it off.
    `ALTER TABLE \`PointsRewardItem\` ADD COLUMN \`needsUseApproval\` TINYINT(1) NOT NULL DEFAULT 1`,
    `ALTER TABLE \`PointsRewardItem\` ADD COLUMN \`readyAtOnce\` TINYINT(1) NOT NULL DEFAULT 0`,
    `ALTER TABLE \`PointsRewardItem\` ADD COLUMN \`needsReceipt\` TINYINT(1) NOT NULL DEFAULT 0`,
    `ALTER TABLE \`RewardRedemption\` ADD COLUMN \`needsUseApproval\` TINYINT(1) NOT NULL DEFAULT 1`,
    `ALTER TABLE \`RewardRedemption\` ADD COLUMN \`readyAtOnce\` TINYINT(1) NOT NULL DEFAULT 0`,
    `ALTER TABLE \`RewardRedemption\` ADD COLUMN \`needsReceipt\` TINYINT(1) NOT NULL DEFAULT 0`,
    // Guide categories open to every position, now and later (ADR 0076): off at first, so closed until HR picks.
    `ALTER TABLE \`SopCategory\` ADD COLUMN \`allPositions\` TINYINT(1) NOT NULL DEFAULT 0`,
    // The receiver reads a nomination's words only when it was sent after the form said so (ADR 0080): none of the
    // existing ones was. The moments list finds a grant's request by its id.
    `ALTER TABLE \`PointsRequest\` ADD COLUMN \`receiverSeesNote\` TINYINT(1) NOT NULL DEFAULT 0`,
    `ALTER TABLE \`PointsRequest\` ADD INDEX \`PointsRequest_transaction_idx\` (\`transactionId\`)`,
    // An activity may require evidence on a nomination (ADR 0081): every existing one Optional (BR-PTS-363).
    `ALTER TABLE \`PointsEarningRule\` ADD COLUMN \`evidenceRequired\` TINYINT(1) NOT NULL DEFAULT 0`,
    // A notice's optional Effective from date (BR-NB-143): the day what it announces takes effect — none on older notices.
    `ALTER TABLE \`StaffNotice\` ADD COLUMN \`effectiveFrom\` DATE NULL`,
    // External training (ADR 0095 §2): how each Done record was made. Every record before it is a tick (the default), so
    // nothing is rewritten. No AFTER — it must work from any older schema.
    `ALTER TABLE \`TrainingCompletion\` ADD COLUMN \`source\` ENUM('TICK','PROOF') NOT NULL DEFAULT 'TICK'`,
    `ALTER TABLE \`TrainingCompletion\` ADD COLUMN \`proofId\` VARCHAR(36) NULL`,
    `ALTER TABLE \`TrainingCompletion\` ADD COLUMN \`attendedOn\` DATE NULL`,
    // An activity's optional Chinese name (ADR 0099 §1): none on the existing ones.
    `ALTER TABLE \`PointsEarningRule\` ADD COLUMN \`labelZh\` VARCHAR(191) NULL`,
    // Reward prices (ADR 0098 §5): every existing reward has a money value and no cost marked by hand, so when a point value
    // is first set each one is offered under Update costs (the user, 2027-01-01).
    `ALTER TABLE \`PointsRewardItem\` ADD COLUMN \`noMoneyValue\` TINYINT(1) NOT NULL DEFAULT 0`,
    `ALTER TABLE \`PointsRewardItem\` ADD COLUMN \`costByHand\` TINYINT(1) NOT NULL DEFAULT 0`,
  ];

  /** Every table uses this — the collation of the core tables (see Phase 1b). */
  const TABLE_COLLATION = 'utf8mb4_unicode_ci';

  const conn = await pool.getConnection();
  try {
    // Phase 1: create tables
    for (const sql of createTables) {
      await conn.execute(sql);
    }
    console.log('[migrate] Tables verified (CREATE IF NOT EXISTS)');

    // The reward goal ("Saving for") was removed, and goals saved before release are deleted (BR-PTS-76). Kept for good:
    // idempotent, and an older backend redeployed makes an empty table again, which the next start drops.
    try {
      const [goalTable] = await conn.query<any[]>(
        `SELECT 1 FROM information_schema.TABLES WHERE TABLE_SCHEMA = DATABASE() AND TABLE_NAME = 'TeacherRewardGoal'`,
      );
      if (goalTable.length) {
        await conn.query('DROP TABLE IF EXISTS `TeacherRewardGoal`');
        console.log('[migrate] Dropped TeacherRewardGoal (reward goal removed, BR-PTS-76)');
      }
    } catch (e: any) {
      console.warn('[migrate] TeacherRewardGoal drop skipped:', e.message);
    }

    // A block's teacherId may be a placeholder teacher (PlaceholderTeacher table), so it can't be a foreign key to Teacher.
    // Older databases built from database/setup_*.sql carry ScheduleBlock_teacherId_fkey, which made every placeholder
    // block fail to save (the production Auto-plan 500). Found by column, whatever it's called. Idempotent; kept for good.
    // Read from SHOW CREATE TABLE (teacherForeignKeysIn, unit-tested), not information_schema — which lists no
    // constraints for the app's user on the production host.
    try {
      const [[created]] = await conn.query<any[]>('SHOW CREATE TABLE `ScheduleBlock`');
      for (const name of teacherForeignKeysIn(String(created?.['Create Table'] ?? ''))) {
        await conn.query(`ALTER TABLE \`ScheduleBlock\` DROP FOREIGN KEY \`${String(name).replace(/`/g, '``')}\``);
        console.log(`[migrate] Dropped ScheduleBlock foreign key ${name} (placeholder teachers own blocks too)`);
      }
    } catch (e: any) {
      console.warn('[migrate] ScheduleBlock teacher foreign key drop skipped:', e.message);
    }

    // Phase 1b: one collation everywhere. Tables created here without an
    // explicit collation got the server default (utf8mb4_0900_ai_ci) while the
    // core tables (User, Teacher, Student, Lead…) are utf8mb4_unicode_ci — and
    // MySQL refuses to compare text across the two ("Illegal mix of
    // collations"), which broke joins such as Teacher ↔ Position. Make the
    // database default unicode_ci (so new tables match) and convert any table
    // that differs. Idempotent: once converted, nothing is selected.
    try {
      await conn.query(`ALTER DATABASE CHARACTER SET utf8mb4 COLLATE ${TABLE_COLLATION}`);
    } catch (e: any) {
      console.warn('[migrate] Could not set the database default collation (needs ALTER on the database):', e.message);
    }
    const [mismatched] = await conn.query<any[]>(
      `SELECT TABLE_NAME AS name FROM information_schema.TABLES
       WHERE TABLE_SCHEMA = DATABASE() AND TABLE_TYPE = 'BASE TABLE' AND TABLE_COLLATION <> ?`,
      [TABLE_COLLATION],
    );
    if (mismatched.length) {
      await conn.query('SET FOREIGN_KEY_CHECKS = 0');
      try {
        for (const { name } of mismatched) {
          await conn.query(`ALTER TABLE \`${name}\` CONVERT TO CHARACTER SET utf8mb4 COLLATE ${TABLE_COLLATION}`);
        }
      } finally {
        await conn.query('SET FOREIGN_KEY_CHECKS = 1');
      }
      console.log(`[migrate] Converted ${mismatched.length} table(s) to ${TABLE_COLLATION}`);
    }

    // Phase 2: add new columns (idempotent — skip if already exists)
    for (const sql of addColumns) {
      try {
        try {
          await conn.execute(sql);
        } catch (e: any) {
          // "AFTER `x`" where `x` comes from a later step (an older database): add it without the position.
          const plain = isUnknownColumn(e) ? withoutPosition(sql) : null;
          if (!plain) throw e;
          await conn.execute(plain);
        }
        const col = sql.match(/ADD COLUMN `(\w+)`/)?.[1];
        const key = sql.match(/ADD (?:UNIQUE )?(?:KEY|INDEX) `(\w+)`/)?.[1];
        if (col) console.log(`[migrate] Added column: ${col}`);
        else if (key) console.log(`[migrate] Added index: ${key}`);
      } catch (e: any) {
        // ER_DUP_FIELDNAME = column already exists
        // ER_DUP_KEYNAME    = index/key already exists
        if (e.code !== 'ER_DUP_FIELDNAME' && e.code !== 'ER_DUP_KEYNAME') throw e;
      }
    }

    // SavedTimetable made outside this code (production) keeps its blocks in `data` (LONGTEXT), not `blocks` —
    // every timetable query failed there (2026-11-30). Bring it in line; anything valid in `data` is copied over.
    {
      const [cols] = await conn.execute<any[]>(
        "SELECT `COLUMN_NAME` AS name FROM information_schema.COLUMNS WHERE TABLE_SCHEMA = DATABASE() AND TABLE_NAME = 'SavedTimetable'",
      );
      const steps = savedTimetableRepair(cols.map((c: { name: string }) => c.name));
      for (const sql of steps) await conn.execute(sql);
      if (steps.some(x => x.includes('ADD COLUMN `blocks`'))) console.log('[migrate] SavedTimetable: blocks column added (from the old `data` column)');
    }

    // Staff to plan moves from positions to people (ADR 0041), once: everyone whose position was unticked is switched
    // off, then the old setting row is deleted — its absence marks the move done. Only ever switches off, never on, so a
    // retry after a failed start can't undo a planner's change. A failure is logged and the next start tries again.
    {
      const [[row]] = await conn.execute<any[]>('SELECT 1 AS x FROM `SystemSetting` WHERE `key` = ?', [LEGACY_STAFF_TO_PLAN_SETTING]);
      if (row) {
        try {
          await conn.beginTransaction();
          try {
            // Read under a lock, inside the transaction: another starting process may have moved it (and a planner
            // changed a tick) in the meantime — then there's nothing left to do.
            const [[still]] = await conn.execute<any[]>('SELECT `value` FROM `SystemSetting` WHERE `key` = ? FOR UPDATE', [LEGACY_STAFF_TO_PLAN_SETTING]);
            let off: string[] = [];
            if (still) {
              const [staff] = await conn.execute<any[]>('SELECT `id`, `positionId` FROM `Teacher`');
              const [pos] = await conn.execute<any[]>('SELECT `positionId` FROM `Position`');
              off = excludedByPositionSetting(still.value, staff, new Set(pos.map((p: { positionId: string }) => p.positionId)));
              if (off.length) await conn.execute(`UPDATE \`Teacher\` SET \`excludeFromPlanner\` = 1 WHERE \`id\` IN (${off.map(() => '?').join(', ')})`, off);
              await conn.execute('DELETE FROM `SystemSetting` WHERE `key` = ?', [LEGACY_STAFF_TO_PLAN_SETTING]);
            }
            await conn.commit();
            if (still) console.log(`[migrate] Staff to plan moved from positions to people: ${off.length} staff not planned`);
          } catch (e) {
            await conn.rollback();
            throw e;
          }
        } catch (e) {
          console.warn('[migrate] Staff to plan couldn’t be moved to people — trying again on the next start:', e);
        }
      }
    }

    // The Leaderboard moves from career steps to a tick on each staff record (ADR 0042), once: while the column still
    // allows NULL, every record not yet carried over is ticked by the old rule, then the column becomes NOT NULL DEFAULT
    // 1 — that is what marks the move done. Only NULL rows are written, so a retry never undoes HR's tick. A failure is
    // logged and the next start tries again (until then nobody is on the board).
    {
      const [[col]] = await conn.execute<any[]>(
        "SELECT `IS_NULLABLE` AS nullable FROM information_schema.COLUMNS WHERE TABLE_SCHEMA = DATABASE() AND TABLE_NAME = 'Teacher' AND COLUMN_NAME = 'onLeaderboard'",
      );
      if (col?.nullable === 'YES') {
        try {
          await conn.beginTransaction();
          let on: string[] = [];
          let off = 0;
          try {
            const [staff] = await conn.execute<any[]>('SELECT `id`, `positionId` FROM `Teacher` WHERE `onLeaderboard` IS NULL FOR UPDATE');
            if (staff.length) {
              const [pos] = await conn.execute<any[]>('SELECT `positionId`, `departmentId`, `titleWeight`, `inCareerProgression` FROM `Position`');
              const [depts] = await conn.execute<any[]>('SELECT `departmentId` FROM `Department` WHERE `isManagement` = 1');
              on = onLeaderboardByCareerStep(
                staff,
                pos.map((p: any) => ({ ...p, reportsToPositionId: null, titleWeight: Number(p.titleWeight), inCareerProgression: !!p.inCareerProgression })),
                new Set(depts.map((d: { departmentId: string }) => d.departmentId)),
              );
              off = staff.length - on.length;
              const tick = on.length ? `CASE WHEN \`id\` IN (${on.map(() => '?').join(', ')}) THEN 1 ELSE 0 END` : '0';
              await conn.execute(`UPDATE \`Teacher\` SET \`onLeaderboard\` = ${tick} WHERE \`onLeaderboard\` IS NULL`, on);
            }
            await conn.commit();
          } catch (e) {
            await conn.rollback();
            throw e;
          }
          await conn.execute('ALTER TABLE `Teacher` MODIFY `onLeaderboard` TINYINT(1) NOT NULL DEFAULT 1');
          console.log(`[migrate] Leaderboard moved to a per-person setting: ${on.length} on, ${off} off`);
        } catch (e) {
          console.warn('[migrate] The Leaderboard couldn’t be moved to a per-person setting — trying again on the next start:', e);
        }
      }
    }

    // The lunch break (ADR 0053), once — while Teacher.lunchParts still allows NULL:
    //  1. mark the lunch task, only when none is marked and exactly one task looks like one (doesn't use working time,
    //     every teacher needs it); otherwise a planner marks it in the task editor;
    //  2. carry each teacher's and placeholder's split over (BR-PLAN-106, "plan as before"): the marked task's own split
    //     when its times a day × its length is their lunch length and that split is offered, else one break.
    // Only NULL rows are written, then both columns become NOT NULL DEFAULT 1 — that marks it done, so a restart never
    // redoes it and a planner's later choice is never overwritten. A failure is logged and the next start tries again.
    {
      const [[col]] = await conn.execute<any[]>(
        "SELECT `IS_NULLABLE` AS nullable FROM information_schema.COLUMNS WHERE TABLE_SCHEMA = DATABASE() AND TABLE_NAME = 'Teacher' AND COLUMN_NAME = 'lunchParts'",
      );
      if (col?.nullable === 'YES') {
        try {
          await conn.beginTransaction();
          let marked: { name: string; timesPerDay: number | null; defaultDuration: number } | null = null;
          let candidates: string[] = [];
          const split = { teachers: 0, placeholders: 0 };
          try {
            const [tasks] = await conn.execute<any[]>('SELECT `id`, `name`, `isLunch`, `usesWorkTime`, `requiredForAll`, `timesPerDay`, `defaultDuration` FROM `PlannerTask` FOR UPDATE');
            const already = tasks.filter((t: any) => !!t.isLunch);
            const looksLike = tasks.filter((t: any) => !t.usesWorkTime && !!t.requiredForAll);
            candidates = looksLike.map((t: any) => String(t.name));
            if (already.length) marked = already[0];
            else if (looksLike.length === 1) {
              marked = looksLike[0];
              await conn.execute('UPDATE `PlannerTask` SET `isLunch` = 1 WHERE `id` = ?', [looksLike[0].id]);
            }
            const [[def]] = await conn.execute<any[]>('SELECT `value` FROM `SystemSetting` WHERE `key` = ?', [LUNCH_SETTING]);
            const n = Number(def?.value);
            const defaultMinutes = def && Number.isFinite(n) && n >= 0 ? n : DEFAULT_LUNCH_MINUTES;
            const carried = (own: number | null): number => {
              const minutes = own ?? defaultMinutes;
              const parts = marked?.timesPerDay ?? 0;
              return parts > 1 && parts * Number(marked!.defaultDuration) === minutes && lunchSplitsFor(minutes).includes(parts) ? parts : 1;
            };
            for (const [table, key] of [['Teacher', 'teachers'], ['PlaceholderTeacher', 'placeholders']] as const) {
              const [rows] = await conn.execute<any[]>(`SELECT \`id\`, \`lunchBreakMinutes\` FROM \`${table}\` WHERE \`lunchParts\` IS NULL FOR UPDATE`);
              const byParts = new Map<number, string[]>();
              for (const r of rows) { const p = carried(r.lunchBreakMinutes); byParts.set(p, [...(byParts.get(p) ?? []), r.id]); }
              for (const [p, ids] of byParts) {
                await conn.execute(`UPDATE \`${table}\` SET \`lunchParts\` = ? WHERE \`id\` IN (${ids.map(() => '?').join(', ')})`, [p, ...ids]);
                if (p > 1) split[key] += ids.length;
              }
            }
            await conn.commit();
          } catch (e) {
            await conn.rollback();
            throw e;
          }
          // Placeholders first: Teacher's column is the "done" marker, so it changes last.
          await conn.execute('ALTER TABLE `PlaceholderTeacher` MODIFY `lunchParts` TINYINT NOT NULL DEFAULT 1');
          await conn.execute('ALTER TABLE `Teacher` MODIFY `lunchParts` TINYINT NOT NULL DEFAULT 1');
          console.log(marked ? `[migrate] Lunch task marked: ${marked.name}` : `[migrate] Lunch task: none marked (${candidates.length} candidates${candidates.length ? `: ${candidates.join(', ')}` : ''}) — mark one in Planner → Tasks`);
          console.log(`[migrate] Lunch split carried over: ${split.teachers} staff and ${split.placeholders} placeholders in parts, the rest one break`);
        } catch (e) {
          console.warn('[migrate] The lunch break split couldn’t be carried over — trying again on the next start:', e);
        }
      }
    }

    // Task categories (FB-16, ADR 0017). Today's five are created ONCE — only while the list is empty, and the app
    // never lets it go empty again, so a restart doesn't redo it and a deleted category doesn't come back. In the same
    // transaction every task gets the category its old fixed code named. Then, on every start: a task with no (or an
    // unknown) category gets the first one, and the old `category` / `color` columns become optional (never written).
    {
      const columnsOf = async (table: string) => {
        const [cols] = await conn.execute<any[]>(
          'SELECT `COLUMN_NAME` AS name, `IS_NULLABLE` AS nullable, `DATA_TYPE` AS type FROM information_schema.COLUMNS WHERE TABLE_SCHEMA = DATABASE() AND TABLE_NAME = ?', [table],
        );
        return new Map(cols.map((c: { name: string; nullable: string; type: string }) => [c.name, c]));
      };
      const [[countRow]] = await conn.execute<any[]>('SELECT COUNT(*) AS n FROM `PlannerTaskCategory`');
      if (Number(countRow?.n ?? 0) === 0) {
        const taskCols = await columnsOf('PlannerTask');
        await conn.beginTransaction();
        try {
          const now = new Date();
          for (const [i, c] of DEFAULT_TASK_CATEGORIES.entries()) {
            const id = randomUUID();
            await conn.execute(
              'INSERT INTO `PlannerTaskCategory` (`id`, `name`, `color`, `newTasksUseWorkTime`, `sortOrder`, `createdAt`, `updatedAt`) VALUES (?, ?, ?, ?, ?, ?, ?)',
              [id, c.name, c.color, c.newTasksUseWorkTime ? 1 : 0, i, now, now],
            );
            if (taskCols.has('category')) {
              // A task whose own colour differs from its category's changes colour now — said in the log (BR-TCAT-15).
              const [changed] = await conn.execute<any[]>('SELECT `name`, `color` FROM `PlannerTask` WHERE `category` = ? AND LOWER(COALESCE(`color`, \'\')) <> ?', [c.code, c.color]);
              for (const t of changed) console.log(`[migrate] Task "${t.name}" now shows its category's colour (${c.name} ${c.color}, was ${t.color})`);
              await conn.execute('UPDATE `PlannerTask` SET `categoryId` = ? WHERE `category` = ? AND `categoryId` IS NULL', [id, c.code]);
            }
          }
          await conn.commit();
          console.log(`[migrate] Task categories created: ${DEFAULT_TASK_CATEGORIES.map(c => c.name).join(', ')}`);
        } catch (e) {
          await conn.rollback();
          throw e;
        }
      }
      const [repaired] = await conn.execute<any>(
        'UPDATE `PlannerTask` SET `categoryId` = (SELECT `id` FROM `PlannerTaskCategory` ORDER BY `sortOrder`, `createdAt` LIMIT 1) WHERE `categoryId` IS NULL OR `categoryId` NOT IN (SELECT `id` FROM `PlannerTaskCategory`)',
      );
      if (repaired?.affectedRows) console.log(`[migrate] ${repaired.affectedRows} task(s) had no category — given the first one`);
      const cols = await columnsOf('PlannerTask');
      if (cols.get('categoryId')?.nullable === 'YES') await conn.execute('ALTER TABLE `PlannerTask` MODIFY `categoryId` VARCHAR(36) CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci NOT NULL');
      if (cols.get('category') && (cols.get('category')?.nullable === 'NO' || cols.get('category')?.type === 'enum')) await conn.execute('ALTER TABLE `PlannerTask` MODIFY `category` VARCHAR(16) NULL');
      if (cols.get('color')?.nullable === 'NO') await conn.execute('ALTER TABLE `PlannerTask` MODIFY `color` VARCHAR(7) NULL');
    }

    // School events (ADR 0022) add a third built-in category and a third seen kind. Appending an enum value is
    // metadata-only in MySQL 8; each step runs only while its value is missing, before the categories block uses it.
    for (const [table, column, value, type] of [
      ['StaffNoticeCategory', 'builtIn', 'EVENTS', "ENUM('DEFAULT','SCHOOL_NEWS','EVENTS') NULL"],
      ['StaffNoticeSeen', 'itemKind', 'EVENT', "ENUM('NOTICE','SCHOOL_NEWS','EVENT') NOT NULL"],
      // A reward can be cancelled (BR-PTS-25).
      ['RewardRedemption', 'status', 'cancelled', "ENUM('redeemed','pending','delivered','use_requested','used','cancelled') NOT NULL DEFAULT 'redeemed'"],
      // A received reward is used: asked to use, then used (HR approves).
      ['RewardRedemption', 'status', 'used', "ENUM('redeemed','pending','delivered','use_requested','used','cancelled') NOT NULL DEFAULT 'redeemed'"],
    ] as const) {
      const [rows] = await conn.execute<any[]>(
        'SELECT `COLUMN_TYPE` AS t FROM information_schema.COLUMNS WHERE TABLE_SCHEMA = DATABASE() AND TABLE_NAME = ? AND COLUMN_NAME = ?', [table, column]);
      const current = String(rows[0]?.t ?? '');
      if (current && !current.includes(`'${value}'`)) {
        await conn.execute(`ALTER TABLE \`${table}\` MODIFY \`${column}\` ${type}`);
        console.log(`[migrate] ${table}.${column} gained ${value}`);
      }
    }

    // Points ledger kinds (ADR 0037): a deduction, a refund and a lapse are their own kinds, never "earned". Append
    // the values (metadata-only), then move deductions saved before this as negative "earned" rows — every start, so
    // a start that stopped between the two steps still finishes the move.
    {
      const [rows] = await conn.execute<any[]>(
        "SELECT `COLUMN_TYPE` AS t FROM information_schema.COLUMNS WHERE TABLE_SCHEMA = DATABASE() AND TABLE_NAME = 'PointsTransaction' AND COLUMN_NAME = 'kind'");
      const current = String(rows[0]?.t ?? '');
      if (current && !current.includes("'lapsed'")) {
        await conn.execute("ALTER TABLE `PointsTransaction` MODIFY `kind` ENUM('earned','redeemed','deducted','refunded','lapsed') NOT NULL");
        console.log('[migrate] PointsTransaction.kind gained deducted, refunded, lapsed');
      }
      const [moved] = await conn.execute<any>(
        "UPDATE `PointsTransaction` SET `kind` = 'deducted' WHERE `kind` = 'earned' AND `delta` < 0 AND `redemptionId` IS NULL");
      if (moved?.affectedRows) console.log(`[migrate] ${moved.affectedRows} points deduction(s) no longer counted as earned`);

      // The app used to make up a voucher code ("COFFEE-1A2B3C4") and a stock "Submitted for approval…" line on every
      // redemption (BR-PTS-40). On ones not yet delivered, clear both — only where they're exactly what the app made,
      // never a code or note HR typed. Delivered ones (asked to use or used since too) keep what the person was given.
      const [cleared] = await conn.execute<any>(
        "UPDATE `RewardRedemption` SET `voucherCode` = NULL WHERE `status` IN ('redeemed', 'pending', 'cancelled') AND `voucherCode` = " +
        "CONCAT(UPPER(SUBSTRING_INDEX(`label`, ' ', 1)), '-', UPPER(RIGHT(REPLACE(`id`, '-', ''), 7)))");
      const [unsaid] = await conn.execute<any>(
        "UPDATE `RewardRedemption` SET `instructions` = NULL WHERE `status` IN ('redeemed', 'pending', 'cancelled') AND `instructions` = " +
        "'Submitted for approval. HR will follow up to issue or schedule this reward — check your email for next steps.'");
      if (cleared?.affectedRows || unsaid?.affectedRows) {
        console.log(`[migrate] made-up voucher codes cleared on ${cleared?.affectedRows ?? 0} redemption(s), stock instructions on ${unsaid?.affectedRows ?? 0}`);
      }
      // Rewards delivered before the date was kept: their last change is when they were delivered (forward only).
      const [dated] = await conn.execute<any>(
        "UPDATE `RewardRedemption` SET `deliveredAt` = `updatedAt` WHERE `status` = 'delivered' AND `deliveredAt` IS NULL");
      if (dated?.affectedRows) console.log(`[migrate] ${dated.affectedRows} delivered reward(s) given their delivery date`);

      // History rows written before the name was kept: the name of the account behind the email, where it has one (B8).
      // Looked up one email at a time, not joined, so the two tables' collations never have to match. Dummy rows
      // take the dummy name. A row whose email has no account, or no name, stays without one.
      await conn.execute(
        'UPDATE `PointsTransaction` SET `createdByName` = ? WHERE `createdBy` = ? AND `createdByName` IS NULL',
        [DUMMY_BY_NAME, DUMMY_CREATED_BY]);
      const [unnamed] = await conn.execute<any[]>(
        'SELECT DISTINCT `createdBy` AS email FROM `PointsTransaction` WHERE `createdByName` IS NULL AND `createdBy` IS NOT NULL');
      let named = 0;
      for (const { email } of unnamed) {
        const [found] = await conn.execute<any[]>('SELECT `name` FROM `User` WHERE `email` = ? LIMIT 1', [email]);
        const name = String(found[0]?.name ?? '').trim();
        if (!name) continue;
        const [set] = await conn.execute<any>(
          'UPDATE `PointsTransaction` SET `createdByName` = ? WHERE `createdBy` = ? AND `createdByName` IS NULL', [name, email]);
        named += set?.affectedRows ?? 0;
      }
      if (named) console.log(`[migrate] ${named} points history row(s) given who wrote them, by name`);
    }

    // Notice kinds are fixed in code now (ADR 0075): StaffNoticeCategory is left unused for one release (dropped in the
    // next), and StaffNotice.categoryId is no longer written, so it becomes NULL-able. Runs safely on every start.
    {
      const [noticeCols] = await conn.execute<any[]>("SELECT `IS_NULLABLE` AS nullable FROM information_schema.COLUMNS WHERE TABLE_SCHEMA = DATABASE() AND TABLE_NAME = 'StaffNotice' AND COLUMN_NAME = 'categoryId'");
      if (noticeCols[0]?.nullable === 'NO') await conn.execute('ALTER TABLE `StaffNotice` MODIFY `categoryId` VARCHAR(36) CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci NULL');
    }

    // Event statuses simplified (school-events.md §15.1; ADR 0025): Planning → Confirmed → Completed, or Cancelled — no
    // Tentative, no Postponed. While the column still has either value, each such event is moved, in one transaction:
    // a Tentative one back to Planning (staff no longer see it: its told dates and seen rows go); a Postponed one to
    // Cancelled, keeping its reason ("Postponed — new date to come." when it had none), its dates back to what staff were
    // told, on the board until its told last day (or today, when that passed). Each gets a history line. Then, with no row left on them, the two values go.
    {
      const [typeRows] = await conn.execute<any[]>(
        "SELECT `COLUMN_TYPE` AS t FROM information_schema.COLUMNS WHERE TABLE_SCHEMA = DATABASE() AND TABLE_NAME = 'SchoolEvent' AND COLUMN_NAME = 'status'");
      const statusType = String(typeRows[0]?.t ?? '');
      if (statusType.includes("'TENTATIVE'") || statusType.includes("'POSTPONED'")) {
        const now = new Date();
        const today = malaysiaDate(now);
        await conn.beginTransaction();
        try {
          const [old] = await conn.execute<any[]>(
            "SELECT e.`id`, e.`status`, e.`reason`, e.`announced`, DATE_FORMAT(e.`lastDay`, '%Y-%m-%d') AS lastDay, s.`name` AS stageName FROM `SchoolEvent` e LEFT JOIN `SchoolEventStage` s ON s.`id` = e.`stageId` WHERE e.`status` IN ('TENTATIVE','POSTPONED') FOR UPDATE");
          for (const e of old) {
            let detail: Record<string, unknown>;
            if (e.status === 'TENTATIVE') {
              await conn.execute("UPDATE `SchoolEvent` SET `status` = 'PLANNING', `announced` = NULL, `changedFrom` = NULL, `lastToldAt` = NULL, `version` = `version` + 1 WHERE `id` = ?", [e.id]);
              await conn.execute("DELETE FROM `StaffNoticeSeen` WHERE `itemKind` = 'EVENT' AND `itemId` = ?", [e.id]);
              detail = { from: 'TENTATIVE', to: 'PLANNING' };
            } else {
              // The rewrite is postponedAsCancelled (db/migrationSql.logic, unit-tested); as any Cancel, the reason and last stage go in the history.
              const m = postponedAsCancelled({ reason: e.reason, announced: e.announced, lastDay: e.lastDay }, today);
              await conn.execute(
                "UPDATE `SchoolEvent` SET `status` = 'CANCELLED', `reason` = ?, `cancelledAt` = ?, `boardUntil` = ?, `version` = `version` + 1"
                + (m.told ? ', `firstDay` = ?, `lastDay` = ?, `startMinute` = ?, `endMinute` = ?, `place` = ?, `monthOnly` = ?' : '') + ' WHERE `id` = ?',
                [m.reason, now, m.boardUntil, ...(m.told ? [m.told.firstDay, m.told.lastDay, m.told.startMinute, m.told.endMinute, m.told.place, m.told.monthOnly ? 1 : 0] : []), e.id],
              );
              detail = { from: 'POSTPONED', to: 'CANCELLED', reason: m.reason, ...(e.stageName ? { stage: e.stageName } : {}) };
            }
            await conn.execute('INSERT INTO `SchoolEventHistory` (`id`, `eventId`, `kind`, `byUserId`, `byName`, `at`, `detail`) VALUES (?, ?, ?, NULL, NULL, ?, ?)',
              [randomUUID(), e.id, 'STATUS_SIMPLIFIED', now, JSON.stringify(detail)]);
          }
          await conn.commit();
          if (old.length) console.log(`[migrate] ${old.length} Tentative / Postponed event(s) moved to Planning / Cancelled`);
        } catch (e) {
          await conn.rollback();
          throw e;
        }
        const [[left]] = await conn.execute<any[]>("SELECT COUNT(*) AS n FROM `SchoolEvent` WHERE `status` IN ('TENTATIVE','POSTPONED')");
        if (!Number(left?.n ?? 0)) {
          await conn.execute("ALTER TABLE `SchoolEvent` MODIFY `status` ENUM('PLANNING','CONFIRMED','CANCELLED') NOT NULL");
          console.log('[migrate] SchoolEvent.status is now Planning / Confirmed / Cancelled');
        }
      }
    }

    // Event stages (BR-EV-39, 40; ADR 0024). Once — when the list is empty — the starting list is made, in one
    // transaction (the app never lets the last stage go, so a restart never brings back stages the school deleted). Then,
    // on every start, a live event (Planning, or Confirmed and not ended — Malaysia today; the SQL
    // twin of onAStageSql in schoolEvents.service) with no stage or an unknown one goes on the first stage (STAGE_ORDER). Past and cancelled ones are left as they are (they show Completed
    // or no stage).
    {
      const [[stageCount]] = await conn.execute<any[]>('SELECT COUNT(*) AS n FROM `SchoolEventStage`');
      if (!stageCount.n) {
        await conn.beginTransaction();
        try {
          const now = new Date();
          for (const [i, name] of STARTING_STAGES.entries()) {
            await conn.execute('INSERT INTO `SchoolEventStage` (`id`, `name`, `sortOrder`, `createdAt`, `updatedAt`) VALUES (?, ?, ?, ?, ?)', [randomUUID(), name, i, now, now]);
          }
          await conn.commit();
          console.log(`[migrate] Event stages created: ${STARTING_STAGES.join(', ')}`);
        } catch (e) {
          await conn.rollback();
          throw e;
        }
      }
      const malaysiaToday = malaysiaDate(new Date());
      const [repaired] = await conn.execute<any>(
        "UPDATE `SchoolEvent` SET `stageId` = (SELECT `id` FROM (SELECT `id` FROM `SchoolEventStage` ORDER BY `sortOrder`, `createdAt` LIMIT 1) AS first) WHERE (`status` = 'PLANNING' OR (`status` = 'CONFIRMED' AND `lastDay` >= ?)) AND (`stageId` IS NULL OR `stageId` NOT IN (SELECT `id` FROM `SchoolEventStage`))",
        [malaysiaToday],
      );
      if (repaired?.affectedRows) console.log(`[migrate] ${repaired.affectedRows} event(s) had no stage — given the first one`);
    }

    // Phase 2a: seed the Academic department and backfill every existing
    // Position onto it — Position.departmentId went out nullable, and
    // until now every position implicitly meant "Academic".
    try {
      const [existingAcademic] = await conn.execute<any>(
        `SELECT \`departmentId\` FROM \`Department\` WHERE \`name\` = 'Academic' LIMIT 1`,
      );
      if (existingAcademic.length === 0) {
        await conn.execute(
          `INSERT INTO \`Department\` (\`departmentId\`, \`name\`, \`sortOrder\`, \`createdAt\`, \`updatedAt\`)
           VALUES ('ACADEMIC', 'Academic', 0, NOW(), NOW())`,
        );
        console.log('[migrate] Seeded Academic department');
      }
      const [deptBackfill] = await conn.execute<any>(
        `UPDATE \`Position\` SET \`departmentId\` = 'ACADEMIC' WHERE \`departmentId\` IS NULL`,
      );
      if (deptBackfill?.affectedRows > 0) {
        console.log(`[migrate] Backfilled departmentId='ACADEMIC' on ${deptBackfill.affectedRows} Position row(s)`);
      }
    } catch (e: any) {
      console.warn('[migrate] Department backfill skipped:', e.message);
    }

    // Phase 2b: ensure Lead.status enum includes every value the code uses.
    // Some deployments were created before REJECTED was added — in non-strict
    // sql_mode MySQL silently stores invalid enum values as empty string,
    // which is why PATCHes to 'REJECTED' land as status="" with no error.
    // MODIFY COLUMN is idempotent: if the enum is already correct, it's a
    // no-op. We follow up by repairing any rows that already ended up as "".
    try {
      await conn.execute(
        `ALTER TABLE \`Lead\` MODIFY \`status\`
         ENUM('NEW','CONTACTED','APPOINTMENT_BOOKED','FOLLOW_UP','ENROLLED','LOST','REJECTED')
         NOT NULL DEFAULT 'NEW'`,
      );
      console.log('[migrate] Verified Lead.status enum includes all 7 values');
    } catch (e: any) {
      console.warn('[migrate] Failed to enforce Lead.status enum:', e.message);
    }

    // Same pattern for Candidate.status — CREATE TABLE went out with an
    // older 5-value enum (NEW/CONTACTED/INTERVIEWING/HIRED/REJECTED).
    // Newer pipeline stages PENDING_DECISION + OFFER_SENT, and later
    // TALENT_BANK, would silently land as empty string under non-strict
    // sql_mode without this.
    try {
      await conn.execute(
        `ALTER TABLE \`Candidate\` MODIFY \`status\`
         ENUM('NEW','CONTACTED','INTERVIEWING','PENDING_DECISION','OFFER_SENT','HIRED','REJECTED','TALENT_BANK')
         NOT NULL DEFAULT 'NEW'`,
      );
      console.log('[migrate] Verified Candidate.status enum includes all 8 values');
    } catch (e: any) {
      console.warn('[migrate] Failed to enforce Candidate.status enum:', e.message);
    }
    const [statusRepair] = await conn.execute<any>(
      `UPDATE \`Lead\`
       SET \`status\` = CASE
         WHEN \`lostReason\` IS NOT NULL AND \`lostReason\` <> '' THEN 'REJECTED'
         ELSE 'NEW'
       END
       WHERE \`status\` = ''`,
    );
    if (statusRepair?.affectedRows > 0) {
      console.log(`[migrate] Repaired ${statusRepair.affectedRows} Lead(s) with empty status (routed to REJECTED if lostReason set, else NEW)`);
    }

    // Rename the base User.role tier from STAFF to USER. Two-step so
    // existing STAFF rows have somewhere valid to land before the old
    // value is removed from the enum: widen, migrate the data, narrow.
    try {
      await conn.execute(
        `ALTER TABLE \`User\` MODIFY \`role\` ENUM('SUPERADMIN','ADMIN','STAFF','USER') NOT NULL DEFAULT 'USER'`,
      );
      const [roleRename] = await conn.execute<any>(
        `UPDATE \`User\` SET \`role\` = 'USER' WHERE \`role\` = 'STAFF'`,
      );
      await conn.execute(
        `ALTER TABLE \`User\` MODIFY \`role\` ENUM('SUPERADMIN','ADMIN','USER') NOT NULL DEFAULT 'USER'`,
      );
      if (roleRename?.affectedRows > 0) {
        console.log(`[migrate] Renamed role STAFF -> USER for ${roleRename.affectedRows} User(s)`);
      }
    } catch (e: any) {
      console.warn('[migrate] Failed to rename User.role STAFF -> USER:', e.message);
    }

    // Phase 2c: backfill Lead.attended for rows whose status already
    // implies the visit happened. The older markAttendance flow set
    // status='FOLLOW_UP' without flipping the attended flag, leaving
    // real visits miscounted as no-shows in the Marketing analysis.
    const [attendedBackfill] = await conn.execute<any>(
      `UPDATE \`Lead\` SET \`attended\` = 1
       WHERE \`status\` IN ('FOLLOW_UP', 'ENROLLED')
         AND (\`attended\` IS NULL OR \`attended\` = 0)`,
    );
    if (attendedBackfill?.affectedRows > 0) {
      console.log(`[migrate] Backfilled attended=true for ${attendedBackfill.affectedRows} FOLLOW_UP/ENROLLED Lead(s)`);
    }

    // Phase 2d: backfill the new explicit analytics columns from existing
    // status + lostReason + attended state. Any system reason whose role
    // isn't 'no_show' unqualifies the lead (cold, not_fit, ...). NO_SHOW
    // is intentionally left unset for pending rows — the classifier derives
    // it at query time from `appointmentStart < now`. Updates are idempotent.
    const unqualifyingSystemLabels = SYSTEM_LOST_REASONS
      .filter(r => r.role !== 'no_show')
      .map(r => r.label);
    const [qualifiedBackfill] = await conn.execute<any>(
      `UPDATE \`Lead\`
       SET \`isQualified\` = CASE
         WHEN \`status\` = 'REJECTED' THEN 0
         WHEN \`status\` = 'LOST' AND \`lostReason\` IN (${unqualifyingSystemLabels.map(() => '?').join(',')}) THEN 0
         ELSE 1
       END`,
      unqualifyingSystemLabels,
    );
    if (qualifiedBackfill?.affectedRows > 0) {
      console.log(`[migrate] Backfilled isQualified for ${qualifiedBackfill.affectedRows} Lead(s)`);
    }
    // Partition system labels by role — drives the three backfill cases.
    const noShowLabels = SYSTEM_LOST_REASONS.filter(r => r.role === 'no_show').map(r => r.label);
    const unqualifyingLabels = SYSTEM_LOST_REASONS.filter(r => r.role !== 'no_show').map(r => r.label);

    // NO_SHOW: LOST with a no_show system reason (Missed appointment).
    if (noShowLabels.length > 0) {
      const [visitNoShowBackfill] = await conn.execute<any>(
        `UPDATE \`Lead\`
         SET \`visitOutcome\` = 'NO_SHOW'
         WHERE \`status\` = 'LOST'
           AND \`lostReason\` IN (${noShowLabels.map(() => '?').join(',')})
           AND (\`visitOutcome\` IS NULL OR \`visitOutcome\` <> 'NO_SHOW')`,
        noShowLabels,
      );
      if (visitNoShowBackfill?.affectedRows > 0) {
        console.log(`[migrate] Backfilled visitOutcome='NO_SHOW' for ${visitNoShowBackfill.affectedRows} Lead(s)`);
      }
    }

    // ATTENDED: visit clearly happened — FOLLOW_UP, ENROLLED, or LOST with
    // a user-defined reason (anything not in the system unqualifying /
    // no_show sets). A concrete lost reason implies the lead engaged with
    // us enough to give one; treat it as attended for analytics so the
    // Leads Detail pill no longer shows "Pending" on terminal losses.
    const atAllSystem = [...noShowLabels, ...unqualifyingLabels];
    const atParams = atAllSystem.length > 0 ? atAllSystem : ['__never__'];
    const atPlaceholders = atParams.map(() => '?').join(',');
    const [visitAttendedBackfill] = await conn.execute<any>(
      `UPDATE \`Lead\`
       SET \`visitOutcome\` = 'ATTENDED'
       WHERE (
         \`status\` IN ('FOLLOW_UP', 'ENROLLED')
         OR (\`status\` = 'LOST' AND (\`lostReason\` IS NULL OR \`lostReason\` NOT IN (${atPlaceholders})))
       )
       AND (\`visitOutcome\` IS NULL OR \`visitOutcome\` <> 'ATTENDED')`,
      atParams,
    );
    if (visitAttendedBackfill?.affectedRows > 0) {
      console.log(`[migrate] Backfilled visitOutcome='ATTENDED' for ${visitAttendedBackfill.affectedRows} Lead(s)`);
    }

    // NULL: LOST with an unqualifying system reason — isQualified=false
    // handles the classification; visitOutcome stays NULL. Force any prior
    // value back to NULL so re-running after a role change cleans up.
    if (unqualifyingLabels.length > 0) {
      const [visitClearBackfill] = await conn.execute<any>(
        `UPDATE \`Lead\`
         SET \`visitOutcome\` = NULL
         WHERE \`status\` = 'LOST'
           AND \`lostReason\` IN (${unqualifyingLabels.map(() => '?').join(',')})
           AND \`visitOutcome\` IS NOT NULL`,
        unqualifyingLabels,
      );
      if (visitClearBackfill?.affectedRows > 0) {
        console.log(`[migrate] Cleared visitOutcome for ${visitClearBackfill.affectedRows} unqualified-system-reason Lead(s)`);
      }
    }

    // Repair: if an earlier boot created StudentEnrollment with MySQL 8's
    // default `utf8mb4_0900_ai_ci` collation, convert it to match Student
    // so cross-table joins work. CONVERT TO is a no-op when the collation
    // already matches, so this is safe to run every boot.
    try {
      await conn.execute(
        `ALTER TABLE \`StudentEnrollment\` CONVERT TO CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci`,
      );
    } catch (e: any) {
      // ER_NO_SUCH_TABLE shouldn't fire (we just created it), but guard
      // anyway so a deploy that skips the create phase doesn't break.
      if (e?.code !== 'ER_NO_SUCH_TABLE') throw e;
    }

    // Same repair for LeadLabel / LeadLabelAssignment — they're compared
    // against Lead.id (utf8mb4_unicode_ci) in getLeads' labelId filter,
    // so a mismatched collation breaks that query with "Illegal mix of
    // collations". MarketingCampaign joins against Lead.promoCode the
    // same way for the campaign filter/lead-count, so it needs the fix too.
    for (const t of ['LeadLabel', 'LeadLabelAssignment', 'MarketingCampaign']) {
      try {
        await conn.execute(`ALTER TABLE \`${t}\` CONVERT TO CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci`);
      } catch (e: any) {
        if (e?.code !== 'ER_NO_SUCH_TABLE') throw e;
      }
    }

    // Backfill: every existing Student needs at least one StudentEnrollment
    // row covering their full active period. Skip students that already
    // have one (idempotent — safe to run on every boot).
    const [enrollmentBackfill] = await conn.execute<any>(
      `INSERT INTO \`StudentEnrollment\`
        (\`id\`, \`studentId\`, \`packageId\`, \`monthlyFee\`, \`feeOverridden\`,
         \`startDate\`, \`endDate\`, \`reason\`, \`createdAt\`)
       SELECT
         UUID(),
         s.\`id\`,
         s.\`packageId\`,
         COALESCE(s.\`monthlyFee\`, 0),
         s.\`feeOverridden\`,
         COALESCE(s.\`startDate\`, s.\`enrolledAt\`),
         s.\`withdrawnAt\`,
         NULL,
         s.\`createdAt\`
       FROM \`Student\` s
       WHERE NOT EXISTS (
         SELECT 1 FROM \`StudentEnrollment\` e WHERE e.\`studentId\` = s.\`id\`
       )`,
    );
    if (enrollmentBackfill?.affectedRows > 0) {
      console.log(`[migrate] Backfilled ${enrollmentBackfill.affectedRows} StudentEnrollment row(s) from existing Student(s)`);
    }

    // Reconcile Student.startDate / enrolmentYear / enrolmentMonth with the
    // earliest StudentEnrollment row. The enrolment timeline is the single
    // source of truth for "when does this student actually start"; the
    // Student-row columns are a denormalized cache that legacy readers
    // (and the year dropdown filter) still depend on. Idempotent — only
    // rows that are out of sync get touched.
    const [studentDateSync] = await conn.execute<any>(
      `UPDATE \`Student\` s
       JOIN (
         SELECT \`studentId\`, MIN(\`startDate\`) AS earliest
         FROM \`StudentEnrollment\`
         GROUP BY \`studentId\`
       ) e ON e.\`studentId\` = s.\`id\`
       SET
         s.\`startDate\`      = e.earliest,
         s.\`enrolmentYear\`  = YEAR(e.earliest),
         s.\`enrolmentMonth\` = MONTH(e.earliest)
       WHERE s.\`startDate\` IS NULL
          OR s.\`startDate\`      <> e.earliest
          OR s.\`enrolmentYear\`  <> YEAR(e.earliest)
          OR s.\`enrolmentMonth\` <> MONTH(e.earliest)`,
    );
    if (studentDateSync?.affectedRows > 0) {
      console.log(`[migrate] Synced startDate/enrolmentYear/enrolmentMonth on ${studentDateSync.affectedRows} Student row(s) to match earliest enrolment`);
    }

    // Backfill Lead.statusChangedAt for ENROLLED leads using their
    // matching Student.enrolledAt (the "payment date" the admin entered).
    // createStudent used to flip the status without setting statusChangedAt,
    // so legacy enrolled leads have NULL there. Sales Analysis buckets by
    // statusChangedAt; without this, all old enrolments appear in their
    // enquiry month instead of their payment month. Idempotent.
    const [paymentDateSync] = await conn.execute<any>(
      `UPDATE \`Lead\` l
       JOIN \`Student\` s ON s.\`leadId\` = l.\`id\`
       SET l.\`statusChangedAt\` = s.\`enrolledAt\`
       WHERE l.\`status\` = 'ENROLLED'
         AND (l.\`statusChangedAt\` IS NULL OR l.\`statusChangedAt\` <> s.\`enrolledAt\`)`,
    );
    if (paymentDateSync?.affectedRows > 0) {
      console.log(`[migrate] Backfilled Lead.statusChangedAt from Student.enrolledAt on ${paymentDateSync.affectedRows} ENROLLED lead(s)`);
    }

    // Phase 2e: widen SopTemplateRevision.status to include DRAFT — the
    // Author Guides hub's Save Draft / resume / Publish Now flow needs it —
    // and CHANGES_REQUESTED (a reviewer sent it back to the teacher with feedback).
    // MODIFY COLUMN is idempotent: a no-op once the enum already has it.
    try {
      await conn.execute(
        `ALTER TABLE \`SopTemplateRevision\` MODIFY \`status\`
         ENUM('DRAFT','PENDING','TRIAL','CHANGES_REQUESTED','APPROVED','REJECTED')
         NOT NULL DEFAULT 'PENDING'`,
      );
      console.log('[migrate] Verified SopTemplateRevision.status enum includes DRAFT + TRIAL + CHANGES_REQUESTED');
    } catch (e: any) {
      console.warn('[migrate] Failed to enforce SopTemplateRevision.status enum:', e.message);
    }

    // Phase 2e2: a criterion can be scored "on several points" (POINTS) — chosen
    // before any points are added — or from a scoring form (FORM). MODIFY COLUMN is idempotent.
    try {
      await conn.execute(
        `ALTER TABLE \`AppraisalCriterion\` MODIFY \`inputType\`
         ENUM('RATING','PERCENT','YES_NO','NUMBER','AUTO','POINTS','FORM') NOT NULL`,
      );
    } catch (e: any) {
      if (e?.code !== 'ER_NO_SUCH_TABLE') console.warn('[migrate] AppraisalCriterion.inputType MODIFY skipped:', e.message);
    }

    // Position.titleWeight: up to 2 decimals (e.g. 1.25) — was whole numbers. MODIFY is idempotent.
    try {
      await conn.execute('ALTER TABLE `Position` MODIFY `titleWeight` DOUBLE NOT NULL DEFAULT 0');
    } catch (e: any) {
      if (e?.code !== 'ER_NO_SUCH_TABLE') console.warn('[migrate] Position.titleWeight MODIFY skipped:', e.message);
    }

    // Phase 2e2c: Pass / Fail / N/A (PASS_FAIL) — how an SOP step is checked, as in SOP observations.
    // N/A doesn't count: it drops out and the rest share its weight. MODIFY COLUMN is idempotent.
    for (const [table, col] of [
      // LEVELS: named levels each worth a percentage (how SOP steps can be marked besides pass / fail).
      ['AppraisalCriterion', "ENUM('RATING','PERCENT','YES_NO','PASS_FAIL','LEVELS','NUMBER','AUTO','POINTS','FORM') NOT NULL"],
      ['AppraisalCriterionPoint', "ENUM('RATING','PERCENT','YES_NO','PASS_FAIL','LEVELS','NUMBER') NULL"],
    ]) {
      try {
        await conn.execute(`ALTER TABLE \`${table}\` MODIFY \`inputType\` ${col}`);
      } catch (e: any) {
        if (e?.code !== 'ER_NO_SUCH_TABLE') console.warn(`[migrate] ${table}.inputType PASS_FAIL MODIFY skipped:`, e.message);
      }
    }

    // Phase 2e2b: an appraisal form can have no schedule — started by hand when needed (MANUAL). Idempotent.
    try {
      await conn.execute(
        `ALTER TABLE \`AppraisalTemplate\` MODIFY \`frequency\` ENUM('MONTHLY','QUARTERLY','YEARLY','MANUAL') NOT NULL DEFAULT 'MONTHLY'`,
      );
    } catch (e: any) {
      if (e?.code !== 'ER_NO_SUCH_TABLE') console.warn('[migrate] AppraisalTemplate.frequency MODIFY skipped:', e.message);
    }

    // A criterion scored on several parts (a copied scoring form) has one score per part, so scores are
    // unique per (appraisal, criterion, part) — the old per-criterion key refused the second part. Idempotent.
    try {
      const [idx] = await conn.query(`SHOW INDEX FROM \`AppraisalScore\` WHERE Key_name = 'AppraisalScore_criterion_uq'`) as any;
      if ((idx as unknown[]).length) {
        await conn.execute(`ALTER TABLE \`AppraisalScore\` DROP INDEX \`AppraisalScore_criterion_uq\`, ADD UNIQUE KEY \`AppraisalScore_point_uq\` (\`appraisalId\`, \`criterionId\`, \`pointId\`)`);
      }
    } catch (e: any) {
      if (e?.code !== 'ER_NO_SUCH_TABLE') console.warn('[migrate] AppraisalScore key change skipped:', e.message);
    }

    // One allowance row per person and type (a qualification tier writes that person's Qualification Allowance): the
    // key older databases may lack. Duplicates are pay rows, so they're never deleted here — reported for HR to fix.
    try {
      const [idx] = await conn.query(`SHOW INDEX FROM \`TeacherAllowance\` WHERE Key_name = 'uq_teacher_type'`) as any;
      if (!(idx as unknown[]).length) {
        const [dups] = await conn.query(
          `SELECT \`teacherId\`, \`allowanceTypeId\`, COUNT(*) AS n FROM \`TeacherAllowance\` GROUP BY \`teacherId\`, \`allowanceTypeId\` HAVING n > 1`,
        ) as any;
        if ((dups as unknown[]).length) {
          console.warn(`[migrate] TeacherAllowance key uq_teacher_type NOT added: ${(dups as unknown[]).length} person/type pair(s) have more than one row. Fix them in the staff records, then restart.`);
        } else {
          await conn.execute(`ALTER TABLE \`TeacherAllowance\` ADD UNIQUE KEY \`uq_teacher_type\` (\`teacherId\`, \`allowanceTypeId\`)`);
          console.log('[migrate] Added TeacherAllowance key uq_teacher_type');
        }
      }
    } catch (e: any) {
      if (e?.code !== 'ER_NO_SUCH_TABLE') console.warn('[migrate] TeacherAllowance key skipped:', e.message);
    }

    // Phase 2e3: a starting rating scale, so step 3 of "Add criterion" always has one to pick.
    try {
      await ensureStarterRatingScale();
    } catch (e: any) {
      console.warn('[migrate] Starter rating scale skipped:', e.message);
    }

    // Phase 2f: purchase requests gained an approval step (APPROVED) and a
    // teacher's own withdraw (CANCELLED); the log gained matching kinds.
    // MODIFY COLUMN is idempotent.
    try {
      await conn.execute(
        `ALTER TABLE \`PurchaseRequest\` MODIFY \`status\`
         ENUM('REQUESTED','APPROVED','BOUGHT','NOT_BUYING','CANCELLED') NOT NULL DEFAULT 'REQUESTED'`,
      );
      await conn.execute(
        `ALTER TABLE \`PurchaseRequestLog\` MODIFY \`kind\`
         ENUM('REQUESTED','EDITED','CANCELLED','APPROVED','BOUGHT','BACK_TO_LIST','NOT_BUYING','COST','NOTE') NOT NULL`,
      );
      console.log('[migrate] Verified PurchaseRequest status / log kinds include the approval step');
    } catch (e: any) {
      console.warn('[migrate] Failed to enforce PurchaseRequest enums:', e.message);
    }

    // Phase 3: seed default category groups & categories if none exist
    const [[{ cnt }]] = await conn.execute(`SELECT COUNT(*) AS cnt FROM \`OperatingCostCategoryGroup\``) as any;
    if (Number(cnt) === 0) {
      const G_ADMIN = 'oc-group-0001-0000-0000-000000000001';
      const G_SALES = 'oc-group-0002-0000-0000-000000000002';
      const G_HR    = 'oc-group-0003-0000-0000-000000000003';

      await conn.execute(`INSERT IGNORE INTO \`OperatingCostCategoryGroup\` (\`id\`,\`name\`,\`sortOrder\`,\`isProtected\`,\`createdAt\`,\`updatedAt\`) VALUES
        ('${G_ADMIN}', 'Administrative',       10, 0, NOW(3), NOW(3)),
        ('${G_SALES}', 'Sales & Distribution', 20, 0, NOW(3), NOW(3)),
        ('${G_HR}',    'HR Benefits',          30, 1, NOW(3), NOW(3))`);

      await conn.execute(`INSERT IGNORE INTO \`OperatingCostCategory\` (\`id\`,\`name\`,\`groupId\`,\`sortOrder\`,\`createdAt\`,\`updatedAt\`) VALUES
        ('oc-cat-adm-001','Tel, Fax, H/P and Internet',  '${G_ADMIN}', 10,  NOW(3),NOW(3)),
        ('oc-cat-adm-002','Printing & Stationery',        '${G_ADMIN}', 20,  NOW(3),NOW(3)),
        ('oc-cat-adm-003','Postage & Courier',            '${G_ADMIN}', 30,  NOW(3),NOW(3)),
        ('oc-cat-adm-004','Toll & Parking',               '${G_ADMIN}', 40,  NOW(3),NOW(3)),
        ('oc-cat-adm-005','Petrol',                       '${G_ADMIN}', 50,  NOW(3),NOW(3)),
        ('oc-cat-adm-006','Upkeep of Motor Vehicle',      '${G_ADMIN}', 60,  NOW(3),NOW(3)),
        ('oc-cat-adm-007','Upkeep of Office Equipment',   '${G_ADMIN}', 70,  NOW(3),NOW(3)),
        ('oc-cat-adm-008','Upkeep of Office',             '${G_ADMIN}', 80,  NOW(3),NOW(3)),
        ('oc-cat-adm-009','Rental',                       '${G_ADMIN}', 90,  NOW(3),NOW(3)),
        ('oc-cat-adm-010','Water Filter',                 '${G_ADMIN}',100,  NOW(3),NOW(3)),
        ('oc-cat-adm-011','Road Tax & Insurance',         '${G_ADMIN}',110,  NOW(3),NOW(3)),
        ('oc-cat-adm-012','Assessment & Quit Rent',       '${G_ADMIN}',120,  NOW(3),NOW(3)),
        ('oc-cat-adm-013','License Fee / Stamping Fee',   '${G_ADMIN}',130,  NOW(3),NOW(3)),
        ('oc-cat-adm-014','Waste Collection',             '${G_ADMIN}',140,  NOW(3),NOW(3)),
        ('oc-cat-adm-015','Bank Charges',                 '${G_ADMIN}',150,  NOW(3),NOW(3)),
        ('oc-cat-adm-016','Depreciation of Fixed Assets', '${G_ADMIN}',160,  NOW(3),NOW(3)),
        ('oc-cat-adm-017','Secretary Fee',                '${G_ADMIN}',170,  NOW(3),NOW(3)),
        ('oc-cat-adm-018','Cleaning Expenses',            '${G_ADMIN}',180,  NOW(3),NOW(3)),
        ('oc-cat-adm-019','Bank Interest',                '${G_ADMIN}',190,  NOW(3),NOW(3)),
        ('oc-cat-sal-001','Event Fee',                    '${G_SALES}', 10,  NOW(3),NOW(3)),
        ('oc-cat-sal-002','Training Fee',                 '${G_SALES}', 20,  NOW(3),NOW(3)),
        ('oc-cat-sal-003','Advertisement',                '${G_SALES}', 30,  NOW(3),NOW(3)),
        ('oc-cat-sal-004','Travelling',                   '${G_SALES}', 40,  NOW(3),NOW(3)),
        ('oc-cat-sal-005','Transportation',               '${G_SALES}', 50,  NOW(3),NOW(3)),
        ('oc-cat-sal-006','Subscription Fee',             '${G_SALES}', 60,  NOW(3),NOW(3)),
        ('oc-cat-sal-007','Photoshoot',                   '${G_SALES}', 70,  NOW(3),NOW(3)),
        ('oc-cat-hr-001', 'EPF',                          '${G_HR}',    10,  NOW(3),NOW(3)),
        ('oc-cat-hr-002', 'SOCSO',                        '${G_HR}',    20,  NOW(3),NOW(3)),
        ('oc-cat-hr-003', 'EIS',                          '${G_HR}',    30,  NOW(3),NOW(3)),
        ('oc-cat-hr-004', 'Medical Benefits',             '${G_HR}',    40,  NOW(3),NOW(3)),
        ('oc-cat-hr-005', 'Staff Welfare',                '${G_HR}',    50,  NOW(3),NOW(3))`);

      console.log('[migrate] Seeded default operating cost groups and categories');
    }

    // Phase 4: backfill initial career records so every teacher's position
    // history starts at their join date. Done via two lookups + in-memory
    // reconciliation to avoid cross-table JOIN collation issues.
    const [allTeacherRows] = await conn.execute<any[]>(
      `SELECT id, positionId, level, createdAt FROM \`Teacher\`
       WHERE positionId IS NOT NULL AND createdAt IS NOT NULL`
    );
    const [earliestRows] = await conn.execute<any[]>(
      `SELECT teacherId, MIN(effectiveDate) AS earliest
       FROM \`CareerRecord\` GROUP BY teacherId`
    );
    const earliestByTeacher = new Map<string, Date>();
    for (const r of earliestRows) earliestByTeacher.set(r.teacherId, new Date(r.earliest));
    let seededCount = 0;
    for (const t of allTeacherRows) {
      const joinDate = new Date(t.createdAt);
      const earliest = earliestByTeacher.get(t.id);
      if (earliest && earliest <= joinDate) continue; // already covered
      const recordId = `car-${String(t.id).substring(0, 8)}-seed-${Date.now().toString(36)}-${seededCount}`;
      await conn.execute(
        `INSERT INTO \`CareerRecord\` (id, teacherId, positionId, level, effectiveDate, notes, createdAt)
         VALUES (?, ?, ?, ?, ?, NULL, ?)`,
        [recordId, t.id, t.positionId, t.level ?? 0, joinDate, joinDate],
      );
      seededCount++;
    }
    if (seededCount > 0) {
      console.log(`[migrate] Seeded initial CareerRecord for ${seededCount} teacher(s)`);
    }

    // Phase 4a: seed default mission categories + loosen the legacy enum.
    // Categories are admin-managed now; the 5 originals are seeded so
    // existing missions continue to resolve. Idempotent — INSERT IGNORE
    // skips rows already present.
    try {
      await conn.execute(
        `ALTER TABLE \`CareerMission\` MODIFY \`category\` VARCHAR(50) NOT NULL`,
      );
    } catch (e: any) {
      // Column might not exist yet on a fresh DB (table just got created
      // with the new VARCHAR shape). Anything else, surface.
      if (e?.code !== 'ER_BAD_FIELD_ERROR' && e?.code !== 'ER_NO_SUCH_TABLE') {
        console.warn('[migrate] CareerMission.category MODIFY skipped:', e.message);
      }
    }
    type CategorySeed = { code: string; name: string; achievementName: string; icon: string; color: string; description: string };
    const DEFAULT_CATEGORIES: CategorySeed[] = [
      { code: 'CLASSROOM',  name: 'Classroom',  achievementName: 'Classroom Leader',           icon: 'faRoad',           color: '#1e40af', description: 'Demonstrated independent classroom routines and lesson delivery.' },
      { code: 'SOP',        name: 'SOP',        achievementName: 'SOP Reliable',               icon: 'faClipboardCheck', color: '#0e7490', description: 'Reliably follows school standard operating procedures.' },
      { code: 'EVENT',      name: 'Event',      achievementName: 'Event Leader',               icon: 'faCalendarDays',   color: '#9a3412', description: 'Plans and leads school events end-to-end.' },
      { code: 'PARENT',     name: 'Parent',     achievementName: 'Parent Communication Ready', icon: 'faPeopleArrows',   color: '#86198f', description: 'Owns parent relationships with confidence.' },
      { code: 'LEADERSHIP', name: 'Leadership', achievementName: 'Team Builder',               icon: 'faStar',           color: '#92400e', description: 'Mentors and develops other teachers.' },
    ];
    let seededCategoryCount = 0;
    for (let i = 0; i < DEFAULT_CATEGORIES.length; i++) {
      const c = DEFAULT_CATEGORIES[i];
      const [res] = await conn.execute<any>(
        `INSERT IGNORE INTO \`MissionCategory\`
          (\`code\`, \`name\`, \`achievementName\`, \`description\`, \`icon\`, \`color\`, \`sortOrder\`, \`createdAt\`, \`updatedAt\`)
         VALUES (?, ?, ?, ?, ?, ?, ?, NOW(3), NOW(3))`,
        [c.code, c.name, c.achievementName, c.description, c.icon, c.color, i],
      );
      if (res?.affectedRows > 0) seededCategoryCount++;
    }
    if (seededCategoryCount > 0) {
      console.log(`[migrate] Seeded ${seededCategoryCount} default MissionCategory row(s)`);
    }

    // Phase 4a-2: seed system-managed allowance types. The Compensation
    // page maps each per-teacher allowance row to a card by name and
    // uses the icon + isGuaranteed columns to drive the visual style.
    // Idempotent: lookup by name, only insert if missing.
    type AllowanceSeed = { name: string; icon: string; isGuaranteed: boolean; parentName?: string };
    const DEFAULT_ALLOWANCE_TYPES: AllowanceSeed[] = [
      { name: 'Attendance Allowance',          icon: 'calendar-check', isGuaranteed: false },
      { name: 'KPI Allowance',                 icon: 'gauge-high',     isGuaranteed: false },
      { name: 'Level Allowance',               icon: 'award',          isGuaranteed: true  },
      // Other Allowance is a category container; sub-types nest under
      // it via parentId. Listed before its children so the parent row
      // always exists when the child seed resolves the parent ID.
      { name: 'Other Allowance',               icon: 'gift',           isGuaranteed: true  },
      // Children of Other Allowance — these are system-managed (cannot
      // be deleted from the UI) but live under the Other category.
      { name: 'Qualification Allowance',       icon: 'graduation-cap', isGuaranteed: true,  parentName: 'Other Allowance' },
      { name: 'Training Completion Allowance', icon: 'book-open',      isGuaranteed: false, parentName: 'Other Allowance' },
    ];
    let seededAllowanceCount = 0;
    for (let i = 0; i < DEFAULT_ALLOWANCE_TYPES.length; i++) {
      const t = DEFAULT_ALLOWANCE_TYPES[i];
      // Resolve parentId (if this seed entry declares a parentName).
      let parentId: string | null = null;
      if (t.parentName) {
        const [parentRows] = await conn.execute<any>(
          'SELECT id FROM `AllowanceType` WHERE name = ? LIMIT 1',
          [t.parentName],
        );
        if (Array.isArray(parentRows) && parentRows.length > 0) {
          parentId = parentRows[0].id;
        }
      }
      const [existing] = await conn.execute<any>(
        'SELECT id FROM `AllowanceType` WHERE name = ? LIMIT 1',
        [t.name],
      );
      if (Array.isArray(existing) && existing.length === 0) {
        await conn.execute(
          'INSERT INTO `AllowanceType` (`id`, `name`, `isDefault`, `sortOrder`, `icon`, `isGuaranteed`, `parentId`, `createdAt`) VALUES (?, ?, 1, ?, ?, ?, ?, NOW(3))',
          [randomUUID(), t.name, i, t.icon, t.isGuaranteed ? 1 : 0, parentId],
        );
        seededAllowanceCount++;
      } else {
        // Existing row — refresh sortOrder + isDefault, and link
        // parentId if it's still null (avoids overwriting a manual
        // re-parent). icon/isGuaranteed only update if still at
        // column-default 'gift' (admin hasn't customized).
        await conn.execute(
          'UPDATE `AllowanceType` SET `isDefault` = 1, `sortOrder` = ?, `icon` = IF(`icon` = \'gift\' OR `icon` IS NULL, ?, `icon`), `isGuaranteed` = IF(`icon` = \'gift\' OR `icon` IS NULL, ?, `isGuaranteed`), `parentId` = COALESCE(`parentId`, ?) WHERE name = ?',
          [i, t.icon, t.isGuaranteed ? 1 : 0, parentId, t.name],
        );
      }
    }
    if (seededAllowanceCount > 0) {
      console.log(`[migrate] Seeded ${seededAllowanceCount} default AllowanceType row(s)`);
    }

    // Phase 4b: seed default career missions for each position. Idempotent:
    // we only seed a position if it has zero CareerMission rows (including
    // soft-deleted), so admin-deleted defaults won't reappear. The tier is
    // picked from the position name; positions whose name doesn't match a
    // known pattern get a generic intermediate set.
    type MissionSeed = {
      title: string;
      category: 'CLASSROOM' | 'SOP' | 'EVENT' | 'PARENT' | 'LEADERSHIP';
      difficulty: 'BASIC' | 'INTERMEDIATE' | 'ADVANCED';
      description: string;
      whyItMatters: string;
      evidenceRequirements: string;
      required: boolean;
      highPriority: boolean;
      requiresApproval: boolean;
    };
    const TIERS: Record<string, MissionSeed[]> = {
      entry: [
        { title: 'Master Classroom Routines',  category: 'CLASSROOM', difficulty: 'BASIC', required: true,  highPriority: true,  requiresApproval: true,
          description: 'Run daily classroom routines (arrival, transitions, departure) without supervisor prompting.',
          whyItMatters: 'Reliable routines are the foundation of every higher position. Without this, you can\'t take ownership of a class.',
          evidenceRequirements: 'Supervisor observation\nWeekly routine checklist\nVideo or photo of one transition' },
        { title: 'Complete SOP Onboarding',    category: 'SOP', difficulty: 'BASIC', required: true,  highPriority: true,  requiresApproval: true,
          description: 'Read and acknowledge all SOPs and pass the entry-level SOP quiz.',
          whyItMatters: 'Every promotion gate includes SOP compliance. Pass this once and the SOP track stays unblocked.',
          evidenceRequirements: 'Signed SOP acknowledgement\nSOP quiz score (≥80%)' },
        { title: 'Daily Reports to Parents',   category: 'PARENT', difficulty: 'BASIC', required: true,  highPriority: false, requiresApproval: false,
          description: 'Submit accurate daily reports for assigned students for 4 consecutive weeks.',
          whyItMatters: 'Consistent parent communication earns trust — it\'s the cheapest way to demonstrate you\'re ready for more responsibility.',
          evidenceRequirements: '4 weeks of submitted reports\nSpot-check by supervisor' },
        { title: 'Safety & Hygiene Checklist', category: 'SOP', difficulty: 'BASIC', required: true,  highPriority: false, requiresApproval: true,
          description: 'Pass the unannounced classroom safety & hygiene audit.',
          whyItMatters: 'Safety failures block all promotions. Demonstrating it once shows you can be trusted in a classroom alone.',
          evidenceRequirements: 'Audit pass certificate' },
        { title: 'Parent Greeting Protocol',   category: 'PARENT', difficulty: 'BASIC', required: false, highPriority: false, requiresApproval: false,
          description: 'Greet every parent by name during pickup/drop-off for one full week.',
          whyItMatters: 'A small but visible signal that you\'re ready to own parent relationships.',
          evidenceRequirements: 'Supervisor observation' },
      ],
      junior: [
        { title: 'Lead a Lesson',                  category: 'CLASSROOM', difficulty: 'INTERMEDIATE', required: true, highPriority: true,  requiresApproval: true,
          description: 'Plan and lead a full lesson independently with supervisor observation.',
          whyItMatters: 'Independent lesson delivery is the single biggest gap between Junior and Senior. Closing it makes the next promotion conversation easy.',
          evidenceRequirements: 'Lesson plan\nObservation feedback form\nStudent work samples' },
        { title: 'Manage Behaviour Independently', category: 'CLASSROOM', difficulty: 'INTERMEDIATE', required: true, highPriority: true,  requiresApproval: true,
          description: 'Resolve a behaviour incident independently using the school behaviour framework.',
          whyItMatters: 'Senior teachers can\'t escalate every incident. Proving you can handle one signals readiness for class ownership.',
          evidenceRequirements: 'Incident report\nResolution outcome' },
        { title: 'Conduct Parent-Teacher Update',  category: 'PARENT', difficulty: 'INTERMEDIATE', required: true, highPriority: false, requiresApproval: true,
          description: 'Lead a one-on-one parent update meeting with prepared talking points.',
          whyItMatters: 'Direct parent dialogue is required at the next stage. Practice now while a supervisor is observing.',
          evidenceRequirements: 'Meeting notes\nParent feedback' },
        { title: 'Assist in a School Event',       category: 'EVENT', difficulty: 'BASIC', required: true, highPriority: false, requiresApproval: false,
          description: 'Take a named role in a school event (set-up, station lead, runner).',
          whyItMatters: 'Event support is how Senior teachers earn the right to lead one. Start small.',
          evidenceRequirements: 'Event role assignment\nPost-event reflection' },
        { title: 'Pass SOP Spot Check',            category: 'SOP', difficulty: 'INTERMEDIATE', required: true, highPriority: false, requiresApproval: true,
          description: 'Pass two unannounced SOP spot checks within a quarter.',
          whyItMatters: 'SOP reliability is non-negotiable for class ownership. Two consecutive passes prove this isn\'t a fluke.',
          evidenceRequirements: 'Spot-check pass records (×2)' },
      ],
      senior: [
        { title: 'Run a Class Independently',     category: 'CLASSROOM', difficulty: 'ADVANCED', required: true, highPriority: true,  requiresApproval: true,
          description: 'Take full ownership of a class for one term — planning, execution, parent comms, reporting.',
          whyItMatters: 'Supervisors are evaluated on team output. Owning a class proves you can be evaluated on it instead of supervised through it.',
          evidenceRequirements: 'Term plan\nMidterm review\nEnd-of-term parent feedback' },
        { title: 'Lead a Parent Conference',      category: 'PARENT', difficulty: 'ADVANCED', required: true, highPriority: true,  requiresApproval: true,
          description: 'Run a structured parent conference covering progress, next-term goals, and concerns.',
          whyItMatters: 'Parent conferences are a Supervisor-level signal. Closing one cleanly is the cheapest way to demonstrate readiness.',
          evidenceRequirements: 'Conference agenda\nParent sign-off\nNotes' },
        { title: 'Co-Lead a School Event',        category: 'EVENT', difficulty: 'INTERMEDIATE', required: true, highPriority: false, requiresApproval: true,
          description: 'Co-own the planning + execution of a school event with another senior.',
          whyItMatters: 'Demonstrates you can plan and ship something bigger than your own class — a hard requirement at Supervisor level.',
          evidenceRequirements: 'Event plan\nBudget reconciliation\nPost-event report' },
        { title: 'Mentor a Junior Teacher',       category: 'LEADERSHIP', difficulty: 'INTERMEDIATE', required: true, highPriority: true,  requiresApproval: true,
          description: 'Mentor a junior teacher through their onboarding for at least one month.',
          whyItMatters: 'Supervisors\' main lever is uplifting the team. Mentorship is the proof you can do it.',
          evidenceRequirements: 'Mentee progress log\nWeekly 1:1 notes' },
        { title: 'Curriculum Contribution',       category: 'CLASSROOM', difficulty: 'ADVANCED', required: false, highPriority: false, requiresApproval: true,
          description: 'Propose and ship a curriculum improvement adopted by the school.',
          whyItMatters: 'Optional, but a strong signal of going beyond your current scope — pulls a future Shadow Principal review.',
          evidenceRequirements: 'Proposal doc\nAdoption decision' },
      ],
      supervisor: [
        { title: 'Manage Class Schedule',          category: 'LEADERSHIP', difficulty: 'INTERMEDIATE', required: true, highPriority: false, requiresApproval: true,
          description: 'Build and maintain the weekly class schedule across teachers and rooms.',
          whyItMatters: 'Operational ownership is core to the next stage. Schedule conflicts that you resolved are the easiest evidence to produce.',
          evidenceRequirements: 'Approved weekly schedule\nConflict resolution notes' },
        { title: 'Conduct Team Briefings',         category: 'LEADERSHIP', difficulty: 'INTERMEDIATE', required: true, highPriority: true,  requiresApproval: true,
          description: 'Lead the daily/weekly team briefing for one full month.',
          whyItMatters: 'Setting team rhythm is what Shadow Principals do daily. Practicing this with a smaller team builds the muscle.',
          evidenceRequirements: 'Briefing agenda samples\nAttendance log' },
        { title: 'Resolve Parent Escalation',      category: 'PARENT', difficulty: 'ADVANCED', required: true, highPriority: true,  requiresApproval: true,
          description: 'Own a parent escalation end-to-end — diagnosis, resolution, follow-up.',
          whyItMatters: 'Principals own outcomes when teachers can\'t close a parent issue. Show you\'re the one those issues stop with.',
          evidenceRequirements: 'Escalation case file\nResolution sign-off' },
        { title: 'Lead a School Event',            category: 'EVENT', difficulty: 'ADVANCED', required: true, highPriority: false, requiresApproval: true,
          description: 'Be the lead organiser for a major school event.',
          whyItMatters: 'Solo event leadership demonstrates readiness for cross-team accountability — the threshold for Shadow Principal.',
          evidenceRequirements: 'Event plan\nPost-event report\nParent feedback summary' },
        { title: 'SOP Audit Lead',                 category: 'SOP', difficulty: 'ADVANCED', required: true, highPriority: false, requiresApproval: true,
          description: 'Lead a quarterly SOP audit across at least three classrooms.',
          whyItMatters: 'Auditing is a leadership skill. Doing one well surfaces what your future self will need to fix.',
          evidenceRequirements: 'Audit checklist used\nFindings + remediation plan' },
        { title: 'Train a New Teacher',            category: 'LEADERSHIP', difficulty: 'ADVANCED', required: true, highPriority: true,  requiresApproval: true,
          description: 'Take a new hire from day-1 to fully independent within one month.',
          whyItMatters: 'Hiring impact compounds. Showing you can ramp someone up is what makes a Shadow Principal worth promoting.',
          evidenceRequirements: 'Training plan\nNew hire sign-off' },
      ],
      shadow: [
        { title: 'Run Weekly Operations',          category: 'LEADERSHIP', difficulty: 'ADVANCED', required: true, highPriority: true,  requiresApproval: true,
          description: 'Operate the school for one full week as acting principal.',
          whyItMatters: 'The strongest possible signal that you\'re ready for the principal seat.',
          evidenceRequirements: 'Operations log\nIssue resolution log\nPrincipal sign-off' },
        { title: 'Lead a Hiring Round',            category: 'LEADERSHIP', difficulty: 'ADVANCED', required: true, highPriority: true,  requiresApproval: true,
          description: 'Own a complete hiring round — JD, sourcing, interviews, offer.',
          whyItMatters: 'Principals own the team they inherit. Building yours starts here.',
          evidenceRequirements: 'Hiring scorecard\nFinal hire decision memo' },
        { title: 'Drive a Strategic Initiative',   category: 'LEADERSHIP', difficulty: 'ADVANCED', required: true, highPriority: false, requiresApproval: true,
          description: 'Take a strategic initiative from proposal to full rollout.',
          whyItMatters: 'Demonstrates you can move the school forward, not just run it day-to-day.',
          evidenceRequirements: 'Initiative proposal\nKPIs achieved' },
        { title: 'Parent Community Building',      category: 'PARENT', difficulty: 'ADVANCED', required: true, highPriority: false, requiresApproval: true,
          description: 'Build or grow a parent community programme (e.g. PTA, parent committee).',
          whyItMatters: 'Long-term parent retention is a Principal-level outcome. Lay the foundation now.',
          evidenceRequirements: 'Programme charter\nParticipation metrics' },
        { title: 'Quality Audit Across Classes',   category: 'SOP', difficulty: 'ADVANCED', required: true, highPriority: false, requiresApproval: true,
          description: 'Lead a school-wide quality audit and present findings to leadership.',
          whyItMatters: 'Top-down accountability is the principal\'s job. Practice it once before you own it.',
          evidenceRequirements: 'Audit report\nPresentation deck' },
      ],
      generic: [
        { title: 'Capability Mission 1',  category: 'CLASSROOM', difficulty: 'INTERMEDIATE', required: true, highPriority: true,  requiresApproval: true,
          description: 'Edit me — describe what success looks like at this position level.',
          whyItMatters: 'Edit me — explain why completing this is what unlocks the next position.',
          evidenceRequirements: 'Edit me' },
        { title: 'Capability Mission 2',  category: 'SOP', difficulty: 'INTERMEDIATE', required: true, highPriority: false, requiresApproval: true,
          description: 'Edit me.',
          whyItMatters: 'Edit me.',
          evidenceRequirements: 'Edit me' },
        { title: 'Capability Mission 3',  category: 'LEADERSHIP', difficulty: 'INTERMEDIATE', required: true, highPriority: false, requiresApproval: true,
          description: 'Edit me.',
          whyItMatters: 'Edit me.',
          evidenceRequirements: 'Edit me' },
      ],
    };

    // Phase 4b-extra: top-up missions per tier. Inserted with deterministic
    // IDs (`mx-${positionId}-${n}`) so this phase is idempotent and admin
    // deletions stay sticky (INSERT IGNORE skips when the row already exists,
    // even soft-deleted). Adding more missions to TIER_EXTRAS later will
    // automatically seed them on the next boot.
    const TIER_EXTRAS: Record<string, MissionSeed[]> = {
      entry: [
        { title: 'Document Daily Activities',  category: 'CLASSROOM', difficulty: 'BASIC', required: true, highPriority: false, requiresApproval: false,
          description: 'Maintain a daily classroom activity log for one full month.',
          whyItMatters: 'Documentation discipline carries forward — it\'s what makes parent updates and senior reviews fast later on.',
          evidenceRequirements: '4 weeks of daily logs\nSupervisor sign-off' },
        { title: 'First-Aid Awareness',        category: 'SOP', difficulty: 'BASIC', required: true, highPriority: false, requiresApproval: true,
          description: 'Complete the first-aid orientation and pass the basic emergency response check.',
          whyItMatters: 'Children\'s safety is the school\'s number-one obligation. Knowing what to do in the first 60 seconds is non-negotiable.',
          evidenceRequirements: 'First-aid orientation certificate\nEmergency drill participation' },
        { title: 'Observe a Senior Teacher',   category: 'CLASSROOM', difficulty: 'BASIC', required: false, highPriority: false, requiresApproval: false,
          description: 'Shadow a senior teacher for one full day and capture three takeaways.',
          whyItMatters: 'Watching how someone runs the room cuts months off your own learning curve.',
          evidenceRequirements: 'Observation notes\nThree takeaways shared with supervisor' },
        { title: 'Build a Classroom Resource', category: 'CLASSROOM', difficulty: 'BASIC', required: false, highPriority: false, requiresApproval: false,
          description: 'Create a reusable classroom resource (visual aid, activity sheet, or song pack).',
          whyItMatters: 'Small contributions early signal that you take ownership beyond your assigned tasks.',
          evidenceRequirements: 'Resource shared in team folder' },
        { title: 'Greet Parents at Drop-Off',  category: 'PARENT', difficulty: 'BASIC', required: false, highPriority: false, requiresApproval: false,
          description: 'Lead morning drop-off greetings for one full week.',
          whyItMatters: 'Parents read the front door — being visible there builds trust before you say a word.',
          evidenceRequirements: 'Supervisor observation\nParent feedback (informal)' },
      ],
      junior: [
        { title: 'Run a Small-Group Activity',     category: 'CLASSROOM', difficulty: 'INTERMEDIATE', required: true, highPriority: false, requiresApproval: true,
          description: 'Plan and run a structured small-group learning activity.',
          whyItMatters: 'Differentiated group work is where Junior teachers prove they can handle attention split across students.',
          evidenceRequirements: 'Activity plan\nSupervisor observation\nStudent output samples' },
        { title: 'Document Behaviour Patterns',    category: 'CLASSROOM', difficulty: 'INTERMEDIATE', required: true, highPriority: false, requiresApproval: false,
          description: 'Track and document behaviour patterns for two students over two weeks.',
          whyItMatters: 'Pattern-spotting is the precursor to intervention. Senior teachers are expected to do this without prompting.',
          evidenceRequirements: 'Behaviour log\nPattern summary\nSupervisor review' },
        { title: 'Lead a Story Session',           category: 'CLASSROOM', difficulty: 'BASIC', required: false, highPriority: false, requiresApproval: false,
          description: 'Lead a full circle-time story session with engagement activities.',
          whyItMatters: 'Story-time leadership is low-risk practice for whole-class delivery.',
          evidenceRequirements: 'Session plan\nPeer or supervisor observation' },
        { title: 'Co-design a Lesson Plan',        category: 'CLASSROOM', difficulty: 'INTERMEDIATE', required: false, highPriority: false, requiresApproval: true,
          description: 'Co-design a lesson plan with a senior teacher and deliver it together.',
          whyItMatters: 'Co-design is faster than going solo and exposes you to a senior\'s thought process.',
          evidenceRequirements: 'Joint lesson plan\nDelivery notes' },
        { title: 'Contribute to Parent Newsletter', category: 'PARENT', difficulty: 'BASIC', required: false, highPriority: false, requiresApproval: false,
          description: 'Write a published section in the monthly parent newsletter.',
          whyItMatters: 'Public-facing writing forces clarity — and gets your name in front of parents.',
          evidenceRequirements: 'Published newsletter section' },
        // — Required mission top-up (index 5 onward). Lifts the
        // junior tier above 4 required missions so the Mission Board
        // pagination (pageSize: 4) actually shows multiple pages.
        { title: 'Run a Parent Conference',         category: 'PARENT', difficulty: 'INTERMEDIATE', required: true, highPriority: false, requiresApproval: true,
          description: 'Lead a one-on-one parent conference covering a student\'s progress and next steps.',
          whyItMatters: 'Parent conferences expose every gap in your observation + communication craft. Doing one well is the strongest single signal of senior readiness.',
          evidenceRequirements: 'Pre-meeting prep notes\nConference summary\nParent feedback' },
        { title: 'Lead a Themed Week',              category: 'CLASSROOM', difficulty: 'INTERMEDIATE', required: true, highPriority: false, requiresApproval: true,
          description: 'Plan and run a full themed week across all daily lessons and activities.',
          whyItMatters: 'A themed week stretches you from single-lesson delivery to a coherent narrative across five days — the building block of senior planning.',
          evidenceRequirements: 'Theme plan\nDaily activity log\nReflection on what worked' },
        { title: 'Maintain Daily Class Routine',    category: 'SOP', difficulty: 'BASIC', required: true, highPriority: false, requiresApproval: false,
          description: 'Run the full daily class routine (arrival, transitions, dismissal) without supervisor prompts for two weeks.',
          whyItMatters: 'Routine discipline is invisible when it works and obvious when it breaks. Owning it lifts the whole class\'s baseline.',
          evidenceRequirements: 'Routine checklist\nSupervisor observation' },
        { title: 'Run a Safety Drill',              category: 'SOP', difficulty: 'BASIC', required: true, highPriority: false, requiresApproval: true,
          description: 'Lead a fire / lockdown / emergency drill for your class.',
          whyItMatters: 'Calm leadership under simulated stress is the rehearsal for the real moment. Junior teachers earn trust by owning these drills.',
          evidenceRequirements: 'Drill plan\nIncident-style debrief\nSupervisor sign-off' },
        { title: 'Submit a Class Reflection',       category: 'CLASSROOM', difficulty: 'BASIC', required: true, highPriority: false, requiresApproval: false,
          description: 'Write a monthly class reflection covering wins, struggles, and one change you\'ll try next month.',
          whyItMatters: 'Reflection turns experience into skill. Senior teachers do this instinctively; juniors build the habit.',
          evidenceRequirements: 'Monthly reflection document\nSupervisor 1:1 discussion' },
      ],
      senior: [
        { title: 'Lead a Field Trip',                  category: 'EVENT', difficulty: 'ADVANCED', required: true, highPriority: false, requiresApproval: true,
          description: 'Be the lead organiser for an off-campus field trip — logistics, safety plan, parent comms.',
          whyItMatters: 'Off-site responsibility is a step up in trust. Doing one cleanly is hard evidence of operational maturity.',
          evidenceRequirements: 'Trip plan\nRisk assessment\nPost-trip debrief' },
        { title: 'Manage Class Substitution',          category: 'CLASSROOM', difficulty: 'INTERMEDIATE', required: true, highPriority: false, requiresApproval: false,
          description: 'Cover another teacher\'s class for one full week without disruption to learning.',
          whyItMatters: 'Substitution requires holding the room with no ramp-up time — a real test of preparedness.',
          evidenceRequirements: 'Sub plan\nDaily handover notes\nSupervisor sign-off' },
        { title: 'Conduct a Peer Skill Workshop',      category: 'LEADERSHIP', difficulty: 'INTERMEDIATE', required: true, highPriority: false, requiresApproval: true,
          description: 'Design and run a 30-minute skill workshop for the teaching team.',
          whyItMatters: 'Teaching adults is a leadership skill. A workshop is the smallest version of leading the team.',
          evidenceRequirements: 'Workshop deck\nAttendance + feedback' },
        { title: 'Author a Best-Practice Guide',       category: 'SOP', difficulty: 'INTERMEDIATE', required: false, highPriority: false, requiresApproval: true,
          description: 'Write a one-page best-practice guide adopted by the team.',
          whyItMatters: 'Codifying knowledge moves you from "operator" to "system builder".',
          evidenceRequirements: 'Published guide\nAdoption sign-off' },
        { title: 'Coach a Difficult Behaviour Case',   category: 'CLASSROOM', difficulty: 'ADVANCED', required: false, highPriority: false, requiresApproval: true,
          description: 'Lead a behaviour intervention plan for a complex case with measurable progress.',
          whyItMatters: 'Hard behaviour cases are what separate good teachers from leaders. Closing one is the strongest possible signal.',
          evidenceRequirements: 'Intervention plan\nProgress metrics\nSupervisor review' },
      ],
      supervisor: [
        { title: 'Run Recruitment Screening',     category: 'LEADERSHIP', difficulty: 'INTERMEDIATE', required: true, highPriority: false, requiresApproval: true,
          description: 'Screen and shortlist candidates for an open teaching role.',
          whyItMatters: 'Hiring is the highest-leverage activity in a school. Getting reps as a screener prepares you to own the call later.',
          evidenceRequirements: 'Screening rubric\nShortlist memo' },
        { title: 'Plan Term Curriculum',          category: 'CLASSROOM', difficulty: 'ADVANCED', required: true, highPriority: false, requiresApproval: true,
          description: 'Design the curriculum arc for one full term across multiple classes.',
          whyItMatters: 'Cross-class planning is what unlocks Shadow Principal — it\'s the first time you optimise across, not within, a class.',
          evidenceRequirements: 'Curriculum plan\nClass-team review notes' },
        { title: 'Coach Two Mentees Concurrently', category: 'LEADERSHIP', difficulty: 'ADVANCED', required: false, highPriority: false, requiresApproval: true,
          description: 'Mentor two junior teachers in parallel for one term.',
          whyItMatters: 'Parallel mentorship tests your ability to scale your influence — exactly what the next stage demands.',
          evidenceRequirements: 'Mentee plans\nWeekly 1:1 logs\nMentee outcomes' },
        { title: 'Build a Department KPI Report', category: 'LEADERSHIP', difficulty: 'INTERMEDIATE', required: false, highPriority: false, requiresApproval: true,
          description: 'Define department KPIs and produce a quarterly report.',
          whyItMatters: 'What gets measured gets managed. Defining the measures is half the leadership.',
          evidenceRequirements: 'KPI definition doc\nQ-end report' },
      ],
      shadow: [
        { title: 'Cover Principal Absence',         category: 'LEADERSHIP', difficulty: 'ADVANCED', required: true, highPriority: true, requiresApproval: true,
          description: 'Be the named cover when the principal is away (planned absence ≥ 3 days).',
          whyItMatters: 'Cover is the rehearsal for the actual seat. Closing one cleanly is the strongest possible promotion signal.',
          evidenceRequirements: 'Cover handover doc\nIssue resolution log\nPrincipal sign-off' },
        { title: 'Lead a Crisis Response',          category: 'SOP', difficulty: 'ADVANCED', required: true, highPriority: false, requiresApproval: true,
          description: 'Lead the response to a real or simulated crisis (safety, parent, operational).',
          whyItMatters: 'Crisis leadership is what parents remember. Doing one well is what makes principal succession credible.',
          evidenceRequirements: 'Incident timeline\nResponse decisions\nPost-incident review' },
        { title: 'Build the Annual Calendar',       category: 'EVENT', difficulty: 'ADVANCED', required: false, highPriority: false, requiresApproval: true,
          description: 'Design the school\'s full annual event + academic calendar.',
          whyItMatters: 'Annual planning is a Principal-level deliverable. Ship one to remove ambiguity about your readiness.',
          evidenceRequirements: 'Annual calendar published\nLeadership sign-off' },
        { title: 'Run a Parent Town Hall',          category: 'PARENT', difficulty: 'ADVANCED', required: false, highPriority: false, requiresApproval: true,
          description: 'Host a parent town hall covering school direction, Q&A, and feedback collection.',
          whyItMatters: 'Town halls are the principal\'s most public moment. Practicing once removes the fear when it matters.',
          evidenceRequirements: 'Town hall agenda\nQ&A summary\nFollow-up actions' },
        { title: 'Negotiate a Vendor Contract',     category: 'LEADERSHIP', difficulty: 'INTERMEDIATE', required: false, highPriority: false, requiresApproval: true,
          description: 'Negotiate or renew a vendor contract for the school.',
          whyItMatters: 'Commercial confidence rounds out the operator. Principals own these calls — get reps now.',
          evidenceRequirements: 'Negotiated terms\nFinance sign-off' },
      ],
      generic: [],
    };
    function pickTier(positionName: string): keyof typeof TIERS | null {
      const n = positionName.toLowerCase();
      // Final stage — no missions seeded.
      if (/principal/.test(n) && !/shadow/.test(n)) return null;
      if (/shadow\s*principal/.test(n)) return 'shadow';
      if (/supervisor/.test(n)) return 'supervisor';
      if (/senior/.test(n)) return 'senior';
      if (/junior|staff/.test(n)) return 'junior';
      if (/assistant|trainee|intern/.test(n)) return 'entry';
      return 'generic';
    }
    const [allPositionRows] = await conn.execute<any[]>(
      `SELECT positionId, name FROM \`Position\``,
    );
    let seededMissionCount = 0;
    for (const p of allPositionRows) {
      // Count includes soft-deleted rows so admin deletions are sticky.
      const [[{ cnt: existing }]] = await conn.execute(
        `SELECT COUNT(*) AS cnt FROM \`CareerMission\` WHERE positionId = ?`,
        [p.positionId],
      ) as any;
      if (Number(existing) > 0) continue;
      const tierKey = pickTier(p.name);
      if (!tierKey) continue;
      const tier = TIERS[tierKey];
      for (let i = 0; i < tier.length; i++) {
        const m = tier[i];
        const id = randomUUID();
        await conn.execute(
          `INSERT INTO \`CareerMission\`
            (id, positionId, title, category, description, whyItMatters, difficulty, evidenceRequirements,
             required, highPriority, requiresApproval, displayOrder, deletedAt, createdAt, updatedAt)
           VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, NULL, NOW(3), NOW(3))`,
          [id, p.positionId, m.title, m.category, m.description, m.whyItMatters, m.difficulty, m.evidenceRequirements,
           m.required ? 1 : 0, m.highPriority ? 1 : 0, m.requiresApproval ? 1 : 0, i],
        );
        seededMissionCount++;
      }
    }
    if (seededMissionCount > 0) {
      console.log(`[migrate] Seeded ${seededMissionCount} default CareerMission(s) across ${allPositionRows.length} position(s)`);
    }

    // Top-up: insert TIER_EXTRAS missions with deterministic IDs. INSERT
    // IGNORE means re-runs are no-ops, and admin deletions stay sticky
    // because the soft-deleted row keeps the PK occupied.
    let topUpCount = 0;
    for (const p of allPositionRows) {
      const tierKey = pickTier(p.name);
      if (!tierKey) continue;
      const extras = TIER_EXTRAS[tierKey];
      if (!extras || extras.length === 0) continue;
      const baseOrder = TIERS[tierKey].length;
      for (let i = 0; i < extras.length; i++) {
        const m = extras[i];
        const id = `mx-${p.positionId}-${i}`;
        const [res] = await conn.execute<any>(
          `INSERT IGNORE INTO \`CareerMission\`
            (id, positionId, title, category, description, whyItMatters, difficulty, evidenceRequirements,
             required, highPriority, requiresApproval, displayOrder, deletedAt, createdAt, updatedAt)
           VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, NULL, NOW(3), NOW(3))`,
          [id, p.positionId, m.title, m.category, m.description, m.whyItMatters, m.difficulty, m.evidenceRequirements,
           m.required ? 1 : 0, m.highPriority ? 1 : 0, m.requiresApproval ? 1 : 0, baseOrder + i],
        );
        if (res?.affectedRows > 0) topUpCount++;
      }
    }
    if (topUpCount > 0) {
      console.log(`[migrate] Topped up ${topUpCount} extra CareerMission(s) across positions`);
    }

    // Phase 4c: seed Position roleFocus + description from the org-
    // chart job scope, written as the abilities a teacher unlocks at
    // each rank — first-person framing ("Set the school's strategic
    // direction…") so the description reads naturally regardless of
    // whether the rank is locked or earned. No UI prelude needed.
    //
    // The seed only fills rows where the column IS NULL so admin
    // edits are never overwritten. We ALSO unconditionally upgrade
    // legacy seed copy (matched by exact text) to the new wording so
    // users don't get stuck on the old, less-evocative descriptions.
    const POSITION_DESCRIPTIONS: { match: string[]; roleFocus: string; description: string; legacyDescriptions?: string[] }[] = [
      {
        match: ['principal'],
        roleFocus: 'Overall School Management',
        description: 'Set the school\'s strategic direction, define the policies that shape day-to-day practice, and keep every operation aligned with the school\'s vision and goals.',
        legacyDescriptions: [
          'Oversee all school operations, make strategic decisions, set policies, and ensure alignment with the school\'s vision and goals.',
        ],
      },
      {
        match: ['shadow principal'],
        roleFocus: 'School Management Support',
        description: 'Stand in for the Principal on significant decisions, consult on major strategic moves, and drive the implementation of school-wide policies.',
        legacyDescriptions: [
          'Assist the Principal, handle significant decisions, consult the principal for major strategic issues, and support policy implementation.',
        ],
      },
      {
        match: ['supervisor'],
        roleFocus: 'Daily Operations Oversight',
        description: 'Run daily school operations end to end, make calls on operational issues and staff management, and keep the Principal or Shadow Principal informed of anything significant.',
        legacyDescriptions: [
          'Manage daily school operations, make decisions on operational issues and staff management, and inform the Principal or Shadow Principal about significant actions.',
        ],
      },
      {
        match: ['senior teacher', 'senior ei'],
        roleFocus: 'Instructional Leadership',
        description: 'Set the bar for instructional practice, lead lesson planning and curriculum decisions, and keep your classroom aligned with school standards.',
        legacyDescriptions: [
          'Lead instructional practices, make decisions on lesson planning and curriculum, and ensure alignment with school standards.',
        ],
      },
      {
        match: ['junior teacher', 'junior ei'],
        roleFocus: 'Classroom Instruction',
        description: 'Own daily classroom instruction, escalate significant decisions to your Supervisor or Principal, and confidently put approved teaching strategies into practice.',
        legacyDescriptions: [
          'Handle classroom instruction, seek approval from Supervisor or Principal for significant decisions, and implement approved strategies.',
        ],
      },
      {
        match: ['assistant teacher', 'assistant ei'],
        roleFocus: 'Classroom Support',
        description: 'Support daily classroom activities, partner with the Junior Teacher to keep the room running, and seek approval before changing classroom operations.',
        legacyDescriptions: [
          'Support classroom activities, follow authority structure of Junior Teacher, and require approval for actions affecting classroom operations.',
        ],
      },
    ];
    let posFieldSeeded = 0;
    let posDescUpgraded = 0;
    for (const entry of POSITION_DESCRIPTIONS) {
      const placeholders = entry.match.map(() => '?').join(', ');
      // roleFocus — only fill when empty.
      const [rfRes] = await conn.execute<any>(
        `UPDATE \`Position\`
           SET roleFocus = ?
         WHERE roleFocus IS NULL
           AND LOWER(name) IN (${placeholders})`,
        [entry.roleFocus, ...entry.match],
      );
      if (rfRes?.affectedRows > 0) posFieldSeeded += rfRes.affectedRows;
      // description — only fill when empty.
      const [dRes] = await conn.execute<any>(
        `UPDATE \`Position\`
           SET description = ?
         WHERE description IS NULL
           AND LOWER(name) IN (${placeholders})`,
        [entry.description, ...entry.match],
      );
      if (dRes?.affectedRows > 0) posFieldSeeded += dRes.affectedRows;
      // Upgrade legacy seed copy → ability-flavoured wording. Only
      // touches rows whose description exactly matches a previous
      // seed string, so any admin-edited row is left alone.
      if (entry.legacyDescriptions && entry.legacyDescriptions.length > 0) {
        const legacyPlaceholders = entry.legacyDescriptions.map(() => '?').join(', ');
        const [upRes] = await conn.execute<any>(
          `UPDATE \`Position\`
             SET description = ?
           WHERE LOWER(name) IN (${placeholders})
             AND description IN (${legacyPlaceholders})`,
          [entry.description, ...entry.match, ...entry.legacyDescriptions],
        );
        if (upRes?.affectedRows > 0) posDescUpgraded += upRes.affectedRows;
      }
    }
    if (posDescUpgraded > 0) {
      console.log(`[migrate] Upgraded ${posDescUpgraded} Position description(s) to ability-style wording`);
    }
    // Earlier auto-migrate (pre-split) put the headline inside
    // description with a "\n" separator. Migrate those to the new
    // roleFocus column so the form shows them in the right field.
    try {
      const [splitRes] = await conn.execute<any>(
        `UPDATE \`Position\`
           SET roleFocus  = SUBSTRING_INDEX(description, '\\n', 1),
               description = TRIM(SUBSTRING(description, LENGTH(SUBSTRING_INDEX(description, '\\n', 1)) + 2))
         WHERE roleFocus IS NULL
           AND description IS NOT NULL
           AND description LIKE '%\\n%'`,
      );
      if (splitRes?.affectedRows > 0) {
        console.log(`[migrate] Split legacy combined description into roleFocus on ${splitRes.affectedRows} Position row(s)`);
      }
    } catch (e: any) {
      console.warn('[migrate] Position description split skipped:', e.message);
    }
    if (posFieldSeeded > 0) {
      console.log(`[migrate] Seeded roleFocus / description on ${posFieldSeeded} Position field(s)`);
    }

    // Phase 5: reconcile pre-existing lost-reason strings with the current
    // system-pinned labels. Each mapping rewrites historical strings — on any
    // fresh deployment the UPDATE is a no-op.
    const LOST_REASON_RENAMES: [from: string, to: string][] = [
      ["Didn't reply",                              'No response or declined appointment'],
      ["Didn't reply or didn't want appointment",   'No response or declined appointment'],
      ["Didn't attend the enquiry",                 'Missed appointment'],
      ["Didn't attend",                             'Missed appointment'],
      ['No show',                                   'Missed appointment'],
    ];
    for (const [from, to] of LOST_REASON_RENAMES) {
      const [res] = await conn.execute<any>(
        `UPDATE \`Lead\` SET \`lostReason\` = ? WHERE \`lostReason\` = ?`,
        [to, from],
      );
      if (res?.affectedRows > 0) {
        console.log(`[migrate] Renamed ${res.affectedRows} Lead(s) lostReason: "${from}" → "${to}"`);
      }
    }
    // Phase 5b: backfill LOST / REJECTED leads that have no stored reason.
    // The prior version of updateLead wiped lostReason whenever status moved
    // away from LOST — including transitions to REJECTED — so historical
    // REJECTED rows ended up with null reasons. A placeholder preserves the
    // "every rejected lead has a reason" invariant without inventing detail
    // we don't actually have.
    const [backfilled] = await conn.execute<any>(
      `UPDATE \`Lead\`
       SET \`lostReason\` = 'Reason not recorded'
       WHERE \`status\` IN ('LOST', 'REJECTED')
         AND (\`lostReason\` IS NULL OR \`lostReason\` = '')`,
    );
    if (backfilled?.affectedRows > 0) {
      console.log(`[migrate] Backfilled ${backfilled.affectedRows} LOST/REJECTED lead(s) with placeholder reason`);
    }

    // Strip any obsolete/renamed entries and current system labels from the
    // settings lost_reasons list. `getSettings` always re-prepends system
    // labels on read, so the stored form only needs the user-managed tail.
    const obsoleteLabels = new Set<string>([
      "Didn't reply",
      "Didn't reply or didn't want appointment",
      "Didn't attend the enquiry",
      "Didn't attend",
      'No show',
      // Current system labels — drop from the user section so they don't
      // duplicate with the auto-prepended system block.
      ...SYSTEM_LOST_REASONS.map(r => r.label),
    ]);
    const [[settingRow]] = await conn.execute<any[]>(
      `SELECT \`value\` FROM \`SystemSetting\` WHERE \`key\` = 'lost_reasons'`,
    );
    if (settingRow?.value) {
      try {
        const parsed = typeof settingRow.value === 'string'
          ? JSON.parse(settingRow.value)
          : settingRow.value;
        if (Array.isArray(parsed) && parsed.some(r => obsoleteLabels.has(String(r)))) {
          const cleaned = parsed.filter((r: unknown) => !obsoleteLabels.has(String(r)));
          await conn.execute(
            `UPDATE \`SystemSetting\` SET \`value\` = ?, \`updatedAt\` = NOW(3) WHERE \`key\` = 'lost_reasons'`,
            [JSON.stringify(cleaned)],
          );
          console.log(`[migrate] Removed obsolete lost_reasons entries from settings`);
        }
      } catch {
        // malformed JSON — getSettings normalizes it back into shape on read
      }
    }

    // Seed the default How-To Guide sections once, in this fixed order — the
    // reference document (the original 拣货/Picking checklist this feature
    // was modeled on) groups every SOP's steps into exactly these three
    // phases, so new installs start with the same structure instead of an
    // empty picker. Only runs when the table is genuinely empty; an admin
    // renaming/removing/reordering them afterward is left alone.
    const [[sectionCountRow]] = await conn.execute<any[]>(
      `SELECT COUNT(*) AS count FROM \`SopSection\``,
    );
    if (Number(sectionCountRow?.count ?? 0) === 0) {
      const defaultSections = ['Pre-shift Preparation', 'Main Process', 'Exception Handling'];
      const now = new Date();
      for (let i = 0; i < defaultSections.length; i++) {
        await conn.execute(
          `INSERT INTO \`SopSection\` (\`id\`, \`name\`, \`displayOrder\`, \`createdAt\`, \`updatedAt\`)
           VALUES (?, ?, ?, ?, ?)`,
          [randomUUID(), defaultSections[i], i, now, now],
        );
      }
      console.log(`[migrate] Seeded default SopSection rows: ${defaultSections.join(', ')}`);
    }

    // AuthView originally shipped with a single `module` column; it's now
    // AuthViewModule (a view can belong to more than one module). Any
    // environment that already created AuthView before this change still
    // has that column — move its data into AuthViewModule, then drop it.
    // No-op (silently caught) on an environment where AuthView was just
    // created fresh above and never had the column.
    try {
      const [legacyRows] = await conn.execute<any[]>(
        `SELECT \`id\`, \`module\` FROM \`AuthView\` WHERE \`module\` IS NOT NULL`,
      );
      if (legacyRows.length > 0) {
        const now = new Date();
        for (const row of legacyRows) {
          const [[already]] = await conn.execute<any[]>(
            `SELECT \`id\` FROM \`AuthViewModule\` WHERE \`authViewId\` = ? AND \`module\` = ? LIMIT 1`,
            [row.id, row.module],
          );
          if (!already) {
            await conn.execute(
              `INSERT INTO \`AuthViewModule\` (\`id\`, \`authViewId\`, \`module\`, \`createdAt\`) VALUES (?, ?, ?, ?)`,
              [randomUUID(), row.id, row.module, now],
            );
          }
        }
        console.log(`[migrate] Backfilled AuthViewModule from ${legacyRows.length} legacy AuthView.module value(s)`);
      }
      await conn.execute(`ALTER TABLE \`AuthView\` DROP COLUMN \`module\``);
      console.log('[migrate] Dropped legacy AuthView.module column');
    } catch (e: any) {
      // ER_BAD_FIELD_ERROR = column already gone (already migrated, or
      // created fresh without it) — nothing to do.
      if (e.code !== 'ER_BAD_FIELD_ERROR') {
        console.warn('[migrate] AuthView.module backfill/drop skipped:', e.message);
      }
    }

    // User.profileIcon — the favourite icon on the Home card (ADR 0087), dropped with the feature (2026-12-31). Not
    // DROP COLUMN IF EXISTS: MySQL 8 refuses it. ER_CANT_DROP_FIELD_OR_KEY = already gone (dropped, or never added).
    try {
      await conn.execute(`ALTER TABLE \`User\` DROP COLUMN \`profileIcon\``);
      console.log('[migrate] Dropped User.profileIcon');
    } catch (e: any) {
      if (e.code !== 'ER_CANT_DROP_FIELD_OR_KEY') console.warn('[migrate] User.profileIcon drop skipped:', e.message);
    }

    // The annual bonus published on its own (ADR 0090): copies the joint publish rows and the publish function once, in one
    // transaction marked done by its AuthView row — a failure leaves nothing half-done, and the next start tries again.
    try {
      await carryOverAnnualBonus(conn);
    } catch (e: any) {
      console.warn('[migrate] Annual bonus carry-over skipped:', e.message);
    }

    // External training (ADR 0095 §5): "Record staff training" and "Manage the training list" given once to every custom
    // role with HR and "See pay & salaries", each marked done by its AuthView row — so neither key is in seededViews below.
    await grantExternalTrainingFunctions(conn);

    // Views the code checks with requireView/hasView must exist in the
    // AuthView catalog, or an admin has nothing to tick in Admin → Views.
    // Seed them once (by key); label/description stay admin-editable.
    const seededViews = [
      {
        key: 'OPERATION_INCIDENT_MANAGE',
        label: 'Manage incident reports',
        description: 'See every incident report (not just your own), correct the details, change the status and add to the follow-up log. For supervisors and the principal.',
        module: 'OPERATION',
      },
      {
        key: 'OPERATION_FACILITY_MANAGE',
        label: 'Manage facility issues',
        description: 'See every facility issue staff report (broken door, leaking pipe…) and mark it In progress or Resolved. For whoever looks after the building.',
        module: 'OPERATION',
      },
      {
        key: 'OPERATION_PURCHASE_MANAGE',
        label: 'Manage the shopping list',
        description: 'See everything staff have asked to be bought, as a weekly shopping list, and tick items Bought (with cost and receipt) or Not buying. For supervisors.',
        module: 'OPERATION',
      },
      {
        // performanceScope.service SEE_ALL_STAFF_VIEW.
        key: 'HR_SEE_ALL_STAFF',
        label: 'See every staff member in Performance Management',
        description: 'In HRMS → Performance Management (Appraisals, Appraisal schedule, Practice Observations), see and act on every staff member — not just the people who report to you. For HR. Admins always can.',
        module: 'HR',
      },
    ];
    for (const v of seededViews) {
      const [[exists]] = await conn.execute<any[]>(`SELECT \`id\` FROM \`AuthView\` WHERE \`key\` = ? LIMIT 1`, [v.key]);
      if (exists) continue;
      const id = randomUUID();
      const now = new Date();
      await conn.execute(
        `INSERT INTO \`AuthView\` (\`id\`, \`key\`, \`label\`, \`description\`, \`createdAt\`, \`updatedAt\`) VALUES (?, ?, ?, ?, ?, ?)`,
        [id, v.key, v.label, v.description, now, now],
      );
      await conn.execute(
        `INSERT INTO \`AuthViewModule\` (\`id\`, \`authViewId\`, \`module\`, \`createdAt\`) VALUES (?, ?, ?, ?)`,
        [randomUUID(), id, v.module, now],
      );
      console.log(`[migrate] Seeded view ${v.key}`);
    }

    // A starter staff-onboarding checklist, seeded once so HR → Onboarding has
    // something to tick before an admin tailors it (Settings → HR & Payroll →
    // Staff Onboarding). Never overwrites an existing list.
    const starterChecklists = [
      { key: 'staff_onboarding_tasks', tasks: DEFAULT_STAFF_ONBOARDING_TASKS, description: 'HR checklist for a new staff member (HR → Onboarding)' },
      { key: 'staff_self_onboarding_tasks', tasks: DEFAULT_STAFF_SELF_ONBOARDING_TASKS, description: 'A new staff member\'s own checklist (their app → My onboarding)' },
    ];
    for (const c of starterChecklists) {
      const [[existing]] = await conn.execute<any[]>(`SELECT \`id\` FROM \`SystemSetting\` WHERE \`key\` = ? LIMIT 1`, [c.key]);
      if (existing) continue;
      await conn.execute(
        `INSERT INTO \`SystemSetting\` (\`id\`, \`key\`, \`value\`, \`description\`, \`updatedAt\`) VALUES (?, ?, ?, ?, ?)`,
        [randomUUID(), c.key, JSON.stringify(c.tasks), c.description, new Date()],
      );
      console.log(`[migrate] Seeded ${c.key}`);
    }

    // Seed the one view that's actually wired to a real permission check
    // today (OPERATION_SOP_APPROVE) into the new AuthView catalog, so
    // existing AuthRoleView rows referencing that key string keep working
    // and it shows up in the Views admin page without an admin having to
    // recreate it by hand.
    try {
      const [[existingView]] = await conn.execute<any[]>(
        `SELECT \`id\` FROM \`AuthView\` WHERE \`key\` = 'OPERATION_SOP_APPROVE' LIMIT 1`,
      );
      if (!existingView) {
        const now = new Date();
        const viewId = randomUUID();
        await conn.execute(
          `INSERT INTO \`AuthView\` (\`id\`, \`key\`, \`label\`, \`description\`, \`createdAt\`, \`updatedAt\`)
           VALUES (?, 'OPERATION_SOP_APPROVE', 'Approve/reject How-To Guide changes', 'Review and decide on How-To Guide changes submitted by teachers.', ?, ?)`,
          [viewId, now, now],
        );
        await conn.execute(
          `INSERT INTO \`AuthViewModule\` (\`id\`, \`authViewId\`, \`module\`, \`createdAt\`) VALUES (?, ?, 'OPERATION', ?)`,
          [randomUUID(), viewId, now],
        );
        console.log('[migrate] Seeded AuthView "OPERATION_SOP_APPROVE"');
      }
    } catch (e: any) {
      console.warn('[migrate] AuthView seed skipped:', e.message);
    }

    // The LEADS module was renamed to MARKETING when Leads moved under a
    // new "Marketing" nav dropdown alongside Campaigns. Any AuthRole/AuthView
    // still granting the old key needs to carry over onto the new one, or
    // whoever had it silently loses Leads access the moment this deploys.
    // Harmless to rerun — the second pass just finds zero rows.
    try {
      const [roleResult] = await conn.execute<any>(`UPDATE \`AuthRoleModule\` SET \`module\` = 'MARKETING' WHERE \`module\` = 'LEADS'`);
      if (roleResult?.affectedRows > 0) {
        console.log(`[migrate] Renamed AuthRoleModule 'LEADS' -> 'MARKETING' on ${roleResult.affectedRows} row(s)`);
      }
      const [viewResult] = await conn.execute<any>(`UPDATE \`AuthViewModule\` SET \`module\` = 'MARKETING' WHERE \`module\` = 'LEADS'`);
      if (viewResult?.affectedRows > 0) {
        console.log(`[migrate] Renamed AuthViewModule 'LEADS' -> 'MARKETING' on ${viewResult.affectedRows} row(s)`);
      }
    } catch (e: any) {
      console.warn('[migrate] LEADS -> MARKETING module rename skipped:', e.message);
    }

    // The old seeded access roles (Teacher / Supervisor / Principal) are now
    // built-in roles defined in code (constants/accessRoles.ts). Move everyone
    // and every position holding one onto its built-in replacement, then
    // remove the old row. Harmless to rerun — nothing matches the second time.
    try {
      for (const [name, builtInId] of Object.entries(REPLACED_ROLE_NAMES)) {
        const [rows] = await conn.execute<any[]>("SELECT `id` FROM `AuthRole` WHERE `name` = ?", [name]);
        for (const { id } of rows) {
          await conn.execute("UPDATE `User` SET `authRoleId` = ? WHERE `authRoleId` = ?", [builtInId, id]);
          await conn.execute("UPDATE IGNORE `UserAuthRole` SET `authRoleId` = ? WHERE `authRoleId` = ?", [builtInId, id]);
          await conn.execute("UPDATE `Position` SET `authRoleId` = ? WHERE `authRoleId` = ?", [builtInId, id]);
          await conn.execute("DELETE FROM `AuthRoleModule` WHERE `authRoleId` = ?", [id]);
          await conn.execute("DELETE FROM `AuthRoleView` WHERE `authRoleId` = ?", [id]);
          await conn.execute("DELETE FROM `AuthRole` WHERE `id` = ?", [id]);
          console.log(`[migrate] Access role "${name}" replaced by built-in ${builtInId}`);
        }
      }
    } catch (e: any) {
      console.warn('[migrate] Built-in access role move skipped:', e.message);
    }

    // People can now hold several access roles (UserAuthRole). Copy each
    // person's old single role across, then clear it so there's one source.
    // Harmless to rerun — nothing is left to copy the second time.
    try {
      const [rows] = await conn.execute<any[]>("SELECT `id`, `authRoleId` FROM `User` WHERE `authRoleId` IS NOT NULL");
      for (const { id, authRoleId } of rows) {
        await conn.execute("INSERT IGNORE INTO `UserAuthRole` (`id`, `userId`, `authRoleId`, `createdAt`) VALUES (?, ?, ?, ?)", [randomUUID(), id, authRoleId, new Date()]);
        await conn.execute("UPDATE `User` SET `authRoleId` = NULL WHERE `id` = ?", [id]);
      }
      if (rows.length) console.log(`[migrate] Moved ${rows.length} person(s)' access role into UserAuthRole`);
    } catch (e: any) {
      console.warn('[migrate] UserAuthRole copy skipped:', e.message);
    }

    // Notifications no longer sent (medical claims are for HR only): the ones already in bells, and anyone's "off"
    // choice for them, go. Harmless to rerun — nothing matches the second time.
    try {
      const kinds = RETIRED_NOTIFICATION_KINDS.map(() => '?').join(', ');
      const [gone] = await conn.execute<any>(`DELETE FROM \`Notification\` WHERE \`kind\` IN (${kinds})`, RETIRED_NOTIFICATION_KINDS);
      await conn.execute(`DELETE FROM \`NotificationMute\` WHERE \`kind\` IN (${kinds})`, RETIRED_NOTIFICATION_KINDS);
      if (gone?.affectedRows) console.log(`[migrate] Removed ${gone.affectedRows} medical claim notification(s) from staff bells`);
    } catch (e: any) {
      console.warn('[migrate] Retired notification clean-up skipped:', e.message);
    }
  } finally {
    conn.release();
  }
}

// The app itself (headers, limits, guards, routes) is built in app.ts so the
// access-control tests can run the exact same chain.
const app = createApp();
const PORT = process.env.PORT ?? 4000;

/** How often scheduled timetables are checked for their publish date (Planner). */
const TIMETABLE_PUBLISH_EVERY_MS = 60 * 60 * 1000;

/** Planner: publish scheduled timetables whose date has come — now, then every hour. */
function startTimetablePublisher() {
  const tick = () => activateDueTimetables()
    .then(n => { if (n) console.log(`[timetables] Published ${n} scheduled timetable(s)`); })
    .catch(e => console.warn('[timetables] Scheduled publish failed:', e?.message ?? e));
  void tick();
  setInterval(tick, TIMETABLE_PUBLISH_EVERY_MS).unref();
}

/** School events' reminders (ADR 0023): look now, then every few minutes — each reminder is claimed, so sent once. */
function startEventReminders() {
  const tick = () => runEventReminders()
    .then(n => { if (n) console.log(`[school-events] Sent reminders for ${n} event(s)`); })
    .catch(e => console.warn('[school-events] Reminder run failed:', e?.message ?? e));
  void tick();
  setInterval(tick, EVENT_REMINDERS_EVERY_MS).unref();
}

/** Colleagues' points requests (ADR 0045): close those for leavers, then delete ended ones a year on — now, then hourly. */
function startPointsRequestsCleanup() {
  const tick = () => closeLeaversRequests()
    .then(async closed => {
      // Files end by state after the closing and before the purge (ADR 0054); a failure there mustn't stop the purge.
      const files = await endRequestFiles().catch(e => { console.warn('[points-request-files] Clean-up failed:', e?.message ?? e); return null; });
      const purged = await purgeEndedRequests();
      if (closed || purged) console.log(`[points-requests] Closed ${closed}, deleted ${purged}`);
      if (files) {
        if (files.ended || files.dropped || files.orphans) console.log(`[points-request-files] Ended ${files.ended}, deleted ${files.dropped}, swept ${files.orphans}`);
        console.log(`[points-request-files] Kept ${(files.keptBytes / 1024 / 1024).toFixed(1)} MB`);
      }
    })
    .catch(e => console.warn('[points-requests] Cleanup failed:', e?.message ?? e));
  void tick();
  setInterval(tick, PERSONAL_TASK_CLEANUP_EVERY_MS).unref();
}

/** Reward receipts end by state every hour (ADR 0073): declined ones 30 days on, paid ones 7 years on, and orphan files. */
function startRewardReceiptsCleanup() {
  const tick = () => endRewardReceipts()
    .then(n => {
      if (n.declined || n.cancelled || n.paid || n.orphans) {
        console.log(`[reward-receipts] Deleted ${n.declined} declined, ${n.cancelled} cancelled, ${n.paid} paid; swept ${n.orphans}`);
      }
    })
    .catch(e => console.warn('[reward-receipts] Clean-up failed:', e?.message ?? e));
  void tick();
  setInterval(tick, PERSONAL_TASK_CLEANUP_EVERY_MS).unref();
}

/** How often leavers' personal tasks are cleared — hourly, so none outlives the leaving day by more than an hour. */
const PERSONAL_TASK_CLEANUP_EVERY_MS = 60 * 60 * 1000;

/** Personal tasks (BR-PTASK-18): delete those of anyone who has left — now, then hourly. */
function startPersonalTaskCleanup() {
  const tick = () => purgePersonalTasks()
    .then(n => { if (n) console.log(`[personal-tasks] Deleted ${n} old task(s)`); })
    .catch(e => console.warn('[personal-tasks] Clean-up failed:', e?.message ?? e));
  void tick();
  setInterval(tick, PERSONAL_TASK_CLEANUP_EVERY_MS).unref();
}

/** How often the appraisal schedule checks for appraisals whose day has come. */
const APPRAISAL_SCHEDULER_EVERY_MS = 60 * 60 * 1000;

/** HRMS → Appraisal schedule: create due appraisals now, then every hour. Each schedule makes one per period at most. */
function startAppraisalScheduler() {
  const tick = () => runDueSchedules()
    .then(r => { if (r.created || r.skipped) console.log(`[appraisal-schedule] Created ${r.created}, skipped ${r.skipped} (form not live or staff left)`); })
    .catch(e => console.warn('[appraisal-schedule] Run failed:', e?.message ?? e));
  void tick();
  setInterval(tick, APPRAISAL_SCHEDULER_EVERY_MS).unref();
}

/**
 * Uploads must live outside the app folder: hosts that build each deploy into
 * a fresh folder (Hostinger: …/hbuilds/versions/<id>/nodejs) leave every file
 * uploaded before the deploy behind. Say so loudly at startup.
 */
function warnIfUploadsInsideApp() {
  const appDir = path.resolve(process.cwd());
  for (const [name, dir] of [['UPLOAD_ROOT', UPLOAD_ROOT], ['PRIVATE_UPLOAD_ROOT', PRIVATE_UPLOAD_ROOT]] as const) {
    const inside = dir === appDir || dir.startsWith(appDir + path.sep);
    console.log(`[storage] ${name}: ${dir}${inside ? ' — inside the app folder' : ''}`);
    if (inside && process.env.NODE_ENV === 'production') {
      console.warn(`[STORAGE] ${name} is inside the app folder — files uploaded before the next deploy will disappear. Set ${name} to a folder outside the app.`);
    }
  }
}

// Everything start-up does before a request may be served: the tables brought up to date, then the one-off tidy-ups.
const ready = runMigrations()
  // Mirror pre-engine appraisals into the template engine (idempotent; see
  // appraisalLegacy.service). A failure here must not stop the server.
  .then(() => syncLegacyAppraisals()
    .then(r => { if (r.added || r.updated || r.removed) console.log(`[migrate] Legacy appraisals mirrored: +${r.added} ~${r.updated} -${r.removed}`); })
    .catch(e => console.warn('[migrate] Legacy appraisal mirror skipped:', e?.message ?? e)))
  // Branches get lasting ids; classes / subjects without a branch go under the first one.
  .then(() => ensureBranchIds()
    .then(r => { if (r.named || r.classes || r.subjects || r.blocks || r.teachers) console.log(`[migrate] Branches: ${r.named} given an id; under the first branch: ${r.classes} class(es), ${r.subjects} subject(s), ${r.blocks} timetable block(s), ${r.teachers} teacher(s)`); })
    .catch(e => console.warn('[migrate] Branch ids skipped:', e?.message ?? e)))
  // Core values get lasting ids, so earning rules stay linked through a rename (ADR 0044).
  .then(() => ensureCoreValueIds()
    .then(named => { if (named) console.log(`[migrate] Core values: ${named} given an id`); })
    .catch(e => console.warn('[migrate] Core value ids skipped:', e?.message ?? e)))
  // P&L import: payroll lines are skipped unless someone changes the rule (pnlImport.logic).
  .then(() => ensureDefaultImportRules()
    .catch(e => console.warn('[migrate] Default import rules skipped:', e?.message ?? e)))
  // Notifications are kept for 180 days (notifications.logic).
  .then(() => purgeOldNotifications()
    .then(n => { if (n) console.log(`[notifications] Removed ${n} older than 180 days`); })
    .catch(e => console.warn('[notifications] Clean-up skipped:', e?.message ?? e)))
  // School-news "seen" records go once their post is long off every board (staffNoticesWrite.service).
  .then(() => purgeOldNewsSeen()
    .catch(e => console.warn('[staff-notices] Clean-up skipped:', e?.message ?? e)))
  // Greeting clips made while they were public move to the private folder (speechClips.service).
  .then(() => moveSpeechClipsPrivate()
    .then(r => { if (r.moved || r.missing || r.orphans) console.log(`[speech] Clips made private: ${r.moved} moved, ${r.missing} with no file, ${r.orphans} leftover file(s) removed`); })
    .catch(e => console.warn('[speech] Moving clips skipped:', e?.message ?? e)))
  // Access log entries are kept for a year (accessLog.service).
  .then(() => purgeOldAccessLog()
    .then(n => { if (n) console.log(`[access-log] Removed ${n} entries older than a year`); })
    .catch(e => console.warn('[access-log] Clean-up skipped:', e?.message ?? e)));

// Hostinger logs an error when an app hasn't called listen() within 3 seconds of starting, and the start-up above takes longer:
// listen at once, and hold each request until it has finished (a failed start-up exits below, so none waits for ever).
http.createServer((req, res) => {
  ready.then(() => app(req, res), () => { res.statusCode = 503; res.end(); })
    // One request failing never stops the server (startup.ts exits on an unhandled rejection).
    .catch(() => { if (!res.headersSent) res.statusCode = 500; res.end(); });
}).listen(Number(PORT), '0.0.0.0', () => console.log(`[backend] Listening on port ${PORT}; requests wait until start-up has finished`));

ready
  .then(() => {
    console.log(`[backend] Server running on http://localhost:${PORT}`);
    const dbUrl = process.env.DATABASE_URL ?? '(not set)';
    const masked = dbUrl.replace(/:([^:@]+)@/, ':****@');
    console.log(`[backend] DATABASE_URL: ${masked}`);
    warnIfReaderKeyMissing();
    warnIfUploadsInsideApp();
    // Badges still on disk from before they lived in the database: copy them in (once).
    copyBadgeFilesIntoDb(BADGES_DIR)
      .then(n => { if (n) console.log(`[migrate] Copied ${n} position badge(s) into the database`); })
      .catch(e => console.warn('[migrate] Badge copy skipped:', e.message));
    startAppraisalScheduler();
    startTimetablePublisher();
    startEventReminders();
    startPersonalTaskCleanup();
    startPointsRequestsCleanup();
    startRewardReceiptsCleanup();
  })
  .catch(err => {
    console.error('[migrate] Failed to run migrations:', err.message);
    process.exit(1);
  });
