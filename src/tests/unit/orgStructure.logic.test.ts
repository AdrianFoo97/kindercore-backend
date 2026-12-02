import { describe, it, expect } from 'vitest';
import { careerLadder, entryTiers, inHeadlessDepartment, nextOnLadder, personReportsToProblem, reportingProblem, type DepartmentHeads } from '../../services/orgStructure.logic.js';

// Organisational structure: who each position may report to.
// Management: Principal (head, 6) ← Shadow Principal (5). Academic: Supervisor (head, 4) ← Senior EI (3), Junior EI (2).

const pos = (positionId: string, departmentId: string, titleWeight: number, reportsToPositionId: string | null = null) =>
  ({ positionId, departmentId, titleWeight, reportsToPositionId });
const all = [
  pos('EP', 'MGMT', 6), pos('SP', 'MGMT', 5, 'EP'),
  pos('SV', 'ACAD', 4, 'SP'), pos('SEI', 'ACAD', 3, 'SV'), pos('EI', 'ACAD', 2, 'SV'),
  pos('STAFF', 'SUPPORT', 1),
];
const heads: DepartmentHeads = new Map([['MGMT', 'EP'], ['ACAD', 'SV'], ['SUPPORT', null]]);
const self = (id: string) => all.find(p => p.positionId === id)!;

describe('Organisational structure — reporting lines', () => {
  it('lets a position report to a higher-ranked one in its own department, and a head to another department', () => {
    expect(reportingProblem(all, heads, self('EI'), 'SEI')).toBeNull();
    expect(reportingProblem(all, heads, self('SP'), 'EP')).toBeNull();
    // Academic's head reports into Management.
    expect(reportingProblem(all, heads, self('SV'), 'EP')).toBeNull();
    // The very top, and a department with no head yet, may report to nobody.
    expect(reportingProblem(all, heads, self('EP'), null)).toBeNull();
    expect(reportingProblem(all, heads, self('STAFF'), null)).toBeNull();
  });

  it('keeps everyone but the head inside a department with a head, and only reporting upwards', () => {
    expect(reportingProblem(all, heads, self('SEI'), 'EP')).toBe('It reports within its own department — only the department’s head reports outside it.');
    expect(reportingProblem(all, heads, self('SEI'), 'EI')).toBe('It can only report to a higher-ranked position.');
    expect(reportingProblem(all, heads, self('EI'), null)).toBe('It isn’t its department’s head, so it reports to a position in its own department.');
    expect(reportingProblem(all, heads, self('SV'), 'SEI')).toBe('A department’s head reports to a position in another department.');
    // Once a department is marked as management, heads report only into it (not to another ordinary department).
    const management = new Set(['MGMT']);
    expect(reportingProblem(all, heads, self('SV'), 'STAFF', management)).toBe('A department’s head reports to a position in a management department.');
    expect(reportingProblem(all, heads, self('SV'), 'EP', management)).toBeNull();
  });

  it('refuses reporting to itself, to a position that no longer exists, or in a loop', () => {
    expect(reportingProblem(all, heads, self('SP'), 'SP')).toBe('A position can’t report to itself.');
    expect(reportingProblem(all, heads, self('SP'), 'GONE')).toBe('That position no longer exists — pick again.');
    // Management's head reporting to Academic's head, which reports up to Management: a loop.
    expect(reportingProblem(all, heads, self('EP'), 'SV')).toBe('That would make a loop — the position it reports to already reports to it.');
  });
});

describe('Organisational structure — a department with no head (org-structure.md BR-ORG-6 to 10)', () => {
  // The requirement's example: Management (marked; head Principal 6); Academic (head Supervisor 4, Junior EI 2);
  // Support Team (no head; Admin 0, Helper 0, Clerk 1).
  const org = (reportsTo: Record<string, string> = {}) => [
    pos('EP', 'MGMT', 6, reportsTo.EP ?? null),
    pos('SV', 'ACAD', 4, reportsTo.SV ?? 'EP'), pos('JEI', 'ACAD', 2, reportsTo.JEI ?? 'SV'),
    pos('ADM', 'SUP', 0, reportsTo.ADM ?? null), pos('HLP', 'SUP', 0, reportsTo.HLP ?? null), pos('CLK', 'SUP', 1, reportsTo.CLK ?? null),
  ];
  const noHead: DepartmentHeads = new Map([['MGMT', 'EP'], ['ACAD', 'SV'], ['SUP', null]]);
  const clerkHeads: DepartmentHeads = new Map([['MGMT', 'EP'], ['ACAD', 'SV'], ['SUP', 'CLK']]);
  const MGMT = new Set(['MGMT']);
  const NONE = new Set<string>();
  const of = (list: { positionId: string; departmentId: string | null; titleWeight: number; reportsToPositionId: string | null }[], id: string) => list.find(p => p.positionId === id)!;
  const HEADLESS = 'A department without a head reports within itself or to a position in a Management department.';
  const WITHIN = 'It reports within its own department — only the department’s head reports outside it.';
  const RANK = 'It can only report to a higher-ranked position.';
  const LOOP = 'That would make a loop — the position it reports to already reports to it.';

  it('tells a department with no head apart from one with a head, and from a position with no department', () => {
    expect(inHeadlessDepartment(noHead, { departmentId: 'SUP' })).toBe(true);
    expect(inHeadlessDepartment(noHead, { departmentId: 'NEW-DEPT' })).toBe(true); // not in the list at all: no head set
    expect(inHeadlessDepartment(noHead, { departmentId: 'ACAD' })).toBe(false);
    expect(inHeadlessDepartment(noHead, { departmentId: null })).toBe(false);
  });

  it('lets a position in a department with no head report to the Principal in Management, or to nobody (AC-ORG-1)', () => {
    const all = org();
    expect(reportingProblem(all, noHead, of(all, 'ADM'), 'EP', MGMT)).toBeNull();
    expect(reportingProblem(all, noHead, of(all, 'ADM'), null, MGMT)).toBeNull();
  });

  it('refuses a position in a department with no head reporting into a department that isn’t Management, naming Management (AC-ORG-2)', () => {
    const all = org();
    expect(reportingProblem(all, noHead, of(all, 'ADM'), 'SV', MGMT)).toBe(HEADLESS);
    expect(reportingProblem(all, noHead, of(all, 'ADM'), 'JEI', MGMT)).toBe(HEADLESS);
  });

  it('lets a position in a department with no head report into any other department while none is marked Management (AC-ORG-3)', () => {
    const all = org();
    expect(reportingProblem(all, noHead, of(all, 'ADM'), 'SV', NONE)).toBeNull();
    expect(reportingProblem(all, noHead, of(all, 'ADM'), 'EP', NONE)).toBeNull();
    // No rank check across: a Junior EI elsewhere is fine too.
    expect(reportingProblem(all, noHead, of(all, 'ADM'), 'JEI', NONE)).toBeNull();
  });

  it('checks no rank across departments — the Clerk may report to a Management position ranked the same or lower (AC-ORG-4)', () => {
    const all = [...org(), pos('OFF', 'MGMT', 1), pos('ASST', 'MGMT', 0.5)];
    expect(reportingProblem(all, noHead, of(all, 'CLK'), 'OFF', MGMT)).toBeNull();
    expect(reportingProblem(all, noHead, of(all, 'CLK'), 'ASST', MGMT)).toBeNull();
  });

  it('lets each position in a department with no head choose its own way, with the rank rule inside the department (AC-ORG-5)', () => {
    const all = org({ CLK: 'EP' });
    expect(reportingProblem(all, noHead, of(all, 'HLP'), 'CLK', MGMT)).toBeNull(); // higher rank, same department
    expect(reportingProblem(all, noHead, of(all, 'CLK'), 'EP', MGMT)).toBeNull(); // straight into Management
    expect(reportingProblem(all, noHead, of(all, 'HLP'), 'ADM', MGMT)).toBe(RANK); // same rank: refused
    expect(reportingProblem(all, noHead, of(all, 'ADM'), 'HLP', MGMT)).toBe(RANK);
  });

  it('flags a line into Management as needing change once the department gets a head — but not the head’s own line (AC-ORG-6)', () => {
    const all = org({ ADM: 'EP', CLK: 'EP' });
    // Before: valid. After the Clerk is made head: Admin's saved line is refused — and never rewritten here.
    expect(reportingProblem(all, noHead, of(all, 'ADM'), 'EP', MGMT)).toBeNull();
    expect(reportingProblem(all, clerkHeads, of(all, 'ADM'), 'EP', MGMT)).toBe(WITHIN);
    expect(of(all, 'ADM').reportsToPositionId).toBe('EP');
    expect(reportingProblem(all, clerkHeads, of(all, 'CLK'), 'EP', MGMT)).toBeNull();
    // Pointing Admin to the new head clears it; Admin can no longer report to nobody.
    expect(reportingProblem(all, clerkHeads, of(all, 'ADM'), 'CLK', MGMT)).toBeNull();
    expect(reportingProblem(all, clerkHeads, of(all, 'ADM'), null, MGMT)).toBe('It isn’t its department’s head, so it reports to a position in its own department.');
  });

  it('makes a line into Management valid again when the department’s head is cleared', () => {
    const all = org({ ADM: 'EP' });
    expect(reportingProblem(all, clerkHeads, of(all, 'ADM'), 'EP', MGMT)).toBe(WITHIN);
    const cleared: DepartmentHeads = new Map([...clerkHeads, ['SUP', null]]);
    expect(reportingProblem(all, cleared, of(all, 'ADM'), 'EP', MGMT)).toBeNull();
  });

  it('refuses the Principal reporting to the Admin who reports to it — a loop (AC-ORG-7)', () => {
    const all = org({ ADM: 'EP' });
    // With nothing marked Management, the only thing stopping it is the loop.
    expect(reportingProblem(all, noHead, of(all, 'EP'), 'ADM', NONE)).toBe(LOOP);
    // With Management marked it's refused even sooner: a head reports only into Management.
    expect(reportingProblem(all, noHead, of(all, 'EP'), 'ADM', MGMT)).toBe('A department’s head reports to a position in a management department.');
  });

  it('still keeps a Junior EI inside Academic, which has a head (AC-ORG-10)', () => {
    const all = org();
    expect(reportingProblem(all, noHead, of(all, 'JEI'), 'EP', MGMT)).toBe(WITHIN);
    expect(reportingProblem(all, noHead, of(all, 'JEI'), 'EP', NONE)).toBe(WITHIN);
  });

  it('lets a position in a Management department with no head report to another Management department, but not to a lower rank in its own', () => {
    const all = [...org(), pos('DIR', 'BOARD', 8), pos('SEC', 'BOARD', 3)];
    const heads: DepartmentHeads = new Map([...noHead, ['BOARD', null]]);
    const both = new Set(['MGMT', 'BOARD']);
    expect(reportingProblem(all, heads, of(all, 'SEC'), 'EP', both)).toBeNull();
    expect(reportingProblem(all, heads, of(all, 'SEC'), 'DIR', both)).toBeNull();
    expect(reportingProblem(all, heads, of(all, 'DIR'), 'SEC', both)).toBe(RANK);
  });

  it('still refuses a position with no department reporting into another department', () => {
    const all = [...org(), { positionId: 'LOOSE', departmentId: null, titleWeight: 0, reportsToPositionId: null }];
    const loose = of(all, 'LOOSE');
    expect(reportingProblem(all, noHead, loose, 'EP', MGMT)).toBe(WITHIN);
    expect(reportingProblem(all, noHead, loose, 'EP', NONE)).toBe(WITHIN);
    expect(reportingProblem(all, noHead, loose, null, MGMT)).toBeNull();
  });

  it('lets a staff member in a position reporting into Management report only to someone holding that position, never nobody (AC-ORG-9)', () => {
    const line = [
      { positionId: 'EP', name: 'Principal', departmentId: 'MGMT', titleWeight: 6, reportsToPositionId: null },
      { positionId: 'ADM', name: 'Admin', departmentId: 'SUP', titleWeight: 0, reportsToPositionId: 'EP' },
      { positionId: 'CLK', name: 'Clerk', departmentId: 'SUP', titleWeight: 1, reportsToPositionId: null },
    ];
    expect(personReportsToProblem('ADM', 'EP', true, line, MGMT)).toBeNull();
    expect(personReportsToProblem('ADM', 'CLK', true, line, MGMT)).toBe('They report to someone in a position above theirs: Principal.');
    expect(personReportsToProblem('ADM', null, false, line, MGMT)).toBe('Pick who they report to — only Management staff can report to nobody.');
  });
});

describe('Organisational structure — career path', () => {
  // Academic: Assistant 1, Junior 2, Senior 3 → Supervisor 4 (head, reports to Shadow Principal); Management: Shadow 5 → Principal 6.
  const cp = (positionId: string, departmentId: string, titleWeight: number, reportsToPositionId: string | null, inCareerProgression = true) =>
    ({ positionId, departmentId, titleWeight, reportsToPositionId, inCareerProgression });
  const all = [
    cp('AEI', 'ACAD', 1, 'SV'), cp('EI', 'ACAD', 2, 'SV'), cp('SEI', 'ACAD', 3, 'SV'), cp('SV', 'ACAD', 4, 'SP'),
    cp('SP', 'MGMT', 5, 'EP'), cp('EP', 'MGMT', 6, null),
    cp('STAFF', 'SUP', 1, 'EP', false), cp('LEAD', 'SUP', 2, 'EP'), cp('CLERK', 'SUP', 1, 'LEAD'),
  ];
  const heads: DepartmentHeads = new Map([['ACAD', 'SV'], ['MGMT', 'EP'], ['SUP', 'LEAD']]);
  const ids = (ps: { positionId: string }[]) => ps.map(p => p.positionId);

  it('climbs the department by rank to its head, then follows the head’s reporting line up', () => {
    // Same manager (Supervisor) for every EI, yet each is its own step.
    expect(ids(careerLadder(all, heads, 'EI'))).toEqual(['AEI', 'EI', 'SEI', 'SV', 'SP', 'EP']);
    expect(nextOnLadder(careerLadder(all, heads, 'EI'), all[1])?.positionId).toBe('SEI');
    expect(nextOnLadder(careerLadder(all, heads, 'EP'), all[5])).toBeNull();
  });

  it('gives each department its own path, skipping positions off the career path', () => {
    // Support: Clerk → Lead (head) → Principal — never mixed into the teachers' steps; Staff isn't on a path.
    expect(ids(careerLadder(all, heads, 'CLERK'))).toEqual(['CLERK', 'LEAD', 'EP']);
    // Entry tiers per department (for the leaderboard): the first steps of each.
    expect([...entryTiers(all, 2)].sort()).toEqual(['AEI', 'CLERK', 'EI', 'EP', 'LEAD', 'SP']);
  });

  it('continues a department with no head into Management when its top position reports there', () => {
    // Support Team, no head: Admin 0 → Clerk 1, and the Clerk reports to the Principal.
    const sup = [...all.filter(p => p.departmentId !== 'SUP'), cp('ADM', 'SUP', 0, null), cp('CLK', 'SUP', 1, 'EP')];
    const noSupHead: DepartmentHeads = new Map([['ACAD', 'SV'], ['MGMT', 'EP'], ['SUP', null]]);
    expect(ids(careerLadder(sup, noSupHead, 'ADM'))).toEqual(['ADM', 'CLK', 'EP']);
  });
});


describe('Staff record — who someone can report to', () => {
  const positions = [
    { positionId: 'EI', departmentId: 'ACAD', titleWeight: 2 },
    { positionId: 'AS', departmentId: 'ACAD', titleWeight: 3 },
    { positionId: 'SV', departmentId: 'ACAD', titleWeight: 4 },
    { positionId: 'EP', departmentId: 'MGMT', titleWeight: 6 },
    { positionId: 'OM', departmentId: 'SUP', titleWeight: 9 },
  ];
  const mgmt = new Set(['MGMT']);
  it('allows someone higher in their own department or anyone in Management, and nobody only for Management', () => {
    expect(personReportsToProblem('EI', 'AS', true, positions, mgmt)).toBeNull();
    expect(personReportsToProblem('EI', 'SV', true, positions, mgmt)).toBeNull();
    expect(personReportsToProblem('EI', 'EP', true, positions, mgmt)).toBeNull();
    expect(personReportsToProblem('SV', 'EI', true, positions, mgmt)).toMatch(/higher-ranked/);
    expect(personReportsToProblem('EI', 'OM', true, positions, mgmt)).toMatch(/higher-ranked/);
    expect(personReportsToProblem('EI', null, false, positions, mgmt)).toMatch(/only Management staff/);
    expect(personReportsToProblem('EP', null, false, positions, mgmt)).toBeNull();
  });

  it('follows the position reporting line — a Junior EI reports to a Supervisor or above, never a Senior EI', () => {
    const line = [
      { positionId: 'EI', name: 'Junior EI', departmentId: 'ACAD', titleWeight: 2, reportsToPositionId: 'SV' },
      { positionId: 'SEI', name: 'Senior EI', departmentId: 'ACAD', titleWeight: 3, reportsToPositionId: 'SV' },
      { positionId: 'SV', name: 'Supervisor', departmentId: 'ACAD', titleWeight: 4, reportsToPositionId: 'EP' },
      { positionId: 'EP', name: 'Principal', departmentId: 'MGMT', titleWeight: 6, reportsToPositionId: null },
    ];
    const mgmt = new Set(['MGMT']);
    expect(personReportsToProblem('EI', 'SV', true, line, mgmt)).toBeNull();
    expect(personReportsToProblem('EI', 'EP', true, line, mgmt)).toBeNull();
    expect(personReportsToProblem('EI', 'SEI', true, line, mgmt)).toBe('They report to someone in a position above theirs: Supervisor, Principal.');
    expect(personReportsToProblem('SV', 'SEI', true, line, mgmt)).toMatch(/above theirs: Principal/);
  });
});
