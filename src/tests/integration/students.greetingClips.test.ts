import { describe, it, expect, vi, beforeAll, beforeEach, afterAll } from 'vitest';
import bcrypt from 'bcryptjs';
import fs from 'fs';
import path from 'path';
import { eq } from 'drizzle-orm';
import { db, pool } from '../../db/client.js';
import {
  authRoleModules, authRoleViews, authRoles, leads, packages, positions, speechClips, studentAttendance, studentEnrollments, students,
  teachers, userAuthRoles, users,
} from '../../db/schema.js';
import { SPEECH_DIR, moveSpeechClipsPrivate } from '../../services/speechClips.service.js';
import { UPLOAD_ROOT, PRIVATE_UPLOAD_ROOT } from '../../routes/upload.routes.js';
import { resetTables } from './testDb.js';
import { anonymous, signIn, startLiveServer, type Caller, type LiveServer } from './liveServer.js';
import { seedPackages, seedStudent } from '../fixtures/students.js';

// Greeting voice clips ("Good morning, <child>!") are private files — a child's name in a voice. Over real HTTP,
// on the real app: a new clip is stored in the private folder (never the public /uploads mount); signed-in staff with
// Students play it through GET /api/students/:id/speech/audio; the attendance reader, which can't sign in, gets a
// signed link that works for 5 minutes for that one clip only; and the start-up step moves clips made while they
// were public. ElevenLabs is faked. Both upload roots point at a throwaway folder for this file only.

const ROOTS = vi.hoisted(() => {
  // Runs before any import (upload.routes reads the roots when loaded), so no imports here; the app creates both folders.
  const base = `${process.env.TEMP || process.env.TMPDIR || '/tmp'}/kc-greeting-${process.pid}-${Date.now()}`;
  process.env.UPLOAD_ROOT = `${base}/public`;
  process.env.PRIVATE_UPLOAD_ROOT = `${base}/private`;
  process.env.ELEVENLABS_VOICE_ID = 'voice-test';
  process.env.ATTENDANCE_READER_KEY = 'reader-key-test';
  return { base };
});

vi.mock('../../services/elevenlabs.service.js', () => ({
  generateSpeechWav: vi.fn(async (text: string) => ({ buffer: Buffer.from(`RIFF-fake-wav:${text}`), sampleRate: 16000 })),
}));

const NOW = new Date('2026-01-01T00:00:00Z');
const PASSWORD = 'Greeting-Pass-42';
const READER = { 'x-reader-key': 'reader-key-test', 'Content-Type': 'application/json' };
const OLD_PUBLIC_DIR = path.join(UPLOAD_ROOT, 'speech');
const LINK = /^\/api\/attendance\/speech\/([0-9a-f-]+)\/(\d+)\/([0-9a-f]{64})$/;

let server: LiveServer;
let admin: Caller;
let office: Caller; // Students module, not an admin
let teacher: Caller; // a teacher's usual access: Operation only
let mia: string;
let noClip: string;

/** A raw request (headers and bytes), with an optional session cookie. */
async function raw(p: string, cookie?: string) {
  const res = await fetch(`${server.base}${p}`, { headers: cookie ? { cookie } : {} });
  const bytes = Buffer.from(await res.arrayBuffer());
  return { status: res.status, type: res.headers.get('content-type') ?? '', cache: res.headers.get('cache-control') ?? '', bytes, json: () => JSON.parse(bytes.toString('utf8')) };
}
const generate = (studentId: string, text = 'Good morning, Mia!') => admin.call('POST', `/api/students/${studentId}/speech`, { text });
async function scan(rfid: string) {
  const res = await fetch(`${server.base}/api/attendance/scan`, { method: 'POST', headers: READER, body: JSON.stringify({ rfid }) });
  return { status: res.status, body: await res.json() as { speechUrl: string | null } };
}
const clipRow = async (studentId: string) => (await db.select().from(speechClips).where(eq(speechClips.studentId, studentId)))[0];
const listDir = (d: string) => (fs.existsSync(d) ? fs.readdirSync(d) : []);

beforeAll(async () => {
  await resetTables(speechClips, studentAttendance, studentEnrollments, students, leads, packages,
    userAuthRoles, users, teachers, positions, authRoleViews, authRoleModules, authRoles);
  await seedPackages();
  mia = await seedStudent({ enrollments: [{ start: '2025-01-06' }] });
  noClip = await seedStudent({ enrollments: [{ start: '2025-01-06' }] });
  await db.update(students).set({ rfid: 'CARD-MIA' }).where(eq(students.id, mia));
  await db.update(students).set({ rfid: 'CARD-NOCLIP' }).where(eq(students.id, noClip));
  await db.insert(authRoles).values([
    { id: 'role-students', name: 'Students only', createdAt: NOW, updatedAt: NOW },
    { id: 'role-teacher', name: 'Teacher', createdAt: NOW, updatedAt: NOW },
  ]);
  await db.insert(authRoleModules).values([
    { id: 'arm-students', authRoleId: 'role-students', module: 'STUDENTS', createdAt: NOW },
    { id: 'arm-teacher-op', authRoleId: 'role-teacher', module: 'OPERATION', createdAt: NOW },
  ]);
  const passwordHash = await bcrypt.hash(PASSWORD, 4);
  const user = (id: string, email: string, extra: Partial<typeof users.$inferInsert>) => ({
    id, email, name: id, passwordHash, role: 'USER', activated: true, createdAt: NOW, updatedAt: NOW, ...extra,
  }) as typeof users.$inferInsert;
  await db.insert(users).values([
    user('u-admin', 'ada@kindertech.test', { role: 'ADMIN' }),
    user('u-office', 'olga.office@kindertech.test', { authRoleId: 'role-students' }),
    user('u-teacher', 'tess.teacher@kindertech.test', { authRoleId: 'role-teacher' }),
  ]);
  server = await startLiveServer();
  admin = await signIn(server.base, 'ada@kindertech.test', PASSWORD);
  office = await signIn(server.base, 'olga.office@kindertech.test', PASSWORD);
  teacher = await signIn(server.base, 'tess.teacher@kindertech.test', PASSWORD);
}, 60_000);
afterAll(async () => {
  await server?.close();
  await pool.end();
  fs.rmSync(ROOTS.base, { recursive: true, force: true });
});

describe('Greeting clips — stored privately', () => {
  beforeEach(async () => { await resetTables(speechClips, studentAttendance); });

  it('keeps a new greeting in the private folder, never under the public uploads, and records only its file name', async () => {
    expect(SPEECH_DIR).toBe(path.join(PRIVATE_UPLOAD_ROOT, 'speech'));
    const res = await generate(mia);
    expect(res.status).toBe(200);
    const row = await clipRow(mia);
    expect(row.filePath).toMatch(/^[0-9a-f-]{36}\.wav$/);
    expect(row.filePath).not.toContain('/uploads/');
    expect(fs.readFileSync(path.join(SPEECH_DIR, row.filePath), 'utf8')).toBe('RIFF-fake-wav:Good morning, Mia!');
    expect(listDir(OLD_PUBLIC_DIR)).toEqual([]);
    // The public mount can't serve it.
    expect((await raw(`/uploads/speech/${row.filePath}`)).status).toBe(404);
  });

  it('never tells the page where a clip is stored — only its id, words and when it was made', async () => {
    const made = await generate(mia);
    expect(Object.keys(made.body.clip).sort()).toEqual(['createdAt', 'id', 'text']);
    expect(made.body.clip.text).toBe('Good morning, Mia!');
    const read = await admin.call('GET', `/api/students/${mia}/speech`);
    expect(read.status).toBe(200);
    expect(Object.keys(read.body.clip).sort()).toEqual(['createdAt', 'id', 'text']);
    expect(read.body.clip.id).toBe(made.body.clip.id);
    expect(JSON.stringify(read.body)).not.toMatch(/filePath|\.wav/);
  });

  it('deletes the old clip’s file when a greeting is made again', async () => {
    await generate(mia, 'Hello, Mia!');
    const first = (await clipRow(mia)).filePath;
    await generate(mia, 'Good morning, Mia!');
    const second = (await clipRow(mia)).filePath;
    expect(second).not.toBe(first);
    expect(fs.existsSync(path.join(SPEECH_DIR, second))).toBe(true);
    await vi.waitFor(() => expect(fs.existsSync(path.join(SPEECH_DIR, first))).toBe(false));
  });
});

describe('Greeting clips — staff play them signed in', () => {
  beforeEach(async () => { await resetTables(speechClips, studentAttendance); });

  it('plays the clip to an admin as private, uncached-by-others audio', async () => {
    await generate(mia);
    const res = await raw(`/api/students/${mia}/speech/audio`, admin.cookie);
    expect(res.status).toBe(200);
    expect(res.type).toMatch(/^audio\/wav/);
    expect(res.cache).toMatch(/^private/);
    expect(res.bytes.toString('utf8')).toBe('RIFF-fake-wav:Good morning, Mia!');
  });

  it('plays it to staff with the Students module, who still can’t make a new one', async () => {
    await generate(mia);
    expect((await raw(`/api/students/${mia}/speech/audio`, office.cookie)).status).toBe(200);
    expect((await office.call('POST', `/api/students/${mia}/speech`, { text: 'Hi' })).status).toBe(403);
  });

  it('refuses someone not signed in, and a teacher without the Students module', async () => {
    await generate(mia);
    expect((await raw(`/api/students/${mia}/speech/audio`)).status).toBe(401);
    expect((await raw(`/api/students/${mia}/speech/audio`, teacher.cookie)).status).toBe(403);
    expect((await anonymous(server.base).call('GET', `/api/students/${mia}/speech`)).status).toBe(401);
  });

  it('answers “not found” for a child with no greeting', async () => {
    const res = await raw(`/api/students/no-such-student/speech/audio`, admin.cookie);
    expect(res.status).toBe(404);
    expect(res.json().message).toBe('No greeting clip yet.');
  });

  it('says plainly when the clip’s file is gone from the server', async () => {
    await generate(mia);
    fs.rmSync(path.join(SPEECH_DIR, (await clipRow(mia)).filePath));
    const res = await raw(`/api/students/${mia}/speech/audio`, admin.cookie);
    expect(res.status).toBe(404);
    expect(res.json()).toEqual({ message: 'This file is no longer on the server.', code: 'FILE_MISSING' });
  });
});

describe('Greeting clips — the attendance reader’s signed link', () => {
  beforeEach(async () => { await resetTables(speechClips, studentAttendance); });

  it('hands the reader a signed link for the child’s clip that plays with no login', async () => {
    await generate(mia);
    const { status, body } = await scan('CARD-MIA');
    expect(status).toBe(200);
    const m = body.speechUrl!.match(LINK);
    expect(m, body.speechUrl ?? 'null').not.toBeNull();
    expect(m![1]).toBe((await clipRow(mia)).id);
    const res = await raw(body.speechUrl!);
    expect(res.status).toBe(200);
    expect(res.type).toMatch(/^audio\/wav/);
    expect(res.bytes.toString('utf8')).toBe('RIFF-fake-wav:Good morning, Mia!');
  });

  it('gives no link for a child with no greeting', async () => {
    const { status, body } = await scan('CARD-NOCLIP');
    expect(status).toBe(200);
    expect(body.speechUrl).toBeNull();
  });

  it('refuses a link whose signature was changed, or that was moved to another child’s clip', async () => {
    await generate(mia);
    await generate(noClip, 'Good morning, Noor!');
    const url = (await scan('CARD-MIA')).body.speechUrl!;
    const [, clipId, exp, sig] = url.match(LINK)!;
    const flipped = `${sig.slice(0, -1)}${sig.endsWith('0') ? '1' : '0'}`;
    const tampered = await raw(`/api/attendance/speech/${clipId}/${exp}/${flipped}`);
    expect(tampered.status).toBe(403);
    expect(tampered.json().message).toBe('This link has expired or isn’t valid.');
    const otherClip = (await clipRow(noClip)).id;
    expect((await raw(`/api/attendance/speech/${otherClip}/${exp}/${sig}`)).status).toBe(403);
    // Stretching the expiry breaks the signature too.
    expect((await raw(`/api/attendance/speech/${clipId}/${Number(exp) + 3600}/${sig}`)).status).toBe(403);
  });

  it('stops a link working after 5 minutes', async () => {
    await generate(mia);
    vi.useFakeTimers({ toFake: ['Date'] });
    try {
      const start = new Date('2026-12-15T01:00:00.000Z');
      vi.setSystemTime(start);
      const url = (await scan('CARD-MIA')).body.speechUrl!;
      expect(Number(url.match(LINK)![2])).toBe(start.getTime() / 1000 + 300);
      vi.setSystemTime(start.getTime() + 299_000);
      expect((await raw(url)).status).toBe(200);
      vi.setSystemTime(start.getTime() + 300_000);
      expect((await raw(url)).status).toBe(403);
      vi.setSystemTime(start.getTime() + 3_600_000);
      expect((await raw(url)).status).toBe(403);
    } finally {
      vi.useRealTimers();
    }
  });

  it('answers “not found” for a link to a clip that has since been made again', async () => {
    await generate(mia, 'Hello, Mia!');
    const old = (await scan('CARD-MIA')).body.speechUrl!;
    await generate(mia, 'Good morning, Mia!');
    const res = await raw(old);
    expect(res.status).toBe(404);
    expect(res.json().message).toBe('Greeting clip not found.');
    // The fresh scan's link plays the new clip.
    expect((await raw((await scan('CARD-MIA')).body.speechUrl!)).bytes.toString('utf8')).toBe('RIFF-fake-wav:Good morning, Mia!');
  });
});

describe('Greeting clips — moving clips made while they were public (start-up)', () => {
  const oldRow = (id: string, studentId: string, name: string) => ({
    id, studentId, text: 'Good morning!', voiceId: 'v', filePath: `/uploads/speech/${name}`, createdAt: NOW, updatedAt: NOW,
  });
  beforeEach(async () => {
    await resetTables(speechClips);
    fs.rmSync(OLD_PUBLIC_DIR, { recursive: true, force: true });
    for (const f of listDir(SPEECH_DIR)) fs.rmSync(path.join(SPEECH_DIR, f), { force: true });
  });

  it('moves an old public clip into the private folder and keeps only its file name', async () => {
    fs.mkdirSync(OLD_PUBLIC_DIR, { recursive: true });
    fs.writeFileSync(path.join(OLD_PUBLIC_DIR, 'old-1.wav'), 'RIFF-old-one');
    await db.insert(speechClips).values(oldRow('clip-old-1', mia, 'old-1.wav'));
    expect(await moveSpeechClipsPrivate()).toEqual({ moved: 1, missing: 0, orphans: 0 });
    expect((await clipRow(mia)).filePath).toBe('old-1.wav');
    expect(fs.readFileSync(path.join(SPEECH_DIR, 'old-1.wav'), 'utf8')).toBe('RIFF-old-one');
    expect(fs.existsSync(OLD_PUBLIC_DIR)).toBe(false);
    // …and staff can play it from its new home.
    expect((await raw(`/api/students/${mia}/speech/audio`, admin.cookie)).bytes.toString('utf8')).toBe('RIFF-old-one');
  });

  it('changes nothing when it runs a second time', async () => {
    fs.mkdirSync(OLD_PUBLIC_DIR, { recursive: true });
    fs.writeFileSync(path.join(OLD_PUBLIC_DIR, 'old-1.wav'), 'RIFF-old-one');
    await db.insert(speechClips).values(oldRow('clip-old-1', mia, 'old-1.wav'));
    await moveSpeechClipsPrivate();
    expect(await moveSpeechClipsPrivate()).toEqual({ moved: 0, missing: 0, orphans: 0 });
    expect((await clipRow(mia)).filePath).toBe('old-1.wav');
    expect(fs.readFileSync(path.join(SPEECH_DIR, 'old-1.wav'), 'utf8')).toBe('RIFF-old-one');
  });

  it('finishes a move that stopped after copying — the private copy is kept, the row and public file are dealt with', async () => {
    fs.mkdirSync(OLD_PUBLIC_DIR, { recursive: true });
    fs.writeFileSync(path.join(OLD_PUBLIC_DIR, 'old-1.wav'), 'RIFF-old-one');
    fs.writeFileSync(path.join(SPEECH_DIR, 'old-1.wav'), 'RIFF-old-one');
    await db.insert(speechClips).values(oldRow('clip-old-1', mia, 'old-1.wav'));
    expect(await moveSpeechClipsPrivate()).toEqual({ moved: 1, missing: 0, orphans: 0 });
    expect((await clipRow(mia)).filePath).toBe('old-1.wav');
    expect(fs.existsSync(path.join(OLD_PUBLIC_DIR, 'old-1.wav'))).toBe(false);
  });

  it('still rewrites the row when the old file is already gone, without stopping', async () => {
    await db.insert(speechClips).values(oldRow('clip-gone', mia, 'gone.wav'));
    expect(await moveSpeechClipsPrivate()).toEqual({ moved: 0, missing: 1, orphans: 0 });
    expect((await clipRow(mia)).filePath).toBe('gone.wav');
    // The page then says the file is gone (and an admin regenerates).
    expect((await raw(`/api/students/${mia}/speech/audio`, admin.cookie)).json().code).toBe('FILE_MISSING');
  });

  it('deletes leftover public clips that no row points to', async () => {
    fs.mkdirSync(OLD_PUBLIC_DIR, { recursive: true });
    fs.writeFileSync(path.join(OLD_PUBLIC_DIR, 'stray.wav'), 'RIFF-stray');
    fs.writeFileSync(path.join(OLD_PUBLIC_DIR, 'STRAY2.WAV'), 'RIFF-stray');
    fs.writeFileSync(path.join(OLD_PUBLIC_DIR, 'readme.txt'), 'not a clip');
    expect(await moveSpeechClipsPrivate()).toEqual({ moved: 0, missing: 0, orphans: 2 });
    expect(listDir(OLD_PUBLIC_DIR)).toEqual(['readme.txt']);
  });

  it('replaces a half-copied file left by an interrupted move with the full clip', async () => {
    fs.mkdirSync(OLD_PUBLIC_DIR, { recursive: true });
    fs.writeFileSync(path.join(OLD_PUBLIC_DIR, 'old-2.wav'), 'RIFF-the-whole-clip');
    fs.writeFileSync(path.join(SPEECH_DIR, 'old-2.wav.part'), 'RIFF-th');
    await db.insert(speechClips).values(oldRow('clip-old-2', mia, 'old-2.wav'));
    expect(await moveSpeechClipsPrivate()).toEqual({ moved: 1, missing: 0, orphans: 0 });
    expect(fs.readFileSync(path.join(SPEECH_DIR, 'old-2.wav'), 'utf8')).toBe('RIFF-the-whole-clip');
    expect(listDir(SPEECH_DIR)).toEqual(['old-2.wav']);
  });

  it('does nothing on a server whose public and private folders are the same, so no clip loses its only copy', async () => {
    fs.mkdirSync(OLD_PUBLIC_DIR, { recursive: true });
    fs.writeFileSync(path.join(OLD_PUBLIC_DIR, 'old-1.wav'), 'RIFF-old-one');
    fs.writeFileSync(path.join(OLD_PUBLIC_DIR, 'stray.wav'), 'RIFF-stray');
    await db.insert(speechClips).values(oldRow('clip-old-1', mia, 'old-1.wav'));
    const privateRoot = process.env.PRIVATE_UPLOAD_ROOT;
    process.env.PRIVATE_UPLOAD_ROOT = process.env.UPLOAD_ROOT; // the misconfiguration
    vi.resetModules();
    try {
      const fresh = await import('../../services/speechClips.service.js');
      const freshDb = await import('../../db/client.js');
      try {
        expect(fresh.SPEECH_DIR).toBe(OLD_PUBLIC_DIR);
        expect(await fresh.moveSpeechClipsPrivate()).toEqual({ moved: 0, missing: 0, orphans: 0 });
      } finally {
        await freshDb.pool.end();
      }
    } finally {
      process.env.PRIVATE_UPLOAD_ROOT = privateRoot;
    }
    expect((await clipRow(mia)).filePath).toBe('/uploads/speech/old-1.wav');
    expect(listDir(OLD_PUBLIC_DIR).sort()).toEqual(['old-1.wav', 'stray.wav']);
  });
});
