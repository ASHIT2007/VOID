import { describe, expect, it } from 'vitest';
import { answerDepthInstruction, effortAnswerInstruction } from '../../agent/effort-policy.js';

describe('answer depth policy', () => {
  it('gives open-ended entity lookups a useful coverage floor', () => {
    expect(answerDepthInstruction('who is naruto')).toContain('180-350 words');
    expect(answerDepthInstruction('Tell me about Ada Lovelace')).toContain('Do not stop after a single summary paragraph');
  });

  it('honors explicit brevity and leaves narrow calculations alone', () => {
    expect(answerDepthInstruction('Briefly, who is Naruto?')).toBe('');
    expect(answerDepthInstruction('What is 12 * 8?')).toBe('');
  });

  it('scales overview depth across low, medium, and high effort', () => {
    const low = answerDepthInstruction('who is naruto', 'low');
    expect(low).toContain('50-120 words');
    expect(low).not.toContain('180-350 words');
    expect(low).not.toContain('Do not stop after a single summary paragraph');

    const medium = answerDepthInstruction('who is naruto', 'medium');
    expect(medium).toContain('180-350 words');
    expect(medium).toContain('Do not stop after a single summary paragraph');

    const high = answerDepthInstruction('who is naruto', 'high');
    expect(high).toContain('DEEP ANALYTICAL');
    expect(high).toContain('Do not stop after a single summary paragraph');

    const max = answerDepthInstruction('who is naruto', 'max');
    expect(max).toContain('EXHAUSTIVE FIRST-PRINCIPLES');
    expect(max).toContain('counterarguments');
    expect(max).toContain('Do not stop after a single summary paragraph');
  });
});

describe('effort answer depth', () => {
  it('makes Tenebrae explicitly more descriptive than lower modes and Max the deepest', () => {
    const max = effortAnswerInstruction('max', 'Explain black holes');
    expect(max).toContain('MAXIMUM RESPONSE DEPTH');
    expect(max).toContain('first principles');
    expect(max).toContain('counterarguments');
    expect(max).toContain('edge cases');
    expect(max).toContain('verify every logical step');

    const high = effortAnswerInstruction('high', 'Explain black holes');
    expect(high).toContain('more complete and descriptive');
    expect(high).toContain('first principles');
    expect(high).toContain('edge cases');
    expect(effortAnswerInstruction('medium', 'Explain black holes')).toContain('balanced');
    expect(effortAnswerInstruction('low', 'Explain black holes')).toContain('concisely');
  });

  it('honors explicit brevity at every effort', () => {
    expect(effortAnswerInstruction('high', 'Briefly explain black holes')).toContain('requested brevity');
    expect(effortAnswerInstruction('max', 'Briefly explain black holes')).toContain('requested brevity');
  });
});
