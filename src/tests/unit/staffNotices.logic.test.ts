import { describe, it, expect } from 'vitest';
import {
  NOTICE_TEXT_MAX, NOTICE_TITLE_MAX, SHOW_DAYS_DEFAULT, audienceShapeProblem, boardOrder, canConfirm, canRemind, defaultShowUntil,
  inAudience, inLatest, isCurrent, lastConfirmedAt, latestEndedOn, newlyInAudience, noticeEndedOn, poolRowEndedOn, stillOnBoard, stillShowing, noticeTextProblem, readList,
  showDays, showDaysProblem, remindable, showUntilProblem, unreadCount,
} from '../../services/staffNotices.logic.js';
import { MAX_NOTICE_FILE_BYTES, noticeAttachmentProblem } from '../../services/staffNoticeAttachments.service.js';
import { attachmentProblem } from '../../services/facilityAttachments.service.js';
import { attachmentKind } from '../../services/privateUploads.service.js';
import { parseList } from '../../utils/jsonList.js';
import { ACCESS_FUNCTIONS, BUILT_IN_ROLES } from '../../constants/accessRoles.js';
import { SETTING_KEY_ACCESS } from '../../constants/settingKeyAccess.js';

// Staff noticeboard — the rules with no database (requirement staff-noticeboard.md). Every day boundary is the
// Malaysian calendar day: 16:00 UTC is midnight in Malaysia.

/** An instant given as Malaysia local time ("2026-12-31 23:59" → that moment in Kuala Lumpur). */
const myt = (local: string) => new Date(`${local.replace(' ', 'T')}:00+08:00`);

const EVERYONE = { everyone: true, branchIds: [], departmentIds: [] };
const branchA = { everyone: false, branchIds: ['A'], departmentIds: [] };
const academicAtA = { everyone: false, branchIds: ['A'], departmentIds: ['ACADEMIC'] };

describe('Staff notices — who a notice is for', () => {
  it('reaches everyone when it is for Everyone, even someone with no branch or department', () => {
    expect(inAudience({ branchIds: [], departmentId: null }, EVERYONE)).toBe(true);
  });

  it('reaches Branch A’s staff and someone at both branches, but not Branch B-only staff (AC-NB-5)', () => {
    expect(inAudience({ branchIds: ['A'], departmentId: 'SUPPORT' }, branchA)).toBe(true);
    expect(inAudience({ branchIds: ['B', 'A'], departmentId: 'SUPPORT' }, branchA)).toBe(true);
    expect(inAudience({ branchIds: ['B'], departmentId: 'SUPPORT' }, branchA)).toBe(false);
  });

  it('needs both the branch and the department when a notice names both (AC-NB-6)', () => {
    expect(inAudience({ branchIds: ['A'], departmentId: 'ACADEMIC' }, academicAtA)).toBe(true);
    expect(inAudience({ branchIds: ['A'], departmentId: 'SUPPORT' }, academicAtA)).toBe(false);
    expect(inAudience({ branchIds: ['B'], departmentId: 'ACADEMIC' }, academicAtA)).toBe(false);
    expect(inAudience({ branchIds: ['A'], departmentId: null }, academicAtA)).toBe(false);
  });

  it('reaches anyone in a chosen department, whatever their branch, when only departments are chosen', () => {
    const academic = { everyone: false, branchIds: [], departmentIds: ['ACADEMIC', 'MGMT'] };
    expect(inAudience({ branchIds: [], departmentId: 'MGMT' }, academic)).toBe(true);
    expect(inAudience({ branchIds: ['A'], departmentId: 'SUPPORT' }, academic)).toBe(false);
  });

  it('refuses an audience that is not Everyone and names no branch or department — it reaches nobody', () => {
    const empty = { everyone: false, branchIds: [], departmentIds: [] };
    expect(audienceShapeProblem(empty)).toBe('Choose a branch or a department.');
    expect(inAudience({ branchIds: ['A'], departmentId: 'ACADEMIC' }, empty)).toBe(false);
    expect(audienceShapeProblem(EVERYONE)).toBeNull();
    expect(audienceShapeProblem(branchA)).toBeNull();
    expect(audienceShapeProblem({ everyone: false, branchIds: [], departmentIds: ['ACADEMIC'] })).toBeNull();
  });

  it('finds only the people newly in an audience — they are the ones told “New notice” after an edit (AC-NB-20)', () => {
    const before = [{ id: 'a1' }, { id: 'a2' }];
    const after = [{ id: 'a1' }, { id: 'a2' }, { id: 'b1' }];
    expect(newlyInAudience(before, after)).toEqual([{ id: 'b1' }]);
    expect(newlyInAudience(after, before)).toEqual([]);
  });
});

describe('Staff notices — Show until and the default length', () => {
  it('keeps a notice current to the end of its Show until day in Malaysia, and past from the next day (AC-NB-18)', () => {
    expect(isCurrent('2026-12-31', myt('2026-12-31 00:00'))).toBe(true);
    expect(isCurrent('2026-12-31', myt('2026-12-31 23:59'))).toBe(true);
    expect(isCurrent('2026-12-31', myt('2027-01-01 00:00'))).toBe(false);
    // 31 Dec 17:00 UTC is already 1 January in Malaysia.
    expect(isCurrent('2026-12-31', new Date('2026-12-31T17:00:00Z'))).toBe(false);
  });

  it('keeps a notice with no end date current for good (AC-NB-29)', () => {
    expect(isCurrent(null, myt('2027-12-01 12:00'))).toBe(true);
  });

  it('refuses a Show until before today (Malaysia time), allows today and no end, and refuses a date that isn’t one', () => {
    const now = myt('2026-12-01 09:00');
    expect(showUntilProblem('2026-11-30', now)).toBe('Show until can’t be before today.');
    expect(showUntilProblem('2026-12-01', now)).toBeNull();
    expect(showUntilProblem(null, now)).toBeNull();
    expect(showUntilProblem('31/12/2026', now)).toBe('Choose a valid Show until date.');
    expect(showUntilProblem('2026-13-45', now)).toBe('Choose a valid Show until date.');
    // A day that doesn't exist — it would roll over to 3 March.
    expect(showUntilProblem('2027-02-31', now)).toBe('Choose a valid Show until date.');
    expect(showUntilProblem('2027-02-28', now)).toBeNull();
    expect(showUntilProblem('2028-02-29', now)).toBeNull();
    // 30 Nov 20:00 UTC is 1 December in Malaysia, so 30 November is already past.
    expect(showUntilProblem('2026-11-30', new Date('2026-11-30T20:00:00Z'))).toBe('Show until can’t be before today.');
  });

  it('pre-fills Show until as the day the notice is started plus the setting’s days (AC-NB-29)', () => {
    expect(defaultShowUntil(myt('2026-12-01 10:00'), 30)).toBe('2026-12-31');
    expect(defaultShowUntil(myt('2026-12-01 10:00'), 1)).toBe('2026-12-02');
    // Late on 31 December in Malaysia (still 31 Dec 15:30 UTC) counts from 31 December, across the year end.
    expect(defaultShowUntil(myt('2026-12-31 23:30'), 1)).toBe('2027-01-01');
    // Early on 1 March in Malaysia (still 28 February in UTC) counts from 1 March.
    expect(defaultShowUntil(myt('2027-03-01 01:00'), 30)).toBe('2027-03-31');
  });

  it('accepts “Show new notices for” only as a whole number of days from 1 to 365, never clamping it (AC-NB-28)', () => {
    expect(showDaysProblem(14)).toBeNull();
    expect(showDaysProblem(1)).toBeNull();
    expect(showDaysProblem(365)).toBeNull();
    expect(showDaysProblem('30')).toBeNull();
    expect(showDaysProblem(0)).toBe('Use 1 to 365 days.');
    expect(showDaysProblem(366)).toBe('Use 1 to 365 days.');
    expect(showDaysProblem(2.5)).toBe('Use a whole number of days.');
    expect(showDaysProblem('')).toBe('Enter a number of days.');
    expect(showDaysProblem('   ')).toBe('Enter a number of days.');
    expect(showDaysProblem(null)).toBe('Enter a number of days.');
    expect(showDaysProblem('ten')).toBe('Use a whole number of days.');
    expect(showDaysProblem('0x5')).toBe('Use a whole number of days.');
  });

  it('reads “Keep in Latest for” as days, and falls back to 7 when it is missing or unreadable — a saved 30 stays 30 (AC-NB-129)', () => {
    expect(SHOW_DAYS_DEFAULT).toBe(7);
    expect(showDays(undefined)).toBe(7);
    expect(showDays(30)).toBe(30);
    expect(showDays(14)).toBe(14);
    expect(showDays('14')).toBe(14);
    expect(showDays(0)).toBe(7);
    expect(showDays('nonsense')).toBe(7);
    // A notice started on 1 December has Show until 8 December with nothing saved.
    expect(defaultShowUntil(myt('2026-12-01 10:00'), showDays(undefined))).toBe('2026-12-08');
  });

  it('keeps an item in Latest for that many days × 24 hours from its time, and names the Malaysian day it leaves (ADR 0075)', () => {
    const posted = myt('2026-12-01 15:00');
    expect(inLatest(posted, myt('2026-12-08 15:00'), 7)).toBe(true);
    expect(inLatest(posted, myt('2026-12-08 15:01'), 7)).toBe(false);
    expect(inLatest(posted, myt('2026-12-02 15:01'), 1)).toBe(false);
    expect(latestEndedOn(posted, 7)).toBe('2026-12-08');
    // 11 PM in Malaysia plus a day is the next Malaysian day, though UTC is a day behind.
    expect(latestEndedOn(myt('2026-12-31 23:00'), 1)).toBe('2027-01-01');
  });
});

describe('Staff notices — the words and the attachments', () => {
  it('needs a title of at most 120 characters and, to post, text of at most 5,000 — saying why (AC-NB-9)', () => {
    expect(noticeTextProblem({ title: '  ', body: 'x' }, true)).toBe('Add a title.');
    expect(noticeTextProblem({ title: 'x'.repeat(NOTICE_TITLE_MAX), body: 'x' }, true)).toBeNull();
    expect(noticeTextProblem({ title: 'x'.repeat(NOTICE_TITLE_MAX + 1), body: 'x' }, true)).toBe('Keep the title to 120 characters (now 121).');
    expect(noticeTextProblem({ title: 'Pick-up', body: '  ' }, true)).toBe('Add the text.');
    expect(noticeTextProblem({ title: 'Pick-up', body: 'x'.repeat(NOTICE_TEXT_MAX) }, true)).toBeNull();
    expect(noticeTextProblem({ title: 'Pick-up', body: 'x'.repeat(NOTICE_TEXT_MAX + 1) }, true)).toBe('Keep the text to 5,000 characters (now 5,001).');
  });

  it('lets a draft be saved without its text yet, but never with no title', () => {
    expect(noticeTextProblem({ title: 'Pick-up', body: '' }, false)).toBeNull();
    expect(noticeTextProblem({ title: '', body: '' }, false)).toBe('Add a title.');
  });

  it('takes up to 5 photos or PDFs of up to 10 MB, and refuses a sixth, a bigger file or any other kind (AC-NB-9)', () => {
    const photo = { mimetype: 'image/jpeg', size: 1000 };
    const pdf = { mimetype: 'application/pdf', size: MAX_NOTICE_FILE_BYTES };
    expect(noticeAttachmentProblem([photo, pdf, photo, photo, photo])).toBeNull();
    expect(noticeAttachmentProblem([photo, photo, photo, photo, photo, photo])).toBe('5 files at most.');
    // Files the notice keeps from before count too.
    expect(noticeAttachmentProblem([photo, photo], 4)).toBe('5 files at most.');
    expect(noticeAttachmentProblem([{ mimetype: 'application/pdf', size: MAX_NOTICE_FILE_BYTES + 1 }])).toBe('That file is over 10 MB.');
    expect(noticeAttachmentProblem([{ mimetype: 'video/mp4', size: 1000 }])).toBe('Only photos and PDFs can be attached.');
    expect(noticeAttachmentProblem([{ mimetype: 'application/zip', size: 1000 }])).toBe('Only photos and PDFs can be attached.');
  });

  it('knows a PDF as a PDF — and a facility report still refuses one, taking only photos and videos', () => {
    expect(attachmentKind('application/pdf')).toBe('pdf');
    expect(attachmentKind('image/png')).toBe('image');
    expect(attachmentKind('video/mp4')).toBe('video');
    expect(attachmentKind('text/html')).toBeNull();
    expect(attachmentProblem([{ mimetype: 'application/pdf', size: 1000 }])).not.toBeNull();
    expect(attachmentProblem([{ mimetype: 'image/jpeg', size: 1000 }])).toBeNull();
  });

  it('reads a stored list of ids from JSON text or a list, and treats anything unreadable as empty', () => {
    expect(parseList('["A","B"]')).toEqual(['A', 'B']);
    expect(parseList(['A', 3, 'B'])).toEqual(['A', 'B']);
    expect(parseList('not json')).toEqual([]);
    expect(parseList(null)).toEqual([]);
    expect(parseList('{"a":1}')).toEqual([]);
  });
});

describe('Staff notices — the board, unread count, Remind and the read list', () => {
  const at = (d: string) => new Date(`${d}T09:00:00+08:00`);

  it('orders the board: waiting for my confirmation, new students pinned, HR’s pinned, the next 2 events soonest first, then Latest — newest first in each other group (BR-NB-97; AC-NB-101)', () => {
    const items = [
      { id: 'latest-new', type: 'NOTICE' as const, at: at('2026-12-05'), pinned: false, waiting: false },
      { id: 'event-later', type: 'EVENT' as const, at: at('2026-12-06'), pinned: true, waiting: false, upcomingRank: 1 },
      { id: 'news-old', type: 'SCHOOL_NEWS' as const, at: at('2026-11-30'), pinned: false, waiting: false },
      { id: 'hr-pinned', type: 'NOTICE' as const, at: at('2026-12-02'), pinned: true, waiting: false },
      { id: 'event-soonest', type: 'EVENT' as const, at: at('2026-11-01'), pinned: true, waiting: false, upcomingRank: 0 },
      { id: 'news-new', type: 'SCHOOL_NEWS' as const, at: at('2026-12-04'), pinned: true, waiting: false },
      { id: 'to-confirm', type: 'NOTICE' as const, at: at('2026-11-20'), pinned: true, waiting: true },
      { id: 'pool', type: 'TEAM_POOL' as const, at: at('2026-12-03'), pinned: false, waiting: false },
    ];
    expect(boardOrder(items).map(i => i.id)).toEqual(['to-confirm', 'news-new', 'hr-pinned', 'event-soonest', 'event-later', 'latest-new', 'pool', 'news-old']);
  });

  it('keeps on the board whatever waits for me or is pinned, at any age, every event (the board picks which show), and the rest only while in Latest (ADR 0075)', () => {
    const now = myt('2026-12-20 09:00');
    const old = myt('2026-11-01 09:00');
    expect(stillOnBoard({ type: 'NOTICE', at: old, pinned: false, waiting: true }, now, 7)).toBe(true);
    expect(stillOnBoard({ type: 'NOTICE', at: old, pinned: true, waiting: false }, now, 7)).toBe(true);
    expect(stillOnBoard({ type: 'EVENT', at: old, pinned: false, waiting: false }, now, 7)).toBe(true);
    for (const type of ['NOTICE', 'SCHOOL_NEWS', 'TEAM_POOL'] as const) {
      expect(stillOnBoard({ type, at: old, pinned: false, waiting: false }, now, 7), type).toBe(false);
      expect(stillOnBoard({ type, at: myt('2026-12-14 09:00'), pinned: false, waiting: false }, now, 7), type).toBe(true);
    }
  });

  it('keeps a pinned notice, and one waiting for my confirmation, on the board past its Show until; an ordinary one leaves at its Show until even inside Latest (BR-NB-134, 137; AC-NB-130, 133)', () => {
    const now = myt('2026-12-09 09:00');
    const recent = myt('2026-12-05 09:00');
    const ended = '2026-12-08';
    expect(stillOnBoard({ type: 'NOTICE', at: recent, pinned: true, waiting: false, showUntil: ended }, now, 7)).toBe(true);
    expect(stillOnBoard({ type: 'NOTICE', at: recent, pinned: false, waiting: true, showUntil: ended }, now, 7)).toBe(true);
    expect(stillOnBoard({ type: 'NOTICE', at: recent, pinned: false, waiting: false, showUntil: ended }, now, 7)).toBe(false);
    // On its last day it still shows, to the end of that Malaysian day.
    expect(stillOnBoard({ type: 'NOTICE', at: recent, pinned: false, waiting: false, showUntil: ended }, myt('2026-12-08 23:59'), 7)).toBe(true);
  });

  it('dates a notice in Past notices by its Show until or the end of Latest, whichever came first — or the day I confirmed it, if later (BR-NB-137)', () => {
    const posted = myt('2026-12-01 09:00');
    expect(noticeEndedOn(posted, '2026-12-04', null, 7)).toBe('2026-12-04');
    expect(noticeEndedOn(posted, '2026-12-31', null, 7)).toBe('2026-12-08');
    expect(noticeEndedOn(posted, null, null, 7)).toBe('2026-12-08');
    expect(noticeEndedOn(posted, '2026-12-04', myt('2026-12-20 10:00'), 7)).toBe('2026-12-20');
    expect(noticeEndedOn(posted, '2026-12-04', myt('2026-12-02 10:00'), 7)).toBe('2026-12-04');
  });

  it('dates a notice asking to confirm, for its poster, by the last confirmation when that came after it left Latest (BR-NB-142)', () => {
    const posted = myt('2026-12-01 10:00');
    const rows = [{ confirmedAt: myt('2026-12-03 09:00') }, { confirmedAt: null }, { confirmedAt: myt('2026-12-20 16:30') }, { confirmedAt: myt('2026-12-05 08:00') }];
    expect(lastConfirmedAt(rows)).toEqual(myt('2026-12-20 16:30'));
    expect(lastConfirmedAt([{ confirmedAt: null }])).toBeNull();
    expect(lastConfirmedAt([])).toBeNull();
    // Posted 1 Dec, Show until 31 Dec, kept 7 days: the last person confirmed on 20 Dec, so it ended then — not on 8 Dec.
    expect(noticeEndedOn(posted, '2026-12-31', lastConfirmedAt(rows), 7)).toBe('2026-12-20');
    // Everyone confirmed inside Latest: it ended when it left Latest.
    expect(noticeEndedOn(posted, '2026-12-31', lastConfirmedAt(rows.slice(0, 2)), 7)).toBe('2026-12-08');
  });

  it('counts a posted notice as still showing while its Show until lasts, while pinned, or while someone still has to confirm it (BR-NB-19, 134, 137)', () => {
    const now = myt('2026-12-09 09:00');
    const postedAt = myt('2026-12-08 10:00');
    expect(stillShowing({ postedAt, showUntil: '2026-12-09', pinned: false, asksConfirm: false }, now, 0, 7)).toBe(true);
    expect(stillShowing({ postedAt, showUntil: null, pinned: false, asksConfirm: false }, now, 0, 7)).toBe(true);
    expect(stillShowing({ postedAt, showUntil: '2026-12-08', pinned: false, asksConfirm: false }, now, 0, 7)).toBe(false);
    expect(stillShowing({ postedAt, showUntil: '2026-12-08', pinned: true, asksConfirm: false }, now, 0, 7)).toBe(true);
    expect(stillShowing({ postedAt, showUntil: '2026-12-08', pinned: false, asksConfirm: true }, now, 3, 7)).toBe(true);
    expect(stillShowing({ postedAt, showUntil: '2026-12-08', pinned: false, asksConfirm: true }, now, 0, 7)).toBe(false);
  });

  it('dates a Team pool row in Past notices by the end of Latest — or sooner, the day a later month was published; the day it was published if a later month was already out (BR-NB-136; AC-NB-132)', () => {
    const sept = myt('2026-10-02 10:00');
    expect(poolRowEndedOn(sept, [], 7)).toBe('2026-10-09');
    expect(poolRowEndedOn(sept, [myt('2026-10-05 10:00')], 7)).toBe('2026-10-05');
    expect(poolRowEndedOn(sept, [myt('2026-11-03 10:00')], 7)).toBe('2026-10-09');
    expect(poolRowEndedOn(sept, [myt('2026-11-03 10:00'), myt('2026-10-04 10:00')], 7)).toBe('2026-10-04');
    // Republished after October was out: it never showed, so it ended the day it was published.
    expect(poolRowEndedOn(myt('2026-11-20 10:00'), [myt('2026-11-03 10:00')], 7)).toBe('2026-11-20');
  });

  it('lists notices waiting for my confirmation first, then pinned, then the rest, newest first in each (AC-NB-13)', () => {
    const items = [
      { id: 'plain-new', type: 'NOTICE' as const, at: at('2026-12-05'), pinned: false, waiting: false },
      { id: 'news', type: 'SCHOOL_NEWS' as const, at: at('2026-12-04'), pinned: false, waiting: false },
      { id: 'pinned', type: 'NOTICE' as const, at: at('2026-12-02'), pinned: true, waiting: false },
      { id: 'confirm-old', type: 'NOTICE' as const, at: at('2026-11-20'), pinned: false, waiting: true },
      { id: 'confirm-new', type: 'NOTICE' as const, at: at('2026-12-01'), pinned: true, waiting: true },
      { id: 'plain-old', type: 'NOTICE' as const, at: at('2026-11-01'), pinned: false, waiting: false },
    ];
    expect(boardOrder(items).map(i => i.id)).toEqual(['confirm-new', 'confirm-old', 'pinned', 'plain-new', 'news', 'plain-old']);
  });

  it('counts every unseen board item for the tab badge, school news included — but never an event outside the pinned 2 (ADR 0075)', () => {
    const n = (seen: boolean, type: 'NOTICE' | 'SCHOOL_NEWS' | 'EVENT' | 'TEAM_POOL' = 'NOTICE', pinned = false) => ({ seen, type, pinned });
    expect(unreadCount([n(false), n(true), n(false, 'SCHOOL_NEWS', true)])).toBe(2);
    expect(unreadCount([n(false, 'EVENT', true), n(false, 'EVENT', false)])).toBe(1);
    expect(unreadCount([])).toBe(0);
  });

  it('counts every unopened event in Latest with Upcoming events switched off — never an opened one, nor one shown only in the Events view (BR-NB-140; AC-NB-135)', () => {
    const e = (seen: boolean, latest: boolean) => ({ seen, type: 'EVENT' as const, pinned: false, latest });
    // 2 unopened Latest events, 1 opened, and 1 further ahead that only the Events view shows (switch on).
    expect(unreadCount([e(false, true), e(false, true), e(true, true), e(false, false)])).toBe(2);
  });

  it('places events in Latest with the other rows, newest told first, with Upcoming events switched off — below every group (BR-NB-139; AC-NB-135)', () => {
    const items = [
      { id: 'event-told-1-dec', type: 'EVENT' as const, at: at('2026-12-01'), pinned: false, waiting: false, latest: true },
      { id: 'notice-3-dec', type: 'NOTICE' as const, at: at('2026-12-03'), pinned: false, waiting: false },
      { id: 'hr-pinned', type: 'NOTICE' as const, at: at('2026-11-20'), pinned: true, waiting: false },
      { id: 'event-told-4-dec', type: 'EVENT' as const, at: at('2026-12-04'), pinned: false, waiting: false, latest: true },
      { id: 'to-confirm', type: 'NOTICE' as const, at: at('2026-11-15'), pinned: false, waiting: true },
    ];
    expect(boardOrder(items).map(i => i.id)).toEqual(['to-confirm', 'hr-pinned', 'event-told-4-dec', 'notice-3-dec', 'event-told-1-dec']);
  });

  it('allows Remind once per Malaysian day — again only after midnight in Malaysia (AC-NB-17)', () => {
    expect(canRemind(null, myt('2026-12-01 10:00'))).toBe(true);
    expect(canRemind(myt('2026-12-01 00:05'), myt('2026-12-01 23:59'))).toBe(false);
    expect(canRemind(myt('2026-12-01 23:59'), myt('2026-12-02 00:00'))).toBe(true);
    // 1 Dec 07:00 → 1 Dec 17:00 UTC is the same UTC day but already 2 December in Malaysia.
    expect(canRemind(new Date('2026-12-01T07:00:00Z'), new Date('2026-12-01T17:00:00Z'))).toBe(true);
  });

  it('shows each audience member as Not yet, Seen or Confirmed with the totals, and leaves out anyone no longer in it (AC-NB-16)', () => {
    const t = at('2026-12-02');
    const audience = [{ id: 'a' }, { id: 'b' }, { id: 'c' }];
    const rows = [
      { teacherId: 'a', seenAt: t, confirmedAt: t },
      { teacherId: 'b', seenAt: t, confirmedAt: null },
      { teacherId: 'gone', seenAt: t, confirmedAt: t },
    ];
    const list = readList(audience, rows, true);
    expect(list.people.map(p => [p.id, p.state])).toEqual([['a', 'CONFIRMED'], ['b', 'SEEN'], ['c', 'NOT_YET']]);
    expect(list.people[0].confirmedAt).toEqual(t);
    expect(list.people[2]).toMatchObject({ seenAt: null, confirmedAt: null });
    expect({ total: list.total, seen: list.seen, confirmed: list.confirmed }).toEqual({ total: 3, seen: 2, confirmed: 1 });
  });

  it('shows only Seen or Not yet once a notice stops asking for confirmation — earlier confirmations count as Seen (AC-NB-41)', () => {
    const t = at('2026-12-02');
    const list = readList([{ id: 'a' }, { id: 'b' }, { id: 'c' }], [
      { teacherId: 'a', seenAt: t, confirmedAt: t },
      { teacherId: 'b', seenAt: t, confirmedAt: null },
    ], false);
    expect(list.people.map(p => [p.id, p.state])).toEqual([['a', 'SEEN'], ['b', 'SEEN'], ['c', 'NOT_YET']]);
    expect(list.people[0]).toMatchObject({ seenAt: t, confirmedAt: null });
    expect({ total: list.total, seen: list.seen, confirmed: list.confirmed }).toEqual({ total: 3, seen: 2, confirmed: 0 });
  });
});

describe('Staff notices — who may post, by default', () => {
  it('gives “Post staff notices” to the Principal, HR Manager and HR Director roles only, as an HR function (AC-NB-1, AC-NB-2)', () => {
    expect(ACCESS_FUNCTIONS.find(f => f.key === 'HR_NOTICES_POST')).toMatchObject({ module: 'HR', label: 'Post staff notices' });
    const holders = BUILT_IN_ROLES.filter(r => r.functions.includes('HR_NOTICES_POST')).map(r => r.id).sort();
    expect(holders).toEqual(['builtin:HR_DIRECTOR', 'builtin:HR_MANAGER', 'builtin:PRINCIPAL']);
    expect(holders.every(id => BUILT_IN_ROLES.find(r => r.id === id)!.modules.includes('HR' as never))).toBe(true);
  });

  it('lets only those with HR and “Post staff notices” change “Keep in Latest for”, “Pin new enrolments for” and the board switches — no longer the Students module (AC-NB-28, 112, 127)', () => {
    for (const key of ['staff_notice_show_days', 'school_news_show_days', 'school_news_enrolments', 'notice_board_profit_sharing', 'notice_board_annual_bonus', 'notice_board_visits', 'notice_board_events']) {
      expect(SETTING_KEY_ACCESS[key], key).toEqual([{ module: 'HR', fn: 'HR_NOTICES_POST' }]);
    }
  });
});

describe('Staff notices — who may confirm, and when Remind is offered', () => {
  const now = myt('2026-12-10 09:00');
  const posted = { status: 'POSTED' as const, asksConfirm: true };

  it('lets someone confirm only a posted notice that asks, while they are in its audience and haven’t yet — whatever its Show until (BR-NB-137)', () => {
    expect(canConfirm(posted, true, false)).toBe(true);
    expect(canConfirm(posted, false, false)).toBe(false);
    expect(canConfirm(posted, true, true)).toBe(false);
    expect(canConfirm({ ...posted, asksConfirm: false }, true, false)).toBe(false);
    expect(canConfirm({ ...posted, status: 'WITHDRAWN' }, true, false)).toBe(false);
    expect(canConfirm({ ...posted, status: 'DRAFT' }, true, false)).toBe(false);
  });

  it('offers Remind only on a posted notice that asks and wasn’t reminded today (Malaysia time) — past its Show until too (BR-NB-137)', () => {
    expect(remindable({ ...posted, lastRemindedAt: null }, now)).toBe(true);
    expect(remindable({ ...posted, lastRemindedAt: myt('2026-12-10 00:10') }, now)).toBe(false);
    expect(remindable({ ...posted, lastRemindedAt: myt('2026-12-09 23:50') }, now)).toBe(true);
    expect(remindable({ ...posted, asksConfirm: false, lastRemindedAt: null }, now)).toBe(false);
    expect(remindable({ ...posted, status: 'WITHDRAWN', lastRemindedAt: null }, now)).toBe(false);

  });
});
