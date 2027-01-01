
/*!40101 SET @OLD_CHARACTER_SET_CLIENT=@@CHARACTER_SET_CLIENT */;
/*!40101 SET @OLD_CHARACTER_SET_RESULTS=@@CHARACTER_SET_RESULTS */;
/*!40101 SET @OLD_COLLATION_CONNECTION=@@COLLATION_CONNECTION */;
/*!50503 SET NAMES utf8mb4 */;
/*!40103 SET @OLD_TIME_ZONE=@@TIME_ZONE */;
/*!40103 SET TIME_ZONE='+00:00' */;
/*!40014 SET @OLD_UNIQUE_CHECKS=@@UNIQUE_CHECKS, UNIQUE_CHECKS=0 */;
/*!40014 SET @OLD_FOREIGN_KEY_CHECKS=@@FOREIGN_KEY_CHECKS, FOREIGN_KEY_CHECKS=0 */;
/*!40101 SET @OLD_SQL_MODE=@@SQL_MODE, SQL_MODE='NO_AUTO_VALUE_ON_ZERO' */;
/*!40111 SET @OLD_SQL_NOTES=@@SQL_NOTES, SQL_NOTES=0 */;
/*!40101 SET @saved_cs_client     = @@character_set_client */;
/*!50503 SET character_set_client = utf8mb4 */;
CREATE TABLE `AiRequest` (
  `id` varchar(36) COLLATE utf8mb4_unicode_ci NOT NULL,
  `feature` varchar(40) COLLATE utf8mb4_unicode_ci NOT NULL,
  `provider` varchar(40) COLLATE utf8mb4_unicode_ci NOT NULL,
  `model` varchar(80) COLLATE utf8mb4_unicode_ci NOT NULL,
  `userId` varchar(36) COLLATE utf8mb4_unicode_ci NOT NULL,
  `ok` tinyint(1) NOT NULL,
  `passedChecks` tinyint(1) NOT NULL DEFAULT '0',
  `inputTokens` int DEFAULT NULL,
  `outputTokens` int DEFAULT NULL,
  `createdAt` datetime(3) NOT NULL,
  PRIMARY KEY (`id`),
  KEY `AiRequest_provider_created_idx` (`provider`,`createdAt`),
  KEY `AiRequest_feature_created_idx` (`feature`,`createdAt`)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;
/*!40101 SET character_set_client = @saved_cs_client */;
/*!40101 SET @saved_cs_client     = @@character_set_client */;
/*!50503 SET character_set_client = utf8mb4 */;
CREATE TABLE `AllowanceType` (
  `id` varchar(36) COLLATE utf8mb4_unicode_ci NOT NULL,
  `name` varchar(191) COLLATE utf8mb4_unicode_ci NOT NULL,
  `sortOrder` int NOT NULL DEFAULT '0',
  `createdAt` datetime(3) NOT NULL,
  `isDefault` tinyint(1) NOT NULL DEFAULT '0',
  `icon` varchar(50) COLLATE utf8mb4_unicode_ci NOT NULL DEFAULT 'gift',
  `isGuaranteed` tinyint(1) NOT NULL DEFAULT '1',
  `parentId` varchar(36) COLLATE utf8mb4_unicode_ci DEFAULT NULL,
  PRIMARY KEY (`id`)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;
/*!40101 SET character_set_client = @saved_cs_client */;
/*!40101 SET @saved_cs_client     = @@character_set_client */;
/*!50503 SET character_set_client = utf8mb4 */;
CREATE TABLE `AnnualBonusPublication` (
  `id` varchar(36) COLLATE utf8mb4_unicode_ci NOT NULL,
  `year` int NOT NULL,
  `month` int NOT NULL,
  `action` enum('PUBLISHED','UNPUBLISHED') COLLATE utf8mb4_unicode_ci NOT NULL,
  `amount` decimal(12,2) DEFAULT NULL,
  `hit` tinyint(1) DEFAULT NULL,
  `suggestedHit` tinyint(1) DEFAULT NULL,
  `suggestedAmount` decimal(12,2) DEFAULT NULL,
  `reason` varchar(500) COLLATE utf8mb4_unicode_ci DEFAULT NULL,
  `byUserId` varchar(36) COLLATE utf8mb4_unicode_ci NOT NULL,
  `byName` varchar(191) COLLATE utf8mb4_unicode_ci NOT NULL,
  `copiedFromId` varchar(36) COLLATE utf8mb4_unicode_ci DEFAULT NULL,
  `createdAt` datetime(3) NOT NULL,
  PRIMARY KEY (`id`),
  KEY `AnnualBonusPublication_year_month_idx` (`year`,`month`)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;
/*!40101 SET character_set_client = @saved_cs_client */;
/*!40101 SET @saved_cs_client     = @@character_set_client */;
/*!50503 SET character_set_client = utf8mb4 */;
CREATE TABLE `Appraisal` (
  `id` varchar(36) COLLATE utf8mb4_unicode_ci NOT NULL,
  `teacherId` varchar(36) COLLATE utf8mb4_unicode_ci NOT NULL,
  `templateId` varchar(36) COLLATE utf8mb4_unicode_ci NOT NULL,
  `periodYear` int NOT NULL,
  `periodMonth` int NOT NULL,
  `periodType` varchar(10) COLLATE utf8mb4_unicode_ci DEFAULT NULL,
  `status` enum('IN_PROGRESS','SENT_BACK','AWAITING_SIGN_OFF','AWAITING_ACKNOWLEDGEMENT','COMPLETED') COLLATE utf8mb4_unicode_ci NOT NULL DEFAULT 'IN_PROGRESS',
  `currentStageOrder` int DEFAULT NULL,
  `totalScore` float DEFAULT NULL,
  `comments` text COLLATE utf8mb4_unicode_ci,
  `assessedByUserId` varchar(36) COLLATE utf8mb4_unicode_ci DEFAULT NULL,
  `assessedByName` varchar(191) COLLATE utf8mb4_unicode_ci DEFAULT NULL,
  `legacyAppraisalId` varchar(36) COLLATE utf8mb4_unicode_ci DEFAULT NULL,
  `completedAt` datetime(3) DEFAULT NULL,
  `createdAt` datetime(3) NOT NULL,
  `updatedAt` datetime(3) NOT NULL,
  PRIMARY KEY (`id`),
  UNIQUE KEY `Appraisal_teacher_period_uq` (`teacherId`,`templateId`,`periodYear`,`periodMonth`),
  UNIQUE KEY `Appraisal_legacy_uq` (`legacyAppraisalId`),
  KEY `Appraisal_period_idx` (`periodYear`,`periodMonth`)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;
/*!40101 SET character_set_client = @saved_cs_client */;
/*!40101 SET @saved_cs_client     = @@character_set_client */;
/*!50503 SET character_set_client = utf8mb4 */;
CREATE TABLE `AppraisalAssignment` (
  `id` varchar(36) CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci NOT NULL,
  `templateFamilyId` varchar(36) CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci NOT NULL,
  `positionId` varchar(10) CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci DEFAULT NULL,
  `teacherId` varchar(36) CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci DEFAULT NULL,
  `createdAt` datetime(3) NOT NULL,
  PRIMARY KEY (`id`),
  KEY `AppraisalAssignment_position_idx` (`positionId`),
  KEY `AppraisalAssignment_teacher_idx` (`teacherId`)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;
/*!40101 SET character_set_client = @saved_cs_client */;
/*!40101 SET @saved_cs_client     = @@character_set_client */;
/*!50503 SET character_set_client = utf8mb4 */;
CREATE TABLE `AppraisalCriterion` (
  `id` varchar(36) COLLATE utf8mb4_unicode_ci NOT NULL,
  `sectionId` varchar(36) COLLATE utf8mb4_unicode_ci NOT NULL,
  `name` varchar(191) COLLATE utf8mb4_unicode_ci NOT NULL,
  `description` text COLLATE utf8mb4_unicode_ci,
  `weight` float NOT NULL,
  `inputType` enum('RATING','PERCENT','YES_NO','PASS_FAIL','LEVELS','NUMBER','AUTO','POINTS','FORM') COLLATE utf8mb4_unicode_ci NOT NULL,
  `scaleConfig` json DEFAULT NULL,
  `metricSource` varchar(64) COLLATE utf8mb4_unicode_ci DEFAULT NULL,
  `sortOrder` int NOT NULL DEFAULT '0',
  PRIMARY KEY (`id`),
  KEY `AppraisalCriterion_section_idx` (`sectionId`)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;
/*!40101 SET character_set_client = @saved_cs_client */;
/*!40101 SET @saved_cs_client     = @@character_set_client */;
/*!50503 SET character_set_client = utf8mb4 */;
CREATE TABLE `AppraisalCriterionPoint` (
  `id` varchar(36) COLLATE utf8mb4_unicode_ci NOT NULL,
  `criterionId` varchar(36) COLLATE utf8mb4_unicode_ci NOT NULL,
  `name` varchar(191) COLLATE utf8mb4_unicode_ci NOT NULL,
  `inputType` enum('RATING','PERCENT','YES_NO','PASS_FAIL','LEVELS','NUMBER') COLLATE utf8mb4_unicode_ci DEFAULT NULL,
  `scaleConfig` json DEFAULT NULL,
  `sortOrder` int NOT NULL DEFAULT '0',
  PRIMARY KEY (`id`),
  KEY `AppraisalCriterionPoint_criterion_idx` (`criterionId`)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;
/*!40101 SET character_set_client = @saved_cs_client */;
/*!40101 SET @saved_cs_client     = @@character_set_client */;
/*!50503 SET character_set_client = utf8mb4 */;
CREATE TABLE `AppraisalLog` (
  `id` varchar(36) COLLATE utf8mb4_unicode_ci NOT NULL,
  `appraisalId` varchar(36) COLLATE utf8mb4_unicode_ci NOT NULL,
  `kind` varchar(30) COLLATE utf8mb4_unicode_ci NOT NULL,
  `detail` varchar(500) COLLATE utf8mb4_unicode_ci DEFAULT NULL,
  `authorUserId` varchar(36) COLLATE utf8mb4_unicode_ci DEFAULT NULL,
  `authorName` varchar(191) COLLATE utf8mb4_unicode_ci NOT NULL,
  `createdAt` datetime(3) NOT NULL,
  PRIMARY KEY (`id`),
  KEY `AppraisalLog_appraisal_idx` (`appraisalId`,`createdAt`)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;
/*!40101 SET character_set_client = @saved_cs_client */;
/*!40101 SET @saved_cs_client     = @@character_set_client */;
/*!50503 SET character_set_client = utf8mb4 */;
CREATE TABLE `AppraisalRatingScale` (
  `id` varchar(36) COLLATE utf8mb4_unicode_ci NOT NULL,
  `name` varchar(100) COLLATE utf8mb4_unicode_ci NOT NULL,
  `max` int NOT NULL,
  `levels` json NOT NULL,
  `isDefault` tinyint(1) NOT NULL DEFAULT '0',
  `isActive` tinyint(1) NOT NULL DEFAULT '1',
  `createdAt` datetime(3) NOT NULL,
  `updatedAt` datetime(3) NOT NULL,
  PRIMARY KEY (`id`)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;
/*!40101 SET character_set_client = @saved_cs_client */;
/*!40101 SET @saved_cs_client     = @@character_set_client */;
/*!50503 SET character_set_client = utf8mb4 */;
CREATE TABLE `AppraisalSchedule` (
  `id` varchar(36) COLLATE utf8mb4_unicode_ci NOT NULL,
  `teacherId` varchar(36) COLLATE utf8mb4_unicode_ci NOT NULL,
  `templateFamilyId` varchar(36) COLLATE utf8mb4_unicode_ci NOT NULL,
  `repeatEvery` enum('ONCE','MONTHLY','QUARTERLY','YEARLY') COLLATE utf8mb4_unicode_ci NOT NULL,
  `dayOfMonth` int NOT NULL DEFAULT '1',
  `monthOfYear` int DEFAULT NULL,
  `startsOn` varchar(10) COLLATE utf8mb4_unicode_ci NOT NULL,
  `lastPeriodKey` int DEFAULT NULL,
  `createdByUserId` varchar(36) COLLATE utf8mb4_unicode_ci DEFAULT NULL,
  `createdAt` datetime(3) NOT NULL,
  `updatedAt` datetime(3) NOT NULL,
  PRIMARY KEY (`id`),
  KEY `AppraisalSchedule_teacher_idx` (`teacherId`),
  KEY `AppraisalSchedule_family_idx` (`templateFamilyId`)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;
/*!40101 SET character_set_client = @saved_cs_client */;
/*!40101 SET @saved_cs_client     = @@character_set_client */;
/*!50503 SET character_set_client = utf8mb4 */;
CREATE TABLE `AppraisalScore` (
  `id` varchar(36) COLLATE utf8mb4_unicode_ci NOT NULL,
  `appraisalId` varchar(36) COLLATE utf8mb4_unicode_ci NOT NULL,
  `criterionId` varchar(36) COLLATE utf8mb4_unicode_ci NOT NULL,
  `pointId` varchar(36) COLLATE utf8mb4_unicode_ci DEFAULT NULL,
  `rawValue` float DEFAULT NULL,
  `autoValue` float DEFAULT NULL,
  `overrideReason` varchar(500) COLLATE utf8mb4_unicode_ci DEFAULT NULL,
  `normalised` float DEFAULT NULL,
  `comment` text COLLATE utf8mb4_unicode_ci,
  PRIMARY KEY (`id`),
  UNIQUE KEY `AppraisalScore_point_uq` (`appraisalId`,`criterionId`,`pointId`)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;
/*!40101 SET character_set_client = @saved_cs_client */;
/*!40101 SET @saved_cs_client     = @@character_set_client */;
/*!50503 SET character_set_client = utf8mb4 */;
CREATE TABLE `AppraisalScoringForm` (
  `id` varchar(36) COLLATE utf8mb4_unicode_ci NOT NULL,
  `name` varchar(100) COLLATE utf8mb4_unicode_ci NOT NULL,
  `sections` json NOT NULL,
  `positionIds` json DEFAULT NULL,
  `sopTemplateIds` json DEFAULT NULL,
  `createdAt` datetime(3) NOT NULL,
  `updatedAt` datetime(3) NOT NULL,
  `isActive` tinyint(1) NOT NULL DEFAULT '1',
  PRIMARY KEY (`id`)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;
/*!40101 SET character_set_client = @saved_cs_client */;
/*!40101 SET @saved_cs_client     = @@character_set_client */;
/*!50503 SET character_set_client = utf8mb4 */;
CREATE TABLE `AppraisalSection` (
  `id` varchar(36) COLLATE utf8mb4_unicode_ci NOT NULL,
  `templateId` varchar(36) COLLATE utf8mb4_unicode_ci NOT NULL,
  `name` varchar(191) COLLATE utf8mb4_unicode_ci NOT NULL,
  `weight` float NOT NULL,
  `sortOrder` int NOT NULL DEFAULT '0',
  PRIMARY KEY (`id`),
  KEY `AppraisalSection_template_idx` (`templateId`)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;
/*!40101 SET character_set_client = @saved_cs_client */;
/*!40101 SET @saved_cs_client     = @@character_set_client */;
/*!50503 SET character_set_client = utf8mb4 */;
CREATE TABLE `AppraisalStage` (
  `id` varchar(36) COLLATE utf8mb4_unicode_ci NOT NULL,
  `templateId` varchar(36) COLLATE utf8mb4_unicode_ci NOT NULL,
  `name` varchar(100) COLLATE utf8mb4_unicode_ci NOT NULL,
  `kind` enum('ASSESS','SIGN_OFF','ACKNOWLEDGE') COLLATE utf8mb4_unicode_ci NOT NULL,
  `scope` enum('ANYONE','OWN_TEAM') COLLATE utf8mb4_unicode_ci NOT NULL DEFAULT 'ANYONE',
  `sortOrder` int NOT NULL DEFAULT '0',
  PRIMARY KEY (`id`),
  KEY `AppraisalStage_template_idx` (`templateId`)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;
/*!40101 SET character_set_client = @saved_cs_client */;
/*!40101 SET @saved_cs_client     = @@character_set_client */;
/*!50503 SET character_set_client = utf8mb4 */;
CREATE TABLE `AppraisalStagePosition` (
  `id` varchar(36) COLLATE utf8mb4_unicode_ci NOT NULL,
  `stageId` varchar(36) COLLATE utf8mb4_unicode_ci NOT NULL,
  `positionId` varchar(10) COLLATE utf8mb4_unicode_ci NOT NULL,
  PRIMARY KEY (`id`),
  KEY `AppraisalStagePosition_stage_idx` (`stageId`)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;
/*!40101 SET character_set_client = @saved_cs_client */;
/*!40101 SET @saved_cs_client     = @@character_set_client */;
/*!50503 SET character_set_client = utf8mb4 */;
CREATE TABLE `AppraisalTemplate` (
  `id` varchar(36) COLLATE utf8mb4_unicode_ci NOT NULL,
  `name` varchar(191) COLLATE utf8mb4_unicode_ci NOT NULL,
  `description` text COLLATE utf8mb4_unicode_ci,
  `frequency` enum('MONTHLY','QUARTERLY','YEARLY','MANUAL') COLLATE utf8mb4_unicode_ci NOT NULL DEFAULT 'MONTHLY',
  `status` enum('DRAFT','ACTIVE','RETIRED') COLLATE utf8mb4_unicode_ci NOT NULL DEFAULT 'DRAFT',
  `version` int NOT NULL DEFAULT '1',
  `familyId` varchar(36) COLLATE utf8mb4_unicode_ci NOT NULL,
  `missingPolicy` enum('REQUIRE_ALL','REWEIGHT') COLLATE utf8mb4_unicode_ci NOT NULL DEFAULT 'REQUIRE_ALL',
  `isLegacy` tinyint(1) NOT NULL DEFAULT '0',
  `createdAt` datetime(3) NOT NULL,
  `updatedAt` datetime(3) NOT NULL,
  PRIMARY KEY (`id`),
  KEY `AppraisalTemplate_family_idx` (`familyId`,`version`)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;
/*!40101 SET character_set_client = @saved_cs_client */;
/*!40101 SET @saved_cs_client     = @@character_set_client */;
/*!50503 SET character_set_client = utf8mb4 */;
CREATE TABLE `AuthRole` (
  `id` varchar(36) COLLATE utf8mb4_unicode_ci NOT NULL,
  `name` varchar(191) COLLATE utf8mb4_unicode_ci NOT NULL,
  `description` text COLLATE utf8mb4_unicode_ci,
  `sortOrder` int NOT NULL DEFAULT '0',
  `createdAt` datetime(3) NOT NULL,
  `updatedAt` datetime(3) NOT NULL,
  PRIMARY KEY (`id`)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;
/*!40101 SET character_set_client = @saved_cs_client */;
/*!40101 SET @saved_cs_client     = @@character_set_client */;
/*!50503 SET character_set_client = utf8mb4 */;
CREATE TABLE `AuthRoleModule` (
  `id` varchar(36) COLLATE utf8mb4_unicode_ci NOT NULL,
  `authRoleId` varchar(36) COLLATE utf8mb4_unicode_ci NOT NULL,
  `module` varchar(50) COLLATE utf8mb4_unicode_ci NOT NULL,
  `createdAt` datetime(3) NOT NULL,
  PRIMARY KEY (`id`),
  KEY `AuthRoleModule_authRoleId_idx` (`authRoleId`)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;
/*!40101 SET character_set_client = @saved_cs_client */;
/*!40101 SET @saved_cs_client     = @@character_set_client */;
/*!50503 SET character_set_client = utf8mb4 */;
CREATE TABLE `AuthRoleView` (
  `id` varchar(36) COLLATE utf8mb4_unicode_ci NOT NULL,
  `authRoleId` varchar(36) COLLATE utf8mb4_unicode_ci NOT NULL,
  `view` varchar(50) COLLATE utf8mb4_unicode_ci NOT NULL,
  `createdAt` datetime(3) NOT NULL,
  PRIMARY KEY (`id`),
  KEY `AuthRoleView_authRoleId_idx` (`authRoleId`)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;
/*!40101 SET character_set_client = @saved_cs_client */;
/*!40101 SET @saved_cs_client     = @@character_set_client */;
/*!50503 SET character_set_client = utf8mb4 */;
CREATE TABLE `AuthView` (
  `id` varchar(36) COLLATE utf8mb4_unicode_ci NOT NULL,
  `key` varchar(50) COLLATE utf8mb4_unicode_ci NOT NULL,
  `label` varchar(191) COLLATE utf8mb4_unicode_ci NOT NULL,
  `description` text COLLATE utf8mb4_unicode_ci,
  `createdAt` datetime(3) NOT NULL,
  `updatedAt` datetime(3) NOT NULL,
  PRIMARY KEY (`id`),
  UNIQUE KEY `AuthView_key_uq` (`key`)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;
/*!40101 SET character_set_client = @saved_cs_client */;
/*!40101 SET @saved_cs_client     = @@character_set_client */;
/*!50503 SET character_set_client = utf8mb4 */;
CREATE TABLE `AuthViewModule` (
  `id` varchar(36) COLLATE utf8mb4_unicode_ci NOT NULL,
  `authViewId` varchar(36) COLLATE utf8mb4_unicode_ci NOT NULL,
  `module` varchar(50) COLLATE utf8mb4_unicode_ci NOT NULL,
  `createdAt` datetime(3) NOT NULL,
  PRIMARY KEY (`id`),
  KEY `AuthViewModule_authViewId_idx` (`authViewId`)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;
/*!40101 SET character_set_client = @saved_cs_client */;
/*!40101 SET @saved_cs_client     = @@character_set_client */;
/*!50503 SET character_set_client = utf8mb4 */;
CREATE TABLE `BugReport` (
  `id` varchar(36) COLLATE utf8mb4_unicode_ci NOT NULL,
  `title` varchar(120) COLLATE utf8mb4_unicode_ci DEFAULT NULL,
  `message` text COLLATE utf8mb4_unicode_ci NOT NULL,
  `pageUrl` varchar(500) COLLATE utf8mb4_unicode_ci DEFAULT NULL,
  `appVersion` varchar(20) COLLATE utf8mb4_unicode_ci DEFAULT NULL,
  `reportedByUserId` varchar(36) COLLATE utf8mb4_unicode_ci NOT NULL,
  `reportedByName` varchar(191) COLLATE utf8mb4_unicode_ci NOT NULL,
  `status` enum('OPEN','RESOLVED') COLLATE utf8mb4_unicode_ci NOT NULL DEFAULT 'OPEN',
  `createdAt` datetime(3) NOT NULL,
  `updatedAt` datetime(3) NOT NULL,
  `photoUrls` json DEFAULT NULL,
  PRIMARY KEY (`id`)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;
/*!40101 SET character_set_client = @saved_cs_client */;
/*!40101 SET @saved_cs_client     = @@character_set_client */;
/*!50503 SET character_set_client = utf8mb4 */;
CREATE TABLE `Candidate` (
  `id` varchar(36) COLLATE utf8mb4_unicode_ci NOT NULL,
  `submittedAt` datetime(3) NOT NULL,
  `fullName` varchar(191) COLLATE utf8mb4_unicode_ci NOT NULL,
  `phone` varchar(50) COLLATE utf8mb4_unicode_ci NOT NULL,
  `email` varchar(191) COLLATE utf8mb4_unicode_ci DEFAULT NULL,
  `dob` datetime(3) DEFAULT NULL,
  `gender` enum('MALE','FEMALE') COLLATE utf8mb4_unicode_ci DEFAULT NULL,
  `addressLocation` varchar(191) COLLATE utf8mb4_unicode_ci DEFAULT NULL,
  `positionId` varchar(10) COLLATE utf8mb4_unicode_ci DEFAULT NULL,
  `expectedSalary` float DEFAULT NULL,
  `availableFrom` datetime(3) DEFAULT NULL,
  `yearsExperience` int DEFAULT NULL,
  `currentEmployment` varchar(191) COLLATE utf8mb4_unicode_ci DEFAULT NULL,
  `qualification` text COLLATE utf8mb4_unicode_ci,
  `howDidYouKnow` varchar(191) COLLATE utf8mb4_unicode_ci DEFAULT NULL,
  `status` enum('NEW','CONTACTED','INTERVIEWING','PENDING_DECISION','OFFER_SENT','HIRED','REJECTED','TALENT_BANK') COLLATE utf8mb4_unicode_ci NOT NULL DEFAULT 'NEW',
  `statusChangedAt` datetime(3) DEFAULT NULL,
  `interviewStart` datetime(3) DEFAULT NULL,
  `interviewEnd` datetime(3) DEFAULT NULL,
  `interviewLocation` varchar(191) COLLATE utf8mb4_unicode_ci DEFAULT NULL,
  `interviewNotes` text COLLATE utf8mb4_unicode_ci,
  `interviewEventId` varchar(191) COLLATE utf8mb4_unicode_ci DEFAULT NULL,
  `interviewEventLink` text COLLATE utf8mb4_unicode_ci,
  `interviewCalendarId` varchar(191) COLLATE utf8mb4_unicode_ci DEFAULT NULL,
  `rejectionReason` text COLLATE utf8mb4_unicode_ci,
  `hiredAt` datetime(3) DEFAULT NULL,
  `notes` text COLLATE utf8mb4_unicode_ci,
  `adminNotes` text COLLATE utf8mb4_unicode_ci,
  `deletedAt` datetime(3) DEFAULT NULL,
  `commuteTime` enum('UNDER_15','MIN_15_30','MIN_30_45','MIN_45_60','OVER_60','WILL_MOVE') COLLATE utf8mb4_unicode_ci DEFAULT NULL,
  `desiredPosition` varchar(191) COLLATE utf8mb4_unicode_ci DEFAULT NULL,
  `preferredStartDate` datetime(3) DEFAULT NULL,
  `experienceRange` varchar(191) COLLATE utf8mb4_unicode_ci DEFAULT NULL,
  `qualificationOther` varchar(191) COLLATE utf8mb4_unicode_ci DEFAULT NULL,
  `resumePath` varchar(500) COLLATE utf8mb4_unicode_ci DEFAULT NULL,
  `resumeOriginalName` varchar(255) COLLATE utf8mb4_unicode_ci DEFAULT NULL,
  `careerGoals` text COLLATE utf8mb4_unicode_ci,
  `whyKindergartenTeacher` text COLLATE utf8mb4_unicode_ci,
  `salaryJustification` text COLLATE utf8mb4_unicode_ci,
  `isShortlisted` tinyint(1) NOT NULL DEFAULT '0',
  `submissionSource` varchar(32) COLLATE utf8mb4_unicode_ci DEFAULT NULL,
  `utmSource` varchar(191) COLLATE utf8mb4_unicode_ci DEFAULT NULL,
  `resumeUrl` text COLLATE utf8mb4_unicode_ci,
  `expectedSalaryMax` float DEFAULT NULL,
  PRIMARY KEY (`id`),
  KEY `idx_candidate_status` (`status`),
  KEY `idx_candidate_positionId` (`positionId`)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;
/*!40101 SET character_set_client = @saved_cs_client */;
/*!40101 SET @saved_cs_client     = @@character_set_client */;
/*!50503 SET character_set_client = utf8mb4 */;
CREATE TABLE `CareerMission` (
  `id` varchar(36) COLLATE utf8mb4_unicode_ci NOT NULL,
  `positionId` varchar(10) COLLATE utf8mb4_unicode_ci NOT NULL,
  `title` varchar(191) COLLATE utf8mb4_unicode_ci NOT NULL,
  `category` varchar(50) COLLATE utf8mb4_unicode_ci NOT NULL,
  `description` text COLLATE utf8mb4_unicode_ci,
  `difficulty` enum('BASIC','INTERMEDIATE','ADVANCED') COLLATE utf8mb4_unicode_ci NOT NULL DEFAULT 'BASIC',
  `evidenceRequirements` text COLLATE utf8mb4_unicode_ci,
  `required` tinyint(1) NOT NULL DEFAULT '1',
  `requiresApproval` tinyint(1) NOT NULL DEFAULT '1',
  `displayOrder` int NOT NULL DEFAULT '0',
  `deletedAt` datetime(3) DEFAULT NULL,
  `createdAt` datetime(3) NOT NULL,
  `updatedAt` datetime(3) NOT NULL,
  `whyItMatters` text COLLATE utf8mb4_unicode_ci,
  `highPriority` tinyint(1) NOT NULL DEFAULT '0',
  PRIMARY KEY (`id`),
  KEY `CareerMission_positionId_idx` (`positionId`)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;
/*!40101 SET character_set_client = @saved_cs_client */;
/*!40101 SET @saved_cs_client     = @@character_set_client */;
/*!50503 SET character_set_client = utf8mb4 */;
CREATE TABLE `CareerRecord` (
  `id` varchar(36) COLLATE utf8mb4_unicode_ci NOT NULL,
  `teacherId` varchar(36) COLLATE utf8mb4_unicode_ci NOT NULL,
  `positionId` varchar(10) COLLATE utf8mb4_unicode_ci NOT NULL,
  `level` int NOT NULL DEFAULT '0',
  `effectiveDate` datetime(3) NOT NULL,
  `notes` text COLLATE utf8mb4_unicode_ci,
  `createdAt` datetime(3) NOT NULL,
  PRIMARY KEY (`id`),
  KEY `idx_teacher` (`teacherId`),
  KEY `idx_effective` (`teacherId`,`effectiveDate`)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;
/*!40101 SET character_set_client = @saved_cs_client */;
/*!40101 SET @saved_cs_client     = @@character_set_client */;
/*!50503 SET character_set_client = utf8mb4 */;
CREATE TABLE `Classroom` (
  `id` varchar(191) COLLATE utf8mb4_unicode_ci NOT NULL,
  `name` varchar(191) COLLATE utf8mb4_unicode_ci NOT NULL,
  `capacity` int DEFAULT NULL,
  `isActive` tinyint(1) NOT NULL DEFAULT '1',
  `createdAt` datetime(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
  `updatedAt` datetime(3) NOT NULL,
  `startMinute` int DEFAULT NULL,
  `endMinute` int DEFAULT NULL,
  `daysOfWeek` json DEFAULT NULL,
  `branchId` varchar(36) COLLATE utf8mb4_unicode_ci DEFAULT NULL,
  PRIMARY KEY (`id`)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;
/*!40101 SET character_set_client = @saved_cs_client */;
/*!40101 SET @saved_cs_client     = @@character_set_client */;
/*!50503 SET character_set_client = utf8mb4 */;
CREATE TABLE `Department` (
  `departmentId` varchar(20) COLLATE utf8mb4_unicode_ci NOT NULL,
  `name` varchar(191) COLLATE utf8mb4_unicode_ci NOT NULL,
  `sortOrder` int NOT NULL DEFAULT '0',
  `createdAt` datetime(3) NOT NULL,
  `updatedAt` datetime(3) NOT NULL,
  `hasCareerPath` tinyint(1) NOT NULL DEFAULT '1',
  `headPositionId` varchar(10) COLLATE utf8mb4_unicode_ci DEFAULT NULL,
  `isManagement` tinyint(1) NOT NULL DEFAULT '0',
  PRIMARY KEY (`departmentId`)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;
/*!40101 SET character_set_client = @saved_cs_client */;
/*!40101 SET @saved_cs_client     = @@character_set_client */;
/*!50503 SET character_set_client = utf8mb4 */;
CREATE TABLE `FacilityIssue` (
  `id` varchar(36) COLLATE utf8mb4_unicode_ci NOT NULL,
  `title` varchar(191) COLLATE utf8mb4_unicode_ci NOT NULL,
  `category` varchar(20) COLLATE utf8mb4_unicode_ci NOT NULL,
  `location` varchar(191) COLLATE utf8mb4_unicode_ci NOT NULL,
  `description` text COLLATE utf8mb4_unicode_ci,
  `urgency` enum('NORMAL','URGENT') COLLATE utf8mb4_unicode_ci NOT NULL DEFAULT 'NORMAL',
  `status` enum('OPEN','IN_PROGRESS','RESOLVED') COLLATE utf8mb4_unicode_ci NOT NULL DEFAULT 'OPEN',
  `statusNote` varchar(1000) COLLATE utf8mb4_unicode_ci DEFAULT NULL,
  `attachments` json DEFAULT NULL,
  `reportedByUserId` varchar(36) COLLATE utf8mb4_unicode_ci NOT NULL,
  `reportedByName` varchar(191) COLLATE utf8mb4_unicode_ci NOT NULL,
  `statusUpdatedByName` varchar(191) COLLATE utf8mb4_unicode_ci DEFAULT NULL,
  `statusUpdatedAt` datetime(3) DEFAULT NULL,
  `resolvedAt` datetime(3) DEFAULT NULL,
  `createdAt` datetime(3) NOT NULL,
  `updatedAt` datetime(3) NOT NULL,
  PRIMARY KEY (`id`),
  KEY `FacilityIssue_status_idx` (`status`,`createdAt`),
  KEY `FacilityIssue_reportedByUserId_idx` (`reportedByUserId`)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;
/*!40101 SET character_set_client = @saved_cs_client */;
/*!40101 SET @saved_cs_client     = @@character_set_client */;
/*!50503 SET character_set_client = utf8mb4 */;
CREATE TABLE `FeatureRequest` (
  `id` varchar(36) COLLATE utf8mb4_unicode_ci NOT NULL,
  `title` varchar(120) COLLATE utf8mb4_unicode_ci NOT NULL,
  `message` text COLLATE utf8mb4_unicode_ci NOT NULL,
  `pageUrl` varchar(500) COLLATE utf8mb4_unicode_ci DEFAULT NULL,
  `appVersion` varchar(20) COLLATE utf8mb4_unicode_ci DEFAULT NULL,
  `requestedByUserId` varchar(36) COLLATE utf8mb4_unicode_ci NOT NULL,
  `requestedByName` varchar(191) COLLATE utf8mb4_unicode_ci NOT NULL,
  `status` enum('NEW','REVIEWED') COLLATE utf8mb4_unicode_ci NOT NULL DEFAULT 'NEW',
  `createdAt` datetime(3) NOT NULL,
  `updatedAt` datetime(3) NOT NULL,
  PRIMARY KEY (`id`)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;
/*!40101 SET character_set_client = @saved_cs_client */;
/*!40101 SET @saved_cs_client     = @@character_set_client */;
/*!50503 SET character_set_client = utf8mb4 */;
CREATE TABLE `GoogleConnection` (
  `id` varchar(191) COLLATE utf8mb4_unicode_ci NOT NULL,
  `accessToken` text COLLATE utf8mb4_unicode_ci NOT NULL,
  `refreshToken` text COLLATE utf8mb4_unicode_ci NOT NULL,
  `expiryDate` bigint NOT NULL,
  `scope` text COLLATE utf8mb4_unicode_ci NOT NULL,
  `createdAt` datetime(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
  `updatedAt` datetime(3) NOT NULL,
  PRIMARY KEY (`id`)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;
/*!40101 SET character_set_client = @saved_cs_client */;
/*!40101 SET @saved_cs_client     = @@character_set_client */;
/*!50503 SET character_set_client = utf8mb4 */;
CREATE TABLE `IncidentReport` (
  `id` varchar(36) COLLATE utf8mb4_unicode_ci NOT NULL,
  `incidentDate` varchar(10) COLLATE utf8mb4_unicode_ci NOT NULL,
  `incidentTime` varchar(5) COLLATE utf8mb4_unicode_ci NOT NULL,
  `location` varchar(191) COLLATE utf8mb4_unicode_ci NOT NULL,
  `description` text COLLATE utf8mb4_unicode_ci NOT NULL,
  `actionsTaken` text COLLATE utf8mb4_unicode_ci NOT NULL,
  `otherChildren` varchar(500) COLLATE utf8mb4_unicode_ci DEFAULT NULL,
  `status` enum('OPEN','PARENT_INFORMED','RESOLVED') COLLATE utf8mb4_unicode_ci NOT NULL DEFAULT 'OPEN',
  `reportedByUserId` varchar(36) COLLATE utf8mb4_unicode_ci NOT NULL,
  `reportedByName` varchar(191) COLLATE utf8mb4_unicode_ci NOT NULL,
  `statusUpdatedByName` varchar(191) COLLATE utf8mb4_unicode_ci DEFAULT NULL,
  `statusUpdatedAt` datetime(3) DEFAULT NULL,
  `createdAt` datetime(3) NOT NULL,
  `updatedAt` datetime(3) NOT NULL,
  PRIMARY KEY (`id`),
  KEY `IncidentReport_incidentDate_idx` (`incidentDate`)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;
/*!40101 SET character_set_client = @saved_cs_client */;
/*!40101 SET @saved_cs_client     = @@character_set_client */;
/*!50503 SET character_set_client = utf8mb4 */;
CREATE TABLE `IncidentReportLog` (
  `id` varchar(36) COLLATE utf8mb4_unicode_ci NOT NULL,
  `incidentReportId` varchar(36) COLLATE utf8mb4_unicode_ci NOT NULL,
  `kind` enum('NOTE','STATUS','EDIT') COLLATE utf8mb4_unicode_ci NOT NULL,
  `body` text COLLATE utf8mb4_unicode_ci,
  `statusFrom` varchar(20) COLLATE utf8mb4_unicode_ci DEFAULT NULL,
  `statusTo` varchar(20) COLLATE utf8mb4_unicode_ci DEFAULT NULL,
  `parentReaction` varchar(20) COLLATE utf8mb4_unicode_ci DEFAULT NULL,
  `authorUserId` varchar(36) COLLATE utf8mb4_unicode_ci NOT NULL,
  `authorName` varchar(191) COLLATE utf8mb4_unicode_ci NOT NULL,
  `createdAt` datetime(3) NOT NULL,
  PRIMARY KEY (`id`),
  KEY `IncidentReportLog_incidentReportId_idx` (`incidentReportId`,`createdAt`)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;
/*!40101 SET character_set_client = @saved_cs_client */;
/*!40101 SET @saved_cs_client     = @@character_set_client */;
/*!50503 SET character_set_client = utf8mb4 */;
CREATE TABLE `IncidentReportStudent` (
  `incidentReportId` varchar(36) COLLATE utf8mb4_unicode_ci NOT NULL,
  `studentId` varchar(36) COLLATE utf8mb4_unicode_ci NOT NULL,
  `childName` varchar(191) COLLATE utf8mb4_unicode_ci NOT NULL,
  PRIMARY KEY (`incidentReportId`,`studentId`),
  KEY `IncidentReportStudent_studentId_idx` (`studentId`)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;
/*!40101 SET character_set_client = @saved_cs_client */;
/*!40101 SET @saved_cs_client     = @@character_set_client */;
/*!50503 SET character_set_client = utf8mb4 */;
CREATE TABLE `Lead` (
  `id` varchar(191) COLLATE utf8mb4_unicode_ci NOT NULL,
  `submittedAt` datetime(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
  `childName` varchar(191) COLLATE utf8mb4_unicode_ci NOT NULL,
  `parentPhone` varchar(191) COLLATE utf8mb4_unicode_ci NOT NULL,
  `childDob` datetime(3) NOT NULL,
  `enrolmentYear` int NOT NULL,
  `status` enum('NEW','CONTACTED','APPOINTMENT_BOOKED','FOLLOW_UP','ENROLLED','LOST','REJECTED') COLLATE utf8mb4_unicode_ci NOT NULL DEFAULT 'NEW',
  `notes` text COLLATE utf8mb4_unicode_ci,
  `appointmentStart` datetime(3) DEFAULT NULL,
  `appointmentEnd` datetime(3) DEFAULT NULL,
  `googleEventId` varchar(191) COLLATE utf8mb4_unicode_ci DEFAULT NULL,
  `googleEventLink` text COLLATE utf8mb4_unicode_ci,
  `appointmentCreatedByUserId` varchar(191) COLLATE utf8mb4_unicode_ci DEFAULT NULL,
  `appointmentIsPlaceholder` tinyint(1) NOT NULL DEFAULT '0',
  `lostReason` text COLLATE utf8mb4_unicode_ci,
  `relationship` varchar(191) COLLATE utf8mb4_unicode_ci DEFAULT NULL,
  `programme` varchar(191) COLLATE utf8mb4_unicode_ci DEFAULT NULL,
  `preferredAppointmentTime` varchar(191) COLLATE utf8mb4_unicode_ci DEFAULT NULL,
  `addressLocation` varchar(191) COLLATE utf8mb4_unicode_ci DEFAULT NULL,
  `needsTransport` tinyint(1) DEFAULT NULL,
  `howDidYouKnow` varchar(191) COLLATE utf8mb4_unicode_ci DEFAULT NULL,
  `ctaSource` varchar(50) COLLATE utf8mb4_unicode_ci DEFAULT NULL,
  `utmSource` varchar(191) COLLATE utf8mb4_unicode_ci DEFAULT NULL,
  `leadTemperature` enum('COOL','WARM','HOT') COLLATE utf8mb4_unicode_ci DEFAULT NULL,
  `deletedAt` datetime(3) DEFAULT NULL,
  `statusChangedAt` datetime(3) DEFAULT NULL,
  `attended` tinyint(1) NOT NULL DEFAULT '0',
  `isQualified` tinyint(1) NOT NULL DEFAULT '1',
  `visitOutcome` enum('ATTENDED','NO_SHOW') COLLATE utf8mb4_unicode_ci DEFAULT NULL,
  `promoCode` varchar(50) COLLATE utf8mb4_unicode_ci DEFAULT NULL,
  PRIMARY KEY (`id`),
  KEY `Lead_submittedAt_idx` (`submittedAt`),
  KEY `Lead_parentPhone_idx` (`parentPhone`),
  KEY `Lead_status_idx` (`status`),
  KEY `Lead_appointmentCreatedByUserId_fkey` (`appointmentCreatedByUserId`),
  CONSTRAINT `Lead_appointmentCreatedByUserId_fkey` FOREIGN KEY (`appointmentCreatedByUserId`) REFERENCES `User` (`id`) ON DELETE SET NULL ON UPDATE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;
/*!40101 SET character_set_client = @saved_cs_client */;
/*!40101 SET @saved_cs_client     = @@character_set_client */;
/*!50503 SET character_set_client = utf8mb4 */;
CREATE TABLE `LeadLabel` (
  `id` varchar(36) COLLATE utf8mb4_unicode_ci NOT NULL,
  `name` varchar(100) COLLATE utf8mb4_unicode_ci NOT NULL,
  `color` varchar(20) COLLATE utf8mb4_unicode_ci NOT NULL,
  `createdAt` datetime(3) NOT NULL,
  `updatedAt` datetime(3) NOT NULL,
  PRIMARY KEY (`id`),
  UNIQUE KEY `LeadLabel_name_uq` (`name`)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;
/*!40101 SET character_set_client = @saved_cs_client */;
/*!40101 SET @saved_cs_client     = @@character_set_client */;
/*!50503 SET character_set_client = utf8mb4 */;
CREATE TABLE `LeadLabelAssignment` (
  `id` varchar(36) COLLATE utf8mb4_unicode_ci NOT NULL,
  `leadId` varchar(36) COLLATE utf8mb4_unicode_ci NOT NULL,
  `labelId` varchar(36) COLLATE utf8mb4_unicode_ci NOT NULL,
  `createdAt` datetime(3) NOT NULL,
  PRIMARY KEY (`id`),
  UNIQUE KEY `LeadLabelAssignment_lead_label_uq` (`leadId`,`labelId`),
  KEY `LeadLabelAssignment_labelId_idx` (`labelId`)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;
/*!40101 SET character_set_client = @saved_cs_client */;
/*!40101 SET @saved_cs_client     = @@character_set_client */;
/*!50503 SET character_set_client = utf8mb4 */;
CREATE TABLE `LevelIncentive` (
  `id` varchar(36) COLLATE utf8mb4_unicode_ci NOT NULL,
  `positionId` varchar(10) COLLATE utf8mb4_unicode_ci NOT NULL,
  `level` int NOT NULL,
  `amount` float NOT NULL DEFAULT '0',
  `updatedAt` datetime(3) NOT NULL,
  PRIMARY KEY (`id`),
  UNIQUE KEY `uq_position_level` (`positionId`,`level`)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;
/*!40101 SET character_set_client = @saved_cs_client */;
/*!40101 SET @saved_cs_client     = @@character_set_client */;
/*!50503 SET character_set_client = utf8mb4 */;
CREATE TABLE `MarketingCampaign` (
  `id` varchar(36) COLLATE utf8mb4_unicode_ci NOT NULL,
  `name` varchar(191) COLLATE utf8mb4_unicode_ci NOT NULL,
  `code` varchar(50) COLLATE utf8mb4_unicode_ci NOT NULL,
  `startDate` datetime(3) NOT NULL,
  `endDate` datetime(3) NOT NULL,
  `createdAt` datetime(3) NOT NULL,
  `updatedAt` datetime(3) NOT NULL,
  PRIMARY KEY (`id`),
  UNIQUE KEY `MarketingCampaign_code_uq` (`code`)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;
/*!40101 SET character_set_client = @saved_cs_client */;
/*!40101 SET @saved_cs_client     = @@character_set_client */;
/*!50503 SET character_set_client = utf8mb4 */;
CREATE TABLE `MedicalClaim` (
  `id` varchar(36) COLLATE utf8mb4_unicode_ci NOT NULL,
  `teacherId` varchar(36) COLLATE utf8mb4_unicode_ci NOT NULL,
  `visitDate` date NOT NULL,
  `clinic` varchar(120) COLLATE utf8mb4_unicode_ci NOT NULL,
  `amountSen` int NOT NULL,
  `approvedSen` int NOT NULL,
  `note` varchar(500) COLLATE utf8mb4_unicode_ci NOT NULL DEFAULT '',
  `paidOn` date DEFAULT NULL,
  `paidReference` varchar(60) COLLATE utf8mb4_unicode_ci DEFAULT NULL,
  `paidAt` datetime(3) DEFAULT NULL,
  `paidByUserId` varchar(36) COLLATE utf8mb4_unicode_ci DEFAULT NULL,
  `paidByName` varchar(191) COLLATE utf8mb4_unicode_ci DEFAULT NULL,
  `recordedAt` datetime(3) NOT NULL,
  `recordedByUserId` varchar(36) COLLATE utf8mb4_unicode_ci NOT NULL,
  `recordedByName` varchar(191) COLLATE utf8mb4_unicode_ci NOT NULL,
  `updatedAt` datetime(3) NOT NULL,
  `version` int NOT NULL DEFAULT '1',
  `createKey` varchar(64) COLLATE utf8mb4_unicode_ci DEFAULT NULL,
  PRIMARY KEY (`id`),
  UNIQUE KEY `MedicalClaim_createKey_key` (`createKey`),
  KEY `MedicalClaim_teacher_visit_idx` (`teacherId`,`visitDate`)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;
/*!40101 SET character_set_client = @saved_cs_client */;
/*!40101 SET @saved_cs_client     = @@character_set_client */;
/*!50503 SET character_set_client = utf8mb4 */;
CREATE TABLE `MedicalClaimFile` (
  `id` varchar(36) COLLATE utf8mb4_unicode_ci NOT NULL,
  `fileName` varchar(64) COLLATE utf8mb4_unicode_ci NOT NULL,
  `claimId` varchar(36) COLLATE utf8mb4_unicode_ci NOT NULL,
  `kind` enum('image','pdf') COLLATE utf8mb4_unicode_ci NOT NULL,
  `mime` varchar(100) COLLATE utf8mb4_unicode_ci NOT NULL,
  `size` int NOT NULL,
  `name` varchar(120) COLLATE utf8mb4_unicode_ci NOT NULL,
  `position` int NOT NULL,
  `createdAt` datetime(3) NOT NULL,
  PRIMARY KEY (`id`),
  KEY `MedicalClaimFile_claim_idx` (`claimId`)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;
/*!40101 SET character_set_client = @saved_cs_client */;
/*!40101 SET @saved_cs_client     = @@character_set_client */;
/*!50503 SET character_set_client = utf8mb4 */;
CREATE TABLE `MedicalClaimHistory` (
  `id` varchar(36) COLLATE utf8mb4_unicode_ci NOT NULL,
  `kind` enum('RECORDED','EDITED','PAID','NOT_PAID','DELETED','SCHOOL_LIMIT','OWN_LIMIT') COLLATE utf8mb4_unicode_ci NOT NULL,
  `teacherId` varchar(36) COLLATE utf8mb4_unicode_ci DEFAULT NULL,
  `claimId` varchar(36) COLLATE utf8mb4_unicode_ci DEFAULT NULL,
  `before` json DEFAULT NULL,
  `after` json DEFAULT NULL,
  `reason` varchar(500) COLLATE utf8mb4_unicode_ci DEFAULT NULL,
  `byUserId` varchar(36) COLLATE utf8mb4_unicode_ci NOT NULL,
  `byName` varchar(191) COLLATE utf8mb4_unicode_ci NOT NULL,
  `at` datetime(3) NOT NULL,
  PRIMARY KEY (`id`),
  KEY `MedicalClaimHistory_claim_idx` (`claimId`),
  KEY `MedicalClaimHistory_teacher_idx` (`teacherId`)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;
/*!40101 SET character_set_client = @saved_cs_client */;
/*!40101 SET @saved_cs_client     = @@character_set_client */;
/*!50503 SET character_set_client = utf8mb4 */;
CREATE TABLE `MedicalClaimLimit` (
  `teacherId` varchar(36) COLLATE utf8mb4_unicode_ci NOT NULL,
  `amountSen` int NOT NULL,
  `updatedAt` datetime(3) NOT NULL,
  PRIMARY KEY (`teacherId`)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;
/*!40101 SET character_set_client = @saved_cs_client */;
/*!40101 SET @saved_cs_client     = @@character_set_client */;
/*!50503 SET character_set_client = utf8mb4 */;
CREATE TABLE `MissionCategory` (
  `code` varchar(50) COLLATE utf8mb4_unicode_ci NOT NULL,
  `name` varchar(191) COLLATE utf8mb4_unicode_ci NOT NULL,
  `achievementName` varchar(191) COLLATE utf8mb4_unicode_ci NOT NULL,
  `description` text COLLATE utf8mb4_unicode_ci,
  `icon` varchar(50) COLLATE utf8mb4_unicode_ci NOT NULL,
  `color` varchar(20) COLLATE utf8mb4_unicode_ci NOT NULL,
  `sortOrder` int NOT NULL DEFAULT '0',
  `createdAt` datetime(3) NOT NULL,
  `updatedAt` datetime(3) NOT NULL,
  PRIMARY KEY (`code`)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;
/*!40101 SET character_set_client = @saved_cs_client */;
/*!40101 SET @saved_cs_client     = @@character_set_client */;
/*!50503 SET character_set_client = utf8mb4 */;
CREATE TABLE `Notification` (
  `id` varchar(36) COLLATE utf8mb4_unicode_ci NOT NULL,
  `userId` varchar(36) COLLATE utf8mb4_unicode_ci NOT NULL,
  `kind` varchar(30) COLLATE utf8mb4_unicode_ci NOT NULL,
  `title` varchar(191) COLLATE utf8mb4_unicode_ci NOT NULL,
  `body` varchar(300) COLLATE utf8mb4_unicode_ci DEFAULT NULL,
  `link` varchar(500) COLLATE utf8mb4_unicode_ci NOT NULL,
  `createdAt` datetime(3) NOT NULL,
  `readAt` datetime(3) DEFAULT NULL,
  PRIMARY KEY (`id`),
  KEY `Notification_user_created_idx` (`userId`,`createdAt`)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;
/*!40101 SET character_set_client = @saved_cs_client */;
/*!40101 SET @saved_cs_client     = @@character_set_client */;
/*!50503 SET character_set_client = utf8mb4 */;
CREATE TABLE `NotificationMute` (
  `id` varchar(36) COLLATE utf8mb4_unicode_ci NOT NULL,
  `userId` varchar(36) COLLATE utf8mb4_unicode_ci NOT NULL,
  `kind` varchar(30) COLLATE utf8mb4_unicode_ci NOT NULL,
  `createdAt` datetime(3) NOT NULL,
  PRIMARY KEY (`id`),
  UNIQUE KEY `NotificationMute_user_kind_key` (`userId`,`kind`)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;
/*!40101 SET character_set_client = @saved_cs_client */;
/*!40101 SET @saved_cs_client     = @@character_set_client */;
/*!50503 SET character_set_client = utf8mb4 */;
CREATE TABLE `OperatingCost` (
  `id` varchar(36) COLLATE utf8mb4_unicode_ci NOT NULL,
  `year` int NOT NULL,
  `month` int NOT NULL,
  `categoryId` varchar(36) COLLATE utf8mb4_unicode_ci NOT NULL,
  `amount` float NOT NULL DEFAULT '0',
  `notes` text COLLATE utf8mb4_unicode_ci,
  `createdAt` datetime(3) NOT NULL,
  `updatedAt` datetime(3) NOT NULL,
  `includeInOperatingCostSum` tinyint(1) NOT NULL DEFAULT '1',
  `importId` varchar(36) COLLATE utf8mb4_unicode_ci DEFAULT NULL,
  PRIMARY KEY (`id`),
  UNIQUE KEY `uq_oc_year_month_category` (`year`,`month`,`categoryId`),
  KEY `idx_oc_year` (`year`),
  KEY `idx_oc_categoryId` (`categoryId`)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;
/*!40101 SET character_set_client = @saved_cs_client */;
/*!40101 SET @saved_cs_client     = @@character_set_client */;
/*!50503 SET character_set_client = utf8mb4 */;
CREATE TABLE `OperatingCostCategory` (
  `id` varchar(36) COLLATE utf8mb4_unicode_ci NOT NULL,
  `name` varchar(191) COLLATE utf8mb4_unicode_ci NOT NULL,
  `groupId` varchar(36) COLLATE utf8mb4_unicode_ci NOT NULL,
  `sortOrder` int NOT NULL DEFAULT '0',
  `defaultAmount` float DEFAULT NULL,
  `monthlyBudget` float DEFAULT NULL,
  `createdAt` datetime(3) NOT NULL,
  `updatedAt` datetime(3) NOT NULL,
  `includeInOperatingCostSum` tinyint(1) NOT NULL DEFAULT '1',
  PRIMARY KEY (`id`),
  KEY `idx_oc_cat_groupId` (`groupId`)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;
/*!40101 SET character_set_client = @saved_cs_client */;
/*!40101 SET @saved_cs_client     = @@character_set_client */;
/*!50503 SET character_set_client = utf8mb4 */;
CREATE TABLE `OperatingCostCategoryGroup` (
  `id` varchar(36) COLLATE utf8mb4_unicode_ci NOT NULL,
  `name` varchar(191) COLLATE utf8mb4_unicode_ci NOT NULL,
  `sortOrder` int NOT NULL DEFAULT '0',
  `createdAt` datetime(3) NOT NULL,
  `updatedAt` datetime(3) NOT NULL,
  `isProtected` tinyint(1) NOT NULL DEFAULT '0',
  `includeInOperatingCostSum` tinyint(1) NOT NULL DEFAULT '1',
  PRIMARY KEY (`id`),
  UNIQUE KEY `uq_ocg_name` (`name`)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;
/*!40101 SET character_set_client = @saved_cs_client */;
/*!40101 SET @saved_cs_client     = @@character_set_client */;
/*!50503 SET character_set_client = utf8mb4 */;
CREATE TABLE `OperatingCostImport` (
  `id` varchar(36) COLLATE utf8mb4_unicode_ci NOT NULL,
  `year` int NOT NULL,
  `month` int NOT NULL,
  `fileName` varchar(191) COLLATE utf8mb4_unicode_ci NOT NULL,
  `provider` varchar(40) COLLATE utf8mb4_unicode_ci NOT NULL,
  `model` varchar(80) COLLATE utf8mb4_unicode_ci NOT NULL,
  `instructionsVersion` int NOT NULL,
  `importedByUserId` varchar(36) COLLATE utf8mb4_unicode_ci NOT NULL,
  `importedByName` varchar(191) COLLATE utf8mb4_unicode_ci NOT NULL,
  `recordedCount` int NOT NULL,
  `recordedTotal` double NOT NULL,
  `notImported` json NOT NULL,
  `dismissedAt` datetime(3) DEFAULT NULL,
  `createdAt` datetime(3) NOT NULL,
  PRIMARY KEY (`id`),
  KEY `OperatingCostImport_year_month_idx` (`year`,`month`)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;
/*!40101 SET character_set_client = @saved_cs_client */;
/*!40101 SET @saved_cs_client     = @@character_set_client */;
/*!50503 SET character_set_client = utf8mb4 */;
CREATE TABLE `OperatingCostImportRule` (
  `id` varchar(36) COLLATE utf8mb4_unicode_ci NOT NULL,
  `lineKey` varchar(191) COLLATE utf8mb4_unicode_ci NOT NULL,
  `lineName` varchar(191) COLLATE utf8mb4_unicode_ci NOT NULL,
  `action` enum('RECORD','SKIP') COLLATE utf8mb4_unicode_ci NOT NULL,
  `categoryId` varchar(36) COLLATE utf8mb4_unicode_ci DEFAULT NULL,
  `createdAt` datetime(3) NOT NULL,
  `updatedAt` datetime(3) NOT NULL,
  PRIMARY KEY (`id`),
  UNIQUE KEY `OperatingCostImportRule_lineKey_key` (`lineKey`)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;
/*!40101 SET character_set_client = @saved_cs_client */;
/*!40101 SET @saved_cs_client     = @@character_set_client */;
/*!50503 SET character_set_client = utf8mb4 */;
CREATE TABLE `Package` (
  `id` varchar(191) COLLATE utf8mb4_unicode_ci NOT NULL,
  `year` int NOT NULL,
  `programme` varchar(191) COLLATE utf8mb4_unicode_ci NOT NULL,
  `age` int NOT NULL,
  `name` varchar(191) COLLATE utf8mb4_unicode_ci NOT NULL,
  `price` double DEFAULT NULL,
  `updatedAt` datetime(3) NOT NULL,
  PRIMARY KEY (`id`),
  UNIQUE KEY `Package_year_programme_age_key` (`year`,`programme`,`age`)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;
/*!40101 SET character_set_client = @saved_cs_client */;
/*!40101 SET @saved_cs_client     = @@character_set_client */;
/*!50503 SET character_set_client = utf8mb4 */;
CREATE TABLE `PersonalTask` (
  `id` varchar(36) COLLATE utf8mb4_unicode_ci NOT NULL,
  `teacherId` varchar(36) COLLATE utf8mb4_unicode_ci NOT NULL,
  `title` varchar(80) COLLATE utf8mb4_unicode_ci NOT NULL,
  `dayOfWeek` int NOT NULL,
  `startMinute` int NOT NULL,
  `durationMinutes` int NOT NULL,
  `createdAt` datetime(3) NOT NULL,
  `updatedAt` datetime(3) NOT NULL,
  PRIMARY KEY (`id`),
  KEY `PersonalTask_teacher_idx` (`teacherId`,`dayOfWeek`)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;
/*!40101 SET character_set_client = @saved_cs_client */;
/*!40101 SET @saved_cs_client     = @@character_set_client */;
/*!50503 SET character_set_client = utf8mb4 */;
CREATE TABLE `PlaceholderTeacher` (
  `id` varchar(36) COLLATE utf8mb4_unicode_ci NOT NULL,
  `name` varchar(191) COLLATE utf8mb4_unicode_ci NOT NULL,
  `color` varchar(7) COLLATE utf8mb4_unicode_ci NOT NULL,
  `branchIds` json DEFAULT NULL,
  `allowedSubjectIds` json DEFAULT NULL,
  `allowedClassroomIds` json DEFAULT NULL,
  `workStartMinute` int NOT NULL,
  `workEndMinute` int NOT NULL,
  `workDays` json DEFAULT NULL,
  `lunchBreakMinutes` int DEFAULT NULL,
  `createdAt` datetime(3) NOT NULL,
  `lunchParts` tinyint NOT NULL DEFAULT '1',
  PRIMARY KEY (`id`)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;
/*!40101 SET character_set_client = @saved_cs_client */;
/*!40101 SET @saved_cs_client     = @@character_set_client */;
/*!50503 SET character_set_client = utf8mb4 */;
CREATE TABLE `PlannerTask` (
  `id` varchar(191) COLLATE utf8mb4_unicode_ci NOT NULL,
  `name` varchar(191) COLLATE utf8mb4_unicode_ci NOT NULL,
  `categoryId` varchar(36) COLLATE utf8mb4_unicode_ci NOT NULL,
  `category` varchar(16) COLLATE utf8mb4_unicode_ci DEFAULT NULL,
  `color` varchar(7) COLLATE utf8mb4_unicode_ci DEFAULT NULL,
  `createdAt` datetime(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
  `defaultDuration` int NOT NULL DEFAULT '30',
  `timesPerWeek` int DEFAULT NULL,
  `daysOfWeek` json DEFAULT NULL,
  `requiredForAll` tinyint(1) NOT NULL DEFAULT '0',
  `usesWorkTime` tinyint(1) NOT NULL DEFAULT '1',
  `autoPlanned` tinyint(1) NOT NULL DEFAULT '1',
  `timesPerDay` int DEFAULT NULL,
  `icon` varchar(32) COLLATE utf8mb4_unicode_ci DEFAULT NULL,
  `timeWindows` json DEFAULT NULL,
  `maxAtOnce` int DEFAULT NULL,
  `isLunch` tinyint(1) NOT NULL DEFAULT '0',
  PRIMARY KEY (`id`),
  KEY `PlannerTask_categoryId_idx` (`categoryId`)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;
/*!40101 SET character_set_client = @saved_cs_client */;
/*!40101 SET @saved_cs_client     = @@character_set_client */;
/*!50503 SET character_set_client = utf8mb4 */;
CREATE TABLE `PlannerTaskCategory` (
  `id` varchar(36) COLLATE utf8mb4_unicode_ci NOT NULL,
  `name` varchar(191) COLLATE utf8mb4_unicode_ci NOT NULL,
  `color` varchar(7) COLLATE utf8mb4_unicode_ci NOT NULL,
  `newTasksUseWorkTime` tinyint(1) NOT NULL DEFAULT '1',
  `sortOrder` int NOT NULL DEFAULT '0',
  `createdAt` datetime(3) NOT NULL,
  `updatedAt` datetime(3) NOT NULL,
  PRIMARY KEY (`id`)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;
/*!40101 SET character_set_client = @saved_cs_client */;
/*!40101 SET @saved_cs_client     = @@character_set_client */;
/*!50503 SET character_set_client = utf8mb4 */;
CREATE TABLE `PointsEarningRule` (
  `id` varchar(36) COLLATE utf8mb4_unicode_ci NOT NULL,
  `icon` varchar(40) COLLATE utf8mb4_unicode_ci NOT NULL,
  `label` varchar(191) COLLATE utf8mb4_unicode_ci NOT NULL,
  `description` text COLLATE utf8mb4_unicode_ci,
  `amount` int NOT NULL,
  `category` varchar(20) COLLATE utf8mb4_unicode_ci NOT NULL DEFAULT 'other',
  `active` tinyint(1) NOT NULL DEFAULT '1',
  `createdAt` datetime(3) NOT NULL,
  `updatedAt` datetime(3) NOT NULL,
  `coreValueIds` json DEFAULT NULL,
  `staffCanRequest` tinyint(1) NOT NULL DEFAULT '0',
  `requestLimit` int DEFAULT '1',
  `staffCanRequestSelf` tinyint(1) NOT NULL DEFAULT '0',
  `selfRequestLimit` int DEFAULT '1',
  `receiveLimit` int DEFAULT NULL,
  `evidenceRequired` tinyint(1) NOT NULL DEFAULT '0',
  `labelZh` varchar(191) COLLATE utf8mb4_unicode_ci DEFAULT NULL,
  PRIMARY KEY (`id`)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;
/*!40101 SET character_set_client = @saved_cs_client */;
/*!40101 SET @saved_cs_client     = @@character_set_client */;
/*!50503 SET character_set_client = utf8mb4 */;
CREATE TABLE `PointsRequest` (
  `id` varchar(36) COLLATE utf8mb4_unicode_ci NOT NULL,
  `requesterUserId` varchar(36) COLLATE utf8mb4_unicode_ci NOT NULL,
  `requesterTeacherId` varchar(36) COLLATE utf8mb4_unicode_ci NOT NULL,
  `requesterName` varchar(191) COLLATE utf8mb4_unicode_ci NOT NULL,
  `teacherId` varchar(36) COLLATE utf8mb4_unicode_ci NOT NULL,
  `ruleId` varchar(36) COLLATE utf8mb4_unicode_ci NOT NULL,
  `ruleLabel` varchar(191) COLLATE utf8mb4_unicode_ci NOT NULL,
  `note` varchar(500) COLLATE utf8mb4_unicode_ci NOT NULL,
  `status` enum('WAITING','APPROVED','DECLINED','WITHDRAWN','CLOSED') COLLATE utf8mb4_unicode_ci NOT NULL DEFAULT 'WAITING',
  `sentMonth` varchar(7) COLLATE utf8mb4_unicode_ci NOT NULL,
  `endedAt` datetime(3) DEFAULT NULL,
  `decidedByUserId` varchar(36) COLLATE utf8mb4_unicode_ci DEFAULT NULL,
  `decidedByName` varchar(191) COLLATE utf8mb4_unicode_ci DEFAULT NULL,
  `reason` varchar(500) COLLATE utf8mb4_unicode_ci DEFAULT NULL,
  `amount` int DEFAULT NULL,
  `transactionId` varchar(36) COLLATE utf8mb4_unicode_ci DEFAULT NULL,
  `createdAt` datetime(3) NOT NULL,
  `updatedAt` datetime(3) NOT NULL,
  `receiverSeesNote` tinyint(1) NOT NULL DEFAULT '0',
  PRIMARY KEY (`id`),
  KEY `PointsRequest_count_idx` (`requesterTeacherId`,`teacherId`,`ruleId`,`sentMonth`),
  KEY `PointsRequest_requester_idx` (`requesterTeacherId`,`createdAt`),
  KEY `PointsRequest_status_idx` (`status`,`createdAt`),
  KEY `PointsRequest_transaction_idx` (`transactionId`)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;
/*!40101 SET character_set_client = @saved_cs_client */;
/*!40101 SET @saved_cs_client     = @@character_set_client */;
/*!50503 SET character_set_client = utf8mb4 */;
CREATE TABLE `PointsRequestFile` (
  `id` varchar(36) COLLATE utf8mb4_unicode_ci NOT NULL,
  `fileName` varchar(64) COLLATE utf8mb4_unicode_ci NOT NULL,
  `requestId` varchar(36) COLLATE utf8mb4_unicode_ci NOT NULL,
  `teacherId` varchar(36) COLLATE utf8mb4_unicode_ci NOT NULL,
  `transactionId` varchar(36) COLLATE utf8mb4_unicode_ci DEFAULT NULL,
  `kind` enum('image','video','pdf') COLLATE utf8mb4_unicode_ci NOT NULL,
  `mime` varchar(100) COLLATE utf8mb4_unicode_ci NOT NULL,
  `size` int NOT NULL,
  `name` varchar(120) COLLATE utf8mb4_unicode_ci NOT NULL,
  `position` int NOT NULL,
  `createdAt` datetime(3) NOT NULL,
  `goneAt` datetime(3) DEFAULT NULL,
  `leaverSeenAt` datetime(3) DEFAULT NULL,
  `removedByUserId` varchar(36) COLLATE utf8mb4_unicode_ci DEFAULT NULL,
  `removedByName` varchar(191) COLLATE utf8mb4_unicode_ci DEFAULT NULL,
  PRIMARY KEY (`id`),
  KEY `PointsRequestFile_request_idx` (`requestId`),
  KEY `PointsRequestFile_transaction_idx` (`transactionId`),
  KEY `PointsRequestFile_teacher_idx` (`teacherId`,`transactionId`),
  KEY `PointsRequestFile_gone_idx` (`goneAt`)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;
/*!40101 SET character_set_client = @saved_cs_client */;
/*!40101 SET @saved_cs_client     = @@character_set_client */;
/*!50503 SET character_set_client = utf8mb4 */;
CREATE TABLE `PointsRewardItem` (
  `id` varchar(36) COLLATE utf8mb4_unicode_ci NOT NULL,
  `icon` varchar(40) COLLATE utf8mb4_unicode_ci NOT NULL,
  `label` varchar(191) COLLATE utf8mb4_unicode_ci NOT NULL,
  `sub` varchar(191) COLLATE utf8mb4_unicode_ci DEFAULT NULL,
  `cost` int NOT NULL,
  `rmValue` decimal(10,2) DEFAULT NULL,
  `stock` enum('in','limited','out') COLLATE utf8mb4_unicode_ci NOT NULL DEFAULT 'in',
  `category` varchar(20) COLLATE utf8mb4_unicode_ci NOT NULL DEFAULT 'other',
  `useWithinDays` int DEFAULT NULL,
  `active` tinyint(1) NOT NULL DEFAULT '1',
  `createdAt` datetime(3) NOT NULL,
  `updatedAt` datetime(3) NOT NULL,
  `needsUseApproval` tinyint(1) NOT NULL DEFAULT '1',
  `readyAtOnce` tinyint(1) NOT NULL DEFAULT '0',
  `needsReceipt` tinyint(1) NOT NULL DEFAULT '0',
  `noMoneyValue` tinyint(1) NOT NULL DEFAULT '0',
  `costByHand` tinyint(1) NOT NULL DEFAULT '0',
  PRIMARY KEY (`id`)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;
/*!40101 SET character_set_client = @saved_cs_client */;
/*!40101 SET @saved_cs_client     = @@character_set_client */;
/*!50503 SET character_set_client = utf8mb4 */;
CREATE TABLE `PointsTransaction` (
  `id` varchar(36) COLLATE utf8mb4_unicode_ci NOT NULL,
  `teacherId` varchar(36) COLLATE utf8mb4_unicode_ci NOT NULL,
  `kind` enum('earned','redeemed','deducted','refunded','lapsed') COLLATE utf8mb4_unicode_ci NOT NULL,
  `label` varchar(191) COLLATE utf8mb4_unicode_ci NOT NULL,
  `delta` int NOT NULL,
  `balanceAfter` int NOT NULL,
  `date` varchar(10) COLLATE utf8mb4_unicode_ci NOT NULL,
  `ruleId` varchar(36) COLLATE utf8mb4_unicode_ci DEFAULT NULL,
  `redemptionId` varchar(36) COLLATE utf8mb4_unicode_ci DEFAULT NULL,
  `note` text COLLATE utf8mb4_unicode_ci,
  `createdBy` varchar(191) COLLATE utf8mb4_unicode_ci DEFAULT NULL,
  `createdByName` varchar(191) COLLATE utf8mb4_unicode_ci DEFAULT NULL,
  `createdByUserId` varchar(36) COLLATE utf8mb4_unicode_ci DEFAULT NULL,
  `coreValues` json DEFAULT NULL,
  `suggestedByUserId` varchar(36) COLLATE utf8mb4_unicode_ci DEFAULT NULL,
  `suggestedByName` varchar(191) COLLATE utf8mb4_unicode_ci DEFAULT NULL,
  `selfRequested` tinyint(1) NOT NULL DEFAULT '0',
  `createdAt` datetime(3) NOT NULL,
  PRIMARY KEY (`id`),
  KEY `idx_pt_teacher` (`teacherId`),
  KEY `PointsTransaction_kind_date_idx` (`kind`,`date`,`teacherId`,`delta`),
  KEY `PointsTransaction_rule_idx` (`ruleId`,`kind`,`date`)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;
/*!40101 SET character_set_client = @saved_cs_client */;
/*!40101 SET @saved_cs_client     = @@character_set_client */;
/*!50503 SET character_set_client = utf8mb4 */;
CREATE TABLE `PointsTransactionChange` (
  `id` varchar(36) COLLATE utf8mb4_unicode_ci NOT NULL,
  `transactionId` varchar(36) COLLATE utf8mb4_unicode_ci NOT NULL,
  `teacherId` varchar(36) COLLATE utf8mb4_unicode_ci NOT NULL,
  `action` enum('corrected','removed') COLLATE utf8mb4_unicode_ci NOT NULL,
  `oldDelta` int NOT NULL,
  `newDelta` int DEFAULT NULL,
  `oldLabel` varchar(191) COLLATE utf8mb4_unicode_ci NOT NULL,
  `newLabel` varchar(191) COLLATE utf8mb4_unicode_ci DEFAULT NULL,
  `reason` varchar(500) COLLATE utf8mb4_unicode_ci NOT NULL,
  `changedByUserId` varchar(36) COLLATE utf8mb4_unicode_ci DEFAULT NULL,
  `changedByName` varchar(191) COLLATE utf8mb4_unicode_ci DEFAULT NULL,
  `changedAt` datetime(3) NOT NULL,
  PRIMARY KEY (`id`),
  KEY `PointsTransactionChange_teacher_idx` (`teacherId`,`changedAt`)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;
/*!40101 SET character_set_client = @saved_cs_client */;
/*!40101 SET @saved_cs_client     = @@character_set_client */;
/*!50503 SET character_set_client = utf8mb4 */;
CREATE TABLE `Position` (
  `positionId` varchar(10) COLLATE utf8mb4_unicode_ci NOT NULL,
  `name` varchar(191) COLLATE utf8mb4_unicode_ci NOT NULL,
  `titleWeight` double NOT NULL DEFAULT '0',
  `basicSalary` float NOT NULL DEFAULT '0',
  `payRangeMin` float DEFAULT NULL,
  `payRangeMax` float DEFAULT NULL,
  `maxLevel` int NOT NULL DEFAULT '5',
  `sortOrder` int NOT NULL DEFAULT '0',
  `createdAt` datetime(3) NOT NULL,
  `updatedAt` datetime(3) NOT NULL,
  `inCareerProgression` tinyint(1) NOT NULL DEFAULT '1',
  `badgeUrl` varchar(500) COLLATE utf8mb4_unicode_ci DEFAULT NULL,
  `starColor` varchar(20) COLLATE utf8mb4_unicode_ci DEFAULT NULL,
  `description` text COLLATE utf8mb4_unicode_ci,
  `roleFocus` varchar(191) COLLATE utf8mb4_unicode_ci DEFAULT NULL,
  `maxSalary` float DEFAULT NULL,
  `departmentId` varchar(20) COLLATE utf8mb4_unicode_ci DEFAULT NULL,
  `authRoleId` varchar(36) COLLATE utf8mb4_unicode_ci DEFAULT NULL,
  `reportsToPositionId` varchar(10) COLLATE utf8mb4_unicode_ci DEFAULT NULL,
  PRIMARY KEY (`positionId`)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;
/*!40101 SET character_set_client = @saved_cs_client */;
/*!40101 SET @saved_cs_client     = @@character_set_client */;
/*!50503 SET character_set_client = utf8mb4 */;
CREATE TABLE `ProfitSharePublication` (
  `id` varchar(36) COLLATE utf8mb4_unicode_ci NOT NULL,
  `year` int NOT NULL,
  `month` int NOT NULL,
  `action` enum('PUBLISHED','UNPUBLISHED') COLLATE utf8mb4_unicode_ci NOT NULL,
  `poolAmount` decimal(12,2) DEFAULT NULL,
  `annualBonusAmount` decimal(12,2) DEFAULT NULL,
  `hit` tinyint(1) DEFAULT NULL,
  `suggestedHit` tinyint(1) DEFAULT NULL,
  `suggestedPoolAmount` decimal(12,2) DEFAULT NULL,
  `suggestedAnnualBonusAmount` decimal(12,2) DEFAULT NULL,
  `reason` varchar(500) COLLATE utf8mb4_unicode_ci DEFAULT NULL,
  `byUserId` varchar(36) COLLATE utf8mb4_unicode_ci NOT NULL,
  `byName` varchar(191) COLLATE utf8mb4_unicode_ci NOT NULL,
  `createdAt` datetime(3) NOT NULL,
  PRIMARY KEY (`id`),
  KEY `ProfitSharePublication_year_month_idx` (`year`,`month`)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;
/*!40101 SET character_set_client = @saved_cs_client */;
/*!40101 SET @saved_cs_client     = @@character_set_client */;
/*!50503 SET character_set_client = utf8mb4 */;
CREATE TABLE `PurchaseRequest` (
  `id` varchar(36) COLLATE utf8mb4_unicode_ci NOT NULL,
  `item` varchar(191) COLLATE utf8mb4_unicode_ci NOT NULL,
  `quantity` varchar(50) COLLATE utf8mb4_unicode_ci NOT NULL,
  `purpose` varchar(191) COLLATE utf8mb4_unicode_ci NOT NULL,
  `note` text COLLATE utf8mb4_unicode_ci,
  `link` varchar(500) COLLATE utf8mb4_unicode_ci DEFAULT NULL,
  `photos` json DEFAULT NULL,
  `status` enum('REQUESTED','APPROVED','BOUGHT','NOT_BUYING','CANCELLED') COLLATE utf8mb4_unicode_ci NOT NULL DEFAULT 'REQUESTED',
  `buyer` enum('SUPERVISOR','SELF') COLLATE utf8mb4_unicode_ci NOT NULL DEFAULT 'SUPERVISOR',
  `cost` decimal(10,2) DEFAULT NULL,
  `receipt` json DEFAULT NULL,
  `declineReason` varchar(500) COLLATE utf8mb4_unicode_ci DEFAULT NULL,
  `supervisorNote` varchar(500) COLLATE utf8mb4_unicode_ci DEFAULT NULL,
  `supervisorNoteByName` varchar(191) COLLATE utf8mb4_unicode_ci DEFAULT NULL,
  `requestedByUserId` varchar(36) COLLATE utf8mb4_unicode_ci NOT NULL,
  `requestedByName` varchar(191) COLLATE utf8mb4_unicode_ci NOT NULL,
  `handledByName` varchar(191) COLLATE utf8mb4_unicode_ci DEFAULT NULL,
  `handledAt` datetime(3) DEFAULT NULL,
  `createdAt` datetime(3) NOT NULL,
  `updatedAt` datetime(3) NOT NULL,
  PRIMARY KEY (`id`),
  KEY `PurchaseRequest_status_idx` (`status`,`handledAt`),
  KEY `PurchaseRequest_requestedByUserId_idx` (`requestedByUserId`)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;
/*!40101 SET character_set_client = @saved_cs_client */;
/*!40101 SET @saved_cs_client     = @@character_set_client */;
/*!50503 SET character_set_client = utf8mb4 */;
CREATE TABLE `PurchaseRequestLog` (
  `id` varchar(36) COLLATE utf8mb4_unicode_ci NOT NULL,
  `purchaseRequestId` varchar(36) COLLATE utf8mb4_unicode_ci NOT NULL,
  `kind` enum('REQUESTED','EDITED','CANCELLED','APPROVED','BOUGHT','BACK_TO_LIST','NOT_BUYING','COST','NOTE') COLLATE utf8mb4_unicode_ci NOT NULL,
  `detail` varchar(500) COLLATE utf8mb4_unicode_ci DEFAULT NULL,
  `authorUserId` varchar(36) COLLATE utf8mb4_unicode_ci NOT NULL,
  `authorName` varchar(191) COLLATE utf8mb4_unicode_ci NOT NULL,
  `createdAt` datetime(3) NOT NULL,
  PRIMARY KEY (`id`),
  KEY `PurchaseRequestLog_request_idx` (`purchaseRequestId`,`createdAt`)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;
/*!40101 SET character_set_client = @saved_cs_client */;
/*!40101 SET @saved_cs_client     = @@character_set_client */;
/*!50503 SET character_set_client = utf8mb4 */;
CREATE TABLE `RewardPayment` (
  `id` varchar(36) COLLATE utf8mb4_unicode_ci NOT NULL,
  `redemptionId` varchar(36) COLLATE utf8mb4_unicode_ci NOT NULL,
  `receiptId` varchar(36) COLLATE utf8mb4_unicode_ci NOT NULL,
  `teacherId` varchar(36) COLLATE utf8mb4_unicode_ci NOT NULL,
  `kind` enum('PAID','NOT_PAID') COLLATE utf8mb4_unicode_ci NOT NULL,
  `amountSen` int NOT NULL,
  `paidOn` date NOT NULL,
  `reference` varchar(60) COLLATE utf8mb4_unicode_ci DEFAULT NULL,
  `reason` varchar(500) COLLATE utf8mb4_unicode_ci DEFAULT NULL,
  `byUserId` varchar(36) COLLATE utf8mb4_unicode_ci NOT NULL,
  `byName` varchar(191) COLLATE utf8mb4_unicode_ci DEFAULT NULL,
  `at` datetime(3) NOT NULL,
  PRIMARY KEY (`id`),
  KEY `RewardPayment_receipt_idx` (`receiptId`)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;
/*!40101 SET character_set_client = @saved_cs_client */;
/*!40101 SET @saved_cs_client     = @@character_set_client */;
/*!50503 SET character_set_client = utf8mb4 */;
CREATE TABLE `RewardReceipt` (
  `id` varchar(36) COLLATE utf8mb4_unicode_ci NOT NULL,
  `redemptionId` varchar(36) COLLATE utf8mb4_unicode_ci NOT NULL,
  `teacherId` varchar(36) COLLATE utf8mb4_unicode_ci NOT NULL,
  `status` enum('SUBMITTED','APPROVED','DECLINED') COLLATE utf8mb4_unicode_ci NOT NULL,
  `spentSen` int NOT NULL,
  `receiptDate` date NOT NULL,
  `payableSen` int DEFAULT NULL,
  `note` varchar(500) COLLATE utf8mb4_unicode_ci DEFAULT NULL,
  `declineReason` varchar(500) COLLATE utf8mb4_unicode_ci DEFAULT NULL,
  `decidedAt` datetime(3) DEFAULT NULL,
  `decidedByUserId` varchar(36) COLLATE utf8mb4_unicode_ci DEFAULT NULL,
  `decidedByName` varchar(191) COLLATE utf8mb4_unicode_ci DEFAULT NULL,
  `paidOn` date DEFAULT NULL,
  `paidReference` varchar(60) COLLATE utf8mb4_unicode_ci DEFAULT NULL,
  `paidAt` datetime(3) DEFAULT NULL,
  `paidByUserId` varchar(36) COLLATE utf8mb4_unicode_ci DEFAULT NULL,
  `paidByName` varchar(191) COLLATE utf8mb4_unicode_ci DEFAULT NULL,
  `submittedAt` datetime(3) NOT NULL,
  PRIMARY KEY (`id`),
  KEY `RewardReceipt_redemption_idx` (`redemptionId`,`submittedAt`),
  KEY `RewardReceipt_status_idx` (`status`,`decidedAt`),
  KEY `RewardReceipt_paidOn_idx` (`paidOn`)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;
/*!40101 SET character_set_client = @saved_cs_client */;
/*!40101 SET @saved_cs_client     = @@character_set_client */;
/*!50503 SET character_set_client = utf8mb4 */;
CREATE TABLE `RewardReceiptFile` (
  `id` varchar(36) COLLATE utf8mb4_unicode_ci NOT NULL,
  `fileName` varchar(64) COLLATE utf8mb4_unicode_ci NOT NULL,
  `receiptId` varchar(36) COLLATE utf8mb4_unicode_ci NOT NULL,
  `kind` enum('image','pdf') COLLATE utf8mb4_unicode_ci NOT NULL,
  `mime` varchar(100) COLLATE utf8mb4_unicode_ci NOT NULL,
  `size` int NOT NULL,
  `name` varchar(120) COLLATE utf8mb4_unicode_ci NOT NULL,
  `position` int NOT NULL,
  `createdAt` datetime(3) NOT NULL,
  PRIMARY KEY (`id`),
  KEY `RewardReceiptFile_receipt_idx` (`receiptId`)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;
/*!40101 SET character_set_client = @saved_cs_client */;
/*!40101 SET @saved_cs_client     = @@character_set_client */;
/*!50503 SET character_set_client = utf8mb4 */;
CREATE TABLE `RewardRedemption` (
  `id` varchar(36) COLLATE utf8mb4_unicode_ci NOT NULL,
  `teacherId` varchar(36) COLLATE utf8mb4_unicode_ci NOT NULL,
  `rewardId` varchar(36) COLLATE utf8mb4_unicode_ci NOT NULL,
  `label` varchar(191) COLLATE utf8mb4_unicode_ci NOT NULL,
  `icon` varchar(40) COLLATE utf8mb4_unicode_ci NOT NULL,
  `pointsSpent` int NOT NULL,
  `rmValue` decimal(10,2) DEFAULT NULL,
  `status` enum('redeemed','pending','delivered','use_requested','used','cancelled') COLLATE utf8mb4_unicode_ci NOT NULL DEFAULT 'redeemed',
  `voucherCode` varchar(60) COLLATE utf8mb4_unicode_ci DEFAULT NULL,
  `redemptionCode` varchar(40) COLLATE utf8mb4_unicode_ci NOT NULL,
  `instructions` text COLLATE utf8mb4_unicode_ci,
  `redeemedDate` varchar(10) COLLATE utf8mb4_unicode_ci NOT NULL,
  `createdAt` datetime(3) NOT NULL,
  `updatedAt` datetime(3) NOT NULL,
  `cancelReason` varchar(500) COLLATE utf8mb4_unicode_ci DEFAULT NULL,
  `cancelledAt` datetime(3) DEFAULT NULL,
  `cancelledByName` varchar(191) COLLATE utf8mb4_unicode_ci DEFAULT NULL,
  `cancelledByUserId` varchar(36) COLLATE utf8mb4_unicode_ci DEFAULT NULL,
  `deliveredAt` datetime(3) DEFAULT NULL,
  `deliveredByName` varchar(191) COLLATE utf8mb4_unicode_ci DEFAULT NULL,
  `deliveredByUserId` varchar(36) COLLATE utf8mb4_unicode_ci DEFAULT NULL,
  `expiresOn` varchar(10) COLLATE utf8mb4_unicode_ci DEFAULT NULL,
  `useOn` varchar(10) COLLATE utf8mb4_unicode_ci DEFAULT NULL,
  `useNote` varchar(500) COLLATE utf8mb4_unicode_ci DEFAULT NULL,
  `useRequestedAt` datetime(3) DEFAULT NULL,
  `useDeclineReason` varchar(500) COLLATE utf8mb4_unicode_ci DEFAULT NULL,
  `usedAt` datetime(3) DEFAULT NULL,
  `usedByName` varchar(191) COLLATE utf8mb4_unicode_ci DEFAULT NULL,
  `usedByUserId` varchar(36) COLLATE utf8mb4_unicode_ci DEFAULT NULL,
  `needsUseApproval` tinyint(1) NOT NULL DEFAULT '1',
  `readyAtOnce` tinyint(1) NOT NULL DEFAULT '0',
  `needsReceipt` tinyint(1) NOT NULL DEFAULT '0',
  PRIMARY KEY (`id`),
  KEY `idx_rr_teacher` (`teacherId`),
  KEY `RewardRedemption_status_idx` (`status`,`redeemedDate`),
  KEY `RewardRedemption_reward_idx` (`rewardId`,`status`,`redeemedDate`)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;
/*!40101 SET character_set_client = @saved_cs_client */;
/*!40101 SET @saved_cs_client     = @@character_set_client */;
/*!50503 SET character_set_client = utf8mb4 */;
CREATE TABLE `SavedTimetable` (
  `id` varchar(36) COLLATE utf8mb4_unicode_ci NOT NULL,
  `name` varchar(191) COLLATE utf8mb4_unicode_ci NOT NULL,
  `blocks` json NOT NULL,
  `createdAt` datetime(3) NOT NULL,
  `updatedAt` datetime(3) NOT NULL,
  `branchId` varchar(36) COLLATE utf8mb4_unicode_ci DEFAULT NULL,
  `status` varchar(16) COLLATE utf8mb4_unicode_ci NOT NULL DEFAULT 'draft',
  `publishedAt` datetime(3) DEFAULT NULL,
  `publishAt` datetime(3) DEFAULT NULL,
  `lastActionKind` varchar(16) COLLATE utf8mb4_unicode_ci DEFAULT NULL,
  `lastActionByUserId` varchar(36) COLLATE utf8mb4_unicode_ci DEFAULT NULL,
  `lastActionByName` varchar(191) COLLATE utf8mb4_unicode_ci DEFAULT NULL,
  `lastActionAt` datetime(3) DEFAULT NULL,
  PRIMARY KEY (`id`)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;
/*!40101 SET character_set_client = @saved_cs_client */;
/*!40101 SET @saved_cs_client     = @@character_set_client */;
/*!50503 SET character_set_client = utf8mb4 */;
CREATE TABLE `ScheduleBlock` (
  `id` varchar(191) COLLATE utf8mb4_unicode_ci NOT NULL,
  `weekDate` datetime(3) NOT NULL,
  `dayOfWeek` int NOT NULL,
  `startMinute` int NOT NULL,
  `durationMinutes` int NOT NULL DEFAULT '30',
  `teacherId` varchar(36) COLLATE utf8mb4_unicode_ci DEFAULT NULL,
  `subjectId` varchar(191) COLLATE utf8mb4_unicode_ci DEFAULT NULL,
  `taskId` varchar(191) COLLATE utf8mb4_unicode_ci DEFAULT NULL,
  `classroomId` varchar(191) COLLATE utf8mb4_unicode_ci DEFAULT NULL,
  `notes` text COLLATE utf8mb4_unicode_ci,
  `createdAt` datetime(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
  `updatedAt` datetime(3) NOT NULL,
  `assignedTeacherIds` json DEFAULT NULL,
  `branchId` varchar(36) COLLATE utf8mb4_unicode_ci DEFAULT NULL,
  `isLocked` tinyint(1) NOT NULL DEFAULT '0',
  PRIMARY KEY (`id`),
  KEY `ScheduleBlock_weekDate_idx` (`weekDate`),
  KEY `ScheduleBlock_teacherId_idx` (`teacherId`),
  KEY `ScheduleBlock_subjectId_fkey` (`subjectId`),
  KEY `ScheduleBlock_taskId_fkey` (`taskId`),
  KEY `ScheduleBlock_classroomId_fkey` (`classroomId`),
  KEY `ScheduleBlock_weekDate_branchId_idx` (`weekDate`,`branchId`),
  CONSTRAINT `ScheduleBlock_classroomId_fkey` FOREIGN KEY (`classroomId`) REFERENCES `Classroom` (`id`) ON DELETE SET NULL ON UPDATE CASCADE,
  CONSTRAINT `ScheduleBlock_subjectId_fkey` FOREIGN KEY (`subjectId`) REFERENCES `Subject` (`id`) ON DELETE SET NULL ON UPDATE CASCADE,
  CONSTRAINT `ScheduleBlock_taskId_fkey` FOREIGN KEY (`taskId`) REFERENCES `PlannerTask` (`id`) ON DELETE SET NULL ON UPDATE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;
/*!40101 SET character_set_client = @saved_cs_client */;
/*!40101 SET @saved_cs_client     = @@character_set_client */;
/*!50503 SET character_set_client = utf8mb4 */;
CREATE TABLE `SchoolEvent` (
  `id` varchar(36) COLLATE utf8mb4_unicode_ci NOT NULL,
  `status` enum('PLANNING','CONFIRMED','CANCELLED') COLLATE utf8mb4_unicode_ci NOT NULL,
  `title` varchar(120) COLLATE utf8mb4_unicode_ci NOT NULL,
  `body` text COLLATE utf8mb4_unicode_ci,
  `place` varchar(120) COLLATE utf8mb4_unicode_ci DEFAULT NULL,
  `firstDay` date NOT NULL,
  `lastDay` date NOT NULL,
  `startMinute` smallint DEFAULT NULL,
  `endMinute` smallint DEFAULT NULL,
  `audienceEveryone` tinyint(1) NOT NULL DEFAULT '1',
  `audienceBranchIds` json DEFAULT NULL,
  `audienceDepartmentIds` json DEFAULT NULL,
  `inChargeTeacherId` varchar(36) COLLATE utf8mb4_unicode_ci DEFAULT NULL,
  `announced` json DEFAULT NULL,
  `changedFrom` json DEFAULT NULL,
  `lastToldAt` datetime(3) DEFAULT NULL,
  `reason` varchar(500) COLLATE utf8mb4_unicode_ci DEFAULT NULL,
  `confirmedAt` datetime(3) DEFAULT NULL,
  `cancelledAt` datetime(3) DEFAULT NULL,
  `boardUntil` date DEFAULT NULL,
  `remindedWeekFor` date DEFAULT NULL,
  `remindedDayFor` date DEFAULT NULL,
  `version` int NOT NULL DEFAULT '1',
  `createdByUserId` varchar(36) COLLATE utf8mb4_unicode_ci NOT NULL,
  `createdAt` datetime(3) NOT NULL,
  `updatedAt` datetime(3) NOT NULL,
  `updatedByUserId` varchar(36) COLLATE utf8mb4_unicode_ci DEFAULT NULL,
  `updatedByName` varchar(191) COLLATE utf8mb4_unicode_ci DEFAULT NULL,
  `monthOnly` tinyint(1) NOT NULL DEFAULT '0',
  `stageId` varchar(36) COLLATE utf8mb4_unicode_ci DEFAULT NULL,
  `notes` text COLLATE utf8mb4_unicode_ci,
  `notesUpdatedAt` datetime(3) DEFAULT NULL,
  `notesUpdatedByName` varchar(191) COLLATE utf8mb4_unicode_ci DEFAULT NULL,
  `copiedFromId` varchar(36) COLLATE utf8mb4_unicode_ci DEFAULT NULL,
  PRIMARY KEY (`id`),
  KEY `SchoolEvent_status_lastDay_idx` (`status`,`lastDay`),
  KEY `SchoolEvent_stageId_idx` (`stageId`)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;
/*!40101 SET character_set_client = @saved_cs_client */;
/*!40101 SET @saved_cs_client     = @@character_set_client */;
/*!50503 SET character_set_client = utf8mb4 */;
CREATE TABLE `SchoolEventHistory` (
  `id` varchar(36) COLLATE utf8mb4_unicode_ci NOT NULL,
  `eventId` varchar(36) COLLATE utf8mb4_unicode_ci NOT NULL,
  `kind` varchar(30) COLLATE utf8mb4_unicode_ci NOT NULL,
  `byUserId` varchar(36) COLLATE utf8mb4_unicode_ci DEFAULT NULL,
  `byName` varchar(191) COLLATE utf8mb4_unicode_ci DEFAULT NULL,
  `at` datetime(3) NOT NULL,
  `detail` json DEFAULT NULL,
  PRIMARY KEY (`id`),
  KEY `SchoolEventHistory_event_at_idx` (`eventId`,`at`)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;
/*!40101 SET character_set_client = @saved_cs_client */;
/*!40101 SET @saved_cs_client     = @@character_set_client */;
/*!50503 SET character_set_client = utf8mb4 */;
CREATE TABLE `SchoolEventStage` (
  `id` varchar(36) COLLATE utf8mb4_unicode_ci NOT NULL,
  `name` varchar(60) COLLATE utf8mb4_unicode_ci NOT NULL,
  `sortOrder` int NOT NULL DEFAULT '0',
  `createdAt` datetime(3) NOT NULL,
  `updatedAt` datetime(3) NOT NULL,
  PRIMARY KEY (`id`)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;
/*!40101 SET character_set_client = @saved_cs_client */;
/*!40101 SET @saved_cs_client     = @@character_set_client */;
/*!50503 SET character_set_client = utf8mb4 */;
CREATE TABLE `SchoolNews` (
  `id` varchar(36) COLLATE utf8mb4_unicode_ci NOT NULL,
  `kind` enum('ENROLMENT') COLLATE utf8mb4_unicode_ci NOT NULL,
  `sourceId` varchar(36) COLLATE utf8mb4_unicode_ci NOT NULL,
  `title` varchar(191) COLLATE utf8mb4_unicode_ci NOT NULL,
  `body` varchar(300) COLLATE utf8mb4_unicode_ci NOT NULL,
  `postedAt` datetime(3) NOT NULL,
  `hiddenAt` datetime(3) DEFAULT NULL,
  `hiddenByUserId` varchar(36) COLLATE utf8mb4_unicode_ci DEFAULT NULL,
  PRIMARY KEY (`id`),
  UNIQUE KEY `SchoolNews_kind_sourceId_key` (`kind`,`sourceId`),
  KEY `SchoolNews_postedAt_idx` (`postedAt`)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;
/*!40101 SET character_set_client = @saved_cs_client */;
/*!40101 SET @saved_cs_client     = @@character_set_client */;
/*!50503 SET character_set_client = utf8mb4 */;
CREATE TABLE `SeniorityIncrement` (
  `id` varchar(36) COLLATE utf8mb4_unicode_ci NOT NULL,
  `teacherId` varchar(36) COLLATE utf8mb4_unicode_ci NOT NULL,
  `amount` double NOT NULL,
  `effectiveDate` datetime(3) NOT NULL,
  `note` varchar(500) COLLATE utf8mb4_unicode_ci DEFAULT NULL,
  `createdAt` datetime(3) NOT NULL,
  `createdByName` varchar(191) COLLATE utf8mb4_unicode_ci DEFAULT NULL,
  PRIMARY KEY (`id`),
  KEY `SeniorityIncrement_teacher_idx` (`teacherId`,`effectiveDate`)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;
/*!40101 SET character_set_client = @saved_cs_client */;
/*!40101 SET @saved_cs_client     = @@character_set_client */;
/*!50503 SET character_set_client = utf8mb4 */;
CREATE TABLE `SensitiveAccessLog` (
  `id` varchar(36) COLLATE utf8mb4_unicode_ci NOT NULL,
  `userId` varchar(36) COLLATE utf8mb4_unicode_ci NOT NULL,
  `userEmail` varchar(191) COLLATE utf8mb4_unicode_ci NOT NULL,
  `area` varchar(30) COLLATE utf8mb4_unicode_ci NOT NULL,
  `action` varchar(191) COLLATE utf8mb4_unicode_ci NOT NULL,
  `subjectTeacherId` varchar(36) COLLATE utf8mb4_unicode_ci DEFAULT NULL,
  `ip` varchar(64) COLLATE utf8mb4_unicode_ci DEFAULT NULL,
  `createdAt` datetime(3) NOT NULL,
  PRIMARY KEY (`id`),
  KEY `SensitiveAccessLog_created_idx` (`createdAt`),
  KEY `SensitiveAccessLog_user_idx` (`userId`)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;
/*!40101 SET character_set_client = @saved_cs_client */;
/*!40101 SET @saved_cs_client     = @@character_set_client */;
/*!50503 SET character_set_client = utf8mb4 */;
CREATE TABLE `SopCategory` (
  `id` varchar(36) COLLATE utf8mb4_unicode_ci NOT NULL,
  `name` varchar(100) COLLATE utf8mb4_unicode_ci NOT NULL,
  `color` varchar(20) COLLATE utf8mb4_unicode_ci NOT NULL,
  `displayOrder` int NOT NULL DEFAULT '0',
  `deletedAt` datetime(3) DEFAULT NULL,
  `createdAt` datetime(3) NOT NULL,
  `updatedAt` datetime(3) NOT NULL,
  `allPositions` tinyint(1) NOT NULL DEFAULT '0',
  PRIMARY KEY (`id`)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;
/*!40101 SET character_set_client = @saved_cs_client */;
/*!40101 SET @saved_cs_client     = @@character_set_client */;
/*!50503 SET character_set_client = utf8mb4 */;
CREATE TABLE `SopCategoryPosition` (
  `id` varchar(36) COLLATE utf8mb4_unicode_ci NOT NULL,
  `categoryId` varchar(36) COLLATE utf8mb4_unicode_ci NOT NULL,
  `positionId` varchar(10) COLLATE utf8mb4_unicode_ci NOT NULL,
  `createdAt` datetime(3) NOT NULL,
  PRIMARY KEY (`id`),
  UNIQUE KEY `SopCategoryPosition_category_position_key` (`categoryId`,`positionId`),
  KEY `SopCategoryPosition_positionId_idx` (`positionId`)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;
/*!40101 SET character_set_client = @saved_cs_client */;
/*!40101 SET @saved_cs_client     = @@character_set_client */;
/*!50503 SET character_set_client = utf8mb4 */;
CREATE TABLE `SopFavorite` (
  `id` varchar(36) COLLATE utf8mb4_unicode_ci NOT NULL,
  `userId` varchar(36) COLLATE utf8mb4_unicode_ci NOT NULL,
  `sopTemplateId` varchar(36) COLLATE utf8mb4_unicode_ci NOT NULL,
  `createdAt` datetime(3) NOT NULL,
  PRIMARY KEY (`id`),
  UNIQUE KEY `SopFavorite_user_guide_key` (`userId`,`sopTemplateId`)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;
/*!40101 SET character_set_client = @saved_cs_client */;
/*!40101 SET @saved_cs_client     = @@character_set_client */;
/*!50503 SET character_set_client = utf8mb4 */;
CREATE TABLE `SopObservation` (
  `id` varchar(36) COLLATE utf8mb4_unicode_ci NOT NULL,
  `teacherId` varchar(36) COLLATE utf8mb4_unicode_ci NOT NULL,
  `sopTemplateId` varchar(36) COLLATE utf8mb4_unicode_ci NOT NULL,
  `status` enum('PENDING_TRAINER','PENDING_ASSESSOR','CERTIFIED') COLLATE utf8mb4_unicode_ci NOT NULL DEFAULT 'PENDING_TRAINER',
  `trainerName` varchar(191) COLLATE utf8mb4_unicode_ci DEFAULT NULL,
  `trainerAt` datetime(3) DEFAULT NULL,
  `assessorName` varchar(191) COLLATE utf8mb4_unicode_ci DEFAULT NULL,
  `assessorAt` datetime(3) DEFAULT NULL,
  `notes` text COLLATE utf8mb4_unicode_ci,
  `marking` json DEFAULT NULL,
  `createdAt` datetime(3) NOT NULL,
  `updatedAt` datetime(3) NOT NULL,
  `trainerId` varchar(36) COLLATE utf8mb4_unicode_ci DEFAULT NULL,
  PRIMARY KEY (`id`),
  KEY `SopObservation_teacherId_idx` (`teacherId`),
  KEY `SopObservation_sopTemplateId_idx` (`sopTemplateId`)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;
/*!40101 SET character_set_client = @saved_cs_client */;
/*!40101 SET @saved_cs_client     = @@character_set_client */;
/*!50503 SET character_set_client = utf8mb4 */;
CREATE TABLE `SopObservationStepResult` (
  `id` varchar(36) COLLATE utf8mb4_unicode_ci NOT NULL,
  `observationId` varchar(36) COLLATE utf8mb4_unicode_ci NOT NULL,
  `sopStepId` varchar(36) COLLATE utf8mb4_unicode_ci NOT NULL,
  `passed` enum('PASS','FAIL','NA') COLLATE utf8mb4_unicode_ci NOT NULL DEFAULT 'NA',
  `level` int DEFAULT NULL,
  `note` text COLLATE utf8mb4_unicode_ci,
  `createdAt` datetime(3) NOT NULL,
  `updatedAt` datetime(3) NOT NULL,
  PRIMARY KEY (`id`),
  KEY `SopObservationStepResult_observationId_idx` (`observationId`)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;
/*!40101 SET character_set_client = @saved_cs_client */;
/*!40101 SET @saved_cs_client     = @@character_set_client */;
/*!50503 SET character_set_client = utf8mb4 */;
CREATE TABLE `SopSection` (
  `id` varchar(36) COLLATE utf8mb4_unicode_ci NOT NULL,
  `name` varchar(100) COLLATE utf8mb4_unicode_ci NOT NULL,
  `displayOrder` int NOT NULL DEFAULT '0',
  `deletedAt` datetime(3) DEFAULT NULL,
  `createdAt` datetime(3) NOT NULL,
  `updatedAt` datetime(3) NOT NULL,
  PRIMARY KEY (`id`)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;
/*!40101 SET character_set_client = @saved_cs_client */;
/*!40101 SET @saved_cs_client     = @@character_set_client */;
/*!50503 SET character_set_client = utf8mb4 */;
CREATE TABLE `SopStep` (
  `id` varchar(36) COLLATE utf8mb4_unicode_ci NOT NULL,
  `sopTemplateId` varchar(36) COLLATE utf8mb4_unicode_ci NOT NULL,
  `section` varchar(100) COLLATE utf8mb4_unicode_ci NOT NULL,
  `title` varchar(191) COLLATE utf8mb4_unicode_ci NOT NULL,
  `detail` text COLLATE utf8mb4_unicode_ci,
  `displayOrder` int NOT NULL DEFAULT '0',
  `deletedAt` datetime(3) DEFAULT NULL,
  `createdAt` datetime(3) NOT NULL,
  `updatedAt` datetime(3) NOT NULL,
  `linkedTemplateId` varchar(36) COLLATE utf8mb4_unicode_ci DEFAULT NULL,
  `imageId` varchar(36) COLLATE utf8mb4_unicode_ci DEFAULT NULL,
  PRIMARY KEY (`id`),
  KEY `SopStep_sopTemplateId_idx` (`sopTemplateId`)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;
/*!40101 SET character_set_client = @saved_cs_client */;
/*!40101 SET @saved_cs_client     = @@character_set_client */;
/*!50503 SET character_set_client = utf8mb4 */;
CREATE TABLE `SopTemplate` (
  `id` varchar(36) COLLATE utf8mb4_unicode_ci NOT NULL,
  `title` varchar(191) COLLATE utf8mb4_unicode_ci NOT NULL,
  `goal` text COLLATE utf8mb4_unicode_ci,
  `displayOrder` int NOT NULL DEFAULT '0',
  `deletedAt` datetime(3) DEFAULT NULL,
  `createdAt` datetime(3) NOT NULL,
  `updatedAt` datetime(3) NOT NULL,
  `videoUrl` varchar(500) COLLATE utf8mb4_unicode_ci DEFAULT NULL,
  `currentVersion` int NOT NULL DEFAULT '1',
  `icon` varchar(50) COLLATE utf8mb4_unicode_ci NOT NULL DEFAULT 'faClipboardCheck',
  `posterImageId` varchar(36) COLLATE utf8mb4_unicode_ci DEFAULT NULL,
  `posterVersion` int DEFAULT NULL,
  `posterMadeAt` datetime(3) DEFAULT NULL,
  `posterDraftImageId` varchar(36) COLLATE utf8mb4_unicode_ci DEFAULT NULL,
  PRIMARY KEY (`id`)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;
/*!40101 SET character_set_client = @saved_cs_client */;
/*!40101 SET @saved_cs_client     = @@character_set_client */;
/*!50503 SET character_set_client = utf8mb4 */;
CREATE TABLE `SopTemplateCategory` (
  `id` varchar(36) COLLATE utf8mb4_unicode_ci NOT NULL,
  `sopTemplateId` varchar(36) COLLATE utf8mb4_unicode_ci NOT NULL,
  `categoryId` varchar(36) COLLATE utf8mb4_unicode_ci NOT NULL,
  `createdAt` datetime(3) NOT NULL,
  PRIMARY KEY (`id`),
  KEY `SopTemplateCategory_sopTemplateId_idx` (`sopTemplateId`),
  KEY `SopTemplateCategory_categoryId_idx` (`categoryId`)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;
/*!40101 SET character_set_client = @saved_cs_client */;
/*!40101 SET @saved_cs_client     = @@character_set_client */;
/*!50503 SET character_set_client = utf8mb4 */;
CREATE TABLE `SopTemplateRevision` (
  `id` varchar(36) COLLATE utf8mb4_unicode_ci NOT NULL,
  `sopTemplateId` varchar(36) COLLATE utf8mb4_unicode_ci DEFAULT NULL,
  `title` varchar(191) COLLATE utf8mb4_unicode_ci NOT NULL,
  `goal` text COLLATE utf8mb4_unicode_ci,
  `videoUrl` varchar(500) COLLATE utf8mb4_unicode_ci DEFAULT NULL,
  `stepsJson` json NOT NULL,
  `improvementReasonsJson` json DEFAULT NULL,
  `categoryIdsJson` json DEFAULT NULL,
  `status` enum('DRAFT','PENDING','TRIAL','CHANGES_REQUESTED','APPROVED','REJECTED') COLLATE utf8mb4_unicode_ci NOT NULL DEFAULT 'PENDING',
  `trialStartedAt` datetime(3) DEFAULT NULL,
  `trialStartedByName` varchar(191) COLLATE utf8mb4_unicode_ci DEFAULT NULL,
  `versionNumber` int DEFAULT NULL,
  `proposedByUserId` varchar(36) COLLATE utf8mb4_unicode_ci NOT NULL,
  `proposedByName` varchar(191) COLLATE utf8mb4_unicode_ci NOT NULL,
  `reviewedByUserId` varchar(36) COLLATE utf8mb4_unicode_ci DEFAULT NULL,
  `reviewedByName` varchar(191) COLLATE utf8mb4_unicode_ci DEFAULT NULL,
  `reviewedAt` datetime(3) DEFAULT NULL,
  `reviewNote` text COLLATE utf8mb4_unicode_ci,
  `reviewCommentsJson` json DEFAULT NULL,
  `createdAt` datetime(3) NOT NULL,
  `updatedAt` datetime(3) NOT NULL,
  `icon` varchar(50) COLLATE utf8mb4_unicode_ci DEFAULT NULL,
  PRIMARY KEY (`id`),
  KEY `SopTemplateRevision_sopTemplateId_idx` (`sopTemplateId`),
  KEY `SopTemplateRevision_status_idx` (`status`)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;
/*!40101 SET character_set_client = @saved_cs_client */;
/*!40101 SET @saved_cs_client     = @@character_set_client */;
/*!50503 SET character_set_client = utf8mb4 */;
CREATE TABLE `SpeechClip` (
  `id` varchar(36) COLLATE utf8mb4_unicode_ci NOT NULL,
  `studentId` varchar(36) COLLATE utf8mb4_unicode_ci NOT NULL,
  `text` varchar(500) COLLATE utf8mb4_unicode_ci NOT NULL,
  `voiceId` varchar(100) COLLATE utf8mb4_unicode_ci NOT NULL,
  `filePath` varchar(500) COLLATE utf8mb4_unicode_ci NOT NULL,
  `sampleRate` int NOT NULL DEFAULT '16000',
  `createdAt` datetime(3) NOT NULL,
  `updatedAt` datetime(3) NOT NULL,
  PRIMARY KEY (`id`),
  UNIQUE KEY `SpeechClip_studentId_uq` (`studentId`)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;
/*!40101 SET character_set_client = @saved_cs_client */;
/*!40101 SET @saved_cs_client     = @@character_set_client */;
/*!50503 SET character_set_client = utf8mb4 */;
CREATE TABLE `StaffJoinRequest` (
  `id` varchar(36) COLLATE utf8mb4_unicode_ci NOT NULL,
  `fullName` varchar(191) COLLATE utf8mb4_unicode_ci NOT NULL,
  `phone` varchar(50) COLLATE utf8mb4_unicode_ci NOT NULL,
  `dob` varchar(10) COLLATE utf8mb4_unicode_ci NOT NULL,
  `email` varchar(191) COLLATE utf8mb4_unicode_ci NOT NULL,
  `note` text COLLATE utf8mb4_unicode_ci,
  `status` enum('PENDING','APPROVED','REJECTED') COLLATE utf8mb4_unicode_ci NOT NULL DEFAULT 'PENDING',
  `teacherId` varchar(36) COLLATE utf8mb4_unicode_ci DEFAULT NULL,
  `rejectionReason` varchar(500) COLLATE utf8mb4_unicode_ci DEFAULT NULL,
  `reviewedByUserId` varchar(36) COLLATE utf8mb4_unicode_ci DEFAULT NULL,
  `reviewedByName` varchar(191) COLLATE utf8mb4_unicode_ci DEFAULT NULL,
  `reviewedAt` datetime(3) DEFAULT NULL,
  `createdAt` datetime(3) NOT NULL,
  PRIMARY KEY (`id`),
  KEY `StaffJoinRequest_status_idx` (`status`,`createdAt`)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;
/*!40101 SET character_set_client = @saved_cs_client */;
/*!40101 SET @saved_cs_client     = @@character_set_client */;
/*!50503 SET character_set_client = utf8mb4 */;
CREATE TABLE `StaffNotice` (
  `id` varchar(36) COLLATE utf8mb4_unicode_ci NOT NULL,
  `status` enum('DRAFT','POSTED','WITHDRAWN') COLLATE utf8mb4_unicode_ci NOT NULL,
  `title` varchar(120) COLLATE utf8mb4_unicode_ci NOT NULL,
  `body` text COLLATE utf8mb4_unicode_ci NOT NULL,
  `attachments` json DEFAULT NULL,
  `audienceEveryone` tinyint(1) NOT NULL DEFAULT '1',
  `audienceBranchIds` json DEFAULT NULL,
  `audienceDepartmentIds` json DEFAULT NULL,
  `pinned` tinyint(1) NOT NULL DEFAULT '0',
  `asksConfirm` tinyint(1) NOT NULL DEFAULT '0',
  `showUntil` date DEFAULT NULL,
  `version` int NOT NULL DEFAULT '1',
  `createdByUserId` varchar(36) COLLATE utf8mb4_unicode_ci NOT NULL,
  `createdAt` datetime(3) NOT NULL,
  `postedByUserId` varchar(36) COLLATE utf8mb4_unicode_ci DEFAULT NULL,
  `postedByName` varchar(191) COLLATE utf8mb4_unicode_ci DEFAULT NULL,
  `postedAt` datetime(3) DEFAULT NULL,
  `editedAt` datetime(3) DEFAULT NULL,
  `lastRemindedAt` datetime(3) DEFAULT NULL,
  `withdrawnAt` datetime(3) DEFAULT NULL,
  `withdrawnByUserId` varchar(36) COLLATE utf8mb4_unicode_ci DEFAULT NULL,
  `updatedAt` datetime(3) NOT NULL,
  `updatedByUserId` varchar(36) COLLATE utf8mb4_unicode_ci DEFAULT NULL,
  `updatedByName` varchar(191) COLLATE utf8mb4_unicode_ci DEFAULT NULL,
  `categoryId` varchar(36) CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci DEFAULT NULL,
  `effectiveFrom` date DEFAULT NULL,
  PRIMARY KEY (`id`),
  KEY `StaffNotice_status_postedAt_idx` (`status`,`postedAt`),
  KEY `StaffNotice_categoryId_idx` (`categoryId`)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;
/*!40101 SET character_set_client = @saved_cs_client */;
/*!40101 SET @saved_cs_client     = @@character_set_client */;
/*!50503 SET character_set_client = utf8mb4 */;
CREATE TABLE `StaffNoticeCategory` (
  `id` varchar(36) COLLATE utf8mb4_unicode_ci NOT NULL,
  `name` varchar(191) COLLATE utf8mb4_unicode_ci NOT NULL,
  `icon` varchar(40) COLLATE utf8mb4_unicode_ci NOT NULL,
  `color` varchar(7) COLLATE utf8mb4_unicode_ci NOT NULL,
  `builtIn` enum('DEFAULT','SCHOOL_NEWS','EVENTS') COLLATE utf8mb4_unicode_ci DEFAULT NULL,
  `newNoticesAskConfirm` tinyint(1) NOT NULL DEFAULT '0',
  `newNoticesNoEnd` tinyint(1) NOT NULL DEFAULT '0',
  `sortOrder` int NOT NULL DEFAULT '0',
  `createdAt` datetime(3) NOT NULL,
  `updatedAt` datetime(3) NOT NULL,
  PRIMARY KEY (`id`),
  UNIQUE KEY `StaffNoticeCategory_builtIn_key` (`builtIn`)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;
/*!40101 SET character_set_client = @saved_cs_client */;
/*!40101 SET @saved_cs_client     = @@character_set_client */;
/*!50503 SET character_set_client = utf8mb4 */;
CREATE TABLE `StaffNoticeDeletion` (
  `id` varchar(36) COLLATE utf8mb4_unicode_ci NOT NULL,
  `title` varchar(120) COLLATE utf8mb4_unicode_ci NOT NULL,
  `postedByUserId` varchar(36) COLLATE utf8mb4_unicode_ci DEFAULT NULL,
  `postedByName` varchar(191) COLLATE utf8mb4_unicode_ci DEFAULT NULL,
  `postedAt` datetime(3) DEFAULT NULL,
  `deletedByUserId` varchar(36) COLLATE utf8mb4_unicode_ci NOT NULL,
  `deletedByName` varchar(191) COLLATE utf8mb4_unicode_ci NOT NULL,
  `deletedAt` datetime(3) NOT NULL,
  `audienceCount` int NOT NULL,
  `seenCount` int NOT NULL,
  `confirmedCount` int NOT NULL,
  `asksConfirm` tinyint(1) NOT NULL,
  PRIMARY KEY (`id`)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;
/*!40101 SET character_set_client = @saved_cs_client */;
/*!40101 SET @saved_cs_client     = @@character_set_client */;
/*!50503 SET character_set_client = utf8mb4 */;
CREATE TABLE `StaffNoticeEvent` (
  `id` varchar(36) COLLATE utf8mb4_unicode_ci NOT NULL,
  `noticeId` varchar(36) COLLATE utf8mb4_unicode_ci NOT NULL,
  `kind` varchar(30) COLLATE utf8mb4_unicode_ci NOT NULL,
  `byUserId` varchar(36) COLLATE utf8mb4_unicode_ci DEFAULT NULL,
  `byName` varchar(191) COLLATE utf8mb4_unicode_ci DEFAULT NULL,
  `at` datetime(3) NOT NULL,
  `detail` json DEFAULT NULL,
  PRIMARY KEY (`id`),
  KEY `StaffNoticeEvent_notice_at_idx` (`noticeId`,`at`)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;
/*!40101 SET character_set_client = @saved_cs_client */;
/*!40101 SET @saved_cs_client     = @@character_set_client */;
/*!50503 SET character_set_client = utf8mb4 */;
CREATE TABLE `StaffNoticeSeen` (
  `id` varchar(36) COLLATE utf8mb4_unicode_ci NOT NULL,
  `itemKind` enum('NOTICE','SCHOOL_NEWS','EVENT') COLLATE utf8mb4_unicode_ci NOT NULL,
  `itemId` varchar(36) COLLATE utf8mb4_unicode_ci NOT NULL,
  `teacherId` varchar(36) COLLATE utf8mb4_unicode_ci NOT NULL,
  `seenAt` datetime(3) NOT NULL,
  `confirmedAt` datetime(3) DEFAULT NULL,
  PRIMARY KEY (`id`),
  UNIQUE KEY `StaffNoticeSeen_item_teacher_key` (`itemKind`,`itemId`,`teacherId`),
  KEY `StaffNoticeSeen_teacher_idx` (`teacherId`)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;
/*!40101 SET character_set_client = @saved_cs_client */;
/*!40101 SET @saved_cs_client     = @@character_set_client */;
/*!50503 SET character_set_client = utf8mb4 */;
CREATE TABLE `StaffShadow` (
  `id` varchar(36) COLLATE utf8mb4_unicode_ci NOT NULL,
  `teacherId` varchar(36) COLLATE utf8mb4_unicode_ci NOT NULL,
  `shadowedTeacherId` varchar(36) COLLATE utf8mb4_unicode_ci NOT NULL,
  `createdAt` datetime(3) NOT NULL,
  `createdByUserId` varchar(36) COLLATE utf8mb4_unicode_ci DEFAULT NULL,
  `createdByName` varchar(191) COLLATE utf8mb4_unicode_ci DEFAULT NULL,
  PRIMARY KEY (`id`),
  UNIQUE KEY `StaffShadow_pair_key` (`teacherId`,`shadowedTeacherId`),
  KEY `StaffShadow_shadowed_idx` (`shadowedTeacherId`)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;
/*!40101 SET character_set_client = @saved_cs_client */;
/*!40101 SET @saved_cs_client     = @@character_set_client */;
/*!50503 SET character_set_client = utf8mb4 */;
CREATE TABLE `StoredImage` (
  `id` varchar(36) COLLATE utf8mb4_unicode_ci NOT NULL,
  `kind` varchar(32) COLLATE utf8mb4_unicode_ci NOT NULL,
  `mimeType` varchar(64) COLLATE utf8mb4_unicode_ci NOT NULL,
  `data` mediumblob NOT NULL,
  `createdAt` datetime(3) NOT NULL,
  PRIMARY KEY (`id`)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;
/*!40101 SET character_set_client = @saved_cs_client */;
/*!40101 SET @saved_cs_client     = @@character_set_client */;
/*!50503 SET character_set_client = utf8mb4 */;
CREATE TABLE `Student` (
  `id` varchar(191) COLLATE utf8mb4_unicode_ci NOT NULL,
  `leadId` varchar(191) COLLATE utf8mb4_unicode_ci NOT NULL,
  `enrolmentYear` int NOT NULL,
  `enrolmentMonth` int NOT NULL,
  `packageId` varchar(191) COLLATE utf8mb4_unicode_ci NOT NULL,
  `enrolledAt` datetime(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
  `startDate` datetime(3) DEFAULT NULL,
  `notes` text COLLATE utf8mb4_unicode_ci,
  `monthlyFee` float DEFAULT NULL,
  `feeOverridden` tinyint(1) NOT NULL DEFAULT '0',
  `ageOffset` int NOT NULL DEFAULT '0',
  `onboardingProgress` json DEFAULT NULL,
  `onboardingCompleted` tinyint(1) NOT NULL DEFAULT '0',
  `withdrawnAt` datetime(3) DEFAULT NULL,
  `withdrawReason` varchar(191) COLLATE utf8mb4_unicode_ci DEFAULT NULL,
  `createdAt` datetime(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
  `childName` varchar(191) COLLATE utf8mb4_unicode_ci DEFAULT NULL,
  `childDob` datetime(3) DEFAULT NULL,
  `rfid` varchar(50) COLLATE utf8mb4_unicode_ci DEFAULT NULL,
  PRIMARY KEY (`id`),
  UNIQUE KEY `Student_rfid_uq` (`rfid`),
  KEY `Student_packageId_fkey` (`packageId`),
  KEY `Student_leadId_idx` (`leadId`),
  CONSTRAINT `Student_leadId_fkey` FOREIGN KEY (`leadId`) REFERENCES `Lead` (`id`) ON DELETE RESTRICT ON UPDATE CASCADE,
  CONSTRAINT `Student_packageId_fkey` FOREIGN KEY (`packageId`) REFERENCES `Package` (`id`) ON DELETE RESTRICT ON UPDATE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;
/*!40101 SET character_set_client = @saved_cs_client */;
/*!40101 SET @saved_cs_client     = @@character_set_client */;
/*!50503 SET character_set_client = utf8mb4 */;
CREATE TABLE `StudentAttendance` (
  `id` varchar(36) COLLATE utf8mb4_unicode_ci NOT NULL,
  `studentId` varchar(36) COLLATE utf8mb4_unicode_ci NOT NULL,
  `scannedAt` datetime(3) NOT NULL,
  `source` varchar(20) COLLATE utf8mb4_unicode_ci NOT NULL DEFAULT 'rfid',
  `notes` text COLLATE utf8mb4_unicode_ci,
  `createdAt` datetime(3) NOT NULL,
  PRIMARY KEY (`id`),
  KEY `StudentAttendance_studentId_idx` (`studentId`),
  KEY `StudentAttendance_scannedAt_idx` (`scannedAt`)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;
/*!40101 SET character_set_client = @saved_cs_client */;
/*!40101 SET @saved_cs_client     = @@character_set_client */;
/*!50503 SET character_set_client = utf8mb4 */;
CREATE TABLE `StudentEnrollment` (
  `id` varchar(36) COLLATE utf8mb4_unicode_ci NOT NULL,
  `studentId` varchar(36) COLLATE utf8mb4_unicode_ci NOT NULL,
  `packageId` varchar(36) COLLATE utf8mb4_unicode_ci NOT NULL,
  `monthlyFee` float NOT NULL,
  `feeOverridden` tinyint(1) NOT NULL DEFAULT '0',
  `startDate` datetime(3) NOT NULL,
  `endDate` datetime(3) DEFAULT NULL,
  `reason` varchar(191) COLLATE utf8mb4_unicode_ci DEFAULT NULL,
  `createdAt` datetime(3) NOT NULL,
  PRIMARY KEY (`id`),
  KEY `StudentEnrollment_studentId_idx` (`studentId`),
  KEY `StudentEnrollment_period_idx` (`studentId`,`startDate`,`endDate`)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;
/*!40101 SET character_set_client = @saved_cs_client */;
/*!40101 SET @saved_cs_client     = @@character_set_client */;
/*!50503 SET character_set_client = utf8mb4 */;
CREATE TABLE `Subject` (
  `id` varchar(191) COLLATE utf8mb4_unicode_ci NOT NULL,
  `name` varchar(191) COLLATE utf8mb4_unicode_ci NOT NULL,
  `color` varchar(7) COLLATE utf8mb4_unicode_ci NOT NULL,
  `createdAt` datetime(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
  `lessonsPerWeek` int DEFAULT NULL,
  `defaultDuration` int DEFAULT '60',
  `classLessons` json DEFAULT NULL,
  `branchId` varchar(36) COLLATE utf8mb4_unicode_ci DEFAULT NULL,
  `maxPerDay` int DEFAULT NULL,
  `classPreferredDays` json DEFAULT NULL,
  `allowedStartMinute` int DEFAULT NULL,
  `allowedEndMinute` int DEFAULT NULL,
  PRIMARY KEY (`id`)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;
/*!40101 SET character_set_client = @saved_cs_client */;
/*!40101 SET @saved_cs_client     = @@character_set_client */;
/*!50503 SET character_set_client = utf8mb4 */;
CREATE TABLE `SystemSetting` (
  `id` varchar(191) COLLATE utf8mb4_unicode_ci NOT NULL,
  `key` varchar(191) COLLATE utf8mb4_unicode_ci NOT NULL,
  `value` json NOT NULL,
  `description` varchar(191) COLLATE utf8mb4_unicode_ci DEFAULT NULL,
  `updatedAt` datetime(3) NOT NULL,
  PRIMARY KEY (`id`),
  UNIQUE KEY `SystemSetting_key_key` (`key`)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;
/*!40101 SET character_set_client = @saved_cs_client */;
/*!40101 SET @saved_cs_client     = @@character_set_client */;
/*!50503 SET character_set_client = utf8mb4 */;
CREATE TABLE `Teacher` (
  `id` varchar(191) COLLATE utf8mb4_unicode_ci NOT NULL,
  `name` varchar(191) COLLATE utf8mb4_unicode_ci NOT NULL,
  `color` varchar(7) COLLATE utf8mb4_unicode_ci NOT NULL,
  `isActive` tinyint(1) NOT NULL DEFAULT '1',
  `createdAt` datetime(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
  `updatedAt` datetime(3) NOT NULL,
  `allowedSubjectIds` json DEFAULT NULL,
  `allowedClassroomIds` json DEFAULT NULL,
  `workStartMinute` int DEFAULT NULL,
  `workEndMinute` int DEFAULT NULL,
  `workDays` json DEFAULT NULL,
  `positionId` varchar(10) COLLATE utf8mb4_unicode_ci DEFAULT NULL,
  `level` int DEFAULT '0',
  `attendanceAllowance` float DEFAULT '0',
  `kpiAllowance` float DEFAULT '0',
  `isFixedSalary` tinyint(1) NOT NULL DEFAULT '0',
  `fixedSalaryAmount` float DEFAULT NULL,
  `resignedAt` datetime(3) DEFAULT NULL,
  `phone` varchar(50) COLLATE utf8mb4_unicode_ci DEFAULT NULL,
  `employmentType` varchar(20) COLLATE utf8mb4_unicode_ci DEFAULT 'full-time',
  `otherAllowance` float DEFAULT '0',
  `qualificationAllowance` float DEFAULT '0',
  `salaryType` varchar(20) COLLATE utf8mb4_unicode_ci DEFAULT 'formula',
  `hourlyRate` float DEFAULT NULL,
  `excludeFromProfitShare` tinyint(1) NOT NULL DEFAULT '0',
  `overrideProfitShareWeight` tinyint(1) NOT NULL DEFAULT '0',
  `customProfitShareWeight` float DEFAULT NULL,
  `hasEpf` tinyint(1) NOT NULL DEFAULT '1',
  `hasSocso` tinyint(1) NOT NULL DEFAULT '1',
  `hasEis` tinyint(1) NOT NULL DEFAULT '1',
  `pointsLastSeenAt` datetime(3) DEFAULT NULL,
  `excludeFromStaffCost` tinyint(1) NOT NULL DEFAULT '0',
  `dob` datetime(3) DEFAULT NULL,
  `onboardingProgress` json DEFAULT NULL,
  `onboardingCompleted` tinyint(1) NOT NULL DEFAULT '1',
  `selfOnboardingProgress` json DEFAULT NULL,
  `reportsToTeacherId` varchar(36) COLLATE utf8mb4_unicode_ci DEFAULT NULL,
  `branchIds` json DEFAULT NULL,
  `lunchBreakMinutes` int DEFAULT NULL,
  `confirmedAt` datetime(3) DEFAULT NULL,
  `excludeFromPlanner` tinyint(1) NOT NULL DEFAULT '0',
  `onLeaderboard` tinyint(1) NOT NULL DEFAULT '1',
  `onboardingTasksCreatedOn` date DEFAULT NULL,
  `onboardingRemindedOn` date DEFAULT NULL,
  `lunchParts` tinyint NOT NULL DEFAULT '1',
  PRIMARY KEY (`id`)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;
/*!40101 SET character_set_client = @saved_cs_client */;
/*!40101 SET @saved_cs_client     = @@character_set_client */;
/*!50503 SET character_set_client = utf8mb4 */;
CREATE TABLE `TeacherAllowance` (
  `id` varchar(36) COLLATE utf8mb4_unicode_ci NOT NULL,
  `teacherId` varchar(36) COLLATE utf8mb4_unicode_ci NOT NULL,
  `allowanceTypeId` varchar(36) COLLATE utf8mb4_unicode_ci NOT NULL,
  `amount` float NOT NULL DEFAULT '0',
  `updatedAt` datetime(3) NOT NULL,
  PRIMARY KEY (`id`),
  UNIQUE KEY `uq_teacher_type` (`teacherId`,`allowanceTypeId`),
  KEY `idx_teacher` (`teacherId`)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;
/*!40101 SET character_set_client = @saved_cs_client */;
/*!40101 SET @saved_cs_client     = @@character_set_client */;
/*!50503 SET character_set_client = utf8mb4 */;
CREATE TABLE `TeacherAppraisal` (
  `id` varchar(36) CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci NOT NULL,
  `teacherId` varchar(36) CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci NOT NULL,
  `year` int NOT NULL,
  `month` int NOT NULL,
  `score` float NOT NULL,
  `notes` text CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci,
  `evaluatedBy` varchar(191) CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci DEFAULT NULL,
  `engineAppraisalId` varchar(36) CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci DEFAULT NULL,
  `createdAt` datetime(3) NOT NULL,
  `updatedAt` datetime(3) NOT NULL,
  PRIMARY KEY (`id`),
  UNIQUE KEY `TeacherAppraisal_period_uq` (`teacherId`,`year`,`month`),
  KEY `TeacherAppraisal_teacherId_idx` (`teacherId`)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;
/*!40101 SET character_set_client = @saved_cs_client */;
/*!40101 SET @saved_cs_client     = @@character_set_client */;
/*!50503 SET character_set_client = utf8mb4 */;
CREATE TABLE `TeacherMissionFocus` (
  `teacherId` varchar(36) COLLATE utf8mb4_unicode_ci NOT NULL,
  `missionId` varchar(36) COLLATE utf8mb4_unicode_ci NOT NULL,
  `setAt` varchar(10) COLLATE utf8mb4_unicode_ci NOT NULL,
  `updatedAt` datetime(3) NOT NULL,
  PRIMARY KEY (`teacherId`)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;
/*!40101 SET character_set_client = @saved_cs_client */;
/*!40101 SET @saved_cs_client     = @@character_set_client */;
/*!50503 SET character_set_client = utf8mb4 */;
CREATE TABLE `TeacherMissionProgress` (
  `id` varchar(36) COLLATE utf8mb4_unicode_ci NOT NULL,
  `teacherId` varchar(36) COLLATE utf8mb4_unicode_ci NOT NULL,
  `missionId` varchar(36) COLLATE utf8mb4_unicode_ci NOT NULL,
  `status` enum('PENDING','IN_PROGRESS','UNDER_REVIEW','COMPLETED') COLLATE utf8mb4_unicode_ci NOT NULL DEFAULT 'PENDING',
  `evidenceCount` int NOT NULL DEFAULT '0',
  `evidenceTotal` int NOT NULL DEFAULT '0',
  `notes` text COLLATE utf8mb4_unicode_ci,
  `startedAt` datetime(3) DEFAULT NULL,
  `submittedAt` datetime(3) DEFAULT NULL,
  `approvedAt` datetime(3) DEFAULT NULL,
  `approvedBy` varchar(36) COLLATE utf8mb4_unicode_ci DEFAULT NULL,
  `createdAt` datetime(3) NOT NULL,
  `updatedAt` datetime(3) NOT NULL,
  `isTargeted` tinyint(1) NOT NULL DEFAULT '0',
  PRIMARY KEY (`id`),
  UNIQUE KEY `TMP_teacher_mission_uq` (`teacherId`,`missionId`),
  KEY `TMP_teacherId_idx` (`teacherId`)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;
/*!40101 SET character_set_client = @saved_cs_client */;
/*!40101 SET @saved_cs_client     = @@character_set_client */;
/*!50503 SET character_set_client = utf8mb4 */;
CREATE TABLE `TeacherQualificationTier` (
  `teacherId` varchar(36) COLLATE utf8mb4_unicode_ci NOT NULL,
  `tierId` varchar(36) COLLATE utf8mb4_unicode_ci NOT NULL,
  `updatedBy` varchar(36) COLLATE utf8mb4_unicode_ci NOT NULL,
  `updatedAt` datetime(3) NOT NULL,
  PRIMARY KEY (`teacherId`)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;
/*!40101 SET character_set_client = @saved_cs_client */;
/*!40101 SET @saved_cs_client     = @@character_set_client */;
/*!50503 SET character_set_client = utf8mb4 */;
CREATE TABLE `TrainingCompletion` (
  `teacherId` varchar(36) COLLATE utf8mb4_unicode_ci NOT NULL,
  `courseId` varchar(36) COLLATE utf8mb4_unicode_ci NOT NULL,
  `semester` varchar(7) COLLATE utf8mb4_unicode_ci NOT NULL,
  `recordedBy` varchar(36) COLLATE utf8mb4_unicode_ci NOT NULL,
  `recordedAt` datetime(3) NOT NULL,
  `source` enum('TICK','PROOF') COLLATE utf8mb4_unicode_ci NOT NULL DEFAULT 'TICK',
  `proofId` varchar(36) COLLATE utf8mb4_unicode_ci DEFAULT NULL,
  `attendedOn` date DEFAULT NULL,
  PRIMARY KEY (`teacherId`,`courseId`,`semester`),
  KEY `TrainingCompletion_teacher_semester_idx` (`teacherId`,`semester`)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;
/*!40101 SET character_set_client = @saved_cs_client */;
/*!40101 SET @saved_cs_client     = @@character_set_client */;
/*!50503 SET character_set_client = utf8mb4 */;
CREATE TABLE `TrainingHistory` (
  `id` varchar(36) COLLATE utf8mb4_unicode_ci NOT NULL,
  `teacherId` varchar(36) COLLATE utf8mb4_unicode_ci NOT NULL,
  `courseId` varchar(36) COLLATE utf8mb4_unicode_ci NOT NULL,
  `semester` varchar(7) COLLATE utf8mb4_unicode_ci NOT NULL,
  `action` enum('TICKED','UNTICKED','PROOF_SENT','PROOF_WITHDRAWN','PROOF_APPROVED','PROOF_REJECTED') COLLATE utf8mb4_unicode_ci NOT NULL,
  `proofId` varchar(36) COLLATE utf8mb4_unicode_ci DEFAULT NULL,
  `reason` varchar(500) COLLATE utf8mb4_unicode_ci DEFAULT NULL,
  `byUserId` varchar(36) COLLATE utf8mb4_unicode_ci NOT NULL,
  `byName` varchar(191) COLLATE utf8mb4_unicode_ci NOT NULL,
  `at` datetime(3) NOT NULL,
  PRIMARY KEY (`id`),
  KEY `TrainingHistory_teacher_at_idx` (`teacherId`,`at`)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;
/*!40101 SET character_set_client = @saved_cs_client */;
/*!40101 SET @saved_cs_client     = @@character_set_client */;
/*!50503 SET character_set_client = utf8mb4 */;
CREATE TABLE `TrainingProof` (
  `id` varchar(36) COLLATE utf8mb4_unicode_ci NOT NULL,
  `teacherId` varchar(36) COLLATE utf8mb4_unicode_ci NOT NULL,
  `courseId` varchar(36) COLLATE utf8mb4_unicode_ci NOT NULL,
  `semester` varchar(7) COLLATE utf8mb4_unicode_ci NOT NULL,
  `attendedOn` date NOT NULL,
  `note` varchar(500) COLLATE utf8mb4_unicode_ci DEFAULT NULL,
  `status` enum('WAITING','APPROVED','REJECTED') COLLATE utf8mb4_unicode_ci NOT NULL DEFAULT 'WAITING',
  `reason` varchar(500) COLLATE utf8mb4_unicode_ci DEFAULT NULL,
  `sentAt` datetime(3) NOT NULL,
  `decidedByUserId` varchar(36) COLLATE utf8mb4_unicode_ci DEFAULT NULL,
  `decidedByName` varchar(191) COLLATE utf8mb4_unicode_ci DEFAULT NULL,
  `decidedAt` datetime(3) DEFAULT NULL,
  `decidedByTick` tinyint(1) NOT NULL DEFAULT '0',
  PRIMARY KEY (`id`),
  KEY `TrainingProof_teacher_course_idx` (`teacherId`,`courseId`),
  KEY `TrainingProof_status_idx` (`status`)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;
/*!40101 SET character_set_client = @saved_cs_client */;
/*!40101 SET @saved_cs_client     = @@character_set_client */;
/*!50503 SET character_set_client = utf8mb4 */;
CREATE TABLE `TrainingProofFile` (
  `id` varchar(36) COLLATE utf8mb4_unicode_ci NOT NULL,
  `fileName` varchar(64) COLLATE utf8mb4_unicode_ci NOT NULL,
  `proofId` varchar(36) COLLATE utf8mb4_unicode_ci NOT NULL,
  `teacherId` varchar(36) COLLATE utf8mb4_unicode_ci NOT NULL,
  `kind` enum('image','pdf') COLLATE utf8mb4_unicode_ci NOT NULL,
  `mime` varchar(100) COLLATE utf8mb4_unicode_ci NOT NULL,
  `size` int NOT NULL,
  `name` varchar(120) COLLATE utf8mb4_unicode_ci NOT NULL,
  `position` int NOT NULL,
  `createdAt` datetime(3) NOT NULL,
  PRIMARY KEY (`id`),
  KEY `TrainingProofFile_proof_idx` (`proofId`)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;
/*!40101 SET character_set_client = @saved_cs_client */;
/*!40101 SET @saved_cs_client     = @@character_set_client */;
/*!50503 SET character_set_client = utf8mb4 */;
CREATE TABLE `User` (
  `id` varchar(191) COLLATE utf8mb4_unicode_ci NOT NULL,
  `email` varchar(191) COLLATE utf8mb4_unicode_ci NOT NULL,
  `name` varchar(191) COLLATE utf8mb4_unicode_ci NOT NULL,
  `passwordHash` varchar(191) COLLATE utf8mb4_unicode_ci NOT NULL,
  `role` enum('SUPERADMIN','ADMIN','USER') COLLATE utf8mb4_unicode_ci NOT NULL DEFAULT 'USER',
  `createdAt` datetime(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
  `updatedAt` datetime(3) NOT NULL,
  `inviteToken` varchar(191) COLLATE utf8mb4_unicode_ci DEFAULT NULL,
  `inviteExpiresAt` datetime(3) DEFAULT NULL,
  `activated` tinyint(1) NOT NULL DEFAULT '1',
  `teacherId` varchar(36) COLLATE utf8mb4_unicode_ci DEFAULT NULL,
  `authRoleId` varchar(36) COLLATE utf8mb4_unicode_ci DEFAULT NULL,
  `photoImageId` varchar(36) COLLATE utf8mb4_unicode_ci DEFAULT NULL,
  `displayName` varchar(60) COLLATE utf8mb4_unicode_ci DEFAULT NULL,
  `lastLoginAt` datetime(3) DEFAULT NULL,
  `lastSeenAt` datetime(3) DEFAULT NULL,
  PRIMARY KEY (`id`),
  UNIQUE KEY `User_email_key` (`email`),
  UNIQUE KEY `User_teacherId_uq` (`teacherId`)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;
/*!40101 SET character_set_client = @saved_cs_client */;
/*!40101 SET @saved_cs_client     = @@character_set_client */;
/*!50503 SET character_set_client = utf8mb4 */;
CREATE TABLE `UserAuthRole` (
  `id` varchar(36) COLLATE utf8mb4_unicode_ci NOT NULL,
  `userId` varchar(36) COLLATE utf8mb4_unicode_ci NOT NULL,
  `authRoleId` varchar(36) COLLATE utf8mb4_unicode_ci NOT NULL,
  `createdAt` datetime(3) NOT NULL,
  PRIMARY KEY (`id`),
  UNIQUE KEY `UserAuthRole_user_role_key` (`userId`,`authRoleId`),
  KEY `UserAuthRole_authRoleId_idx` (`authRoleId`)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;
/*!40101 SET character_set_client = @saved_cs_client */;
/*!40103 SET TIME_ZONE=@OLD_TIME_ZONE */;

/*!40101 SET SQL_MODE=@OLD_SQL_MODE */;
/*!40014 SET FOREIGN_KEY_CHECKS=@OLD_FOREIGN_KEY_CHECKS */;
/*!40014 SET UNIQUE_CHECKS=@OLD_UNIQUE_CHECKS */;
/*!40101 SET CHARACTER_SET_CLIENT=@OLD_CHARACTER_SET_CLIENT */;
/*!40101 SET CHARACTER_SET_RESULTS=@OLD_CHARACTER_SET_RESULTS */;
/*!40101 SET COLLATION_CONNECTION=@OLD_COLLATION_CONNECTION */;
/*!40111 SET SQL_NOTES=@OLD_SQL_NOTES */;

