import { eq } from 'drizzle-orm';
import { db } from '../db/client.js';
import { systemSettings } from '../db/schema.js';
import { type ChecklistItem, type ChecklistProgressItem, HR_LIST, OWN_LIST, checklistKindOf, freshChecklist, parseChecklistProgress, parseChecklistTemplate } from './checklist.logic.js';
import type { Joiner, ListName } from './onboardingDates.logic.js';
import { isCurrentStaff, malaysiaDate } from './staffAccess.service.js';

// Staff onboarding has two checklists per new joiner, each copied from its
// template when the staff record is created:
//  - HR's list (staff_onboarding_tasks) — ticked on HR → Onboarding.
//  - Their own list (staff_self_onboarding_tasks) — ticked by the new joiner
//    in their app's "My onboarding" card (HR can tick it for them too).
// HR marks onboarding complete only once BOTH lists are done.

export const STAFF_ONBOARDING_SETTING = 'staff_onboarding_tasks';
export const STAFF_SELF_ONBOARDING_SETTING = 'staff_self_onboarding_tasks';

/** Seeded once on startup; admins tailor them in Settings → Staff Onboarding. */
export const DEFAULT_STAFF_ONBOARDING_TASKS = [
  'Collect a copy of IC and certificates',
  'Collect bank account details for salary',
  'Register for EPF, SOCSO and EIS',
  'Sign the employment contract',
  'Invite to the staff app (Settings → Team Members)',
  'Add to the staff WhatsApp group',
  'Walk through the How-To Guides for their role',
  'Hand over uniform and name tag',
];
export const DEFAULT_STAFF_SELF_ONBOARDING_TASKS = [
  'Read the staff handbook',
  'Read the How-To Guides for your role',
  'Learn the daily routine and timetable',
  'Meet your supervisor and buddy teacher',
  'Learn the emergency and fire-drill procedure',
  'Learn how to report an incident in the app',
];

/** One ticked item — text, done, and the item's link button if the template had one. */
export type OnboardingTask = ChecklistProgressItem;

type Executor = Pick<typeof db, 'select'>;

/** A stored checklist (JSON column — may arrive as a string or array) as a clean list. HR's list keeps Before start. */
export function parseChecklist(raw: unknown, list: ListName = 'hr'): OnboardingTask[] {
  return parseChecklistProgress(raw, list === 'hr' ? HR_LIST : OWN_LIST);
}

export const LIST_SETTING: Record<ListName, string> = { hr: 'staff_onboarding_tasks', own: 'staff_self_onboarding_tasks' };

/** The latest steps in Settings for one list. */
export async function latestSteps(list: ListName, exec: Executor = db): Promise<ChecklistItem[]> {
  const key = LIST_SETTING[list];
  const [row] = await exec.select().from(systemSettings).where(eq(systemSettings.key, key)).limit(1);
  return parseChecklistTemplate(row?.value, checklistKindOf(key));
}

/** The dates a joiner's due times count from (BR-ONB-4, 14). */
export const joinerOf = (t: { createdAt: Date; onboardingTasksCreatedOn: string | null }): Joiner =>
  ({ startDay: malaysiaDate(t.createdAt), tasksCreatedOn: t.onboardingTasksCreatedOn ? String(t.onboardingTasksCreatedOn).slice(0, 10) : null });

export type OnboardingStatus = 'onboarding' | 'completed' | 'left';

/**
 * Where their onboarding stands (BR-ONB-34). Left wins: someone who has left, been removed or has a Last Working Day
 * saved — even one still ahead — is no longer onboarding.
 */
export function onboardingStatusOf(t: { isActive: boolean; resignedAt: Date | null; onboardingCompleted: boolean }): OnboardingStatus {
  if (!isCurrentStaff(t) || t.resignedAt) return 'left';
  return t.onboardingCompleted ? 'completed' : 'onboarding';
}

/** True when there is nothing left to tick (an empty checklist counts as done). */
export function isChecklistDone(progress: OnboardingTask[]): boolean {
  return progress.every(t => t.done);
}

/** A fresh, all-unticked copy of a checklist template (HR's by default). */
export async function freshStaffChecklist(exec: Executor = db, settingKey: string = STAFF_ONBOARDING_SETTING): Promise<OnboardingTask[]> {
  const [row] = await exec.select().from(systemSettings).where(eq(systemSettings.key, settingKey)).limit(1);
  // Each task keeps its When (ADR 0043).
  return freshChecklist(parseChecklistTemplate(row?.value, checklistKindOf(settingKey)));
}

/** Both checklists a new joiner starts with. */
export async function freshStaffChecklists(exec: Executor = db): Promise<{ hr: OnboardingTask[]; self: OnboardingTask[] }> {
  return {
    hr: await freshStaffChecklist(exec, STAFF_ONBOARDING_SETTING),
    self: await freshStaffChecklist(exec, STAFF_SELF_ONBOARDING_SETTING),
  };
}

/**
 * Apply ticks to a checklist without letting the caller change the tasks
 * themselves — the new joiner can tick their own list, never rewrite it.
 * Returns null when the ticks don't line up with the tasks (stale screen).
 */
export function applyTicks(progress: OnboardingTask[], done: boolean[]): OnboardingTask[] | null {
  if (done.length !== progress.length) return null;
  return progress.map((t, i) => ({ ...t, done: done[i] }));
}

