import { and, eq, inArray, isNotNull } from 'drizzle-orm';
import { db } from '../db/client.js';
import { pointsTransactions, teachers, users } from '../db/schema.js';
import { isCurrentStaff } from './staffAccess.service.js';
import { readCoreValues } from './coreValues.service.js';
import { sentFile, type SentFile } from './pointsRequestFiles.logic.js';
import { grantOwnedFiles, momentGrantOf, nominatedGrants } from './pointsRequestFiles.service.js';
import {
  mayReadMomentNote, momentOpens, momentsOf, STRENGTH_LEVELS, strengthsOf, topValueOf, type CountRow, type GrantRow, type Moment, type Strength,
} from './strengths.logic.js';

// My strengths (FB-116; ADR 0052): counted on read from the person's grants. Only the columns the count needs are read —
// never the points, the note, or who granted it by name. The nominator's words come only with a moment's sheet (ADR 0080).

const momentColumns = {
  teacherId: pointsTransactions.teacherId,
  id: pointsTransactions.id, date: pointsTransactions.date, createdAt: pointsTransactions.createdAt, label: pointsTransactions.label,
  coreValues: pointsTransactions.coreValues, createdByUserId: pointsTransactions.createdByUserId, createdBy: pointsTransactions.createdBy,
  suggestedByUserId: pointsTransactions.suggestedByUserId, suggestedByName: pointsTransactions.suggestedByName,
  selfRequested: pointsTransactions.selfRequested,
};

/** What counting needs — no rule name or suggester's name (the Leaderboard badge reads only this). */
const countColumns = {
  teacherId: pointsTransactions.teacherId, id: pointsTransactions.id, date: pointsTransactions.date, createdAt: pointsTransactions.createdAt,
  coreValues: pointsTransactions.coreValues, createdByUserId: pointsTransactions.createdByUserId, createdBy: pointsTransactions.createdBy,
  suggestedByUserId: pointsTransactions.suggestedByUserId, selfRequested: pointsTransactions.selfRequested,
};

/** Grants that carried a core value — deductions, "Other reason" and grants before core values never do (BR-PTS-183). */
const withValues = (teacherIds: string[]) => and(
  inArray(pointsTransactions.teacherId, teacherIds), eq(pointsTransactions.kind, 'earned'), isNotNull(pointsTransactions.coreValues));

async function grantRows(teacherIds: string[]): Promise<(GrantRow & { teacherId: string })[]> {
  return teacherIds.length ? db.select(momentColumns).from(pointsTransactions).where(withValues(teacherIds)) : [];
}

async function countRows(teacherIds: string[]): Promise<(CountRow & { teacherId: string })[]> {
  return teacherIds.length ? db.select(countColumns).from(pointsTransactions).where(withValues(teacherIds)) : [];
}

export interface StrengthsView {
  /** Whose strengths — the view-only band names them (the name they go by in the app, else their full name). */
  name: string | null;
  /** The company has core values at all — the page says so when it hasn't. */
  coreValuesSetUp: boolean;
  top: Strength | null;
  values: Strength[];
  /** The levels and where each starts, for the page's key line (ADR 0052, B) — STRENGTH_LEVELS stays the one copy. */
  levels: { name: string; from: number }[];
}

export async function strengthsFor(teacherId: string): Promise<StrengthsView> {
  const [rows, company, whoRows] = await Promise.all([
    grantRows([teacherId]), readCoreValues(),
    db.select({ name: teachers.name, displayName: users.displayName }).from(teachers).leftJoin(users, eq(users.teacherId, teachers.id))
      .where(eq(teachers.id, teacherId)),
  ]);
  const values = strengthsOf(rows, company);
  // More than one sign-in can point at them: the display name from whichever has one.
  const displayName = whoRows.find(r => r.displayName)?.displayName;
  return { name: displayName || whoRows[0]?.name || null, coreValuesSetUp: company.length > 0, top: topValueOf(values), values,
    levels: STRENGTH_LEVELS.map(l => ({ name: l.name, from: l.from })) };
}

/**
 * A moment as the list sends it (ADR 0080): whether a nomination made it and it opens, and only how many files it has —
 * the words and the files come with the sheet's own read. Every reader of the list may open them, so nothing is left out.
 */
export type ListedMoment = Moment & { nominated: boolean; fileCount: number; onlyPdf: boolean; canOpen: boolean };

export async function momentsFor(teacherId: string): Promise<ListedMoment[]> {
  const [rows, company] = await Promise.all([grantRows([teacherId]), readCoreValues()]);
  const moments = momentsOf(rows, company);
  const ids = moments.map(m => m.id);
  const [files, nominated] = await Promise.all([grantOwnedFiles(ids), nominatedGrants(ids)]);
  return moments.map(m => {
    // Gone files count too, so the row's count matches the viewer's "1 of 3".
    const own = files.get(m.id) ?? [];
    const fromNomination = nominated.has(m.id);
    return {
      ...m, nominated: fromNomination, fileCount: own.length, onlyPdf: own.length > 0 && own.every(f => f.kind === 'pdf'),
      canOpen: momentOpens({ nominated: fromNomination }),
    };
  });
}

/** A moment's sheet (ADR 0080): what the nominator wrote, when this reader may read it, and the files. */
export interface OpenedMoment {
  id: string;
  rule: string;
  date: string;
  suggestedByName: string | null;
  selfRequested: boolean;
  note: string | null;
  files: SentFile[];
  canRemoveFiles: boolean;
}

/**
 * The sheet a moment opens, or null when it doesn't (not theirs, not a moment, or no approved nomination behind it). Never
 * who approved it, the points, the grant's own note or an account id. Not logged: not an appraisal (BR-PTS-199).
 */
export async function momentFor(
  teacherId: string, momentId: string, reader: { userId: string; isOwner: boolean; isWholeSchoolHr: boolean },
): Promise<OpenedMoment | null> {
  const moment = await momentGrantOf(teacherId, momentId);
  if (!moment) return null;
  const files = (await grantOwnedFiles([moment.id])).get(moment.id) ?? [];
  const mayRead = mayReadMomentNote({
    isOwner: reader.isOwner, selfRequested: moment.selfRequested, receiverSeesNote: moment.receiverSeesNote,
    isNominator: moment.suggestedByUserId != null && moment.suggestedByUserId === reader.userId, isWholeSchoolHr: reader.isWholeSchoolHr,
  });
  return {
    id: moment.id, rule: moment.rule, date: moment.date, suggestedByName: moment.suggestedByName, selfRequested: moment.selfRequested,
    note: mayRead && moment.note.trim() ? moment.note : null,
    // Whole-school HR (and admins) may also remove a file, as on the nomination itself.
    files: files.map(file => sentFile(file, true)), canRemoveFiles: reader.isWholeSchoolHr,
  };
}

/** The Leaderboard's "Known for": the top value's name and icon only — no count or level (BR-PTS-196). */
export type KnownFor = Pick<Strength, 'name' | 'icon' | 'nameZh'>;

/**
 * Each person's top value's name and icon, for the Leaderboard badge (BR-PTS-196; ADR 0056); absent when they have none —
 * and for anyone who has left, though this month's board still lists them (BR-PTS-198).
 */
export async function knownForOf(teacherIds: string[], now = new Date()): Promise<Map<string, KnownFor>> {
  if (!teacherIds.length) return new Map();
  const people = await db.select({ id: teachers.id, isActive: teachers.isActive, resignedAt: teachers.resignedAt })
    .from(teachers).where(inArray(teachers.id, teacherIds));
  const current = people.filter(p => isCurrentStaff(p, now)).map(p => p.id);
  const [rows, company] = await Promise.all([countRows(current), readCoreValues()]);
  const byPerson = new Map<string, typeof rows>();
  for (const r of rows) {
    const mine = byPerson.get(r.teacherId);
    if (mine) mine.push(r); else byPerson.set(r.teacherId, [r]);
  }
  const out = new Map<string, KnownFor>();
  for (const [id, mine] of byPerson) {
    const top = topValueOf(strengthsOf(mine, company));
    if (top) out.set(id, { name: top.name, icon: top.icon, nameZh: top.nameZh });
  }
  return out;
}
