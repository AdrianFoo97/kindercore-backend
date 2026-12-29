import { describe, it, expect, beforeAll, beforeEach, afterAll } from 'vitest';
import { eq, sql } from 'drizzle-orm';
import { db, pool } from '../../db/client.js';
import { pointsEarningRules, systemSettings } from '../../db/schema.js';
import { waitingOrDone } from './lockWaits.js';
import type { LiveServer, Reply } from './liveServer.js';
import { NOW, emptyPointsSettings, startPointsSettings, type People } from './pointsSettingsPeople.js';

// Earning rules linked to the company's core values, over real HTTP and the real login (ADR 0044 piece 2; points-rewards.md
// BR-PTS-152, 154, 156, 157, 162, 163; AC-PTS-171, 172, 174 to 176, 181, 182): HR links values to a rule; a rename or a
// move keeps the links; removing a value rules use is refused until the admin agrees to take it off them; linking a value
// that's gone is refused; Category is gone. Two people at the same moment never leave a rule linked to a removed value.

const KEY = 'company_core_values';
const PUT = `/api/settings/${KEY}`;
// Each with the icon an admin chose for it (ADR 0056) and no Chinese name (ADR 0070), which every reply carries with the value.
const INTEGRITY = { id: 'cv-1', name: 'Integrity', icon: 'gem', nameZh: null };
const KINDNESS = { id: 'cv-2', name: 'Kindness', icon: 'hand-heart', nameZh: null };
const LOVE = { id: 'cv-3', name: 'Love', icon: 'heart', nameZh: null };
const STORED = [INTEGRITY, KINDNESS, LOVE];
const GONE_MESSAGE = 'A core value you chose was removed. Choose again. Nothing was saved.';
const NEW = { icon: 'star', label: 'Helped a colleague', amount: 20 };

let server: LiveServer;
let who: People;
beforeAll(async () => { ({ server, people: who } = await startPointsSettings()); }, 120_000);
afterAll(async () => { await emptyPointsSettings(); await server?.close(); await pool.end(); });

const rule = (id: string, label: string, coreValueIds: string[] | null, active = true) =>
  ({ id, icon: 'star', label, amount: 20, coreValueIds: coreValueIds as never, active, createdAt: NOW, updatedAt: NOW });

// Two rules use Kindness — one of them switched off, and linked to Integrity too; one uses Integrity only; one uses none.
beforeEach(async () => {
  await emptyPointsSettings();
  await db.insert(systemSettings).values({ id: 's-values', key: KEY, value: STORED as never, updatedAt: NOW });
  await db.insert(pointsEarningRules).values([
    rule('rule-kind', 'Kind words', ['cv-2']), rule('rule-both', 'Retired rule', ['cv-1', 'cv-2'], false),
    rule('rule-honest', 'Owned up', ['cv-1']), rule('rule-none', 'On time', null),
  ]);
});

const stored = async (id: string) => (await db.select().from(pointsEarningRules).where(eq(pointsEarningRules.id, id)))[0];
/** Every rule, and the company's list with when it last changed: what a refusal must leave as it was. */
const state = async () => ({
  values: (await db.select().from(systemSettings).where(eq(systemSettings.key, KEY)))[0],
  rules: await db.select().from(pointsEarningRules).orderBy(pointsEarningRules.id),
});
const manageRules = async () => (await who.hope.call('GET', '/api/points/manage/rules')).body as { id: string; label: string; coreValues: unknown }[];
const valuesOf = async (id: string) => (await manageRules()).find(r => r.id === id)?.coreValues;
const saveValues = (values: unknown[], takeOffRules?: string[], before: unknown[] = STORED) =>
  who.ada.call('PUT', PUT, { values, before, ...(takeOffRules ? { takeOffRules } : {}) });

describe('Earning rules — linking core values', () => {
  it('lets whole-school HR pick values for a new rule: they come back by name in the company’s order, and are still there when the list is read again (AC-PTS-171)', async () => {
    const r = await who.hope.call('POST', '/api/points/rules', { ...NEW, coreValueIds: ['cv-2', 'cv-1', 'cv-2'] });
    expect(r.status).toBe(201);
    expect(r.body).toMatchObject({ ...NEW, active: true, coreValues: [INTEGRITY, KINDNESS] });
    expect(await valuesOf(r.body.id)).toEqual([INTEGRITY, KINDNESS]);
    // Each link is kept once, however often it was sent.
    expect((await stored(r.body.id)).coreValueIds).toEqual(['cv-2', 'cv-1']);
  });

  it('saves a rule with no core value, and one whose values are all taken off (AC-PTS-172)', async () => {
    const added = await who.hope.call('POST', '/api/points/rules', NEW);
    expect([added.status, added.body.coreValues]).toEqual([201, []]);
    const cleared = await who.hope.call('PATCH', '/api/points/rules/rule-both', { coreValueIds: [] });
    expect([cleared.status, cleared.body.coreValues]).toEqual([200, []]);
    expect((await stored('rule-both')).coreValueIds).toBeNull();
  });

  it('keeps a rule’s core values when a save doesn’t mention them, and changes nothing else when only they are saved', async () => {
    expect((await who.hope.call('PATCH', '/api/points/rules/rule-both', { active: true })).body).toMatchObject({ active: true, coreValues: [INTEGRITY, KINDNESS] });
    const before = await stored('rule-kind');
    const r = await who.hope.call('PATCH', '/api/points/rules/rule-kind', { coreValueIds: ['cv-3'] });
    expect([r.status, r.body.coreValues]).toEqual([200, [LOVE]]);
    expect(await stored('rule-kind')).toEqual({ ...before, coreValueIds: ['cv-3'], updatedAt: expect.any(Date) });
  });

  it('refuses a teacher and a Team Lead with “Grant points” linking values to a rule (403), and stores nothing (AC-PTS-174)', async () => {
    const before = await state();
    for (const name of ['mia', 'lead'] as const) {
      expect((await who[name].call('PATCH', '/api/points/rules/rule-none', { coreValueIds: ['cv-1'] })).status, name).toBe(403);
      expect((await who[name].call('POST', '/api/points/rules', { ...NEW, coreValueIds: ['cv-1'] })).status, name).toBe(403);
    }
    expect(await state()).toEqual(before);
  });

  it('refuses links that aren’t a list of ids, or more than 100 of them (400), and stores nothing', async () => {
    const before = await state();
    for (const coreValueIds of ['cv-1', [1], [''], null, Array.from({ length: 101 }, (_, i) => `cv-${i}`)]) {
      expect((await who.hope.call('PATCH', '/api/points/rules/rule-none', { coreValueIds })).status, JSON.stringify(coreValueIds).slice(0, 40)).toBe(400);
    }
    expect(await state()).toEqual(before);
  });
});

describe('Earning rules — a chosen core value that was removed meanwhile (BR-PTS-162)', () => {
  const gone = (ids: string[]) => ({ code: 'CORE_VALUES_GONE', coreValueIds: ids, message: GONE_MESSAGE });

  it('refuses the save (409), says which chosen values are gone, and saves nothing else typed in the form either (AC-PTS-181)', async () => {
    const before = await state();
    const edit = await who.hope.call('PATCH', '/api/points/rules/rule-none', { label: 'Always on time', amount: 30, coreValueIds: ['cv-1', 'cv-gone', 'cv-old', 'cv-gone'] });
    expect([edit.status, edit.body]).toEqual([409, gone(['cv-gone', 'cv-old'])]);
    const add = await who.hope.call('POST', '/api/points/rules', { ...NEW, coreValueIds: ['cv-gone'] });
    expect([add.status, add.body]).toEqual([409, gone(['cv-gone'])]);
    expect(await state()).toEqual(before);
  });

  it('refuses every link at a school with no core values, and still saves a rule without one', async () => {
    await db.delete(systemSettings).where(eq(systemSettings.key, KEY));
    expect((await who.hope.call('POST', '/api/points/rules', { ...NEW, coreValueIds: ['cv-1'] })).body).toEqual(gone(['cv-1']));
    expect((await who.hope.call('POST', '/api/points/rules', { ...NEW, coreValueIds: [] })).status).toBe(201);
  });
});

describe('Earning rules — when an admin changes the core values', () => {
  it('shows a renamed and moved value under its new name and place on every rule linked to it, for HR and for staff (AC-PTS-175)', async () => {
    // Renamed with its icon kept: the save sends none for it.
    const care = { id: 'cv-2', name: 'Care', nameZh: null };
    expect((await saveValues([care, INTEGRITY, LOVE])).status).toBe(200);
    expect(await valuesOf('rule-both')).toEqual([{ ...care, icon: 'hand-heart' }, INTEGRITY]);
    const staff = (await who.mia.call('GET', '/api/points/rules')).body as { id: string; coreValues: unknown }[];
    expect(staff.find(r => r.id === 'rule-kind')?.coreValues).toEqual([{ ...care, icon: 'hand-heart' }]);
  });

  it('refuses removing a value rules use (409), says how many use it — switched-off rules included — and changes nothing (AC-PTS-176)', async () => {
    const before = await state();
    const one = await saveValues([INTEGRITY, LOVE]);
    expect([one.status, one.body]).toEqual([409, {
      code: 'CORE_VALUES_IN_USE', inUse: [{ ...KINDNESS, rules: 2 }], message: 'Earning rules still use “Kindness”. Nothing was saved.',
    }]);
    const two = await saveValues([LOVE]);
    expect([two.status, two.body]).toEqual([409, {
      code: 'CORE_VALUES_IN_USE', inUse: [{ ...INTEGRITY, rules: 2 }, { ...KINDNESS, rules: 2 }], message: 'Earning rules still use “Integrity”, “Kindness”. Nothing was saved.',
    }]);
    expect(await state()).toEqual(before);
  });

  it('once the admin agrees, removes the value and takes it off those rules only: they stay, with their other values (AC-PTS-176)', async () => {
    const before = await state();
    const r = await saveValues([INTEGRITY, LOVE], ['cv-2']);
    expect([r.status, r.body.value]).toEqual([200, [INTEGRITY, LOVE]]);
    const after = await state();
    expect(after.values.value).toEqual([INTEGRITY, LOVE]);
    const changed: Record<string, object> = {
      'rule-kind': { coreValueIds: null, updatedAt: expect.any(Date) }, 'rule-both': { coreValueIds: ['cv-1'], updatedAt: expect.any(Date) },
    };
    expect(after.rules).toEqual(before.rules.map(x => ({ ...x, ...changed[x.id] })));
    expect((await manageRules()).map(x => [x.id, x.coreValues]).sort()).toEqual([
      ['rule-both', [INTEGRITY]], ['rule-honest', [INTEGRITY]], ['rule-kind', []], ['rule-none', []],
    ]);
  });

  it('saves nothing when the admin agreed to only one of two removed values that rules use — and names the other', async () => {
    const before = await state();
    const r = await saveValues([LOVE], ['cv-2']);
    expect([r.status, r.body.inUse]).toEqual([409, [{ ...INTEGRITY, rules: 2 }]]);
    expect(await state()).toEqual(before);
  });

  it('doesn’t ask about removing a value no rule uses, and never takes a value still in the list off a rule', async () => {
    const before = await state();
    // Love goes; Kindness is named as "take off" but stays in the list.
    expect((await saveValues([INTEGRITY, KINDNESS], ['cv-2'])).status).toBe(200);
    expect((await state()).rules).toEqual(before.rules);
  });

  it('treats a removed name added again as a new value no rule is linked to (BR-PTS-157)', async () => {
    const r = await saveValues([INTEGRITY, LOVE, { name: 'Kindness', icon: 'heart' }], ['cv-2']);
    expect(r.status).toBe(200);
    // A new value, so the heart, not the old one's icon.
    expect(r.body.value[2]).toEqual({ id: expect.not.stringMatching(/^cv-2$/), name: 'Kindness', icon: 'heart', nameZh: null });
    expect(await valuesOf('rule-kind')).toEqual([]);
  });

  it('leaves out of every list a link to a value that isn’t the company’s any more', async () => {
    await db.update(pointsEarningRules).set({ coreValueIds: ['cv-old', 'cv-1'] as never }).where(eq(pointsEarningRules.id, 'rule-kind'));
    expect(await valuesOf('rule-kind')).toEqual([INTEGRITY]);
  });
});

describe('Earning rules — a value linked while it’s being removed', () => {
  it('refuses the link when the removal was first: HR’s save waits for it, then is told the value is gone', async () => {
    let linking!: Promise<Reply>;
    await db.transaction(async tx => {
      await tx.update(systemSettings).set({ value: [INTEGRITY, LOVE] as never }).where(eq(systemSettings.key, KEY));
      linking = who.hope.call('PATCH', '/api/points/rules/rule-none', { coreValueIds: ['cv-2'] });
      await waitingOrDone(linking);
    });
    const r = await linking;
    expect([r.status, r.body.code, r.body.coreValueIds]).toEqual([409, 'CORE_VALUES_GONE', ['cv-2']]);
    expect((await stored('rule-none')).coreValueIds).toBeNull();
  });

  it('asks the admin when the link was first: the removal waits for it, then counts that rule too', async () => {
    let removing!: Promise<Reply>;
    await db.transaction(async tx => {
      // HR's save, as the server does it: the core values locked, then the rule written.
      await tx.execute(sql`SELECT \`value\` FROM \`SystemSetting\` WHERE \`key\` = ${KEY} FOR UPDATE`);
      await tx.update(pointsEarningRules).set({ coreValueIds: ['cv-3'] as never }).where(eq(pointsEarningRules.id, 'rule-none'));
      removing = saveValues([INTEGRITY, KINDNESS]);
      await waitingOrDone(removing);
    });
    const r = await removing;
    expect([r.status, r.body.inUse]).toEqual([409, [{ ...LOVE, rules: 1 }]]);
  });

  it('never leaves a rule linked to a removed value, whoever is first: exactly one of the two saves goes through', async () => {
    for (let round = 0; round < 12; round++) {
      await db.update(systemSettings).set({ value: STORED as never }).where(eq(systemSettings.key, KEY));
      await db.update(pointsEarningRules).set({ coreValueIds: null }).where(eq(pointsEarningRules.id, 'rule-none'));
      const link = () => who.hope.call('PATCH', '/api/points/rules/rule-none', { coreValueIds: ['cv-3'] });
      const remove = () => saveValues([INTEGRITY, KINDNESS]);
      const [linked, removed] = round % 2
        ? await Promise.all([link(), remove()])
        : await Promise.all([remove(), link()]).then(([b, a]) => [a, b]);
      const now = await state();
      const links = now.rules.find(r => r.id === 'rule-none')!.coreValueIds;
      if (linked.status === 200) {
        expect([removed.status, removed.body.code], `round ${round}`).toEqual([409, 'CORE_VALUES_IN_USE']);
        expect([links, now.values.value], `round ${round}`).toEqual([['cv-3'], STORED]);
      } else {
        expect([linked.status, linked.body.code, removed.status], `round ${round}`).toEqual([409, 'CORE_VALUES_GONE', 200]);
        expect([links, now.values.value], `round ${round}`).toEqual([null, [INTEGRITY, KINDNESS]]);
      }
    }
  }, 60_000);
});

describe('Earning rules — Category is gone (BR-PTS-163)', () => {
  it('neither list sends a category; an old screen that still sends one saves the rest, and the stored one is left alone (AC-PTS-182)', async () => {
    await db.execute(sql`UPDATE \`PointsEarningRule\` SET \`category\` = 'training' WHERE \`id\` = 'rule-kind'`);
    const edited = await who.hope.call('PATCH', '/api/points/rules/rule-kind', { amount: 25, category: 'other' });
    expect([edited.status, edited.body.amount]).toEqual([200, 25]);
    const added = await who.hope.call('POST', '/api/points/rules', { ...NEW, category: 'training' });
    expect(added.status).toBe(201);
    for (const body of [edited.body, added.body, ...await manageRules(), ...(await who.mia.call('GET', '/api/points/rules')).body]) {
      expect(body).not.toHaveProperty('category');
    }
    // The column stays one more release for an older server: what was there is kept, and a new rule gets the default.
    const [rows] = await db.execute(sql`SELECT \`id\`, \`category\` FROM \`PointsEarningRule\``) as unknown as [{ id: string; category: string }[]];
    expect(Object.fromEntries(rows.map(r => [r.id, r.category]))).toMatchObject({ 'rule-kind': 'training', [added.body.id]: 'other' });
  });
});

describe('Earning rules — a rule that isn’t there', () => {
  it('answers “Rule not found” (404), also when it’s deleted while the save is on its way', async () => {
    expect(await who.hope.call('PATCH', '/api/points/rules/nope', { amount: 5 })).toEqual({ status: 404, body: { message: 'Rule not found' } });
    let saving!: Promise<Reply>;
    await db.transaction(async tx => {
      await tx.delete(pointsEarningRules).where(eq(pointsEarningRules.id, 'rule-kind'));
      saving = who.hope.call('PATCH', '/api/points/rules/rule-kind', { amount: 5 });
      await waitingOrDone(saving);
    });
    expect(await saving).toEqual({ status: 404, body: { message: 'Rule not found' } });
  });
});
