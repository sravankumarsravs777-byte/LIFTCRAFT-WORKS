import React from 'react';
import {
  AccessibilityInfo,
  Dimensions,
  NativeModules,
  Text,
  TextInput,
  TouchableOpacity,
} from 'react-native';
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
  launchImageLibrary: jest.fn(async () => ({ assets: [{uri:'file:///test-photo.jpg',fileName:'test-photo.jpg',type:'image/jpeg'}] })),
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
    isDeviceBacked: () => true,
    setItem: jest.fn(async (k: string, v: string) => {
      mockSecureMap.set(k, v);
    }),
    getItem: jest.fn(async (k: string) => mockSecureMap.get(k) ?? null),
    removeItem: jest.fn(async (k: string) => {
      mockSecureMap.delete(k);
    }),
  },
}));

import NetInfo from '@react-native-community/netinfo';
import App from '../App';
import { ProfileScreen } from '../src/screens/account/ProfileScreen';
import { LiquidAuthScreen } from '../src/screens/auth/LiquidAuthScreen';
import { TechnicianAuthProvider } from '../src/services/auth-context';
import {
  API_ERROR_MESSAGES,
  canEditApiEndpoint,
  checkServerConnectivity,
  clearAuthTokens,
  DEV_LOOPBACK_API_URL,
  getAccessToken,
  getAppEnvironment,
  getDefaultMobileApiBaseUrl,
  getMobileApiBaseUrl,
  getSavedLoginPreference,
  mobileApiFetch,
  PRODUCTION_API_URL,
  resolveAppBuildConfig,
  saveAuthTokens,
  saveLoginPreference,
  setMobileApiBaseUrl,
  STAGING_API_URL,
  subscribeAuthSessionExpired,
  validateApiBaseUrl,
} from '../src/services/api-client';
import {
  ACCOUNT_STATUS_MESSAGES,
  calculatePasswordStrength,
  extractSetupToken,
  formatTechnicianAccountStatusMessage,
  parseLoginIdentifier,
  requestTechnicianPasswordReset,
  submitTechnicianRegistrationRequest,
  validateAccessRequestInput,
  validateIndianMobileField,
  validateInviteActivationInput,
} from '../src/services/auth-flow';
import { offlineDb } from '../src/database/sqlite';

function extractNodeText(children: unknown): string {
  if (typeof children === 'string' || typeof children === 'number') {
    return String(children);
  }
  if (Array.isArray(children)) {
    return children.map(extractNodeText).join('');
  }
  return '';
}

function collectText(node: ReactTestRenderer.ReactTestInstance): string {
  return node
    .findAllByType(Text)
    .map((t) => extractNodeText(t.props.children))
    .join(' | ');
}

function findButtonByText(
  root: ReactTestRenderer.ReactTestInstance,
  label: string,
): ReactTestRenderer.ReactTestInstance {
  const buttons = root.findAllByType(TouchableOpacity);
  const match = buttons.find(
    (b) =>
      b.props.accessibilityLabel === label ||
      collectText(b).includes(label) ||
      collectText(b).replace(/ \| /g, '').includes(label),
  );
  if (!match) {
    throw new Error(`Button containing "${label}" not found`);
  }
  return match;
}

const activeTrees: ReactTestRenderer.ReactTestRenderer[] = [];

afterEach(async () => {
  while (activeTrees.length > 0) {
    const t = activeTrees.pop();
    if (t) {
      await ReactTestRenderer.act(async () => {
        t.unmount();
      });
    }
  }
});

describe('Auth helpers and API integration', () => {
  beforeEach(async () => {
    mockSecureMap.clear();
    await clearAuthTokens();
    await offlineDb.clearAll();
    jest.restoreAllMocks();
    (NetInfo.fetch as jest.Mock).mockResolvedValue({
      isConnected: true,
      isInternetReachable: true,
    });
    jest
      .spyOn(AccessibilityInfo, 'isReduceMotionEnabled')
      .mockResolvedValue(true);
    jest
      .spyOn(AccessibilityInfo, 'addEventListener')
      .mockReturnValue({ remove: jest.fn() } as any);
  });

  test('parseLoginIdentifier normalizes Indian mobiles and flags Email/Employee ID', () => {
    expect(parseLoginIdentifier('+91 98765 43210')).toEqual({
      valid: true,
      kind: 'mobile',
      normalized: '9876543210',
    });

    const emailRes = parseLoginIdentifier('tech@liftcraftworks.in');
    expect(emailRes.valid).toBe(false);
    if (!emailRes.valid) {
      expect(emailRes.kind).toBe('email');
      expect(emailRes.message).toContain('/api/v1/auth/technician/login');
    }

    const empRes = parseLoginIdentifier('LCW-TECH-001');
    expect(empRes.valid).toBe(false);
    if (!empRes.valid) {
      expect(empRes.kind).toBe('employee_id');
    }

    expect(parseLoginIdentifier('').valid).toBe(false);
  });

  test('calculatePasswordStrength evaluates weak to strong passwords', () => {
    expect(calculatePasswordStrength('abc').label).toBe('Too Short');
    expect(calculatePasswordStrength('shortpw1').label).toBe('Weak');
    expect(calculatePasswordStrength('onlylowercasechars').label).toBe('Fair');
    expect(calculatePasswordStrength('StrongTechPass1!').label).toBe('Strong');
  });

  test('extractSetupToken supports raw tokens and invitation URLs', () => {
    const raw = 'a'.repeat(40);
    expect(extractSetupToken(raw)).toBe(raw);
    expect(
      extractSetupToken(
        `https://liftcraftworks.in/technician/setup-password?token=${raw}&src=email`,
      ),
    ).toBe(raw);
  });

  test('validateIndianMobileField enforces 10-digit 6-9 Indian numbers strictly', () => {
    expect(validateIndianMobileField('').valid).toBe(false);
    expect(validateIndianMobileField('987654321').valid).toBe(false);
    expect(validateIndianMobileField('98765432101').valid).toBe(false);
    expect(validateIndianMobileField('5876543210').valid).toBe(false);
    expect(validateIndianMobileField('98765abc10').valid).toBe(false);
    expect(validateIndianMobileField('98765@4321').valid).toBe(false);
    expect(validateIndianMobileField('9876543210')).toEqual({
      valid: true,
      normalized: '9876543210',
    });

    // Optional emergency contact accepts empty, validates non-empty
    expect(
      validateIndianMobileField('', { required: false, isEmergency: true }),
    ).toEqual({ valid: true, normalized: undefined });
    expect(
      validateIndianMobileField('6123456789', {
        required: false,
        isEmergency: true,
      }),
    ).toEqual({ valid: true, normalized: '6123456789' });
    expect(
      validateIndianMobileField(null, { required: false, isEmergency: true }),
    ).toEqual({ valid: true, normalized: undefined });
    expect(
      validateIndianMobileField('   ', { required: false, isEmergency: true }),
    ).toEqual({ valid: true, normalized: undefined });
    expect(
      validateIndianMobileField('12345', {
        required: false,
        isEmergency: true,
      }).valid,
    ).toBe(false);
    expect(
      validateIndianMobileField('undefined', {
        required: false,
        isEmergency: true,
      }).valid,
    ).toBe(false);
  });

  test('validateAccessRequestInput and validateInviteActivationInput enforce firstName, lastName, optional emergency, email, experience, and consent', () => {
    const emptyFirst = validateAccessRequestInput({
      firstName: '   ',
      lastName: 'Kumar',
      email: 'sravan@example.com',
      mobile: '9876543210',
      emergencyContact: '',
      address: 'Hyderabad, Telangana',
      experienceYears: '2',
      skills: ['Lifts & Elevators'],
      preferredDepartment: 'Lifts & Elevators',
      consentAccepted: true,
    });
    expect(emptyFirst.valid).toBe(false);

    const emptyLast = validateAccessRequestInput({
      firstName: 'Sravan',
      lastName: '',
      email: 'sravan@example.com',
      mobile: '9876543210',
      emergencyContact: '',
      address: 'Hyderabad, Telangana',
      experienceYears: '2',
      skills: ['Lifts & Elevators'],
      preferredDepartment: 'Lifts & Elevators',
      consentAccepted: true,
    });
    expect(emptyLast.valid).toBe(false);

    const invalidReq = validateAccessRequestInput({
      firstName: 'Sravan',
      lastName: 'Kumar',
      email: 'bad-email',
      mobile: '9876543210',
      emergencyContact: '9876543211',
      address: 'Hyderabad',
      experienceYears: '4',
      skills: ['Elevators'],
      preferredDepartment: 'Lifts & Elevators',
      consentAccepted: true,
    });
    expect(invalidReq.valid).toBe(false);

    const validOptionalEmergency = validateAccessRequestInput({
      firstName: 'శ్రవణ్',
      lastName: 'Kumar',
      email: '  Sravan@Example.COM ',
      mobile: '+91 98765 43210',
      emergencyContact: '',
      address: 'Madhapur, Hyderabad',
      experienceYears: '2.5',
      skills: ['CCTV & Security'],
      preferredDepartment: 'CCTV & Security',
      consentAccepted: true,
    });
    expect(validOptionalEmergency.valid).toBe(true);
    if (validOptionalEmergency.valid) {
      expect(validOptionalEmergency.payload.firstName).toBe('శ్రవణ్');
      expect(validOptionalEmergency.payload.lastName).toBe('Kumar');
      expect(validOptionalEmergency.payload.fullName).toBe('శ్రవణ్ Kumar');
      expect(validOptionalEmergency.payload.email).toBe('sravan@example.com');
      expect(validOptionalEmergency.payload.emergencyContact).toBeUndefined();
      expect('emergencyContact' in validOptionalEmergency.payload).toBe(false);
      expect(validOptionalEmergency.payload.experienceYears).toBe(2.5);
    }

    for (const optionalVal of [undefined, null, '   '] as const) {
      const res = validateAccessRequestInput({
        firstName: 'Sravan',
        lastName: 'Kumar',
        email: 'sravan@example.com',
        mobile: '9876543210',
        emergencyContact: optionalVal,
        address: 'Madhapur, Hyderabad',
        experienceYears: '2',
        skills: ['Lifts & Elevators'],
        preferredDepartment: 'Lifts & Elevators',
        consentAccepted: true,
      });
      expect(res.valid).toBe(true);
      if (res.valid) {
        expect('emergencyContact' in res.payload).toBe(false);
        expect(res.payload.mobile).toBe('9876543210');
      }
    }

    const uncheckedConsent = validateAccessRequestInput({
      firstName: 'Sravan',
      lastName: 'Kumar',
      email: 'sravan@example.com',
      mobile: '9876543210',
      emergencyContact: '',
      address: 'Madhapur, Hyderabad',
      experienceYears: '3',
      skills: ['Electrical Services'],
      preferredDepartment: 'Electrical Services',
      consentAccepted: false,
    });
    expect(uncheckedConsent.valid).toBe(false);

    const mismatchInvite = validateInviteActivationInput({
      rawToken: 'x'.repeat(36),
      password: 'ValidLongPassword123!',
      confirmPassword: 'DifferentPassword123!',
      termsAccepted: true,
    });
    expect(mismatchInvite.valid).toBe(false);
  });

  test('formatTechnicianAccountStatusMessage maps pending, approved, rejected, and suspended states', () => {
    expect(formatTechnicianAccountStatusMessage('PENDING_APPROVAL')).toBe(
      ACCOUNT_STATUS_MESSAGES.pending,
    );
    expect(formatTechnicianAccountStatusMessage('APPROVED')).toBe(
      ACCOUNT_STATUS_MESSAGES.approved,
    );
    expect(formatTechnicianAccountStatusMessage('REJECTED')).toBe(
      ACCOUNT_STATUS_MESSAGES.rejected,
    );
    expect(formatTechnicianAccountStatusMessage('SUSPENDED')).toBe(
      ACCOUNT_STATUS_MESSAGES.suspended,
    );
  });

  test('rememberMe keeps non-persistent tokens out of secureStorage and never saves passwords', async () => {
    await saveAuthTokens('volatile-acc', 'volatile-ref', false);
    expect(mockSecureMap.get('lcw_tech_access_token')).toBeUndefined();
    expect(await getAccessToken()).toBe('volatile-acc');

    await saveLoginPreference(true, '9876543210');
    const pref = await getSavedLoginPreference();
    expect(pref).toEqual({ rememberMe: true, identifier: '9876543210' });
    expect(Array.from(mockSecureMap.values()).join(' ')).not.toContain(
      'SecretPassword',
    );
  });

  test('mobileApiFetch notifies session expired when 401 refresh fails and handles network errors', async () => {
    await saveAuthTokens('expired-access', 'expired-refresh', true);
    const expiredSpy = jest.fn();
    const unsub = subscribeAuthSessionExpired(expiredSpy);

    const fetchMock = jest
      .fn()
      .mockResolvedValueOnce({
        ok: false,
        status: 401,
        json: async () => ({ success: false, message: 'Token expired' }),
      })
      .mockResolvedValueOnce({
        ok: false,
        status: 401,
        json: async () => ({ success: false, message: 'Refresh revoked' }),
      });
    (globalThis as any).fetch = fetchMock;

    await expect(mobileApiFetch('/auth/me')).rejects.toThrow('Token expired');
    expect(expiredSpy).toHaveBeenCalledTimes(1);
    expect(await getAccessToken()).toBeNull();
    unsub();

    (globalThis as any).fetch = jest.fn().mockRejectedValueOnce(
      new TypeError('Network request failed'),
    );
    await expect(mobileApiFetch('/jobs')).rejects.toThrow(
      API_ERROR_MESSAGES.serverUnavailable,
    );

    // Offline NetInfo distinguishes internet outage from server unavailable
    (NetInfo.fetch as jest.Mock).mockResolvedValueOnce({
      isConnected: false,
      isInternetReachable: false,
    });
    await expect(mobileApiFetch('/jobs')).rejects.toThrow(
      API_ERROR_MESSAGES.noInternet,
    );

    // Release URL validator rejects debug http/loopback URLs
    expect(validateApiBaseUrl('http://10.0.2.2:4000/api/v1', false).valid).toBe(
      false,
    );
    expect(validateApiBaseUrl(PRODUCTION_API_URL, false)).toEqual({
      valid: true,
      url: PRODUCTION_API_URL,
    });

    // Connectivity diagnostic verifies /health JSON payload accurately
    (globalThis as any).fetch = jest.fn().mockResolvedValueOnce({
      ok: true,
      status: 200,
      json: async () => ({ success: true, data: { status: 'ok' } }),
    });
    const okDiag = await checkServerConnectivity(PRODUCTION_API_URL);
    expect(okDiag.ok).toBe(true);
    expect(okDiag.kind).toBe('CONNECTED');

    (globalThis as any).fetch = jest.fn().mockResolvedValueOnce({
      ok: false,
      status: 404,
      json: async () => ({ success: false }),
    });
    const downDiag = await checkServerConnectivity(PRODUCTION_API_URL);
    expect(downDiag.ok).toBe(false);
    expect(downDiag.kind).toBe('SERVER_UNAVAILABLE');
  });

  test('rate limit is distinct from offline or invalid credentials and is not retried', async () => {
    const fetchMock = jest.fn().mockResolvedValue({
      ok: false, status: 429, json: async () => { throw new SyntaxError('HTML'); },
    });
    (globalThis as any).fetch = fetchMock;
    const diagnostic = await checkServerConnectivity(PRODUCTION_API_URL);
    expect(diagnostic).toMatchObject({ ok: false, kind: 'RATE_LIMITED', statusCode: 429 });
    await expect(mobileApiFetch('/auth/technician/login', { method: 'POST' }))
      .rejects.toMatchObject({ statusCode: 429, errorKind: 'RATE_LIMITED' });
    expect(fetchMock).toHaveBeenCalledTimes(2);
  });

  test('forgot password handles Worker 404 honestly and registration rejects duplicate 409', async () => {
    (globalThis as any).fetch = jest.fn().mockResolvedValueOnce({
      ok: false,
      status: 404,
      json: async () => ({ success: false, message: 'Not Found' }),
    });

    const resetRes = await requestTechnicianPasswordReset('9876543210');
    expect(resetRes.supported).toBe(false);
    expect(resetRes.message).toContain('404');

    (globalThis as any).fetch = jest.fn().mockResolvedValueOnce({
      ok: false,
      status: 409,
      json: async () => ({
        success: false,
        message: 'Mobile number or email is already registered or pending approval',
      }),
    });

    await expect(
      submitTechnicianRegistrationRequest({
        firstName: 'Sravan',
        lastName: 'Kumar',
        fullName: 'Sravan Kumar',
        mobile: '9876543210',
        email: 'sravan@example.com',
        address: 'Hyderabad, Telangana',
        experienceYears: 3,
        skills: ['Lifts & Elevators'],
        preferredDepartment: 'Lifts & Elevators',
        consentAccepted: true,
      }),
    ).rejects.toThrow('already registered');
  });
});

describe('LiquidAuthScreen UI, responsiveness, transitions, and navigation', () => {
  beforeEach(async () => {
    mockSecureMap.clear();
    await clearAuthTokens();
    await offlineDb.clearAll();
    jest.restoreAllMocks();
    (NetInfo.fetch as jest.Mock).mockResolvedValue({
      isConnected: true,
      isInternetReachable: true,
    });
    jest
      .spyOn(AccessibilityInfo, 'isReduceMotionEnabled')
      .mockResolvedValue(true);
    jest
      .spyOn(AccessibilityInfo, 'addEventListener')
      .mockReturnValue({ remove: jest.fn() } as any);
  });

  test.each([320, 360, 393, 430, 820])(
    'renders cleanly across responsive breakpoint %ipx',
    async (width) => {
      jest.spyOn(Dimensions, 'get').mockReturnValue({
        width,
        height: width >= 768 ? 1180 : 844,
        scale: 2,
        fontScale: 1,
      });

      let tree!: ReactTestRenderer.ReactTestRenderer;
      await ReactTestRenderer.act(async () => {
        tree = ReactTestRenderer.create(
          <TechnicianAuthProvider>
            <LiquidAuthScreen />
          </TechnicianAuthProvider>,
        );
        activeTrees.push(tree);
      });

      const txt = collectText(tree.root);
      expect(txt).toContain('LCW Technician');
      expect(txt).not.toContain('Your work. Your service. One platform.');
      expect(txt).toContain('Sign In');
    },
  );

  test('switches between Login, Create Account, and Forgot Password, renders +91 and First/Last name fields, and toggles password visibility', async () => {
    (globalThis as any).fetch = jest.fn().mockResolvedValue({
      ok: true,
      status: 200,
      json: async () => ({ success: true, data: { status: 'ok' } }),
    });
    let tree!: ReactTestRenderer.ReactTestRenderer;
    await ReactTestRenderer.act(async () => {
      tree = ReactTestRenderer.create(
        <TechnicianAuthProvider>
          <LiquidAuthScreen />
        </TechnicianAuthProvider>,
      );
      activeTrees.push(tree);
      await Promise.resolve();
    });

    expect(collectText(tree.root)).toContain('🇮🇳 +91');

    // Step one validates locally; PIN is only displayed after a valid mobile.
    expect(tree.root.findAllByType(TextInput).find(i => i.props.accessibilityLabel === '6-digit PIN')).toBeUndefined();
    await ReactTestRenderer.act(async () => {
      findButtonByText(tree.root,'Continue').props.onPress();
    });
    expect(tree.root.findAllByType(TextInput).find(i => i.props.accessibilityLabel === '6-digit PIN')).toBeUndefined();
    await ReactTestRenderer.act(async () => {
      tree.root.findAllByType(TextInput).find(i => i.props.accessibilityLabel === 'Registered Mobile Number')!.props.onChangeText('9876543210');
    });
    await ReactTestRenderer.act(async () => {findButtonByText(tree.root,'Continue').props.onPress();});
    // Toggle password visibility on Login
    const inputsBefore = tree.root.findAllByType(TextInput);
    const pwdBefore = inputsBefore.find(
      (i) => i.props.accessibilityLabel === '6-digit PIN',
    );
    expect(pwdBefore?.props.secureTextEntry).toBe(true);
    expect(pwdBefore?.props.keyboardType).toBe('number-pad');
    expect(pwdBefore?.props.maxLength).toBe(6);

    const showBtn = findButtonByText(tree.root, 'Show');
    await ReactTestRenderer.act(async () => {
      showBtn.props.onPress();
    });

    const pwdAfter = tree.root
      .findAllByType(TextInput)
      .find((i) => i.props.accessibilityLabel === '6-digit PIN');
    expect(pwdAfter?.props.secureTextEntry).toBe(false);

    // Switch to Create Account
    const createAccountBtn = findButtonByText(
      tree.root,
      'Request access',
    );
    await ReactTestRenderer.act(async () => {
      createAccountBtn.props.onPress();
    });

    let allText = collectText(tree.root);
    expect(allText).not.toContain('Hello, Technician!');
    expect(allText).toContain('New Request');
    expect(allText).toContain('Reset / Activate PIN');
    expect(allText).not.toContain('Create 6-digit PIN');
    expect(allText).toContain('First Name *');
    expect(allText).toContain('Last Name *');
    expect(allText).toContain('Emergency Mobile (Optional)');
    expect(allText).not.toContain('Employee ID (Optional)');
    const enter = (label:string, value:string) => tree.root.findAllByType(TextInput).find(i=>i.props.accessibilityLabel===label)!.props.onChangeText(value);
    await ReactTestRenderer.act(async () => {
      enter('First Name','Sample'); enter('Last Name','Technician'); enter('Email Address','sample@example.test'); enter('Mobile Number','9876543210');
    });
    await ReactTestRenderer.act(async () => {findButtonByText(tree.root,'Continue registration').props.onPress();});
    allText=collectText(tree.root);
    expect(tree.root.findAllByType(TextInput).find((input) => input.props.accessibilityLabel === 'Years of experience')?.props.value).toBe('');
    expect(allText).toContain('Lifts & Elevators');
    expect(allText).toContain('CCTV & Security');
    expect(allText).toContain('Electrical Services');
    await ReactTestRenderer.act(async () => {
      enter('City or Residential Address','Sample city'); enter('Years of experience','2'); findButtonByText(tree.root,'Lifts & Elevators').props.onPress();
    });
    await ReactTestRenderer.act(async () => {findButtonByText(tree.root,'Continue registration').props.onPress();});
    allText=collectText(tree.root);
    expect(allText).toContain('Profile photo');
    expect(allText).toContain('ID front');
    expect(allText).toContain('ID back');
    await ReactTestRenderer.act(async () => {findButtonByText(tree.root,'Continue registration').props.onPress();});
    expect(collectText(tree.root)).toContain('Select your profile photo and both identity photos.');
    const galleryButtons=tree.root.findAllByType(TouchableOpacity).filter(b=>collectText(b).includes('Gallery'));
    expect(galleryButtons).toHaveLength(3);
    for(const gallery of galleryButtons) {await ReactTestRenderer.act(async()=>{await gallery.props.onPress();});}
    await ReactTestRenderer.act(async () => {findButtonByText(tree.root,'Continue registration').props.onPress();});
    expect(collectText(tree.root)).toContain('Create 6-digit PIN');
    expect(collectText(tree.root)).toContain('Confirm PIN');

    // Switch to Activate Invite sub-tab
    const inviteTab = findButtonByText(tree.root, 'Reset / Activate PIN');
    await ReactTestRenderer.act(async () => {
      inviteTab.props.onPress();
    });
    allText = collectText(tree.root);
    expect(allText).toContain('Invitation Setup Token');
    expect(allText).toContain('Activate Account');
    expect(allText).toContain('Create six-digit PIN');
    expect(allText).toContain('Confirm PIN');

    // Switch back to Sign In
    const backSignIn = findButtonByText(
      tree.root,
      'Back to Sign In',
    );
    await ReactTestRenderer.act(async () => {
      backSignIn.props.onPress();
    });
    expect(collectText(tree.root)).toContain('Sign In');
    await ReactTestRenderer.act(async () => {
      findButtonByText(tree.root, 'Forgot PIN?').props.onPress();
    });
    expect(collectText(tree.root)).toContain('Ask LCW to reset your PIN.');
    await ReactTestRenderer.act(async () => {
      findButtonByText(tree.root, 'Reset / Activate PIN').props.onPress();
    });
    expect(collectText(tree.root)).toContain('Invitation Setup Token');
    expect(globalThis.fetch).not.toHaveBeenCalled();
  });

  test('opening and switching authentication screens does not call the API; only explicit connection check does', async () => {
    const fetchMock = jest.fn().mockResolvedValue({
      ok: false, status: 429, json: async () => { throw new SyntaxError('HTML'); },
    });
    (globalThis as any).fetch = fetchMock;
    let tree!: ReactTestRenderer.ReactTestRenderer;
    await ReactTestRenderer.act(async () => {
      tree = ReactTestRenderer.create(<TechnicianAuthProvider><LiquidAuthScreen /></TechnicianAuthProvider>);
      activeTrees.push(tree);
    });
    expect(fetchMock).not.toHaveBeenCalled();
    await ReactTestRenderer.act(async () => {
      findButtonByText(tree.root, 'Request access').props.onPress();
    });
    expect(fetchMock).not.toHaveBeenCalled();
    await ReactTestRenderer.act(async () => {
      const check = tree.root.findAllByType(TouchableOpacity)
        .find((button) => button.props.accessibilityLabel === 'Check Server Connection')!;
      await check.props.onPress();
    });
    expect(fetchMock).toHaveBeenCalledTimes(1);
    expect(fetchMock.mock.calls[0][0]).toMatch(/\/health$/);
    expect(collectText(tree.root)).toContain('Server limit reached. Try again later (429).');
  });

  test('shows invalid credentials and suspended account errors, and navigates to Dashboard on verified login', async () => {
    (globalThis as any).fetch = jest
      .fn()
      .mockResolvedValueOnce({
        ok: false,
        status: 401,
        json: async () => ({ success: false, message: 'Invalid credentials' }),
      })
      .mockResolvedValueOnce({
        ok: false,
        status: 403,
        json: async () => ({
          success: false,
          message: 'Account is inactive or suspended',
        }),
      });

    let tree!: ReactTestRenderer.ReactTestRenderer;
    await ReactTestRenderer.act(async () => {
      tree = ReactTestRenderer.create(<App />);
      activeTrees.push(tree);
      await Promise.resolve();
      await Promise.resolve();
    });

    mockSecureMap.set('lcw_device_pin:' + await getMobileApiBaseUrl() + ':9876543210','test-device-secret-32-characters-long');
    const idInput = tree.root
      .findAllByType(TextInput)
      .find((i) =>
        String(i.props.accessibilityLabel || '').includes('Registered Mobile'),
      )!;
    await ReactTestRenderer.act(async () => {idInput.props.onChangeText('9876543210');});
    await ReactTestRenderer.act(async () => {findButtonByText(tree.root,'Continue').props.onPress();});
    const pwdInput = tree.root.findAllByType(TextInput).find(i => i.props.accessibilityLabel === '6-digit PIN')!;
    await ReactTestRenderer.act(async () => {pwdInput.props.onChangeText('123abc456');});

    const signInBtn = tree.root
      .findAllByType(TouchableOpacity)
      .find((b) => b.props.accessibilityLabel === 'Sign In')!;

    await ReactTestRenderer.act(async () => {
      await signInBtn.props.onPress();
    });

    expect(collectText(tree.root)).toContain(
      'Invalid credentials. Please try again.',
    );

    await ReactTestRenderer.act(async () => {
      await signInBtn.props.onPress();
    });
    expect(collectText(tree.root)).toContain(
      'Your account is currently suspended. Contact LCW support.',
    );

    // Now simulate successful verified login + /auth/me + sync
    (globalThis as any).fetch = jest.fn(async (url: string) => {
      if (url.endsWith('/auth/technician/login')) {
        return {
          ok: true,
          status: 201,
          json: async () => ({
            success: true,
            data: {
              accessToken: 'valid-jwt-access',
              refreshToken: 'valid-jwt-refresh',
              technician: {
                id: 'tech-1',
                technicianCode: 'LCW-TECH-001',
                firstName: 'Sravan',
                lastName: 'Kumar',
                mobile: '9876543210',
                email: 'sravan@liftcraftworks.in',
                verificationStatus: 'VERIFIED',
                isActive: true,
              },
            },
          }),
        };
      }
      if (url.endsWith('/auth/me')) {
        return {
          ok: true,
          status: 200,
          json: async () => ({
            success: true,
            data: { userId: 'u1', userType: 'TECHNICIAN', role: 'TECHNICIAN' },
          }),
        };
      }
      return {
        ok: true,
        status: 200,
        json: async () => ({ success: true, data: { items: [] } }),
      };
    });

    await ReactTestRenderer.act(async () => {
      pwdInput.props.onChangeText('638407');
    });
    await ReactTestRenderer.act(async () => {
      await signInBtn.props.onPress();
    });

    const dashboardText = collectText(tree.root);
    expect(dashboardText).toContain('LCW-TECH-001');
    expect(dashboardText).toContain('My Jobs');
  });

  test('resolves staging, production, and development API configs strictly without unsafe fallback', async () => {
    const origDev = (globalThis as any).__DEV__;
    const origNative = NativeModules.LcwAppConfig;

    try {
      // 1) Pure resolveAppBuildConfig checks
      expect(resolveAppBuildConfig({ environment: 'staging', apiBaseUrl: STAGING_API_URL, allowEndpointOverride: true }, false)).toEqual({
        environment: 'staging',
        defaultApiBaseUrl: STAGING_API_URL,
        allowEndpointOverride: true,
      });
      // Staging never falls back to localhost or production even if native url is bad
      expect(resolveAppBuildConfig({ environment: 'staging', apiBaseUrl: PRODUCTION_API_URL }, false).defaultApiBaseUrl).toBe(STAGING_API_URL);
      expect(resolveAppBuildConfig({ environment: 'staging', apiBaseUrl: 'http://localhost:4000/api/v1' }, true).defaultApiBaseUrl).toBe(STAGING_API_URL);

      expect(resolveAppBuildConfig({ environment: 'production', apiBaseUrl: PRODUCTION_API_URL, allowEndpointOverride: false }, false)).toEqual({
        environment: 'production',
        defaultApiBaseUrl: PRODUCTION_API_URL,
        allowEndpointOverride: false,
      });
      expect(resolveAppBuildConfig(undefined, true)).toEqual({
        environment: 'development',
        defaultApiBaseUrl: DEV_LOOPBACK_API_URL,
        allowEndpointOverride: true,
      });

      // 2) Staging runtime ignores stale localhost/production overrides and routes all API calls to STAGING_API_URL
      (globalThis as any).__DEV__ = false;
      NativeModules.LcwAppConfig = {
        environment: 'staging',
        apiBaseUrl: STAGING_API_URL,
        allowEndpointOverride: true,
      };
      expect(getAppEnvironment()).toBe('staging');
      expect(getDefaultMobileApiBaseUrl()).toBe(STAGING_API_URL);
      expect(canEditApiEndpoint()).toBe(true);

      mockSecureMap.set('lcw_tech_api_url', PRODUCTION_API_URL);
      expect(await getMobileApiBaseUrl()).toBe(STAGING_API_URL);
      mockSecureMap.set('lcw_tech_api_url', 'http://10.0.2.2:4000/api/v1');
      expect(await getMobileApiBaseUrl()).toBe(STAGING_API_URL);

      await expect(setMobileApiBaseUrl(PRODUCTION_API_URL)).rejects.toThrow(API_ERROR_MESSAGES.invalidConfig);
      await expect(setMobileApiBaseUrl('http://localhost:4000/api/v1')).rejects.toThrow(API_ERROR_MESSAGES.invalidConfig);

      await saveAuthTokens('staging-access', 'staging-refresh', true);
      const calledUrls: string[] = [];
      (globalThis as any).fetch = jest.fn(async (url: string) => {
        calledUrls.push(url);
        if (url.endsWith('/auth/refresh')) {
          return {
            ok: true,
            status: 201,
            json: async () => ({
              success: true,
              data: { accessToken: 'staging-access-2', refreshToken: 'staging-refresh-2' },
            }),
          };
        }
        if (url.endsWith('/mobile/jobs') && calledUrls.filter((u) => u.endsWith('/mobile/jobs')).length === 1) {
          return { ok: false, status: 401, json: async () => ({ success: false, message: 'Expired' }) };
        }
        return { ok: true, status: 200, json: async () => ({ success: true, data: { ok: true } }) };
      });

      await mobileApiFetch('/auth/technician/login', { method: 'POST', body: '{}' });
      await mobileApiFetch('/auth/me');
      await mobileApiFetch('/mobile/jobs'); // triggers /auth/refresh + retry
      await mobileApiFetch('/employees/attendance');

      expect(calledUrls).toEqual([
        `${STAGING_API_URL}/auth/technician/login`,
        `${STAGING_API_URL}/auth/me`,
        `${STAGING_API_URL}/mobile/jobs`,
        `${STAGING_API_URL}/auth/refresh`,
        `${STAGING_API_URL}/mobile/jobs`,
        `${STAGING_API_URL}/employees/attendance`,
      ]);

      // 3) Production release locks to PRODUCTION_API_URL and hides endpoint editing in UI
      NativeModules.LcwAppConfig = {
        environment: 'production',
        apiBaseUrl: PRODUCTION_API_URL,
        allowEndpointOverride: false,
      };
      mockSecureMap.set('lcw_tech_api_url', STAGING_API_URL);
      expect(getAppEnvironment()).toBe('production');
      expect(canEditApiEndpoint()).toBe(false);
      expect(await getMobileApiBaseUrl()).toBe(PRODUCTION_API_URL);
      await expect(setMobileApiBaseUrl(STAGING_API_URL)).rejects.toThrow(API_ERROR_MESSAGES.invalidConfig);

      let profileTree!: ReactTestRenderer.ReactTestRenderer;
      await ReactTestRenderer.act(async () => {
        profileTree = ReactTestRenderer.create(
          <TechnicianAuthProvider>
            <ProfileScreen />
          </TechnicianAuthProvider>,
        );
        activeTrees.push(profileTree);
        await Promise.resolve();
      });
      const profileText = collectText(profileTree.root);
      expect(profileText).toContain(`Production API: ${PRODUCTION_API_URL}`);
      expect(profileText).not.toContain('Use Staging API');
    } finally {
      (globalThis as any).__DEV__ = origDev;
      NativeModules.LcwAppConfig = origNative;
    }
  });
});


