// Deterministic privacy and asset checks; no remote API calls.
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const ts = require('typescript');
const React = require('react');
const { renderToStaticMarkup } = require('react-dom/server');
for (const extension of ['.ts', '.tsx']) require.extensions[extension] = (module, filename) => {
  module._compile(ts.transpileModule(fs.readFileSync(filename, 'utf8'), { compilerOptions: { module: ts.ModuleKind.CommonJS, jsx: ts.JsxEmit.ReactJSX, target: ts.ScriptTarget.ES2022, esModuleInterop: true } }).outputText, filename);
};
const { parseConsent, readCookieConsent, saveCookieConsent, CONSENT_KEY, ATTRIBUTION_KEY, ACCEPT_OPTIONAL, REJECT_OPTIONAL } = require('../lib/cookie-consent.ts');
const { captureWebsiteAttribution } = require('../lib/attribution.ts');
const { ServiceImageCarousel } = require('../components/ServiceImageCarousel.tsx');
const { CmsVideo } = require('../components/CmsVideo.tsx');
const slides = require('../lib/service-slides.json');

function makeStorage() { const values = new Map(); return { getItem: key => values.get(key) ?? null, setItem: (key, value) => values.set(key, value), removeItem: key => values.delete(key) }; }

test('consent defaults to off, requires valid version and expiry, persists and can be changed', () => {
  const old = global.window;
  global.window = { localStorage: makeStorage(), sessionStorage: makeStorage(), dispatchEvent() {} };
  try {
    assert.equal(readCookieConsent(), null);
    assert.equal(parseConsent('{"version":1}'), null);
    assert.equal(parseConsent(JSON.stringify({version:1, expiresAt: 10, ...ACCEPT_OPTIONAL}), 11), null);
    const accepted = saveCookieConsent(ACCEPT_OPTIONAL);
    assert.equal(readCookieConsent().analytics, true);
    assert.equal(readCookieConsent().externalMedia, true);
    assert.ok(accepted.expiresAt > Date.now());
    window.sessionStorage.setItem(ATTRIBUTION_KEY, '{"utmSource":"test"}');
    saveCookieConsent(REJECT_OPTIONAL);
    assert.equal(readCookieConsent().analytics, false);
    assert.equal(readCookieConsent().externalMedia, false);
    assert.equal(window.sessionStorage.getItem(ATTRIBUTION_KEY), null);
    assert.ok(window.localStorage.getItem(CONSENT_KEY));
  } finally { if (old === undefined) delete global.window; else global.window = old; }
});

test('enquiry attribution is disabled until explicitly opted in; essential enquiry path remains', () => {
  const oldWindow = global.window, oldDocument = global.document;
  global.window = { localStorage: makeStorage(), sessionStorage: makeStorage(), location: {pathname:'/quote',search:'?utm_source=fixture'}, dispatchEvent() {} };
  global.document = { referrer: 'https://example.invalid/' };
  try {
    assert.deepEqual(captureWebsiteAttribution('form'), { websitePage:'/quote', enquiryForm:'form' });
    assert.equal(window.sessionStorage.getItem(ATTRIBUTION_KEY), null);
    saveCookieConsent({...REJECT_OPTIONAL, attribution:true});
    assert.equal(captureWebsiteAttribution('form').utmSource, 'fixture');
    assert.ok(window.sessionStorage.getItem(ATTRIBUTION_KEY));
    saveCookieConsent(REJECT_OPTIONAL);
    assert.equal(captureWebsiteAttribution('form').referrer, undefined);
  } finally { if (oldWindow === undefined) delete global.window; else global.window = oldWindow; if (oldDocument === undefined) delete global.document; else global.document = oldDocument; }
});

test('all 18 originals and 18 small variants exist; carousel uses intrinsic responsive sizes', () => {
  const publicDir = path.join(__dirname, '../public');
  const all = Object.values(slides).flat();
  assert.equal(all.length,18);
  for (const original of all) {
    const small = original.replace(/\.webp$/, '-640.webp');
    assert.ok(fs.existsSync(publicDir+original));
    assert.ok(fs.statSync(publicDir+small).size < fs.statSync(publicDir+original).size);
  }
  const html = renderToStaticMarkup(React.createElement(ServiceImageCarousel, { images: all.slice(0,3), title:'Fixture lift' }));
  assert.match(html, /srcSet="[^"]+-640\.webp 640w, [^"]+\.webp 1280w"/i);
  assert.match(html, /width="1280" height="720"/);
  assert.match(html, /loading="lazy"/);
});

test('YouTube is never embedded during the initial render', () => {
  const html = renderToStaticMarkup(React.createElement(CmsVideo, {src:'https://www.youtube.com/watch?v=example1234',title:'Fixture'}));
  assert.doesNotMatch(html, /<iframe/);
});


test('homepage cards keep an accessible top control bar and responsive image sizes', () => {
  const html = renderToStaticMarkup(React.createElement(ServiceImageCarousel, { images: Object.values(slides)[0], title:'Fixture lift', controlsPlacement:'top', imageSizes:'195px' }));
  assert.match(html, /top-0 bg-gradient-to-b/);
  assert.match(html, /sizes="195px"/);
  assert.match(html, /aria-label="Show image 3"/);
  assert.match(html, /aria-label="Pause slideshow"/);
});

test('local SEO copy is distinct, natural and includes customer-intent terms', () => {
  const { LOCAL_SERVICE_COPY: copy } = require('../lib/local-service-copy.ts');
  assert.equal(new Set(Object.values(copy).map(row => row.title)).size, Object.keys(copy).length);
  assert.match(copy['home-elevators'].intro, /already constructed houses/);
  assert.match(copy['goods-elevators'].intro, /warehouse elevator/);
  assert.match(copy['elevator-repair-services'].title, /Repair Service in Hyderabad/);
  assert.match(copy['elevator-amc-services'].intro, /Annual Maintenance Contract/);
  assert.match(copy['industrial-electrical-services'].title, /Industrial Electrical Contractors/);
});

test('cinematic homepage has four distinct division cards and accessible links', () => {
  const { PremiumDivisionCard } = require('../components/PremiumDivisionCard.tsx');
  const source = fs.readFileSync(path.join(__dirname,'../app/HomePageClient.tsx'),'utf8');
  for (const title of ['Lifts & Elevators','CCTV & Security Systems','Electrical Services','Maintenance & Technical Support']) assert.ok(source.includes("title: '" + title + "'"));
  assert.match(source, /<Navbar cinematic \/>/);
  assert.match(source, /Moving People\./);
  assert.match(source, /Powering Buildings\./);
  assert.match(source, /Building Trust\./);
  const html = renderToStaticMarkup(React.createElement(PremiumDivisionCard, { title:'Lifts & Elevators',description:'Lift installation',href:'/services#elevators',image:'/images/divisions/elevators.webp',imageAlt:'Lift cabin' }));
  assert.match(html,/srcSet="[^"]+-480\.webp 480w, [^"]+\.webp 768w/);
  assert.match(html,/width="768" height="1024"/);
  assert.doesNotMatch(html,/>0[1-4]</);
  for (const slug of ['elevators', 'cctv-security', 'electrical-services', 'maintenance']) {
    assert.ok(source.includes('/images/divisions/' + slug + '.webp'));
    for (const suffix of ['', '-480']) assert.ok(fs.existsSync(path.join(__dirname, '../public/images/divisions', slug + suffix + '.webp')));
  }
  assert.match(html,/href="\/services#elevators"/);
  assert.match(html,/alt="Lift cabin"/);
  assert.match(html,/loading="lazy"/);
});

test('floating-card hover is fine-pointer only, transform-only and accessible to reduced motion', () => {
  const css = fs.readFileSync(path.join(__dirname,'../styles/globals.css'),'utf8');
  assert.match(css, /transition: transform 400ms/);
  assert.match(css, /@media \(hover: hover\) and \(pointer: fine\)[\s\S]+?\.lcw-premium-card:hover[\s\S]+?transform: translateY\(-18px\) scale\(1\.05\)/);
  assert.match(css, /@media \(prefers-reduced-motion: reduce\)[\s\S]+?\.lcw-premium-card:hover, \.lcw-premium-card:hover \.lcw-premium-card-image\s*\{\s*transform: none;/);
  assert.match(css, /\.lcw-premium-card:focus-within/);
});