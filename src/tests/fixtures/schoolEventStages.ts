import { schoolEventStages } from '../../db/schema.js';
import { STARTING_STAGES } from '../../services/schoolEventStages.logic.js';

// The event stages as the app makes them at its first start (school-events.md BR-EV-39: Initial planning, Program design,
// Student preparation & material readiness, Venue preparation), in that order, with fixed ids so a test can put an event
// on one. A new event goes on the first (BR-EV-40), so any test that reads an event's stage loads these.

const NOW = new Date('2026-01-01T00:00:00Z');

/** Fixed ids, in the starting order: STAGE.initial is the first stage. */
export const STAGE = { initial: 'stage-initial', program: 'stage-program', students: 'stage-students', venue: 'stage-venue' } as const;
const IDS = Object.values(STAGE);

export const stageRows: (typeof schoolEventStages.$inferInsert)[] = STARTING_STAGES.map((name, i) => ({
  id: IDS[i], name, sortOrder: i, createdAt: NOW, updatedAt: NOW,
}));
