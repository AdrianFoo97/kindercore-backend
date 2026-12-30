import { describe, it, expect, beforeAll, beforeEach, afterAll } from 'vitest';
import { eq } from 'drizzle-orm';
import { db, pool } from '../../db/client.js';
import {
  authRoleModules, authRoles, authRoleViews, departments, notificationMutes, notifications, positions, sopCategories,
  sopCategoryPositions, sopFavorites, sopObservations, sopSteps, sopTemplateCategories, sopTemplateRevisions, sopTemplates,
  storedImages, teachers, userAuthRoles, users,
} from '../../db/schema.js';
import { GUIDE_POSTER_KIND } from '../../services/guidePoster/index.js';
import { resetTables } from './testDb.js';
import { signIn, startLiveServer, type Caller, type LiveServer } from './liveServer.js';
import { NB, NB_PASSWORD, nbRows, nbTeacherRow } from '../fixtures/staffNotices.js';

// How-to guides by position (ADR 0076; how-to-guides.md §6, BR-GUIDE-1 to 30, AC-GUIDE-1 to 25), over real HTTP. Anna
// and Bo are Teachers, Hana a Manager (HR, not a guide manager), Sam a Supervisor (approves guide changes), Ada an admin.
// Made-up people and guides.

const NOW = new Date('2026-01-01T00:00:00Z');
const ACAD = NB.anna.position; // Teacher
const MGMT = NB.hana.position; // Manager

let server: LiveServer;
const as = {} as Record<'anna' | 'bo' | 'ben' | 'hana' | 'sam' | 'admin' | 'nopos' | 'newpos', Caller>;

const category = (id: string, name: string, order: number, over: Partial<typeof sopCategories.$inferInsert> = {}) =>
  ({ id, name, color: '#0d9488', displayOrder: order, allPositions: false, createdAt: NOW, updatedAt: NOW, ...over });
const guide = (id: string, title: string, order: number, over: Partial<typeof sopTemplates.$inferInsert> = {}) =>
  ({ id, title, displayOrder: order, createdAt: NOW, updatedAt: NOW, ...over });
let link = 0;
const filed = (sopTemplateId: string, categoryId: string) => ({ id: `stc-${++link}`, sopTemplateId, categoryId, createdAt: NOW });
const openTo = (categoryId: string, positionId: string) => ({ id: `scp-${categoryId}-${positionId}`, categoryId, positionId, createdAt: NOW });

async function seedGuides() {
  await db.insert(sopCategories).values([
    category('c-room', 'Classroom', 0),
    category('c-office', 'Office', 1),
    category('c-all', 'Everyone', 2, { allPositions: true }),
    category('c-closed', 'Not yet open', 3),
    category('c-gone', 'Deleted one', 4, { deletedAt: NOW }),
  ]);
  await db.insert(sopCategoryPositions).values([openTo('c-room', ACAD!), openTo('c-office', MGMT!), openTo('c-gone', MGMT!)]);
  await db.insert(sopTemplates).values([
    guide('g-free', 'Hand washing', 0),
    guide('g-mixed', 'Morning drop-off', 1),
    guide('g-office', 'Petty cash count', 2, { posterImageId: 'img-office' }),
    guide('g-all', 'Fire drill', 3),
    guide('g-closed', 'Draft procedure', 4),
    guide('g-gone', 'Filed under a deleted category', 5),
  ]);
  await db.insert(sopTemplateCategories).values([
    filed('g-mixed', 'c-room'), filed('g-mixed', 'c-office'),
    filed('g-office', 'c-office'),
    filed('g-all', 'c-all'),
    filed('g-closed', 'c-closed'),
    filed('g-gone', 'c-gone'),
  ]);
  await db.insert(sopSteps).values([
    { id: 'st-office-1', sopTemplateId: 'g-office', section: 'Count', title: 'Count the notes twice', displayOrder: 0, createdAt: NOW, updatedAt: NOW },
  ]);
  await db.insert(storedImages).values({ id: 'img-office', kind: GUIDE_POSTER_KIND, mimeType: 'image/png', data: Buffer.from('png-bytes'), createdAt: NOW });
}

const libraryOf = async (who: keyof typeof as) => ((await as[who].call('GET', '/api/sop-templates')).body as any[])
  .map(g => [g.id, g.categories.map((c: any) => c.id)]);
const guideIdsOf = async (who: keyof typeof as) => (await libraryOf(who)).map(([id]) => id);
const poster = (who: keyof typeof as, guideId: string) =>
  fetch(`${server.base}/api/sop-templates/${guideId}/poster/image/img-office`, { headers: { cookie: as[who].cookie! } });
const suggestion = (sopTemplateId: string | null, categoryIds?: string[]) => ({
  sopTemplateId, title: 'Morning drop-off', steps: [{ section: 'Arrive', title: 'Greet each child at the gate' }],
  improvementReasons: ['The gate opens earlier now'], ...(categoryIds ? { categoryIds } : {}),
});
const filedUnder = async (revisionId: string) =>
  (await db.select().from(sopTemplateRevisions).where(eq(sopTemplateRevisions.id, revisionId)))[0].categoryIdsJson;

/** A staff member with their own login, in `positionId` (null = no position). */
async function person(key: 'nopos' | 'newpos', positionId: string | null) {
  const teacherId = `t-${key}`;
  await db.insert(teachers).values(nbTeacherRow({ ...NB.anna, teacherId, name: `Staff ${key}`, position: positionId }));
  const [anna] = await db.select().from(users).where(eq(users.id, NB.anna.userId));
  await db.insert(users).values({ ...anna, id: `u-${key}`, email: `${key}@kindertech.test`, name: `Staff ${key}`, teacherId });
  await db.insert(userAuthRoles).values({ id: `uar-${key}`, userId: `u-${key}`, authRoleId: 'builtin:TEACHER', createdAt: NOW });
  as[key] = await signIn(server.base, `${key}@kindertech.test`, NB_PASSWORD);
}

beforeAll(async () => {
  await resetTables(sopCategories, sopCategoryPositions, sopTemplates, sopTemplateCategories, sopSteps, sopObservations, sopFavorites,
    sopTemplateRevisions, storedImages, notifications, notificationMutes,
    userAuthRoles, users, teachers, positions, departments, authRoleViews, authRoleModules, authRoles);
  const rows = await nbRows();
  await db.insert(departments).values(rows.departments);
  await db.insert(positions).values(rows.positions);
  await db.insert(teachers).values(rows.teachers);
  await db.insert(users).values(rows.users);
  await db.insert(userAuthRoles).values(rows.userAuthRoles);
  await db.insert(authRoles).values(rows.authRoles);
  await db.insert(authRoleModules).values(rows.authRoleModules);
  await db.insert(authRoleViews).values(rows.authRoleViews);
  server = await startLiveServer();
  for (const who of ['anna', 'bo', 'ben', 'hana', 'sam', 'admin'] as const) as[who] = await signIn(server.base, NB[who].email, NB_PASSWORD);
  await person('nopos', null);
  // A position added after the categories were set up.
  await db.insert(positions).values({ positionId: 'P-NEW', departmentId: 'ACADEMIC', name: 'Music teacher', createdAt: NOW, updatedAt: NOW });
  await person('newpos', 'P-NEW');
}, 120_000);
beforeEach(async () => {
  link = 0;
  await resetTables(sopCategories, sopCategoryPositions, sopTemplates, sopTemplateCategories, sopSteps, sopObservations, sopFavorites,
    sopTemplateRevisions, storedImages, notifications);
  await seedGuides();
});
afterAll(async () => {
  await server?.close();
  await pool.end();
});

describe('How-to guides by position — what each person finds (ADR 0076)', () => {
  it('shows a Teacher only the guides open to their position, each with only its open categories — a guide in one open and one closed category shows the open one alone (AC-GUIDE-2, 3)', async () => {
    expect(await libraryOf('anna')).toEqual([
      ['g-free', []], ['g-mixed', ['c-room']], ['g-all', ['c-all']], ['g-gone', []],
    ]);
    expect(await libraryOf('hana')).toEqual([
      ['g-free', []], ['g-mixed', ['c-office']], ['g-office', ['c-office']], ['g-all', ['c-all']], ['g-gone', []],
    ]);
    // Opening it says the same.
    expect((await as.anna.call('GET', '/api/sop-templates/g-mixed')).body).toMatchObject({ id: 'g-mixed', trainingOnly: false, categories: [{ id: 'c-room', name: 'Classroom' }] });
  });

  it('hides a category saved with no positions, and its guides, from every staff member — a guide manager and an admin see every guide and category (AC-GUIDE-1, 17)', async () => {
    for (const who of ['anna', 'hana', 'nopos', 'newpos'] as const) expect(await guideIdsOf(who), who).not.toContain('g-closed');
    const everything = [
      ['g-free', []], ['g-mixed', ['c-room', 'c-office']], ['g-office', ['c-office']], ['g-all', ['c-all']], ['g-closed', ['c-closed']], ['g-gone', []],
    ];
    expect(await libraryOf('sam')).toEqual(everything);
    expect(await libraryOf('admin')).toEqual(everything);
  });

  it('shows someone with no position only the guides with no category — not even an All positions one (AC-GUIDE-5; BR-GUIDE-20)', async () => {
    expect(await guideIdsOf('nopos')).toEqual(['g-free', 'g-gone']);
    expect(((await as.nopos.call('GET', '/api/sop-categories')).body as any[])).toEqual([]);
  });

  it('opens an All positions category to a position added after it was set — and nothing else beyond guides with no category (AC-GUIDE-16, 21)', async () => {
    expect(await libraryOf('newpos')).toEqual([['g-free', []], ['g-all', ['c-all']], ['g-gone', []]]);
  });

  it('treats a guide whose only category was deleted as one with no category: everyone sees it', async () => {
    for (const who of ['anna', 'nopos', 'newpos'] as const) expect(await guideIdsOf(who), who).toContain('g-gone');
  });

  it('gives staff only the categories open to them, never which positions see them — a guide manager gets every category with All positions and its positions (BR-GUIDE-9)', async () => {
    const staff = (await as.anna.call('GET', '/api/sop-categories')).body as any[];
    expect(staff.map(c => c.id)).toEqual(['c-room', 'c-all']);
    for (const c of staff) {
      expect(c).not.toHaveProperty('allPositions');
      expect(c).not.toHaveProperty('positionIds');
    }
    const manager = (await as.sam.call('GET', '/api/sop-categories')).body as any[];
    expect(manager.map(c => [c.id, c.allPositions, c.positionIds])).toEqual([
      ['c-room', false, [ACAD]], ['c-office', false, [MGMT]], ['c-all', true, []], ['c-closed', false, []],
    ]);
    // Who sees which category is the guide managers' to read only.
    expect((await as.anna.call('GET', '/api/sop-categories/positions')).status).toBe(403);
  });

  it('follows a staff member moved to another position the next time they open Guides (AC-GUIDE-15)', async () => {
    await db.update(teachers).set({ positionId: MGMT }).where(eq(teachers.id, NB.bo.teacherId));
    try {
      expect(await guideIdsOf('bo')).toEqual(['g-free', 'g-mixed', 'g-office', 'g-all', 'g-gone']);
    } finally {
      await db.update(teachers).set({ positionId: ACAD }).where(eq(teachers.id, NB.bo.teacherId));
    }
    expect(await guideIdsOf('bo')).toEqual(['g-free', 'g-mixed', 'g-all', 'g-gone']);
  });
});

describe('How-to guides by position — a hidden guide is not found (ADR 0076)', () => {
  it('answers a hidden guide, its steps and its poster as not found — the same as a guide that doesn’t exist — while someone who may see it gets all three (AC-GUIDE-6, 7)', async () => {
    const missing = await as.anna.call('GET', '/api/sop-templates/no-such-guide');
    expect(missing).toMatchObject({ status: 404, body: { message: 'How-To Guide not found' } });
    expect(await as.anna.call('GET', '/api/sop-templates/g-office')).toMatchObject({ status: 404, body: missing.body });
    expect(await as.anna.call('GET', '/api/sop-steps?sopTemplateId=g-office')).toMatchObject({ status: 404, body: { message: 'How-To Guide not found' } });
    const refused = await poster('anna', 'g-office');
    expect(refused.status).toBe(404);
    expect(await refused.json()).toEqual({ message: 'Poster not found' });

    expect((await as.hana.call('GET', '/api/sop-templates/g-office')).status).toBe(200);
    expect(((await as.hana.call('GET', '/api/sop-steps?sopTemplateId=g-office')).body as any[]).map(s => s.title)).toEqual(['Count the notes twice']);
    const shown = await poster('hana', 'g-office');
    expect(shown.status).toBe(200);
    expect(Buffer.from(await shown.arrayBuffer()).toString()).toBe('png-bytes');
  });

  it('won’t star a hidden guide, and leaves a starred guide out of Favourites while its category is closed — back when it opens again (AC-GUIDE-10)', async () => {
    expect((await as.anna.call('PUT', '/api/sop-favorites/g-office')).status).toBe(404);
    expect((await as.hana.call('PUT', '/api/sop-favorites/g-office')).status).toBeLessThan(300);
    expect((await as.hana.call('GET', '/api/sop-favorites')).body).toEqual(['g-office']);
    await db.delete(sopCategoryPositions).where(eq(sopCategoryPositions.categoryId, 'c-office'));
    expect((await as.hana.call('GET', '/api/sop-favorites')).body).toEqual([]);
    await db.insert(sopCategoryPositions).values(openTo('c-office', MGMT!));
    expect((await as.hana.call('GET', '/api/sop-favorites')).body).toEqual(['g-office']);
  });
});

describe('How-to guides by position — training opens a hidden guide, and only that (ADR 0076)', () => {
  beforeEach(async () => {
    // Anna is learning the petty-cash guide, with Ben training her; Bo isn't.
    await db.insert(sopObservations).values({
      id: 'obs-1', teacherId: NB.anna.teacherId, trainerId: NB.ben.teacherId, sopTemplateId: 'g-office', status: 'CERTIFIED',
      createdAt: NOW, updatedAt: NOW,
    });
  });

  it('opens it in full to the trainee and the trainer — marked training only, with no category — even once certified; not to a colleague in the same position (AC-GUIDE-8)', async () => {
    for (const who of ['anna', 'ben'] as const) {
      expect((await as[who].call('GET', '/api/sop-templates/g-office')).body, who).toMatchObject({ id: 'g-office', trainingOnly: true, categories: [], stepCount: 1 });
      expect(((await as[who].call('GET', '/api/sop-steps?sopTemplateId=g-office')).body as any[]).length, who).toBe(1);
      expect((await poster(who, 'g-office')).status, who).toBe(200);
    }
    expect((await as.bo.call('GET', '/api/sop-templates/g-office')).status).toBe(404);
    expect((await poster('bo', 'g-office')).status).toBe(404);
  });

  it('keeps it out of the trainee’s library and won’t let them star it (AC-GUIDE-9)', async () => {
    expect(await guideIdsOf('anna')).not.toContain('g-office');
    expect((await as.anna.call('PUT', '/api/sop-favorites/g-office')).status).toBe(404);
    expect(await db.select().from(sopFavorites)).toEqual([]);
  });

  it('refuses a suggestion on it from the trainee or the trainer as not found — the same as for a missing or deleted guide — while someone who sees it may suggest (AC-GUIDE-25; BR-GUIDE-16)', async () => {
    await db.insert(sopTemplates).values(guide('g-deleted', 'Old guide', 9, { deletedAt: NOW }));
    for (const [who, id] of [['anna', 'g-office'], ['ben', 'g-office'], ['bo', 'g-office'], ['anna', 'g-deleted'], ['anna', 'no-such-guide']] as const) {
      expect(await as[who].call('POST', '/api/sop-revisions', suggestion(id)), `${who} ${id}`)
        .toMatchObject({ status: 404, body: { message: 'How-To Guide not found' } });
    }
    expect(await db.select().from(sopTemplateRevisions)).toEqual([]);
    expect((await as.hana.call('POST', '/api/sop-revisions', suggestion('g-office'))).status).toBe(200);
  });
});

describe('How-to guides by position — suggestions keep the categories the suggester can’t see (ADR 0076)', () => {
  it('files a suggestion under the categories picked plus the guide’s closed ones, refuses a closed category it isn’t in, and keeps them when resubmitted (AC-GUIDE-11, 12; BR-GUIDE-15)', async () => {
    const sent = await as.anna.call('POST', '/api/sop-revisions', suggestion('g-mixed', ['c-room']));
    expect(sent.status).toBe(200);
    expect(await filedUnder(sent.body.id)).toEqual(['c-room', 'c-office']);

    // A closed category the guide isn't in can't be picked.
    const picked = await as.anna.call('POST', '/api/sop-revisions', suggestion('g-mixed', ['c-room', 'c-closed']));
    expect(picked).toMatchObject({ status: 400, body: { message: 'That category isn’t available — pick again.' } });

    // Sent back for changes, she takes Classroom off and resubmits: Office stays on it, unseen.
    await db.update(sopTemplateRevisions).set({ status: 'CHANGES_REQUESTED' }).where(eq(sopTemplateRevisions.id, sent.body.id));
    const { sopTemplateId: _id, ...again } = suggestion('g-mixed', []);
    expect((await as.anna.call('POST', `/api/sop-revisions/${sent.body.id}/resubmit`, again)).status).toBe(200);
    expect(await filedUnder(sent.body.id)).toEqual(['c-office']);
  });

  it('lets a guide manager file a suggestion under any category, removing ones the guide had', async () => {
    const sent = await as.sam.call('POST', '/api/sop-revisions', suggestion('g-mixed', ['c-closed']));
    expect(sent.status).toBe(200);
    expect(await filedUnder(sent.body.id)).toEqual(['c-closed']);
  });
});
