export const REQUIRED_SECTIONS = [
  { n: 1, title: 'Visual Theme & Atmosphere' },
  { n: 2, title: 'Color Palette & Roles' },
  { n: 3, title: 'Typography Rules' },
  { n: 4, title: 'Component Stylings' },
  { n: 5, title: 'Layout Principles' },
  { n: 6, title: 'Depth / Elevation' },
  { n: 7, title: 'Design Guardrails' },
  { n: 8, title: 'Responsive Behavior' },
  { n: 9, title: 'Agent Prompt Guides' },
];

const HEADER_RE = /^##\s+(\d+)\.\s+(.+?)\s*$/gm;
const SUB_HEADER_RE = /^###\s+(.+?)\s*$/gm;
const HEX_RE = /#([0-9a-fA-F]{3,8})\b/g;
const FENCE_RE = /```([a-z]*)\n([\s\S]*?)```/g;

export function parseDesignMd(md) {
  const sections = {};
  const matches = [...md.matchAll(HEADER_RE)];
  for (let i = 0; i < matches.length; i++) {
    const m = matches[i];
    const n = m[1];
    const title = m[2].trim();
    const start = m.index + m[0].length;
    const end = i + 1 < matches.length ? matches[i + 1].index : md.length;
    const body = md.slice(start, end).trim();
    sections[n] = { n: Number(n), title, body, subsections: splitSubsections(body) };
    if (n === '2') sections[n].colors = extractColors(body);
  }
  return { sections };
}

function splitSubsections(body) {
  const out = [];
  const matches = [...body.matchAll(SUB_HEADER_RE)];
  if (matches.length === 0) return [{ title: null, body }];
  if (matches[0].index > 0) out.push({ title: null, body: body.slice(0, matches[0].index).trim() });
  for (let i = 0; i < matches.length; i++) {
    const m = matches[i];
    const start = m.index + m[0].length;
    const end = i + 1 < matches.length ? matches[i + 1].index : body.length;
    out.push({ title: m[1].trim(), body: body.slice(start, end).trim() });
  }
  return out;
}

function extractColors(body) {
  const out = [];
  const re = /-\s+\*\*([^*]+?)\*\*\s*\(`([^`]+)`\)/g;
  for (const m of body.matchAll(re)) {
    out.push({ name: m[1].trim(), hex: normalizeHex(m[2].trim()) });
  }
  return out;
}

function normalizeHex(h) {
  const cleaned = h.replace(/[^#0-9a-fA-F]/g, '');
  if (/^#[0-9a-fA-F]{3}$/.test(cleaned)) {
    return '#' + cleaned.slice(1).split('').map((c) => c + c).join('').toLowerCase();
  }
  if (/^#[0-9a-fA-F]{6}$/.test(cleaned)) return cleaned.toLowerCase();
  if (/^#[0-9a-fA-F]{8}$/.test(cleaned)) return cleaned.toLowerCase();
  return null;
}

function hexToRgb(hex) {
  const h = hex.replace('#', '');
  if (h.length === 6) {
    return {
      r: parseInt(h.slice(0, 2), 16),
      g: parseInt(h.slice(2, 4), 16),
      b: parseInt(h.slice(4, 6), 16),
    };
  }
  return null;
}

export function validateDesignMd(md) {
  const errors = [];
  const { sections } = parseDesignMd(md);
  const seen = [];
  for (const req of REQUIRED_SECTIONS) {
    const s = sections[String(req.n)];
    if (!s) {
      errors.push(`missing section ${req.n}: ${req.title}`);
      continue;
    }
    if (!s.title.toLowerCase().includes(req.title.split(' ')[0].toLowerCase())) {
      errors.push(`section ${req.n} title mismatch: got "${s.title}"`);
    }
    seen.push(req.n);
  }
  for (let i = 1; i < seen.length; i++) {
    if (seen[i] < seen[i - 1]) errors.push(`sections out of order near ${seen[i]}`);
  }
  return { ok: errors.length === 0, errors };
}

// ─── Generic markdown table parser ─────────────────────────────────────────

export function parseMarkdownTables(body) {
  const tables = [];
  const lines = body.split('\n');
  let i = 0;
  while (i < lines.length) {
    const line = lines[i];
    if (isTableRow(line) && i + 1 < lines.length && isSeparatorRow(lines[i + 1])) {
      const header = splitRow(line);
      const rows = [];
      i += 2;
      while (i < lines.length && isTableRow(lines[i])) {
        rows.push(splitRow(lines[i]));
        i++;
      }
      tables.push({ header, rows });
    } else {
      i++;
    }
  }
  return tables;
}

function isTableRow(line) {
  return /^\s*\|.+\|\s*$/.test(line);
}

function isSeparatorRow(line) {
  return /^\s*\|[\s\-:|]+\|\s*$/.test(line) && /-/.test(line);
}

function splitRow(line) {
  return line.trim().replace(/^\||\|$/g, '').split('|').map((c) => c.trim());
}

function colIndex(header, patterns) {
  for (let i = 0; i < header.length; i++) {
    const h = header[i].toLowerCase();
    for (const pat of patterns) {
      if (typeof pat === 'string' ? h.includes(pat) : pat.test(h)) return i;
    }
  }
  return -1;
}

function stripMd(s) {
  if (s == null) return '';
  return String(s).replace(/[*`_~]/g, '').replace(/\s+/g, ' ').trim();
}

function parsePx(s) {
  if (s == null) return null;
  const m = String(s).match(/(-?\d+(?:\.\d+)?)\s*px/i);
  if (m) return Number(m[1]);
  const m2 = String(s).match(/^(-?\d+(?:\.\d+)?)$/);
  if (m2) return Number(m2[1]);
  return null;
}

function parseWeight(s) {
  if (s == null) return null;
  const m = String(s).match(/\b(100|200|300|400|500|600|700|800|900)\b/);
  return m ? Number(m[1]) : null;
}

// ─── Palette extractor ─────────────────────────────────────────────────────

export function extractPalette(md) {
  const { sections } = parseDesignMd(md);
  const s = sections['2'];
  if (!s) return [];
  const out = [];
  const seen = new Set();
  for (const sub of s.subsections) {
    const group = sub.title ? cleanGroup(sub.title) : 'Uncategorized';
    // Line-by-line: for each bullet/numbered line, extract the first hex
    // and the first bold name; everything after the hex becomes the role.
    const lines = sub.body.split('\n');
    for (const line of lines) {
      if (!/^\s*(?:[-*]|\d+\.)\s+/.test(line)) continue;
      const hexMatch = line.match(/#[0-9a-fA-F]{3,8}\b/);
      if (!hexMatch) continue;
      const hex = normalizeHex(hexMatch[0]);
      if (!hex || seen.has(hex)) continue;
      const nameMatch = line.match(/\*\*([^*]+?)\*\*/);
      const name = nameMatch
        ? stripMd(nameMatch[1]).replace(/\s*\/.*$/, '').trim()
        : stripMd(line.replace(/^\s*(?:[-*]|\d+\.)\s+/, '').slice(0, 60));
      const afterHex = line.slice(line.indexOf(hexMatch[0]) + hexMatch[0].length);
      const role = stripMd(afterHex)
        .replace(/^[^\w]*/, '')
        .replace(/^\/\s*rgb\([^)]+\)\)?[:.]?\s*/, '')
        .replace(/^[)]?[`]?[:]?\s*/, '')
        .slice(0, 240);
      seen.add(hex);
      out.push({ group, name, hex, rgb: hexToRgb(hex), role });
    }
    // Also pick up hex values in table cells within §2 (Alpha Surfaces tables etc)
    const tables = parseMarkdownTables(sub.body);
    for (const t of tables) {
      for (const row of t.rows) {
        for (const cell of row) {
          const m = cell.match(/#[0-9a-fA-F]{3,8}\b/);
          if (!m) continue;
          const hex = normalizeHex(m[0]);
          if (!hex || seen.has(hex)) continue;
          const label = stripMd(row[0] || '').slice(0, 60) || 'Palette Entry';
          seen.add(hex);
          out.push({ group, name: label, hex, rgb: hexToRgb(hex), role: stripMd(row[row.length - 1] || '').slice(0, 240) });
        }
      }
    }
  }
  return out;
}

function cleanGroup(title) {
  return title.replace(/^\d+\.\d+\s*/, '').replace(/—.*$/, '').trim();
}

// ─── Type scale extractor ─────────────────────────────────────────────────

export function extractTypeScale(md) {
  const { sections } = parseDesignMd(md);
  const s = sections['3'];
  if (!s) return [];
  const out = [];
  // For each subsection, parse tables and use subsection title as family fallback
  for (const sub of s.subsections) {
    const titleFamily = inferFamilyFromTitle(sub.title);
    const tables = parseMarkdownTables(sub.body);
    for (const t of tables) {
      const nameIdx = colIndex(t.header, ['role', 'token', 'style', 'name']);
      const fontIdx = colIndex(t.header, ['font', 'family']);
      const sizeIdx = colIndex(t.header, ['size']);
      const weightIdx = colIndex(t.header, ['weight']);
      const lhIdx = colIndex(t.header, ['line-height', 'line height', 'leading', 'lh']);
      const trackIdx = colIndex(t.header, ['tracking', 'letter', 'spacing']);
      const notesIdx = colIndex(t.header, ['note', 'usage', 'pages']);
      if (sizeIdx < 0 || weightIdx < 0) continue;
      for (const row of t.rows) {
        const name = nameIdx >= 0 ? stripMd(row[nameIdx]) : '';
        const size = parsePx(row[sizeIdx]);
        const weight = parseWeight(row[weightIdx]);
        if (!name || size == null) continue;
        const family = fontIdx >= 0 ? stripMd(row[fontIdx]) : null;
        out.push({
          name,
          family: family || titleFamily,
          size,
          weight: weight ?? 400,
          lineHeight: lhIdx >= 0 ? stripMd(row[lhIdx]) : null,
          tracking: trackIdx >= 0 ? stripMd(row[trackIdx]) : null,
          role: notesIdx >= 0 ? stripMd(row[notesIdx]) : '',
        });
      }
    }
  }
  return out;
}

const FAMILY_HINTS = /\b(gellix|plus\s*jakarta\s*sans|basier\s*circle|inter|inconsolata|space\s*grotesk|dm\s*sans|outfit|fraunces|satoshi|manrope|geist|ibm\s*plex\s*sans|roboto)\b/i;
function inferFamilyFromTitle(title) {
  if (!title) return null;
  const m = title.match(FAMILY_HINTS);
  if (!m) return null;
  return m[1].replace(/\s+/g, ' ').replace(/(^|\s)\w/g, (c) => c.toUpperCase()).trim();
}

// ─── Font Availability extractor ──────────────────────────────────────────

export function extractFontAvailability(md) {
  const { sections } = parseDesignMd(md);
  const s = sections['3'];
  if (!s) return null;
  const sub = s.subsections.find((x) => x.title && /font\s*availability/i.test(x.title));
  if (!sub) return null;
  const out = [];
  const tables = parseMarkdownTables(sub.body);
  for (const t of tables) {
    const fontIdx = colIndex(t.header, ['font']);
    const roleIdx = colIndex(t.header, ['role', 'usage']);
    const sourceIdx = colIndex(t.header, ['source', 'cdn', 'origin']);
    const fallbackIdx = colIndex(t.header, ['fallback', 'alternative', 'substitute']);
    if (fontIdx < 0) continue;
    for (const row of t.rows) {
      out.push({
        font: stripMd(row[fontIdx]),
        role: roleIdx >= 0 ? stripMd(row[roleIdx]) : null,
        source: sourceIdx >= 0 ? stripMd(row[sourceIdx]) : null,
        fallback: fallbackIdx >= 0 ? stripMd(row[fallbackIdx]) : null,
      });
    }
  }
  return out.length > 0 ? out : null;
}

// ─── Shadow extractor ──────────────────────────────────────────────────────

export function extractShadows(md) {
  const { sections } = parseDesignMd(md);
  const s = sections['6'];
  if (!s) return [];
  const out = [];
  // Match recipes with either rgb(...) / rgba(...) followed by 2+ px offsets
  const recipeRe = /(?:rgba?\([^)]+\)\s+)(-?\d+\w*\s+){2,}(?:-?\d+\w*\s*){1,2}/g;
  // Simpler: pull full recipes from any `-delimited value containing rgb + px
  const backtickRe = /`([^`]*(?:rgba?\([^)]+\))[^`]*)`/g;
  const seen = new Set();
  // From tables
  const tables = parseMarkdownTables(s.body);
  for (const t of tables) {
    const tierIdx = colIndex(t.header, ['tier', 'level', 'name', 'role']);
    const recipeIdx = colIndex(t.header, ['recipe', 'value', 'shadow', 'box-shadow']);
    const usageIdx = colIndex(t.header, ['usage', 'purpose', 'use']);
    if (recipeIdx < 0) continue;
    for (const row of t.rows) {
      const raw = row[recipeIdx];
      const recipe = extractRecipe(raw);
      if (!recipe) continue;
      if (seen.has(recipe)) continue;
      seen.add(recipe);
      out.push({
        tier: tierIdx >= 0 ? stripMd(row[tierIdx]) : '',
        recipe,
        usage: usageIdx >= 0 ? stripMd(row[usageIdx]) : '',
      });
    }
  }
  // Fallback: scan backticked code spans for shadow recipes
  if (out.length === 0) {
    for (const m of s.body.matchAll(backtickRe)) {
      const recipe = extractRecipe(m[1]);
      if (!recipe || seen.has(recipe)) continue;
      seen.add(recipe);
      out.push({ tier: 'Shadow', recipe, usage: '' });
    }
  }
  return out;
}

function extractRecipe(s) {
  if (!s) return null;
  const cleaned = stripMd(s);
  const rgbMatch = cleaned.match(/(rgba?\([^)]+\))/);
  if (!rgbMatch) return null;
  // Extract the portion around the color value that looks like a box-shadow
  const idx = cleaned.indexOf(rgbMatch[1]);
  const tail = cleaned.slice(idx).match(/^[^|]+/);
  return tail ? tail[0].trim() : null;
}

// ─── Radius extractor ──────────────────────────────────────────────────────

const TAILWIND_RADIUS = {
  'rounded-none': 0,
  'rounded-sm': 2,
  'rounded': 4,
  'rounded-md': 6,
  'rounded-lg': 8,
  'rounded-xl': 12,
  'rounded-2xl': 16,
  'rounded-3xl': 24,
  'rounded-full': 9999,
};

export function extractRadii(md) {
  const { sections } = parseDesignMd(md);
  const out = new Map();
  // Scan §4, §5, §6, §7 for radius mentions
  for (const n of ['4', '5', '6', '7']) {
    const sec = sections[n];
    if (!sec) continue;
    const body = sec.body;
    // Pattern A: explicit "Npx (rounded-xxx ...)" pairings
    const reA = /(\d+)\s*px\s*[(\[]?\s*`?(rounded-\w+|rounded-\[\d+px\])`?\s*[)\]]?\s*[—–-]?\s*([^.\n]*)/gi;
    for (const m of body.matchAll(reA)) {
      const px = Number(m[1]);
      if (!out.has(px)) out.set(px, { px, token: m[2], role: stripMd(m[3] || '').slice(0, 120) });
    }
    // Pattern B: "rounded-xl (12 px — description)" or "rounded-xl = 12 px"
    const reB = /(rounded-\w+|rounded-\[\d+px\])\s*[(=]?\s*(\d+)\s*px\s*[)—–-]?\s*([^.\n]*)/g;
    for (const m of body.matchAll(reB)) {
      const px = Number(m[2]);
      if (!out.has(px)) out.set(px, { px, token: m[1], role: stripMd(m[3] || '').slice(0, 120) });
    }
    // Pattern C: bare Tailwind radius class mentions — map by convention
    const reC = /\b(rounded-(?:none|sm|md|lg|xl|2xl|3xl|full))\b/g;
    for (const m of body.matchAll(reC)) {
      const token = m[1];
      const px = TAILWIND_RADIUS[token];
      if (px != null && !out.has(px)) {
        out.set(px, { px, token, role: '' });
      }
    }
    // Pattern D: arbitrary Tailwind `rounded-[Npx]`
    const reD = /rounded-\[(\d+)px\]/g;
    for (const m of body.matchAll(reD)) {
      const px = Number(m[1]);
      if (!out.has(px)) out.set(px, { px, token: `rounded-[${px}px]`, role: '' });
    }
  }
  return [...out.values()].sort((a, b) => a.px - b.px);
}

// ─── Spacing extractor ─────────────────────────────────────────────────────

export function extractSpacing(md) {
  const { sections } = parseDesignMd(md);
  const s = sections['5'];
  if (!s) return [];
  const out = new Map();
  // Pass 1: tables with a (Token|Name) + (Value|px) column pair
  const tables = parseMarkdownTables(s.body);
  for (const t of tables) {
    const tokenIdx = colIndex(t.header, ['token', 'name', 'variable']);
    const valueIdx = colIndex(t.header, ['value', 'px', 'computed']);
    if (tokenIdx < 0 || valueIdx < 0) continue;
    for (const row of t.rows) {
      const px = parsePx(row[valueIdx]);
      if (px == null) continue;
      const token = stripMd(row[tokenIdx]);
      if (isTailwindUtility(token)) continue;
      if (!/(layout|space|gap|padding|size)/i.test(token)) continue;
      if (!out.has(px)) out.set(px, { token, px });
    }
  }
  // Pass 2: fenced code blocks (ClickHouse style — `Npx — description`)
  const fences = [...s.body.matchAll(FENCE_RE)];
  for (const f of fences) {
    const block = f[2];
    const re = /^\s*(\d+)\s*px\s*[—–-]\s*([^\n]+)/gm;
    for (const m of block.matchAll(re)) {
      const px = Number(m[1]);
      if (!out.has(px)) {
        const desc = stripMd(m[2]).slice(0, 80);
        out.set(px, { token: '', px, role: desc });
      }
    }
  }
  // Pass 3: backtick-inline fallback `layout-size-xs = 4 px`
  if (out.size === 0) {
    const re = /`([^`]+)`\s*[—=:]\s*(\d+)\s*px/g;
    for (const m of s.body.matchAll(re)) {
      if (isTailwindUtility(m[1])) continue;
      const px = Number(m[2]);
      if (!out.has(px)) out.set(px, { token: m[1], px });
    }
  }
  return [...out.values()].sort((a, b) => a.px - b.px);
}

function isTailwindUtility(s) {
  return /^(sm:|md:|lg:|xl:|2xl:)?(p|m|px|py|mx|my|pt|pb|pl|pr|mt|mb|ml|mr|gap|space)-\d/i.test(s.trim());
}

// ─── Container extractor ───────────────────────────────────────────────────

export function extractContainers(md) {
  const { sections } = parseDesignMd(md);
  const s = sections['5'];
  if (!s) return [];
  const out = [];
  const seen = new Set();
  const tables = parseMarkdownTables(s.body);
  for (const t of tables) {
    const widthIdx = colIndex(t.header, ['max-width', 'width', 'size']);
    const purposeIdx = colIndex(t.header, ['purpose', 'use', 'role', 'usage', 'context']);
    if (widthIdx < 0) continue;
    for (const row of t.rows) {
      const raw = stripMd(row[widthIdx]);
      const px = parsePx(raw);
      if (px == null) continue;
      if (seen.has(px)) continue;
      seen.add(px);
      out.push({
        width: px,
        raw,
        purpose: purposeIdx >= 0 ? stripMd(row[purposeIdx]) : '',
      });
    }
  }
  return out.sort((a, b) => b.width - a.width);
}

// ─── Breakpoint extractor ──────────────────────────────────────────────────

export function extractBreakpoints(md) {
  const { sections } = parseDesignMd(md);
  const s = sections['8'];
  if (!s) return [];
  const out = [];
  const seen = new Set();
  const tables = parseMarkdownTables(s.body);
  for (const t of tables) {
    const prefixIdx = colIndex(t.header, ['prefix', 'name', 'breakpoint']);
    const widthIdx = colIndex(t.header, ['min-width', 'width', 'minwidth', 'min width']);
    const notesIdx = colIndex(t.header, ['notes', 'usage', 'role']);
    if (prefixIdx < 0 || widthIdx < 0) continue;
    for (const row of t.rows) {
      const prefix = stripMd(row[prefixIdx]).replace(/[()]/g, '');
      if (!prefix) continue;
      const px = parsePx(row[widthIdx]);
      if (seen.has(prefix)) continue;
      seen.add(prefix);
      out.push({ prefix, minWidth: px, notes: notesIdx >= 0 ? stripMd(row[notesIdx]) : '' });
    }
  }
  return out;
}

// ─── Guardrails extractor ──────────────────────────────────────────────────

const GUARDRAIL_ARCHETYPES = [
  { id: 'text-on-accent', test: /text(?:-on-?accent)?|CTA fg|foreground on (?:yellow|amber|accent)/i },
  { id: 'neutral-vs-tinted-border', test: /tinted borders?|neutral borders?|border famil/i },
  { id: 'radius-tier', test: /radi(us|i)(?!al)|rounded-\w+/i },
  { id: 'shadow-budget', test: /one shadow|single shadow|shadow recipe|shadow tier/i },
  { id: 'hero-vs-inverted', test: /hero is (?:always )?light|hero is (?:always )?dark|opening viewport|inverted section/i },
  { id: 'accent-singular', test: /one(?:\s+(?:per|accent|glow|yellow))|singular|single punctuation/i },
];

export function extractGuardrails(md) {
  const { sections } = parseDesignMd(md);
  const s = sections['7'];
  if (!s) return [];
  const out = [];
  const numberedRe = /^\s*\d+[a-z]?\.\s+(\*\*([^*]+)\*\*\s*(?:\.|—|–|-)?\s*)?(.+?)(?=\n\s*\d+[a-z]?\.|$)/gms;
  for (const m of s.body.matchAll(numberedRe)) {
    const summary = stripMd(m[2] || '').slice(0, 140);
    const text = stripMd(m[3] || '').slice(0, 400);
    if (!text) continue;
    const full = (summary ? summary + ' — ' : '') + text;
    const archetype = GUARDRAIL_ARCHETYPES.find((a) => a.test.test(full))?.id ?? null;
    out.push({ summary, text, archetype });
  }
  return out;
}

// ─── Components extractor ──────────────────────────────────────────────────

export function extractComponents(md) {
  const { sections } = parseDesignMd(md);
  const s = sections['4'];
  if (!s) return [];
  const out = [];
  for (const sub of s.subsections) {
    if (!sub.title) continue;
    // Named components appear as level-4 headings or bold-lead paragraphs
    const boldBlocks = [...sub.body.matchAll(/\*\*([^*\n]+?)(?:\s+\(([^)]+)\))?\*\*[^\n]*\n([\s\S]*?)(?=\n\*\*|\n$|$)/g)];
    for (const m of boldBlocks) {
      const name = stripMd(m[1]);
      const tag = m[2] && /(CSS-only|HTML-required|JS-required)/i.test(m[2])
        ? m[2].match(/(CSS-only|HTML-required|JS-required)/i)[1]
        : null;
      out.push({
        name,
        tag,
        group: sub.title,
        snippet: stripMd(m[3]).slice(0, 500),
      });
    }
  }
  return out;
}

// ─── Agent prompt extractor ────────────────────────────────────────────────

export function extractAgentPromptBlock(md) {
  const { sections } = parseDesignMd(md);
  const s = sections['9'];
  if (!s) return null;
  const fences = [...s.body.matchAll(FENCE_RE)];
  if (fences.length === 0) return null;
  // Pick the longest fenced block (usually the paste-ready snippet)
  return fences.sort((a, b) => b[2].length - a[2].length)[0][2].trim();
}

// ─── Shadow token mapping extractor (from §6 ### Token Mapping) ────────────

export function extractShadowTokenMapping(md) {
  const { sections } = parseDesignMd(md);
  const s = sections['6'];
  if (!s) return null;
  const sub = s.subsections.find((x) => x.title && /token\s*mapping/i.test(x.title));
  if (!sub) return null;
  const out = [];
  const tables = parseMarkdownTables(sub.body);
  for (const t of tables) {
    const varIdx = colIndex(t.header, ['css variable', 'variable', 'token']);
    const mapsIdx = colIndex(t.header, ['maps to', 'tier', 'role']);
    const recipeIdx = colIndex(t.header, ['recipe', 'value']);
    if (varIdx < 0) continue;
    for (const row of t.rows) {
      out.push({
        variable: stripMd(row[varIdx]),
        mapsTo: mapsIdx >= 0 ? stripMd(row[mapsIdx]) : '',
        recipe: recipeIdx >= 0 ? extractRecipe(row[recipeIdx]) || stripMd(row[recipeIdx]) : '',
      });
    }
  }
  return out.length > 0 ? out : null;
}

// ─── Theme strategy extractor ──────────────────────────────────────────────

export function extractThemeStrategy(md) {
  const { sections } = parseDesignMd(md);
  const s = sections['7'];
  if (!s) return null;
  const sub = s.subsections.find((x) => x.title && /theme\s*strategy/i.test(x.title));
  if (!sub) return null;
  const body = sub.body;
  if (/dark-only/i.test(body)) return { mode: 'dark-only', body: body.slice(0, 600) };
  if (/light-only/i.test(body)) return { mode: 'light-only', body: body.slice(0, 600) };
  if (/dual-mode/i.test(body)) return { mode: 'dual-mode', body: body.slice(0, 600) };
  return { mode: 'unspecified', body: body.slice(0, 600) };
}

// ─── Coverage report ───────────────────────────────────────────────────────

export function extractAll(md) {
  return {
    palette: extractPalette(md),
    typeScale: extractTypeScale(md),
    shadows: extractShadows(md),
    shadowTokenMapping: extractShadowTokenMapping(md),
    radii: extractRadii(md),
    spacing: extractSpacing(md),
    containers: extractContainers(md),
    breakpoints: extractBreakpoints(md),
    guardrails: extractGuardrails(md),
    components: extractComponents(md),
    fontAvailability: extractFontAvailability(md),
    themeStrategy: extractThemeStrategy(md),
    agentPrompt: extractAgentPromptBlock(md),
  };
}

export function coverageReport(extracted) {
  return {
    palette: extracted.palette.length,
    typeScale: extracted.typeScale.length,
    shadows: extracted.shadows.length,
    shadowTokenMapping: extracted.shadowTokenMapping ? extracted.shadowTokenMapping.length : 0,
    radii: extracted.radii.length,
    spacing: extracted.spacing.length,
    containers: extracted.containers.length,
    breakpoints: extracted.breakpoints.length,
    guardrails: extracted.guardrails.length,
    guardrailsTagged: extracted.guardrails.filter((g) => g.archetype).length,
    components: extracted.components.length,
    componentsTagged: extracted.components.filter((c) => c.tag).length,
    fontAvailability: extracted.fontAvailability ? extracted.fontAvailability.length : 0,
    themeStrategy: extracted.themeStrategy?.mode ?? null,
    agentPrompt: extracted.agentPrompt ? extracted.agentPrompt.length : 0,
  };
}

export { hexToRgb };
