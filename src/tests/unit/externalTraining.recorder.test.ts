import { describe, it, expect } from 'vitest';
import { trainingRecordRefusal, type TrainingRecorderActor } from '../../services/externalTraining.logic.js';

// External training, slice 2 — who may record someone's training (external-training.md BR-TRN-11, 16; ADR 0095 §5). One
// pure rule, `trainingRecordRefusal(actor, teacherId)`, behind the recorder gate, the reads, the screens' `canRecord` and
// who is told of a sent proof. It answers:
//   'own'         — it is the actor's own training (admins included: nobody records or decides their own);
//   'noFunction'  — not an admin, and not the HR module with "Record staff training";
//   'outsideTeam' — the person isn't in the actor's scope (the line below them, or everyone with Whole-school HR);
//   null          — the actor may record for them.
// Pay access plays no part (D3).
//
// The actor (`TrainingRecorderActor`): whether they're an admin, their own staff record (if any), whether they hold
// "Record staff training" in the HR module (the caller works that out: the function without the module is not holding it,
// hr.trainingRecords), and who is in their staff scope (as `staffScopeFor` gives it).

const team = (...ids: string[]) => (teacherId: string) => ids.includes(teacherId);
const EVERYONE = () => true;
const NOBODY = team();

/** A Team Lead: HR module + "Record staff training", with Tina below them. */
const TEAM_LEAD: TrainingRecorderActor = { isAdmin: false, teacherId: 't-lee', holdsRecordFunction: true, inScope: team('t-tina') };
/** Whole-school HR with "Record staff training" (no staff record of their own). */
const WHOLE_SCHOOL: TrainingRecorderActor = { isAdmin: false, teacherId: null, holdsRecordFunction: true, inScope: EVERYONE };
const ADMIN: TrainingRecorderActor = { isAdmin: true, teacherId: 't-ada', holdsRecordFunction: false, inScope: EVERYONE };

describe('External training — who may record someone’s training (trainingRecordRefusal, BR-TRN-11)', () => {
  it('lets a Team Lead with “Record staff training” record for someone below them, and refuses anyone outside their team', () => {
    expect(trainingRecordRefusal(TEAM_LEAD, 't-tina')).toBeNull();
    expect(trainingRecordRefusal(TEAM_LEAD, 't-olly')).toBe('outsideTeam');
  });

  it('lets whole-school HR with “Record staff training” and an admin record for anyone else', () => {
    for (const someone of ['t-tina', 't-olly']) {
      expect(trainingRecordRefusal(WHOLE_SCHOOL, someone), someone).toBeNull();
      expect(trainingRecordRefusal(ADMIN, someone), someone).toBeNull();
    }
  });

  it('refuses anyone their own training — a Team Lead, whole-school HR with a staff record, an admin and a plain teacher — before any other reason', () => {
    const own: [string, TrainingRecorderActor, string][] = [
      ['Team Lead', TEAM_LEAD, 't-lee'],
      ['whole-school HR', { ...WHOLE_SCHOOL, teacherId: 't-hana' }, 't-hana'],
      ['admin', ADMIN, 't-ada'],
      ['plain teacher', { isAdmin: false, teacherId: 't-tina', holdsRecordFunction: false, inScope: NOBODY }, 't-tina'],
    ];
    for (const [who, actor, teacherId] of own) expect(trainingRecordRefusal(actor, teacherId), who).toBe('own');
  });

  it('refuses anyone without “Record staff training”, whatever their scope — whole-school HR (even with pay) or a team’s', () => {
    const without: [string, TrainingRecorderActor][] = [
      ['whole-school HR without the function', { ...WHOLE_SCHOOL, holdsRecordFunction: false }],
      ['a team’s HR without the function', { ...TEAM_LEAD, holdsRecordFunction: false }],
    ];
    for (const [who, actor] of without) expect(trainingRecordRefusal(actor, 't-tina'), who).toBe('noFunction');
  });
});
