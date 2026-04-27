import { describe, it, expect } from 'vitest';
import { mkdtempSync, writeFileSync, readFileSync, rmSync } from 'node:fs';
import { join } from 'node:path';
import { tmpdir } from 'node:os';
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

const MIN_MD = `# Design System Inspired by Acme

## 1. Visual Theme & Atmosphere

Modern, clean brand identity with a saturated accent.

## 2. Color Palette & Roles

### Primary
- **Accent** (\`#533afd\`) — main CTA color, primary button background.
- **Ink** (\`#0a0a0a\`) — near-black text on light surfaces; CTA button foreground on accent.

### Surface
- **Pure White** (\`#ffffff\`) — primary page canvas, card surface.
- **Surface Dim** (\`#f5f5f5\`) — alternating section background.

### Borders
- **Border Default** (\`#e5e5e5\`) — structural border.

## 3. Typography Rules

### Inter Scale

| Token | Font | Size | Weight | Line-Height | Tracking |
|---|---|---|---|---|---|
| h1 | Inter | 48px | 700 | 1.1 | 0 |
| body | Inter | 16px | 400 | 1.5 | 0 |

## 4. Component Stylings
### Buttons
**Primary Yellow** — CTA

## 5. Layout Principles

| Token | Value |
|---|---|
| layout-size-md | 16px |
| layout-size-lg | 24px |

| Max-Width | Purpose |
|---|---|
| 1440px | Hero |
| 1200px | Content |

## 6. Depth / Elevation

| Tier | Recipe | Usage |
|---|---|---|
| Ambient | \`rgba(0,0,0,0.1) 0px 4px 16px 0px\` | Cards |

## 7. Design Guardrails

1. **CTA foreground** must be #0a0a0a on accent, never white. Text on accent is load-bearing.
2. **Radius tier** — use 6px for buttons, 12px for cards. Do not interpolate.

## 8. Responsive Behavior

### Breakpoints

| Prefix | Min-Width | Notes |
|---|---|---|
| md | 768px | Tablet |
| lg | 1024px | Desktop |

## 9. Agent Prompt Guides

\`\`\`
paste-ready prompt content here
\`\`\`
`;

describe('render-preview.mjs', () => {
  it('produces preview.html with palette, type, components, coverage badge', async () => {
    const dir = mkdtempSync(join(tmpdir(), 'prev-'));
    const mdPath = join(dir, 'DESIGN.md');
    const outPath = join(dir, 'preview.html');
    writeFileSync(mdPath, MIN_MD);
    const r = await run('node', ['scripts/render-preview.mjs', mdPath, outPath]);
    expect(r.status, `stderr: ${r.stderr}`).toBe(0);
    const html = readFileSync(outPath, 'utf8');
    // Title propagated
    expect(html).toContain('Design System Inspired by Acme');
    // Palette — accent hex rendered as chip background
    expect(html).toContain('#533afd');
    expect(html).toContain('class="swatch"');
    // Type — at least one sample uses Inter family (loaded from Google Fonts)
    expect(html).toMatch(/font-family:'Inter'/);
    // Coverage badge appears
    expect(html).toContain('parser coverage');
    // Component renders with the correct primary CTA colours
    expect(html).toMatch(/background:#533afd;color:#0a0a0a/);
    // Chrome theme defaults to light
    expect(html).toMatch(/data-chrome="light"/);
    rmSync(dir, { recursive: true, force: true });
  });

  it('--dark switches chrome theme', async () => {
    const dir = mkdtempSync(join(tmpdir(), 'prev-d-'));
    const mdPath = join(dir, 'DESIGN.md');
    const outPath = join(dir, 'preview-dark.html');
    writeFileSync(mdPath, MIN_MD);
    const r = await run('node', ['scripts/render-preview.mjs', mdPath, outPath, '--dark']);
    expect(r.status, `stderr: ${r.stderr}`).toBe(0);
    const html = readFileSync(outPath, 'utf8');
    expect(html).toMatch(/data-chrome="dark"/);
    rmSync(dir, { recursive: true, force: true });
  });

  it('shows proprietary-font warning when no Google Fonts match and no fallback declared', async () => {
    const dir = mkdtempSync(join(tmpdir(), 'prev-w-'));
    const mdPath = join(dir, 'DESIGN.md');
    const outPath = join(dir, 'preview.html');
    const propriety = MIN_MD.replace('| h1 | Inter | 48px | 700 | 1.1 | 0 |', '| h1 | Gellix | 48px | 500 | 1.0 | 0 |');
    writeFileSync(mdPath, propriety);
    const r = await run('node', ['scripts/render-preview.mjs', mdPath, outPath]);
    expect(r.status, `stderr: ${r.stderr}`).toBe(0);
    const html = readFileSync(outPath, 'utf8');
    expect(html).toContain('proprietary');
    rmSync(dir, { recursive: true, force: true });
  });
});
