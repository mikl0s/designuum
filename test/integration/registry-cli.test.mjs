import { describe, it, expect, beforeEach, afterEach } from 'vitest';
import { mkdtempSync, rmSync, readFileSync, existsSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { spawn } from 'node:child_process';

function run(cmd, args, env = {}) {
  return new Promise((resolve) => {
    const child = spawn(cmd, args, {
      stdio: ['ignore', 'pipe', 'pipe'],
      env: { ...process.env, ...env },
    });
    let stdout = '', stderr = '';
    child.stdout.on('data', (d) => { stdout += d; });
    child.stderr.on('data', (d) => { stderr += d; });
    child.on('close', (code) => resolve({ status: code, stdout, stderr }));
  });
}

let tmpHome, outDir;
beforeEach(() => {
  tmpHome = mkdtempSync(join(tmpdir(), 'reg-cli-'));
  outDir  = mkdtempSync(join(tmpdir(), 'reg-out-'));
});
afterEach(() => {
  rmSync(tmpHome, { recursive: true, force: true });
  rmSync(outDir, { recursive: true, force: true });
});

describe('registry-write + registry-browse CLIs', () => {
  it('round-trips a lite-mode entry', async () => {
    const write = await run('node',
      ['scripts/registry-write.mjs',
       '--output-dir', outDir,
       '--url', 'https://example.com/',
       '--mode', 'lite',
       '--run-id', 'run-TEST-1',
       '--pages', '4',
       '--duration-ms', '240000',
       '--title', 'Example Lite'],
      { DESIGN_HOME: tmpHome });
    expect(write.status, `stderr: ${write.stderr}`).toBe(0);
    expect(existsSync(join(outDir, 'design-meta.json'))).toBe(true);
    const meta = JSON.parse(readFileSync(join(outDir, 'design-meta.json'), 'utf8'));
    expect(meta.mode).toBe('lite');
    expect(meta.brand).toBe('example.com');

    const browse = await run('node',
      ['scripts/registry-browse.mjs', '--format', 'json'],
      { DESIGN_HOME: tmpHome });
    expect(browse.status).toBe(0);
    const entries = JSON.parse(browse.stdout);
    expect(entries).toHaveLength(1);
    expect(entries[0].run_id).toBe('run-TEST-1');
  });

  it('filters by mode', async () => {
    await run('node', ['scripts/registry-write.mjs',
      '--output-dir', outDir, '--url', 'https://a.com/',
      '--mode', 'lite', '--run-id', 'a'], { DESIGN_HOME: tmpHome });
    await run('node', ['scripts/registry-write.mjs',
      '--output-dir', outDir, '--url', 'https://b.com/',
      '--mode', 'ensemble', '--run-id', 'b'], { DESIGN_HOME: tmpHome });

    const ens = await run('node',
      ['scripts/registry-browse.mjs', '--mode', 'ensemble', '--format', 'json'],
      { DESIGN_HOME: tmpHome });
    const entries = JSON.parse(ens.stdout);
    expect(entries).toHaveLength(1);
    expect(entries[0].run_id).toBe('b');
  });

  it('rejects invalid mode', async () => {
    const r = await run('node',
      ['scripts/registry-write.mjs',
       '--output-dir', outDir, '--url', 'https://a/',
       '--mode', 'bogus', '--run-id', 'x'],
      { DESIGN_HOME: tmpHome });
    expect(r.status).not.toBe(0);
    expect(r.stderr).toMatch(/mode/);
  });

  it('browse shows empty-state when registry has no entries', async () => {
    const r = await run('node',
      ['scripts/registry-browse.mjs'],
      { DESIGN_HOME: tmpHome });
    expect(r.status).toBe(0);
    expect(r.stdout).toMatch(/No design runs recorded/);
  });
});
