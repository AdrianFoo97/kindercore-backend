import { describe, it, expect, beforeAll, beforeEach, afterAll } from 'vitest';
import { eq } from 'drizzle-orm';
import { db, pool } from '../../db/client.js';
import { systemSettings, users } from '../../db/schema.js';
import type { LiveServer } from './liveServer.js';
import { emptyPointsSettings, startPointsSettings, type People } from './pointsSettingsPeople.js';

// The point value and the monthly reward budget, over real HTTP and the real login (points-rewards.md §6.30, BR-PTS-378 to
// 381; AC-PTS-430; ADR 0098 §1; FB-165): one setting for the whole school — 1 happiness point = RM x, and the most one
// staff member's points in a month may be worth — kept in whole sen, set by whole-school HR and admins, stamped with who
// changed it and when. Until both are set there is no cap. Hope: whole-school HR. Mia: a teacher.

const KEY = 'points_value';
let server: LiveServer;
let who: People;
beforeAll(async () => { ({ server, people: who } = await startPointsSettings()); }, 120_000);
const clear = () => db.delete(systemSettings).where(eq(systemSettings.key, KEY));
beforeEach(async () => { await emptyPointsSettings(); await clear(); });
afterAll(async () => { await clear(); await emptyPointsSettings(); await server?.close(); await pool.end(); });

type PointValue = { pointValueSen: number | null; budgetSen: number | null; changedByName: string | null; changedAt: string | null };

describe('The point value and the monthly budget (BR-PTS-378, 379; AC-PTS-430)', () => {
  it('has no point value or budget until HR sets them, then keeps RM 0.05 a point and RM 40.00 a month, saying who set them and when, and once cleared says who cleared them and when', async () => {
    const before = await who.hope.call('GET', '/api/points/value');
    expect(before.status).toBe(200);
    expect(before.body).toMatchObject({ pointValueSen: null, budgetSen: null });
    const saved = await who.hope.call('PUT', '/api/points/value', { pointValueSen: 5, budgetSen: 4000 });
    expect(saved.status, JSON.stringify(saved.body)).toBe(200);
    const after = (await who.hope.call('GET', '/api/points/value')).body as PointValue;
    expect(after).toMatchObject({ pointValueSen: 5, budgetSen: 4000, changedByName: 'Hope HR' });
    expect(Number.isNaN(Date.parse(after.changedAt ?? ''))).toBe(false);
    // Hana clears both: no cap again, and the setting says it was Hana who cleared it, and when.
    expect((await who.hana.call('PUT', '/api/points/value', { pointValueSen: null, budgetSen: null })).status).toBe(200);
    const cleared = (await who.hope.call('GET', '/api/points/value')).body as PointValue;
    expect(cleared).toEqual({ pointValueSen: null, budgetSen: null, changedByName: 'Hana HR', changedAt: expect.any(String) });
    expect(Date.parse(cleared.changedAt ?? '')).toBeGreaterThanOrEqual(Date.parse(after.changedAt ?? ''));
  });

  it('refuses a point value or budget out of range, one without the other, a budget below one point, or amounts not in whole sen — each with its reason, changing nothing', async () => {
    await who.hope.call('PUT', '/api/points/value', { pointValueSen: 5, budgetSen: 4000 });
    const refused = async (body: unknown) => {
      const r = await who.hope.call('PUT', '/api/points/value', body);
      return { status: r.status, message: (r.body as { message?: string }).message };
    };
    const because = (message: string) => ({ status: 400, message });
    expect(await refused({ pointValueSen: 5, budgetSen: null })).toEqual(because('Enter both the value of one point and the monthly budget, or clear both.'));
    expect(await refused({ pointValueSen: null, budgetSen: 4000 })).toEqual(because('Enter both the value of one point and the monthly budget, or clear both.'));
    expect(await refused({ pointValueSen: 0, budgetSen: 4000 })).toEqual(because('One point must be worth RM 0.01 to RM 100.00.'));
    expect(await refused({ pointValueSen: 10_001, budgetSen: 20_000 })).toEqual(because('One point must be worth RM 0.01 to RM 100.00.'));
    expect(await refused({ pointValueSen: 5, budgetSen: 10_000_000 })).toEqual(because('The monthly budget must be RM 0.01 to RM 99,999.99.'));
    expect(await refused({ pointValueSen: 500, budgetSen: 499 })).toEqual(because('The monthly budget must be at least the value of one point.'));
    expect(await refused({ pointValueSen: 2.5, budgetSen: 4000 })).toEqual(because('Enter the value of one point and the monthly budget in whole sen.'));
    expect(await refused({ pointValueSen: '5', budgetSen: 4000 })).toEqual(because('Enter the value of one point and the monthly budget in whole sen.'));
    // Still RM 0.05 and RM 40.00; the edges themselves are fine.
    expect((await who.hope.call('GET', '/api/points/value')).body).toMatchObject({ pointValueSen: 5, budgetSen: 4000 });
    expect((await who.hope.call('PUT', '/api/points/value', { pointValueSen: 10_000, budgetSen: 10_000 })).status).toBe(200);
    expect((await who.hope.call('PUT', '/api/points/value', { pointValueSen: 1, budgetSen: 9_999_999 })).status).toBe(200);
    expect((await who.hope.call('PUT', '/api/points/value', { pointValueSen: null, budgetSen: null })).status, 'clearing both').toBe(200);
  });
  it('names nobody, rather than giving an email, when whoever changes it has no name on their account', async () => {
    await db.update(users).set({ name: '' }).where(eq(users.id, 'u-hana'));
    try {
      expect((await who.hana.call('PUT', '/api/points/value', { pointValueSen: 5, budgetSen: 4000 })).status).toBe(200);
      const saved = (await who.hope.call('GET', '/api/points/value')).body as PointValue;
      expect(saved).toMatchObject({ pointValueSen: 5, budgetSen: 4000, changedByName: null });
      expect(JSON.stringify(saved)).not.toContain('@');
    } finally {
      await db.update(users).set({ name: 'Hana HR' }).where(eq(users.id, 'u-hana'));
    }
  });
});
