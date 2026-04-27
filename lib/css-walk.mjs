const STYLE_FIELDS = [
  'backgroundColor', 'color', 'fontFamily', 'fontSize', 'fontWeight',
  'lineHeight', 'letterSpacing', 'borderRadius', 'boxShadow',
  'padding', 'margin', 'borderColor', 'borderWidth',
];

export function walkComputedStyles(doc, getComputed) {
  const out = [];
  const els = doc.querySelectorAll('*');
  for (const el of els) {
    const cs = getComputed(el);
    const record = {
      tag: (el.tagName || '').toLowerCase(),
      selector: elementSelector(el),
    };
    for (const f of STYLE_FIELDS) {
      record[f] = cs[f] || '';
    }
    out.push(record);
  }
  return out;
}

function elementSelector(el) {
  const tag = (el.tagName || '').toLowerCase();
  const id = el.id ? `#${el.id}` : '';
  // SVG elements expose el.className as SVGAnimatedString (not a string). Read via
  // classList when available to handle HTML + SVG uniformly.
  const rawClasses = el.classList && el.classList.length
    ? Array.from(el.classList)
    : typeof el.className === 'string'
      ? el.className.split(/\s+/).filter(Boolean)
      : [];
  const cls = rawClasses.map((c) => `.${c}`).join('');
  return `${tag}${id}${cls}`;
}

export const BROWSER_WALK_SNIPPET = `
${walkComputedStyles.toString()}
${elementSelector.toString()}
(() => {
  const getComputed = (el) => window.getComputedStyle(el);
  const records = walkComputedStyles(document, getComputed);
  const cssVars = {};
  const rootStyle = getComputed(document.documentElement);
  for (let i = 0; i < rootStyle.length; i++) {
    const name = rootStyle[i];
    if (name.startsWith('--')) cssVars[name] = rootStyle.getPropertyValue(name).trim();
  }
  return { records, cssVars };
})();
`;
