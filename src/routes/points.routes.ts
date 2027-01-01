import { pointsRequestFilesUpload } from '../services/pointsRequestFiles.service.js';
import { rewardReceiptsUpload } from '../services/rewardReceipts.service.js';
import { logSensitiveAccess } from '../middlewares/accessLog.middleware.js';
import { Router } from 'express';
import {
  listRules, listAllRules, createRule, updateRule, deleteRule,
  listRewards, listAllRewards, createReward, updateReward, deleteReward, setRmValues, setSuggestedRewardCosts, getFreedByUseApprovalOff,
  getTeacherPoints, listTransactions, grantPoints, getReceivedOfRule, getReceivedThisMonth, markPointsSeen,
  updateTransaction, removeTransaction, listTransactionChanges, getStandings, getBoardPhoto, listStaffPoints,
} from '../controllers/points.controller.js';
import {
  listRedemptions, listAllRedemptions, getRedemption, redeemReward, updateRedemption, cancelRedemption, redemptionSummary,
  askToUseReward, withdrawUseRequest, approveRewardUse, declineRewardUse, markRewardPaid, markRewardNotPaid, listRewardPayments,
  getReceiptFile,
} from '../controllers/redemptions.controller.js';
import { authMiddleware, adminMiddleware } from '../middlewares/auth.middleware.js';
import { storedTeacherParam } from '../middlewares/storedTeacherParam.middleware.js';
import { asyncHandler } from '../utils/asyncHandler.js';
import {
  boardPhotoLink, ownTeacher, pointsCorrector, pointsGranter, pointsReader, selfOrTeam, selfOrWholeSchoolHr, strengthsReader,
  wholeSchoolHr,
} from '../middlewares/teamAccess.middleware.js';
import { testEnvOnly } from '../middlewares/testEnv.middleware.js';
import { seedDummyPoints } from '../controllers/pointsDummy.controller.js';
import { getPointsValue, putPointsValue } from '../controllers/pointsValue.controller.js';
import { getMoment, getMomentFile, getMoments, getStrengths } from '../controllers/strengths.controller.js';
import {
  approveRequest, declineRequest, getRequestFile, removeRequestFile, listMyRequests, listWaitingRequests, requestOptions, sendRequest, withdrawRequest,
} from '../controllers/pointsRequests.controller.js';

export const pointsRouter = Router();

// Earning rules and the reward catalogue. Staff read the live ones; Settings reads every one, live or not, through the
// Whole-school HR "manage" routes and changes them there (ADR 0037).
// Settings → Test → Dummy points (dev and the test site only — never production).
pointsRouter.post('/points/seed-dummy', authMiddleware, adminMiddleware, testEnvOnly, asyncHandler(seedDummyPoints));
pointsRouter.get('/points/manage/rules', authMiddleware, wholeSchoolHr(), asyncHandler(listAllRules));
// What one point is worth and the monthly budget: whole-school HR only, never on GET /api/settings (ADR 0098 §1).
pointsRouter.get('/points/value', authMiddleware, wholeSchoolHr(), asyncHandler(getPointsValue));
pointsRouter.put('/points/value', authMiddleware, wholeSchoolHr(), asyncHandler(putPointsValue));
pointsRouter.get('/points/manage/rewards', authMiddleware, wholeSchoolHr(), asyncHandler(listAllRewards));
pointsRouter.post('/points/manage/rewards/rm-values', authMiddleware, wholeSchoolHr(), asyncHandler(setRmValues));
pointsRouter.post('/points/manage/rewards/costs', authMiddleware, wholeSchoolHr(), asyncHandler(setSuggestedRewardCosts));
pointsRouter.get('/points/rules', authMiddleware, asyncHandler(listRules));
pointsRouter.post('/points/rules', authMiddleware, wholeSchoolHr(), asyncHandler(createRule));
pointsRouter.patch('/points/rules/:id', authMiddleware, wholeSchoolHr(), asyncHandler(updateRule));
pointsRouter.delete('/points/rules/:id', authMiddleware, wholeSchoolHr(), asyncHandler(deleteRule));

pointsRouter.get('/points/rewards', authMiddleware, asyncHandler(listRewards));
pointsRouter.post('/points/rewards', authMiddleware, wholeSchoolHr(), asyncHandler(createReward));
// How many redeemed ones switching its HR's OK off would free, for the confirm (ADR 0073): before any /points/rewards/:id.
pointsRouter.get('/points/rewards/:id/freed-by-use-approval-off', authMiddleware, wholeSchoolHr(), asyncHandler(getFreedByUseApprovalOff));
pointsRouter.patch('/points/rewards/:id', authMiddleware, wholeSchoolHr(), asyncHandler(updateReward));
pointsRouter.delete('/points/rewards/:id', authMiddleware, wholeSchoolHr(), asyncHandler(deleteReward));

// HR's staff points list (B10): admins, or HR with "Grant points" or Whole-school HR — the staff they may see, never
// themselves. `?left=1` lists those who have left.
pointsRouter.get('/points/staff', authMiddleware, pointsReader(), asyncHandler(listStaffPoints));
// One rule's received limit and this month's counts for everyone the caller may grant to (ADR 0071): holders of "Grant
// points" (admins pass); each person is checked against their line.
pointsRouter.get('/points/received-this-month', authMiddleware, pointsCorrector(), asyncHandler(getReceivedOfRule));

// Teacher-scoped points. Reading: the person or HR for their team. Spending (redeem, seen): the person only —
// never a manager, HR or an admin on their behalf (BR-PTS-33; ADR 0037).
pointsRouter.get('/teachers/:teacherId/points', authMiddleware, storedTeacherParam(), selfOrTeam(), asyncHandler(getTeacherPoints));
pointsRouter.get('/teachers/:teacherId/points/standings', authMiddleware, storedTeacherParam(), selfOrTeam(), asyncHandler(getStandings));
// My strengths (FB-116; ADR 0052): the person, those above them in the line, whole-school HR, admins.
pointsRouter.get('/teachers/:teacherId/strengths/moments', authMiddleware, storedTeacherParam(), strengthsReader(), asyncHandler(getMoments));
// A moment's sheet (ADR 0080): the nominator's words and the files, for the same readers as the list.
pointsRouter.get('/teachers/:teacherId/strengths/moments/:momentId', authMiddleware, storedTeacherParam(), strengthsReader(), asyncHandler(getMoment));
pointsRouter.get('/teachers/:teacherId/strengths/moments/:momentId/files/:fileId', authMiddleware, storedTeacherParam(), strengthsReader(), asyncHandler(getMomentFile));
pointsRouter.get('/teachers/:teacherId/strengths', authMiddleware, storedTeacherParam(), strengthsReader(), asyncHandler(getStrengths));
// A photo on the Leaderboard: signed in, and only by the link the board gave this same account (BR-PTS-58; ADR 0038).
pointsRouter.get('/points/board-photos/:teacherId/:photoId/:exp/:sig', authMiddleware, storedTeacherParam(), boardPhotoLink(), asyncHandler(getBoardPhoto));
pointsRouter.get('/teachers/:teacherId/points/transactions', authMiddleware, storedTeacherParam(), selfOrTeam(), asyncHandler(listTransactions));
pointsRouter.post('/teachers/:teacherId/points/grant', authMiddleware, storedTeacherParam(), pointsGranter(), asyncHandler(grantPoints));
// Where each rule with a received limit stands for them this month (ADR 0071): the same people as granting.
pointsRouter.get('/teachers/:teacherId/points/received-this-month', authMiddleware, storedTeacherParam(), pointsGranter(), asyncHandler(getReceivedThisMonth));
// Acknowledge the new-grants banner on the teacher's Rewards hub.
pointsRouter.post('/teachers/:teacherId/points/seen', authMiddleware, storedTeacherParam(), ownTeacher(), asyncHandler(markPointsSeen));
// Correct or remove a grant or deduction, with a reason, logged (BR-PTS-8, 36, 119): the same people as granting — the
// function here, the line on whose row it is in the controller (ADR 0042). Redemption, refund and lapse rows are refused.
pointsRouter.patch('/transactions/:id', authMiddleware, pointsCorrector(), asyncHandler(updateTransaction));
// A POST to an action path, as it carries the reason (a DELETE body may not survive a proxy).
pointsRouter.post('/transactions/:id/remove', authMiddleware, pointsCorrector(), asyncHandler(removeTransaction));
// The correction log: Whole-school HR and admins (BR-PTS-36).
pointsRouter.get('/teachers/:teacherId/points/changes', authMiddleware, storedTeacherParam(), wholeSchoolHr(), asyncHandler(listTransactionChanges));

// A points request for a colleague (ADR 0045): the person themselves asks, sees their own and withdraws one that waits.
// `:teacherId` is the one asking, never the colleague.
pointsRouter.get('/teachers/:teacherId/points/requests/options', authMiddleware, storedTeacherParam(), ownTeacher(), asyncHandler(requestOptions));
pointsRouter.get('/teachers/:teacherId/points/requests', authMiddleware, storedTeacherParam(), ownTeacher(), asyncHandler(listMyRequests));
// The gate runs before multer, so nobody else's upload reaches the disk (ADR 0054).
pointsRouter.post('/teachers/:teacherId/points/requests', authMiddleware, storedTeacherParam(), ownTeacher(), pointsRequestFilesUpload, asyncHandler(sendRequest));
pointsRouter.post('/teachers/:teacherId/points/requests/:id/withdraw', authMiddleware, storedTeacherParam(), ownTeacher(), asyncHandler(withdrawRequest));

// Deciding a colleague's request (ADR 0045): the waiting list for whoever reads staff points; approve and decline for
// whoever holds "Grant points" — whose request, the grant rule on its colleague, is the service's.
pointsRouter.get('/points/requests', authMiddleware, pointsReader(), asyncHandler(listWaitingRequests));
pointsRouter.post('/points/requests/:id/approve', authMiddleware, pointsCorrector(), asyncHandler(approveRequest));
pointsRouter.post('/points/requests/:id/decline', authMiddleware, pointsCorrector(), asyncHandler(declineRequest));
// Any signed-in person; who may open it is the request-owned file rule, in the handler (ADR 0054).
pointsRouter.get('/points/requests/:id/files/:fileId', authMiddleware, asyncHandler(getRequestFile));
// Take-down (BR-PTS-237): whole-school HR and admins.
pointsRouter.post('/points/request-files/:fileId/remove', authMiddleware, wholeSchoolHr(), asyncHandler(removeRequestFile));

// Teacher-scoped rewards / redemptions
pointsRouter.get('/teachers/:teacherId/rewards', authMiddleware, storedTeacherParam(), selfOrTeam(), asyncHandler(listRedemptions));
pointsRouter.post('/teachers/:teacherId/rewards/redeem', authMiddleware, storedTeacherParam(), ownTeacher(), asyncHandler(redeemReward));
// Using a received reward: the owner asks (a day and a note, both optional) or takes the ask back while it waits.
// A receipt reward's ask is multipart: the form in `data`, 1 to 3 receipt files under `files` (ADR 0073).
pointsRouter.post('/teachers/:teacherId/rewards/:id/use', authMiddleware, storedTeacherParam(), ownTeacher(), rewardReceiptsUpload, asyncHandler(askToUseReward));
pointsRouter.post('/teachers/:teacherId/rewards/:id/withdraw-use', authMiddleware, storedTeacherParam(), ownTeacher(), asyncHandler(withdrawUseRequest));
// A reward receipt's file: its owner, whole-school HR or an admin; logged unless it's the owner's own read (BR-PTS-325).
pointsRouter.get('/teachers/:teacherId/rewards/:id/receipts/:receiptId/files/:fileId', authMiddleware, storedTeacherParam(), selfOrWholeSchoolHr(),
  logSensitiveAccess('REWARD_RECEIPTS'), asyncHandler(getReceiptFile));
// Whole-school HR's redemptions list (B11): ?view=open|delivered|cancelled&offset= — and its "To deliver" summary,
// registered before /redemptions/:id so "summary" isn't read as an id.
// Logged: Asked to use and To pay carry what people spent (ADR 0073); the 10-minute dedupe keeps it to one line.
pointsRouter.get('/redemptions', authMiddleware, wholeSchoolHr(), logSensitiveAccess('REWARD_RECEIPTS'), asyncHandler(listAllRedemptions));
pointsRouter.get('/redemptions/summary', authMiddleware, wholeSchoolHr(), asyncHandler(redemptionSummary));
// One redemption, by id or code: whoever may read the person's rewards (the controller checks, 404 for anyone else).
pointsRouter.get('/redemptions/:id', authMiddleware, asyncHandler(getRedemption));
pointsRouter.patch('/redemptions/:id', authMiddleware, wholeSchoolHr(), asyncHandler(updateRedemption));
// Cancel a reward that's in the wallet or pending, with a reason; its cost comes back (BR-PTS-25). Never one's own.
pointsRouter.post('/redemptions/:id/cancel', authMiddleware, wholeSchoolHr(), asyncHandler(cancelRedemption));
// Answer an ask to use a received reward: approve (used, final) or decline with a reason (back to delivered). Never one's own.
pointsRouter.post('/redemptions/:id/approve-use', authMiddleware, wholeSchoolHr(), asyncHandler(approveRewardUse));
pointsRouter.post('/redemptions/:id/decline-use', authMiddleware, wholeSchoolHr(), asyncHandler(declineRewardUse));
// A receipt reward, paid outside payroll: mark paid (date, reference), mark not paid (reason), and its record. Never one's own.
pointsRouter.post('/redemptions/:id/mark-paid', authMiddleware, wholeSchoolHr(), asyncHandler(markRewardPaid));
pointsRouter.post('/redemptions/:id/mark-not-paid', authMiddleware, wholeSchoolHr(), asyncHandler(markRewardNotPaid));
pointsRouter.get('/redemptions/:id/payments', authMiddleware, wholeSchoolHr(), logSensitiveAccess('REWARD_RECEIPTS'), asyncHandler(listRewardPayments));
