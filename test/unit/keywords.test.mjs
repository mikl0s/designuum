import { describe, it, expect } from 'vitest';
import { SEED_KEYWORDS, scorePath } from '../../lib/keywords.mjs';

describe('SEED_KEYWORDS', () => {
  it('includes core seeds', () => {
    for (const k of ['pricing', 'about', 'products', 'features', 'docs']) {
      expect(SEED_KEYWORDS).toContain(k);
    }
  });
});

describe('scorePath', () => {
  it('exact path segment match scores high', () => {
    expect(scorePath('/pricing', 'Pricing')).toBeGreaterThan(
      scorePath('/random-page', 'Random')
    );
  });
  it('label-only match still scores > 0', () => {
    expect(scorePath('/p/42', 'Pricing')).toBeGreaterThan(0);
  });
  it('zero for unrelated', () => {
    expect(scorePath('/legal/tos-2023', 'Terms')).toBe(0);
  });
  it('handles synonyms (features ~ product)', () => {
    expect(scorePath('/solutions', 'Solutions')).toBeGreaterThan(0);
  });
});
