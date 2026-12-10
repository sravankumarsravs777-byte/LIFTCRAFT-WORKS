import {
  analyzeAndSanitizeBlogHtml,
  extractReferencedMediaIdsFromHtml,
} from './blog-html.util';

describe('blog-html.util', () => {
  it('sanitizes XSS payloads, downgrades body H1 to H2, extracts TOC and metrics', () => {
    const raw = [
      '<h1>Duplicate Title Should Become H2</h1>',
      '<script>alert("xss")</script>',
      '<p onclick="evil()">Check <a href="javascript:alert(1)">bad link</a> and <a href="https://liftcraftworks.in/quote">safe link</a>.</p>',
      '<h2>Maintenance Checklist</h2>',
      '<ul><li>Inspect guide rails</li><li>Verify ARD battery health</li></ul>',
      '<h3>Quarterly Test</h3>',
      '<p>Run safety brake verification steps.</p>',
      '<img src="/api/v1/public/media/65f1a2b3c4d5e6f7a8b9c0d1/file" alt="Shaft inspection" onerror="alert(1)" />',
    ].join('');

    const result = analyzeAndSanitizeBlogHtml(raw);

    expect(result.sanitizedHtml).not.toContain('<script');
    expect(result.sanitizedHtml).not.toContain('onclick');
    expect(result.sanitizedHtml).not.toContain('onerror');
    expect(result.sanitizedHtml).not.toContain('javascript:');
    expect(result.sanitizedHtml).not.toContain('<h1');
    expect(result.sanitizedHtml).toContain('href="https://liftcraftworks.in/quote"');

    expect(result.tocItems).toEqual([
      { id: 'duplicate-title-should-become-h2', text: 'Duplicate Title Should Become H2', level: 2 },
      { id: 'maintenance-checklist', text: 'Maintenance Checklist', level: 2 },
      { id: 'quarterly-test', text: 'Quarterly Test', level: 3 },
    ]);
    expect(result.wordCount).toBeGreaterThan(20);
    expect(result.readingTimeMinutes).toBe(1);

    const refs = extractReferencedMediaIdsFromHtml(result.sanitizedHtml);
    expect(refs).toEqual(['65f1a2b3c4d5e6f7a8b9c0d1']);
  });
});
