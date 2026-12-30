import {test} from 'node:test';
import assert from 'node:assert/strict';
import {BUYER_GUIDES, GUIDE_ROUTES, getBuyerGuide, guidesForService} from '../lib/buyer-guides.ts';
test('buyer guides have unique, complete, indexable content and metadata', () => {
  assert.equal(new Set(GUIDE_ROUTES).size, GUIDE_ROUTES.length);
  assert.equal(GUIDE_ROUTES.length, BUYER_GUIDES.length + 1);
  for (const guide of BUYER_GUIDES) {
    assert.match(guide.slug, /^[a-z0-9-]+$/);
    assert.ok(guide.metaTitle.length <= 60);
    assert.ok(guide.description.length <= 155);
    assert.ok(guide.answer.length > 100);
    assert.ok(guide.sections.length >= 3);
    assert.ok(guide.questions.length > 0);
    assert.equal(getBuyerGuide(guide.slug), guide);
    assert.ok(guide.services.length > 0);
    for (const slug of guide.services) assert.ok(guidesForService(slug).includes(guide));
  }
  assert.equal(getBuyerGuide('invalid'), undefined);
  assert.deepEqual(guidesForService('invalid'), []);
});
