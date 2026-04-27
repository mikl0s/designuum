#!/usr/bin/env node
import { chromium } from 'playwright';
import { writePackage, writePackageError } from '../lib/page-package.mjs';
import { BROWSER_WALK_SNIPPET } from '../lib/css-walk.mjs';
import { INIT_SCRIPT as EFFECTS_INIT, COLLECT_PROPS as EFFECTS_PROPS_EVAL,
         COLLECT_REPORT_EVAL as EFFECTS_REPORT_EVAL,
         diffPropMutations } from '../lib/effects-probe.mjs';

const [,, url, out, ...flags] = process.argv;
if (!url || !out) {
  console.error('usage: scrape.mjs <url> <out-dir> [--color-scheme=light|dark]');
  process.exit(2);
}
const scheme = (flags.find((f) => f.startsWith('--color-scheme=')) || '--color-scheme=light')
  .split('=')[1];

// BROWSER_WALK_SNIPPET contains function declarations that reference STYLE_FIELDS (a
// module-scope const in css-walk.mjs that is NOT included in the snippet string) plus an
// IIFE that returns { records, cssVars }.  page.evaluate(string) requires a single
// expression so we:
//  1. Wrap the whole thing in an outer IIFE that declares STYLE_FIELDS.
//  2. Split the snippet at the inner IIFE boundary and add `return` so the outer
//     function propagates the inner result.
// Additionally, Chrome's getComputedStyle does not enumerate CSS custom properties via
// numeric index, so cssVars returned by BROWSER_WALK_SNIPPET is always empty. We
// supplement it with a separate stylesheet-rule scan run after navigation.
const styleFields = [
  'backgroundColor', 'color', 'fontFamily', 'fontSize', 'fontWeight',
  'lineHeight', 'letterSpacing', 'borderRadius', 'boxShadow',
  'padding', 'margin', 'borderColor', 'borderWidth',
];
const snippetTrimmed = BROWSER_WALK_SNIPPET.trimEnd().replace(/;$/, '');
const lastIIFE = snippetTrimmed.lastIndexOf('(() =>');
const helperDecls = snippetTrimmed.slice(0, lastIIFE);
const innerIIFE  = snippetTrimmed.slice(lastIIFE);
const WALK_EVAL = `(() => {
  const STYLE_FIELDS = ${JSON.stringify(styleFields)};
  ${helperDecls}
  return ${innerIIFE};
})()`;

// Extracts CSS custom properties from applied stylesheet rules (works in Chrome where
// getComputedStyle numeric enumeration omits custom properties).
const CSS_VARS_EVAL = `(() => {
  const vars = {};
  for (const sheet of document.styleSheets) {
    try {
      for (const rule of sheet.cssRules) {
        if (rule.style) {
          for (let i = 0; i < rule.style.length; i++) {
            const p = rule.style[i];
            if (p.startsWith('--')) vars[p] = rule.style.getPropertyValue(p).trim();
          }
        }
      }
    } catch (_) { /* cross-origin sheets */ }
  }
  return vars;
})()`;

const browser = await chromium.launch({ headless: true });
try {
  const context = await browser.newContext({
    viewport: { width: 1440, height: 900 },
    colorScheme: scheme,
    userAgent: 'Mozilla/5.0 (X11; Linux x86_64) design/0.1',
  });
  const page = await context.newPage();
  // Effects probe instrumentation must run BEFORE any site JS — patches
  // addEventListener / IntersectionObserver / MutationObserver / ResizeObserver
  // so registrations can be inventoried after hydration.
  await context.addInitScript(EFFECTS_INIT);
  const response = await page.goto(url, { waitUntil: 'load', timeout: 45000 });
  const status = response?.status() ?? 0;
  if (status >= 400) throw new Error(`http ${status}`);
  // Brief settle so lazy-loaded styles / webfonts apply before sampling.
  await page.waitForLoadState('domcontentloaded').catch(() => {});
  await page.waitForTimeout(1500);
  const title = await page.title();
  const html  = await page.content();
  const { records } = await page.evaluate(WALK_EVAL);
  const cssVars     = await page.evaluate(CSS_VARS_EVAL);
  const screenshotPng = await page.screenshot({ fullPage: true, type: 'png' });
  const dominantRaw = await page.evaluate(() => {
    const out = [];
    for (const el of document.querySelectorAll('*')) {
      const r = el.getBoundingClientRect();
      if (r.width < 4 || r.height < 4) continue;
      const cs = getComputedStyle(el);
      const bg = cs.backgroundColor;
      if (!bg || bg === 'rgba(0, 0, 0, 0)') continue;
      out.push({ bg, area: Math.round(r.width * r.height) });
    }
    return out;
  });

  function quantizeDominant(rec) {
    const bins = new Map();
    for (const { bg, area } of rec) {
      const m = bg.match(/rgba?\(\s*(\d+)\s*,\s*(\d+)\s*,\s*(\d+)/);
      if (!m) continue;
      const r = Math.min(240, Math.floor(+m[1] / 16) * 16);
      const g = Math.min(240, Math.floor(+m[2] / 16) * 16);
      const b = Math.min(240, Math.floor(+m[3] / 16) * 16);
      const hex = '#' + [r, g, b].map((v) => v.toString(16).padStart(2, '0')).join('');
      bins.set(hex, (bins.get(hex) || 0) + area);
    }
    return [...bins.entries()]
      .map(([hex, count]) => ({ hex, count }))
      .sort((a, b) => b.count - a.count)
      .slice(0, 20);
  }
  const dominantColors = quantizeDominant(dominantRaw);

  // ─── Effects probe — drive synthetic interaction, collect report ────
  // Snapshot custom-property state at three moments (initial / after mouse
  // sweep / after scroll). Diff reveals which props are written by input
  // handlers — this is how cursor-following spotlight / scroll progress
  // bars / parallax reveal themselves.
  let effects = null;
  try {
    const propsInitial = await page.evaluate(EFFECTS_PROPS_EVAL);
    // Synthetic mouse sweep across viewport
    await page.mouse.move(100, 200, { steps: 4 });
    await page.waitForTimeout(50);
    await page.mouse.move(800, 400, { steps: 6 });
    await page.waitForTimeout(50);
    await page.mouse.move(1300, 700, { steps: 6 });
    await page.waitForTimeout(120);
    const propsAfterMouse = await page.evaluate(EFFECTS_PROPS_EVAL);
    // Synthetic scroll
    await page.evaluate(() => window.scrollTo({ top: Math.min(1200, document.body.scrollHeight / 2), behavior: 'instant' }));
    await page.waitForTimeout(120);
    const propsAfterScroll = await page.evaluate(EFFECTS_PROPS_EVAL);
    // Reset scroll so the report-collect phase sees a normal viewport
    await page.evaluate(() => window.scrollTo({ top: 0, behavior: 'instant' }));
    await page.waitForTimeout(60);
    const baseReport = await page.evaluate(EFFECTS_REPORT_EVAL);
    effects = {
      ...baseReport,
      custom_props_mutated_by_mouse:  diffPropMutations(propsInitial, propsAfterMouse),
      custom_props_mutated_by_scroll: diffPropMutations(propsInitial, propsAfterScroll),
    };
  } catch (probeErr) {
    effects = { probe_error: String(probeErr && probeErr.message || probeErr) };
  }

  writePackage(out, {
    meta: {
      url, finalUrl: page.url(), title,
      viewport: { width: 1440, height: 900 },
      colorScheme: scheme,
      userAgent: 'design/0.1',
      timestamp: new Date().toISOString(),
      httpStatus: status,
    },
    html,
    computed: records,
    variables: cssVars,
    screenshotPng,
    dominantColors,
    effects,
  });
  await browser.close();
  process.exit(0);
} catch (err) {
  writePackageError(out, { url, message: String(err && err.message || err), scheme });
  await browser.close();
  process.exit(1);
}
