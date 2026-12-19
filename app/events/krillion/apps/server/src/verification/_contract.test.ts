import { describe, expect, it } from 'vitest';
import { MAX_ANSWER_LEN, normalize, verdictCacheKey } from './_contract';

describe('normalize (temporary copy — sanity check only, real tests belong to M1)', () => {
  it('lowercases, trims and collapses spaces', () => {
    expect(normalize('  Piza!! ')).toBe('piza');
  });

  it('strips diacritics', () => {
    expect(normalize('Café')).toBe('cafe');
  });

  it('strips punctuation and emoji, keeping letters/numbers', () => {
    expect(normalize('Answer: 42! 🎉')).toBe('answer 42');
  });

  it('never throws on an empty string', () => {
    expect(normalize('')).toBe('');
  });

  it('truncates to MAX_ANSWER_LEN', () => {
    expect(normalize('a'.repeat(500)).length).toBe(MAX_ANSWER_LEN);
  });
});

describe('verdictCacheKey', () => {
  it('builds the vc:{q}:{rubricVersion}:{validatorVersion}:{sha256} format', () => {
    const key = verdictCacheKey({
      questionId: 'q1',
      rubricVersion: 2,
      validatorVersion: 'v1',
      normalized: 'apple',
    });
    expect(key).toMatch(/^vc:q1:2:v1:[0-9a-f]{64}$/);
  });

  it('is deterministic for the same inputs', () => {
    const args = { questionId: 'q1', rubricVersion: 1, validatorVersion: 'v1', normalized: 'apple' };
    expect(verdictCacheKey(args)).toBe(verdictCacheKey({ ...args }));
  });

  it('changes when the normalized answer changes', () => {
    const base = { questionId: 'q1', rubricVersion: 1, validatorVersion: 'v1' };
    const a = verdictCacheKey({ ...base, normalized: 'apple' });
    const b = verdictCacheKey({ ...base, normalized: 'banana' });
    expect(a).not.toBe(b);
  });

  it('changes when rubricVersion changes (A13 #6)', () => {
    const base = { questionId: 'q1', validatorVersion: 'v1', normalized: 'apple' };
    const a = verdictCacheKey({ ...base, rubricVersion: 1 });
    const b = verdictCacheKey({ ...base, rubricVersion: 2 });
    expect(a).not.toBe(b);
  });

  it('changes when validatorVersion changes (A13 #6)', () => {
    const base = { questionId: 'q1', rubricVersion: 1, normalized: 'apple' };
    const a = verdictCacheKey({ ...base, validatorVersion: 'v1' });
    const b = verdictCacheKey({ ...base, validatorVersion: 'v2' });
    expect(a).not.toBe(b);
  });

  it('changes when questionId changes', () => {
    const base = { rubricVersion: 1, validatorVersion: 'v1', normalized: 'apple' };
    const a = verdictCacheKey({ ...base, questionId: 'q1' });
    const b = verdictCacheKey({ ...base, questionId: 'q2' });
    expect(a).not.toBe(b);
  });
});
