const fs = require('node:fs');
const path = require('node:path');
const root = path.resolve(__dirname, '..');
const slugs = ['passenger-elevators', 'home-elevators', 'hospital-elevators', 'goods-elevators', 'cctv-security', 'electrical-services'];
const out = {};
for (const slug of slugs) {
  const images = [1, 2, 3].map(n => `/images/services/${slug}/${n}.webp`).filter(p => fs.existsSync(path.join(root, 'public', p.slice(1))));
  if (images.length) out[slug] = images;
}
fs.writeFileSync(path.join(root, 'lib', 'service-slides.json'), JSON.stringify(out, null, 2) + '\n');
const total = Object.values(out).reduce((n, images) => n + images.length, 0);
console.log(`Service image manifest: ${total}/18 assets`);
if (process.argv.includes('--strict') && total !== 18) process.exitCode = 1;
