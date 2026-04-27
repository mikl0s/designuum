import { describe, it, expect } from 'vitest';
import { hexToLab, deltaE, dedupColors, meanBrightness } from '../../lib/color-math.mjs';

describe('hexToLab', () => {
  it('converts white', () => {
    const lab = hexToLab('#ffffff');
    expect(lab.l).toBeCloseTo(100, 0);
  });
  it('converts black', () => {
    const lab = hexToLab('#000000');
    expect(lab.l).toBeCloseTo(0, 0);
  });
  it('accepts 3-char hex', () => {
    expect(hexToLab('#fff').l).toBeCloseTo(100, 0);
  });
});

describe('deltaE', () => {
  it('is 0 for identical colors', () => {
    expect(deltaE('#533afd', '#533afd')).toBeCloseTo(0, 5);
  });
  it('is small for near-identical', () => {
    expect(deltaE('#533afd', '#533bfd')).toBeLessThan(1);
  });
  it('is large for opposing', () => {
    expect(deltaE('#000000', '#ffffff')).toBeGreaterThan(90);
  });
});

describe('dedupColors', () => {
  it('merges colors within threshold', () => {
    const input = [
      { hex: '#533afd', usage_count: 10 },
      { hex: '#533bfd', usage_count: 5 },
      { hex: '#ff0000', usage_count: 3 },
    ];
    const out = dedupColors(input, 2.0);
    expect(out).toHaveLength(2);
    const purple = out.find((c) => c.hex.startsWith('#53'));
    expect(purple.usage_count).toBe(15);
  });
});

describe('meanBrightness', () => {
  it('white > black', () => {
    expect(meanBrightness([{ hex: '#ffffff', count: 1 }])).toBeGreaterThan(
      meanBrightness([{ hex: '#000000', count: 1 }])
    );
  });
  it('is usage-weighted', () => {
    const mostlyBlack = meanBrightness([
      { hex: '#ffffff', count: 1 },
      { hex: '#000000', count: 99 },
    ]);
    expect(mostlyBlack).toBeLessThan(10);
  });
});
