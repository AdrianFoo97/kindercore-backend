import { describe, it, expect, beforeEach, afterEach, vi } from 'vitest';
import net from 'node:net';

// The invite email (utils/email.ts — the app's only use of nodemailer), sent for real through nodemailer to a tiny
// SMTP stand-in on this machine. Pinned when nodemailer went 10.6.1 → 10.6.7 (2026-12-15): a sent invite answers true,
// and an invite the mail server won't take answers false — so "Invite staff" still works, it just says the email
// didn't go (the controller never fails the invite on it).

type Mode = 'accept' | 'hang-up';
const SMTP_KEYS = ['SMTP_HOST', 'SMTP_PORT', 'SMTP_USER', 'SMTP_PASS'] as const;
let saved: Partial<Record<(typeof SMTP_KEYS)[number], string>>;
let server: net.Server | undefined;

/** A minimal SMTP server: takes a whole message ('accept') or drops every connection at once ('hang-up'). */
async function fakeSmtp(mode: Mode): Promise<{ port: number; received: string[] }> {
  const received: string[] = [];
  server = net.createServer(socket => {
    if (mode === 'hang-up') { socket.destroy(); return; }
    let inData = false;
    let buffer = '';
    socket.write('220 fake.smtp ESMTP\r\n');
    socket.on('data', chunk => {
      buffer += chunk.toString('utf8');
      if (inData) {
        const end = buffer.indexOf('\r\n.\r\n');
        if (end === -1) return;
        received.push(buffer.slice(0, end));
        buffer = buffer.slice(end + 5);
        inData = false;
        socket.write('250 2.0.0 queued\r\n');
      }
      let nl: number;
      while (!inData && (nl = buffer.indexOf('\r\n')) !== -1) {
        const line = buffer.slice(0, nl);
        buffer = buffer.slice(nl + 2);
        const verb = line.split(' ')[0].toUpperCase();
        if (verb === 'EHLO') socket.write('250-fake.smtp\r\n250 AUTH PLAIN LOGIN\r\n');
        else if (verb === 'AUTH') socket.write('235 2.7.0 accepted\r\n');
        else if (verb === 'DATA') { inData = true; socket.write('354 go ahead\r\n'); }
        else if (verb === 'QUIT') { socket.write('221 bye\r\n'); socket.end(); }
        else socket.write('250 OK\r\n');
      }
    });
  });
  await new Promise<void>(resolve => server!.listen(0, '127.0.0.1', resolve));
  return { port: (server!.address() as net.AddressInfo).port, received };
}

/** utils/email.ts loaded afresh, after the SMTP settings below are in place (it reads them once, on load). */
async function emailModule(smtp: { port: number } | null) {
  for (const k of SMTP_KEYS) delete process.env[k];
  if (smtp) Object.assign(process.env, { SMTP_HOST: '127.0.0.1', SMTP_PORT: String(smtp.port), SMTP_USER: 'office@kindertech.test', SMTP_PASS: 'not-a-real-password' });
  vi.resetModules();
  return import('../../utils/email.js');
}

beforeEach(() => {
  saved = Object.fromEntries(SMTP_KEYS.map(k => [k, process.env[k]]));
  vi.spyOn(console, 'log').mockImplementation(() => {});
});
afterEach(async () => {
  vi.restoreAllMocks();
  for (const k of SMTP_KEYS) { if (saved[k] === undefined) delete process.env[k]; else process.env[k] = saved[k]; }
  await new Promise<void>(resolve => (server ? server.close(() => resolve()) : resolve()));
  server = undefined;
});

describe('The staff invite email', () => {
  it('sends the invite to the new staff member with their set-up link, and says it was sent', async () => {
    const smtp = await fakeSmtp('accept');
    const { sendInviteEmail } = await emailModule(smtp);
    expect(await sendInviteEmail('nina@kindertech.test', 'https://app.example.test/setup?token=abc123', 'USER')).toBe(true);
    expect(smtp.received).toHaveLength(1);
    const mail = smtp.received[0];
    expect(mail).toMatch(/^To: nina@kindertech\.test$/m);
    expect(mail).toMatch(/^Subject: You're invited to KinderTech$/m);
    expect(mail).toContain('setup?token=3Dabc123'); // quoted-printable: "=" is written "=3D"
  });

  it('says the invite email was not sent when the mail server refuses it — without failing', async () => {
    const smtp = await fakeSmtp('hang-up');
    const { sendInviteEmail } = await emailModule(smtp);
    await expect(sendInviteEmail('nina@kindertech.test', 'https://app.example.test/setup?token=abc123', 'USER')).resolves.toBe(false);
  });

  it('says the invite email was not sent when no mail server is set up', async () => {
    const { sendInviteEmail } = await emailModule(null);
    expect(await sendInviteEmail('nina@kindertech.test', 'https://app.example.test/setup?token=abc123', 'USER')).toBe(false);
  });
});
