// School event stages (school-events.md BR-EV-39..41; ADR 0024): the school's ordered list of preparation stages. Each
// Planning, Tentative, Confirmed or Postponed event is on one; "Completed" is never a row — a past event shows it, worked
// out on read — so the name is reserved. Pure, unit-tested.

import { nameKey } from './branches.logic.js';
import { listNameProblem } from './listOrder.logic.js';

export const STAGE_NAME_MAX = 60;
/** What a past event shows as its stage (BR-EV-40). Not a list row; no stage may take the name. */
export const COMPLETED_STAGE = 'Completed';

/** The list made once at release (BR-EV-39), in order — from the user's planning sheet. */
export const STARTING_STAGES = ['Initial planning', 'Program design', 'Student preparation & material readiness', 'Venue preparation'] as const;

export interface StageRow { id: string; name: string; sortOrder: number }

/** Settings switch "The person in charge may move the stage" (BR-EV-41) — on by default: no row, or anything but false. */
export const IN_CHARGE_MOVES_STAGE_SETTING = 'school_events_in_charge_moves_stage';
export const inChargeMovesStage = (stored: unknown) => stored !== false && stored !== 'false';

/**
 * Why this stage name can't be used, or null (BR-EV-39): "Completed" is the app's own, and the list's name rule. A clash
 * with another stage is 409 (the list changed under the form); blank, too long or reserved is bad input (400).
 */
export function stageNameRefusal(name: string, others: Pick<StageRow, 'id' | 'name'>[], selfId: string | null): { status: 400 | 409; message: string } | null {
  if (nameKey(name) === nameKey(COMPLETED_STAGE)) return { status: 400, message: '“Completed” is shown on its own once an event has ended — pick another name.' };
  const bad = listNameProblem(name, [], selfId, { max: STAGE_NAME_MAX, noun: 'stage' });
  if (bad) return { status: 400, message: bad };
  const clash = listNameProblem(name, others, selfId, { max: STAGE_NAME_MAX, noun: 'stage' });
  return clash ? { status: 409, message: clash } : null;
}

/**
 * Why this stage can't be deleted as asked, or null (BR-EV-39): the last one stays; one that live events are on needs
 * another stage to move them to.
 */
export function stageDeleteRefusal(id: string, moveTo: string | undefined, list: Pick<StageRow, 'id'>[], usedBy: number): { status: 400 | 404 | 409; message: string } | null {
  if (!list.some(s => s.id === id)) return { status: 404, message: 'That stage no longer exists.' };
  if (list.length <= 1) return { status: 409, message: 'Keep at least one stage — every event is on one.' };
  if (!usedBy) return null;
  if (!moveTo) return { status: 409, message: `${usedBy === 1 ? '1 event is' : `${usedBy} events are`} on it — pick a stage to move ${usedBy === 1 ? 'it' : 'them'} to.` };
  if (moveTo === id || !list.some(s => s.id === moveTo)) return { status: 400, message: 'Pick another stage to move its events to.' };
  return null;
}
