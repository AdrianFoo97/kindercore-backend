import { describe, it, expect, beforeEach, afterAll } from 'vitest';
import { db, pool } from '../../db/client.js';
import { authRoleModules, authRoles, systemSettings, users } from '../../db/schema.js';
import { getSettings, updateSetting } from '../../controllers/settings.controller.js';
import { SYSTEM_LOST_REASON_LABELS } from '../../constants/lostReasons.js';
import { resetTables } from './testDb.js';
import { req, reqWith, res } from './http.js';
import { activeUser } from '../fixtures/users.js';

// Settings: the app-wide values every page reads (thresholds, finance %,
// templates, lead "lost reasons"). Real handlers, real (test) DB.

beforeEach(async () => {
  await resetTables(systemSettings);
});
afterAll(async () => {
  await pool.end();
});

const save = async (key: string, value: unknown) => { const r = res(); await updateSetting(req({ value }, { key }), r); return r; };
const ADMIN = { id: 'user-admin', email: 'admin@kindertech.test', role: 'ADMIN' };
const readAll = async (user = ADMIN) => { const r = res(); await getSettings(reqWith({ user }), r); return r.body as Record<string, unknown>; };

describe('Settings — saving and reading app settings', () => {
  it('saves numbers, on/off switches, text and lists, and reads them back as the same type', async () => {
    await save('epf_rate_below', 13);
    await save('epf_enabled', false);
    await save('whatsapp_template', 'Hi {{childName}}!');
    await save('branches', ['Danga Bay', 'Mount Austin']);
    expect(await readAll()).toMatchObject({
      epf_rate_below: 13, epf_enabled: false, whatsapp_template: 'Hi {{childName}}!', branches: ['Danga Bay', 'Mount Austin'],
    });
  });

  it('updates an existing setting instead of creating a duplicate', async () => {
    await save('epf_rate_below', 13);
    await save('epf_rate_below', 11);
    expect((await readAll()).epf_rate_below).toBe(11);
    expect((await db.select().from(systemSettings)).length).toBe(1);
  });

  it('rejects a value of the wrong shape', async () => {
    const r = await save('epf_rate_below', { nested: { object: true } });
    expect(r.statusCode).toBe(400);
  });
});

describe('Settings — onboarding checklists', () => {
  it('saves items with a description or a link button, and refuses a button without a label or with an unsafe link', async () => {
    const ok = await save('onboarding_tasks', [{ task: ' Collect birth cert ', description: 'The original, not a photo.' }, { task: 'Parent app', linkLabel: 'Download', linkUrl: 'https://kindertech.example/app' }]);
    expect(ok.statusCode).toBe(200);
    expect((await readAll()).onboarding_tasks).toEqual([{ task: 'Collect birth cert', description: 'The original, not a photo.' }, { task: 'Parent app', linkLabel: 'Download', linkUrl: 'https://kindertech.example/app' }]);
    expect((await save('onboarding_tasks', [{ task: 'Parent app', linkUrl: 'https://kindertech.example/app' }])).statusCode).toBe(400);
    expect((await save('onboarding_tasks', [{ task: 'Parent app', linkLabel: 'Go', linkUrl: 'javascript:alert(1)' }])).statusCode).toBe(400);
  });

  it('refuses a button whose link starts with http:// with the https reason, keeping the list stored (SECURITY.md: stored links are https only)', async () => {
    await save('onboarding_tasks', [{ task: 'Parent app', linkLabel: 'Download', linkUrl: 'https://kindertech.example/app' }]);
    const r = await save('onboarding_tasks', [{ task: 'Parent app', linkLabel: 'Download', linkUrl: 'http://kindertech.example/app' }]);
    expect(r.statusCode).toBe(400);
    expect(r.body.message).toBe('“Parent app”: Use a web address starting with https:// (or a page in the app starting with /).');
    expect((await readAll()).onboarding_tasks).toEqual([{ task: 'Parent app', linkLabel: 'Download', linkUrl: 'https://kindertech.example/app' }]);
  });

  it('reads a list stored before the https rule — an http button and all — and saves it again once the button is dropped', async () => {
    await db.insert(systemSettings).values({
      id: 'set-old-list', key: 'onboarding_tasks', updatedAt: new Date(),
      value: [{ task: 'Parent app', linkLabel: 'Download', linkUrl: 'http://kindertech.example/app' }, { task: 'Birth cert' }],
    });
    const stored = (await readAll()).onboarding_tasks as { task: string; linkLabel?: string; linkUrl?: string }[];
    expect(stored.map(i => i.task)).toEqual(['Parent app', 'Birth cert']);
    const withoutButton = stored.map(({ task }) => ({ task }));
    expect((await save('onboarding_tasks', withoutButton)).statusCode).toBe(200);
    expect((await readAll()).onboarding_tasks).toEqual([{ task: 'Parent app' }, { task: 'Birth cert' }]);
  });

  it('keeps a stored http button when the list is saved with it unchanged, and refuses a new or changed http one', async () => {
    const OLD = 'http://kindertech.example/app';
    await db.insert(systemSettings).values({
      id: 'set-old-list', key: 'onboarding_tasks', updatedAt: new Date(),
      value: [{ task: 'Parent app', linkLabel: 'Download', linkUrl: OLD }],
    });
    // Reordered, with a step added: the old button stays, link and all.
    const kept = await save('onboarding_tasks', [{ task: 'Birth cert' }, { task: 'Parent app', linkLabel: 'Get the app', linkUrl: ` ${OLD} ` }]);
    expect(kept.statusCode, JSON.stringify(kept.body)).toBe(200);
    expect((await readAll()).onboarding_tasks).toEqual([{ task: 'Birth cert' }, { task: 'Parent app', linkLabel: 'Get the app', linkUrl: OLD }]);

    const changed = await save('onboarding_tasks', [{ task: 'Parent app', linkLabel: 'Download', linkUrl: 'http://kindertech.example/app2' }]);
    expect(changed.statusCode).toBe(400);
    expect(changed.body.message).toMatch(/https:\/\//);
    const added = await save('onboarding_tasks', [{ task: 'Parent app', linkLabel: 'Download', linkUrl: OLD }, { task: 'Form', linkLabel: 'Open', linkUrl: 'http://forms.example/x' }]);
    expect(added.statusCode).toBe(400);
    expect((await readAll()).onboarding_tasks).toEqual([{ task: 'Birth cert' }, { task: 'Parent app', linkLabel: 'Get the app', linkUrl: OLD }]);
  });

  // Flexible due times (FB-141; staff-onboarding.md BR-ONB-49 to 51, 58; ADR 0062): the server reads a When the one way.
  it('saves a staff task’s When as a unit and a number — Week 06 as Week 6, Day 45 as 45, an old First day as it was — and reads it back the same (AC-ONB-39, 41)', async () => {
    const r = await save('staff_self_onboarding_tasks', [
      { task: 'A', when: 'week6' }, { task: 'B', when: 'month9' }, { task: 'C', when: 'week06' }, { task: 'D', when: 'day45' },
      { task: 'E', when: 'firstDay' }, { task: 'F', when: 'month12' }, { task: 'G' },
    ]);
    expect(r.statusCode).toBe(200);
    expect((await readAll()).staff_self_onboarding_tasks).toEqual([
      { task: 'A', when: 'week6' }, { task: 'B', when: 'month9' }, { task: 'C', when: 'week6' }, { task: 'D', when: 45 },
      { task: 'E', when: 'firstDay' }, { task: 'F', when: 'month12' }, { task: 'G' },
    ]);
    expect((await save('staff_onboarding_tasks', [{ task: 'Collect IC', when: 'beforeStart' }, { task: 'Sign', when: 'day1' }])).statusCode).toBe(200);
    expect((await readAll()).staff_onboarding_tasks).toEqual([{ task: 'Collect IC', when: 'beforeStart' }, { task: 'Sign', when: 1 }]);
  });

  it('refuses a When with no number, out of range or not whole — and Before start on the joiner’s own list — with the reason the form shows, saving nothing (AC-ONB-40)', async () => {
    await save('staff_self_onboarding_tasks', [{ task: 'Kept', when: 'week2' }]);
    const cases: [unknown, string][] = [
      ['week', 'Enter a number.'], ['month', 'Enter a number.'], ['week0', 'Use a whole number from 1 to 52.'],
      ['week53', 'Use a whole number from 1 to 52.'], ['week1.5', 'Use a whole number from 1 to 52.'], ['week-2', 'Use a whole number from 1 to 52.'],
      ['weeksix', 'Use a whole number from 1 to 52.'], ['month13', 'Use a whole number from 1 to 12.'], ['day366', 'Use a whole number from 1 to 365.'],
      [366, 'Use a whole number from 1 to 365.'], [1.5, 'Use a whole number from 1 to 365.'], ['soon', 'Choose when this task is due.'],
      ['beforeStart', 'Before start is only for HR’s tasks.'],
    ];
    for (const [when, reason] of cases) {
      const r = await save('staff_self_onboarding_tasks', [{ task: 'Meet buddy', when }]);
      expect([r.statusCode, r.body.message], String(when)).toEqual([400, `“Meet buddy”: ${reason}`]);
    }
    for (const when of ['week1', 'week52', 'month1', 'month12', 'day1', 'day365']) {
      expect((await save('staff_self_onboarding_tasks', [{ task: 'Meet buddy', when }])).statusCode, when).toBe(200);
    }
  });
});

// The company vision and missions (ADR 0070; company-profile.md BR-CO-3 to 6): checked by the general save, refused with
// the reason, stored in the new shape.
describe('Settings — the company vision and missions', () => {
  const stored = async (key: string) => (await db.select().from(systemSettings)).find(r => r.key === key);

  it('saves the vision with its Chinese text, trimmed, a blank Chinese text as none, and an old plain-text vision in the new shape (AC-CO-2)', async () => {
    const r = await save('company_vision', { text: ' To nurture every child ', zh: ' 培育每一个孩子 ' });
    expect([r.statusCode, r.body]).toEqual([200, { key: 'company_vision', value: { text: 'To nurture every child', zh: '培育每一个孩子' } }]);
    expect((await readAll()).company_vision).toEqual({ text: 'To nurture every child', zh: '培育每一个孩子' });
    await save('company_vision', { text: 'To nurture every child', zh: '  ' });
    expect((await readAll()).company_vision).toEqual({ text: 'To nurture every child', zh: null });
    await save('company_vision', 'To nurture');
    expect((await readAll()).company_vision).toEqual({ text: 'To nurture', zh: null });
  });

  it('refuses a vision of 1,001 characters in either language, or that isn’t text, with the reason — and keeps the one stored (AC-CO-2)', async () => {
    await save('company_vision', { text: 'To nurture', zh: null });
    for (const [value, message] of [
      [{ text: 'x'.repeat(1001), zh: null }, 'Keep the vision to 1000 characters.'],
      [{ text: 'To grow', zh: '育'.repeat(1001) }, 'Keep the Chinese vision to 1000 characters.'],
      [{ text: 5 }, 'Check the vision and try again.'],
    ] as const) {
      const r = await save('company_vision', value);
      expect([r.statusCode, r.body], message).toEqual([400, { message }]);
    }
    expect((await stored('company_vision'))?.value).toEqual({ text: 'To nurture', zh: null });
    expect((await save('company_vision', { text: 'x'.repeat(1000), zh: '育'.repeat(1000) })).statusCode).toBe(200);
  });

  it('takes an object only for the vision: the same object for the missions, or any other setting, is refused and nothing stored', async () => {
    for (const key of ['company_missions', 'epf_rate_below', 'whatsapp_template']) {
      const r = await save(key, { text: 'To nurture', zh: null });
      expect([r.statusCode, r.body.message], key).toEqual([400, 'Validation error']);
    }
    expect(await db.select().from(systemSettings)).toEqual([]);
  });

  it('saves missions with a title, an icon and Chinese text, trimmed and blank extras as none, keeping their order — and an old list of plain text in the new shape (AC-CO-3)', async () => {
    const r = await save('company_missions', [
      { text: ' Grow as teachers ', zh: ' 成长 ', title: ' Teachers ', icon: 'people' },
      { text: 'Partner with families' },
      { text: 'Every child', zh: '', title: '  ', icon: null },
    ]);
    const expected = [
      { text: 'Grow as teachers', zh: '成长', title: 'Teachers', icon: 'people' },
      { text: 'Partner with families', zh: null, title: null, icon: null },
      { text: 'Every child', zh: null, title: null, icon: null },
    ];
    expect([r.statusCode, r.body.value]).toEqual([200, expected]);
    expect((await readAll()).company_missions).toEqual(expected);
    const old = await save('company_missions', [' Teach with care ', 'Partner with families']);
    expect(old.body.value).toEqual([
      { text: 'Teach with care', zh: null, title: null, icon: null }, { text: 'Partner with families', zh: null, title: null, icon: null },
    ]);
  });

  it('refuses an 11th mission, an empty one, one over a limit or with an icon outside the set, with the reason — and keeps the ones stored (AC-CO-4)', async () => {
    await save('company_missions', ['Teach with care']);
    const before = (await stored('company_missions'))?.value;
    for (const [value, message] of [
      [Array.from({ length: 11 }, (_, i) => `Mission ${i + 1}`), 'Up to 10 missions.'],
      [[{ text: 'Teach' }, { text: '  ', title: 'Families' }], 'Enter mission 2, or remove it.'],
      [[{ text: 'x'.repeat(501) }], 'Keep mission 1 to 500 characters.'],
      [[{ text: 'Teach', zh: '教'.repeat(501) }], 'Keep mission 1’s Chinese text to 500 characters.'],
      [[{ text: 'Teach', title: 't'.repeat(41) }], 'Keep mission 1’s title to 40 characters.'],
      [[{ text: 'Teach', icon: 'trophy' }], 'Choose each mission’s icon from the list.'],
    ] as const) {
      const r = await save('company_missions', value);
      expect([r.statusCode, r.body], message).toEqual([400, { message }]);
    }
    expect((await stored('company_missions'))?.value).toEqual(before);
    const ten = Array.from({ length: 10 }, () => ({ text: 'x'.repeat(500), zh: '教'.repeat(500), title: 't'.repeat(40), icon: 'children' }));
    expect((await save('company_missions', ten)).statusCode).toBe(200);
  });
});

describe('Settings — lead "lost reasons" list', () => {
  it('always keeps the built-in reasons first, even if an admin removes them', async () => {
    const r = await save('lost_reasons', ['Too far from home']);
    expect(r.body.value).toEqual([...SYSTEM_LOST_REASON_LABELS, 'Too far from home']);
  });

  it('drops blanks and duplicates but keeps the admin\'s order', async () => {
    const r = await save('lost_reasons', ['  Fees too high ', '', 'Too far from home', 'Fees too high']);
    expect(r.body.value).toEqual([...SYSTEM_LOST_REASON_LABELS, 'Fees too high', 'Too far from home']);
  });

  it('does not let a built-in reason be added twice', async () => {
    const r = await save('lost_reasons', [SYSTEM_LOST_REASON_LABELS[0], 'Moved away']);
    expect(r.body.value).toEqual([...SYSTEM_LOST_REASON_LABELS, 'Moved away']);
  });

  it('shows the built-in reasons even before anything has been saved', async () => {
    expect((await readAll()).lost_reasons).toEqual([...SYSTEM_LOST_REASON_LABELS]);
  });
});

describe('Settings — message templates by group', () => {
  const NOW = new Date('2026-01-01T00:00:00Z');
  const MARK = { id: 'u-mark', email: 'mark@kindertech.test', role: 'USER' };
  const HANA = { id: 'u-hana', email: 'hana@kindertech.test', role: 'USER' };
  const NOBODY = { id: 'u-nobody', email: 'nobody@kindertech.test', role: 'USER' };
  beforeEach(async () => {
    await resetTables(users, authRoleModules, authRoles);
    await db.insert(authRoles).values([
      { id: 'role-mkt', name: 'Marketing Executive', createdAt: NOW, updatedAt: NOW },
      { id: 'role-hr', name: 'HR Executive', createdAt: NOW, updatedAt: NOW },
    ]);
    await db.insert(authRoleModules).values([
      { id: 'arm-mkt', authRoleId: 'role-mkt', module: 'MARKETING', createdAt: NOW },
      { id: 'arm-hr', authRoleId: 'role-hr', module: 'HR', createdAt: NOW },
    ]);
    await db.insert(users).values([
      await activeUser({ id: MARK.id, email: MARK.email, role: 'USER', authRoleId: 'role-mkt' }),
      await activeUser({ id: HANA.id, email: HANA.email, role: 'USER', authRoleId: 'role-hr' }),
      await activeUser({ id: NOBODY.id, email: NOBODY.email, role: 'USER' }),
    ]);
    await save('whatsapp_template', 'Hi parent');
    await save('offer_wa_template', 'Your offer');
    await save('whatsapp_custom_templates', [
      { id: 'c1', name: 'Holiday notice', group: 'COMMON', content_en: 'Closed', content_zh: '' },
      { id: 'c2', name: 'Open day', group: 'MARKETING', content_en: 'Come', content_zh: '' },
      { id: 'c3', name: 'Payslip ready', group: 'HR', content_en: 'Ready', content_zh: '' },
      { id: 'c4', name: 'Old one', content_en: 'No group yet', content_zh: '' },
    ]);
  });
  const customNames = (s: Record<string, unknown>) => (s.whatsapp_custom_templates as { name: string }[]).map(t => t.name);

  it('gives everyone the Common templates, including older ones saved without a group', async () => {
    const s = await readAll(NOBODY);
    expect(customNames(s)).toEqual(['Holiday notice', 'Old one']);
    expect(s).not.toHaveProperty('whatsapp_template');
    expect(s).not.toHaveProperty('offer_wa_template');
  });

  it('gives Marketing templates only to people with the Marketing module', async () => {
    const s = await readAll(MARK);
    expect(customNames(s)).toEqual(['Holiday notice', 'Open day', 'Old one']);
    expect(s.whatsapp_template).toBe('Hi parent');
    expect(s).not.toHaveProperty('offer_wa_template');
  });

  it('gives HR templates only to people with the HR module', async () => {
    const s = await readAll(HANA);
    expect(customNames(s)).toEqual(['Holiday notice', 'Payslip ready', 'Old one']);
    expect(s.offer_wa_template).toBe('Your offer');
    expect(s).not.toHaveProperty('whatsapp_template');
  });

  it('gives an admin every group', async () => {
    const s = await readAll();
    expect(customNames(s)).toHaveLength(4);
    expect(s).toMatchObject({ whatsapp_template: 'Hi parent', offer_wa_template: 'Your offer' });
  });
});
