import React from 'react';
import { Dimensions, Text, TouchableOpacity } from 'react-native';
import ReactTestRenderer from 'react-test-renderer';

jest.mock('@react-native-community/netinfo', () => ({
  addEventListener: jest.fn(() => jest.fn()),
  fetch: jest.fn(async () => ({ isConnected: true, isInternetReachable: true })),
}));

jest.mock('@react-native-community/geolocation', () => ({
  getCurrentPosition: jest.fn(),
}));

jest.mock('react-native-image-picker', () => ({
  launchCamera: jest.fn(),
  launchImageLibrary: jest.fn(),
}));

jest.mock('react-native-safe-area-context', () => {
  const actual = jest.requireActual('react-native-safe-area-context');
  return {
    ...actual,
    SafeAreaProvider: ({ children }: { children: React.ReactNode }) => children,
    SafeAreaView: ({ children }: { children: React.ReactNode }) => children,
    useSafeAreaInsets: () => ({ top: 24, bottom: 16, left: 0, right: 0 }),
  };
});

const mockSecureMap = new Map<string, string>();
jest.mock('../src/services/secure-storage', () => ({
  secureStorage: {
    setItem: jest.fn(async (k: string, v: string) => {
      mockSecureMap.set(k, v);
    }),
    getItem: jest.fn(async (k: string) => mockSecureMap.get(k) ?? null),
    removeItem: jest.fn(async (k: string) => {
      mockSecureMap.delete(k);
    }),
  },
}));

import en from '../src/i18n/locales/en.json';
import hi from '../src/i18n/locales/hi.json';
import te from '../src/i18n/locales/te.json';
import i18n from '../src/i18n';
import { LanguageProvider } from '../src/i18n/language-context';
import {
  buildUserLanguageKey,
  getDeviceLanguagePreference,
  getTechnicianLanguagePreference,
  saveTechnicianLanguagePreference,
} from '../src/i18n/language-storage';
import { LANGUAGE_OPTIONS, normalizeSupportedLanguage } from '../src/i18n/types';
import { offlineDb } from '../src/database/sqlite';
import { LanguageSettingsScreen } from '../src/screens/account/LanguageSettingsScreen';
import { ProfileScreen } from '../src/screens/account/ProfileScreen';
import { SettingsScreen } from '../src/screens/account/SettingsScreen';
import { DashboardScreen } from '../src/screens/jobs/DashboardScreen';
import { JobDetailsScreen } from '../src/screens/jobs/JobDetailsScreen';
import { saveAuthTokens } from '../src/services/api-client';
import { TechnicianAuthProvider } from '../src/services/auth-context';

function flattenLeafKeys(
  obj: Record<string, unknown>,
  prefix = '',
): Array<{ path: string; value: string }> {
  const out: Array<{ path: string; value: string }> = [];
  for (const [key, val] of Object.entries(obj)) {
    const nextPath = prefix ? `${prefix}.${key}` : key;
    if (val && typeof val === 'object' && !Array.isArray(val)) {
      out.push(...flattenLeafKeys(val as Record<string, unknown>, nextPath));
    } else {
      out.push({ path: nextPath, value: String(val ?? '') });
    }
  }
  return out;
}

function extractText(children: unknown): string {
  if (typeof children === 'string' || typeof children === 'number') {
    return String(children);
  }
  if (Array.isArray(children)) {
    return children.map(extractText).join('');
  }
  return '';
}

function collectScreenText(root: ReactTestRenderer.ReactTestInstance): string {
  return root
    .findAllByType(Text)
    .map((n) => extractText(n.props.children))
    .join(' | ');
}

const dummyNav = {
  navigate: jest.fn(),
  goBack: jest.fn(),
  canGoBack: () => true,
};

describe('LCW Technician App Multi-Language Support', () => {
  beforeEach(async () => {
    mockSecureMap.clear();
    await i18n.changeLanguage('en');
    jest.restoreAllMocks();
  });

  test('translation resources have 100% key parity, zero empty strings, and authentic Telugu & Hindi Unicode', () => {
    const enLeaves = flattenLeafKeys(en as unknown as Record<string, unknown>);
    const teLeaves = flattenLeafKeys(te as unknown as Record<string, unknown>);
    const hiLeaves = flattenLeafKeys(hi as unknown as Record<string, unknown>);

    const enMap = new Map(enLeaves.map((x) => [x.path, x.value]));
    const teMap = new Map(teLeaves.map((x) => [x.path, x.value]));
    const hiMap = new Map(hiLeaves.map((x) => [x.path, x.value]));

    const missingInTe = enLeaves.filter((x) => !teMap.has(x.path)).map((x) => x.path);
    const missingInHi = enLeaves.filter((x) => !hiMap.has(x.path)).map((x) => x.path);
    const extraInTe = teLeaves.filter((x) => !enMap.has(x.path)).map((x) => x.path);
    const extraInHi = hiLeaves.filter((x) => !enMap.has(x.path)).map((x) => x.path);

    expect(missingInTe).toEqual([]);
    expect(missingInHi).toEqual([]);
    expect(extraInTe).toEqual([]);
    expect(extraInHi).toEqual([]);

    for (const item of [...enLeaves, ...teLeaves, ...hiLeaves]) {
      expect(item.value.trim().length).toBeGreaterThan(0);
      expect(item.value).not.toMatch(/\(Planned\)|TODO|TBD/i);
    }

    // Check authentic Telugu & Devanagari script coverage on translated dashboard labels
    expect(te.dashboard.tiles.myJobs).toMatch(/[\u0C00-\u0C7F]/);
    expect(hi.dashboard.tiles.myJobs).toMatch(/[\u0900-\u097F]/);
    expect(LANGUAGE_OPTIONS.map((o) => o.displayLabel)).toEqual([
      'English',
      'తెలుగు Telugu',
      'हिन्दी Hindi',
    ]);
  });

  test('language preferences default to English, stay independent per technician, persist across restarts, and restore from server profile on new devices', async () => {
    expect(await getDeviceLanguagePreference()).toBe('en');
    expect(await getTechnicianLanguagePreference('tech-A')).toBe('en');
    expect(normalizeSupportedLanguage('te-IN')).toBe('te');
    expect(normalizeSupportedLanguage('Hindi')).toBe('hi');

    // Technician A selects Telugu
    await saveTechnicianLanguagePreference('te', 'tech-A');
    expect(mockSecureMap.get(buildUserLanguageKey('tech-A'))).toBe('te');

    // Technician B on same device stays independent (English default)
    expect(await getTechnicianLanguagePreference('tech-B')).toBe('en');

    // Technician B picks Hindi
    await saveTechnicianLanguagePreference('hi', 'tech-B');
    expect(await getTechnicianLanguagePreference('tech-A')).toBe('te');
    expect(await getTechnicianLanguagePreference('tech-B')).toBe('hi');

    // Technician C logs in on fresh device with profile preference = Hindi -> restores 'hi'
    expect(await getTechnicianLanguagePreference('tech-C', 'hi')).toBe('hi');
    expect(mockSecureMap.get(buildUserLanguageKey('tech-C'))).toBe('hi');
  });

  test(
    'switching language updates Dashboard, Settings, Profile, JobDetails, and Language screens immediately without logging out or mutating business data across 320px, 360px, 390px, and Tablet (800px)',
    async () => {
      await saveAuthTokens('token-1', 'refresh-1', true);

      jest.spyOn(offlineDb, 'getSession').mockResolvedValue({
        userId: 'usr-1',
        technicianId: 'tech-1',
        technicianCode: 'LCW-TECH-001',
        firstName: 'Sravan',
        lastName: 'Kumar',
        mobile: '9876543210',
        verificationStatus: 'VERIFIED',
        isActive: true,
      });
      jest.spyOn(offlineDb, 'getDashboardCounts').mockResolvedValue({
        assignedJobs: 3,
        pendingJobs: 1,
        inProgressJobs: 1,
        completedJobs: 1,
        materialRequests: 2,
        pendingSync: 1,
        failedSync: 0,
        unreadNotifications: 2,
      });
      jest.spyOn(offlineDb, 'getCachedJobById').mockResolvedValue({
        id: 'job-1',
        job_code: 'LCW-JOB-2026-009',
        site_id: 'site-1',
        project_id: 'prj-1',
        project_code: 'PRJ-2026-14',
        title: 'OTIS-MRL-900 Drive Inspection',
        description: 'Annual preventive check for Sri Sai Residency lift.',
        priority: 'HIGH',
        status: 'IN_PROGRESS',
        checklist_json: '[]',
        updated_at: '2026-12-13T10:00:00Z',
      });
      jest.spyOn(offlineDb, 'getCachedSiteById').mockResolvedValue({
        id: 'site-1',
        site_code: 'LCW-SITE-04',
        site_name: 'Sri Sai Residency',
        registered_address: 'Madhapur, Hyderabad',
        lat: 17.44,
        lng: 78.39,
        contact_name: 'Ramesh Rao',
        contact_mobile: '9848011223',
        progress_percent: 60,
        status: 'ACTIVE',
      });

      const widths = [320, 360, 390, 800];
      for (const width of widths) {
        mockSecureMap.delete(buildUserLanguageKey('tech-1'));
        await i18n.changeLanguage('en');
        jest.spyOn(Dimensions, 'get').mockReturnValue({
          width,
          height: width >= 768 ? 1024 : 844,
          scale: 2,
          fontScale: 1,
        });

        let langTree: ReactTestRenderer.ReactTestRenderer | undefined;
        try {
          await ReactTestRenderer.act(async () => {
            langTree = ReactTestRenderer.create(
              <TechnicianAuthProvider>
                <LanguageProvider>
                  <LanguageSettingsScreen navigation={dummyNav} />
                  <DashboardScreen navigation={dummyNav} />
                  <SettingsScreen navigation={dummyNav} />
                  <ProfileScreen navigation={dummyNav} />
                  <JobDetailsScreen
                    navigation={dummyNav}
                    route={{ params: { jobId: 'job-1' } }}
                  />
                </LanguageProvider>
              </TechnicianAuthProvider>,
            );
          });

          // Wait for async storage & SQLite promises inside effects
          await ReactTestRenderer.act(async () => {
            await Promise.resolve();
            await Promise.resolve();
          });

          // Default English text visible + business data preserved verbatim
          const enText = collectScreenText(langTree!.root);
          expect(enText).toContain('My Jobs');
          expect(enText).toContain('LCW-TECH-001');
          expect(enText).toContain('LCW-JOB-2026-009');
          expect(enText).toContain('OTIS-MRL-900 Drive Inspection');
          expect(enText).toContain('Sri Sai Residency');

          // Switch immediately to Telugu
          const teluguBtn = langTree!.root
            .findAllByType(TouchableOpacity)
            .find((b) => b.props.accessibilityLabel === 'తెలుగు Telugu');
          expect(teluguBtn).toBeDefined();

          await ReactTestRenderer.act(async () => {
            await teluguBtn!.props.onPress();
          });

          const teText = collectScreenText(langTree!.root);
          expect(teText).toContain('నా పనులు');
          expect(teText).toContain('సెట్టింగ్స్');
          expect(teText).toContain('GPS చెక్-ఇన్');
          // Business identifiers remain intact in Telugu mode
          expect(teText).toContain('LCW-TECH-001');
          expect(teText).toContain('LCW-JOB-2026-009');
          expect(teText).toContain('Sri Sai Residency');

          // Switch immediately to Hindi
          const hindiBtn = langTree!.root
            .findAllByType(TouchableOpacity)
            .find((b) => b.props.accessibilityLabel === 'हिन्दी Hindi');
          expect(hindiBtn).toBeDefined();

          await ReactTestRenderer.act(async () => {
            await hindiBtn!.props.onPress();
          });

          const hiText = collectScreenText(langTree!.root);
          expect(hiText).toContain('मेरे कार्य');
          expect(hiText).toContain('सेटिंग्स');
          expect(hiText).toContain('GPS चेक-इन');
          // Business identifiers remain intact in Hindi mode & session persisted
          expect(hiText).toContain('LCW-TECH-001');
          expect(hiText).toContain('LCW-JOB-2026-009');
          expect(mockSecureMap.get(buildUserLanguageKey('tech-1'))).toBe('hi');
        } finally {
          if (langTree) {
            await ReactTestRenderer.act(async () => {
              langTree!.unmount();
            });
          }
        }
      }
    },
    30000,
  );
});
