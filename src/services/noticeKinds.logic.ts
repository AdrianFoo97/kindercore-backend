// What the notice board's items are (staff-noticeboard.md §20, BR-NB-104..117; ADR 0075): a fixed list in code — each
// kind's id, name, icon and colour, and the Settings switch that shows or hides a system kind. HR's notices are all
// Announcements and have no switch. The browser never maps an id to a look: every item carries its kind's tag. Pure.

import { ENROLMENT_NEWS_SETTING } from './schoolNews.logic.js';

export type NoticeKindId = 'ANNOUNCEMENT' | 'NEW_STUDENTS' | 'EVENTS' | 'SCHOOL_VISITS' | 'TEAM_POOL' | 'ANNUAL_BONUS';

/** What every board item carries of its kind. */
export interface CategoryTag { id: NoticeKindId; name: string; icon: string; color: string }

export const NOTICE_KINDS: Record<NoticeKindId, CategoryTag> = {
  ANNOUNCEMENT: { id: 'ANNOUNCEMENT', name: 'Announcement', icon: 'faBullhorn', color: '#14b8a6' },
  EVENTS: { id: 'EVENTS', name: 'Events', icon: 'faStar', color: '#ec4899' },
  SCHOOL_VISITS: { id: 'SCHOOL_VISITS', name: 'School visits', icon: 'faDoorOpen', color: '#3b82f6' },
  NEW_STUDENTS: { id: 'NEW_STUDENTS', name: 'New students', icon: 'faChildren', color: '#84cc16' },
  TEAM_POOL: { id: 'TEAM_POOL', name: 'Team pool', icon: 'faSackDollar', color: '#f59e0b' },
  // Published on its own since ADR 0090 (BR-NB-151 to 155).
  ANNUAL_BONUS: { id: 'ANNUAL_BONUS', name: 'Annual bonus', icon: 'faAward', color: '#10b981' },
};

/** The kinds' order in the list the board reads (UI-CONVENTIONS "Notice kinds"). */
const KIND_ORDER: NoticeKindId[] = ['ANNOUNCEMENT', 'EVENTS', 'SCHOOL_VISITS', 'NEW_STUDENTS', 'TEAM_POOL', 'ANNUAL_BONUS'];

/** The system kinds, each with its on/off switch in Settings → Staff notices. */
export type SwitchedKind = Exclude<NoticeKindId, 'ANNOUNCEMENT'>;

/** Each switch's SystemSetting key. New enrolment keeps its old key, so a saved "off" carries over (BR-NB-111). */
export const BOARD_SWITCH_KEYS: Record<SwitchedKind, string> = {
  NEW_STUDENTS: ENROLMENT_NEWS_SETTING,
  TEAM_POOL: 'notice_board_profit_sharing',
  ANNUAL_BONUS: 'notice_board_annual_bonus',
  SCHOOL_VISITS: 'notice_board_visits',
  EVENTS: 'notice_board_events',
};

export type BoardSwitches = Record<SwitchedKind, boolean>;

/** A switch's stored value as on or off: missing or anything but false is on. */
export const switchOn = (value: unknown): boolean => value !== false && value !== 'false';

/** The switches from the stored values by key. */
export const switchesOf = (stored: ReadonlyMap<string, unknown>): BoardSwitches =>
  Object.fromEntries(Object.entries(BOARD_SWITCH_KEYS).map(([kind, key]) => [kind, switchOn(stored.get(key))])) as BoardSwitches;

/** Is this setting key one of the board switches? */
export const isBoardSwitchKey = (key: string): boolean => Object.values(BOARD_SWITCH_KEYS).includes(key);

/** A switch takes true or false, nothing else. */
export const SWITCH_VALUE_MESSAGE = 'Choose on or off.';

/**
 * The board filter's kinds, in order: Announcement always; Events always too — its switch takes away only the pinned
 * Upcoming events, events still show in Latest (user, 2026-12-30); every other kind while its switch is on.
 */
export const filterKinds = (s: BoardSwitches): CategoryTag[] =>
  KIND_ORDER.filter(k => k === 'ANNOUNCEMENT' || k === 'EVENTS' || s[k]).map(k => NOTICE_KINDS[k]);
