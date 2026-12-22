import { Request, Response } from 'express';
import { and, asc, eq, isNull } from 'drizzle-orm';
import { z } from 'zod';
import { db } from '../db/client.js';
import { positions, teachers } from '../db/schema.js';
import {
  type OnboardingTask, freshStaffChecklist, freshStaffChecklists, isChecklistDone, joinerOf, latestSteps, onboardingStatusOf, parseChecklist,
} from '../services/staffOnboarding.service.js';
import type { ChecklistItem } from '../services/checklist.logic.js';
import { type Joiner, type ListName, dayOneOf, groupTasks, hasStarted, summaryOf } from '../services/onboardingDates.logic.js';
import { differsFrom, stepsKeyOf, updateToSteps } from '../services/onboardingSteps.logic.js';
import { malaysiaDate } from '../services/staffAccess.service.js';
import { lockedTransaction } from '../db/lockedTransaction.js';
import { notify } from '../services/notifications.service.js';
import { onboardingSelfDoneMessage } from '../services/notifications.logic.js';

// HR → Onboarding: staff who are still working through their new-joiner
// checklist. Mirrors student onboarding (students.controller.ts) — tick tasks,
// then mark complete; "complete all" for someone already fully set up.

const MAX_TASKS = 50;

export async function listStaffOnboarding(_req: Request, res: Response): Promise<void> {
  const rows = await db
    .select({
      id: teachers.id,
      name: teachers.name,
      color: teachers.color,
      phone: teachers.phone,
      joinDate: teachers.createdAt,
      positionId: teachers.positionId,
      onboardingProgress: teachers.onboardingProgress,
      selfOnboardingProgress: teachers.selfOnboardingProgress,
      onboardingTasksCreatedOn: teachers.onboardingTasksCreatedOn,
    })
    .from(teachers)
    // Current staff only — someone who left or was removed mid-onboarding drops off.
    .where(and(eq(teachers.onboardingCompleted, false), eq(teachers.isActive, true), isNull(teachers.resignedAt)))
    .orderBy(asc(teachers.createdAt));
  // Position names looked up separately: Teacher.positionId and
  // Position.positionId have different collations, so MySQL refuses to join them.
  const positionNames = new Map((await db.select({ id: positions.positionId, name: positions.name }).from(positions)).map(p => [p.id, p.name]));
  // The lists themselves stay here: the row shows only the period, next due date and overdue counts (BR-ONB-36 to 38).
  res.json(rows.map(({ positionId, onboardingTasksCreatedOn, onboardingProgress, selfOnboardingProgress, ...r }) => ({
    ...r,
    positionName: positionId ? positionNames.get(positionId) ?? null : null,
    dayOne: dayOneOf(joinerOf({ createdAt: r.joinDate, onboardingTasksCreatedOn })),
    summary: onboardingSummaryOf({ createdAt: r.joinDate, onboardingTasksCreatedOn, onboardingProgress, selfOnboardingProgress }),
  })));
}

/**
 * Complete onboarding (BR-ONB-31 to 34) — the only way it finishes. Refused while HR's list is empty or either list has an
 * unticked task; "Complete All Tasks" (?force=true) ticks both (filling an empty HR list from Settings) and completes.
 * Someone already completed gets OK and nothing is written; someone who has left is refused.
 */
export async function completeStaffOnboarding(req: Request, res: Response): Promise<void> {
  const force = req.query.force === 'true';
  const outcome = await lockedTransaction(async tx => {
    const t = await lockJoiner(tx, req.params.teacherId);
    if (!t) return refuse(404, 'Staff member not found');
    const status = onboardingStatusOf(t);
    if (status === 'completed') return null;
    if (status === 'left') return refuse(409, `${t.name} is no longer onboarding.`, 'LEFT');
    let { hr, own } = listsOf(t);
    if (force) {
      if (hr.length === 0) hr = await freshStaffChecklist(tx);
      hr = hr.map(x => ({ ...x, done: true }));
      own = own.map(x => ({ ...x, done: true }));
    } else {
      const hrLeft = hr.filter(x => !x.done).length;
      const ownLeft = own.filter(x => !x.done).length;
      if (hr.length === 0) return refuse(400, 'Set up their HR tasks first.', 'HR_LIST_EMPTY');
      if (hrLeft || ownLeft) {
        const parts = [hrLeft ? `${hrLeft} HR ${hrLeft === 1 ? 'task' : 'tasks'}` : null, ownLeft ? `${ownLeft} of their own` : null].filter(Boolean);
        return refuse(400, `${parts.join(' and ')} left.`, 'TASKS_LEFT');
      }
    }
    await tx.update(teachers).set({ onboardingProgress: hr, selfOnboardingProgress: own, onboardingCompleted: true, updatedAt: new Date() })
      .where(eq(teachers.id, t.id));
    return null;
  });
  if (outcome) { sendRefusal(res, outcome); return; }
  res.json({ ok: true });
}

// Staff page → ⋯ → Create Onboarding Tasks: put an existing staff member
// (e.g. someone who joined before onboarding existed) on HR → Onboarding with
// fresh copies of both checklists. Same idea as Students → Create Onboarding Tasks.
export async function startStaffOnboarding(req: Request, res: Response): Promise<void> {
  const { teacherId } = req.params;
  const [t] = await db.select({ completed: teachers.onboardingCompleted, isActive: teachers.isActive, resignedAt: teachers.resignedAt })
    .from(teachers).where(eq(teachers.id, teacherId));
  if (!t) { res.status(404).json({ message: 'Staff member not found' }); return; }
  // Left first: someone who has gone is never "already in progress" (review, 2026-12-22).
  if (!t.isActive || t.resignedAt) { res.status(409).json({ message: 'They are no longer on the staff list' }); return; }
  if (!t.completed) { res.status(409).json({ message: 'Onboarding is already in progress' }); return; }

  const checklists = await freshStaffChecklists();
  if (checklists.hr.length === 0) {
    res.status(400).json({ message: 'The HR checklist is empty. Add tasks in Settings → HR & Payroll → Staff Onboarding first.' });
    return;
  }
  await db.update(teachers).set({
    onboardingProgress: checklists.hr,
    selfOnboardingProgress: checklists.self,
    onboardingCompleted: false,
    // Day 1 is the later of their start date and today (BR-ONB-14); reminders start afresh.
    onboardingTasksCreatedOn: malaysiaDate(new Date()),
    onboardingRemindedOn: null,
    updatedAt: new Date(),
  }).where(eq(teachers.id, teacherId));
  res.status(201).json({ hrTasks: checklists.hr.length, ownTasks: checklists.self.length });
}

// ── Due times (FB-109; ADR 0043) ─────────────────────────────────────────────
// The two pages read a person's tasks grouped by period with their dates; a tick saves one task, under a row lock, and is
// refused when the steps changed since the page loaded (STEPS_CHANGED), once onboarding is completed (COMPLETED) or once
// they've left (LEFT). Only /complete finishes onboarding; nothing else touches onboardingCompleted.

const joinerColumns = {
  id: teachers.id, name: teachers.name, createdAt: teachers.createdAt, isActive: teachers.isActive, resignedAt: teachers.resignedAt,
  onboardingCompleted: teachers.onboardingCompleted, onboardingTasksCreatedOn: teachers.onboardingTasksCreatedOn,
  hr: teachers.onboardingProgress, own: teachers.selfOnboardingProgress,
};
type JoinerRow = { id: string; name: string; createdAt: Date; isActive: boolean; resignedAt: Date | null; onboardingCompleted: boolean;
  onboardingTasksCreatedOn: string | null; hr: unknown; own: unknown };

const listsOf = (t: JoinerRow) => ({ hr: parseChecklist(t.hr, 'hr'), own: parseChecklist(t.own, 'own') });
const todayMy = () => malaysiaDate(new Date());

/** What "Update to latest steps" would change on one list, or null when it already matches Settings (BR-ONB-27). */
function updateOf(list: OnboardingTask[], template: ChecklistItem[], j: Joiner, today: string, which: ListName) {
  if (!differsFrom(list, template)) return null;
  const next = updateToSteps(list, template);
  const overdue = groupTasks({ [which]: next.list }, j, today).flatMap(g => g.tasks).filter(t => t.overdue).length;
  return { added: next.added, removed: next.removed, overdue };
}

/** HR's page for one joiner (BR-ONB-21): both lists by period, the status, both steps keys, and what an update would change. */
export async function getStaffOnboardingPage(req: Request, res: Response): Promise<void> {
  const [t] = await db.select({ ...joinerColumns, phone: teachers.phone, positionId: teachers.positionId })
    .from(teachers).where(eq(teachers.id, req.params.teacherId));
  if (!t) { res.status(404).json({ message: 'Staff member not found' }); return; }
  // Looked up apart: Teacher.positionId and Position.positionId have different collations (see listStaffOnboarding).
  const [pos] = t.positionId ? await db.select({ name: positions.name }).from(positions).where(eq(positions.positionId, t.positionId)) : [];
  const lists = listsOf(t);
  const j = joinerOf(t);
  const today = todayMy();
  const [hrSteps, ownSteps] = await Promise.all([latestSteps('hr'), latestSteps('own')]);
  res.json({
    teacher: { id: t.id, name: t.name, positionName: pos?.name ?? null, phone: t.phone ?? null },
    status: onboardingStatusOf(t),
    today,
    dayOne: dayOneOf(j),
    started: hasStarted(j, today),
    summary: summaryOf(lists, j, today),
    groups: groupTasks(lists, j, today),
    stepsKey: { hr: stepsKeyOf(lists.hr), own: stepsKeyOf(lists.own) },
    update: { hr: updateOf(lists.hr, hrSteps, j, today, 'hr'), own: updateOf(lists.own, ownSteps, j, today, 'own') },
  });
}

/** The joiner's own page and Home card (BR-ONB-22, 35): their own list only — never an HR task. */
export async function getMyOnboardingPage(req: Request, res: Response): Promise<void> {
  const [t] = await db.select(joinerColumns).from(teachers).where(eq(teachers.id, req.params.teacherId));
  if (!t) { res.status(404).json({ message: 'Staff member not found' }); return; }
  const own = parseChecklist(t.own, 'own');
  const j = joinerOf(t);
  const today = todayMy();
  res.json({
    // Their name, for a manager's or HR's "This is Aisyah's onboarding" band.
    name: t.name,
    status: onboardingStatusOf(t),
    today,
    dayOne: dayOneOf(j),
    started: hasStarted(j, today),
    groups: groupTasks({ own }, j, today),
    stepsKey: stepsKeyOf(own),
  });
}

const tickSchema = z.object({
  index: z.number().int().min(0).max(MAX_TASKS - 1),
  done: z.boolean(),
  stepsKey: z.string().min(1).max(64),
});

type Refusal = { status: number; message: string; code?: string };
const refuse = (status: number, message: string, code?: string): Refusal => ({ status, message, code });

/** Why this joiner's lists can't change now — or null (BR-ONB-34). */
function lockedOut(t: JoinerRow): Refusal | null {
  const status = onboardingStatusOf(t);
  if (status === 'left') return refuse(409, `${t.name} is no longer onboarding.`, 'LEFT');
  if (status === 'completed') return refuse(409, `${t.name}’s onboarding is complete.`, 'COMPLETED');
  return null;
}

const sendRefusal = (res: Response, r: Refusal) => res.status(r.status).json({ message: r.message, ...(r.code ? { code: r.code } : {}) });

/** Read the joiner FOR UPDATE inside a locked transaction. */
async function lockJoiner(tx: Parameters<Parameters<typeof lockedTransaction>[0]>[0], teacherId: string): Promise<JoinerRow | undefined> {
  const [t] = await tx.select(joinerColumns).from(teachers).where(eq(teachers.id, teacherId)).for('update');
  return t;
}

/** One task on one list, saved alone (BR-ONB-23, 24). */
async function tickOne(req: Request, res: Response, list: ListName): Promise<void> {
  const parsed = tickSchema.safeParse(req.body);
  if (!parsed.success) { res.status(400).json({ message: parsed.error.issues[0]?.message ?? 'Validation error' }); return; }
  const { index, done, stepsKey } = parsed.data;
  const outcome = await lockedTransaction(async tx => {
    const t = await lockJoiner(tx, req.params.teacherId);
    if (!t) return refuse(404, 'Staff member not found');
    const out = lockedOut(t);
    if (out) return out;
    const tasks = listsOf(t)[list];
    if (stepsKeyOf(tasks) !== stepsKey || index >= tasks.length) {
      return refuse(409, 'The steps were changed meanwhile — here’s the latest list. Tick again.', 'STEPS_CHANGED');
    }
    const before = tasks;
    const after = tasks.map((x, i) => (i === index ? { ...x, done } : x));
    await tx.update(teachers).set(list === 'hr' ? { onboardingProgress: after, updatedAt: new Date() } : { selfOnboardingProgress: after, updatedAt: new Date() })
      .where(eq(teachers.id, t.id));
    return { name: t.name, finishedOwn: list === 'own' && after.length > 0 && !isChecklistDone(before) && isChecklistDone(after) };
  });
  if ('status' in outcome) { sendRefusal(res, outcome); return; }
  // Their own list just became all ticked: HR can complete them (as today; BR-ONB-29). After the save, never inside it.
  if (outcome.finishedOwn) await notify(onboardingSelfDoneMessage({ id: req.params.teacherId, name: outcome.name }), { actorUserId: req.user?.id ?? null });
  res.json({ ok: true });
}

export const tickHrTask = (req: Request, res: Response) => tickOne(req, res, 'hr');
export const tickOwnTask = (req: Request, res: Response) => tickOne(req, res, 'own');

const listSchema = z.object({ list: z.enum(['hr', 'own']) });

/** "Mark all done": every task in one list (BR-ONB-26). */
export async function markAllDone(req: Request, res: Response): Promise<void> {
  const parsed = listSchema.safeParse(req.body);
  if (!parsed.success) { res.status(400).json({ message: 'Choose which list.' }); return; }
  const { list } = parsed.data;
  const outcome = await lockedTransaction(async tx => {
    const t = await lockJoiner(tx, req.params.teacherId);
    if (!t) return refuse(404, 'Staff member not found');
    const out = lockedOut(t);
    if (out) return out;
    const after = listsOf(t)[list].map(x => ({ ...x, done: true }));
    await tx.update(teachers).set(list === 'hr' ? { onboardingProgress: after, updatedAt: new Date() } : { selfOnboardingProgress: after, updatedAt: new Date() })
      .where(eq(teachers.id, t.id));
    return null;
  });
  if (outcome) { sendRefusal(res, outcome); return; }
  res.json({ ok: true });
}

const updateSchema = z.object({ lists: z.array(z.enum(['hr', 'own'])).min(1).max(2) });

/** "Update to latest steps" — the timings and new steps come in, ticks stay on matching wording (BR-ONB-27). */
export async function updateToLatestSteps(req: Request, res: Response): Promise<void> {
  const parsed = updateSchema.safeParse(req.body);
  if (!parsed.success) { res.status(400).json({ message: 'Choose which list.' }); return; }
  const outcome = await lockedTransaction(async tx => {
    const t = await lockJoiner(tx, req.params.teacherId);
    if (!t) return refuse(404, 'Staff member not found');
    const out = lockedOut(t);
    if (out) return out;
    const lists = listsOf(t);
    const set: Partial<{ onboardingProgress: OnboardingTask[]; selfOnboardingProgress: OnboardingTask[] }> = {};
    for (const which of new Set(parsed.data.lists)) {
      const next = updateToSteps(lists[which], await latestSteps(which, tx)).list;
      if (which === 'hr') set.onboardingProgress = next; else set.selfOnboardingProgress = next;
    }
    await tx.update(teachers).set({ ...set, updatedAt: new Date() }).where(eq(teachers.id, t.id));
    return null;
  });
  if (outcome) { sendRefusal(res, outcome); return; }
  res.json({ ok: true });
}

/** The Staff Onboarding list (BR-ONB-36 to 38): each person's period, next due date and overdue counts. */
export function onboardingSummaryOf(t: { createdAt: Date; onboardingTasksCreatedOn: string | null; onboardingProgress: unknown; selfOnboardingProgress: unknown }) {
  const lists = { hr: parseChecklist(t.onboardingProgress, 'hr'), own: parseChecklist(t.selfOnboardingProgress, 'own') };
  return summaryOf(lists, joinerOf(t), todayMy());
}
