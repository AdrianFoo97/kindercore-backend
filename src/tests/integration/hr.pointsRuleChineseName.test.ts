import { describe, it, expect, beforeAll, beforeEach, afterAll } from 'vitest';
import { pool } from '../../db/client.js';
import type { LiveServer } from './liveServer.js';
import { emptyPointsSettings, startPointsSettings, type People } from './pointsSettingsPeople.js';

// An activity's Chinese name, over real HTTP and the real login (points-rewards.md §6.31, BR-PTS-386 to 388; AC-PTS-435;
// FB-165): the English name is required as before; a Chinese name is optional, up to 191 characters, and blank means none
// — the app never fills one in. HR sees both in Settings → Earning rules; every staff screen keeps the English name (the
// user, 2027-01-01: "Nowhere yet, kept for later"). Hope: whole-school HR. Mia: a teacher.

let server: LiveServer;
let who: People;
beforeAll(async () => { ({ server, people: who } = await startPointsSettings()); }, 120_000);
beforeEach(async () => { await emptyPointsSettings(); });
afterAll(async () => { await emptyPointsSettings(); await server?.close(); await pool.end(); });

type Rule = { id: string; label: string; labelZh: string | null };
const MENTOR = { icon: 'star', label: 'Mentor a new colleague', amount: 20 };
const managed = async () => (await who.hope.call('GET', '/api/points/manage/rules')).body as Rule[];

describe('An activity’s Chinese name (BR-PTS-386 to 388; AC-PTS-435)', () => {
  it('keeps an activity’s Chinese name beside its English one for HR, clears it when left blank, and staff still see the English name', async () => {
    const made = await who.hope.call('POST', '/api/points/rules', { ...MENTOR, labelZh: '指导新同事' });
    expect(made.status, JSON.stringify(made.body)).toBeLessThan(300);
    const id = (made.body as Rule).id;
    expect((await managed()).find(r => r.id === id)).toMatchObject({ label: 'Mentor a new colleague', labelZh: '指导新同事' });
    const staffSee = (await who.mia.call('GET', '/api/points/rules')).body as Rule[];
    expect(staffSee.find(r => r.id === id)?.label).toBe('Mentor a new colleague');
    // Blank means none.
    expect((await who.hope.call('PATCH', `/api/points/rules/${id}`, { labelZh: '   ' })).status).toBe(200);
    expect((await managed()).find(r => r.id === id)?.labelZh).toBeNull();
  });

  it('refuses a Chinese name of 192 characters with the reason, on a new activity and on an edit, saving nothing — 191 is fine', async () => {
    const TOO_LONG = { status: 400, body: { message: 'Keep the Chinese name to 191 characters.' } };
    const refusedNew = await who.hope.call('POST', '/api/points/rules', { ...MENTOR, labelZh: '新'.repeat(192) });
    expect({ status: refusedNew.status, body: refusedNew.body }).toEqual(TOO_LONG);
    expect(await managed()).toEqual([]);
    const made = await who.hope.call('POST', '/api/points/rules', { ...MENTOR, labelZh: '新'.repeat(191) });
    expect(made.status, JSON.stringify(made.body)).toBeLessThan(300);
    const id = (made.body as Rule).id;
    const refusedEdit = await who.hope.call('PATCH', `/api/points/rules/${id}`, { labelZh: '指'.repeat(192) });
    expect({ status: refusedEdit.status, body: refusedEdit.body }).toEqual(TOO_LONG);
    expect((await managed()).find(r => r.id === id)?.labelZh).toBe('新'.repeat(191));
  });
});
