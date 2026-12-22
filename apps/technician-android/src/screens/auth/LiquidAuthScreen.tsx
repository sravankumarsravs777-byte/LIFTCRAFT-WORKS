import React, { useCallback, useEffect, useRef, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { isValidOptionalEmail } from '@lcw/shared';
import {
  AccessibilityInfo,
  ActivityIndicator,
  Animated,
  BackHandler,
  Easing,
  KeyboardAvoidingView,
  Linking,
  Platform,
  ScrollView,
  StyleSheet,
  Text,
  TextInput,
  TouchableOpacity,
  View,
} from 'react-native';
import { LanguageCompactStrip } from '../../components/LanguageSelector';
import {
  AuthPanelMode,
  LiquidAuthPanel,
} from '../../components/LiquidAuthPanel';
import { colors, useLcwResponsiveLayout } from '../../components/LcwUi';
import {
  canEditApiEndpoint,
  checkServerConnectivity,
  ConnectivityDiagnosticResult,
  getAppEnvironment,
  getDefaultMobileApiBaseUrl,
  getMobileApiBaseUrl,
  getSavedLoginPreference,
  PRODUCTION_API_URL,
  setMobileApiBaseUrl,
  STAGING_API_URL,
} from '../../services/api-client';
import { useTechnicianAuth } from '../../services/auth-context';
import { secureStorage } from '../../services/secure-storage';
import { activateDevicePin, saveRegistrationDevicePin } from '../../services/device-pin';
import { pickFromGallery, pickFromCamera, type PickedImageFile } from '../../services/media';
import {
  extractSetupToken,
  correctRegistrationPhotos,
  checkTechnicianRegistrationStatus,
  formatTechnicianAccountStatusMessage,
  normalizeTypedMobileInput,
  parseLoginIdentifier,
  submitTechnicianRegistrationRequest,
  TechnicianRegistrationRequestRecord,
  validateAccessRequestInput,
} from '../../services/auth-flow';

type RegisterTab = 'request' | 'invite';

const PRIVACY_POLICY_URL = 'https://liftcraftworks.in/privacy-policy';

const DEPARTMENTS = [
  'Lifts & Elevators',
  'CCTV & Security',
  'Electrical Services',
];

function IndianMobileField({
  label,
  value,
  onChangeText,
  placeholder,
  error,
  helperText,
  accessibilityLabel,
  accessibilityHint,
}: {
  label: string;
  value: string;
  onChangeText: (text: string) => void;
  placeholder: string;
  error?: string | null;
  helperText?: string;
  accessibilityLabel: string;
  accessibilityHint?: string;
}) {
  return (
    <View style={styles.fieldGroup}>
      <Text style={styles.fieldLabel}>{label}</Text>
      <View
        style={[
          styles.mobileInputRow,
          error ? styles.inputErrorBorder : null,
        ]}
      >
        <View style={styles.countryPrefixBadge}>
          <Text style={styles.countryPrefixText}>🇮🇳 +91</Text>
        </View>
        <View style={styles.countryDivider} />
        <TextInput
          value={value}
          onChangeText={onChangeText}
          keyboardType="phone-pad"
          maxLength={10}
          placeholder={placeholder}
          placeholderTextColor="#64748B"
          autoCapitalize="none"
          autoCorrect={false}
          accessibilityLabel={accessibilityLabel}
          accessibilityHint={accessibilityHint}
          style={styles.mobileInput}
        />
      </View>
      {error ? (
        <Text style={styles.inlineFieldError}>{error}</Text>
      ) : helperText ? (
        <Text style={styles.helperCaption}>{helperText}</Text>
      ) : null}
    </View>
  );
}

function PasswordField({
  label,
  value,
  onChangeText,
  placeholder,
  visible,
  onToggleVisible,
  textContentType = 'password',
  pinMode = false,
  accessibilityHint,
}: {
  label: string;
  value: string;
  onChangeText: (text: string) => void;
  placeholder: string;
  visible: boolean;
  onToggleVisible: () => void;
  textContentType?: 'password' | 'newPassword';
  pinMode?: boolean;
  accessibilityHint?: string;
}) {
  return (
    <View style={styles.fieldGroup}>
      <Text style={styles.fieldLabel}>{label}</Text>
      <View style={styles.passwordInputRow}>
        <TextInput
          value={value}
          onChangeText={onChangeText}
          placeholder={placeholder}
          placeholderTextColor="#64748B"
          secureTextEntry={!visible}
          keyboardType={pinMode ? 'number-pad' : 'default'}
          maxLength={pinMode ? 6 : 128}
          autoCapitalize="none"
          autoCorrect={false}
          textContentType={textContentType}
          accessibilityLabel={label}
          accessibilityHint={accessibilityHint}
          style={styles.passwordInput}
        />
        <TouchableOpacity
          onPress={onToggleVisible}
          accessibilityRole="button"
          accessibilityLabel={visible ? `Hide ${label}` : `Show ${label}`}
          style={styles.eyeButton}
        >
          <Text style={styles.eyeButtonText}>{visible ? 'Hide' : 'Show'}</Text>
        </TouchableOpacity>
      </View>
    </View>
  );
}

export function LiquidAuthScreen({
  initialMode = 'login',
}: {
  initialMode?: AuthPanelMode;
}) {
  const { t } = useTranslation();
  const { login, sessionNotice, clearSessionNotice } = useTechnicianAuth();
  const { width, isTablet, isLandscape, safeInsets } = useLcwResponsiveLayout();
  const isTabletSplit = isTablet && (width >= 768 || isLandscape);
  const isCompactPhone = width < 360;
  const appEnvironment = getAppEnvironment();
  const canConfigureServer = canEditApiEndpoint();
  const defaultApiUrl = getDefaultMobileApiBaseUrl();

  const [mode, setMode] = useState<AuthPanelMode>(initialMode);
  const [reduceMotion, setReduceMotion] = useState(false);

  // Form transition animation
  const formFade = useRef(new Animated.Value(1)).current;
  const formSlide = useRef(new Animated.Value(0)).current;
  const scrollRef = useRef<React.ComponentRef<typeof ScrollView>>(null);

  // Login form state
  const [identifier, setIdentifier] = useState('');
  const [loginStep, setLoginStep] = useState<1 | 2>(1);
  const [registrationStep, setRegistrationStep] = useState(1);
  const [loginMobileError, setLoginMobileError] = useState<string | null>(null);
  const [loginPassword, setLoginPassword] = useState('');
  const [showLoginPassword, setShowLoginPassword] = useState(false);
  const [rememberMe, setRememberMe] = useState(true);
  const [loginLoading, setLoginLoading] = useState(false);
  const [loginError, setLoginError] = useState<string | null>(null);
  const [loginSuccess, setLoginSuccess] = useState<string | null>(null);

  // Connectivity & dev-only server settings state
  const [connectivityStatus, setConnectivityStatus] =
    useState<ConnectivityDiagnosticResult | null>(null);
  const [checkingConnectivity, setCheckingConnectivity] = useState(false);
  const checkingConnectivityRef = useRef(false);
  const [showServerConfig, setShowServerConfig] = useState(false);
  const [apiUrl, setApiUrl] = useState(defaultApiUrl);
  const [serverSaved, setServerSaved] = useState(false);

  // Create Account — Access Request vs Invitation Activation
  const [registerTab, setRegisterTab] = useState<RegisterTab>('request');
  const [identityType, setIdentityType] = useState('AADHAAR');
  const [registrationPhotos, setRegistrationPhotos] = useState<Partial<Record<'PROFILE_PHOTO'|'IDENTITY_FRONT'|'IDENTITY_BACK', PickedImageFile>>>({});
  const [claimToken, setClaimToken] = useState<string | undefined>();
  const [firstName, setFirstName] = useState('');
  const [lastName, setLastName] = useState('');
  const [firstNameError, setFirstNameError] = useState<string | null>(null);
  const [lastNameError, setLastNameError] = useState<string | null>(null);
  const [regPin, setRegPin] = useState('');
  const [regConfirmPin, setRegConfirmPin] = useState('');
  const [showRegPin, setShowRegPin] = useState(false);
  const [showRegConfirmPin, setShowRegConfirmPin] = useState(false);
  const [regEmail, setRegEmail] = useState('');
  const [emailError, setEmailError] = useState<string | null>(null);
  const [regMobile, setRegMobile] = useState('');
  const [regMobileError, setRegMobileError] = useState<string | null>(null);
  const [emergencyContact, setEmergencyContact] = useState('');
  const [emergencyError, setEmergencyError] = useState<string | null>(null);
  const [address, setAddress] = useState('');
  const [experienceYears, setExperienceYears] = useState('');
  const [experienceError, setExperienceError] = useState<string | null>(null);
  const [preferredDepartment, setPreferredDepartment] = useState('');
  const [termsAccepted, setTermsAccepted] = useState(false);
  const [showPolicyNote, setShowPolicyNote] = useState(false);
  const [regLoading, setRegLoading] = useState(false);
  const [regError, setRegError] = useState<string | null>(null);
  const [submittedRequest, setSubmittedRequest] =
    useState<TechnicianRegistrationRequestRecord | null>(null);
  useEffect(() => { if (secureStorage.isDeviceBacked?.()) void getMobileApiBaseUrl().then(url => secureStorage.getItem('lcw_registration:' + url)).then(raw => { if (raw) { const saved = JSON.parse(raw); setSubmittedRequest(saved.request); setClaimToken(saved.claimToken); } }).catch(() => {}); }, []);
  async function persistRegistration(request: TechnicianRegistrationRequestRecord, token?: string) { if (token && secureStorage.isDeviceBacked?.()) await secureStorage.setItem('lcw_registration:' + await getMobileApiBaseUrl(), JSON.stringify({ request, claimToken: token })).catch(() => {}); }
  const [duplicateNotice, setDuplicateNotice] = useState(false);
  const [statusLoading, setStatusLoading] = useState(false);

  // Invite Activation fields
  const [inviteToken, setInviteToken] = useState('');
  const [invitePassword, setInvitePassword] = useState('');
  const [inviteConfirmPassword, setInviteConfirmPassword] = useState('');
  const [showInvitePassword, setShowInvitePassword] = useState(false);
  const [showInviteConfirm, setShowInviteConfirm] = useState(false);
  const [inviteTermsAccepted, setInviteTermsAccepted] = useState(false);

  const runConnectivityCheck = useCallback(async (overrideUrl?: string) => {
    if (checkingConnectivityRef.current) return;
    checkingConnectivityRef.current = true;
    setCheckingConnectivity(true);
    try {
      const result = await checkServerConnectivity(overrideUrl);
      setConnectivityStatus(result);
    } finally {
      checkingConnectivityRef.current = false;
      setCheckingConnectivity(false);
    }
  }, []);

  useEffect(() => {
    getMobileApiBaseUrl().then(setApiUrl).catch(() => {});
    getSavedLoginPreference()
      .then((pref) => {
        setRememberMe(pref.rememberMe);
        if (pref.identifier) {
          setIdentifier(normalizeTypedMobileInput(pref.identifier).slice(0, 10));
        }
      })
      .catch(() => {});
    // Health diagnostics are only requested by an explicit user action.
  }, []);

  useEffect(() => {
    let active = true;
    AccessibilityInfo.isReduceMotionEnabled()
      .then((enabled) => {
        if (active) setReduceMotion(Boolean(enabled));
      })
      .catch(() => {});
    const sub = AccessibilityInfo.addEventListener(
      'reduceMotionChanged',
      (enabled) => setReduceMotion(Boolean(enabled)),
    );
    return () => {
      active = false;
      sub?.remove?.();
    };
  }, []);

  const switchMode = useCallback(
    (nextMode: AuthPanelMode) => {
      if (nextMode === mode) return;
      clearSessionNotice();
      setLoginError(null);
      setRegError(null);
      setMode(nextMode);
      setLoginStep(1);
      setLoginPassword('');
      setShowLoginPassword(false);
      scrollRef.current?.scrollTo({ y: 0, animated: !reduceMotion });

      if (reduceMotion) {
        formFade.setValue(1);
        formSlide.setValue(0);
        return;
      }

      formFade.setValue(0.2);
      formSlide.setValue(nextMode === 'login' ? -18 : 18);
      Animated.parallel([
        Animated.timing(formFade, {
          toValue: 1,
          duration: 260,
          easing: Easing.out(Easing.cubic),
          useNativeDriver: true,
        }),
        Animated.timing(formSlide, {
          toValue: 0,
          duration: 280,
          easing: Easing.out(Easing.cubic),
          useNativeDriver: true,
        }),
      ]).start();
    },
    [clearSessionNotice, formFade, formSlide, mode, reduceMotion],
  );

  // Android hardware back returns from Create Account / Recovery to Sign In
  useEffect(() => {
    const sub = BackHandler.addEventListener('hardwareBackPress', () => {
      if (mode === 'login' && loginStep === 2) { setLoginStep(1); setLoginPassword(''); setShowLoginPassword(false); return true; }
      if (mode === 'register' && registerTab === 'request' && !submittedRequest && registrationStep > 1) { setRegistrationStep(step => step - 1); setRegError(null); return true; }
      if (mode !== 'login') {
        switchMode('login');
        return true;
      }
      return false;
    });
    return () => sub.remove();
  }, [mode, switchMode, loginStep, registerTab, submittedRequest, registrationStep]);

  async function applyServerUrl(targetUrl: string) {
    if (!canConfigureServer) return;
    const clean = targetUrl.trim().replace(/\/+$/, '');
    if (!clean) return;
    try {
      await setMobileApiBaseUrl(clean);
      setApiUrl(clean);
      setServerSaved(true);
      setTimeout(() => setServerSaved(false), 2000);
      setConnectivityStatus(null);
    } catch (err) {
      setLoginError(
        err instanceof Error ? err.message : 'App configuration error. Contact LCW support.',
      );
    }
  }

  function handleMobileTextChange(
    raw: string,
    setVal: (v: string) => void,
    setFieldErr: (e: string | null) => void,
    isOptional = false,
  ) {
    const candidate = normalizeTypedMobileInput(raw);
    if (!candidate) {
      setVal('');
      setFieldErr(null);
      return;
    }

    let nextError: string | null = null;
    if (/[A-Za-z]/.test(candidate) || /[^0-9]/.test(candidate)) {
      nextError = 'Digits only (letters and special characters are not allowed).';
    } else if (candidate.length > 10) {
      nextError = 'Mobile number must be exactly 10 digits.';
    }

    const digitsOnly = candidate.replace(/[^0-9]/g, '').slice(0, 10);
    if (!nextError && digitsOnly.length > 0 && !/^[6-9]/.test(digitsOnly)) {
      nextError = 'Indian mobile number must begin with 6, 7, 8, or 9.';
    } else if (!nextError && digitsOnly.length === 10 && !/^[6-9]\d{9}$/.test(digitsOnly)) {
      nextError = 'Enter a valid 10-digit Indian mobile number.';
    } else if (!nextError && isOptional && digitsOnly.length === 0) {
      nextError = null;
    }

    setVal(digitsOnly);
    setFieldErr(nextError);
  }

  function advanceLogin() {
    const check = parseLoginIdentifier(identifier);
    if (!check.valid) { setLoginMobileError(check.message); return; }
    setLoginMobileError(null); setLoginError(null); setLoginStep(2);
  }

  function advanceRegistration() {
    setRegError(null);
    if (registrationStep === 1 && (!firstName.trim() || !lastName.trim() || !regEmail.trim() || !isValidOptionalEmail(regEmail.trim()) || !parseLoginIdentifier(regMobile).valid || (emergencyContact && !parseLoginIdentifier(emergencyContact).valid))) {
      setRegError('Enter your name, valid email and mobile number.'); return;
    }
    if (registrationStep === 2 && (address.trim().length < 5 || !preferredDepartment || !experienceYears.trim() || experienceError)) {
      setRegError('Enter address, department and experience.'); return;
    }
    if (registrationStep === 3 && (!registrationPhotos.PROFILE_PHOTO || !registrationPhotos.IDENTITY_FRONT || !registrationPhotos.IDENTITY_BACK)) {
      setRegError('Select your profile photo and both identity photos.'); return;
    }
    setRegistrationStep(step => Math.min(step + 1, 4));
    scrollRef.current?.scrollTo({ y: 0, animated: false });
  }

  async function handleLoginSubmit() {
    if (loginLoading) return;
    clearSessionNotice();
    setLoginError(null);
    setLoginSuccess(null);

    const idCheck = parseLoginIdentifier(identifier);
    if (!idCheck.valid) {
      setLoginMobileError(idCheck.message);
      setLoginError(idCheck.message);
      return;
    }
    setLoginMobileError(null);

    if (!/^\d{6}$/.test(loginPassword)) {
      setLoginError('Enter your six-digit PIN.');
      return;
    }

    setLoginLoading(true);
    try {
      await login(idCheck.normalized, loginPassword, { rememberMe, devicePin: true });
    } catch (err) {
      setLoginError(
        err instanceof Error ? err.message : 'Unable to sign in right now.',
      );
    } finally {
      setLoginLoading(false);
    }
  }

  function selectDepartment(dept: string) {
    setPreferredDepartment(dept);

  }

  async function chooseRegistrationPhoto(slot: 'PROFILE_PHOTO'|'IDENTITY_FRONT'|'IDENTITY_BACK', camera: boolean) {
    try { const file = await (camera ? pickFromCamera() : pickFromGallery()); if (file) setRegistrationPhotos(previous => ({ ...previous, [slot]: file })); }
    catch { setRegError('Unable to select photo. Try again.'); }
  }

  async function handleRequestAccountSubmit() {
    if (regLoading) return;
    setRegError(null);

    const validated = validateAccessRequestInput({
      firstName,
      lastName,
      email: regEmail,
      mobile: regMobile,
      emergencyContact,
      address,
      experienceYears,
      skills: preferredDepartment ? [preferredDepartment] : [],
      preferredDepartment,
      consentAccepted: termsAccepted,
    });

    if (!validated.valid) {
      if (!firstName.trim()) setFirstNameError('First Name is required.');
      if (!lastName.trim()) setLastNameError('Last Name is required.');
      if (!regEmail.trim() || !isValidOptionalEmail(regEmail.trim())) {
        setEmailError(t('auth.validation.invalidEmail'));
      }
      setRegError(validated.message);
      return;
    }

    if (!/^\d{6}$/.test(regPin) || regPin !== regConfirmPin) { setRegError('Enter matching six-digit PINs.'); return; }
    if (!secureStorage.isDeviceBacked()) { setRegError('Secure device storage is required.'); return; }
    const { PROFILE_PHOTO, IDENTITY_FRONT, IDENTITY_BACK } = registrationPhotos;
    if (!PROFILE_PHOTO || !IDENTITY_FRONT || !IDENTITY_BACK) { setRegError('Select your profile photo and both identity photos.'); return; }
    setRegLoading(true);
    try {
      const response = await submitTechnicianRegistrationRequest(
        { ...validated.payload, pin: regPin, confirmPin: regConfirmPin }, { identityType, PROFILE_PHOTO, IDENTITY_FRONT, IDENTITY_BACK },
      );
      setClaimToken(response.claimToken);
      setSubmittedRequest(response.request);
      await persistRegistration(response.request, response.claimToken);
      setRegistrationPhotos({});
      setRegPin(''); setRegConfirmPin(''); setRegistrationStep(1);
      if (response.deviceSecret) {
        await saveRegistrationDevicePin(response.request.mobile, response.deviceSecret);
      } else {
        setRegError('Registration received. Ask LCW for a PIN activation invitation.');
      }
      setDuplicateNotice(Boolean(response.duplicate));
    } catch (err) {
      setRegError(
        err instanceof Error
          ? err.message
          : 'Failed to submit technician registration request.',
      );
    } finally {
      setRegLoading(false);
    }
  }

  async function handleCorrection() {
    const id = submittedRequest?._id || submittedRequest?.id;
    if (!id || !claimToken || regLoading || !Object.keys(registrationPhotos).length) { setRegError('Select a corrected photo first.'); return; }
    setRegLoading(true); setRegError(null);
    try {
      const res = await correctRegistrationPhotos(id, claimToken, registrationPhotos);
      setSubmittedRequest(res.request); setRegistrationPhotos({}); await persistRegistration(res.request, claimToken);
    } catch (err) { setRegError(err instanceof Error ? err.message : 'Unable to submit correction'); }
    finally { setRegLoading(false); }
  }

  async function handleCheckApprovalStatus() {
    if (!submittedRequest || statusLoading) return;
    const reqId = submittedRequest._id || submittedRequest.id;
    if (!reqId) return;

    setStatusLoading(true);
    setRegError(null);
    try {
      const res = await checkTechnicianRegistrationStatus(
        reqId,
        submittedRequest.mobile,
        claimToken,
      );
      setSubmittedRequest(res.request);
      await persistRegistration(res.request, claimToken);
    } catch (err) {
      setRegError(
        err instanceof Error
          ? err.message
          : 'Could not refresh registration status.',
      );
    } finally {
      setStatusLoading(false);
    }
  }

  async function handleActivateInviteSubmit() {
    if (regLoading) return;
    setRegError(null);

    const token = extractSetupToken(inviteToken);
    if (token.length < 32 || !/^\d{6}$/.test(invitePassword) || invitePassword !== inviteConfirmPassword || !inviteTermsAccepted) {
      setRegError('Enter the invitation, matching six-digit PINs, and accept the terms.');
      return;
    }

    setRegLoading(true);
    try {
      const mobile = await activateDevicePin(token, invitePassword);
      setIdentifier(normalizeTypedMobileInput(mobile).slice(0, 10));
      setInvitePassword('');
      setInviteConfirmPassword('');
      setInviteToken('');
      switchMode('login');
      setLoginSuccess(
        'PIN activated on this phone. Sign in using your mobile number and PIN.',
      );
    } catch (err) {
      setRegError(
        err instanceof Error
          ? err.message
          : 'Unable to activate invitation token.',
      );
    } finally {
      setRegLoading(false);
    }
  }

  const activeBanner = sessionNotice || loginError;

  return (
    <View style={styles.root}>
      <KeyboardAvoidingView
        style={styles.root}
        behavior={Platform.OS === 'ios' ? 'padding' : 'height'}
      >
        <View
          style={[
            styles.responsiveFrame,
            isTabletSplit && styles.responsiveFrameTablet,
          ]}
        >
          {isTabletSplit && (
            <LiquidAuthPanel
              mode={mode}
              onSelectMode={switchMode}
              isTabletSplit
              isCompactPhone={false}
              topInset={safeInsets.top}
            />
          )}

          <ScrollView
            ref={scrollRef}
            style={styles.formScroll}
            contentContainerStyle={[
              styles.formScrollContent,
              isTabletSplit && styles.formScrollContentTablet,
              {
                paddingBottom: Math.max(24, safeInsets.bottom + 16),
              },
            ]}
            keyboardShouldPersistTaps="handled"
            showsVerticalScrollIndicator={false}
          >
            {!isTabletSplit && (
              <LiquidAuthPanel
                mode={mode}
                onSelectMode={switchMode}
                isTabletSplit={false}
                isCompactPhone={isCompactPhone}
                topInset={safeInsets.top}
              />
            )}

            <Animated.View
              style={[
                styles.formContainer,
                isCompactPhone && styles.formContainerCompact,
                isTabletSplit && styles.formContainerTablet,
                {
                  opacity: formFade,
                  transform: [{ translateY: formSlide }],
                },
              ]}
            >
              <View
                style={[
                  styles.card,
                  isCompactPhone && styles.cardCompact,
                ]}
              >
                <LanguageCompactStrip showHeading={false} />
                <View style={styles.connectionRow} accessibilityLiveRegion="polite">
                  {connectivityStatus && (
                    <Text style={[styles.connectionText, connectivityStatus.ok && styles.connectionOk]}>
                      {connectivityStatus.kind === 'RATE_LIMITED'
                        ? t('auth.connection.rateLimited')
                        : connectivityStatus.ok
                          ? t('auth.connection.connected')
                          : connectivityStatus.message}
                    </Text>
                  )}
                  <TouchableOpacity
                    onPress={() => runConnectivityCheck()}
                    disabled={checkingConnectivity}
                    accessibilityRole="button"
                    accessibilityLabel="Check Server Connection"
                    style={styles.connectionAction}
                  >
                    <Text style={styles.connectionActionText}>
                      {checkingConnectivity ? t('common.loading') : t('auth.connection.check')}
                    </Text>
                  </TouchableOpacity>
                </View>
                {/* ================= LOGIN FORM ================= */}
                {mode === 'login' && (
                  <View>

                    {loginSuccess && (
                      <View style={styles.successBox} accessibilityLiveRegion="polite">
                        <Text style={styles.successText}>{loginSuccess}</Text>
                      </View>
                    )}

                    {activeBanner && (
                      <View style={styles.errorBox} accessibilityLiveRegion="polite">
                        <Text style={styles.errorText}>{activeBanner}</Text>
                      </View>
                    )}

                    <Text style={styles.stepCaption}>{loginStep === 1 ? '1 of 2 · Mobile number' : '2 of 2 · Secure PIN'}</Text>
                    <View style={styles.stepTrack}><View style={[styles.stepFill, { flex: loginStep }]} /><View style={{ flex: 2 - loginStep }} /></View>
                    <Text style={styles.formTitle}>{loginStep === 1 ? 'Enter your mobile number' : 'Enter your secure PIN'}</Text>
                    <Text style={styles.formSubtitle}>{loginStep === 1 ? 'Use your registered number.' : '+91 ' + identifier}</Text>
                    {loginStep === 1 ? <>
                    <IndianMobileField
                      label={t('auth.login.identifierLabel')}
                      value={identifier}
                      onChangeText={(text) => {
                        handleMobileTextChange(text, setIdentifier, setLoginMobileError);
                        if (loginError) setLoginError(null);
                      }}
                      placeholder={t('auth.connection.mobilePlaceholder')}
                      error={loginMobileError}
                      accessibilityLabel="Registered Mobile Number"
                      accessibilityHint={t('auth.login.identifierHelper')}
                    />

                    <TouchableOpacity style={styles.primaryButton} accessibilityRole="button" accessibilityLabel="Continue" onPress={advanceLogin}><Text style={styles.primaryButtonText}>Continue</Text></TouchableOpacity>
                    <TouchableOpacity style={styles.bottomSwitchRow} onPress={() => switchMode('forgot')}><Text style={styles.inlineLinkText}>Forgot PIN?</Text></TouchableOpacity>
                    </> : <>
                    <TouchableOpacity style={styles.bottomSwitchRow} onPress={() => { setLoginStep(1); setLoginPassword(''); setShowLoginPassword(false); setLoginError(null); }}><Text style={styles.inlineLinkText}>Change mobile number</Text></TouchableOpacity>
                    <PasswordField
                      label="6-digit PIN"
                      pinMode
                      value={loginPassword}
                      onChangeText={(text) => {
                        setLoginPassword(text.replace(/\D/g, '').slice(0, 6));
                        if (loginError) setLoginError(null);
                      }}
                      placeholder="Enter PIN"
                      visible={showLoginPassword}
                      onToggleVisible={() => setShowLoginPassword((v) => !v)}
                      accessibilityHint="Enter six digits"
                    />

                    <View style={styles.loginMetaRow}>
                      <TouchableOpacity
                        onPress={() => setRememberMe((v) => !v)}
                        accessibilityRole="checkbox"
                        accessibilityState={{ checked: rememberMe }}
                        accessibilityLabel="Remember session securely"
                        style={styles.rememberRow}
                      >
                        <View
                          style={[
                            styles.checkboxBox,
                            rememberMe && styles.checkboxBoxChecked,
                          ]}
                        >
                          {rememberMe && <Text style={styles.checkboxTick}>✓</Text>}
                        </View>
                        <Text style={styles.rememberLabel}>
                          {t('auth.login.rememberMe')}
                        </Text>
                      </TouchableOpacity>

                      <TouchableOpacity
                        onPress={() => {
                          switchMode('forgot');
                        }}
                        accessibilityRole="button"
                        accessibilityLabel="Forgot PIN"
                        style={styles.inlineActionBtn}
                      >
                        <Text style={styles.inlineLinkText}>
                          Forgot PIN?
                        </Text>
                      </TouchableOpacity>
                    </View>

                    <TouchableOpacity
                      onPress={handleLoginSubmit}
                      disabled={loginLoading}
                      accessibilityRole="button"
                      accessibilityLabel="Sign In"
                      style={[
                        styles.primaryButton,
                        loginLoading && styles.buttonDisabled,
                      ]}
                    >
                      {loginLoading ? (
                        <ActivityIndicator color={colors.WHITE} />
                      ) : (
                        <Text style={styles.primaryButtonText}>
                          {t('auth.login.signIn')}
                        </Text>
                      )}
                    </TouchableOpacity>

                    </>}
                    <TouchableOpacity
                      onPress={() => switchMode('register')}
                      accessibilityRole="button"
                      accessibilityLabel="New to LCW? Create Account"
                      style={styles.bottomSwitchRow}
                    >
                      <Text style={styles.bottomBoldLink}>
                        {t('auth.login.newToLcw')}
                      </Text>
                    </TouchableOpacity>

                    {/* Collapsible API Endpoint Settings (Development/testing builds only) */}
                    {canConfigureServer && (
                      <>
                        <TouchableOpacity
                          onPress={() => setShowServerConfig((v) => !v)}
                          accessibilityRole="button"
                          style={styles.serverToggleBtn}
                        >
                          <Text style={styles.serverToggleText}>
                            {t('auth.login.serverEndpointToggle')}
                          </Text>
                        </TouchableOpacity>

                        {showServerConfig && (
                          <View style={styles.serverBox}>
                            <View style={styles.presetRow}>
                              {appEnvironment !== 'staging' && (
                                <TouchableOpacity
                                  onPress={() => applyServerUrl(PRODUCTION_API_URL)}
                                  style={styles.presetBtn}
                                >
                                  <Text style={styles.presetBtnText}>
                                    {t('auth.login.useProduction')}
                                  </Text>
                                </TouchableOpacity>
                              )}
                              <TouchableOpacity
                                onPress={() => applyServerUrl(STAGING_API_URL)}
                                style={styles.presetBtn}
                              >
                                <Text style={styles.presetBtnText}>
                                  {t('auth.login.useStaging')}
                                </Text>
                              </TouchableOpacity>
                            </View>
                            <TextInput
                              value={apiUrl}
                              onChangeText={setApiUrl}
                              autoCapitalize="none"
                              placeholder={defaultApiUrl}
                              placeholderTextColor="#64748B"
                              accessibilityLabel="API Base URL"
                              style={styles.input}
                            />
                            {serverSaved && (
                              <Text style={styles.savedCaption}>
                                {t('auth.login.apiSaved')}
                              </Text>
                            )}
                            <TouchableOpacity
                              onPress={() => applyServerUrl(apiUrl)}
                              style={styles.secondaryOutlineBtn}
                            >
                              <Text style={styles.secondaryOutlineText}>
                                {t('account.profile.saveApiBtn')}
                              </Text>
                            </TouchableOpacity>
                          </View>
                        )}
                      </>
                    )}
                  </View>
                )}

                {/* ================= CREATE ACCOUNT / ONBOARDING ================= */}
                {mode === 'register' && (
                  <View>

                    {/* Sub-mode Toggle: Request Account vs Activate Invite */}
                    <View
                      style={styles.subTabTrack}
                      accessibilityRole="tablist"
                    >
                      <TouchableOpacity
                        onPress={() => {
                          setRegisterTab('request');
                          setRegError(null);
                        }}
                        accessibilityRole="tab"
                        accessibilityState={{ selected: registerTab === 'request' }}
                        style={[
                          styles.subTabBtn,
                          registerTab === 'request' && styles.subTabBtnActive,
                        ]}
                      >
                        <Text
                          style={[
                            styles.subTabText,
                            registerTab === 'request' && styles.subTabTextActive,
                          ]}
                        >
                          {t('auth.register.requestTab')}
                        </Text>
                      </TouchableOpacity>

                      <TouchableOpacity
                        onPress={() => {
                          setRegisterTab('invite');
                          setRegError(null);
                        }}
                        accessibilityRole="tab"
                        accessibilityState={{ selected: registerTab === 'invite' }}
                        style={[
                          styles.subTabBtn,
                          registerTab === 'invite' && styles.subTabBtnActive,
                        ]}
                      >
                        <Text
                          style={[
                            styles.subTabText,
                            registerTab === 'invite' && styles.subTabTextActive,
                          ]}
                        >
                          Reset / Activate PIN
                        </Text>
                      </TouchableOpacity>
                    </View>

                    {regError && (
                      <View style={styles.errorBox} accessibilityLiveRegion="polite">
                        <Text style={styles.errorText}>{regError}</Text>
                      </View>
                    )}

                    {/* ---- TAB A: Authorized Access Request ---- */}
                    {registerTab === 'request' && (
                      <>
                        {submittedRequest ? (
                          <View style={styles.pendingCard}>
                            <View style={styles.pendingHeaderRow}>
                              <View style={{width:40,height:40,borderRadius:20,backgroundColor:submittedRequest.status === 'APPROVED' ? '#E4F8ED' : submittedRequest.status === 'REJECTED' ? '#FDECEC' : '#FFF4D9',alignItems:'center',justifyContent:'center'}}><Text style={{fontSize:22,fontWeight:'800',color:submittedRequest.status === 'APPROVED' ? '#16834C' : submittedRequest.status === 'REJECTED' ? '#B91C1C' : '#A87816'}}>{submittedRequest.status === 'APPROVED' ? '✓' : submittedRequest.status === 'REJECTED' ? '×' : '!'}</Text></View>
                              <Text style={styles.pendingTitle}>
                                {duplicateNotice
                                  ? 'Existing Request Found'
                                  : 'Registration Submitted'}
                              </Text>
                              <View style={styles.statusTag}>
                                <Text style={styles.statusTagText}>
                                  {submittedRequest.status.replace(/_/g, ' ')}
                                </Text>
                              </View>
                            </View>

                            <Text style={styles.pendingCode}>
                              Request ID: {submittedRequest.requestCode}
                            </Text>
                            <Text style={styles.pendingBody}>
                              {formatTechnicianAccountStatusMessage(submittedRequest.status)}{' '}
                              ({submittedRequest.fullName} • +91 {submittedRequest.mobile})
                            </Text>

                            {submittedRequest.status === 'NEEDS_INFORMATION' && <>
                              <Text style={styles.reviewNoteText}>{submittedRequest.informationRequest || 'Replace the requested photo(s).'}</Text>
                              {(['PROFILE_PHOTO','IDENTITY_FRONT','IDENTITY_BACK'] as const).map(slot => <View key={slot} style={{paddingVertical: 8}}><Text style={styles.fieldLabel}>{slot.replace(/_/g,' ')}{registrationPhotos[slot] ? ' ✓' : ''}</Text><View style={{flexDirection:'row',gap:14}}><TouchableOpacity onPress={() => chooseRegistrationPhoto(slot,true)}><Text style={styles.inlineLinkText}>Camera</Text></TouchableOpacity><TouchableOpacity onPress={() => chooseRegistrationPhoto(slot,false)}><Text style={styles.inlineLinkText}>Gallery</Text></TouchableOpacity></View></View>)}
                              <TouchableOpacity onPress={handleCorrection} disabled={regLoading} style={styles.primaryButton}><Text style={styles.primaryButtonText}>Submit corrected photos</Text></TouchableOpacity>
                            </>}
                            {submittedRequest.reviewNotes && (
                              <Text style={styles.reviewNoteText}>
                                Admin Remarks: {submittedRequest.reviewNotes}
                              </Text>
                            )}

                            <TouchableOpacity
                              onPress={handleCheckApprovalStatus}
                              disabled={statusLoading}
                              accessibilityRole="button"
                              style={styles.secondaryOutlineBtn}
                            >
                              {statusLoading ? (
                                <ActivityIndicator color={colors.PRIMARY_NAVY} />
                              ) : (
                                <Text style={styles.secondaryOutlineText}>
                                  Refresh Approval Status
                                </Text>
                              )}
                            </TouchableOpacity>

                            <TouchableOpacity
                              onPress={() => {
                                if (submittedRequest.pinRegistered) {
                                  setIdentifier(normalizeTypedMobileInput(submittedRequest.mobile).slice(0, 10));
                                  switchMode('login');
                                } else {
                                  setRegisterTab('invite');
                                  setRegError(null);
                                }
                              }}
                              accessibilityRole="button"
                              style={[styles.primaryButton, styles.mt10]}
                            >
                              <Text style={styles.primaryButtonText}>
                                {submittedRequest.pinRegistered ? 'Sign in after approval' : 'Have a reset invitation? Activate PIN'}
                              </Text>
                            </TouchableOpacity>
                          </View>
                        ) : (
                          <>
                            <Text style={styles.stepCaption}>Step {registrationStep} of 4</Text>
                            <View style={styles.stepTrack}><View style={[styles.stepFill, {flex: registrationStep}]} /><View style={{flex: 4-registrationStep}} /></View>
                            <Text style={[styles.formTitle, {marginBottom: 16}]}>{['Personal details','Work details','Verification photos','Create secure PIN'][registrationStep-1]}</Text>
                            {registrationStep === 1 && <>
                            <View
                              style={[
                                styles.nameRow,
                                isCompactPhone && styles.nameRowStacked,
                              ]}
                            >
                              <View style={[styles.fieldGroup, styles.nameCol]}>
                                <Text style={styles.fieldLabel}>
                                  {t('auth.register.firstNameLabel')}
                                </Text>
                                <TextInput
                                  value={firstName}
                                  onChangeText={(text) => {
                                    setFirstName(text);
                                    if (text.trim().length > 0) {
                                      setFirstNameError(null);
                                    }
                                    if (regError) setRegError(null);
                                  }}
                                  placeholderTextColor="#64748B"
                                  maxLength={60}
                                  accessibilityLabel="First Name"
                                  style={[
                                    styles.input,
                                    firstNameError ? styles.inputErrorBorder : null,
                                  ]}
                                />
                                {firstNameError && (
                                  <Text style={styles.inlineFieldError}>
                                    {firstNameError}
                                  </Text>
                                )}
                              </View>

                              <View style={[styles.fieldGroup, styles.nameCol]}>
                                <Text style={styles.fieldLabel}>
                                  {t('auth.register.lastNameLabel')}
                                </Text>
                                <TextInput
                                  value={lastName}
                                  onChangeText={(text) => {
                                    setLastName(text);
                                    if (text.trim().length > 0) {
                                      setLastNameError(null);
                                    }
                                    if (regError) setRegError(null);
                                  }}
                                  placeholderTextColor="#64748B"
                                  maxLength={60}
                                  accessibilityLabel="Last Name"
                                  style={[
                                    styles.input,
                                    lastNameError ? styles.inputErrorBorder : null,
                                  ]}
                                />
                                {lastNameError && (
                                  <Text style={styles.inlineFieldError}>
                                    {lastNameError}
                                  </Text>
                                )}
                              </View>
                            </View>

                            <View style={styles.fieldGroup}>
                              <Text style={styles.fieldLabel}>
                                {t('auth.register.emailLabel')}
                              </Text>
                              <TextInput
                                value={regEmail}
                                onChangeText={(text) => {
                                  setRegEmail(text);
                                  const cleaned = text.trim();
                                  if (cleaned && !isValidOptionalEmail(cleaned)) {
                                    setEmailError(t('auth.validation.invalidEmail'));
                                  } else {
                                    setEmailError(null);
                                  }
                                  if (regError) setRegError(null);
                                }}
                                keyboardType="email-address"
                                autoCapitalize="none"
                                autoCorrect={false}
                                placeholderTextColor="#64748B"
                                accessibilityLabel="Email Address"
                                style={[
                                  styles.input,
                                  emailError ? styles.inputErrorBorder : null,
                                ]}
                              />
                              {emailError && (
                                <Text style={styles.inlineFieldError}>{emailError}</Text>
                              )}
                            </View>

                            <IndianMobileField
                              label={t('auth.register.mobileLabel')}
                              value={regMobile}
                              onChangeText={(text) => {
                                handleMobileTextChange(
                                  text,
                                  setRegMobile,
                                  setRegMobileError,
                                );
                                if (regError) setRegError(null);
                              }}
                              placeholder={t('auth.connection.mobilePlaceholder')}
                              error={regMobileError}
                              accessibilityLabel="Mobile Number"
                            />

                            <IndianMobileField
                              label={t('auth.register.emergencyLabel')}
                              value={emergencyContact}
                              onChangeText={(text) => {
                                handleMobileTextChange(
                                  text,
                                  setEmergencyContact,
                                  setEmergencyError,
                                  true,
                                );
                                if (regError) setRegError(null);
                              }}
                              placeholder={t('auth.connection.mobilePlaceholder')}
                              error={emergencyError}
                              accessibilityLabel="Emergency Contact Mobile"
                            />

                            </>}
                            {registrationStep === 2 && <>
                            <View style={styles.fieldGroup}>
                              <Text style={styles.fieldLabel}>
                                {t('auth.register.addressLabel')}
                              </Text>
                              <TextInput
                                value={address}
                                onChangeText={setAddress}
                                placeholderTextColor="#64748B"
                                accessibilityLabel="City or Residential Address"
                                style={styles.input}
                              />
                            </View>

                            <View style={styles.fieldGroup}>
                              <Text style={styles.fieldLabel}>
                                {t('auth.register.departmentLabel')}
                              </Text>
                              <View style={styles.chipWrap}>
                                {DEPARTMENTS.map((dept) => {
                                  const active = preferredDepartment === dept;
                                  return (
                                    <TouchableOpacity
                                      key={dept}
                                      onPress={() => selectDepartment(dept)}
                                      accessibilityRole="button"
                                      accessibilityState={{ selected: active }}
                                      style={[
                                        styles.chip,
                                        active && styles.chipActive,
                                      ]}
                                    >
                                      <Text
                                        style={[
                                          styles.chipText,
                                          active && styles.chipTextActive,
                                        ]}
                                      >
                                        {dept}
                                      </Text>
                                    </TouchableOpacity>
                                  );
                                })}
                              </View>

                              <Text style={styles.fieldLabel}>
                                {t('auth.register.experienceLabel')}
                              </Text>
                              <TextInput
                                value={experienceYears}
                                onChangeText={(text) => {
                                  setExperienceYears(text);
                                  const raw = text.trim();
                                  const num = Number(raw);
                                  if (
                                    raw &&
                                    (!/^\d+(?:\.\d{1,2})?$/.test(raw) ||
                                      !Number.isFinite(num) ||
                                      num < 0 ||
                                      num > 60)
                                  ) {
                                    setExperienceError(
                                      t('auth.validation.experienceRange'),
                                    );
                                  } else {
                                    setExperienceError(null);
                                  }
                                }}
                                keyboardType="decimal-pad"
                                placeholderTextColor="#64748B"
                                accessibilityLabel="Years of experience"
                                style={[
                                  styles.input,
                                  experienceError ? styles.inputErrorBorder : null,
                                ]}
                              />
                              {experienceError && (
                                <Text style={styles.inlineFieldError}>
                                  {experienceError}
                                </Text>
                              )}
                            </View>

                            </>}
                            {registrationStep === 3 && <>
                            <Text style={styles.fieldLabel}>Verification photos</Text>
                            <Text style={styles.fieldLabel}>Identity proof (masked Aadhaar or another ID)</Text>
                            <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 8 }}>
                              {['AADHAAR', 'VOTER_ID', 'DRIVING_LICENCE', 'PASSPORT'].map(value => <TouchableOpacity key={value} accessibilityRole="radio" accessibilityState={{checked: identityType === value}} onPress={() => setIdentityType(value)} style={{ borderWidth: 1, borderRadius: 8, padding: 8, borderColor: identityType === value ? colors.SECONDARY_BLUE : '#CBD5E1' }}><Text>{value === 'AADHAAR' ? 'Masked Aadhaar' : value.replace(/_/g, ' ')}</Text></TouchableOpacity>)}
                            </View>
                            {([['PROFILE_PHOTO','Profile photo'],['IDENTITY_FRONT','ID front'],['IDENTITY_BACK','ID back']] as const).map(([slot,label]) => <View key={slot} style={{ paddingVertical: 8 }}><Text style={styles.fieldLabel}>{label}{registrationPhotos[slot] ? ' ✓' : ' *'}</Text><View style={{flexDirection:'row',gap:14}}><TouchableOpacity onPress={() => chooseRegistrationPhoto(slot,true)}><Text style={styles.inlineLinkText}>Camera</Text></TouchableOpacity><TouchableOpacity onPress={() => chooseRegistrationPhoto(slot,false)}><Text style={styles.inlineLinkText}>Gallery</Text></TouchableOpacity></View></View>)}
                            </>}
                            {registrationStep === 4 && <>
                            <PasswordField label="Create 6-digit PIN" value={regPin} onChangeText={text => setRegPin(text.replace(/\D/g, '').slice(0, 6))} pinMode placeholder="Enter six digits" visible={showRegPin} onToggleVisible={() => setShowRegPin(v => !v)} textContentType="newPassword" />
                            <PasswordField label="Confirm PIN" value={regConfirmPin} onChangeText={text => setRegConfirmPin(text.replace(/\D/g, '').slice(0, 6))} pinMode placeholder="Re-enter PIN" visible={showRegConfirmPin} onToggleVisible={() => setShowRegConfirmPin(v => !v)} textContentType="newPassword" />
                            <View style={styles.consentRow}>
                              <TouchableOpacity
                                onPress={() => setTermsAccepted((v) => !v)}
                                accessibilityRole="checkbox"
                                accessibilityState={{ checked: termsAccepted }}
                                accessibilityLabel="Accept Terms and Privacy Policy"
                                style={styles.consentTouchTarget}
                              >
                                <View
                                  style={[
                                    styles.checkboxBox,
                                    termsAccepted && styles.checkboxBoxChecked,
                                  ]}
                                >
                                  {termsAccepted && (
                                    <Text style={styles.checkboxTick}>✓</Text>
                                  )}
                                </View>
                              </TouchableOpacity>
                              <View style={styles.consentCopyWrap}>
                                <Text style={styles.consentText}>
                                  {t('auth.register.requestConsent')}
                                </Text>
                                <View style={styles.policyLinkRow}>
                                  <TouchableOpacity
                                    onPress={() =>
                                      Linking.openURL(PRIVACY_POLICY_URL).catch(
                                        () => setShowPolicyNote(true),
                                      )
                                    }
                                    accessibilityRole="link"
                                    style={styles.policyBtnTarget}
                                  >
                                    <Text style={styles.policyLinkText}>
                                      {t('auth.register.privacyPolicy')}
                                    </Text>
                                  </TouchableOpacity>
                                  <TouchableOpacity
                                    onPress={() => setShowPolicyNote((v) => !v)}
                                    accessibilityRole="button"
                                    style={styles.policyBtnTarget}
                                  >
                                    <Text style={styles.policyLinkText}>
                                      {showPolicyNote
                                        ? t('auth.register.hideSummary')
                                        : t('auth.register.viewSummary')}
                                    </Text>
                                  </TouchableOpacity>
                                </View>
                              </View>
                            </View>

                            {showPolicyNote && (
                              <View style={styles.policyDrawer}>
                                <Text style={styles.policyDrawerText}>
                                  {t('auth.register.policySummary')}
                                </Text>
                              </View>
                            )}

                            <TouchableOpacity
                              onPress={handleRequestAccountSubmit}
                              disabled={regLoading}
                              accessibilityRole="button"
                              accessibilityLabel="Submit Account Request"
                              style={[
                                styles.primaryButton,
                                regLoading && styles.buttonDisabled,
                              ]}
                            >
                              {regLoading ? (
                                <ActivityIndicator color={colors.WHITE} />
                              ) : (
                                <Text style={styles.primaryButtonText}>
                                  {t('auth.register.submitRequest')}
                                </Text>
                              )}
                            </TouchableOpacity>                            </>}
                            {registrationStep < 4 && <TouchableOpacity accessibilityRole="button" accessibilityLabel="Continue registration" onPress={advanceRegistration} style={styles.primaryButton}><Text style={styles.primaryButtonText}>Continue</Text></TouchableOpacity>}
                            {registrationStep > 1 && <TouchableOpacity accessibilityRole="button" accessibilityLabel="Previous registration step" disabled={regLoading} onPress={() => {setRegistrationStep(step => step - 1); setRegError(null);}} style={styles.bottomSwitchRow}><Text style={styles.inlineLinkText}>Back</Text></TouchableOpacity>}

                          </>
                        )}
                      </>
                    )}

                    {/* ---- TAB B: Activate Approved Invitation Token ---- */}
                    {registerTab === 'invite' && (
                      <>
                        <Text style={styles.inviteNote}>
                          Use this only for a PIN reset, new phone or older registration.
                        </Text>

                        <View style={styles.fieldGroup}>
                          <Text style={styles.fieldLabel}>
                            {t('auth.register.inviteTokenLabel')}
                          </Text>
                          <TextInput
                            value={inviteToken}
                            onChangeText={setInviteToken}
                            autoCapitalize="none"
                            autoCorrect={false}
                            placeholder={t('auth.register.inviteTokenPlaceholder')}
                            placeholderTextColor="#64748B"
                            accessibilityLabel="Invitation Setup Token"
                            style={styles.input}
                          />
                        </View>

                        <PasswordField
                          label="Create six-digit PIN"
                          pinMode
                          value={invitePassword}
                          onChangeText={text => setInvitePassword(text.replace(/\D/g, '').slice(0, 6))}
                          placeholder="Enter six digits"
                          visible={showInvitePassword}
                          onToggleVisible={() => setShowInvitePassword((v) => !v)}
                          textContentType="newPassword"
                        />

                        <PasswordField
                          label="Confirm PIN"
                          pinMode
                          value={inviteConfirmPassword}
                          onChangeText={text => setInviteConfirmPassword(text.replace(/\D/g, '').slice(0, 6))}
                          placeholder="Re-enter PIN"
                          visible={showInviteConfirm}
                          onToggleVisible={() => setShowInviteConfirm((v) => !v)}
                          textContentType="newPassword"
                        />

                        <View style={styles.consentRow}>
                          <TouchableOpacity
                            onPress={() => setInviteTermsAccepted((v) => !v)}
                            accessibilityRole="checkbox"
                            accessibilityState={{ checked: inviteTermsAccepted }}
                            accessibilityLabel="Accept Terms and Privacy Policy"
                            style={styles.consentTouchTarget}
                          >
                            <View
                              style={[
                                styles.checkboxBox,
                                inviteTermsAccepted && styles.checkboxBoxChecked,
                              ]}
                            >
                              {inviteTermsAccepted && (
                                <Text style={styles.checkboxTick}>✓</Text>
                              )}
                            </View>
                          </TouchableOpacity>
                          <Text style={styles.consentText}>
                            {t('auth.register.consentText')}
                          </Text>
                        </View>

                        <TouchableOpacity
                          onPress={handleActivateInviteSubmit}
                          disabled={regLoading}
                          accessibilityRole="button"
                          accessibilityLabel="Create Account with Invitation"
                          style={[
                            styles.primaryButton,
                            regLoading && styles.buttonDisabled,
                          ]}
                        >
                          {regLoading ? (
                            <ActivityIndicator color={colors.WHITE} />
                          ) : (
                            <Text style={styles.primaryButtonText}>
                              {t('auth.register.activateAccount')}
                            </Text>
                          )}
                        </TouchableOpacity>
                      </>
                    )}

                    <TouchableOpacity
                      onPress={() => switchMode('login')}
                      accessibilityRole="button"
                      accessibilityLabel="Already have an account? Sign In"
                      style={styles.bottomSwitchRow}
                    >
                      <Text style={styles.bottomBoldLink}>
                        {t('auth.register.alreadyHaveAccount')}
                      </Text>
                    </TouchableOpacity>
                  </View>
                )}

                {/* A CRM administrator issues an authenticated password setup invitation.
                    The current Worker does not deliver OTPs to devices. */}
                {mode === 'forgot' && (
                  <View>
                    <Text style={styles.formTitle}>Reset PIN</Text>
                    <Text style={styles.formSubtitle}>Ask LCW to reset your PIN. Use the one-time invitation to create a new PIN.</Text>
                    <TouchableOpacity
                      onPress={() => {
                        setRegisterTab('invite');
                        switchMode('register');
                      }}
                      accessibilityRole="button"
                      style={styles.primaryButton}
                    >
                      <Text style={styles.primaryButtonText}>Reset / Activate PIN</Text>
                    </TouchableOpacity>
                    <TouchableOpacity onPress={() => switchMode('login')}
                      accessibilityRole="button" style={styles.bottomSwitchRow}>
                      <Text style={styles.bottomBoldLink}>{t('auth.forgot.backToLogin')}</Text>
                    </TouchableOpacity>
                  </View>
                )}
              </View>
            </Animated.View>
          </ScrollView>
        </View>
      </KeyboardAvoidingView>
    </View>
  );
}

const styles = StyleSheet.create({
  stepCaption: {color: colors.SECONDARY_BLUE, fontSize: 12, fontWeight: '700', marginBottom: 8},
  stepTrack: {height: 5, backgroundColor: '#DFEBF2', borderRadius: 6, marginBottom: 18, flexDirection: 'row', overflow: 'hidden'},
  stepFill: {backgroundColor: colors.SECONDARY_BLUE},
  root: {
    flex: 1,
    backgroundColor: colors.LIGHT_BACKGROUND,
  },
  responsiveFrame: {
    flex: 1,
  },
  responsiveFrameTablet: {
    flexDirection: 'row',
  },
  formScroll: {
    flex: 1,
  },
  formScrollContent: {
    flexGrow: 1,
  },
  formScrollContentTablet: {
    justifyContent: 'center',
    paddingVertical: 24,
  },
  formContainer: {
    paddingHorizontal: 16,
    marginTop: 12,
  },
  formContainerCompact: {
    paddingHorizontal: 10,
    marginTop: 10,
  },
  formContainerTablet: {
    marginTop: 0,
    paddingHorizontal: 32,
    maxWidth: 520,
    width: '100%',
    alignSelf: 'center',
  },
  card: {
    backgroundColor: colors.WHITE,
    borderRadius: 16,
    padding: 16,
    borderWidth: 1,
    borderColor: '#E2E8F0',
    shadowColor: '#071A32',
    shadowOpacity: 0.04,
    shadowRadius: 7,
    shadowOffset: { width: 0, height: 2 },
    elevation: 1,
  },
  cardCompact: {
    padding: 14,
    borderRadius: 18,
  },
  formTitle: {
    color: colors.PRIMARY_NAVY,
    fontSize: 23,
    fontWeight: '800',
    letterSpacing: -0.3,
  },
  formSubtitle: {
    color: '#475569',
    fontSize: 13,
    lineHeight: 19,
    marginTop: 4,
    marginBottom: 18,
  },
  fieldGroup: {
    marginBottom: 12,
  },
  fieldLabel: {
    color: colors.PRIMARY_NAVY,
    fontSize: 12,
    fontWeight: '700',
    marginBottom: 6,
  },
  input: {
    minHeight: 46,
    backgroundColor: '#F8FAFC',
    borderWidth: 1,
    borderColor: '#CBD5E1',
    borderRadius: 12,
    paddingHorizontal: 14,
    paddingVertical: 10,
    fontSize: 14,
    color: colors.PRIMARY_NAVY,
  },
  inputErrorBorder: {
    borderColor: '#DC2626',
  },
  mobileInputRow: {
    flexDirection: 'row',
    alignItems: 'center',
    minHeight: 46,
    backgroundColor: '#F8FAFC',
    borderWidth: 1,
    borderColor: '#CBD5E1',
    borderRadius: 12,
    overflow: 'hidden',
  },
  countryPrefixBadge: {
    paddingHorizontal: 12,
    minHeight: 46,
    justifyContent: 'center',
    backgroundColor: '#EFF6FF',
  },
  countryPrefixText: {
    color: colors.PRIMARY_NAVY,
    fontSize: 13,
    fontWeight: '800',
  },
  countryDivider: {
    width: 1,
    height: 24,
    backgroundColor: '#CBD5E1',
  },
  mobileInput: {
    flex: 1,
    minHeight: 46,
    paddingHorizontal: 12,
    paddingVertical: 10,
    fontSize: 14,
    color: colors.PRIMARY_NAVY,
  },
  inlineFieldError: {
    color: '#B91C1C',
    fontSize: 11,
    fontWeight: '600',
    marginTop: 4,
    lineHeight: 15,
  },
  nameRow: {
    flexDirection: 'row',
    gap: 10,
  },
  nameRowStacked: {
    flexDirection: 'column',
    gap: 0,
  },
  nameCol: {
    flex: 1,
  },
  connectionRow: {
    alignItems: 'flex-end', marginBottom: 8, gap: 2,
  },
  connectionText: {
    alignSelf: 'stretch', color: '#92400E', backgroundColor: '#FFFBEB',
    borderRadius: 8, padding: 9, fontSize: 12, lineHeight: 17,
  },
  connectionOk: {
    color: '#166534', backgroundColor: '#F0FDF4',
  },
  connectionAction: {
    minHeight: 44, justifyContent: 'center', paddingHorizontal: 6,
  },
  connectionActionText: {
    color: colors.SECONDARY_BLUE, fontSize: 12, fontWeight: '700',
  },
  passwordInputRow: {
    flexDirection: 'row',
    alignItems: 'center',
    backgroundColor: '#F8FAFC',
    borderWidth: 1,
    borderColor: '#CBD5E1',
    borderRadius: 12,
    overflow: 'hidden',
  },
  passwordInput: {
    flex: 1,
    minHeight: 46,
    paddingHorizontal: 14,
    paddingVertical: 10,
    fontSize: 14,
    color: colors.PRIMARY_NAVY,
  },
  eyeButton: {
    minWidth: 56,
    minHeight: 46,
    alignItems: 'center',
    justifyContent: 'center',
    paddingHorizontal: 10,
  },
  eyeButtonText: {
    color: colors.SECONDARY_BLUE,
    fontSize: 12,
    fontWeight: '800',
  },
  helperCaption: {
    color: '#64748B',
    fontSize: 11,
    lineHeight: 15,
    marginTop: 4,
  },
  loginMetaRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    flexWrap: 'wrap',
    gap: 8,
    marginBottom: 16,
  },
  rememberRow: {
    flexDirection: 'row',
    alignItems: 'center',
    minHeight: 44,
    gap: 8,
  },
  checkboxBox: {
    width: 20,
    height: 20,
    borderRadius: 6,
    borderWidth: 1.5,
    borderColor: '#94A3B8',
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: colors.WHITE,
  },
  checkboxBoxChecked: {
    backgroundColor: colors.SECONDARY_BLUE,
    borderColor: colors.SECONDARY_BLUE,
  },
  checkboxTick: {
    color: colors.WHITE,
    fontSize: 12,
    fontWeight: '800',
  },
  rememberLabel: {
    color: '#334155',
    fontSize: 13,
    fontWeight: '600',
  },
  inlineActionBtn: {
    minHeight: 44,
    justifyContent: 'center',
  },
  inlineLinkText: {
    color: colors.SECONDARY_BLUE,
    fontSize: 13,
    fontWeight: '700',
  },
  primaryButton: {
    minHeight: 48,
    backgroundColor: colors.SECONDARY_BLUE,
    borderRadius: 12,
    alignItems: 'center',
    justifyContent: 'center',
    paddingHorizontal: 16,
    shadowColor: colors.SECONDARY_BLUE,
    shadowOpacity: 0.25,
    shadowRadius: 8,
    shadowOffset: { width: 0, height: 4 },
    elevation: 2,
  },
  buttonDisabled: {
    opacity: 0.65,
  },
  primaryButtonText: {
    color: colors.WHITE,
    fontSize: 15,
    fontWeight: '800',
  },
  secondaryOutlineBtn: {
    minHeight: 44,
    borderRadius: 12,
    borderWidth: 1.2,
    borderColor: '#CBD5E1',
    backgroundColor: colors.WHITE,
    alignItems: 'center',
    justifyContent: 'center',
    paddingHorizontal: 14,
  },
  secondaryOutlineText: {
    color: colors.PRIMARY_NAVY,
    fontSize: 13,
    fontWeight: '700',
  },
  bottomSwitchRow: {
    flexDirection: 'row',
    justifyContent: 'center',
    alignItems: 'center',
    flexWrap: 'wrap',
    minHeight: 44,
    marginTop: 8,
  },
  bottomMutedText: {
    color: '#475569',
    fontSize: 13,
    fontWeight: '500',
  },
  bottomBoldLink: {
    color: colors.SECONDARY_BLUE,
    fontSize: 13,
    fontWeight: '800',
  },
  errorBox: {
    backgroundColor: '#FEF2F2',
    borderWidth: 1,
    borderColor: '#FECACA',
    borderRadius: 12,
    padding: 12,
    marginBottom: 14,
  },
  errorText: {
    color: '#B91C1C',
    fontSize: 13,
    fontWeight: '600',
    lineHeight: 18,
  },
  successBox: {
    backgroundColor: '#F0FDF4',
    borderWidth: 1,
    borderColor: '#BBF7D0',
    borderRadius: 12,
    padding: 12,
    marginBottom: 14,
  },
  successText: {
    color: '#15803D',
    fontSize: 13,
    fontWeight: '600',
    lineHeight: 18,
  },
  warnBox: {
    backgroundColor: '#FFFBEB',
    borderWidth: 1,
    borderColor: '#FDE68A',
    borderRadius: 12,
    padding: 12,
    marginBottom: 14,
  },
  warnText: {
    color: '#92400E',
    fontSize: 12,
    fontWeight: '600',
    lineHeight: 18,
  },
  subTabTrack: {
    flexDirection: 'row',
    backgroundColor: '#F1F5F9',
    borderRadius: 12,
    padding: 4,
    marginBottom: 16,
  },
  subTabBtn: {
    flex: 1,
    minHeight: 40,
    borderRadius: 9,
    alignItems: 'center',
    justifyContent: 'center',
  },
  subTabBtnActive: {
    backgroundColor: colors.PRIMARY_NAVY,
  },
  subTabText: {
    color: '#475569',
    fontSize: 12,
    fontWeight: '700',
  },
  subTabTextActive: {
    color: colors.WHITE,
  },
  chipWrap: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: 8,
    marginBottom: 10,
  },
  chip: {
    minHeight: 44,
    paddingHorizontal: 12,
    paddingVertical: 8,
    borderRadius: 10,
    backgroundColor: '#F1F5F9',
    borderWidth: 1,
    borderColor: '#E2E8F0',
    justifyContent: 'center',
  },
  chipActive: {
    backgroundColor: colors.SECONDARY_BLUE,
    borderColor: colors.SECONDARY_BLUE,
  },
  chipText: {
    color: colors.PRIMARY_NAVY,
    fontSize: 12,
    fontWeight: '700',
  },
  chipTextActive: {
    color: colors.WHITE,
  },
  consentRow: {
    flexDirection: 'row',
    alignItems: 'flex-start',
    gap: 10,
    marginVertical: 12,
  },
  consentTouchTarget: {
    minWidth: 44,
    minHeight: 44,
    alignItems: 'center',
    justifyContent: 'center',
    marginTop: -10,
    marginLeft: -10,
  },
  consentCopyWrap: {
    flex: 1,
  },
  consentText: {
    flex: 1,
    color: '#334155',
    fontSize: 12,
    lineHeight: 17,
  },
  policyLinkRow: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: 14,
    marginTop: 4,
  },
  policyBtnTarget: {
    minHeight: 36,
    justifyContent: 'center',
  },
  policyLinkText: {
    color: colors.SECONDARY_BLUE,
    fontSize: 12,
    fontWeight: '700',
    marginTop: 4,
  },
  policyDrawer: {
    backgroundColor: '#F8FAFC',
    borderWidth: 1,
    borderColor: '#E2E8F0',
    borderRadius: 10,
    padding: 10,
    marginBottom: 12,
  },
  policyDrawerText: {
    color: '#475569',
    fontSize: 11,
    lineHeight: 16,
  },
  inviteNote: {
    color: '#475569',
    fontSize: 12,
    lineHeight: 18,
    marginBottom: 14,
  },
  strengthBox: {
    marginTop: -6,
    marginBottom: 12,
  },
  strengthBarRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 5,
  },
  strengthSegment: {
    flex: 1,
    height: 5,
    borderRadius: 99,
  },
  strengthInactive: {
    backgroundColor: '#E2E8F0',
  },
  mt10: {
    marginTop: 10,
  },
  strengthLabel: {
    fontSize: 11,
    fontWeight: '800',
    marginLeft: 4,
  },
  pendingCard: {
    backgroundColor: '#F8FAFC',
    borderWidth: 1,
    borderColor: '#CBD5E1',
    borderRadius: 14,
    padding: 14,
  },
  pendingHeaderRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    flexWrap: 'wrap',
    gap: 8,
    marginBottom: 8,
  },
  pendingTitle: {
    color: colors.PRIMARY_NAVY,
    fontSize: 15,
    fontWeight: '800',
  },
  statusTag: {
    backgroundColor: '#DBEAFE',
    borderRadius: 99,
    paddingHorizontal: 10,
    paddingVertical: 4,
  },
  statusTagText: {
    color: '#1D4ED8',
    fontSize: 11,
    fontWeight: '800',
  },
  pendingCode: {
    color: colors.SECONDARY_BLUE,
    fontSize: 13,
    fontWeight: '800',
    marginBottom: 6,
  },
  pendingBody: {
    color: '#334155',
    fontSize: 12,
    lineHeight: 18,
    marginBottom: 12,
  },
  reviewNoteText: {
    color: '#92400E',
    backgroundColor: '#FEF3C7',
    padding: 8,
    borderRadius: 8,
    fontSize: 12,
    fontWeight: '600',
    marginBottom: 12,
  },
  serverToggleBtn: {
    marginTop: 8,
    alignItems: 'center',
    minHeight: 36,
    justifyContent: 'center',
  },
  serverToggleText: {
    color: '#64748B',
    fontSize: 11,
    fontWeight: '700',
  },
  serverBox: {
    marginTop: 8,
    paddingTop: 12,
    borderTopWidth: 1,
    borderTopColor: '#E2E8F0',
    gap: 10,
  },
  presetRow: {
    flexDirection: 'row',
    gap: 8,
  },
  presetBtn: {
    flex: 1,
    minHeight: 40,
    borderRadius: 10,
    borderWidth: 1,
    borderColor: '#CBD5E1',
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: '#F8FAFC',
  },
  presetBtnText: {
    color: colors.PRIMARY_NAVY,
    fontSize: 12,
    fontWeight: '700',
  },
  savedCaption: {
    color: colors.SECONDARY_BLUE,
    fontSize: 12,
    fontWeight: '700',
  },
});


