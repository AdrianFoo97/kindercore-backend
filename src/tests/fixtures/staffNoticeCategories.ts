import { staffNoticeCategories } from '../../db/schema.js';
import { STARTING_NOTICE_CATEGORIES } from '../../services/staffNoticeCategories.logic.js';

// The notice categories as the app makes them at its first start (staff-noticeboard.md §14.10: General — the default —
// Policy & procedure, Health & safety, Holidays & closures, Events, Meetings & training, Reminders & deadlines and
// New students — built in for school news), in that order, with fixed ids so a test can put a notice in one. Every
// notice needs a category (StaffNotice.categoryId is NOT NULL), so any test that inserts or posts a notice loads these.

const NOW = new Date('2026-01-01T00:00:00Z');

/** Fixed ids, in the starting order: NOTICE_CATEGORY.general is General (the default), .newStudents is New students. */
export const NOTICE_CATEGORY = {
  general: 'ncat-general', policy: 'ncat-policy', health: 'ncat-health', holidays: 'ncat-holidays',
  events: 'ncat-events', meetings: 'ncat-meetings', reminders: 'ncat-reminders', newStudents: 'ncat-new-students',
} as const;
const IDS = Object.values(NOTICE_CATEGORY);

export const noticeCategoryRows: (typeof staffNoticeCategories.$inferInsert)[] = STARTING_NOTICE_CATEGORIES.map((c, i) => ({
  id: IDS[i], name: c.name, icon: c.icon, color: c.color, builtIn: c.builtIn,
  newNoticesAskConfirm: c.newNoticesAskConfirm, newNoticesNoEnd: c.newNoticesNoEnd, sortOrder: i, createdAt: NOW, updatedAt: NOW,
}));
