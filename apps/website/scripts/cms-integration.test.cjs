// Local deterministic CMS regression checks. No authenticated requests or DB writes.
// Run with: node --test scripts/cms-integration.test.cjs
const assert = require('node:assert/strict');
const fs = require('node:fs');
const test = require('node:test');
const ts = require('typescript');
const React = require('react');
const { renderToStaticMarkup } = require('react-dom/server');
const { BusinessDivision, TestimonialCategory } = require('@lcw/shared');

// Compile the existing TypeScript components in memory for fixture-based tests.
for (const extension of ['.ts', '.tsx']) {
  require.extensions[extension] = (module, filename) => {
    const source = fs.readFileSync(filename, 'utf8');
    const { outputText } = ts.transpileModule(source, { compilerOptions: {
      module: ts.ModuleKind.CommonJS, jsx: ts.JsxEmit.ReactJSX,
      target: ts.ScriptTarget.ES2022, esModuleInterop: true,
    } });
    module._compile(outputText, filename);
  };
}
process.env.NEXT_PUBLIC_API_BASE_URL = 'https://cms-staging.example.invalid/api/v1';
const { readPublishedPortfolio, readPublishedTestimonials } = require('../lib/cms-api.ts');
const { ImageGallerySection } = require('../components/ImageGallerySection.tsx');
const { VideoTestimonialsSection } = require('../components/VideoTestimonialsSection.tsx');
const project = {
  projectCode: 'TEST-PROJECT', title: 'Fixture installation', slug: 'fixture',
  category: BusinessDivision.LIFTS_ELEVATORS, description: 'Fixture project description',
  location: 'Test location', coverImageUrl: '/api/v1/public/media/fixture-cover/file',
  galleryItems: [
    { url: '/api/v1/public/media/fixture-cover/file', caption: 'Duplicate cover', sortOrder: 0 },
    { url: '/api/v1/public/media/fixture-detail/file', caption: 'Cabin detail', sortOrder: 1 },
    { url: '/api/v1/public/media/fixture-detail/file#duplicate', caption: 'Duplicate detail', sortOrder: 2 },
    { url: '/images/svc-passenger.jpg', caption: 'Service stock photo', sortOrder: 3 },
  ], videoItems: [], beforeAfterPairs: [], featured: true,
};
const story = { testimonialCode: 'TEST-STORY', category: TestimonialCategory.LIFTS,
  customerDisplayName: 'Fixture customer', serviceCategory: 'Elevator installation',
  projectLocation: 'Test location', quote: 'Fixture customer feedback',
  photoUrl: '/api/v1/public/media/fixture-story/file', featured: true };

test('published reads reflect edits/removal on the next page read, and distinguish unavailable from empty', async () => {
  const originalFetch = global.fetch;
  const originalWindow = global.window;
  let rows = [project]; let stories = [story]; let fail = false; let calls = [];
  global.window = {}; // exercise browser no-store and in-flight coalescing
  global.fetch = async (url, options) => {
    calls.push({ url, cache: options.cache });
    if (fail) return { ok: false };
    return { ok: true, json: async () => ({ success: true, data: url.includes('/portfolio') ? rows : stories }) };
  };
  try {
    assert.deepEqual(await Promise.all([readPublishedPortfolio(undefined, 6), readPublishedPortfolio(undefined, 6)]), [[project], [project]]);
    assert.equal(calls.length, 1);
    assert.equal(calls[0].cache, 'no-store');
    rows = [{ ...project, title: 'Edited' }];
    assert.equal((await readPublishedPortfolio(undefined, 6))[0].title, 'Edited');
    rows = []; assert.deepEqual(await readPublishedPortfolio(undefined, 6), []);
    assert.equal((await readPublishedTestimonials(undefined, 3))[0].quote, story.quote);
    stories = [{ ...story, quote: 'Edited story' }];
    assert.equal((await readPublishedTestimonials(undefined, 3))[0].quote, 'Edited story');
    stories = []; assert.deepEqual(await readPublishedTestimonials(undefined, 3), []);
    fail = true; assert.equal(await readPublishedPortfolio(undefined, 6), null);
    assert.equal(await readPublishedTestimonials(undefined, 3), null);
    assert.ok(calls.every(call => call.url.startsWith('https://cms-staging.example.invalid/api/v1/public/cms/')));
  } finally { global.fetch = originalFetch; if (originalWindow === undefined) delete global.window; else global.window = originalWindow; }
});

test('gallery displays CMS photos and captions once, excludes reused service images', () => {
  const html = renderToStaticMarkup(React.createElement(ImageGallerySection, {
    liveProjects: [project], referenceItems: [], excludedSources: ['/images/svc-passenger.jpg'],
  }));
  assert.match(html, /Fixture project description/); assert.match(html, /Cabin detail/);
  assert.equal((html.match(/src="https:\/\/cms-staging\.example\.invalid\/api\/v1\/public\/media\/fixture-cover\/file"/g) || []).length, 1);
  assert.equal((html.match(/src="https:\/\/cms-staging\.example\.invalid\/api\/v1\/public\/media\/fixture-detail\/file"/g) || []).length, 1);
  assert.doesNotMatch(html, /Duplicate cover|Duplicate detail|Service stock photo/);
});

test('published photo-only and text-only stories render without requiring a video or a placeholder image', () => {
  const html = renderToStaticMarkup(React.createElement(VideoTestimonialsSection, {
    liveTestimonials: [story, { ...story, testimonialCode: 'TEXT-ONLY', customerDisplayName: 'Text fixture', photoUrl: undefined }],
    compact: true, showFilters: false,
  }));
  assert.match(html, /Fixture customer feedback/); assert.match(html, /Text fixture/);
  assert.match(html, /src="https:\/\/cms-staging\.example\.invalid\/api\/v1\/public\/media\/fixture-story\/file"/);
  assert.doesNotMatch(html, /<video|opacity-35/);
});

test('failed published reads do not pretend that no content exists', () => {
  const gallery = renderToStaticMarkup(React.createElement(ImageGallerySection, { liveProjects: [], referenceItems: [], contentState: 'unavailable' }));
  const stories = renderToStaticMarkup(React.createElement(VideoTestimonialsSection, { liveTestimonials: [], compact: true, contentState: 'unavailable' }));
  assert.match(gallery, /temporarily unavailable/); assert.doesNotMatch(gallery, /No published project media/);
  assert.match(stories, /temporarily unavailable/); assert.doesNotMatch(stories, /No published customer stories/);
});
