import {
  MB, attachmentKind, discardUploads, privateFolder, privateUpload, toAttachment, type StoredAttachment,
} from './privateUploads.service.js';
import { MAX_NOTICE_ATTACHMENTS } from './staffNotices.logic.js';

// Photos and PDFs on a staff notice (BR-NB-8 / 27). Kept in the PRIVATE upload root and served only through an
// authenticated endpoint to the notice's audience while it's posted, and to posters and admins always.

export { discardUploads, toAttachment };
export type NoticeAttachment = StoredAttachment;

export const NOTICE_ATTACHMENTS_DIR = privateFolder('staff-notices');
export const MAX_NOTICE_FILE_BYTES = 10 * MB;

const TYPE_MESSAGE = 'Only photos and PDFs can be attached.';
const TOO_MANY_MESSAGE = `${MAX_NOTICE_ATTACHMENTS} files at most.`;
const TOO_BIG_MESSAGE = `That file is over ${MAX_NOTICE_FILE_BYTES / MB} MB.`;

/** Why these files can't go on the notice (type, size, how many with the ones it keeps), or null. */
export function noticeAttachmentProblem(files: { mimetype: string; size: number }[], keeping = 0): string | null {
  if (files.length + keeping > MAX_NOTICE_ATTACHMENTS) return TOO_MANY_MESSAGE;
  for (const f of files) {
    const kind = attachmentKind(f.mimetype);
    if (kind !== 'image' && kind !== 'pdf') return TYPE_MESSAGE;
    if (f.size > MAX_NOTICE_FILE_BYTES) return TOO_BIG_MESSAGE;
  }
  return null;
}

/** Accepts the notice form as multipart: a `data` JSON field plus up to MAX_NOTICE_ATTACHMENTS files under "attachments". */
export const noticeAttachmentsUpload = privateUpload({
  dir: NOTICE_ATTACHMENTS_DIR,
  field: 'attachments',
  maxFiles: MAX_NOTICE_ATTACHMENTS,
  maxBytes: MAX_NOTICE_FILE_BYTES,
  kinds: ['image', 'pdf'],
  typeMessage: TYPE_MESSAGE,
  tooBigMessage: TOO_BIG_MESSAGE,
  tooManyMessage: TOO_MANY_MESSAGE,
});
