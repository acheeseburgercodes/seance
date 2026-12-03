import { describe, expect, it } from 'vitest';
import { conceptMapSchema, questionsSchema } from '../../src/main/academic/academicService';

describe('concept map normalisation', () => {
  it('accepts bare arrays, string concepts, aliases and comma-separated prerequisites', () => {
    const r = conceptMapSchema.safeParse(['Periodic functions', { title: 'Coefficients', description: 'Integrals', prerequisites: 'Periodic functions, Orthogonality' }, { nope: true }]);
    expect(r.success).toBe(true);
    if (!r.success) return;
    expect(r.data.concepts.map((c) => c.name)).toEqual(['Periodic functions', 'Coefficients']);
    expect(r.data.concepts[1]!.prerequisites).toEqual(['Periodic functions', 'Orthogonality']);
  });
});

describe('assessment output normalisation (small local models)', () => {
  it('accepts a bare array, field aliases, numeric answers and type aliases', () => {
    const r = questionsSchema.safeParse([
      { type: 'multiple_choice', question: 'What is the period of sin(2t)?', options: ['pi', '2pi', 'pi/2', '1'], correct_answer: 'pi', difficulty: '2' },
      { type: 'numeric', prompt: 'A signal has T = 2 ms. Fifth harmonic in kHz?', answer: 2.5 },
    ]);
    expect(r.success).toBe(true);
    if (!r.success) return;
    expect(r.data.questions.map((q) => q.type)).toEqual(['mcq', 'numerical']);
    expect(r.data.questions[1]!.answer).toBe('2.5');
    expect(r.data.questions[0]!.difficulty).toBe(2);
  });

  it('drops invalid questions but keeps the valid ones', () => {
    const r = questionsSchema.safeParse({ questions: [{ prompt: 'x' }, { type: 'short', prompt: 'Define orthogonality.', answer: 'Zero inner product' }] });
    expect(r.success && r.data.questions.length).toBe(1);
  });

  it('fails when nothing is usable', () => {
    expect(questionsSchema.safeParse({ questions: [{ foo: 1 }] }).success).toBe(false);
  });
});
