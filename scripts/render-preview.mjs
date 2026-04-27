#!/usr/bin/env node
import { readFileSync, writeFileSync } from 'node:fs';
import { extractAll, coverageReport, hexToRgb } from '../lib/design-md.mjs';

const [,, mdPath, outPath, ...flags] = process.argv;
if (!mdPath || !outPath) {
  console.error('usage: render-preview.mjs <DESIGN.md> <out.html> [--dark]');
  process.exit(2);
}
const dark = flags.includes('--dark');
const md = readFileSync(mdPath, 'utf8');
const ex = extractAll(md);
const cov = coverageReport(ex);

const titleMatch = md.match(/^#\s+(.+)$/m);
const title = titleMatch ? titleMatch[1].trim() : 'Design System';

// ─── Helpers ──────────────────────────────────────────────────────────────

function esc(s) {
  return String(s ?? '').replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));
}

function isLightColor(hex) {
  const rgb = hexToRgb(hex);
  if (!rgb) return false;
  return (0.299 * rgb.r + 0.587 * rgb.g + 0.114 * rgb.b) / 255 > 0.55;
}

function rgbString(hex) {
  const rgb = hexToRgb(hex);
  return rgb ? `rgb(${rgb.r}, ${rgb.g}, ${rgb.b})` : hex;
}

// ─── Font loading strategy ────────────────────────────────────────────────

const GOOGLE_FONT_WHITELIST = new Map([
  ['inter', 'Inter'],
  ['plus jakarta sans', 'Plus Jakarta Sans'],
  ['basier circle', null],   // proprietary, no Google Fonts equivalent
  ['gellix', null],          // proprietary
  ['inconsolata', 'Inconsolata'],
  ['dm sans', 'DM Sans'],
  ['outfit', 'Outfit'],
  ['fraunces', 'Fraunces'],
  ['satoshi', null],         // proprietary (Fontshare)
  ['manrope', 'Manrope'],
  ['space grotesk', 'Space Grotesk'],
  ['geist', 'Geist'],
  ['ibm plex sans', 'IBM Plex Sans'],
  ['roboto', 'Roboto'],
  ['instrument serif', 'Instrument Serif'],
]);

// Stacks live inside HTML style attributes delimited by double-quotes, so avoid
// double-quoted family names (which would break the attribute). Use only
// single-word fallbacks.
const FONT_FALLBACK_GROUP = {
  serif: 'Fraunces, ui-serif, Georgia, serif',
  mono: 'Inconsolata, ui-monospace, Menlo, monospace',
  sans: 'Inter, system-ui, sans-serif',
};

// Normalize a family name to a Google Fonts key, or null if not loadable
function fontLookup(raw) {
  if (!raw) return null;
  const key = String(raw).toLowerCase().replace(/[",]/g, '').trim();
  for (const [k, v] of GOOGLE_FONT_WHITELIST) {
    if (key.includes(k)) return { key: k, googleName: v };
  }
  return null;
}

// Collect unique families referenced by the type scale + font availability
function buildFontPlan() {
  const families = new Map(); // key -> { raw, googleName, source, fallback, warn }
  for (const row of ex.typeScale) {
    if (!row.family) continue;
    const lookup = fontLookup(row.family);
    if (!lookup) continue;
    if (!families.has(lookup.key)) {
      families.set(lookup.key, {
        key: lookup.key,
        raw: row.family,
        googleName: lookup.googleName,
        source: null,
        fallback: null,
        warn: lookup.googleName == null,
      });
    }
  }
  if (ex.fontAvailability) {
    for (const fa of ex.fontAvailability) {
      const lookup = fontLookup(fa.font);
      if (!lookup) continue;
      const existing = families.get(lookup.key) || { key: lookup.key, raw: fa.font, googleName: lookup.googleName };
      existing.source = fa.source;
      existing.fallback = fa.fallback;
      // If declared source resolves to a Google font we didn't detect, accept it
      if (!existing.googleName && fa.source && /google\s*fonts/i.test(fa.source)) {
        const m = fa.source.match(/family=([^&:+]+)/i);
        if (m) existing.googleName = decodeURIComponent(m[1]).replace(/\+/g, ' ');
      }
      existing.warn = !existing.googleName && !existing.fallback;
      families.set(lookup.key, existing);
    }
  }
  return [...families.values()];
}

const fontPlan = buildFontPlan();

function googleFontLinks() {
  const loadables = fontPlan.filter((f) => f.googleName).map((f) => f.googleName);
  // Also load the chrome font (Inter) always
  if (!loadables.includes('Inter')) loadables.push('Inter');
  const params = loadables.map((name) => `family=${name.replace(/ /g, '+')}:wght@100..900`).join('&');
  return `<link rel="preconnect" href="https://fonts.googleapis.com">
<link rel="preconnect" href="https://fonts.gstatic.com" crossorigin>
<link href="https://fonts.googleapis.com/css2?${params}&display=swap" rel="stylesheet">`;
}

function familyCss(raw) {
  const lookup = fontLookup(raw);
  if (!lookup) return FONT_FALLBACK_GROUP.sans;
  const family = fontPlan.find((f) => f.key === lookup.key);
  if (family?.googleName) return `'${family.googleName}', ${FONT_FALLBACK_GROUP.sans}`;
  // Proprietary with no fallback declared — use the generic sans stack
  if (/mono|inconsolata/.test(lookup.key)) return FONT_FALLBACK_GROUP.mono;
  return FONT_FALLBACK_GROUP.sans;
}

function fontWarningFor(raw) {
  const lookup = fontLookup(raw);
  if (!lookup) return null;
  const family = fontPlan.find((f) => f.key === lookup.key);
  if (!family) return null;
  if (family.googleName) return null;
  if (family.fallback) return `proprietary — using declared fallback: ${family.fallback}`;
  return `⚠ proprietary font, no fallback declared`;
}

// ─── Section renderers ────────────────────────────────────────────────────

function renderCoverageBadge() {
  const rows = [
    ['palette', cov.palette],
    ['type', cov.typeScale],
    ['shadows', cov.shadows],
    ['radii', cov.radii],
    ['spacing', cov.spacing],
    ['containers', cov.containers],
    ['breakpoints', cov.breakpoints],
    ['guardrails', `${cov.guardrailsTagged}/${cov.guardrails}`],
    ['components', `${cov.componentsTagged}/${cov.components}`],
    ['font-avail', cov.fontAvailability || '—'],
    ['theme', cov.themeStrategy || '—'],
  ];
  return `<div class="coverage">
    <div class="coverage-title">parser coverage</div>
    <div class="coverage-rows">
      ${rows.map(([k, v]) => `<span class="cov-pill ${v === 0 || v === '—' ? 'cov-miss' : 'cov-hit'}"><b>${k}</b> ${esc(v)}</span>`).join('')}
    </div>
  </div>`;
}

function renderPalette() {
  if (ex.palette.length === 0) return '';
  // Group by `group`
  const groups = new Map();
  for (const c of ex.palette) {
    if (!groups.has(c.group)) groups.set(c.group, []);
    groups.get(c.group).push(c);
  }
  const groupsHtml = [...groups.entries()].map(([group, colors]) => {
    const items = colors.map((c) => {
      const text = isLightColor(c.hex) ? '#111' : '#fff';
      return `<div class="swatch">
        <div class="chip" style="background:${esc(c.hex)};color:${text}">
          <span class="chip-hex">${esc(c.hex)}</span>
        </div>
        <div class="swatch-meta">
          <b>${esc(c.name)}</b>
          <span class="swatch-rgb">${esc(rgbString(c.hex))}</span>
          ${c.role ? `<span class="swatch-role">${esc(c.role)}</span>` : ''}
        </div>
      </div>`;
    }).join('');
    return `<div class="palette-group">
      <h3>${esc(group)}</h3>
      <div class="swatches">${items}</div>
    </div>`;
  }).join('');
  return `<section class="pv-section">
    <h2 class="pv-h2">Palette</h2>
    ${groupsHtml}
  </section>`;
}

function renderSurfaceStack() {
  // Tight inclusion rule: group OR role must positively mention a section-surface
  // role (surface/canvas/hero/footer/bg). Exclude anything whose role mentions
  // "text"/"icon"/"link"/"focus"/"illustration" which are foreground uses.
  const INCLUDE = /\b(surface|background|canvas|hero|footer|section bg|page bg|bg tier|dark tier|light tier|inverted)\b/i;
  const EXCLUDE = /\b(text|icon|link|focus|illustration|shadow|ring|logo|stroke|accent-only|border)\b/i;
  const candidates = ex.palette.filter((c) => {
    const blob = `${c.group} ${c.role}`;
    if (!INCLUDE.test(blob)) return false;
    if (EXCLUDE.test(blob)) return false;
    return true;
  });
  if (candidates.length < 2) return '';
  // Sort by luminance, darkest first
  const sorted = [...candidates].sort((a, b) => luminance(a.hex) - luminance(b.hex));
  const limited = sorted.slice(0, 10);
  const layers = limited.map((c, i) => {
    const pad = 18 + i * 14;
    const text = isLightColor(c.hex) ? '#111' : '#fff';
    return `<div class="stack-layer" style="background:${esc(c.hex)};color:${text};padding:${pad}px 20px">
      <b>${esc(c.name)}</b> <code>${esc(c.hex)}</code>
    </div>`;
  }).join('');
  return `<section class="pv-section">
    <h2 class="pv-h2">Surface Stack</h2>
    <div class="surface-stack">${layers}</div>
  </section>`;
}

function luminance(hex) {
  const rgb = hexToRgb(hex);
  if (!rgb) return 0;
  return 0.299 * rgb.r + 0.587 * rgb.g + 0.114 * rgb.b;
}

function renderTypeSpecimens() {
  if (ex.typeScale.length === 0) return '';
  // Dedup by (name, size, weight)
  const seen = new Set();
  const rows = ex.typeScale.filter((r) => {
    const key = `${r.name}|${r.size}|${r.weight}`;
    if (seen.has(key)) return false;
    seen.add(key);
    return true;
  }).sort((a, b) => b.size - a.size);

  const items = rows.map((r) => {
    const family = familyCss(r.family);
    const warn = fontWarningFor(r.family);
    // Preview size: cap at 120px for ultra-display, scale down mobile
    const previewSize = Math.min(r.size, 120);
    const lhRaw = r.lineHeight || '';
    // Parse line-height: prefer numeric ratio if "1.0" or similar; else use px
    let lineHeight = '1.2';
    const lhRatio = lhRaw.match(/\(([\d.]+)\)/) || lhRaw.match(/^([\d.]+)$/);
    const lhPx = lhRaw.match(/([\d.]+)\s*px/);
    if (lhRatio) lineHeight = lhRatio[1];
    else if (lhPx) {
      const ratio = Number(lhPx[1]) / r.size;
      lineHeight = isFinite(ratio) ? ratio.toFixed(2) : '1.2';
    }
    const trackingCss = parseTrackingCss(r.tracking);
    const specLabel = [
      r.family ? esc(r.family) : '',
      `${r.size}px`,
      `w${r.weight}`,
      lhRaw ? `lh ${esc(lhRaw)}` : '',
      r.tracking ? `track ${esc(r.tracking)}` : '',
    ].filter(Boolean).join(' · ');
    const warnHtml = warn ? `<span class="font-warn">${esc(warn)}</span>` : '';
    return `<div class="type-row">
      <div class="type-meta">
        <code class="type-name">${esc(r.name)}</code>
        <span class="type-spec">${specLabel}</span>
        ${warnHtml}
      </div>
      <div class="type-sample" style="--specimen-size:${previewSize}px;font-family:${family};font-size:${previewSize}px;font-weight:${r.weight};line-height:${lineHeight};${trackingCss}">
        ${esc(sampleFor(r))}
      </div>
    </div>`;
  }).join('');
  return `<section class="pv-section">
    <h2 class="pv-h2">Typography</h2>
    ${fontPlanSummaryHtml()}
    <div class="type-specimens">${items}</div>
  </section>`;
}

function parseTrackingCss(t) {
  if (!t) return '';
  const m = String(t).match(/(-?[\d.]+)\s*px/);
  if (m) return `letter-spacing:${m[1]}px;`;
  if (/normal/i.test(t)) return '';
  return '';
}

function sampleFor(row) {
  const s = (row.size || 16);
  if (s >= 60) return 'Grumpy wizards';
  if (s >= 32) return 'Grumpy wizards make toxic brew';
  if (s >= 20) return 'Grumpy wizards make toxic brew for the evil Queen';
  return 'The quick brown fox jumps over the lazy dog. Pack my box with five dozen liquor jugs.';
}

// ─── Color role inference (for component rendering) ───────────────────────

function findColor(testers) {
  for (const test of testers) {
    for (const c of ex.palette) {
      const blob = `${c.name} ${c.group} ${c.role}`;
      if (test.test(blob)) return c;
    }
  }
  return null;
}

const roles = {
  accent: findColor([
    /CTA\s*Primary|primary\s*CTA|Neon\s*Volt|Brand\s*Yellow|accent\s*primary/i,
    /\bCTA\b.*\bbutton/i,
    /\b(yellow|amber|primary)-?(300|400|500)\b/i,
  ]) || ex.palette.find((c) => /yellow|amber/i.test(c.group)) || null,
  accentFg: findColor([
    /fg.*on.*(yellow|amber|accent|primary)|text\s*on\s*(yellow|amber|accent|primary)|CTA\s*button\s*(fg|foreground)/i,
    /Deep\s*Olive|Warm\s*Olive\s*Dark|Near-Black\s*Primary/i,
  ]),
  surfaceBright: findColor([
    /Pure\s*White|surface-bright|primary\s*page\s*canvas/i,
    /\bWhite\b/,
  ]),
  surfaceDim: findColor([/surface\s*dim|surface\s*700|neutral-700/i]),
  textPrimary: findColor([
    /Near-Black\s*Primary|primary\s*body|text-primary|text\s*primary|body\s*text/i,
  ]),
  textMuted: findColor([/Mid-Gray|muted\s*text|text-(secondary|muted)/i]),
  border: findColor([/Border\s*Default|border-default|default\s*border/i]),
  borderAlt: findColor([/Border\s*Alternative|border-alt/i]),
  borderTinted: findColor([/Border\s*Yellow|border-primary-600|Ghost\s*Olive|tinted\s*border/i]),
  link: findColor([/Link\s*Blue|link\s*color|Interactive\s*Blue/i]),
  forestBright: findColor([/Forest\s*Bright|Surface\s*Base|surface\s*900|Body\s*Warm/i]),
};

// Pick best radii for pill/card/button
function pickRadius(patterns, fallback) {
  if (ex.radii.length === 0) return fallback;
  for (const p of patterns) {
    const hit = ex.radii.find((r) => p.test(r.token + ' ' + r.role));
    if (hit) return hit.px;
  }
  return ex.radii[0]?.px ?? fallback;
}
const radii = {
  button: pickRadius([/button|interactive|rounded-md/i, /rounded-md/i], 6),
  card: pickRadius([/card|plan|feature|rounded-xl/i, /rounded-xl/i], 12),
  badge: pickRadius([/badge|pill|rounded-md/i], 6),
  input: pickRadius([/input|form|rounded-\[3px\]/i], 6),
};

// Primary shadow (for elevated cards) — find the one with "card" or "modal" or "ambient" in role
const primaryShadow = (() => {
  const hit = ex.shadows.find((s) => /card|modal|ambient|floating|elevat/i.test(s.tier + ' ' + s.usage));
  if (hit) return hit.recipe;
  const hasInset = ex.shadows.find((s) => !/^rgb\(221,221,221\) 0px 0px 0px 0px$/.test(s.recipe));
  return hasInset ? hasInset.recipe : null;
})();

// Signature glow shadow — one with "neon", "glow", "bloom" in it
const glowShadow = ex.shadows.find((s) => /neon|glow|bloom|spread/i.test(s.tier + ' ' + s.usage + ' ' + s.recipe))?.recipe || null;

function fontPlanSummaryHtml() {
  if (fontPlan.length === 0) return '';
  const items = fontPlan.map((f) => {
    const status = f.googleName
      ? `<span class="font-status ok">Google Fonts: ${esc(f.googleName)}</span>`
      : f.fallback
        ? `<span class="font-status warn">fallback: ${esc(f.fallback)}</span>`
        : `<span class="font-status miss">⚠ proprietary · no fallback declared</span>`;
    return `<li><b>${esc(f.raw)}</b> ${status}</li>`;
  }).join('');
  return `<ul class="font-plan">${items}</ul>`;
}

// ─── Component renderers ──────────────────────────────────────────────────

function renderComponents() {
  if (!roles.accent && !roles.surfaceBright) return '';
  const accent = roles.accent?.hex || '#3d58db';
  const accentFg = roles.accentFg?.hex || '#fff';
  const surface = roles.surfaceBright?.hex || '#fff';
  const textPrimary = roles.textPrimary?.hex || '#111';
  const textMuted = roles.textMuted?.hex || '#666';
  const border = roles.border?.hex || '#e5e5e5';
  const borderTinted = roles.borderTinted?.hex || accent;
  const link = roles.link?.hex || '#2563eb';

  const buttons = `
    <h3>Buttons</h3>
    <div class="demo-row">
      <button class="brand-btn primary" style="background:${accent};color:${accentFg};border-radius:${radii.button}px">
        Primary
      </button>
      <button class="brand-btn primary hovered" style="background:${accent};color:${accentFg};border-radius:${radii.button}px;opacity:0.7">
        Hover
      </button>
      <button class="brand-btn secondary" style="background:${surface};color:${textPrimary};border:1px solid ${border};border-radius:${radii.button}px">
        Secondary
      </button>
      <button class="brand-btn ghost" style="background:transparent;color:${textPrimary};border:1px solid ${borderTinted};border-radius:${radii.button}px">
        Ghost
      </button>
      <button class="brand-btn disabled" style="background:${accent};color:${accentFg};border-radius:${radii.button}px;opacity:0.5;cursor:not-allowed" disabled>
        Disabled
      </button>
    </div>`;

  const cardShadow = primaryShadow ? `box-shadow:${primaryShadow};` : '';
  const cards = `
    <h3>Cards</h3>
    <div class="demo-grid">
      <div class="brand-card" style="background:${surface};color:${textPrimary};border:1px solid ${border};border-radius:${radii.card}px">
        <h4>Default card</h4>
        <p style="color:${textMuted}">Flat with border only</p>
      </div>
      <div class="brand-card" style="background:${surface};color:${textPrimary};border:1px solid ${border};border-radius:${radii.card}px;${cardShadow}">
        <h4>Elevated card</h4>
        <p style="color:${textMuted}">${primaryShadow ? 'With brand shadow' : 'No shadow declared'}</p>
      </div>
      <div class="brand-card featured" style="background:${surface};color:${textPrimary};border:1px solid ${borderTinted};border-radius:${radii.card}px;${cardShadow}">
        <h4>Featured card</h4>
        <p style="color:${textMuted}">Tinted border for hierarchy signal</p>
      </div>
      ${glowShadow ? `<div class="brand-card glow" style="background:${surface};color:${textPrimary};border:1px solid ${border};border-radius:${radii.card}px;box-shadow:${glowShadow}">
        <h4>Signature glow</h4>
        <p style="color:${textMuted}">Neon/glow tier</p>
      </div>` : ''}
    </div>`;

  const inputs = `
    <h3>Inputs</h3>
    <div class="demo-row">
      <input type="text" placeholder="Default input" class="brand-input" style="background:${surface};color:${textPrimary};border:1px solid ${border};border-radius:${radii.input}px;">
      <input type="text" placeholder="Focus demo (hover)" class="brand-input brand-input-focus" style="background:${surface};color:${textPrimary};border:1px solid ${borderTinted};border-radius:${radii.input}px;outline:2px solid ${link};outline-offset:2px;">
      <input type="text" placeholder="Disabled" class="brand-input" disabled style="background:${surface};color:${textMuted};border:1px solid ${border};border-radius:${radii.input}px;opacity:0.5">
    </div>`;

  const nav = `
    <h3>Navigation mockup</h3>
    <nav class="brand-nav" style="background:${surface};color:${textPrimary};border-bottom:1px solid ${border}">
      <div class="brand-nav-logo" style="color:${textPrimary}">Brand</div>
      <a href="#" style="color:${textPrimary}">Products</a>
      <a href="#" style="color:${textPrimary}">Pricing</a>
      <a href="#" style="color:${textPrimary}">Docs</a>
      <span style="flex:1"></span>
      <a href="#" style="color:${link}">Sign in</a>
      <button class="brand-btn primary" style="background:${accent};color:${accentFg};border-radius:${radii.button}px">Sign up</button>
    </nav>`;

  const mint = ex.palette.find((c) => /mint|success|highlight/i.test(c.name + ' ' + c.role));
  const badgeMint = mint?.hex || '#dbf9e4';
  const badges = `
    <h3>Badges</h3>
    <div class="demo-row">
      <span class="brand-badge" style="background:${accent};color:${accentFg};border-radius:${radii.badge}px">Primary</span>
      <span class="brand-badge" style="background:${badgeMint};color:${textPrimary};border-radius:${radii.badge}px">Success</span>
      <span class="brand-badge" style="background:${surface};color:${textPrimary};border:1px solid ${borderTinted};border-radius:${radii.badge}px">Outline</span>
      <span class="brand-badge" style="background:${surface};color:${textPrimary};border:1px solid ${border};border-radius:${radii.badge}px">Neutral</span>
    </div>`;

  // Distinctive components — tagged [CSS-only]/[HTML-required]/[JS-required]
  let distinctive = '';
  if (ex.components.length > 0) {
    const grouped = {};
    for (const c of ex.components) {
      if (!grouped[c.group]) grouped[c.group] = [];
      grouped[c.group].push(c);
    }
    const items = Object.entries(grouped).map(([group, list]) =>
      `<div class="dcomp-group">
        <h4>${esc(group)}</h4>
        <ul class="dcomp-list">
          ${list.slice(0, 6).map((c) => `<li>
            <b>${esc(c.name)}</b>
            ${c.tag ? `<span class="dcomp-tag tag-${c.tag.toLowerCase().replace(/[^a-z]/g, '-')}">${esc(c.tag)}</span>` : '<span class="dcomp-tag tag-untagged">untagged</span>'}
            <p>${esc(c.snippet || '').slice(0, 180)}${c.snippet && c.snippet.length > 180 ? '…' : ''}</p>
          </li>`).join('')}
        </ul>
      </div>`
    ).join('');
    distinctive = `<h3>Distinctive components</h3>${items}`;
  }

  return `<section class="pv-section">
    <h2 class="pv-h2">Components</h2>
    ${buttons}
    ${cards}
    ${inputs}
    ${nav}
    ${badges}
    ${distinctive}
  </section>`;
}

// ─── Scales ───────────────────────────────────────────────────────────────

function renderSpacingScale() {
  if (ex.spacing.length === 0) return '';
  const max = Math.max(...ex.spacing.map((s) => s.px));
  const items = ex.spacing.map((s) => {
    const w = Math.max(4, (s.px / max) * 100);
    const label = s.token || `${s.px}px`;
    return `<div class="spacing-row">
      <code class="spacing-label">${esc(label)}</code>
      <div class="spacing-bar" style="width:${w}%">${s.px}px</div>
    </div>`;
  }).join('');
  return `<section class="pv-section">
    <h2 class="pv-h2">Spacing scale</h2>
    <div class="spacing-list">${items}</div>
  </section>`;
}

function renderRadiusScale() {
  if (ex.radii.length === 0) return '';
  const surface = roles.surfaceBright?.hex || '#fff';
  const border = roles.border?.hex || '#e5e5e5';
  const items = ex.radii.map((r) => {
    const displayPx = r.px === 9999 ? 48 : Math.min(r.px, 48);
    return `<div class="radius-chip">
      <div class="radius-box" style="border-radius:${r.px}px;background:${surface};border:1px solid ${border}"></div>
      <code>${r.px === 9999 ? 'full' : r.px + 'px'}</code>
      <span class="radius-token">${esc(r.token || '')}</span>
    </div>`;
  }).join('');
  return `<section class="pv-section">
    <h2 class="pv-h2">Radius scale</h2>
    <div class="radius-list">${items}</div>
  </section>`;
}

function renderContainers() {
  if (ex.containers.length === 0) return '';
  const max = Math.max(...ex.containers.map((c) => c.width));
  const items = ex.containers.map((c) => {
    const w = Math.max(10, (c.width / max) * 100);
    return `<div class="container-row">
      <code class="container-label">${c.width}px</code>
      <div class="container-bar" style="width:${w}%"></div>
      <span class="container-purpose">${esc(c.purpose)}</span>
    </div>`;
  }).join('');
  return `<section class="pv-section">
    <h2 class="pv-h2">Container widths</h2>
    <div class="container-list">${items}</div>
  </section>`;
}

function renderShadows() {
  if (ex.shadows.length === 0) return '';
  const surface = roles.surfaceBright?.hex || '#fff';
  const panels = ex.shadows.map((s) => {
    const isInset = /inset/i.test(s.recipe);
    return `<div class="shadow-panel-wrap">
      <div class="shadow-panel" style="background:${surface};box-shadow:${esc(s.recipe)};${isInset ? '' : ''}">
        <b>${esc(s.tier || 'Shadow')}</b>
        ${s.usage ? `<span>${esc(s.usage)}</span>` : ''}
      </div>
      <code class="shadow-recipe">${esc(s.recipe)}</code>
    </div>`;
  }).join('');
  const mapping = ex.shadowTokenMapping ? `<div class="shadow-mapping">
    <h3>Token mapping</h3>
    <table>
      <thead><tr><th>CSS Variable</th><th>Maps To</th><th>Recipe</th></tr></thead>
      <tbody>
        ${ex.shadowTokenMapping.map((m) => `<tr><td><code>${esc(m.variable)}</code></td><td>${esc(m.mapsTo)}</td><td><code>${esc(m.recipe)}</code></td></tr>`).join('')}
      </tbody>
    </table>
  </div>` : '';
  return `<section class="pv-section">
    <h2 class="pv-h2">Shadows / Elevation</h2>
    <div class="shadow-panels">${panels}</div>
    ${mapping}
  </section>`;
}

// ─── Breakpoints ──────────────────────────────────────────────────────────

function renderBreakpoints() {
  if (ex.breakpoints.length === 0) return '';
  const filtered = ex.breakpoints.filter((b) => b.minWidth != null && b.minWidth > 0);
  const max = Math.max(...filtered.map((b) => b.minWidth), 1536);
  const items = filtered.map((b) => {
    const left = (b.minWidth / max) * 100;
    return `<div class="bp-marker" style="left:${left}%">
      <div class="bp-line"></div>
      <code class="bp-label">${esc(b.prefix)}</code>
      <span class="bp-width">${b.minWidth}px</span>
    </div>`;
  }).join('');
  return `<section class="pv-section">
    <h2 class="pv-h2">Breakpoints</h2>
    <div class="bp-track">${items}</div>
    <div class="bp-notes">
      ${filtered.map((b) => `<div><code>${esc(b.prefix)}</code> <b>${b.minWidth}px</b> <span>${esc(b.notes)}</span></div>`).join('')}
    </div>
  </section>`;
}

// ─── Guardrails (do/don't archetype registry) ─────────────────────────────

function renderGuardrails() {
  if (ex.guardrails.length === 0) return '';
  const accent = roles.accent?.hex || '#3d58db';
  const accentFg = roles.accentFg?.hex || '#111';
  const surface = roles.surfaceBright?.hex || '#fff';
  const textPrimary = roles.textPrimary?.hex || '#111';
  const border = roles.border?.hex || '#e5e5e5';
  const borderTinted = roles.borderTinted?.hex || accent;

  const archetypes = {
    'text-on-accent': {
      title: 'CTA foreground on accent',
      good: `<button style="background:${accent};color:${accentFg};border:0;padding:10px 18px;border-radius:${radii.button}px;font-weight:600">Correct fg color</button>`,
      bad: `<button style="background:${accent};color:#fff;border:0;padding:10px 18px;border-radius:${radii.button}px;font-weight:600">White on accent (contrast fail)</button>`,
    },
    'neutral-vs-tinted-border': {
      title: 'Neutral vs tinted border',
      good: `<div style="background:${surface};padding:16px;border:1px solid ${borderTinted};border-radius:${radii.card}px;color:${textPrimary}"><b>Tinted border</b> — semantic (highlighted/recommended)</div>`,
      bad: `<div style="background:${surface};padding:16px;border:1px solid ${border};border-radius:${radii.card}px;color:${textPrimary}"><b>Neutral border</b> — structural only; not for highlighting</div>`,
    },
    'radius-tier': {
      title: 'Radius tiers are fixed',
      good: `<div style="background:${accent};color:${accentFg};padding:12px 18px;border-radius:${radii.button}px;display:inline-block;font-weight:600">Button @ ${radii.button}px</div>`,
      bad: `<div style="background:${accent};color:${accentFg};padding:12px 18px;border-radius:9999px;display:inline-block;font-weight:600">Wrong radius (pill)</div>`,
    },
    'shadow-budget': primaryShadow ? {
      title: 'Shadow budget — one recipe',
      good: `<div style="background:${surface};color:${textPrimary};padding:16px;border-radius:${radii.card}px;box-shadow:${primaryShadow};border:1px solid ${border}"><b>Brand shadow</b></div>`,
      bad: `<div style="background:${surface};color:${textPrimary};padding:16px;border-radius:${radii.card}px;box-shadow:0 8px 32px rgba(0,0,0,0.3);border:1px solid ${border}"><b>Arbitrary shadow</b></div>`,
    } : null,
    'hero-vs-inverted': {
      title: 'Hero surface',
      good: `<div style="background:${surface};color:${textPrimary};padding:16px;border-radius:${radii.card}px;border:1px solid ${border}"><b>Light hero</b> — default page canvas</div>`,
      bad: (() => {
        const dark = ex.palette.find((c) => /forest\s*deep|surface\s*900|canvas\s*deep|primary\s*dark/i.test(c.name + ' ' + c.role));
        const darkBg = dark?.hex || '#002510';
        return `<div style="background:${darkBg};color:#fff;padding:16px;border-radius:${radii.card}px"><b>Wrong if brand is light-hero</b></div>`;
      })(),
    },
    'accent-singular': {
      title: 'Accent as single punctuation',
      good: `<div style="padding:14px;background:${surface};color:${textPrimary};border:1px solid ${border};border-radius:${radii.card}px">Mostly neutral prose with one <button style="background:${accent};color:${accentFg};border:0;padding:4px 10px;border-radius:${radii.button}px;font-weight:600">CTA</button> accent</div>`,
      bad: `<div style="padding:14px;background:${accent};color:${accentFg};border-radius:${radii.card}px">Everything in accent color (overloaded)</div>`,
    },
  };

  const taggedSet = new Set();
  const pairs = [];
  for (const g of ex.guardrails) {
    if (!g.archetype) continue;
    if (taggedSet.has(g.archetype)) continue;
    const arch = archetypes[g.archetype];
    if (!arch) continue;
    taggedSet.add(g.archetype);
    pairs.push({ guardrail: g, arch });
    if (pairs.length >= 5) break;
  }

  const pairsHtml = pairs.map(({ guardrail, arch }) => `
    <div class="gr-pair">
      <div class="gr-head">
        <b>${esc(arch.title)}</b>
        <span class="gr-text">${esc((guardrail.summary || '') + (guardrail.text ? ' — ' + guardrail.text : ''))}</span>
      </div>
      <div class="gr-examples">
        <div class="gr-example gr-good"><span class="gr-badge ok">✓ correct</span>${arch.good}</div>
        <div class="gr-example gr-bad"><span class="gr-badge bad">✗ incorrect</span>${arch.bad}</div>
      </div>
    </div>`).join('');

  const unmatched = ex.guardrails.filter((g) => !g.archetype).slice(0, 8);
  const listHtml = unmatched.length > 0 ? `
    <h3>Other guardrails</h3>
    <ul class="gr-text-list">
      ${unmatched.map((g) => `<li><b>${esc(g.summary || 'Rule')}</b> — ${esc(g.text)}</li>`).join('')}
    </ul>` : '';

  if (pairs.length === 0 && unmatched.length === 0) return '';
  return `<section class="pv-section">
    <h2 class="pv-h2">Guardrails</h2>
    ${pairsHtml ? `<div class="gr-pairs">${pairsHtml}</div>` : ''}
    ${listHtml}
  </section>`;
}

// ─── Agent prompt ─────────────────────────────────────────────────────────

function renderAgentPrompt() {
  if (!ex.agentPrompt) return '';
  return `<section class="pv-section">
    <h2 class="pv-h2">Agent prompt</h2>
    <div class="agent-prompt-wrap">
      <button class="copy-btn" onclick="copyPrompt(this)">Copy</button>
      <pre id="agent-prompt">${esc(ex.agentPrompt)}</pre>
    </div>
  </section>`;
}

// ─── CSS ──────────────────────────────────────────────────────────────────

const CHROME_CSS = `
:root {
  --fg: #111;
  --fg-muted: #666;
  --fg-subtle: #999;
  --bg: #fafafa;
  --panel: #fff;
  --line: #e5e5e5;
  --accent: #3d58db;
  --warn: #c2410c;
  --miss: #991b1b;
  --ok: #047857;
}
[data-chrome="dark"] {
  --fg: #e5e5e5;
  --fg-muted: #aaa;
  --fg-subtle: #888;
  --bg: #0b0b0b;
  --panel: #151515;
  --line: #2a2a2a;
}
* { box-sizing: border-box; }
html { font-family: Inter, system-ui, -apple-system, sans-serif; color: var(--fg); background: var(--bg); font-size: 15px; line-height: 1.5; }
body { margin: 0; padding: 0 0 120px; }
.pv-header { padding: 32px 32px 16px; border-bottom: 1px solid var(--line); background: var(--panel); display: flex; flex-direction: column; gap: 14px; }
.pv-title { margin: 0; font-weight: 800; font-size: 28px; letter-spacing: -0.5px; }
.pv-subtitle { margin: 0; color: var(--fg-muted); font-size: 14px; }
.pv-section { padding: 28px 32px; border-bottom: 1px solid var(--line); }
.pv-h2 { margin: 0 0 18px; font-size: 11px; font-weight: 700; text-transform: uppercase; letter-spacing: 1.4px; color: var(--fg-muted); }
.pv-section h3 { margin: 16px 0 12px; font-size: 13px; font-weight: 700; color: var(--fg); }
.pv-chrome-btn { background: var(--panel); border: 1px solid var(--line); color: var(--fg); padding: 4px 12px; border-radius: 4px; font-size: 12px; cursor: pointer; }
.pv-chrome-btn:hover { background: var(--line); }

/* Coverage badge */
.coverage { display: flex; flex-direction: column; gap: 6px; }
.coverage-title { font-size: 10px; text-transform: uppercase; letter-spacing: 1px; color: var(--fg-subtle); }
.coverage-rows { display: flex; flex-wrap: wrap; gap: 6px; }
.cov-pill { display: inline-flex; gap: 6px; font-size: 11px; padding: 3px 8px; border-radius: 3px; background: var(--panel); border: 1px solid var(--line); font-variant-numeric: tabular-nums; }
.cov-pill b { color: var(--fg-muted); font-weight: 600; }
.cov-pill.cov-miss { border-color: color-mix(in srgb, var(--miss) 30%, var(--line)); background: color-mix(in srgb, var(--miss) 6%, var(--panel)); }

/* Palette */
.palette-group + .palette-group { margin-top: 18px; }
.swatches { display: grid; grid-template-columns: repeat(auto-fill, minmax(220px, 1fr)); gap: 10px; }
.swatch { border: 1px solid var(--line); border-radius: 6px; overflow: hidden; background: var(--panel); }
.chip { height: 80px; display: flex; align-items: flex-end; justify-content: flex-end; padding: 8px 10px; font-family: ui-monospace, monospace; font-size: 11px; font-weight: 600; }
.swatch-meta { padding: 10px 12px; display: flex; flex-direction: column; gap: 3px; }
.swatch-meta b { font-size: 13px; font-weight: 700; }
.swatch-rgb { color: var(--fg-muted); font-size: 11px; font-family: ui-monospace, monospace; }
.swatch-role { color: var(--fg-subtle); font-size: 11px; line-height: 1.4; }

/* Surface stack */
.surface-stack { border-radius: 8px; overflow: hidden; border: 1px solid var(--line); }
.stack-layer { font-size: 12px; font-family: ui-monospace, monospace; }
.stack-layer b { font-family: Inter, system-ui, sans-serif; font-size: 13px; margin-right: 8px; }

/* Typography */
.font-plan { margin: 0 0 18px; padding: 12px 16px; list-style: none; background: var(--panel); border: 1px solid var(--line); border-radius: 6px; display: flex; flex-direction: column; gap: 6px; font-size: 12px; }
.font-plan b { font-weight: 700; }
.font-status { font-size: 11px; padding: 2px 6px; border-radius: 3px; margin-left: 6px; }
.font-status.ok { background: color-mix(in srgb, var(--ok) 10%, transparent); color: var(--ok); }
.font-status.warn { background: color-mix(in srgb, var(--warn) 10%, transparent); color: var(--warn); }
.font-status.miss { background: color-mix(in srgb, var(--miss) 12%, transparent); color: var(--miss); }
.type-specimens { display: flex; flex-direction: column; gap: 20px; }
.type-row { padding: 14px 0; border-bottom: 1px dashed var(--line); }
.type-row:last-child { border-bottom: 0; }
.type-meta { display: flex; gap: 12px; align-items: baseline; flex-wrap: wrap; margin-bottom: 10px; font-size: 11px; color: var(--fg-muted); }
.type-name { font-family: ui-monospace, monospace; color: var(--fg); }
.type-spec { font-family: ui-monospace, monospace; }
.font-warn { color: var(--warn); font-weight: 600; }
.type-sample { overflow-wrap: break-word; word-break: break-word; }

/* Components */
.demo-row { display: flex; gap: 12px; align-items: center; flex-wrap: wrap; padding: 12px 0; }
.demo-grid { display: grid; grid-template-columns: repeat(auto-fit, minmax(240px, 1fr)); gap: 16px; padding: 12px 0; }
.brand-btn { font-family: Inter, system-ui, sans-serif; font-size: 14px; font-weight: 600; padding: 10px 18px; cursor: pointer; line-height: 1; }
.brand-btn.hovered { cursor: default; }
.brand-card { padding: 20px; min-height: 100px; }
.brand-card h4 { margin: 0 0 8px; font-size: 16px; font-weight: 700; }
.brand-card p { margin: 0; font-size: 13px; }
.brand-input { font-family: Inter, system-ui, sans-serif; font-size: 14px; padding: 10px 14px; outline: none; }
.brand-nav { display: flex; align-items: center; gap: 24px; padding: 12px 20px; border-radius: 6px; flex-wrap: wrap; }
.brand-nav a { text-decoration: none; font-size: 14px; font-weight: 500; }
.brand-nav .brand-nav-logo { font-weight: 700; font-size: 16px; }
.brand-badge { display: inline-block; font-size: 12px; font-weight: 600; padding: 4px 10px; }
.dcomp-group { margin-top: 12px; }
.dcomp-list { list-style: none; padding: 0; margin: 0; display: flex; flex-direction: column; gap: 10px; }
.dcomp-list li { border-left: 2px solid var(--line); padding: 4px 12px; }
.dcomp-list li p { margin: 4px 0 0; color: var(--fg-muted); font-size: 12px; line-height: 1.4; }
.dcomp-tag { font-size: 10px; font-weight: 700; padding: 2px 6px; border-radius: 3px; margin-left: 8px; text-transform: uppercase; letter-spacing: 0.5px; }
.tag-css-only { background: color-mix(in srgb, var(--ok) 15%, transparent); color: var(--ok); }
.tag-html-required { background: color-mix(in srgb, var(--warn) 15%, transparent); color: var(--warn); }
.tag-js-required { background: color-mix(in srgb, var(--miss) 15%, transparent); color: var(--miss); }
.tag-untagged { background: var(--line); color: var(--fg-subtle); }

/* Spacing scale */
.spacing-list { display: flex; flex-direction: column; gap: 6px; }
.spacing-row { display: grid; grid-template-columns: 160px 1fr; gap: 12px; align-items: center; }
.spacing-label { font-size: 11px; font-family: ui-monospace, monospace; color: var(--fg-muted); text-align: right; }
.spacing-bar { background: var(--fg); color: var(--bg); height: 26px; padding: 0 10px; display: flex; align-items: center; font-size: 11px; font-family: ui-monospace, monospace; font-weight: 600; min-width: 40px; border-radius: 2px; }

/* Radius scale */
.radius-list { display: flex; gap: 16px; flex-wrap: wrap; }
.radius-chip { display: flex; flex-direction: column; align-items: center; gap: 6px; font-size: 11px; }
.radius-box { width: 72px; height: 72px; }
.radius-chip code { font-family: ui-monospace, monospace; font-weight: 600; }
.radius-token { color: var(--fg-subtle); font-family: ui-monospace, monospace; }

/* Containers */
.container-list { display: flex; flex-direction: column; gap: 6px; }
.container-row { display: grid; grid-template-columns: 70px 1fr 2fr; gap: 12px; align-items: center; font-size: 12px; }
.container-label { font-family: ui-monospace, monospace; font-weight: 600; text-align: right; }
.container-bar { background: var(--accent); opacity: 0.3; height: 18px; border-radius: 2px; }
.container-purpose { color: var(--fg-muted); }

/* Shadows */
.shadow-panels { display: grid; grid-template-columns: repeat(auto-fit, minmax(260px, 1fr)); gap: 28px; padding: 16px 0 8px; }
.shadow-panel-wrap { display: flex; flex-direction: column; gap: 8px; }
.shadow-panel { min-height: 120px; padding: 20px; border-radius: 8px; display: flex; flex-direction: column; justify-content: center; gap: 4px; color: var(--fg); }
.shadow-panel b { font-size: 14px; font-weight: 700; }
.shadow-panel span { font-size: 12px; color: var(--fg-muted); }
.shadow-recipe { font-family: ui-monospace, monospace; font-size: 10px; color: var(--fg-muted); word-break: break-all; line-height: 1.4; }
.shadow-mapping { margin-top: 20px; }
.shadow-mapping table { width: 100%; border-collapse: collapse; font-size: 12px; }
.shadow-mapping th, .shadow-mapping td { text-align: left; padding: 8px 12px; border-bottom: 1px solid var(--line); }
.shadow-mapping th { color: var(--fg-muted); font-weight: 600; font-size: 11px; text-transform: uppercase; letter-spacing: 0.5px; }
.shadow-mapping code { font-family: ui-monospace, monospace; font-size: 11px; }

/* Breakpoints */
.bp-track { position: relative; height: 80px; border-bottom: 2px solid var(--line); margin-bottom: 16px; }
.bp-marker { position: absolute; bottom: 0; display: flex; flex-direction: column; align-items: flex-start; gap: 4px; }
.bp-line { width: 1px; height: 60px; background: var(--fg-subtle); }
.bp-label { font-family: ui-monospace, monospace; font-size: 11px; font-weight: 700; color: var(--fg); position: absolute; bottom: 70px; left: -18px; }
.bp-width { font-size: 10px; color: var(--fg-muted); position: absolute; bottom: -18px; left: -18px; font-family: ui-monospace, monospace; white-space: nowrap; }
.bp-notes { font-size: 12px; color: var(--fg-muted); display: flex; flex-direction: column; gap: 4px; margin-top: 32px; }
.bp-notes code { color: var(--fg); font-weight: 600; font-family: ui-monospace, monospace; margin-right: 6px; }
.bp-notes b { color: var(--fg); margin-right: 8px; }

/* Guardrails */
.gr-pairs { display: flex; flex-direction: column; gap: 24px; }
.gr-pair { border: 1px solid var(--line); border-radius: 8px; padding: 16px; background: var(--panel); }
.gr-head { margin-bottom: 12px; }
.gr-head b { font-size: 14px; font-weight: 700; display: block; margin-bottom: 4px; }
.gr-text { font-size: 12px; color: var(--fg-muted); line-height: 1.4; }
.gr-examples { display: grid; grid-template-columns: 1fr 1fr; gap: 12px; }
.gr-example { padding: 16px; border-radius: 6px; display: flex; flex-direction: column; gap: 12px; align-items: flex-start; }
.gr-good { background: color-mix(in srgb, var(--ok) 6%, transparent); }
.gr-bad { background: color-mix(in srgb, var(--miss) 6%, transparent); }
.gr-badge { font-size: 10px; font-weight: 700; padding: 2px 8px; border-radius: 3px; text-transform: uppercase; letter-spacing: 0.5px; }
.gr-badge.ok { background: var(--ok); color: #fff; }
.gr-badge.bad { background: var(--miss); color: #fff; }
.gr-text-list { list-style: none; padding: 0; margin: 0; display: flex; flex-direction: column; gap: 6px; font-size: 12px; color: var(--fg-muted); }
.gr-text-list b { color: var(--fg); font-weight: 600; }

/* Agent prompt */
.agent-prompt-wrap { position: relative; }
.agent-prompt-wrap pre { background: var(--panel); border: 1px solid var(--line); border-radius: 6px; padding: 16px 20px; font-family: ui-monospace, monospace; font-size: 11px; line-height: 1.5; overflow: auto; max-height: 480px; white-space: pre-wrap; color: var(--fg); }
.copy-btn { position: absolute; top: 8px; right: 8px; background: var(--fg); color: var(--bg); border: 0; padding: 6px 12px; border-radius: 4px; font-size: 11px; font-weight: 600; cursor: pointer; }
.copy-btn:hover { opacity: 0.85; }
.copy-btn.copied { background: var(--ok); color: #fff; }

/* Responsive */
html, body { max-width: 100%; overflow-x: hidden; }
.type-sample { max-width: 100%; overflow-wrap: anywhere; word-break: break-word; }
.shadow-panels, .demo-grid, .demo-row, .radius-list, .swatches { max-width: 100%; }
.agent-prompt-wrap pre { max-width: 100%; }

@media (max-width: 720px) {
  .pv-section { padding: 20px 16px; }
  .pv-header { padding: 20px 16px; }
  .gr-examples { grid-template-columns: 1fr; }
  .container-row { grid-template-columns: 60px 1fr; }
  .container-purpose { grid-column: 1 / -1; padding-left: 72px; }
  .spacing-row { grid-template-columns: 120px 1fr; }
  .type-sample { font-size: clamp(20px, 12vw, var(--specimen-size, 120px)); }
}
@media (max-width: 480px) {
  /* Cap all specimens to viewport width on tiny screens */
  .type-sample { font-size: min(12vw, var(--specimen-size, 40px)); }
}
`;

// ─── Assemble ─────────────────────────────────────────────────────────────

const html = `<!doctype html>
<html lang="en" data-chrome="${dark ? 'dark' : 'light'}">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width,initial-scale=1">
<title>${esc(title)} — preview</title>
${googleFontLinks()}
<style>${CHROME_CSS}</style>
</head>
<body>
<header class="pv-header">
  <h1 class="pv-title">${esc(title)}</h1>
  <p class="pv-subtitle">Living component showcase — rendered from DESIGN.md</p>
  ${renderCoverageBadge()}
</header>
${renderPalette()}
${renderSurfaceStack()}
${renderTypeSpecimens()}
${renderComponents()}
${renderSpacingScale()}
${renderRadiusScale()}
${renderContainers()}
${renderShadows()}
${renderBreakpoints()}
${renderGuardrails()}
${renderAgentPrompt()}
<script>
function copyPrompt(btn) {
  const pre = document.getElementById('agent-prompt');
  if (!pre) return;
  navigator.clipboard.writeText(pre.textContent).then(() => {
    btn.classList.add('copied');
    btn.textContent = 'Copied';
    setTimeout(() => { btn.classList.remove('copied'); btn.textContent = 'Copy'; }, 1500);
  });
}
</script>
</body>
</html>`;

writeFileSync(outPath, html);
process.exit(0);
