import { describe, it, expect } from 'vitest';
import {
  parseDesignMd,
  validateDesignMd,
  REQUIRED_SECTIONS,
  parseMarkdownTables,
  extractPalette,
  extractTypeScale,
  extractShadows,
  extractRadii,
  extractSpacing,
  extractContainers,
  extractBreakpoints,
  extractGuardrails,
  extractAgentPromptBlock,
  extractFontAvailability,
  extractThemeStrategy,
  coverageReport,
  extractAll,
} from '../../lib/design-md.mjs';

const MINIMAL = `# Design System Inspired by Example

## 1. Visual Theme & Atmosphere
prose
## 2. Color Palette & Roles
### Primary
- **Accent** (\`#ff0000\`): main.
## 3. Typography Rules
### Font Family
- Primary: Inter
### Hierarchy
| Role | Size |
|------|------|
| Body | 16px |
## 4. Component Stylings
### Buttons
body
## 5. Layout Principles
body
## 6. Depth / Elevation
body
## 7. Design Guardrails
body
## 8. Responsive Behavior
body
## 9. Agent Prompt Guides
body
`;

describe('REQUIRED_SECTIONS', () => {
  it('has exactly 9', () => {
    expect(REQUIRED_SECTIONS).toHaveLength(9);
  });
});

describe('parseDesignMd', () => {
  it('extracts all 9 sections', () => {
    const { sections } = parseDesignMd(MINIMAL);
    expect(Object.keys(sections)).toHaveLength(9);
    expect(sections['2'].title).toMatch(/Color Palette/);
  });
  it('captures colors from section 2', () => {
    const { sections } = parseDesignMd(MINIMAL);
    expect(sections['2'].colors).toContainEqual(
      expect.objectContaining({ name: 'Accent', hex: '#ff0000' })
    );
  });
});

describe('validateDesignMd', () => {
  it('passes minimal valid', () => {
    expect(validateDesignMd(MINIMAL).ok).toBe(true);
  });
  it('fails when a section is missing', () => {
    const broken = MINIMAL.replace('## 5. Layout Principles\nbody\n', '');
    const res = validateDesignMd(broken);
    expect(res.ok).toBe(false);
    expect(res.errors.join(' ')).toMatch(/Layout Principles/);
  });
});

const RICH = `# Rich Design System

## 1. Visual Theme & Atmosphere

Prose.

## 2. Color Palette & Roles

### Brand
- **Accent** (\`#ff0000\`) — main CTA.
- **Ink** (\`#0a0a0a\` / \`rgb(10,10,10)\`) — text on accent.

### Surfaces
- **White** (\`#ffffff\`) — page canvas.

## 3. Typography Rules

### Font Availability

| Font | Role | Source | Fallback |
|---|---|---|---|
| Gellix | display | Proprietary / no public CDN | DM Sans |
| Inter | body | Google Fonts: https://fonts.google.com/?family=Inter | — |

### Hierarchy Table

| Role | Font | Size | Weight | Line-Height | Letter Spacing |
|---|---|---|---|---|---|
| H1 | Inter | 48px | 700 | 1.1 | 0 |
| Body | Inter | 16px | 400 | 1.5 | 0 |

## 4. Component Stylings

### Buttons

**Primary** (CSS-only) — description

Body.

## 5. Layout Principles

| Token | Value |
|---|---|
| layout-size-sm | 8px |
| layout-size-md | 16px |
| layout-size-lg | 24px |

| Max-Width | Purpose |
|---|---|
| 1440px | Hero |
| 1200px | Content |
| 700px | Prose |

## 6. Depth / Elevation

| Tier | Recipe | Usage |
|---|---|---|
| Ambient | \`rgba(0,0,0,0.1) 0px 4px 16px 0px\` | Cards |
| Flat | \`rgb(221,221,221) 0px 0px 0px 0px\` | Reset |

### Token Mapping

| CSS Variable | Maps To | Recipe |
|---|---|---|
| --shadow-card | Ambient | \`rgba(0,0,0,0.1) 0px 4px 16px 0px\` |
| --shadow-glow | none | \`none\` |

Buttons use \`rounded-md\` (6px) and cards use \`rounded-xl\` (12px).

## 7. Design Guardrails

1. **CTA foreground on accent** must be #0a0a0a, never white.
2. **Radius tiers** — buttons 6px, cards 12px. No interpolation.
3. **Shadow budget** — only one recipe.

### Theme Strategy for Downstream Tools

Theme strategy: light-only.

## 8. Responsive Behavior

### Breakpoints

| Prefix | Min-Width | Notes |
|---|---|---|
| sm | 640px | mobile plus |
| md | 768px | tablet |
| lg | 1024px | desktop |

## 9. Agent Prompt Guides

\`\`\`
You are a brand agent. Use these values.
\`\`\`
`;

describe('parseMarkdownTables', () => {
  it('extracts tables with header + rows', () => {
    const tables = parseMarkdownTables('\n| A | B |\n|---|---|\n| 1 | 2 |\n| 3 | 4 |\n');
    expect(tables).toHaveLength(1);
    expect(tables[0].header).toEqual(['A', 'B']);
    expect(tables[0].rows).toEqual([['1', '2'], ['3', '4']]);
  });
});

describe('extractPalette', () => {
  it('parses name/hex/rgb/role and groups by subsection title', () => {
    const p = extractPalette(RICH);
    const accent = p.find((c) => c.hex === '#ff0000');
    expect(accent).toBeTruthy();
    expect(accent.name).toMatch(/Accent/);
    expect(accent.group).toMatch(/Brand/);
    expect(accent.rgb).toEqual({ r: 255, g: 0, b: 0 });
  });
});

describe('extractTypeScale', () => {
  it('returns size + weight + family fallback from title', () => {
    const rows = extractTypeScale(RICH);
    expect(rows.length).toBeGreaterThanOrEqual(2);
    const body = rows.find((r) => /body/i.test(r.name));
    expect(body.size).toBe(16);
    expect(body.weight).toBe(400);
  });
});

describe('extractShadows', () => {
  it('reads recipes from the §6 tier table', () => {
    const s = extractShadows(RICH);
    expect(s.length).toBeGreaterThanOrEqual(2);
    expect(s.some((r) => r.recipe.includes('rgba(0,0,0,0.1)'))).toBe(true);
  });
});

describe('extractRadii', () => {
  it('detects rounded-md and rounded-xl from inline prose', () => {
    const r = extractRadii(RICH);
    const six = r.find((x) => x.px === 6);
    const twelve = r.find((x) => x.px === 12);
    expect(six).toBeTruthy();
    expect(twelve).toBeTruthy();
  });
});

describe('extractSpacing', () => {
  it('returns token + px pairs, skipping Tailwind utilities', () => {
    const s = extractSpacing(RICH);
    expect(s.find((x) => x.px === 8)).toBeTruthy();
    expect(s.find((x) => x.px === 16)).toBeTruthy();
    expect(s.find((x) => x.px === 24)).toBeTruthy();
  });
});

describe('extractContainers', () => {
  it('sorts by width desc', () => {
    const c = extractContainers(RICH);
    expect(c[0].width).toBe(1440);
    expect(c[c.length - 1].width).toBe(700);
  });
});

describe('extractBreakpoints', () => {
  it('returns prefix + minWidth', () => {
    const b = extractBreakpoints(RICH);
    expect(b.map((x) => x.prefix)).toEqual(expect.arrayContaining(['md', 'lg', 'sm']));
  });
});

describe('extractGuardrails', () => {
  it('tags known archetypes', () => {
    const g = extractGuardrails(RICH);
    expect(g.some((x) => x.archetype === 'text-on-accent')).toBe(true);
    expect(g.some((x) => x.archetype === 'radius-tier')).toBe(true);
  });
});

describe('extractFontAvailability', () => {
  it('returns structured entries with source + fallback', () => {
    const fa = extractFontAvailability(RICH);
    expect(fa).toBeTruthy();
    const gellix = fa.find((x) => /gellix/i.test(x.font));
    expect(gellix.source).toMatch(/Proprietary/i);
    expect(gellix.fallback).toMatch(/DM Sans/i);
  });

  it('returns null when Font Availability is absent', () => {
    expect(extractFontAvailability(MINIMAL)).toBe(null);
  });
});

describe('extractThemeStrategy', () => {
  it('detects light-only mode', () => {
    expect(extractThemeStrategy(RICH)?.mode).toBe('light-only');
  });
  it('returns null when subsection absent', () => {
    expect(extractThemeStrategy(MINIMAL)).toBe(null);
  });
});

describe('extractAgentPromptBlock', () => {
  it('returns the longest fenced code block from §9', () => {
    expect(extractAgentPromptBlock(RICH)).toMatch(/brand agent/);
  });
});

describe('coverageReport / extractAll', () => {
  it('reports positive counts for a rich DESIGN.md', () => {
    const cov = coverageReport(extractAll(RICH));
    expect(cov.palette).toBeGreaterThan(0);
    expect(cov.typeScale).toBeGreaterThan(0);
    expect(cov.shadows).toBeGreaterThan(0);
    expect(cov.breakpoints).toBeGreaterThan(0);
    expect(cov.themeStrategy).toBe('light-only');
    expect(cov.fontAvailability).toBeGreaterThan(0);
  });
});
