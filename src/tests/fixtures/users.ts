import bcrypt from 'bcryptjs';
import { users } from '../../db/schema.js';

// Test accounts for the login / activation tests, typed against the real
// `User` table. Passwords are hashed with bcrypt exactly as the app stores
// them, so login runs its real compare against a real stored hash.

export const PASSWORD = 'Correct-Horse-9';
const NOW = new Date('2026-01-01T00:00:00Z');

type UserRow = typeof users.$inferInsert;

/** A waiting invite's token, in the shape createInvite makes it: 32 random bytes as 64 lowercase hex characters. */
export const INVITE_TOKEN = '3c9e1f7a2b8d4e6f0a1c3e5b7d9f2a4c6e8b0d2f4a6c8e1b3d5f7a9c2e4b6d8f';

/** An activated account that can log in with PASSWORD. */
export async function activeUser(overrides: Partial<UserRow> = {}): Promise<UserRow> {
  return {
    id: 'user-admin',
    email: 'admin@kindertech.test',
    name: 'Ada Admin',
    passwordHash: await bcrypt.hash(PASSWORD, 10),
    role: 'ADMIN',
    activated: true,
    teacherId: null,
    createdAt: NOW,
    updatedAt: NOW,
    ...overrides,
  };
}

/** An invited account that hasn't set a password yet (as createInvite makes it). */
export function pendingInvite(overrides: Partial<UserRow> = {}): UserRow {
  return {
    id: 'user-pending',
    email: 'new.teacher@kindertech.test',
    name: '',
    passwordHash: '',
    role: 'USER',
    activated: false,
    inviteToken: INVITE_TOKEN,
    inviteExpiresAt: new Date(Date.now() + 7 * 24 * 60 * 60 * 1000),
    createdAt: NOW,
    updatedAt: NOW,
    ...overrides,
  };
}
