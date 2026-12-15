import React from 'react';
import ReactTestRenderer from 'react-test-renderer';

jest.mock('@react-native-community/netinfo', () => ({
  addEventListener: jest.fn(() => jest.fn()),
  fetch: jest.fn(async () => ({ isConnected: false, isInternetReachable: false })),
}));

import i18n from '../src/i18n';
import {
  LCWInlineLoader,
  LCWLogoLoader,
  LCWPageLoader,
  LCWSplashLoader,
  LCWSyncLoader,
} from '../src/components/LcwLoaders';
import { SplashScreen } from '../src/screens/auth/SplashScreen';

describe('LCW Technician transparent logo loaders', () => {
  afterEach(async () => {
    await i18n.changeLanguage('en');
  });

  test('renders all loader variants cleanly across light, grey, navy, and dark backgrounds', async () => {
    const nodes = [
      <LCWLogoLoader key="light" size="md" backgroundMode="white" message="Loading" reducedMotion />,
      <LCWLogoLoader key="grey" size="sm" backgroundMode="light-grey" speed={1.25} reducedMotion />,
      <LCWSplashLoader key="navy" size="lg" backgroundMode="navy" message="Field App" reducedMotion />,
      <LCWPageLoader key="dark" size="md" backgroundMode="dark" message="Syncing" reducedMotion />,
      <LCWInlineLoader key="inline" message="Saving..." reducedMotion />,
      <LCWSyncLoader key="sync" backgroundMode="white" message="Syncing queue..." reducedMotion />,
      <LCWLogoLoader key="reduced" reducedMotion backgroundMode="transparent" message="Static" />,
    ];

    for (const node of nodes) {
      let renderer: ReactTestRenderer.ReactTestRenderer | undefined;
      await ReactTestRenderer.act(async () => {
        renderer = ReactTestRenderer.create(node);
      });
      expect(renderer).toBeDefined();
      expect(renderer!.toJSON()).toBeTruthy();
      await ReactTestRenderer.act(async () => {
        renderer!.unmount();
      });
    }
  });

  test('renders SplashScreen cleanly across English, Telugu, and Hindi locales', async () => {
    for (const lang of ['en', 'te', 'hi'] as const) {
      await i18n.changeLanguage(lang);
      let renderer: ReactTestRenderer.ReactTestRenderer | undefined;
      await ReactTestRenderer.act(async () => {
        renderer = ReactTestRenderer.create(<SplashScreen />);
      });
      const json = JSON.stringify(renderer!.toJSON());
      expect(json).toContain('LIFTCRAFT WORKS');
      await ReactTestRenderer.act(async () => {
        renderer!.unmount();
      });
    }
  });
});
