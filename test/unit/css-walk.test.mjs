import { describe, it, expect } from 'vitest';
import { walkComputedStyles } from '../../lib/css-walk.mjs';

function fakeDoc() {
  const elements = [
    { tagName: 'BODY', classList: [], id: '' },
    { tagName: 'BUTTON', classList: ['primary'], id: '' },
    { tagName: 'A', classList: [], id: 'cta' },
  ];
  const styleMap = new Map([
    ['BODY|', { backgroundColor: 'rgb(0, 0, 0)', color: 'rgb(255, 255, 255)',
                fontFamily: 'Inter', fontSize: '16px', fontWeight: '400',
                lineHeight: '24px', letterSpacing: 'normal', borderRadius: '0px',
                boxShadow: 'none', padding: '0px', margin: '0px',
                borderColor: 'rgb(0, 0, 0)', borderWidth: '0px' }],
    ['BUTTON|primary', { backgroundColor: 'rgb(83, 58, 253)', color: 'rgb(255, 255, 255)',
                fontFamily: 'Inter', fontSize: '16px', fontWeight: '500',
                lineHeight: '20px', letterSpacing: 'normal', borderRadius: '4px',
                boxShadow: 'none', padding: '8px 16px', margin: '0px',
                borderColor: 'rgb(83, 58, 253)', borderWidth: '0px' }],
    ['A|', { backgroundColor: 'rgba(0, 0, 0, 0)', color: 'rgb(83, 58, 253)',
                fontFamily: 'Inter', fontSize: '14px', fontWeight: '400',
                lineHeight: '20px', letterSpacing: 'normal', borderRadius: '0px',
                boxShadow: 'none', padding: '0px', margin: '0px',
                borderColor: 'rgb(0, 0, 0)', borderWidth: '0px' }],
  ]);
  const doc = {
    querySelectorAll: () => elements.map((e) => ({ ...e, className: e.classList.join(' ') })),
    documentElement: { style: { getPropertyValue: () => '' } },
  };
  const getComputed = (el) => {
    const key = `${el.tagName}|${el.className}`;
    return styleMap.get(key) || {};
  };
  return { doc, getComputed };
}

describe('walkComputedStyles', () => {
  it('returns one record per element', () => {
    const { doc, getComputed } = fakeDoc();
    const out = walkComputedStyles(doc, getComputed);
    expect(out).toHaveLength(3);
  });
  it('captures tagName and selector-ish identifier', () => {
    const { doc, getComputed } = fakeDoc();
    const out = walkComputedStyles(doc, getComputed);
    const btn = out.find((r) => r.tag === 'button');
    expect(btn.selector).toBe('button.primary');
    expect(btn.backgroundColor).toBe('rgb(83, 58, 253)');
  });
  it('all records have the expected style fields', () => {
    const { doc, getComputed } = fakeDoc();
    const out = walkComputedStyles(doc, getComputed);
    expect(out.every((r) => typeof r.fontSize === 'string')).toBe(true);
  });
  it('tolerates SVG-style className (non-string object)', () => {
    const svgEl = {
      tagName: 'svg', id: '',
      classList: ['icon', 'icon-chevron'],
      className: { baseVal: 'icon icon-chevron' },
    };
    const doc = { querySelectorAll: () => [svgEl] };
    const getComputed = () => ({});
    const out = walkComputedStyles(doc, getComputed);
    expect(out[0].selector).toBe('svg.icon.icon-chevron');
  });
});
