import { describe, it, expect, beforeEach, afterEach } from 'vitest';
import { mkdtempSync, rmSync, readFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { writePackage, readPackage, packageFiles } from '../../lib/page-package.mjs';

let dir;
beforeEach(() => { dir = mkdtempSync(join(tmpdir(), 'pkg-')); });
afterEach(() => { rmSync(dir, { recursive: true, force: true }); });

describe('writePackage / readPackage', () => {
  it('round-trips a package', () => {
    writePackage(dir, {
      meta: { url: 'https://ex.com/', title: 'Ex', httpStatus: 200 },
      html: '<html></html>',
      computed: [{ tag: 'body', backgroundColor: '#fff' }],
      variables: { '--color-primary': '#000' },
      screenshotPng: Buffer.from([137, 80, 78, 71]),
    });
    const pkg = readPackage(dir);
    expect(pkg.meta.url).toBe('https://ex.com/');
    expect(pkg.html).toBe('<html></html>');
    expect(pkg.computed[0].backgroundColor).toBe('#fff');
    expect(pkg.variables['--color-primary']).toBe('#000');
    expect(pkg.screenshotPath).toBe(join(dir, 'screenshot.png'));
  });
});

describe('packageFiles', () => {
  it('lists canonical file names', () => {
    expect(packageFiles()).toEqual([
      'meta.json', 'html.html', 'computed.json', 'variables.json', 'screenshot.png', 'dominant-colors.json',
    ]);
  });
});

describe('dominantColors round-trip', () => {
  it('writes and reads dominant-colors.json when present', () => {
    writePackage(dir, {
      meta: { url: 'https://ex.com/', title: 'Ex', httpStatus: 200 },
      html: '<html></html>',
      computed: [],
      variables: {},
      screenshotPng: Buffer.from([137, 80, 78, 71]),
      dominantColors: [{ hex: '#ffffff', count: 12345 }, { hex: '#000000', count: 4567 }],
    });
    const pkg = readPackage(dir);
    expect(pkg.dominantColors).toEqual([
      { hex: '#ffffff', count: 12345 },
      { hex: '#000000', count: 4567 },
    ]);
  });
});
