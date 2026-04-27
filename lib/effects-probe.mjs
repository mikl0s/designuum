// Browser-side instrumentation that captures dynamic-effect signals invisible
// to a static SSR scrape: pointer/scroll/observer registrations, animation
// engines, custom cursors, and CSS-custom-property mutations driven by input.
//
// Two parts:
//   - INIT_SCRIPT  → injected via page.addInitScript() BEFORE any site JS.
//                    Patches addEventListener / IntersectionObserver /
//                    MutationObserver / ResizeObserver to log registrations.
//   - COLLECT_EVAL → run via page.evaluate() AFTER load + synthetic input.
//                    Returns the merged effects report.
//
// Output schema (effects.json):
// {
//   listeners: { mousemove: {count, samples:[{selector}]}, ... },
//   intersection_observers: {count, samples:[{selector, threshold}]},
//   mutation_observers: {count}, resize_observers: {count},
//   animation_libs: {gsap, scroll_trigger, motion, framer, lottie, rive, ...},
//   custom_elements: ['lottie-player', ...],
//   cursor_styles: { 'html': 'pointer', ... },
//   custom_props_mutated_by_mouse:  ['--mouse-x', '--mouse-y', ...],
//   custom_props_mutated_by_scroll: ['--scroll-y', ...],
//   scroll_driven_css_animations: bool,
//   active_animations_at_load: {count, samples: [{target, duration_ms}]}
// }

const SAMPLE_CAP = 12;

export const INIT_SCRIPT = `
(() => {
  const REPORT = {
    listeners: {},
    intersection_observers: { count: 0, samples: [] },
    mutation_observers: { count: 0 },
    resize_observers: { count: 0 },
  };
  window.__DESIGN_EFFECTS__ = REPORT;

  const TRACKED = new Set([
    'mousemove','pointermove','mouseenter','mouseleave','mouseover','mouseout',
    'pointerenter','pointerleave','pointerover','pointerout',
    'wheel','scroll','keydown','touchstart','touchmove','touchend',
    'gesturestart','gesturechange'
  ]);
  const CAP = ${SAMPLE_CAP};

  function describe(t) {
    if (!t) return 'unknown';
    if (t === window) return 'window';
    if (t === document) return 'document';
    if (t === document.documentElement) return 'html';
    if (t === document.body) return 'body';
    if (!t.tagName) return (t.nodeName || 'node').toLowerCase();
    let s = t.tagName.toLowerCase();
    if (t.id) s += '#' + t.id;
    else if (typeof t.className === 'string' && t.className.trim()) {
      s += '.' + t.className.trim().split(/\\s+/).slice(0, 2).join('.');
    }
    return s;
  }

  // ─── Patch addEventListener ─────────────────────────────────────────
  const origAdd = EventTarget.prototype.addEventListener;
  EventTarget.prototype.addEventListener = function(type, listener, opts) {
    try {
      if (TRACKED.has(type)) {
        const bucket = REPORT.listeners[type] || (REPORT.listeners[type] = { count: 0, samples: [] });
        bucket.count++;
        if (bucket.samples.length < CAP) {
          const sel = describe(this);
          if (!bucket.samples.find((s) => s.selector === sel)) {
            bucket.samples.push({ selector: sel });
          }
        }
      }
    } catch (_) {}
    return origAdd.call(this, type, listener, opts);
  };

  // ─── Patch IntersectionObserver ─────────────────────────────────────
  const OrigIO = window.IntersectionObserver;
  if (OrigIO) {
    const Patched = function(cb, opts) {
      const inst = new OrigIO(cb, opts);
      const origObs = inst.observe.bind(inst);
      inst.observe = function(el) {
        try {
          REPORT.intersection_observers.count++;
          if (REPORT.intersection_observers.samples.length < CAP) {
            const sel = describe(el);
            if (!REPORT.intersection_observers.samples.find((s) => s.selector === sel)) {
              REPORT.intersection_observers.samples.push({
                selector: sel,
                threshold: opts && opts.threshold !== undefined ? opts.threshold : null,
              });
            }
          }
        } catch (_) {}
        return origObs(el);
      };
      return inst;
    };
    Patched.prototype = OrigIO.prototype;
    window.IntersectionObserver = Patched;
  }

  // ─── Patch MutationObserver ─────────────────────────────────────────
  const OrigMO = window.MutationObserver;
  if (OrigMO) {
    const Patched = function(cb) {
      REPORT.mutation_observers.count++;
      return new OrigMO(cb);
    };
    Patched.prototype = OrigMO.prototype;
    window.MutationObserver = Patched;
  }

  // ─── Patch ResizeObserver ───────────────────────────────────────────
  const OrigRO = window.ResizeObserver;
  if (OrigRO) {
    const Patched = function(cb) {
      REPORT.resize_observers.count++;
      return new OrigRO(cb);
    };
    Patched.prototype = OrigRO.prototype;
    window.ResizeObserver = Patched;
  }
})();
`;

// Snapshots inline custom-property values across the DOM. Two passes:
//  1) Fixed targets (:root, body, header, main, nav, .hero, [class*="cursor"],
//     [class*="spotlight"]) — covers common global handlers writing to root.
//  2) ANY element whose inline style attribute contains '--' — catches
//     per-element handlers (tilt-on-hover, magnetic buttons, scroll-progress
//     bars) that write custom props to the specific component. Capped at 200
//     elements to bound work on heavy pages.
const COLLECT_PROPS_EVAL = `(() => {
  function describe(el) {
    if (!el || !el.tagName) return 'unknown';
    let s = el.tagName.toLowerCase();
    if (el.id) s += '#' + el.id;
    else if (typeof el.className === 'string' && el.className.trim()) {
      s += '.' + el.className.trim().split(/\\s+/).slice(0, 2).join('.');
    }
    return s;
  }
  function collectFor(el) {
    const out = {};
    if (!el || !el.style) return out;
    for (let i = 0; i < el.style.length; i++) {
      const p = el.style[i];
      if (p.startsWith('--')) out[p] = el.style.getPropertyValue(p).trim();
    }
    return out;
  }
  const targets = {
    ':root': document.documentElement,
    'body': document.body,
  };
  const heroSel = ['.hero', 'header', 'main', 'nav', '[class*="cursor"]', '[class*="spotlight"]'];
  for (const sel of heroSel) {
    let el = null;
    try { el = document.querySelector(sel); } catch (_) {}
    if (el) targets[sel] = el;
  }
  const all = {};
  for (const [name, el] of Object.entries(targets)) {
    all[name] = collectFor(el);
  }
  // Sweep any element with an inline style attribute containing '--'
  // (per-element prop writers — tilt cards, scroll bars, magnetic buttons)
  const inlineCustomEls = document.querySelectorAll('[style*="--"]');
  const cap = Math.min(inlineCustomEls.length, 200);
  for (let i = 0; i < cap; i++) {
    const el = inlineCustomEls[i];
    const props = collectFor(el);
    if (Object.keys(props).length === 0) continue;
    const key = '_inline:' + describe(el) + ':' + i;
    all[key] = props;
  }
  return all;
})()`;

// Compares two snapshots and returns the names of custom properties whose
// values changed between them, scoped per target.
export function diffPropMutations(before, after) {
  const mutated = new Set();
  for (const target of Object.keys(after)) {
    const a = before[target] || {};
    const b = after[target] || {};
    const keys = new Set([...Object.keys(a), ...Object.keys(b)]);
    for (const k of keys) {
      if (a[k] !== b[k]) mutated.add(k);
    }
  }
  return [...mutated];
}

export const COLLECT_PROPS = COLLECT_PROPS_EVAL;

// Final report assembly. Reads the patched window.__DESIGN_EFFECTS__ and
// adds: animation libs, custom elements, cursor styles, active animations,
// scroll-driven CSS animation detection.
export const COLLECT_REPORT_EVAL = `(() => {
  const R = window.__DESIGN_EFFECTS__ || {
    listeners: {}, intersection_observers: { count: 0, samples: [] },
    mutation_observers: { count: 0 }, resize_observers: { count: 0 },
  };

  // Animation library presence
  const w = window;
  R.animation_libs = {
    gsap:           !!(w.gsap || w.GSAP),
    scroll_trigger: !!(w.ScrollTrigger || (w.gsap && w.gsap.ScrollTrigger)),
    motion:         !!(w.motion || w.Motion),
    framer:         !!(w.FramerMotion || w.Framer),
    lottie:         !!(w.lottie || w.bodymovin),
    rive:           !!w.Rive,
    anime:          !!w.anime,
    threejs:        !!w.THREE,
    barba:          !!w.barba,
    locomotive:     !!w.LocomotiveScroll,
    splide:         !!w.Splide,
    swiper:         !!w.Swiper,
  };

  // Custom elements (often visual: lottie, rive, model-viewer, video bg)
  const ce = new Set();
  for (const el of document.querySelectorAll('*')) {
    const tag = el.tagName.toLowerCase();
    if (tag.includes('-')) ce.add(tag);
  }
  R.custom_elements = [...ce].slice(0, 20);

  // Cursor styles on key surfaces (anything non-default is interesting)
  const cursorTargets = ['html', 'body', 'main', 'header', 'nav', 'footer',
                         'button', 'a.btn', '.cursor', '[class*="cursor"]'];
  R.cursor_styles = {};
  for (const sel of cursorTargets) {
    let el = null;
    try { el = document.querySelector(sel); } catch (_) {}
    if (!el) continue;
    const c = getComputedStyle(el).cursor;
    if (c && c !== 'auto' && c !== 'default' && !(sel === 'a.btn' && c === 'pointer')) {
      R.cursor_styles[sel] = c;
    }
  }

  // Active Web Animations at load
  let anims = [];
  try { anims = document.getAnimations(); } catch (_) {}
  R.active_animations_at_load = {
    count: anims.length,
    samples: anims.slice(0, 10).map((a) => {
      let target = null;
      try {
        const t = a.effect && a.effect.target;
        if (t && t.tagName) {
          target = t.tagName.toLowerCase();
          if (t.id) target += '#' + t.id;
          else if (typeof t.className === 'string' && t.className.trim()) {
            target += '.' + t.className.trim().split(/\\s+/).slice(0, 1).join('.');
          }
        }
      } catch (_) {}
      let duration = null;
      try { duration = a.effect && a.effect.getTiming() ? a.effect.getTiming().duration : null; } catch (_) {}
      return { target, duration_ms: duration };
    }),
  };

  // Scroll-driven CSS animation detection (animation-timeline / view-timeline)
  R.scroll_driven_css_animations = false;
  try {
    for (const sheet of document.styleSheets) {
      try {
        for (const rule of sheet.cssRules || []) {
          const txt = rule.cssText || '';
          if (txt.includes('animation-timeline') || txt.includes('view-timeline') ||
              txt.includes('scroll-timeline') || txt.includes('scroll(')) {
            R.scroll_driven_css_animations = true;
            break;
          }
        }
      } catch (_) {}
      if (R.scroll_driven_css_animations) break;
    }
  } catch (_) {}

  return R;
})()`;
