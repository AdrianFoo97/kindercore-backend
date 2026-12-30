import { inArray } from 'drizzle-orm';
import { db } from '../db/client.js';
import { fromJsonColumn } from '../db/jsonColumn.js';
import { systemSettings } from '../db/schema.js';
import { BOARD_SWITCH_KEYS, switchesOf, type BoardSwitches } from './noticeKinds.logic.js';

// The notice board's switches (ADR 0075), read in one query, once per request, and passed down to every place a kind
// shows — so off hides it everywhere at once, on the server.

/** Every board switch, on unless saved off. */
export async function boardSwitches(): Promise<BoardSwitches> {
  const rows = await db.select({ key: systemSettings.key, value: systemSettings.value }).from(systemSettings)
    .where(inArray(systemSettings.key, Object.values(BOARD_SWITCH_KEYS)));
  return switchesOf(new Map(rows.map(r => [r.key, fromJsonColumn(r.value)])));
}
