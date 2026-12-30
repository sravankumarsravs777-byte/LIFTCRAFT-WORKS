import { SEO_KEYWORD_TARGETS, mergeSeoRow } from './seo-control';

describe('lightweight SEO control center', () => {
  it('has unique known service and regional targets without external calls', () => {
    const paths = SEO_KEYWORD_TARGETS.map(row => row.path);
    expect(new Set(paths).size).toBe(paths.length);
    expect(paths.every(path => /^\/(services|service-areas)\/[a-z-]+$/.test(path))).toBe(true);
  });
  it('replaces a saved rule and preserves other rows without mutating prior state', () => {
    const original = [{ _id: '1', routePath: '/about', seoTitle: 'old' }, { _id: '2', routePath: '/contact', seoTitle: 'contact' }];
    const saved = { _id: '1', routePath: '/about', seoTitle: 'new' };
    expect(mergeSeoRow(original, saved)).toEqual([saved, original[1]]);
    expect(original[0].seoTitle).toBe('old');
    expect(mergeSeoRow(original, { _id: '3', routePath: '/about', seoTitle: 'new id' })).toHaveLength(2);
  });
});
