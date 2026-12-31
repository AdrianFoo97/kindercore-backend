import { describe, it, expect } from 'vitest';
import {
  BOARD_SWITCH_KEYS, NOTICE_KINDS, SWITCH_VALUE_MESSAGE, filterKinds, isBoardSwitchKey, switchOn, switchesOf,
} from '../../services/noticeKinds.logic.js';

// The notice board's kinds and their switches (staff-noticeboard.md §20, BR-NB-104 to 117; ADR 0075): a fixed list in
// code, each with its look; HR's notices are all Announcements; each system kind has a Settings switch, on unless saved off.

const ALL_ON = { NEW_STUDENTS: true, TEAM_POOL: true, ANNUAL_BONUS: true, SCHOOL_VISITS: true, EVENTS: true };

describe('Notice kinds — the fixed list', () => {
  it('has Announcement, Events, School visits, New students, Team pool and Annual bonus, each with its own id, name, icon and colour (BR-NB-105, 152)', () => {
    expect(NOTICE_KINDS.ANNOUNCEMENT).toEqual({ id: 'ANNOUNCEMENT', name: 'Announcement', icon: 'faBullhorn', color: '#14b8a6' });
    expect(NOTICE_KINDS.EVENTS).toEqual({ id: 'EVENTS', name: 'Events', icon: 'faStar', color: '#ec4899' });
    expect(NOTICE_KINDS.NEW_STUDENTS).toEqual({ id: 'NEW_STUDENTS', name: 'New students', icon: 'faChildren', color: '#84cc16' });
    expect(NOTICE_KINDS.ANNUAL_BONUS).toMatchObject({ id: 'ANNUAL_BONUS', name: 'Annual bonus' });
    expect(NOTICE_KINDS.ANNUAL_BONUS.icon).toMatch(/^fa[A-Z]/);
    expect(NOTICE_KINDS.ANNUAL_BONUS.color).toMatch(/^#[0-9a-f]{6}$/i);
    expect(Object.keys(NOTICE_KINDS).sort()).toEqual(['ANNOUNCEMENT', 'ANNUAL_BONUS', 'EVENTS', 'NEW_STUDENTS', 'SCHOOL_VISITS', 'TEAM_POOL']);
    for (const [id, k] of Object.entries(NOTICE_KINDS)) expect(k.id).toBe(id);
  });

  it('offers in the filter, with every switch on: Announcement, Events, School visits, New students, Team pool and Annual bonus, in that order (AC-NB-111)', () => {
    expect(filterKinds(ALL_ON).map(k => k.id)).toEqual(['ANNOUNCEMENT', 'EVENTS', 'SCHOOL_VISITS', 'NEW_STUDENTS', 'TEAM_POOL', 'ANNUAL_BONUS']);
  });

  it('leaves a kind out of the filter while its switch is off — but Events stays, as its switch takes away only the pinned 2 (AC-NB-111, 115, 116, 123)', () => {
    expect(filterKinds({ ...ALL_ON, TEAM_POOL: false }).map(k => k.id)).toEqual(['ANNOUNCEMENT', 'EVENTS', 'SCHOOL_VISITS', 'NEW_STUDENTS', 'ANNUAL_BONUS']);
    expect(filterKinds({ ...ALL_ON, ANNUAL_BONUS: false }).map(k => k.id)).toEqual(['ANNOUNCEMENT', 'EVENTS', 'SCHOOL_VISITS', 'NEW_STUDENTS', 'TEAM_POOL']);
    expect(filterKinds({ ...ALL_ON, SCHOOL_VISITS: false, NEW_STUDENTS: false, ANNUAL_BONUS: false }).map(k => k.id)).toEqual(['ANNOUNCEMENT', 'EVENTS', 'TEAM_POOL']);
    expect(filterKinds({ NEW_STUDENTS: false, TEAM_POOL: false, ANNUAL_BONUS: false, SCHOOL_VISITS: false, EVENTS: false }).map(k => k.id)).toEqual(['ANNOUNCEMENT', 'EVENTS']);
  });
});

describe('Notice kinds — the switches', () => {
  it('keeps New enrolment on its old key, so a school that had switched it off stays off; the others get their own keys — the annual bonus apart from the team pool (AC-NB-113; BR-NB-151)', () => {
    expect(BOARD_SWITCH_KEYS).toEqual({
      NEW_STUDENTS: 'school_news_enrolments', TEAM_POOL: 'notice_board_profit_sharing', ANNUAL_BONUS: 'notice_board_annual_bonus',
      SCHOOL_VISITS: 'notice_board_visits', EVENTS: 'notice_board_events',
    });
    expect(switchesOf(new Map([['notice_board_annual_bonus', false]]))).toEqual({ ...ALL_ON, ANNUAL_BONUS: false });
    expect(switchesOf(new Map([['school_news_enrolments', false]]))).toEqual({ ...ALL_ON, NEW_STUDENTS: false });
  });

  it('reads a switch never saved, or saved as anything but off, as on — every switch starts on (AC-NB-113)', () => {
    expect(switchOn(undefined)).toBe(true);
    expect(switchOn(null)).toBe(true);
    expect(switchOn(true)).toBe(true);
    expect(switchOn(false)).toBe(false);
    expect(switchOn('false')).toBe(false);
    expect(switchesOf(new Map())).toEqual(ALL_ON);
  });

  it('knows its own keys, and no other setting as a switch', () => {
    for (const key of Object.values(BOARD_SWITCH_KEYS)) expect(isBoardSwitchKey(key), key).toBe(true);
    for (const key of ['staff_notice_show_days', 'school_news_show_days', 'notice_board']) expect(isBoardSwitchKey(key), key).toBe(false);
    expect(SWITCH_VALUE_MESSAGE).toBe('Choose on or off.');
  });
});
