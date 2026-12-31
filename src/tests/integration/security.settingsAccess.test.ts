import { describe, it, expect, beforeAll, afterAll } from 'vitest';
import { db, pool } from '../../db/client.js';
import { systemSettings, userAuthRoles, users } from '../../db/schema.js';
import { resetTables } from './testDb.js';
import { signIn, startLiveServer, type Caller, type LiveServer } from './liveServer.js';
import { PASSWORD, activeUser } from '../fixtures/users.js';

// Everyone can open Settings, but only change their own area's settings
// (constants/settingKeyAccess.ts) — over real HTTP, signed in as each role.

let server: LiveServer;
const as: Record<string, Caller> = {};
let admin: Caller;
const ROLES = {
  marketing: 'builtin:MARKETING_EXECUTIVE', finance: 'builtin:ACCOUNTS_EXECUTIVE', analyst: 'builtin:ANALYST', lead: 'builtin:TEAM_LEAD',
  hrm: 'builtin:HR_MANAGER', director: 'builtin:HR_DIRECTOR', teacher: 'builtin:TEACHER',
};

beforeAll(async () => {
  await resetTables(systemSettings, userAuthRoles, users);
  for (const [who, role] of Object.entries(ROLES)) {
    await db.insert(users).values(await activeUser({ id: `u-${who}`, email: `${who}@kindertech.test`, role: 'USER', authRoleId: role }));
  }
  await db.insert(users).values(await activeUser({ id: 'u-admin', email: 'admin@kindertech.test', role: 'ADMIN' }));
  server = await startLiveServer();
  for (const who of Object.keys(ROLES)) as[who] = await signIn(server.base, `${who}@kindertech.test`, PASSWORD);
  admin = await signIn(server.base, 'admin@kindertech.test', PASSWORD);
}, 120_000);
afterAll(async () => { await server?.close(); await pool.end(); });

const save = (who: string, key: string, value: unknown) => as[who].call('PATCH', `/api/settings/${key}`, { value });

describe('Settings — each area changes only its own settings', () => {
  it('lets Marketing change CRM and parent message settings, and nothing else', async () => {
    expect((await save('marketing', 'appointment_duration_minutes', 45)).status).toBe(200);
    expect((await save('marketing', 'whatsapp_template_zh', '你好')).status).toBe(200);
    for (const key of ['profit_share_percent', 'company_vision', 'interview_wa_template', 'onboarding_tasks']) {
      expect((await save('marketing', key, 1)).status, key).toBe(403);
    }
  });

  it('lets those who run the pool reports change the finance ratios — not Finance-only staff or Marketing', async () => {
    expect((await save('analyst', 'profit_share_percent', 0.1)).status).toBe(200);
    expect((await save('finance', 'profit_share_percent', 0.1)).status).toBe(403);
    expect((await save('analyst', 'appointment_duration_minutes', 30)).status).toBe(403);
  });

  it('keeps recruitment, appraisal set-up and pay settings for HR with the matching functions — not a Team Lead', async () => {
    for (const [key, value] of [['appraisal_score_bands', []], ['interview_duration_minutes', 60]] as const) {
      expect((await save('lead', key, value)).status, key).toBe(403);
      expect((await save('hrm', key, value)).status, key).toBe(200);
    }
    // Pay settings: the HR Director only — not an HR Manager.
    expect((await save('hrm', 'epf_rate_above', 12)).status).toBe(403);
    expect((await save('director', 'epf_rate_above', 12)).status).toBe(200);
  });

  it('keeps unlisted and company-wide settings Admin-only, and never lets a teacher change any', async () => {
    for (const who of Object.keys(ROLES)) {
      expect((await save(who, 'company_vision', 'x')).status, who).toBe(403);
      expect((await save(who, 'some_new_setting', 'x')).status, who).toBe(403);
    }
    expect((await save('teacher', 'appointment_duration_minutes', 45)).status).toBe(403);
  });

  it('refuses the vision with its Chinese text and the missions in their new shape from everyone who isn’t an admin (AC-CO-1)', async () => {
    for (const who of Object.keys(ROLES)) {
      expect((await save(who, 'company_vision', { text: 'Mine', zh: '我的' })).status, who).toBe(403);
      expect((await save(who, 'company_missions', [{ text: 'Mine', title: 'Me', icon: 'people' }])).status, who).toBe(403);
    }
  });

  it('lets each area change its own catalogs: Marketing the programmes, HR the career missions, Finance the cost groups', async () => {
    expect((await as.marketing.call('PUT', '/api/packages/programmes', { programmes: [] })).status).not.toBe(403);
    expect((await as.hrm.call('POST', '/api/career-missions', {})).status).not.toBe(403);
    // The school's missions are HR Manager and above — a Team Lead only sets them for their team.
    expect((await as.lead.call('POST', '/api/career-missions', {})).status).toBe(403);
    expect((await as.lead.call('POST', '/api/mission-categories', {})).status).toBe(403);
    expect((await as.finance.call('POST', '/api/operating-cost/groups', {})).status).not.toBe(403);
    expect((await as.teacher.call('POST', '/api/career-missions', {})).status).toBe(403);
    expect((await as.marketing.call('POST', '/api/operating-cost/groups', {})).status).toBe(403);
  });
});

// A setting's name comes from the address, so it can be one of the names every JavaScript object already has
// (`constructor`, `toString`, `__proto__`). Looking it up must never find those: an unguarded error there stops the
// whole server, for everyone.
const BUILT_IN_NAMES = ['constructor', 'toString', '__proto__', 'hasOwnProperty'];

describe('Settings — a setting named like something every object has', () => {
  it('tells a staff member “That setting isn’t part of your access.” for constructor, toString, __proto__ and hasOwnProperty — and the server keeps answering', async () => {
    for (const key of BUILT_IN_NAMES) {
      const r = await save('marketing', key, 'x');
      expect(r.status, key).toBe(403);
      expect(r.body.message, key).toBe('That setting isn’t part of your access.');
      expect((await as.marketing.call('GET', '/api/settings')).status, `after ${key}`).toBe(200);
    }
  }, 30_000);

  it('gives an admin an ordinary answer for those names, never a server error — and the server keeps answering', async () => {
    for (const key of BUILT_IN_NAMES) {
      const r = await admin.call('PATCH', `/api/settings/${key}`, { value: 'x' });
      expect(r.status, `${key}: ${JSON.stringify(r.body)}`).toBeLessThan(500);
      expect((await admin.call('GET', '/api/settings')).status, `after ${key}`).toBe(200);
    }
  }, 30_000);
});
