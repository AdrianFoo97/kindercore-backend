import { describe, it, expect, beforeEach, afterAll } from 'vitest';
import { and, eq, isNull } from 'drizzle-orm';
import { db, pool } from '../../db/client.js';
import {
  notifications, users, sopTemplates, sopSteps, sopTemplateRevisions, sopCategories, sopTemplateCategories,
} from '../../db/schema.js';
import { approveRevision, createRevision, rejectRevision, resubmitRevision, returnRevision, startTrial, submitDraft, updateRevision } from '../../controllers/sop-revisions.controller.js';
import { createTemplate, updateTemplate } from '../../controllers/sop-templates.controller.js';
import { resetTables } from './testDb.js';
import { reqWith, res } from './http.js';

// Operation → Improvement Inbox: staff propose changes to a how-to guide;
// approving one rewrites the live guide everyone follows. Real handlers,
// real (test) DB.

const NOW = new Date('2026-01-01T00:00:00Z');
const REVIEWER = { id: 'u-reviewer', email: 'reviewer@kindertech.test', role: 'ADMIN', teacherId: null };

const revision = (id: string, o: Partial<typeof sopTemplateRevisions.$inferInsert> = {}): typeof sopTemplateRevisions.$inferInsert => ({
  id, title: 'Morning drop-off v2', goal: 'Safe, calm arrivals', status: 'PENDING',
  stepsJson: [
    { section: 'Arrival', title: 'Greet the parent by name' },
    { section: 'Arrival', title: 'Temperature check' },
    { section: 'Handover', title: 'Sign the attendance sheet' },
  ],
  proposedByUserId: 'u-teacher', proposedByName: 'Tina', createdAt: NOW, updatedAt: NOW, ...o,
});

beforeEach(async () => {
  await resetTables(sopTemplateCategories, sopCategories, sopSteps, sopTemplateRevisions, sopTemplates, users);
  await db.insert(users).values({ id: REVIEWER.id, email: REVIEWER.email, name: 'Rina Reviewer', passwordHash: 'x', role: 'ADMIN', activated: true, createdAt: NOW, updatedAt: NOW });
  await db.insert(sopTemplates).values({ id: 'sop-1', title: 'Morning drop-off', currentVersion: 3, createdAt: NOW, updatedAt: NOW });
  await db.insert(sopSteps).values([
    { id: 'old-1', sopTemplateId: 'sop-1', section: 'Main', title: 'Old step A', createdAt: NOW, updatedAt: NOW },
    { id: 'old-2', sopTemplateId: 'sop-1', section: 'Main', title: 'Old step B', createdAt: NOW, updatedAt: NOW },
  ]);
  await db.insert(sopCategories).values({ id: 'cat-safety', name: 'Safety', color: '#dc2626', createdAt: NOW, updatedAt: NOW });
});
afterAll(async () => {
  await pool.end();
});

const approve = async (id: string) => { const r = res(); await approveRevision(reqWith({ user: REVIEWER, params: { id } }), r); return r; };
const reject = async (id: string, reviewNote?: string) => { const r = res(); await rejectRevision(reqWith({ user: REVIEWER, params: { id }, body: { reviewNote } }), r); return r; };
const liveSteps = (templateId: string) => db.select().from(sopSteps)
  .where(and(eq(sopSteps.sopTemplateId, templateId), isNull(sopSteps.deletedAt))).orderBy(sopSteps.displayOrder);

describe('Operation — approving guide improvements', () => {
  it('replaces a guide\'s steps with the approved ones, in order', async () => {
    await db.insert(sopTemplateRevisions).values(revision('rev-1', { sopTemplateId: 'sop-1', status: 'TRIAL' }));
    await approve('rev-1');
    expect((await liveSteps('sop-1')).map(s => s.title)).toEqual(['Greet the parent by name', 'Temperature check', 'Sign the attendance sheet']);
  });

  it('refuses to approve a suggestion for a guide deleted since — “How-To Guide not found”, nothing changed', async () => {
    await db.insert(sopTemplateRevisions).values(revision('rev-1', { sopTemplateId: 'sop-1', status: 'TRIAL' }));
    await db.update(sopTemplates).set({ deletedAt: NOW }).where(eq(sopTemplates.id, 'sop-1'));
    const r = await approve('rev-1');
    expect(r.statusCode).toBe(404);
    expect(r.body.message).toBe('How-To Guide not found');
    expect((await db.select().from(sopTemplateRevisions).where(eq(sopTemplateRevisions.id, 'rev-1')))[0].status).toBe('TRIAL');
    const [guide] = await db.select().from(sopTemplates).where(eq(sopTemplates.id, 'sop-1'));
    expect(guide.currentVersion).toBe(3);
    expect((await db.select().from(sopSteps).where(eq(sopSteps.sopTemplateId, 'sop-1'))).map(x => x.title)).toEqual(['Old step A', 'Old step B']);
  });

  it('bumps the guide\'s version and updates its title', async () => {
    await db.insert(sopTemplateRevisions).values(revision('rev-1', { sopTemplateId: 'sop-1', status: 'TRIAL' }));
    const r = await approve('rev-1');
    const [tpl] = await db.select().from(sopTemplates).where(eq(sopTemplates.id, 'sop-1'));
    expect(tpl).toMatchObject({ currentVersion: 4, title: 'Morning drop-off v2' });
    expect(r.body).toMatchObject({ status: 'APPROVED', versionNumber: 4 });
  });

  it('keeps the old steps (hidden) so past observation results still make sense', async () => {
    await db.insert(sopTemplateRevisions).values(revision('rev-1', { sopTemplateId: 'sop-1', status: 'TRIAL' }));
    await approve('rev-1');
    const old = await db.select().from(sopSteps).where(eq(sopSteps.id, 'old-1'));
    expect(old).toHaveLength(1);
    expect(old[0].deletedAt).not.toBeNull();
  });

  it('creates a brand-new guide at version 1 when the proposal is for a new one', async () => {
    await db.insert(sopTemplateRevisions).values(revision('rev-new', { sopTemplateId: null, title: 'Fire drill', status: 'TRIAL' }));
    const r = await approve('rev-new');
    const newId = r.body.sopTemplateId as string;
    const [tpl] = await db.select().from(sopTemplates).where(eq(sopTemplates.id, newId));
    expect(tpl).toMatchObject({ title: 'Fire drill', currentVersion: 1 });
    expect(await liveSteps(newId)).toHaveLength(3);
  });

  it('records who approved it and when', async () => {
    await db.insert(sopTemplateRevisions).values(revision('rev-1', { sopTemplateId: 'sop-1', status: 'TRIAL' }));
    const r = await approve('rev-1');
    expect(r.body.reviewedByName).toBe('Rina Reviewer');
    expect(r.body.reviewedAt).toBeTruthy();
  });

  it('applies the proposed categories to the guide', async () => {
    await db.insert(sopTemplateRevisions).values(revision('rev-1', { sopTemplateId: 'sop-1', status: 'TRIAL', categoryIdsJson: ['cat-safety', 'cat-safety'] }));
    await approve('rev-1');
    const cats = await db.select().from(sopTemplateCategories).where(eq(sopTemplateCategories.sopTemplateId, 'sop-1'));
    expect(cats.map(c => c.categoryId)).toEqual(['cat-safety']); // de-duplicated
  });

  it('cannot approve the same proposal twice', async () => {
    await db.insert(sopTemplateRevisions).values(revision('rev-1', { sopTemplateId: 'sop-1', status: 'TRIAL' }));
    await approve('rev-1');
    expect((await approve('rev-1')).statusCode).toBe(409);
    const [tpl] = await db.select().from(sopTemplates).where(eq(sopTemplates.id, 'sop-1'));
    expect(tpl.currentVersion).toBe(4); // not bumped again
  });

  it('lets a reviewer publish their own draft directly', async () => {
    await db.insert(sopTemplateRevisions).values(revision('rev-draft', { sopTemplateId: 'sop-1', status: 'DRAFT' }));
    expect((await approve('rev-draft')).body.status).toBe('APPROVED');
  });
});

describe('Operation — rejecting guide improvements', () => {
  it('leaves the live guide untouched and keeps the reviewer\'s note', async () => {
    await db.insert(sopTemplateRevisions).values(revision('rev-1', { sopTemplateId: 'sop-1', status: 'TRIAL' }));
    const r = await reject('rev-1', 'Temperature checks are covered by the nurse');
    expect(r.body).toMatchObject({ status: 'REJECTED', reviewNote: 'Temperature checks are covered by the nurse' });
    expect((await liveSteps('sop-1')).map(s => s.title)).toEqual(['Old step A', 'Old step B']);
  });

  it('cannot reject a proposal that was already approved', async () => {
    await db.insert(sopTemplateRevisions).values(revision('rev-1', { sopTemplateId: 'sop-1', status: 'TRIAL' }));
    await approve('rev-1');
    expect((await reject('rev-1')).statusCode).toBe(409);
  });
});

describe('Operation — suggesting an improvement starts with why', () => {
  const TEACHER = { id: 'u-teacher', email: 'tina@kindertech.test', role: 'USER', teacherId: null };
  const suggestion = (o: Record<string, unknown> = {}) => ({
    sopTemplateId: 'sop-1', title: 'Morning drop-off', goal: 'Safe, calm arrivals',
    steps: [{ section: 'Arrival', title: 'Greet the parent by name' }], ...o,
  });
  const propose = async (user: typeof TEACHER, body: Record<string, unknown>) => {
    const r = res();
    await createRevision(reqWith({ user, body }), r);
    return r;
  };
  beforeEach(async () => {
    await db.insert(users).values({ id: TEACHER.id, email: TEACHER.email, name: 'Tina Teacher', passwordHash: 'x', role: 'USER', activated: true, createdAt: NOW, updatedAt: NOW });
  });

  it('asks a teacher to say why before suggesting changes to an existing guide', async () => {
    expect((await propose(TEACHER, suggestion())).statusCode).toBe(400);
    expect((await propose(TEACHER, suggestion({ improvementReasons: ['  ', ''] }))).body.message).toMatch(/why this guide needs improving/);
    expect(await db.select().from(sopTemplateRevisions)).toHaveLength(0);
  });

  it('keeps the teacher\'s reasons with the suggestion, tidied, for the reviewer to read', async () => {
    const r = await propose(TEACHER, suggestion({ improvementReasons: ['  Step 3 is out of date ', '', 'Parents  now sign in on the tablet'] }));
    expect(r.statusCode).toBe(200);
    expect(r.body.improvementReasonsJson).toEqual(['Step 3 is out of date', 'Parents now sign in on the tablet']);
    expect(r.body.status).toBe('PENDING');
  });

  it('does not ask a supervisor editing directly, or someone suggesting a brand-new guide', async () => {
    expect((await propose(REVIEWER, suggestion())).statusCode).toBe(200);
    const fresh = await propose(TEACHER, suggestion({ sopTemplateId: null, title: 'Fire drill' }));
    expect(fresh.statusCode).toBe(200);
    expect(fresh.body.improvementReasonsJson).toBeNull();
  });
});

describe('Operation — a guide’s video link must be an https link', () => {
  // A link that runs code (javascript:, data:) would run in the reader’s browser when they open the guide’s video;
  // the browser draws only https links, so an http or ftp one would be saved and never shown (validators/webLink.ts).
  const TEACHER = { id: 'u-teacher', email: 'tina@kindertech.test', role: 'USER', teacherId: null };
  const BAD = ['javascript:alert(1)', 'data:text/html,<script>alert(1)</script>', 'ftp://files.example.com/drop-off.mp4', 'http://example.com/drop-off'];
  const STEPS = [{ section: 'Main', title: 'Walk to the assembly point' }];
  const said = (r: ReturnType<typeof res>) => ((r.body.errors ?? []) as { message: string }[]).map(e => e.message);
  beforeEach(async () => {
    await db.insert(users).values({ id: TEACHER.id, email: TEACHER.email, name: 'Tina Teacher', passwordHash: 'x', role: 'USER', activated: true, createdAt: NOW, updatedAt: NOW });
  });

  it('refuses a suggestion whose video link isn’t an https link — javascript:, data:, ftp: or http: — and saves nothing; an https one is kept, spaces trimmed', async () => {
    for (const videoUrl of BAD) {
      const r = res();
      await createRevision(reqWith({ user: TEACHER, body: { sopTemplateId: null, title: 'Fire drill', steps: STEPS, videoUrl } }), r);
      expect(r.statusCode, videoUrl).toBe(400);
      expect(said(r), videoUrl).toContain('Use a link that starts with https://');
    }
    expect(await db.select().from(sopTemplateRevisions)).toHaveLength(0);
    const ok = res();
    await createRevision(reqWith({ user: TEACHER, body: { sopTemplateId: null, title: 'Fire drill', steps: STEPS, videoUrl: '  https://youtu.be/abc  ' } }), ok);
    expect(ok.statusCode).toBe(200);
    expect(ok.body.videoUrl).toBe('https://youtu.be/abc');
  });

  it('refuses a new guide saved directly with an http video link, saving nothing; the same guide with an https link is made', async () => {
    const made = res();
    await createTemplate(reqWith({ user: REVIEWER, body: { title: 'Fire drill', videoUrl: 'http://youtu.be/drill' } }), made);
    expect(made.statusCode).toBe(400);
    expect(said(made)).toContain('Use a link that starts with https://');
    expect(await db.select().from(sopTemplates).where(eq(sopTemplates.title, 'Fire drill'))).toHaveLength(0);
    const ok = res();
    await createTemplate(reqWith({ user: REVIEWER, body: { title: 'Fire drill', videoUrl: ' https://youtu.be/drill ' } }), ok);
    expect(ok.statusCode).toBe(200);
    expect(ok.body.videoUrl).toBe('https://youtu.be/drill');
  });

  it('refuses the same on a reviewer’s edit of a suggestion and on a guide saved directly, leaving the saved link as it was', async () => {
    await db.insert(sopTemplateRevisions).values(revision('rev-1', { sopTemplateId: 'sop-1', videoUrl: 'https://youtu.be/old' }));
    const edit = res();
    await updateRevision(reqWith({ user: REVIEWER, params: { id: 'rev-1' }, body: { title: 'Morning drop-off v2', steps: STEPS, videoUrl: 'javascript:alert(1)' } }), edit);
    expect(edit.statusCode).toBe(400);
    const [rev] = await db.select().from(sopTemplateRevisions).where(eq(sopTemplateRevisions.id, 'rev-1'));
    expect(rev.videoUrl).toBe('https://youtu.be/old');

    const made = res();
    await createTemplate(reqWith({ user: REVIEWER, body: { title: 'Fire drill', videoUrl: 'javascript:alert(1)' } }), made);
    expect(made.statusCode).toBe(400);
    expect(await db.select().from(sopTemplates).where(eq(sopTemplates.title, 'Fire drill'))).toHaveLength(0);

    const changed = res();
    await updateTemplate(reqWith({ user: REVIEWER, params: { id: 'sop-1' }, body: { videoUrl: 'data:text/html,hi' } }), changed);
    expect(changed.statusCode).toBe(400);
    const [tpl] = await db.select().from(sopTemplates).where(eq(sopTemplates.id, 'sop-1'));
    expect(tpl.videoUrl).toBeNull();
  });
});

describe('Operation — a guide’s old http video link, saved before the https rule (guideVideo.logic)', () => {
  // The link already stored on the guide or suggestion may be sent back unchanged — improving a guide carries it along —
  // but a new or changed link must be https. A refusal names the field, as a validation error does.
  const OLD = 'http://youtu.be/old-drop-off';
  const TEACHER = { id: 'u-teacher', email: 'tina@kindertech.test', role: 'USER', teacherId: null };
  const STEPS = [{ section: 'Main', title: 'Walk to the assembly point' }];
  const errorsOf = (r: ReturnType<typeof res>) => (r.body.errors ?? []) as { path: string[]; message: string }[];
  const refusedAsVideo = (r: ReturnType<typeof res>) => {
    expect(r.statusCode).toBe(400);
    expect(errorsOf(r)[0]).toEqual({ path: ['videoUrl'], message: 'Use a link that starts with https://' });
  };
  const guide = async () => (await db.select().from(sopTemplates).where(eq(sopTemplates.id, 'sop-1')))[0];
  const rev = async (id: string) => (await db.select().from(sopTemplateRevisions).where(eq(sopTemplateRevisions.id, id)))[0];
  beforeEach(async () => {
    await db.update(sopTemplates).set({ videoUrl: OLD }).where(eq(sopTemplates.id, 'sop-1'));
    await db.insert(users).values({ id: TEACHER.id, email: TEACHER.email, name: 'Tina Teacher', passwordHash: 'x', role: 'USER', activated: true, createdAt: NOW, updatedAt: NOW });
  });

  it('takes an improvement that carries the guide’s old http link unchanged (spaces around it too), and refuses one that changes it to another http link, saving nothing', async () => {
    const ok = res();
    await createRevision(reqWith({ user: REVIEWER, body: { sopTemplateId: 'sop-1', title: 'Morning drop-off', steps: STEPS, videoUrl: ` ${OLD} ` } }), ok);
    expect(ok.statusCode).toBe(200);
    expect(ok.body.videoUrl).toBe(OLD);
    await resetTables(sopTemplateRevisions);
    const changed = res();
    await createRevision(reqWith({ user: REVIEWER, body: { sopTemplateId: 'sop-1', title: 'Morning drop-off', steps: STEPS, videoUrl: 'http://youtu.be/other' } }), changed);
    refusedAsVideo(changed);
    expect(await db.select().from(sopTemplateRevisions)).toHaveLength(0);
    // A brand-new guide has no old link: an http one is refused.
    const fresh = res();
    await createRevision(reqWith({ user: REVIEWER, body: { sopTemplateId: null, title: 'Fire drill', steps: STEPS, videoUrl: OLD } }), fresh);
    refusedAsVideo(fresh);
  });

  it('lets a reviewer’s edit and the proposer’s resend keep the suggestion’s http link, and refuses another http link on both, leaving it as it was', async () => {
    await db.insert(sopTemplateRevisions).values([
      revision('rev-edit', { sopTemplateId: 'sop-1', videoUrl: OLD }),
      revision('rev-back', { sopTemplateId: 'sop-1', videoUrl: OLD, status: 'CHANGES_REQUESTED', reviewNote: 'Add a step' }),
    ]);
    const kept = res();
    await updateRevision(reqWith({ user: REVIEWER, params: { id: 'rev-edit' }, body: { title: 'Morning drop-off v2', steps: STEPS, videoUrl: OLD } }), kept);
    expect(kept.statusCode).toBe(200);
    const other = res();
    await updateRevision(reqWith({ user: REVIEWER, params: { id: 'rev-edit' }, body: { title: 'Changed title', steps: STEPS, videoUrl: 'http://youtu.be/other' } }), other);
    refusedAsVideo(other);
    expect(await rev('rev-edit')).toMatchObject({ videoUrl: OLD, title: 'Morning drop-off v2' });

    const resent = res();
    await resubmitRevision(reqWith({ user: TEACHER, params: { id: 'rev-back' }, body: { title: 'Morning drop-off v3', steps: STEPS, videoUrl: OLD, improvementReasons: ['Parents sign in now'] } }), resent);
    expect(resent.statusCode).toBe(200);
    await db.update(sopTemplateRevisions).set({ status: 'CHANGES_REQUESTED' }).where(eq(sopTemplateRevisions.id, 'rev-back'));
    const resentOther = res();
    await resubmitRevision(reqWith({ user: TEACHER, params: { id: 'rev-back' }, body: { title: 'Morning drop-off v4', steps: STEPS, videoUrl: 'http://youtu.be/other', improvementReasons: ['Parents sign in now'] } }), resentOther);
    refusedAsVideo(resentOther);
    expect(await rev('rev-back')).toMatchObject({ videoUrl: OLD, status: 'CHANGES_REQUESTED' });
  });

  it('lets a supervisor’s own draft of a new guide, resumed, save and publish with its old http link unchanged — the same draft sent as a new suggestion is refused', async () => {
    await db.insert(sopTemplateRevisions).values(revision('rev-draft', {
      sopTemplateId: null, title: 'Fire drill', videoUrl: OLD, status: 'DRAFT', proposedByUserId: REVIEWER.id, proposedByName: 'Rina Reviewer',
    }));
    // Save Draft / Publish Now on a resumed draft send PATCH /revisions/:id — judged against the draft's own link.
    const saved = res();
    await updateRevision(reqWith({ user: REVIEWER, params: { id: 'rev-draft' }, body: { title: 'Fire drill', steps: STEPS, videoUrl: OLD } }), saved);
    expect(saved.statusCode).toBe(200);
    expect(await rev('rev-draft')).toMatchObject({ videoUrl: OLD, status: 'DRAFT' });
    const published = await approve('rev-draft');
    expect(published.statusCode).toBe(200);
    const [made] = await db.select().from(sopTemplates).where(and(eq(sopTemplates.title, 'Fire drill'), isNull(sopTemplates.deletedAt)));
    expect(made).toMatchObject({ videoUrl: OLD });

    // Sent as a new suggestion instead (POST /revisions, no guide), there is no stored link to keep: refused, nothing saved.
    const before = (await db.select().from(sopTemplateRevisions)).length;
    const asNew = res();
    await createRevision(reqWith({ user: REVIEWER, body: { sopTemplateId: null, title: 'Fire drill', steps: STEPS, videoUrl: OLD } }), asNew);
    refusedAsVideo(asNew);
    expect(await db.select().from(sopTemplateRevisions)).toHaveLength(before);
  });

  it('sends my own resumed draft of an edit for review as that same draft — keeping its guide and its old http link — and refuses another http link, leaving it a draft', async () => {
    await db.insert(sopTemplateRevisions).values(revision('rev-draft', {
      sopTemplateId: 'sop-1', videoUrl: OLD, status: 'DRAFT', proposedByUserId: REVIEWER.id, proposedByName: 'Rina Reviewer',
    }));
    const other = res();
    await submitDraft(reqWith({ user: REVIEWER, params: { id: 'rev-draft' }, body: { title: 'Changed', steps: STEPS, videoUrl: 'http://youtu.be/other' } }), other);
    refusedAsVideo(other);
    expect(await rev('rev-draft')).toMatchObject({ status: 'DRAFT', videoUrl: OLD, title: 'Morning drop-off v2' });

    const sent = res();
    await submitDraft(reqWith({ user: REVIEWER, params: { id: 'rev-draft' }, body: { title: 'Morning drop-off v3', steps: STEPS, videoUrl: OLD } }), sent);
    expect(sent.statusCode).toBe(200);
    expect(sent.body).toMatchObject({ id: 'rev-draft', status: 'PENDING', sopTemplateId: 'sop-1', videoUrl: OLD, title: 'Morning drop-off v3' });
    expect(await db.select().from(sopTemplateRevisions)).toHaveLength(1);
  });

  it('on a guide saved directly: keeps the old http link sent back unchanged, refuses another http one, leaves it alone with no videoUrl, and clears it with an empty one', async () => {
    const same = res();
    await updateTemplate(reqWith({ user: REVIEWER, params: { id: 'sop-1' }, body: { title: 'Morning drop-off (new)', videoUrl: OLD } }), same);
    expect(same.statusCode).toBe(200);
    expect(await guide()).toMatchObject({ title: 'Morning drop-off (new)', videoUrl: OLD });

    const other = res();
    await updateTemplate(reqWith({ user: REVIEWER, params: { id: 'sop-1' }, body: { title: 'Not saved', videoUrl: 'http://youtu.be/other' } }), other);
    refusedAsVideo(other);
    expect(await guide()).toMatchObject({ title: 'Morning drop-off (new)', videoUrl: OLD });

    const noVideo = res();
    await updateTemplate(reqWith({ user: REVIEWER, params: { id: 'sop-1' }, body: { title: 'Renamed only' } }), noVideo);
    expect(noVideo.statusCode).toBe(200);
    expect(await guide()).toMatchObject({ title: 'Renamed only', videoUrl: OLD });

    const cleared = res();
    await updateTemplate(reqWith({ user: REVIEWER, params: { id: 'sop-1' }, body: { videoUrl: '' } }), cleared);
    expect(cleared.statusCode).toBe(200);
    expect((await guide()).videoUrl).toBeNull();
  });

  it('refuses a video link over 500 characters, even an https one, saving nothing', async () => {
    const long = `https://youtu.be/${'a'.repeat(500)}`;
    const patched = res();
    await updateTemplate(reqWith({ user: REVIEWER, params: { id: 'sop-1' }, body: { videoUrl: long } }), patched);
    expect(patched.statusCode).toBe(400);
    expect((await guide()).videoUrl).toBe(OLD);
    const suggested = res();
    await createRevision(reqWith({ user: REVIEWER, body: { sopTemplateId: 'sop-1', title: 'Morning drop-off', steps: STEPS, videoUrl: long } }), suggested);
    expect(suggested.statusCode).toBe(400);
    expect(await db.select().from(sopTemplateRevisions)).toHaveLength(0);
  });
});

describe('Operation — sending a suggestion back for changes', () => {
  const TEACHER = { id: 'u-teacher', email: 'tina@kindertech.test', role: 'USER', teacherId: null };
  const OTHER = { id: 'u-other', email: 'omar@kindertech.test', role: 'USER', teacherId: null };
  const sendBack = async (id: string, reviewNote: unknown) => { const r = res(); await returnRevision(reqWith({ user: REVIEWER, params: { id }, body: { reviewNote } }), r); return r; };
  const resubmit = async (user: typeof TEACHER, id: string, body: Record<string, unknown>) => { const r = res(); await resubmitRevision(reqWith({ user, params: { id }, body }), r); return r; };
  const changes = (o: Record<string, unknown> = {}) => ({
    title: 'Morning drop-off v3', goal: 'Safe, calm arrivals', improvementReasons: ['Parents now sign in on the tablet'],
    steps: [{ section: 'Arrival', title: 'Greet the parent by name' }, { section: 'Arrival', title: 'Tablet sign-in' }], ...o,
  });
  beforeEach(async () => {
    await db.insert(users).values([
      { id: TEACHER.id, email: TEACHER.email, name: 'Tina Teacher', passwordHash: 'x', role: 'USER', activated: true, createdAt: NOW, updatedAt: NOW },
      { id: OTHER.id, email: OTHER.email, name: 'Omar Other', passwordHash: 'x', role: 'USER', activated: true, createdAt: NOW, updatedAt: NOW },
    ]);
    await db.insert(sopTemplateRevisions).values(revision('rev-1', { sopTemplateId: 'sop-1', improvementReasonsJson: ['Out of date'] }));
  });

  it('returns it to the teacher with the supervisor\'s feedback, leaving the live guide untouched', async () => {
    const r = await sendBack('rev-1', '  Add the tablet sign-in step  ');
    expect(r.body).toMatchObject({ status: 'CHANGES_REQUESTED', reviewNote: 'Add the tablet sign-in step', reviewedByName: 'Rina Reviewer' });
    expect((await liveSteps('sop-1')).map(s => s.title)).toEqual(['Old step A', 'Old step B']);
  });

  it('needs feedback to send it back — the teacher must know what to change', async () => {
    expect((await sendBack('rev-1', '   ')).statusCode).toBe(400);
    expect((await sendBack('rev-1', undefined)).statusCode).toBe(400);
    const [row] = await db.select().from(sopTemplateRevisions).where(eq(sopTemplateRevisions.id, 'rev-1'));
    expect(row.status).toBe('PENDING');
  });

  it('keeps the supervisor\'s comments on individual steps, in order — enough on their own without an overall note', async () => {
    const r = res();
    await returnRevision(reqWith({ user: REVIEWER, params: { id: 'rev-1' }, body: { comments: [
      { section: 'Arrival', stepTitle: 'Temperature check', comment: ' Say which thermometer ' },
      { section: 'Handover', stepTitle: 'Sign the attendance sheet', comment: '   ' },
    ] } }), r);
    expect(r.statusCode).toBe(200);
    expect(r.body).toMatchObject({ status: 'CHANGES_REQUESTED', reviewNote: null });
    expect(r.body.reviewCommentsJson).toEqual([{ section: 'Arrival', stepTitle: 'Temperature check', comment: 'Say which thermometer' }]);
  });

  it('cannot be approved or edited by a reviewer while it is with the teacher', async () => {
    await sendBack('rev-1', 'Add the tablet step');
    expect((await approve('rev-1')).statusCode).toBe(409);
    expect((await sendBack('rev-1', 'Again')).statusCode).toBe(409);
  });

  it('lets the teacher change it and send it back into review, keeping the feedback for the reviewer', async () => {
    await sendBack('rev-1', 'Add the tablet step');
    const r = await resubmit(TEACHER, 'rev-1', changes());
    expect(r.statusCode).toBe(200);
    expect(r.body).toMatchObject({ status: 'PENDING', title: 'Morning drop-off v3', reviewNote: 'Add the tablet step' });
    expect((r.body.stepsJson as { title: string }[]).map(s => s.title)).toEqual(['Greet the parent by name', 'Tablet sign-in']);
    expect(r.body.improvementReasonsJson).toEqual(['Parents now sign in on the tablet']);
  });

  it('won’t send my draft for a guide deleted since — “How-To Guide not found”, and it stays a draft', async () => {
    await db.insert(sopTemplateRevisions).values(revision('rev-draft', { sopTemplateId: 'sop-1', status: 'DRAFT' }));
    await db.update(sopTemplates).set({ deletedAt: NOW }).where(eq(sopTemplates.id, 'sop-1'));
    const r = res();
    await submitDraft(reqWith({ user: TEACHER, params: { id: 'rev-draft' }, body: changes() }), r);
    expect(r.statusCode).toBe(404);
    expect(r.body.message).toBe('How-To Guide not found');
    expect((await db.select().from(sopTemplateRevisions).where(eq(sopTemplateRevisions.id, 'rev-draft')))[0].status).toBe('DRAFT');
  });

  it('won’t send my draft for a guide since hidden from me — the same “How-To Guide not found” as a deleted one, and it stays a draft', async () => {
    // Filed under Safety, a category open to no position: hidden from Tina, who has no staff record (ADR 0076).
    await db.insert(sopTemplateCategories).values({ id: 'stc-hidden', sopTemplateId: 'sop-1', categoryId: 'cat-safety', createdAt: NOW });
    await db.insert(sopTemplateRevisions).values(revision('rev-draft', { sopTemplateId: 'sop-1', status: 'DRAFT' }));
    const before = (await db.select().from(notifications)).length;
    const r = res();
    await submitDraft(reqWith({ user: TEACHER, params: { id: 'rev-draft' }, body: changes() }), r);
    expect([r.statusCode, r.body]).toEqual([404, { message: 'How-To Guide not found' }]);
    expect((await db.select().from(sopTemplateRevisions).where(eq(sopTemplateRevisions.id, 'rev-draft')))[0].status).toBe('DRAFT');
    expect((await db.select().from(notifications)).length - before).toBe(0);
  });

  it('sends my draft once when Submit is pressed twice at the same moment — the other is refused, and reviewers are told once', async () => {
    await db.insert(sopTemplateRevisions).values(revision('rev-draft', { sopTemplateId: null, status: 'DRAFT' }));
    const before = (await db.select().from(notifications)).length;
    const send = async () => { const r = res(); await submitDraft(reqWith({ user: TEACHER, params: { id: 'rev-draft' }, body: changes() }), r); return r.statusCode; };
    expect((await Promise.all([send(), send()])).sort()).toEqual([200, 409]);
    expect(await send()).toBe(409);
    expect((await db.select().from(notifications)).length - before).toBe(1);
  });

  it('only lets the person who sent it resubmit, and only after it was sent back', async () => {
    expect((await resubmit(TEACHER, 'rev-1', changes())).statusCode).toBe(409); // still in review
    await sendBack('rev-1', 'Add the tablet step');
    expect((await resubmit(OTHER, 'rev-1', changes())).statusCode).toBe(404);
    const [row] = await db.select().from(sopTemplateRevisions).where(eq(sopTemplateRevisions.id, 'rev-1'));
    expect(row).toMatchObject({ status: 'CHANGES_REQUESTED', title: 'Morning drop-off v2' });
  });

  it('sends only my own draft for review: someone else’s draft is not found, and one already sent is refused', async () => {
    const submit = async (user: typeof TEACHER, id: string, body: Record<string, unknown>) => { const r = res(); await submitDraft(reqWith({ user, params: { id }, body }), r); return r; };
    await db.insert(sopTemplateRevisions).values(revision('rev-draft', { sopTemplateId: null, status: 'DRAFT' }));
    expect((await submit(OTHER, 'rev-draft', changes())).statusCode).toBe(404);
    expect((await submit(TEACHER, 'rev-1', changes())).statusCode).toBe(409); // in review, not a draft
    expect((await db.select().from(sopTemplateRevisions).where(eq(sopTemplateRevisions.id, 'rev-draft')))[0].status).toBe('DRAFT');
    const r = await submit(TEACHER, 'rev-draft', changes());
    expect(r.statusCode).toBe(200);
    expect(r.body).toMatchObject({ status: 'PENDING', sopTemplateId: null, title: 'Morning drop-off v3' });
  });

  it('still asks the teacher why the guide needs improving when resubmitting', async () => {
    await sendBack('rev-1', 'Add the tablet step');
    const r = await resubmit(TEACHER, 'rev-1', changes({ improvementReasons: [] }));
    expect(r.statusCode).toBe(400);
  });
});

describe('Operation — trying a suggestion in practice before deciding', () => {
  const trial = async (id: string) => { const r = res(); await startTrial(reqWith({ user: REVIEWER, params: { id } }), r); return r; };
  beforeEach(async () => {
    await db.insert(sopTemplateRevisions).values(revision('rev-1', { sopTemplateId: 'sop-1' }));
  });

  it('cannot approve a suggestion that has not been tried out yet', async () => {
    const r = await approve('rev-1');
    expect(r.statusCode).toBe(409);
    expect(r.body.message).toMatch(/Try it out first/);
    expect((await liveSteps('sop-1')).map(s => s.title)).toEqual(['Old step A', 'Old step B']);
  });

  it('puts it on trial, noting who started it and when, without changing the live guide', async () => {
    const r = await trial('rev-1');
    expect(r.body).toMatchObject({ status: 'TRIAL', trialStartedByName: 'Rina Reviewer' });
    expect(r.body.trialStartedAt).toBeTruthy();
    expect((await liveSteps('sop-1')).map(s => s.title)).toEqual(['Old step A', 'Old step B']);
  });

  it('after the trial, can approve it, reject it, or send it back for changes', async () => {
    await trial('rev-1');
    expect((await approve('rev-1')).body.status).toBe('APPROVED');
    await db.insert(sopTemplateRevisions).values(revision('rev-2', { sopTemplateId: 'sop-1', status: 'TRIAL' }));
    expect((await reject('rev-2', 'Took too long at the door')).body.status).toBe('REJECTED');
    await db.insert(sopTemplateRevisions).values(revision('rev-3', { sopTemplateId: 'sop-1', status: 'TRIAL' }));
    const r = res();
    await returnRevision(reqWith({ user: REVIEWER, params: { id: 'rev-3' }, body: { reviewNote: 'Step 2 was confusing in practice' } }), r);
    expect(r.body.status).toBe('CHANGES_REQUESTED');
  });

  it('only puts a suggestion in review on trial', async () => {
    await trial('rev-1');
    expect((await trial('rev-1')).statusCode).toBe(409);
  });
});

// Two decisions at the same moment (sop-revisions.controller approveRevision): the revision is claimed only while it's
// still as it was read, and the guide is locked while its version is raised — so of two approvals of one suggestion, or an
// approval racing the proposer's Submit, exactly one goes through and the other gets a 409. Real handlers called together
// (each gets its own pool connection), a few rounds each, the tables reset between rounds (TESTING.md).
describe('Operation — two decisions on a guide suggestion at the same moment', () => {
  const ROUNDS = 4;
  const guideOf = async (id: string) => (await db.select().from(sopTemplates).where(eq(sopTemplates.id, id)))[0];
  const revOf = async (id: string) => (await db.select().from(sopTemplateRevisions).where(eq(sopTemplateRevisions.id, id)))[0];
  async function freshRound() {
    await resetTables(notifications, sopTemplateCategories, sopSteps, sopTemplateRevisions, sopTemplates);
    await db.insert(sopTemplates).values({ id: 'sop-1', title: 'Morning drop-off', currentVersion: 3, createdAt: NOW, updatedAt: NOW });
    await db.insert(sopSteps).values([
      { id: 'old-1', sopTemplateId: 'sop-1', section: 'Main', title: 'Old step A', createdAt: NOW, updatedAt: NOW },
      { id: 'old-2', sopTemplateId: 'sop-1', section: 'Main', title: 'Old step B', createdAt: NOW, updatedAt: NOW },
    ]);
  }

  it('approves a suggestion once when two reviewers approve it at the same moment — the other gets 409, the version goes up once, its steps once', async () => {
    for (let round = 0; round < ROUNDS; round++) {
      await freshRound();
      await db.insert(sopTemplateRevisions).values(revision('rev-1', { sopTemplateId: 'sop-1', status: 'TRIAL' }));
      const answers = await Promise.all([approve('rev-1'), approve('rev-1')]);
      expect(answers.map(a => a.statusCode).sort(), `round ${round}`).toEqual([200, 409]);
      expect(answers.find(a => a.statusCode === 409)!.body.message).toBe('Revision has already been reviewed');
      expect((await guideOf('sop-1')).currentVersion, `round ${round}`).toBe(4);
      expect((await liveSteps('sop-1')).map(s => s.title), `round ${round}`).toEqual(['Greet the parent by name', 'Temperature check', 'Sign the attendance sheet']);
      expect(await revOf('rev-1'), `round ${round}`).toMatchObject({ status: 'APPROVED', versionNumber: 4 });
    }
  }, 60_000);

  it('makes one new guide when a suggestion for a new guide is approved twice at the same moment', async () => {
    for (let round = 0; round < ROUNDS; round++) {
      await freshRound();
      await db.insert(sopTemplateRevisions).values(revision('rev-new', { sopTemplateId: null, title: 'Fire drill', status: 'TRIAL' }));
      const answers = await Promise.all([approve('rev-new'), approve('rev-new')]);
      expect(answers.map(a => a.statusCode).sort(), `round ${round}`).toEqual([200, 409]);
      const made = await db.select().from(sopTemplates).where(eq(sopTemplates.title, 'Fire drill'));
      expect(made, `round ${round}`).toHaveLength(1);
      expect(await liveSteps(made[0].id), `round ${round}`).toHaveLength(3);
      expect(await revOf('rev-new'), `round ${round}`).toMatchObject({ status: 'APPROVED', sopTemplateId: made[0].id, versionNumber: 1 });
    }
  }, 60_000);

  it('lets either an approval or the proposer’s Submit of their draft win at the same moment, never both — the end state is the winner’s', async () => {
    const STEPS = [{ section: 'Arrival', title: 'Greet the parent by name' }, { section: 'Arrival', title: 'Tablet sign-in' }];
    for (let round = 0; round < ROUNDS; round++) {
      await freshRound();
      await db.insert(sopTemplateRevisions).values(revision('rev-draft', { sopTemplateId: 'sop-1', status: 'DRAFT', proposedByUserId: REVIEWER.id, proposedByName: 'Rina Reviewer' }));
      const submit = async () => { const r = res(); await submitDraft(reqWith({ user: REVIEWER, params: { id: 'rev-draft' }, body: { title: 'Morning drop-off v3', steps: STEPS } }), r); return r; };
      const [approved, sent] = await Promise.all([approve('rev-draft'), submit()]);
      expect([approved.statusCode, sent.statusCode].sort(), `round ${round}`).toEqual([200, 409]);
      const told = (await db.select().from(notifications)).length;
      if (approved.statusCode === 200) {
        expect(sent.body.message).toBe('This draft has already been sent.');
        expect(await revOf('rev-draft')).toMatchObject({ status: 'APPROVED', versionNumber: 4 });
        expect((await guideOf('sop-1')).currentVersion).toBe(4);
        expect((await liveSteps('sop-1')).map(s => s.title)).toEqual(['Greet the parent by name', 'Temperature check', 'Sign the attendance sheet']);
        expect(told, 'no reviewer is told of a draft that was approved').toBe(0);
      } else {
        expect(approved.body.message).toBe('Revision has already been reviewed');
        expect(await revOf('rev-draft')).toMatchObject({ status: 'PENDING', title: 'Morning drop-off v3' });
        expect((await guideOf('sop-1')).currentVersion).toBe(3);
        expect((await liveSteps('sop-1')).map(s => s.title)).toEqual(['Old step A', 'Old step B']);
      }
    }
  }, 60_000);

  it('approves two different suggestions for one guide at the same moment one after the other — versions 4 and 5, never 4 twice', async () => {
    for (let round = 0; round < ROUNDS; round++) {
      await freshRound();
      await db.insert(sopTemplateRevisions).values([
        revision('rev-a', { sopTemplateId: 'sop-1', status: 'TRIAL', title: 'Drop-off A' }),
        revision('rev-b', { sopTemplateId: 'sop-1', status: 'TRIAL', title: 'Drop-off B' }),
      ]);
      const answers = await Promise.all([approve('rev-a'), approve('rev-b')]);
      expect(answers.map(a => a.statusCode), `round ${round}`).toEqual([200, 200]);
      expect((await guideOf('sop-1')).currentVersion, `round ${round}`).toBe(5);
      expect([(await revOf('rev-a')).versionNumber, (await revOf('rev-b')).versionNumber].sort(), `round ${round}`).toEqual([4, 5]);
      expect(await liveSteps('sop-1'), `round ${round}`).toHaveLength(3);
    }
  }, 60_000);
});
