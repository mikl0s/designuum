import { describe, it, expect, beforeAll, afterAll } from 'vitest';
import { createServer } from 'node:http';
import { readFileSync, mkdtempSync, rmSync, existsSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, extname } from 'node:path';
import { spawn } from 'node:child_process';

function run(cmd, args) {
  return new Promise((resolve) => {
    const child = spawn(cmd, args, { stdio: ['ignore', 'pipe', 'pipe'] });
    let stdout = '', stderr = '';
    child.stdout.on('data', (d) => { stdout += d; });
    child.stderr.on('data', (d) => { stderr += d; });
    child.on('close', (code) => resolve({ status: code, stdout, stderr }));
  });
}

const mime = { '.html': 'text/html', '.css': 'text/css', '.xml': 'application/xml' };
const root = new URL('../fixtures/minimal-site/', import.meta.url).pathname;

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
      res.writeHead(404); res.end();
    }
  });
  await new Promise((r) => server.listen(0, r));
  port = server.address().port;
});
afterAll(() => new Promise((r) => server.close(r)));

describe('e2e deterministic pipeline', () => {
  it('scrape light + dark, detect dual, render preview.html', async () => {
    const workdir = mkdtempSync(join(tmpdir(), 'e2e-'));
    const lightDir = join(workdir, 'root/light');
    const darkDir = join(workdir, 'root/dark');

    let r = await run('node', ['scripts/scrape.mjs', `http://localhost:${port}/`, lightDir]);
    expect(r.status, `light scrape stderr: ${r.stderr}`).toBe(0);
    r = await run('node', ['scripts/scrape.mjs', `http://localhost:${port}/`, darkDir, '--color-scheme=dark']);
    expect(r.status, `dark scrape stderr: ${r.stderr}`).toBe(0);

    r = await run('node', [
      'scripts/detect-dark.mjs',
      join(lightDir, 'dominant-colors.json'),
      join(darkDir, 'dominant-colors.json'),
    ]);
    expect(r.status).toBe(0);
    expect(r.stdout).toBe('dual');

    const md = `# Design System Inspired by Acme

## 1. Visual Theme & Atmosphere
a
## 2. Color Palette & Roles
### Primary
- **Accent** (\`#533afd\`): main.
## 3. Typography Rules
### Font Family
- Primary: system-ui
### Hierarchy
| Role | Size |
|------|------|
| Body | 16px |
## 4. Component Stylings
a
## 5. Layout Principles
a
## 6. Depth / Elevation
a
## 7. Design Guardrails
a
## 8. Responsive Behavior
a
## 9. Agent Prompt Guides
a
`;
    const mdPath = join(workdir, 'DESIGN.md');
    writeFileSync(mdPath, md);
    r = await run('node', ['scripts/render-preview.mjs', mdPath, join(workdir, 'preview.html')]);
    expect(r.status, `render-preview stderr: ${r.stderr}`).toBe(0);
    expect(existsSync(join(workdir, 'preview.html'))).toBe(true);

    rmSync(workdir, { recursive: true, force: true });
  }, 120000);
});
