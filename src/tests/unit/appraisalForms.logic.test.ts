import { describe, it, expect } from 'vitest';
import { clashGroups, clashProblem, clashRefusal, joinNames } from '../../services/appraisalForms.logic.js';

// Appraisal forms → who each form is for (appraisal-forms.md BR-AF-3, 5; ADR 0040). Only a live form holds a position;
// these are the words when a form uses positions another live form holds — on the Basics step and in the Make-live
// refusal (clashProblem), and when a live form's positions are refused (clashRefusal).

// The position list's order (Settings → Positions): Senior EI before Junior EI.
const POSITIONS = [
  { id: 'P-CT', name: 'Class Teacher' }, { id: 'P-SEN', name: 'Senior EI' }, { id: 'P-JUN', name: 'Junior EI' }, { id: 'P-ASST', name: 'Assistant EI' },
];

describe('Appraisal forms — the words for a position another live form holds', () => {
  it('joins names as people write them: “A”, “A and B”, “A, B and C”', () => {
    expect(joinNames([])).toBe('');
    expect(joinNames(['Junior EI'])).toBe('Junior EI');
    expect(joinNames(['Senior EI', 'Junior EI'])).toBe('Senior EI and Junior EI');
    expect(joinNames(['Class Teacher', 'Senior EI', 'Junior EI'])).toBe('Class Teacher, Senior EI and Junior EI');
  });

  it('groups the clashing positions by the live form that holds them, in the position list’s order', () => {
    const taken = [
      { positionId: 'P-JUN', templateName: 'EI Appraisal' },
      { positionId: 'P-CT', templateName: 'Class Teacher Appraisal' },
      { positionId: 'P-SEN', templateName: 'EI Appraisal' },
    ];
    expect(clashGroups(taken, POSITIONS)).toEqual([
      { form: 'Class Teacher Appraisal', names: ['Class Teacher'] },
      { form: 'EI Appraisal', names: ['Senior EI', 'Junior EI'] },
    ]);
    expect(clashGroups([], POSITIONS)).toEqual([]);
    // A position no longer in the list isn't named.
    expect(clashGroups([{ positionId: 'P-GONE', templateName: 'Old' }], POSITIONS)).toEqual([]);
  });

  it('says what stops a form going live — one position, or several on one form', () => {
    expect(clashProblem({ form: 'Junior Teacher Appraisal', names: ['Junior EI'] }))
      .toBe('Junior EI is on the live form “Junior Teacher Appraisal” — untick it, or take it off that form first.');
    expect(clashProblem({ form: 'Junior Teacher Appraisal', names: ['Senior EI', 'Junior EI'] }))
      .toBe('Senior EI and Junior EI are on the live form “Junior Teacher Appraisal” — untick them, or take them off that form first.');
  });

  it('says why a live form can’t take a position — one position, or several', () => {
    expect(clashRefusal({ form: 'Junior Teacher Appraisal', names: ['Junior EI'] }))
      .toBe('Junior EI is already on the live form “Junior Teacher Appraisal”. Take it off there first.');
    expect(clashRefusal({ form: 'Junior Teacher Appraisal', names: ['Class Teacher', 'Senior EI', 'Junior EI'] }))
      .toBe('Class Teacher, Senior EI and Junior EI are already on the live form “Junior Teacher Appraisal”. Take them off there first.');
  });
});
