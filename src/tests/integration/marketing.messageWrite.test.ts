import { describe, it, expect, beforeAll, afterAll, afterEach } from 'vitest';
import { db, pool } from '../../db/client.js';
import { aiRequests, userAuthRoles, users } from '../../db/schema.js';
import { useAiForTests } from '../../services/ai/run.js';
import type { AiJsonTask } from '../../services/ai/types.js';
import { inLanguage, placeholdersOf, usesOnlyAllowed } from '../../services/messageWrite/index.js';
import { resetTables } from './testDb.js';
import { signIn, startLiveServer, type Caller, type LiveServer } from './liveServer.js';
import { PASSWORD, activeUser } from '../fixtures/users.js';

// Message templates → Write with AI, over real HTTP with a stand-in AI: a new
// message from what the person wants, or a change to the one there — in the
// language being edited, with only the placeholders that template can fill.

const MESSAGE = '您好，这是Ten Toes Preschool。感谢您对{{childName}}的询问。您想安排参观学校吗？';
const LEADS = ['{{childName}}', '{{appointmentDate}}', '{{appointmentTime}}', '{{address}}'];
let server: LiveServer;
let marketing: Caller;
let finance: Caller;
let lastTask: AiJsonTask | null = null;
const answer = (text: string) => useAiForTests({ primary: { provider: 'fake', model: 'fake-1', runJson: async task => { lastTask = task; return { data: { text }, usage: null }; } } });
const write = (who: Caller, body: Record<string, unknown>) => who.call('POST', '/api/ai/write-message', body);

beforeAll(async () => {
  await resetTables(aiRequests, userAuthRoles, users);
  await db.insert(users).values([
    await activeUser({ id: 'u-mkt', email: 'mkt@kindertech.test', role: 'USER', authRoleId: 'builtin:MARKETING_EXECUTIVE' }),
    await activeUser({ id: 'u-fin', email: 'fin@kindertech.test', role: 'USER', authRoleId: 'builtin:ACCOUNTS_EXECUTIVE' }),
  ]);
  server = await startLiveServer();
  marketing = await signIn(server.base, 'mkt@kindertech.test', PASSWORD);
  finance = await signIn(server.base, 'fin@kindertech.test', PASSWORD);
}, 120_000);
afterEach(() => { useAiForTests(null); lastTask = null; });
afterAll(async () => { await server?.close(); await pool.end(); });

describe('Message templates — write with AI', () => {
  it('knows a message’s placeholders, whether it uses only the template’s, and whether a Chinese message is in Chinese', () => {
    expect(placeholdersOf('Hi {{ parentName }}, {{childName}} and {{childName}}')).toEqual(['{{childName}}', '{{parentName}}']);
    expect(usesOnlyAllowed('Hi {{ childName }} on {{appointmentDate}}', LEADS)).toBe(true);
    expect(usesOnlyAllowed('Hi {{parentName}}', LEADS)).toBe(false);
    expect(usesOnlyAllowed('No placeholders at all', [])).toBe(true);
    expect(inLanguage('您好 {{childName}}', 'zh')).toBe(true);
    expect(inLanguage('Hello {{childName}}', 'zh')).toBe(false);
    expect(inLanguage('Hello', 'en')).toBe(true);
  });

  it('writes a new message from what the person wants — with no message yet — telling the AI the language and placeholders', async () => {
    answer('您好！提醒您{{childName}}的参观时间是{{appointmentDate}} {{appointmentTime}}，地址：{{address}}。期待见到您！');
    const res = await write(marketing, { request: 'remind the parent about the school visit', language: 'zh', current: '', allowed: LEADS, templateName: 'Confirm Appointment' });
    expect(res.status).toBe(200);
    expect(res.body.text).toContain('{{appointmentDate}}');
    expect(lastTask?.instructions).toContain('remind the parent about the school visit');
    expect(lastTask?.instructions).toContain('Simplified Chinese');
    expect(lastTask?.instructions).toContain('{{appointmentTime}}');
    expect(lastTask?.instructions).toContain('There is no message yet');
  });

  it('changes the message there when asked — the message sent as data, nothing saved', async () => {
    answer('您好！感谢您关注{{childName}}的入学，方便安排参观吗？');
    const res = await write(marketing, { request: 'shorter', language: 'zh', current: MESSAGE, allowed: LEADS });
    expect(res.status).toBe(200);
    expect(lastTask?.documentText).toBe(MESSAGE);
  });

  it('refuses a message with a placeholder the template can’t fill, or in the wrong language — and an empty request', async () => {
    answer('您好{{parentName}}，欢迎参观。');
    expect((await write(marketing, { request: 'friendly', language: 'zh', current: '', allowed: LEADS })).status).toBe(422);
    answer('Hello {{childName}}, welcome!');
    expect((await write(marketing, { request: 'friendly', language: 'zh', current: '', allowed: LEADS })).status).toBe(422);
    expect((await write(marketing, { request: '  ', language: 'zh', current: '', allowed: LEADS })).status).toBe(400);
    expect((await write(marketing, { request: 'x', language: 'zh', current: '', allowed: ['not a placeholder'] })).status).toBe(400);
  });

  it('is for the people who edit message templates (Marketing, HR) — not, say, Finance', async () => {
    answer(MESSAGE);
    expect((await write(finance, { request: 'casual', language: 'zh', current: MESSAGE, allowed: LEADS })).status).toBe(403);
  });
});
