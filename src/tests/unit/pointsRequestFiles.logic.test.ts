import { describe, it, expect } from 'vitest';
import {
  FILE_KEEP_DAYS, MAX_REQUEST_FILES, evidenceProblem, REQUEST_DOCUMENT_TOO_BIG, REQUEST_FILE_TYPE_MESSAGE, REQUEST_FILES_TOO_MANY, REQUEST_PHOTO_TOO_BIG,
  REQUEST_VIDEO_TOO_BIG, REQUEST_VIDEOS_TOO_MANY, endedFilesCutoff, leaverFileDue, malaysianDayStart, mayOpenRequestFile, requestFileDue,
  requestFileKind, requestFileProblem, requesterFiles, sentFile, type RequestFileFacts, type RequestStatus,
} from '../../services/pointsRequestFiles.logic.js';

// Photos, videos and PDFs on a nomination (ADR 0054, amended A to G; ADR 0055 for yourself; points-rewards.md §6.17, §6.18):
// what may go with one, who may open a file the nomination still owns, what a reply says of a file, and when the clean-up
// ends them. Pure rules, no database.

const MB = 1024 * 1024;
const photo = (size = MB) => ({ mimetype: 'image/jpeg', size });
const video = (size = MB) => ({ mimetype: 'video/mp4', size });
const pdf = (size = MB) => ({ mimetype: 'application/pdf', size });

describe('Files on a nomination — what may go with one (BR-PTS-229)', () => {
  it('knows photos, videos and PDFs, and nothing else', () => {
    for (const m of ['image/jpeg', 'image/png', 'image/webp', 'image/gif']) expect(requestFileKind(m), m).toBe('image');
    for (const m of ['video/mp4', 'video/quicktime', 'video/webm']) expect(requestFileKind(m), m).toBe('video');
    expect(requestFileKind('application/pdf')).toBe('pdf');
    for (const m of ['application/msword', 'application/vnd.openxmlformats-officedocument.wordprocessingml.document', 'image/svg+xml', 'text/html', '']) {
      expect(requestFileKind(m), m).toBeNull();
    }
  });

  it('takes up to three files, one of them a video, each under its size — and no files at all', () => {
    expect(requestFileProblem([])).toBeNull();
    expect(requestFileProblem([photo(10 * MB), video(50 * MB), pdf(10 * MB)])).toBeNull();
    expect(MAX_REQUEST_FILES).toBe(3);
  });

  it('refuses a fourth file, a second video, and a Word file, each with its reason', () => {
    expect(requestFileProblem([photo(), photo(), photo(), photo()])).toBe(REQUEST_FILES_TOO_MANY);
    expect(REQUEST_FILES_TOO_MANY).toBe('Add up to 3 files.');
    expect(requestFileProblem([video(), video()])).toBe(REQUEST_VIDEOS_TOO_MANY);
    expect(requestFileProblem([photo(), { mimetype: 'application/msword', size: 10 }])).toBe(REQUEST_FILE_TYPE_MESSAGE);
  });

  it('refuses a photo over 10 MB, a PDF over 10 MB and a video over 50 MB, saying which', () => {
    expect(requestFileProblem([photo(10 * MB + 1)])).toBe(REQUEST_PHOTO_TOO_BIG);
    expect(requestFileProblem([pdf(10 * MB + 1)])).toBe(REQUEST_DOCUMENT_TOO_BIG);
    expect(REQUEST_DOCUMENT_TOO_BIG).toBe('A document must be under 10 MB.');
    expect(requestFileProblem([video(50 * MB + 1)])).toBe(REQUEST_VIDEO_TOO_BIG);
  });
});

describe('Files on a nomination — who may open one the nomination still owns (ADR 0054 F, ADR 0055)', () => {
  const nobody = { gone: false, isReceiver: false, isRequester: false, mayDecide: false, isWholeSchoolHr: false };
  const colleague = (status: RequestStatus, who: Partial<RequestFileFacts>): RequestFileFacts => ({ ...nobody, status, self: false, ...who });
  const yourself = (status: RequestStatus, who: Partial<RequestFileFacts>): RequestFileFacts => ({ ...nobody, status, self: true, ...who });
  const ENDED: RequestStatus[] = ['APPROVED', 'DECLINED', 'WITHDRAWN', 'CLOSED'];

  it('opens a colleague nomination’s file, while it waits, for the one who sent it, anyone who may decide it and whole-school HR', () => {
    expect(mayOpenRequestFile(colleague('WAITING', { isRequester: true }))).toBe(true);
    expect(mayOpenRequestFile(colleague('WAITING', { mayDecide: true }))).toBe(true);
    expect(mayOpenRequestFile(colleague('WAITING', { isWholeSchoolHr: true }))).toBe(true);
    expect(mayOpenRequestFile(colleague('WAITING', {}))).toBe(false);
  });

  it('never opens a colleague nomination’s file for the person it is about — even when they are whole-school HR or could decide it (BR-PTS-233)', () => {
    for (const status of ['WAITING', ...ENDED] as RequestStatus[]) {
      expect(mayOpenRequestFile(colleague(status, { isReceiver: true })), status).toBe(false);
      expect(mayOpenRequestFile(colleague(status, { isReceiver: true, isWholeSchoolHr: true })), status).toBe(false);
      expect(mayOpenRequestFile(colleague(status, { isReceiver: true, mayDecide: true, isWholeSchoolHr: true })), status).toBe(false);
    }
  });

  it('opens a colleague nomination’s file for nobody once it is decided, withdrawn or closed, or once the file is gone', () => {
    for (const status of ENDED) {
      expect(mayOpenRequestFile(colleague(status, { isRequester: true, mayDecide: true, isWholeSchoolHr: true })), status).toBe(false);
    }
    expect(mayOpenRequestFile(colleague('WAITING', { gone: true, isRequester: true, isWholeSchoolHr: true }))).toBe(false);
  });

  it('opens your own nomination’s file for you while it waits and after a decline or close, until it ends — never once withdrawn (BR-PTS-257, 258)', () => {
    for (const status of ['WAITING', 'DECLINED', 'CLOSED'] as RequestStatus[]) {
      expect(mayOpenRequestFile(yourself(status, { isRequester: true, isReceiver: true })), status).toBe(true);
    }
    expect(mayOpenRequestFile(yourself('WITHDRAWN', { isRequester: true, isReceiver: true }))).toBe(false);
    expect(mayOpenRequestFile(yourself('DECLINED', { isRequester: true, isReceiver: true, gone: true }))).toBe(false);
  });

  it('opens a nomination for yourself for a decider and whole-school HR only while it waits, and for nobody else', () => {
    expect(mayOpenRequestFile(yourself('WAITING', { mayDecide: true }))).toBe(true);
    expect(mayOpenRequestFile(yourself('WAITING', { isWholeSchoolHr: true }))).toBe(true);
    expect(mayOpenRequestFile(yourself('WAITING', {}))).toBe(false);
    for (const status of ENDED) {
      expect(mayOpenRequestFile(yourself(status, { mayDecide: true, isWholeSchoolHr: true })), status).toBe(false);
    }
  });
});

describe('Files on a nomination — what a reply says of one', () => {
  const row = { id: 'f-1', kind: 'pdf' as const, size: 2048, name: 'Certificate.pdf', goneAt: null };

  it('sends an openable file’s id, kind, size and name — never its stored name, type, path or who removed it', () => {
    expect(sentFile({ ...row, fileName: 'f-1.pdf', mime: 'application/pdf', removedByName: 'HR' } as never, true))
      .toEqual({ id: 'f-1', kind: 'pdf', size: 2048, name: 'Certificate.pdf' });
  });

  it('sends a file that can’t be opened, or is gone, only as gone with its kind', () => {
    expect(sentFile(row, false)).toEqual({ id: 'f-1', kind: 'pdf', gone: true });
    expect(sentFile({ ...row, goneAt: new Date() }, true)).toEqual({ id: 'f-1', kind: 'pdf', gone: true });
  });

  it('gives the sender their files while the nomination waits, as gone once declined or closed — still openable for their own — and none once approved or withdrawn', () => {
    const open = { id: 'f-1', kind: 'pdf', size: 2048, name: 'Certificate.pdf' };
    const gone = { id: 'f-1', kind: 'pdf', gone: true };
    expect(requesterFiles('WAITING', [row], false)).toEqual([open]);
    expect(requesterFiles('DECLINED', [row], false)).toEqual([gone]);
    expect(requesterFiles('CLOSED', [row], false)).toEqual([gone]);
    expect(requesterFiles('DECLINED', [row], true)).toEqual([open]);
    expect(requesterFiles('CLOSED', [row], true)).toEqual([open]);
    for (const status of ['APPROVED', 'WITHDRAWN'] as RequestStatus[]) {
      expect(requesterFiles(status, [row], false), status).toBeUndefined();
      expect(requesterFiles(status, [row], true), status).toBeUndefined();
    }
  });
});

describe('Files on a nomination — when the clean-up ends them (BR-PTS-238, 239)', () => {
  it('keeps them 30 days, counted in Malaysian days that start at 16:00 UTC the day before', () => {
    expect(FILE_KEEP_DAYS).toBe(30);
    expect(malaysianDayStart('2026-12-31', 0).toISOString()).toBe('2026-12-30T16:00:00.000Z');
    expect(malaysianDayStart('2026-03-01', 1).toISOString()).toBe('2026-02-27T16:00:00.000Z');
    expect(endedFilesCutoff('2026-12-31').toISOString()).toBe('2026-12-01T16:00:00.000Z');
  });

  it('ends a declined or closed nomination’s files 30 days after the Malaysian day it ended: declined on 1 December, they end on 31 December', () => {
    const declinedLateOn1Dec = new Date('2026-12-01T15:59:59.000Z'); // 23:59 on 1 Dec in Malaysia
    for (const status of ['DECLINED', 'CLOSED'] as RequestStatus[]) {
      expect(requestFileDue({ status, endedAt: declinedLateOn1Dec }, '2026-12-30'), status).toBe(false);
      expect(requestFileDue({ status, endedAt: declinedLateOn1Dec }, '2026-12-31'), status).toBe(true);
    }
    const firstMinuteOf2Dec = new Date('2026-12-01T16:00:00.000Z');
    expect(requestFileDue({ status: 'DECLINED', endedAt: firstMinuteOf2Dec }, '2026-12-31')).toBe(false);
    expect(requestFileDue({ status: 'DECLINED', endedAt: firstMinuteOf2Dec }, '2027-01-01')).toBe(true);
  });

  it('ends a withdrawn nomination’s files at once, and never a waiting or approved one’s, nor one with no end date', () => {
    expect(requestFileDue({ status: 'WITHDRAWN', endedAt: null }, '2026-12-01')).toBe(true);
    expect(requestFileDue({ status: 'WAITING', endedAt: new Date('2020-01-01') }, '2026-12-01')).toBe(false);
    expect(requestFileDue({ status: 'APPROVED', endedAt: new Date('2020-01-01') }, '2026-12-01')).toBe(false);
    expect(requestFileDue({ status: 'DECLINED', endedAt: null }, '2026-12-01')).toBe(false);
  });

  it('ends a leaver’s moment files 30 days after their last working day, across a month end — and never without a date', () => {
    expect(leaverFileDue('2026-12-01', '2026-12-30')).toBe(false);
    expect(leaverFileDue('2026-12-01', '2026-12-31')).toBe(true);
    expect(leaverFileDue('2026-01-31', '2026-03-01')).toBe(false);
    expect(leaverFileDue('2026-01-31', '2026-03-02')).toBe(true);
    expect(leaverFileDue('2026-12-15', '2027-01-14')).toBe(true);
    expect(leaverFileDue(null, '2030-01-01')).toBe(false);
  });
});

describe('Evidence an activity requires (ADR 0081; BR-PTS-364)', () => {
  it('refuses a nomination under a Required activity with no file, naming the activity', () => {
    expect(evidenceProblem({ label: 'Writing reflection', evidenceRequired: true }, 0))
      .toBe('Add a photo, video or PDF. “Writing reflection” needs evidence.');
  });

  it('takes one file or more under a Required activity, and any count under an Optional one', () => {
    expect(evidenceProblem({ label: 'Writing reflection', evidenceRequired: true }, 1)).toBeNull();
    expect(evidenceProblem({ label: 'Writing reflection', evidenceRequired: true }, 3)).toBeNull();
    expect(evidenceProblem({ label: 'Helped a colleague', evidenceRequired: false }, 0)).toBeNull();
  });
});
