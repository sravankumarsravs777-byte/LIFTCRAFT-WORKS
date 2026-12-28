// Convert the eighteen approved LCW slider PNGs into local optimized WebP assets.
// Usage: node scripts/import-service-media.cjs <folder containing originals>
const fs = require('node:fs');
const path = require('node:path');
const crypto = require('node:crypto');
const sharp = require('sharp');
const input = process.argv[2];
if (!input) throw new Error('Supply the directory containing the 18 original images.');
const names = {
  'passenger-elevators': ['Premium Elevator in Modern Stone Lobby.png', 'Open Luxury Elevator with Warm Wood.png', 'Contemporary Office Elevator Lobby.png'],
  'home-elevators': ['Luxury glass elevator in modern villa.png', 'Open walnut home elevator in modern hallway.png', 'Compact glass elevator beside staircase.png'],
  'hospital-elevators': ['Modern Hospital Bed Elevator.png', 'Open Hospital Bed Elevator.png', 'Accessible hospital elevator with wheelchair.png'],
  'goods-elevators': ['Heavy-duty freight elevator in an Indian warehouse.png', 'Open freight elevator with palletized cartons.png', 'Industrial Goods Elevator with Scissor Gate.png'],
  'cctv-security': ['Modern office surveillance camera installation.png', 'Professional CCTV Monitoring Control Room.png', 'Secure glass entrance with biometric access.png'],
  'electrical-services': ['Modern commercial switchgear room.png', 'Electrician Inspecting Organized Electrical Panel.png', 'Preventive thermal inspection of switchgear.png'],
};
const root = path.resolve(__dirname, '..');
async function main() {
  const files = Object.entries(names).flatMap(([slug, list]) => list.map((name, index) => ({ slug, name, index })));
  const hashes = new Set();
  const missing = files.filter(file => !fs.existsSync(path.join(input, file.name)));
  if (missing.length) throw new Error('Missing approved originals: ' + missing.map(f => f.name).join(', '));
  // Validate all originals before writing any files.
  for (const file of files) {
    const bytes = fs.readFileSync(path.join(input, file.name));
    const hash = crypto.createHash('sha256').update(bytes).digest('hex');
    if (hashes.has(hash)) throw new Error('Duplicate original: ' + file.name);
    hashes.add(hash);
    const meta = await sharp(bytes).metadata();
    if (!meta.width || !meta.height || meta.width / meta.height < 1.5) throw new Error('Invalid landscape image: ' + file.name);
  }
  for (const file of files) {
    const output = path.join(root, 'public', 'images', 'services', file.slug);
    fs.mkdirSync(output, { recursive: true });
    await sharp(path.join(input, file.name)).resize({ width: 1280, withoutEnlargement: true }).webp({ quality: 82 }).toFile(path.join(output, (file.index + 1) + '.webp'));
  }
  process.argv.push('--strict');
  require('./update-service-media.cjs');
}
main().catch(error => { console.error(error.message); process.exitCode = 1; });
