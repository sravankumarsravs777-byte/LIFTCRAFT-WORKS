import test from 'node:test';
import assert from 'node:assert/strict';
import { REGIONAL_GUIDES, REGIONAL_ROUTES, REGIONAL_SERVICE_LINKS } from '../lib/regional-seo.ts';

test('regional routes are unique and cover the three approved areas', () => {
  assert.deepEqual(REGIONAL_ROUTES, ['/service-areas', '/service-areas/hyderabad', '/service-areas/telangana', '/service-areas/andhra-pradesh']);
  assert.equal(new Set(REGIONAL_ROUTES).size, REGIONAL_ROUTES.length);
});

test('regional content and metadata are distinct and concise', () => {
  for (const field of ['title', 'description', 'heading', 'introduction']) {
    assert.equal(new Set(REGIONAL_GUIDES.map(g => g[field])).size, REGIONAL_GUIDES.length);
  }
  for (const guide of REGIONAL_GUIDES) {
    assert.ok(guide.title.length <= 65);
    assert.ok(guide.description.length <= 160);
    assert.equal(guide.sections.length, 3);
  }
  const bodies = REGIONAL_GUIDES.flatMap(g => g.sections.map(s => s.body));
  assert.equal(new Set(bodies).size, bodies.length);
});

test('six commercial-intent links are distinct', () => {
  assert.equal(REGIONAL_SERVICE_LINKS.length, 6);
  assert.equal(new Set(REGIONAL_SERVICE_LINKS.map(s => s.slug)).size, 6);
});
