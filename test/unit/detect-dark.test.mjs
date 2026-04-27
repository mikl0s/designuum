import { describe, it, expect } from 'vitest';
import { decideMode, DEFAULT_THRESHOLD } from '../../scripts/detect-dark.mjs';

describe('decideMode', () => {
  it('returns "light-only" when brightness delta below threshold', () => {
    const light = [{ hex: '#ffffff', count: 100 }];
    const dark = [{ hex: '#f8f8f8', count: 100 }];
    expect(decideMode(light, dark)).toBe('light-only');
  });
  it('returns "dual" when brightness delta well above threshold', () => {
    const light = [{ hex: '#ffffff', count: 100 }];
    const dark = [{ hex: '#0b0b0b', count: 100 }];
    expect(decideMode(light, dark)).toBe('dual');
  });
  it('threshold is 15.0 by default', () => {
    expect(DEFAULT_THRESHOLD).toBe(15.0);
  });
});
