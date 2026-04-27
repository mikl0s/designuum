import { describe, it, expect, beforeAll, afterAll } from 'vitest';
import { createServer } from 'node:http';
import { readFileSync, mkdtempSync, rmSync, existsSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, extname } from 'node:path';
import { spawn } from 'node:child_process';

const mime = { '.html': 'text/html', '.css': 'text/css', '.xml': 'application/xml' };
const root = new URL('../fixtures/minimal-site/', import.meta.url).pathname;

function run(cmd, args) {
  return new Promise((resolve) => {
    const child = spawn(cmd, args, { stdio: ['ignore', 'pipe', 'pipe'] });
    let stdout = '', stderr = '';
    child.stdout.on('data', (d) => { stdout += d; });
    child.stderr.on('data', (d) => { stderr += d; });
    child.on('close', (code) => resolve({ status: code, stdout, stderr }));
  });
}

let server, port;
beforeAll(async () => {
  server = createServer((req, res) => {
    let p = decodeURIComponent(req.url.split('?')[0]);
    if (p === '/' || p === '') p = '/index.html';
    try {
      const buf = readFileSync(join(root, p));
      res.writeHead(200, { 'content-type': mime[extname(p)] || 'application/octet-stream' });
      res.end(buf);
    } catch {
      res.writeHead(404); res.end('not found');
    }
  });
  await new Promise((r) => server.listen(0, r));
  port = server.address().port;
});
afterAll(() => new Promise((r) => server.close(r)));

describe('scrape.mjs', () => {
  it('captures a page package', async () => {
    const out = mkdtempSync(join(tmpdir(), 'scrape-'));
    const url = `http://localhost:${port}/`;
    const r = await run('node', ['scripts/scrape.mjs', url, out]);
    expect(r.status, `stderr: ${r.stderr}`).toBe(0);
    for (const f of ['meta.json', 'html.html', 'computed.json', 'variables.json', 'screenshot.png']) {
      expect(existsSync(join(out, f))).toBe(true);
    }
    const meta = JSON.parse(readFileSync(join(out, 'meta.json'), 'utf8'));
    expect(meta.url).toBe(url);
    expect(meta.httpStatus).toBe(200);
    const vars = JSON.parse(readFileSync(join(out, 'variables.json'), 'utf8'));
    expect(vars['--color-accent']).toBe('#533afd');
    const computed = JSON.parse(readFileSync(join(out, 'computed.json'), 'utf8'));
    const cta = computed.find((r) => r.selector.includes('button.cta'));
    expect(cta.backgroundColor).toMatch(/rgb\(\s*83,\s*58,\s*253\s*\)/);
    rmSync(out, { recursive: true, force: true });
  }, 60000);

  it('captures dark mode with --color-scheme=dark', async () => {
    const out = mkdtempSync(join(tmpdir(), 'scrape-dark-'));
    const url = `http://localhost:${port}/`;
    const r = await run('node', ['scripts/scrape.mjs', url, out, '--color-scheme=dark']);
    expect(r.status, `stderr: ${r.stderr}`).toBe(0);
    const computed = JSON.parse(readFileSync(join(out, 'computed.json'), 'utf8'));
    const body = computed.find((r) => r.selector === 'body');
    expect(body.backgroundColor).toMatch(/rgb\(\s*11,\s*11,\s*11\s*\)/);
    rmSync(out, { recursive: true, force: true });
  }, 60000);

  it('emits dominant-colors.json', async () => {
    const out = mkdtempSync(join(tmpdir(), 'scrape-dc-'));
    const url = `http://localhost:${port}/`;
    const r = await run('node', ['scripts/scrape.mjs', url, out]);
    expect(r.status, `stderr: ${r.stderr}`).toBe(0);
    expect(existsSync(join(out, 'dominant-colors.json'))).toBe(true);
    const dc = JSON.parse(readFileSync(join(out, 'dominant-colors.json'), 'utf8'));
    expect(Array.isArray(dc)).toBe(true);
    expect(dc.length).toBeGreaterThan(0);
    expect(dc[0]).toHaveProperty('hex');
    expect(dc[0]).toHaveProperty('count');
    rmSync(out, { recursive: true, force: true });
  }, 60000);

  it('writes error.json on navigation failure', async () => {
    const out = mkdtempSync(join(tmpdir(), 'scrape-err-'));
    const url = `http://localhost:${port}/nope-404.html`;
    const r = await run('node', ['scripts/scrape.mjs', url, out]);
    expect(r.status).not.toBe(0);
    expect(existsSync(join(out, 'error.json'))).toBe(true);
    rmSync(out, { recursive: true, force: true });
  }, 60000);
});
