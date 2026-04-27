import { describe, it, expect, beforeEach, afterEach, vi } from 'vitest';
import { mkdtempSync, rmSync, readFileSync, existsSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

let tmpHome;

beforeEach(() => {
  tmpHome = mkdtempSync(join(tmpdir(), 'reg-home-'));
  vi.stubEnv('DESIGN_HOME', tmpHome);
});
afterEach(() => {
  rmSync(tmpHome, { recursive: true, force: true });
  vi.unstubAllEnvs();
});

describe('registry', () => {
  it('writeMeta drops design-meta.json into the output dir', async () => {
    const { writeMeta } = await import('../../lib/registry.mjs');
    const out = mkdtempSync(join(tmpdir(), 'reg-out-'));
    try {
      const meta = { run_id: 'run-1', mode: 'lite', url: 'https://ex.com/', brand: 'ex.com' };
      const p = writeMeta(out, meta);
      expect(p).toBe(join(out, 'design-meta.json'));
      const parsed = JSON.parse(readFileSync(p, 'utf8'));
      expect(parsed.run_id).toBe('run-1');
      expect(parsed.mode).toBe('lite');
    } finally {
      rmSync(out, { recursive: true, force: true });
    }
  });

  it('appendRegistry creates the registry file and appends JSONL entries', async () => {
    const { appendRegistry, registryPath } = await import('../../lib/registry.mjs');
    const path = registryPath();
    expect(path).toBe(join(tmpHome, '.design', 'registry.jsonl'));
    appendRegistry({ run_id: 'a', mode: 'lite', url: 'https://a/' });
    appendRegistry({ run_id: 'b', mode: 'ensemble', url: 'https://b/' });
    expect(existsSync(path)).toBe(true);
    const lines = readFileSync(path, 'utf8').trim().split('\n');
    expect(lines).toHaveLength(2);
    expect(JSON.parse(lines[0]).run_id).toBe('a');
    expect(JSON.parse(lines[1]).mode).toBe('ensemble');
  });

  it('readRegistry returns [] when the file does not exist', async () => {
    const { readRegistry } = await import('../../lib/registry.mjs');
    expect(readRegistry()).toEqual([]);
  });

  it('readRegistry round-trips appended entries and skips malformed lines', async () => {
    const { appendRegistry, readRegistry, registryPath } = await import('../../lib/registry.mjs');
    appendRegistry({ run_id: 'x', mode: 'lite' });
    // Tamper: append a malformed line
    const { appendFileSync } = await import('node:fs');
    appendFileSync(registryPath(), 'not-json\n');
    appendRegistry({ run_id: 'y', mode: 'ensemble' });
    const entries = readRegistry();
    expect(entries).toHaveLength(2);
    expect(entries.map((e) => e.run_id)).toEqual(['x', 'y']);
  });
});

describe('findBrand', () => {
  it('returns null when the registry is empty', async () => {
    const { findBrand } = await import('../../lib/registry.mjs');
    expect(findBrand('stripe.com')).toBe(null);
  });

  it('returns the newest matching entry when called with just a brand', async () => {
    const { appendRegistry, findBrand } = await import('../../lib/registry.mjs');
    appendRegistry({ run_id: 'old',     mode: 'lite',     brand: 'stripe.com', timestamp: '2026-01-01T00:00:00Z' });
    appendRegistry({ run_id: 'middle',  mode: 'ensemble', brand: 'stripe.com', timestamp: '2026-03-01T00:00:00Z' });
    appendRegistry({ run_id: 'newest',  mode: 'ensemble', brand: 'stripe.com', timestamp: '2026-04-01T00:00:00Z' });
    appendRegistry({ run_id: 'other',   mode: 'ensemble', brand: 'other.com',  timestamp: '2026-04-14T00:00:00Z' });
    expect(findBrand('stripe.com').run_id).toBe('newest');
  });

  it('matches brand as a substring', async () => {
    const { appendRegistry, findBrand } = await import('../../lib/registry.mjs');
    appendRegistry({ run_id: 'a', brand: 'clickhouse.com', mode: 'ensemble', timestamp: '2026-04-14T00:00:00Z' });
    expect(findBrand('clickhouse').run_id).toBe('a');
  });

  it('filters by version when provided', async () => {
    const { appendRegistry, findBrand } = await import('../../lib/registry.mjs');
    appendRegistry({ run_id: 'run-20260414-111111-lite-abc', mode: 'lite',     brand: 'stripe.com', timestamp: '2026-04-14T11:11:11Z' });
    appendRegistry({ run_id: 'run-20260414-222222-ensemble-def', mode: 'ensemble', brand: 'stripe.com', timestamp: '2026-04-14T22:22:22Z' });
    expect(findBrand('stripe.com', '20260414-111111').run_id).toBe('run-20260414-111111-lite-abc');
    expect(findBrand('stripe.com', 'ensemble').run_id).toBe('run-20260414-222222-ensemble-def');
  });

  it('returns null when version matches no entry', async () => {
    const { appendRegistry, findBrand } = await import('../../lib/registry.mjs');
    appendRegistry({ run_id: 'a', brand: 'stripe.com', mode: 'lite', timestamp: '2026-04-14T00:00:00Z' });
    expect(findBrand('stripe.com', 'nope-nope')).toBe(null);
  });
});
