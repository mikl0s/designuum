import { describe, it, expect } from 'vitest';
import { urlToSlug, pathToSlug } from '../../lib/slug.mjs';

describe('urlToSlug', () => {
  it('returns hostname without www', () => {
    expect(urlToSlug('https://www.stripe.com')).toBe('stripe.com');
  });
  it('keeps subdomain for non-www', () => {
    expect(urlToSlug('https://docs.stripe.com')).toBe('docs.stripe.com');
  });
  it('lowercases', () => {
    expect(urlToSlug('https://Stripe.COM')).toBe('stripe.com');
  });
});

describe('pathToSlug', () => {
  it('returns "root" for /', () => {
    expect(pathToSlug('/')).toBe('root');
  });
  it('replaces slashes with dashes and strips leading/trailing', () => {
    expect(pathToSlug('/pricing/teams')).toBe('pricing-teams');
  });
  it('drops query and hash', () => {
    expect(pathToSlug('/docs?x=1#y')).toBe('docs');
  });
  it('limits to 60 chars', () => {
    const long = '/' + 'a'.repeat(120);
    expect(pathToSlug(long).length).toBeLessThanOrEqual(60);
  });
});
