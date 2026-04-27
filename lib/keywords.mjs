export const SEED_KEYWORDS = [
  'products', 'product', 'solutions', 'pricing', 'features',
  'about', 'company', 'news', 'press', 'blog', 'docs', 'documentation',
  'investor', 'investors', 'governance', 'people', 'leadership',
  'board', 'history', 'careers', 'contact',
];

const SYNONYMS = {
  products: ['product', 'solutions', 'features'],
  about: ['company'],
  news: ['press', 'blog'],
  docs: ['documentation'],
  people: ['leadership', 'board', 'team'],
};

export function scorePath(pathname, label) {
  const p = (pathname || '').toLowerCase();
  const l = (label || '').toLowerCase();
  let score = 0;
  for (const kw of SEED_KEYWORDS) {
    const segRe = new RegExp(`(^|/)${kw}(/|$)`);
    if (segRe.test(p)) score += 10;
    if (l === kw) score += 6;
    else if (l.includes(kw)) score += 3;
  }
  for (const [root, syns] of Object.entries(SYNONYMS)) {
    for (const s of syns) {
      if (p.includes(s) || l.includes(s)) score += 2;
    }
  }
  return score;
}
