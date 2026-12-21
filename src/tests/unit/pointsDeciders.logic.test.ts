import { describe, it, expect } from 'vitest';
import { decidersFor, managersOf, type DeciderAccount, type StaffFact } from '../../services/pointsDeciders.logic.js';

// Who decides a colleague's points request (ADR 0045 "Who decides"; points-rewards.md BR-PTS-168 to 170; AC-PTS-185, 188 to 190 —
// the rule on its own, no database): the nearest manager above the colleague who can sign in, is current staff, holds
// "Grant points" and didn't ask; else every admin who can sign in, except the one who asked and the colleague; else nobody.
//
//   Aisyah (t-ai) → Siti (t-siti) → Priya (t-priya) → nobody. Mei (t-mei) asks. Ada (u-ada) and Abu (u-abu) are admins.

const staffFact = (reportsTo: string | null, over: Partial<StaffFact> = {}): StaffFact => ({ reportsTo, current: true, left: false, ...over });
const account = (userId: string, teacherId: string | null, over: Partial<DeciderAccount> = {}): DeciderAccount =>
  ({ userId, teacherId, admin: false, canSignIn: true, holdsGrant: true, ...over });
const ADA = account('u-ada', null, { admin: true });
const ABU = account('u-abu', 't-abu', { admin: true });

/** The school, with any record or sign-in changed by `over`. */
function school(over: { staff?: Record<string, StaffFact>; accounts?: Record<string, DeciderAccount | null>; admins?: DeciderAccount[] } = {}) {
  const staff = new Map(Object.entries({
    't-ai': staffFact('t-siti'), 't-siti': staffFact('t-priya'), 't-priya': staffFact(null), 't-mei': staffFact(null), 't-abu': staffFact(null),
    ...over.staff,
  }));
  const accounts = { 't-siti': account('u-siti', 't-siti'), 't-priya': account('u-priya', 't-priya'), 't-mei': account('u-mei', 't-mei'), ...over.accounts };
  const accountOf = new Map(Object.entries(accounts).filter((e): e is [string, DeciderAccount] => e[1] !== null));
  return { staff, accountOf, admins: over.admins ?? [ADA, ABU] };
}
const decide = (facts = school(), colleague = 't-ai', requester = 'u-mei') => decidersFor(colleague, requester, facts);
const LINE = (userId: string) => ({ via: 'line', userIds: [userId] });
const ADMINS = { via: 'admins', userIds: ['u-ada', 'u-abu'] };

describe('Who decides a colleague’s points request — someone in their line', () => {
  it('is the nearest manager above the colleague, only that one, when they may grant (AC-PTS-185)', () => {
    expect(decide()).toEqual(LINE('u-siti'));
  });

  it('skips the nearest manager when they are the one who asked, and goes on up (AC-PTS-189)', () => {
    expect(decide(school(), 't-ai', 'u-siti')).toEqual(LINE('u-priya'));
  });

  it('skips a manager without “Grant points”, one who can’t sign in (not activated, or left) and one who isn’t current staff (AC-PTS-190)', () => {
    const skipped: [string, Parameters<typeof school>[0]][] = [
      ['no Grant points', { accounts: { 't-siti': account('u-siti', 't-siti', { holdsGrant: false }) } }],
      ['can’t sign in', { accounts: { 't-siti': account('u-siti', 't-siti', { canSignIn: false }) } }],
      ['not current staff', { staff: { 't-siti': staffFact('t-priya', { current: false }) } }],
      ['left', { staff: { 't-siti': staffFact('t-priya', { current: false, left: true }) } }],
      ['no sign-in at all', { accounts: { 't-siti': null } }],
    ];
    for (const [why, over] of skipped) expect(decide(school(over)), why).toEqual(LINE('u-priya'));
  });

  it('goes past a manager it skips to someone further up, never back down', () => {
    // Siti asks, and Priya can't grant: nobody above Priya, so the admins.
    expect(decide(school({ accounts: { 't-priya': account('u-priya', 't-priya', { holdsGrant: false }) } }), 't-ai', 'u-siti')).toEqual(ADMINS);
  });

  it('stops on a loop in Reports-to, or someone set to report to themselves, and goes to the admins', () => {
    const loop = school({
      staff: { 't-ai': staffFact('t-siti'), 't-siti': staffFact('t-ai') },
      accounts: { 't-siti': account('u-siti', 't-siti', { holdsGrant: false }), 't-ai': account('u-ai', 't-ai') },
    });
    expect(decide(loop)).toEqual(ADMINS);
    expect(decide(school({ staff: { 't-ai': staffFact('t-ai') }, accounts: { 't-ai': account('u-ai', 't-ai') } }))).toEqual(ADMINS);
  });
});

describe('Who decides a colleague’s points request — the admins, when nobody in the line can', () => {
  it('is every admin who can sign in when the colleague has no Reports-to (AC-PTS-188)', () => {
    expect(decide(school({ staff: { 't-ai': staffFact(null) } }))).toEqual(ADMINS);
  });

  it('leaves out the admin who asked and an admin who is the colleague', () => {
    const facts = school({ staff: { 't-ai': staffFact(null) } });
    expect(decide(facts, 't-ai', 'u-ada')).toEqual({ via: 'admins', userIds: ['u-abu'] });
    expect(decide(facts, 't-abu')).toEqual({ via: 'admins', userIds: ['u-ada'] });
  });

  it('leaves out an admin who can’t sign in — also one whose staff record has left — and a sign-in that isn’t an admin', () => {
    const facts = school({
      staff: { 't-ai': staffFact(null) },
      admins: [ADA, account('u-abu', 't-abu', { admin: true, canSignIn: false }), account('u-hr', 't-hr', { admin: false })],
    });
    expect(decide(facts)).toEqual({ via: 'admins', userIds: ['u-ada'] });
  });

  it('is nobody (null) when no admin is left either', () => {
    expect(decide(school({ staff: { 't-ai': staffFact(null) }, admins: [account('u-ada', null, { admin: true, canSignIn: false })] }))).toBeNull();
    expect(decide(school({ staff: { 't-ai': staffFact(null) } }), 't-ai', 'u-ada')).toEqual({ via: 'admins', userIds: ['u-abu'] });
    expect(decide(school({ staff: { 't-ai': staffFact(null) }, admins: [ADA] }), 't-ai', 'u-ada')).toBeNull();
  });
});

describe('Who decides a colleague’s points request — nobody', () => {
  it('for a colleague who isn’t current staff, has left or has no staff record, even with a manager who could', () => {
    for (const [why, facts] of [
      ['not current', school({ staff: { 't-ai': staffFact('t-siti', { current: false }) } })],
      ['left', school({ staff: { 't-ai': staffFact('t-siti', { current: false, left: true }) } })],
    ] as const) expect(decide(facts), why).toBeNull();
    expect(decide(school(), 't-nobody')).toBeNull();
  });
});

describe('The managers whose “Grant points” matters', () => {
  it('are everyone above each colleague, each once, and never the colleagues themselves', () => {
    const { staff } = school({ staff: { 't-mei': staffFact('t-priya'), 't-loop': staffFact('t-loop') } });
    expect([...managersOf(['t-ai', 't-mei', 't-ai', 't-loop'], staff)].sort()).toEqual(['t-priya', 't-siti']);
    expect([...managersOf([], staff)]).toEqual([]);
  });
});
