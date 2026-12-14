import fs from 'fs';
import path from 'path';

const WORKSPACE_ROOT = path.resolve(__dirname, '..', '..', '..');

const REQUIRED_WEB_FILES = [
  'lcw-logo-static.png',
  'lcw-logo-static-on-dark.png',
  'lcw-logo-loader.webp',
  'lcw-logo-loader-on-dark.webp',
  'lcw-logo-loader.gif',
  'lcw-logo-loader.json',
];

const REQUIRED_RN_FILES = [
  'lcw-logo-static.png',
  'lcw-logo-static-on-dark.png',
  'lcw-logo-loader.webp',
  'lcw-logo-loader-on-dark.webp',
  'lcw-logo-loader.json',
];

describe('LCW transparent animated logo assets & integration integrity', () => {
  test('all brand asset copies exist across shared, website, crm, and android', () => {
    const sharedDir = path.join(WORKSPACE_ROOT, 'packages', 'shared', 'assets', 'brand');
    const websiteDir = path.join(WORKSPACE_ROOT, 'apps', 'website', 'public', 'brand');
    const crmDir = path.join(WORKSPACE_ROOT, 'apps', 'crm', 'public', 'brand');
    const rnDir = path.join(WORKSPACE_ROOT, 'apps', 'technician-android', 'src', 'assets', 'brand');

    for (const dir of [sharedDir, websiteDir, crmDir]) {
      for (const file of REQUIRED_WEB_FILES) {
        const fullPath = path.join(dir, file);
        expect(fs.existsSync(fullPath)).toBe(true);
        expect(fs.statSync(fullPath).size).toBeGreaterThan(500);
      }
    }

    for (const file of REQUIRED_RN_FILES) {
      const fullPath = path.join(rnDir, file);
      expect(fs.existsSync(fullPath)).toBe(true);
      expect(fs.statSync(fullPath).size).toBeGreaterThan(500);
    }

    const androidSplashImg = path.join(
      WORKSPACE_ROOT,
      'apps',
      'technician-android',
      'android',
      'app',
      'src',
      'main',
      'res',
      'drawable-nodpi',
      'lcw_logo_splash.png',
    );
    expect(fs.existsSync(androidSplashImg)).toBe(true);
    expect(fs.statSync(androidSplashImg).size).toBeGreaterThan(500);
  });

  test('Lottie JSON uses valid schema with transparent canvas and no opaque background layer', () => {
    const lottiePath = path.join(
      WORKSPACE_ROOT,
      'packages',
      'shared',
      'assets',
      'brand',
      'lcw-logo-loader.json',
    );
    const lottie = JSON.parse(fs.readFileSync(lottiePath, 'utf8'));
    expect(lottie.v).toBe('5.7.4');
    expect(lottie.w).toBe(560);
    expect(lottie.h).toBe(231);
    expect(lottie.fr).toBe(30);
    expect(lottie.op).toBeGreaterThanOrEqual(150);
    expect(Array.isArray(lottie.layers)).toBe(true);
    expect(lottie.layers.length).toBe(7);
    // Layer type 1 is a solid color plate; must not exist for true transparency
    const hasSolidBackgroundLayer = lottie.layers.some((layer: { ty: number }) => layer.ty === 1);
    expect(hasSolidBackgroundLayer).toBe(false);
  });

  test('Android splash XML and styles reference lcw_logo_splash on navy background', () => {
    const splashXml = fs.readFileSync(
      path.join(
        WORKSPACE_ROOT,
        'apps',
        'technician-android',
        'android',
        'app',
        'src',
        'main',
        'res',
        'drawable',
        'splash_background.xml',
      ),
      'utf8',
    );
    const stylesXml = fs.readFileSync(
      path.join(
        WORKSPACE_ROOT,
        'apps',
        'technician-android',
        'android',
        'app',
        'src',
        'main',
        'res',
        'values',
        'styles.xml',
      ),
      'utf8',
    );
    expect(splashXml).toContain('@color/lcw_primary_navy');
    expect(splashXml).toContain('@drawable/lcw_logo_splash');
    expect(stylesXml).toContain('@drawable/splash_background');
  });
});
