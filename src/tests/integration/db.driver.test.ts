import { describe, it, expect, beforeEach, afterAll } from 'vitest';
import type { Request } from 'express';
import { eq, sql } from 'drizzle-orm';
import { db, pool } from '../../db/client.js';
import { leadLabelAssignments, leadLabels, leads, systemSettings, teachers } from '../../db/schema.js';
import { getLeads } from '../../controllers/leads.controller.js';
import { resetTables } from './testDb.js';
import { res } from './http.js';

// The database driver (mysql2) under the app's two ways of reading: Drizzle and hand-written `pool.query`.
// Pinned when mysql2 went 3.24 → 3.26 (2026-12-15): saved values (JSON, and times kept in UTC) must come back exactly
// as written, and a hand-written query must still bind its `?` values. Drizzle writes and reads DATETIME as UTC text
// itself; the pool's `timezone: '+00:00'` (db/client.ts) is what keeps a hand-written query's times in UTC — set it to
// '+08:00' and only the leads list test goes red, eight hours out.

/** 16:30 UTC — a time that would move day in Malaysia (00:30 next day), so a time-zone slip can't hide. */
const SAVED = new Date('2026-03-15T16:30:45.123Z');

/** The stored text of a DATETIME, straight from MySQL — what was really written, not what the driver turns it back into. */
async function storedText(table: string, column: string, id: string): Promise<string> {
  const [rows] = await db.execute(sql.raw(
    `SELECT DATE_FORMAT(\`${column}\`, '%Y-%m-%d %H:%i:%s.%f') AS t FROM \`${table}\` WHERE id = '${id}'`,
  )) as unknown as [{ t: string }[]];
  return rows[0].t;
}

/** The leads list, called as the Leads page calls it. */
async function listLeads(query: Record<string, string>) {
  const r = res();
  await getLeads({ query, params: {}, body: {}, headers: {} } as unknown as Request, r);
  return r.body as { items: { id: string; status: string; submittedAt: Date; labels: unknown[] }[]; total: number };
}

beforeEach(async () => {
  await resetTables(leadLabelAssignments, leadLabels, leads, systemSettings, teachers);
});
afterAll(async () => { await pool.end(); });

describe('The database driver — what is saved comes back unchanged', () => {
  it('keeps a setting’s JSON value and its saved time exactly as written, the time stored in UTC', async () => {
    const value = { name: 'Tadika Ceria', fee: 450.5, open: true, closed: null, days: [1, 2, 3], note: 'Selamat datang — 欢迎' };
    await db.insert(systemSettings).values({ id: 's-driver', key: 'test.driver', value, updatedAt: SAVED });

    const [back] = await db.select().from(systemSettings).where(eq(systemSettings.id, 's-driver'));
    expect(back.value).toEqual(value);
    expect(back.updatedAt.toISOString()).toBe('2026-03-15T16:30:45.123Z');
    expect(await storedText('SystemSetting', 'updatedAt', 's-driver')).toBe('2026-03-15 16:30:45.123000');
  });

  it('keeps a staff member’s lists (JSON columns) and dates exactly as written, after an edit too', async () => {
    await db.insert(teachers).values({
      id: 't-driver', name: 'Dina Driver', color: '#2563eb', workDays: [1, 2, 3, 4, 5], branchIds: ['b-ss2', 'b-kl'],
      createdAt: SAVED, updatedAt: SAVED,
    });
    const EDITED = new Date('2026-12-31T23:59:59.999Z');
    await db.update(teachers).set({ workDays: [6], branchIds: [], updatedAt: EDITED }).where(eq(teachers.id, 't-driver'));

    const [back] = await db.select().from(teachers).where(eq(teachers.id, 't-driver'));
    expect(back.workDays).toEqual([6]);
    expect(back.branchIds).toEqual([]);
    expect(back.createdAt.toISOString()).toBe('2026-03-15T16:30:45.123Z');
    expect(back.updatedAt.toISOString()).toBe('2026-12-31T23:59:59.999Z');
    expect(await storedText('Teacher', 'updatedAt', 't-driver')).toBe('2026-12-31 23:59:59.999000');
  });
});

describe('The leads list — the hand-written query', () => {
  const lead = (id: string, status: typeof leads.$inferInsert.status, minutesAfter: number, over: Partial<typeof leads.$inferInsert> = {}) => ({
    id, status, childName: `Child ${id}`, parentPhone: '0123456789', enrolmentYear: 2027,
    childDob: new Date('2022-05-01T00:00:00Z'), submittedAt: new Date(SAVED.getTime() + minutesAfter * 60_000), ...over,
  });

  beforeEach(async () => {
    await db.insert(leads).values([
      lead('l-new', 'NEW', 1),
      lead('l-contacted', 'CONTACTED', 2, { parentPhone: '+60 11-6178 8443' }),
      lead('l-enrolled', 'ENROLLED', 3),
      lead('l-lost', 'LOST', 4),
      lead('l-binned', 'NEW', 5, { deletedAt: SAVED }),
    ]);
  });

  it('lists only the open enquiries, in pipeline order, with their times unchanged', async () => {
    const list = await listLeads({ status: 'active', pageSize: '10' });
    expect(list.total).toBe(2);
    expect(list.items.map(l => [l.id, l.status])).toEqual([['l-new', 'NEW'], ['l-contacted', 'CONTACTED']]);
    expect(new Date(list.items[0].submittedAt).toISOString()).toBe('2026-03-15T16:31:45.123Z');
    expect(list.items[0].labels).toEqual([]);
  });

  it('finds an open enquiry by phone number however it was typed', async () => {
    for (const typed of ['011-6178 8443', '+601161788443', '1161788443']) {
      const list = await listLeads({ status: 'active', search: typed });
      expect(list.items.map(l => l.id), typed).toEqual(['l-contacted']);
      expect(list.total, typed).toBe(1);
    }
  });

  it('lists every enquiry not in the bin when no status is chosen, newest first', async () => {
    const list = await listLeads({});
    expect(list.total).toBe(4);
    expect(list.items.map(l => l.id)).toEqual(['l-lost', 'l-enrolled', 'l-contacted', 'l-new']);
  });
});
