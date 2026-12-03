import { describe, it, expect } from 'vitest';
import {
  NOTICE_TEXT_MAX, NOTICE_TITLE_MAX, SHOW_DAYS_DEFAULT, audienceShapeProblem, boardOrder, canConfirm, canRemind, defaultShowUntil,
  effectivePinned, inAudience, isCurrent, newlyInAudience, noticeTextProblem, readList, showDays, showDaysProblem,
  remindable, showUntilProblem, unreadCount,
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
    expect(showDaysProblem('ten')).toBe('Enter a number of days.');
  });

  it('reads the stored setting as days, and falls back to 30 when it is missing or unreadable', () => {
    expect(SHOW_DAYS_DEFAULT).toBe(30);
    expect(showDays(undefined)).toBe(30);
    expect(showDays(14)).toBe(14);
    expect(showDays('14')).toBe(14);
    expect(showDays(0)).toBe(30);
    expect(showDays('nonsense')).toBe(30);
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

  it('sorts events shared at the same moment by their month or first day, earliest first — the newest told still come first (school-events BR-EV-36)', () => {
    const shared = at('2026-12-03');
    const ev = (id: string, sortKey: string, when = shared) => ({ id, type: 'EVENT' as const, at: when, pinned: false, waiting: false, sortKey });
    const items = [
      ev('concert-nov', '2027-11'), ev('sports-14-mar', '2027-03-14'), ev('open-day-mar', '2027-03'), ev('graduation-dec', '2027-12'),
      ev('told-later', '2026-12-20', at('2026-12-04')), { id: 'older-notice', type: 'NOTICE' as const, at: at('2026-12-01'), pinned: false, waiting: false },
    ];
    expect(boardOrder(items).map(i => i.id)).toEqual(['told-later', 'open-day-mar', 'sports-14-mar', 'concert-nov', 'graduation-dec', 'older-notice']);
  });

  it('stops a pin counting once the notice’s Show until has passed (AC-NB-18)', () => {
    expect(effectivePinned({ pinned: true, showUntil: '2026-12-31' }, myt('2026-12-31 23:00'))).toBe(true);
    expect(effectivePinned({ pinned: true, showUntil: '2026-12-31' }, myt('2027-01-01 00:01'))).toBe(false);
    expect(effectivePinned({ pinned: true, showUntil: null }, myt('2030-01-01 00:00'))).toBe(true);
    expect(effectivePinned({ pinned: false, showUntil: null }, myt('2026-12-01 00:00'))).toBe(false);
  });

  it('counts every unseen board item for the tab badge, school news included', () => {
    expect(unreadCount([{ seen: false }, { seen: true }, { seen: false }])).toBe(2);
    expect(unreadCount([])).toBe(0);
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

  it('lets only those with HR and “Post staff notices” change “Show new notices for” (AC-NB-28)', () => {
    expect(SETTING_KEY_ACCESS.staff_notice_show_days).toEqual([{ module: 'HR', fn: 'HR_NOTICES_POST' }]);
  });
});

describe('Staff notices — who may confirm, and when Remind is offered', () => {
  const now = myt('2026-12-10 09:00');
  const posted = { status: 'POSTED' as const, asksConfirm: true, showUntil: '2026-12-31' };

  it('lets someone confirm only a posted, current notice that asks, while they are in its audience and haven’t yet', () => {
    expect(canConfirm(posted, true, false, now)).toBe(true);
    expect(canConfirm(posted, false, false, now)).toBe(false);
    expect(canConfirm(posted, true, true, now)).toBe(false);
    expect(canConfirm({ ...posted, asksConfirm: false }, true, false, now)).toBe(false);
    expect(canConfirm({ ...posted, status: 'WITHDRAWN' }, true, false, now)).toBe(false);
    expect(canConfirm({ ...posted, status: 'DRAFT' }, true, false, now)).toBe(false);
    expect(canConfirm({ ...posted, showUntil: '2026-12-09' }, true, false, now)).toBe(false);
  });

  it('offers Remind only on a posted, current notice that asks and wasn’t reminded today (Malaysia time)', () => {
    expect(remindable({ ...posted, lastRemindedAt: null }, now)).toBe(true);
    expect(remindable({ ...posted, lastRemindedAt: myt('2026-12-10 00:10') }, now)).toBe(false);
    expect(remindable({ ...posted, lastRemindedAt: myt('2026-12-09 23:50') }, now)).toBe(true);
    expect(remindable({ ...posted, asksConfirm: false, lastRemindedAt: null }, now)).toBe(false);
    expect(remindable({ ...posted, status: 'WITHDRAWN', lastRemindedAt: null }, now)).toBe(false);
    expect(remindable({ ...posted, showUntil: '2026-12-09', lastRemindedAt: null }, now)).toBe(false);
  });
});
