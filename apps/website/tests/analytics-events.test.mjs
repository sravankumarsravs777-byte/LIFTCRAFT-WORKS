import test from 'node:test';
import assert from 'node:assert/strict';
import { createWebsiteEventTracker, getLinkEvent, isAnalyticsProduction } from '../lib/analytics-event-core.ts';

const home = 'https://liftcraftworks.in/';
const maps = 'https://maps.google.com/maps?cid=458717193134444649';

test('production hosts only; preview flag always blocks', () => {
  assert.equal(isAnalyticsProduction('liftcraftworks.in', false), true);
  assert.equal(isAnalyticsProduction('www.liftcraftworks.in', false), true);
  assert.equal(isAnalyticsProduction('liftcraftworks.in', true), false);
  assert.equal(isAnalyticsProduction('lcw-website.pages.dev', false), false);
  assert.equal(isAnalyticsProduction('localhost', false), false);
});

test('only actual quote and official Maps links are recognized', () => {
  assert.equal(getLinkEvent('/quote', home, maps), 'quotation_click');
  assert.equal(getLinkEvent('/quote/?utm_source=test', home, maps), 'quotation_click');
  assert.equal(getLinkEvent(maps, home, maps), 'maps_click');
  for (const href of ['/contact', '/quote-other', 'https://example.com/quote', 'tel:+919440409484', 'https://wa.me/919440409484', maps + '0']) {
    assert.equal(getLinkEvent(href, home, maps), null);
  }
});

test('consent checked at event time, no replay, no customer information in payload', () => {
  let allowed = false;
  const layer = [];
  const tracker = createWebsiteEventTracker(() => allowed, () => layer);
  assert.equal(tracker.emit('quotation_click'), false);
  assert.equal(tracker.successfulEnquiry('PRIVATE-REFERENCE'), false);
  allowed = true;
  assert.deepEqual(layer, []);
  assert.equal(tracker.emit('quotation_click'), true);
  assert.equal(tracker.successfulEnquiry('PRIVATE-REFERENCE'), true);
  assert.equal(tracker.successfulEnquiry('PRIVATE-REFERENCE'), false);
  assert.equal(tracker.successfulEnquiry('another-reference', 'bot'), false);
  assert.equal(tracker.successfulEnquiry(''), false);
  assert.equal(tracker.emit('maps_click'), true);
  allowed = false;
  assert.equal(tracker.emit('maps_click'), false);
  assert.deepEqual(layer, [{ event: 'quotation_click' }, { event: 'generate_lead' }, { event: 'maps_click' }]);
});

test('missing tag or an analytics failure never breaks the customer action', () => {
  assert.equal(createWebsiteEventTracker(() => true, () => undefined).successfulEnquiry('ref'), false);
  assert.equal(createWebsiteEventTracker(() => { throw Error('storage'); }, () => []).emit('maps_click'), false);
  assert.equal(createWebsiteEventTracker(() => true, () => Object.freeze([])).emit('quotation_click'), false);
});
