import { describe, it, expect, vi } from 'vitest';
import {
  NOT_SET_UP_USER_PREFIX, VIEW_AS_FORBIDDEN, VIEW_AS_MESSAGES, VIEW_AS_READ_ONLY, VIEW_AS_UNAVAILABLE, decideViewAs, isViewAsWrite, viewAsTarget,
  type ViewAsPerson,
} from '../../services/viewAs.logic.js';

// View Staff App (ADR 0067): an admin's window sends `X-View-As: <teacherId>` and every read answers as that person,
// read-only. These are the rules on their own; auth.viewAs.test.ts proves them over real HTTP.

const stillHere = () => false;
const person = (account: ViewAsPerson['account'], resignedAt: Date | null = null): ViewAsPerson => ({ teacherId: 't-amy', resignedAt, account });
const AMY_ACCOUNT = { id: 'u-amy', email: 'amy@kindertech.test', role: 'USER', activated: true };

describe('View Staff App — which requests are view-as, and which may pass', () => {
  it('reads the viewed teacher from the header, trimmed, and treats a missing or blank header as no view-as at all', () => {
    expect(viewAsTarget(' t-amy ')).toBe('t-amy');
    expect(viewAsTarget(['t-amy', 't-ben'])).toBe('t-amy');
    expect(viewAsTarget(undefined)).toBeNull();
    expect(viewAsTarget('')).toBeNull();
    expect(viewAsTarget('   ')).toBeNull();
    expect(viewAsTarget([])).toBeNull();
  });

  it('lets only reads (GET and HEAD, in any letter case) through from a View Staff App window — every other method is a write and is refused', () => {
    for (const method of ['GET', 'get', 'HEAD', 'head', 'Get']) expect(isViewAsWrite(method, 't-amy'), method).toBe(false);
    for (const method of ['POST', 'PUT', 'PATCH', 'DELETE', 'OPTIONS', 'post', 'delete', 'TRACE']) expect(isViewAsWrite(method, 't-amy'), method).toBe(true);
  });

  it('never treats a request without the header as a view-as write, whatever its method', () => {
    for (const method of ['POST', 'PUT', 'PATCH', 'DELETE']) {
      expect(isViewAsWrite(method, undefined), method).toBe(false);
      expect(isViewAsWrite(method, ''), method).toBe(false);
    }
  });

  it('says plainly why it was refused', () => {
    expect(VIEW_AS_MESSAGES).toEqual({
      [VIEW_AS_READ_ONLY]: 'View only — nothing can be changed here.',
      [VIEW_AS_FORBIDDEN]: 'Only an admin can view someone’s staff app.',
      [VIEW_AS_UNAVAILABLE]: 'This staff app can’t be viewed.',
    });
  });
});

describe('View Staff App — who may look, and at whom', () => {
  it('refuses anyone who isn’t an admin with 403, before anyone is looked up — whatever person is passed', () => {
    const left = vi.fn(stillHere);
    for (const role of ['USER', 'TEACHER', 'HR', undefined]) {
      expect(decideViewAs(role, person(AMY_ACCOUNT), left), String(role)).toEqual({ kind: 'refuse', status: 403, code: VIEW_AS_FORBIDDEN });
    }
    expect(left).not.toHaveBeenCalled();
  });

  it('lets an Admin and a Superadmin look at a current staff member with an activated account, answering as that account', () => {
    for (const role of ['ADMIN', 'SUPERADMIN']) {
      expect(decideViewAs(role, person(AMY_ACCOUNT), stillHere), role).toEqual({
        kind: 'swap', user: { id: 'u-amy', email: 'amy@kindertech.test', role: 'USER', teacherId: 't-amy' },
      });
    }
  });

  it('answers 404 for an unknown staff id, someone who has left, and anyone whose account is an admin’s', () => {
    const unavailable = { kind: 'refuse', status: 404, code: VIEW_AS_UNAVAILABLE };
    expect(decideViewAs('ADMIN', null, stillHere)).toEqual(unavailable);
    const resignedAt = new Date('2026-11-30T00:00:00Z');
    const left = vi.fn((d: Date | null) => d !== null);
    expect(decideViewAs('ADMIN', person(AMY_ACCOUNT, resignedAt), left)).toEqual(unavailable);
    expect(left).toHaveBeenCalledWith(resignedAt);
    for (const role of ['ADMIN', 'SUPERADMIN']) {
      expect(decideViewAs('SUPERADMIN', person({ ...AMY_ACCOUNT, role }), stillHere), role).toEqual(unavailable);
      expect(decideViewAs('ADMIN', person({ ...AMY_ACCOUNT, role, activated: false }), stillHere), `${role} not activated`).toEqual(unavailable);
    }
  });

  it('still opens the app of someone with no account, or one not yet activated, as a plain staff member under an id no real account can have', () => {
    const noAccount = decideViewAs('ADMIN', person(null), stillHere);
    expect(noAccount).toEqual({ kind: 'swap', user: { id: 'view-as-no-account:t-amy', email: '', role: 'USER', teacherId: 't-amy' } });
    const notActivated = decideViewAs('ADMIN', person({ ...AMY_ACCOUNT, activated: false }), stillHere);
    expect(notActivated).toEqual({ kind: 'swap', user: { id: 'view-as-no-account:t-amy', email: 'amy@kindertech.test', role: 'USER', teacherId: 't-amy' } });
    expect(NOT_SET_UP_USER_PREFIX).toBe('view-as-no-account:');
    // A real User id is a 36-character UUID: the stand-in for a staff record (also a UUID) is longer, so it can never match one.
    const uuidRecord = { ...person(null), teacherId: '0b9c6c1e-2f4a-4d7e-9a51-3c8e2b7d4f60' };
    const standIn = decideViewAs('ADMIN', uuidRecord, stillHere);
    expect(standIn.kind === 'swap' && standIn.user.id.length).toBeGreaterThan(36);
  });
});
