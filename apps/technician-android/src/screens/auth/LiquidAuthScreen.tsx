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
import {
  activateTechnicianPasswordInvite,
  calculatePasswordStrength,
  checkTechnicianRegistrationStatus,
  confirmTechnicianPasswordReset,
  formatTechnicianAccountStatusMessage,
  normalizeTypedMobileInput,
  parseLoginIdentifier,
  requestTechnicianPasswordReset,
  submitTechnicianRegistrationRequest,
  TechnicianRegistrationRequestRecord,
  validateAccessRequestInput,
  validateInviteActivationInput,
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
  accessibilityHint,
}: {
  label: string;
  value: string;
  onChangeText: (text: string) => void;
  placeholder: string;
  visible: boolean;
  onToggleVisible: () => void;
  textContentType?: 'password' | 'newPassword';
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
  const [showServerConfig, setShowServerConfig] = useState(false);
  const [apiUrl, setApiUrl] = useState(defaultApiUrl);
  const [serverSaved, setServerSaved] = useState(false);

  // Create Account — Access Request vs Invitation Activation
  const [registerTab, setRegisterTab] = useState<RegisterTab>('request');
  const [firstName, setFirstName] = useState('');
  const [lastName, setLastName] = useState('');
  const [firstNameError, setFirstNameError] = useState<string | null>(null);
  const [lastNameError, setLastNameError] = useState<string | null>(null);
  const [employeeRef, setEmployeeRef] = useState('');
  const [regEmail, setRegEmail] = useState('');
  const [emailError, setEmailError] = useState<string | null>(null);
  const [regMobile, setRegMobile] = useState('');
  const [regMobileError, setRegMobileError] = useState<string | null>(null);
  const [emergencyContact, setEmergencyContact] = useState('');
  const [emergencyError, setEmergencyError] = useState<string | null>(null);
  const [address, setAddress] = useState('');
  const [experienceYears, setExperienceYears] = useState('2');
  const [experienceError, setExperienceError] = useState<string | null>(null);
  const [preferredDepartment, setPreferredDepartment] = useState(
    DEPARTMENTS[0],
  );
  const [selectedSkills, setSelectedSkills] = useState<string[]>([
    DEPARTMENTS[0],
  ]);
  const [termsAccepted, setTermsAccepted] = useState(false);
  const [showPolicyNote, setShowPolicyNote] = useState(false);
  const [regLoading, setRegLoading] = useState(false);
  const [regError, setRegError] = useState<string | null>(null);
  const [submittedRequest, setSubmittedRequest] =
    useState<TechnicianRegistrationRequestRecord | null>(null);
  const [duplicateNotice, setDuplicateNotice] = useState(false);
  const [statusLoading, setStatusLoading] = useState(false);

  // Invite Activation fields
  const [inviteToken, setInviteToken] = useState('');
  const [invitePassword, setInvitePassword] = useState('');
  const [inviteConfirmPassword, setInviteConfirmPassword] = useState('');
  const [showInvitePassword, setShowInvitePassword] = useState(false);
  const [showInviteConfirm, setShowInviteConfirm] = useState(false);
  const [inviteTermsAccepted, setInviteTermsAccepted] = useState(false);

  // Forgot Password fields
  const [resetMobile, setResetMobile] = useState('');
  const [resetOtp, setResetOtp] = useState('');
  const [resetNewPassword, setResetNewPassword] = useState('');
  const [showResetPassword, setShowResetPassword] = useState(false);
  const [resetStep, setResetStep] = useState<'request' | 'confirm' | 'unsupported'>('request');
  const [resetMessage, setResetMessage] = useState<string | null>(null);
  const [resetError, setResetError] = useState<string | null>(null);
  const [resetLoading, setResetLoading] = useState(false);

  const runConnectivityCheck = useCallback(async (overrideUrl?: string) => {
    setCheckingConnectivity(true);
    try {
      const result = await checkServerConnectivity(overrideUrl);
      setConnectivityStatus(result);
    } finally {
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
    runConnectivityCheck().catch(() => {});
  }, [runConnectivityCheck]);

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
      setResetError(null);
      setMode(nextMode);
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
      if (mode !== 'login') {
        switchMode('login');
        return true;
      }
      return false;
    });
    return () => sub.remove();
  }, [mode, switchMode]);

  async function applyServerUrl(targetUrl: string) {
    if (!canConfigureServer) return;
    const clean = targetUrl.trim().replace(/\/+$/, '');
    if (!clean) return;
    try {
      await setMobileApiBaseUrl(clean);
      setApiUrl(clean);
      setServerSaved(true);
      setTimeout(() => setServerSaved(false), 2000);
      await runConnectivityCheck(clean);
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

    if (!loginPassword) {
      setLoginError('Enter your password to sign in.');
      return;
    }

    setLoginLoading(true);
    try {
      await login(idCheck.normalized, loginPassword, { rememberMe });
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
    setSelectedSkills((prev) => (prev.includes(dept) ? prev : [dept, ...prev]));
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
      skills: selectedSkills,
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

    setRegLoading(true);
    try {
      const response = await submitTechnicianRegistrationRequest(
        validated.payload,
      );
      setSubmittedRequest(response.request);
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
      );
      setSubmittedRequest(res.request);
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

    const validated = validateInviteActivationInput({
      rawToken: inviteToken,
      password: invitePassword,
      confirmPassword: inviteConfirmPassword,
      termsAccepted: inviteTermsAccepted,
    });
    if (!validated.valid) {
      setRegError(validated.message);
      return;
    }

    setRegLoading(true);
    try {
      await activateTechnicianPasswordInvite(
        validated.token,
        validated.password,
      );
      setInvitePassword('');
      setInviteConfirmPassword('');
      setInviteToken('');
      switchMode('login');
      setLoginSuccess(
        'Account activated successfully. Sign in with your registered mobile number and new password.',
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

  async function handleRequestResetSubmit() {
    if (resetLoading) return;
    setResetError(null);
    setResetMessage(null);
    setResetLoading(true);
    try {
      const result = await requestTechnicianPasswordReset(resetMobile);
      setResetMessage(result.message);
      setResetStep(result.supported ? 'confirm' : 'unsupported');
    } catch (err) {
      setResetError(
        err instanceof Error
          ? err.message
          : 'Failed to request password reset.',
      );
    } finally {
      setResetLoading(false);
    }
  }

  async function handleConfirmResetSubmit() {
    if (resetLoading) return;
    setResetError(null);
    setResetLoading(true);
    try {
      await confirmTechnicianPasswordReset(
        resetMobile,
        resetOtp,
        resetNewPassword,
      );
      setResetOtp('');
      setResetNewPassword('');
      setResetStep('request');
      switchMode('login');
      setLoginSuccess(
        'Password updated successfully. Sign in with your registered mobile number.',
      );
    } catch (err) {
      setResetError(
        err instanceof Error ? err.message : 'Could not confirm password reset.',
      );
    } finally {
      setResetLoading(false);
    }
  }

  const inviteStrength = calculatePasswordStrength(invitePassword, 12);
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
                <LanguageCompactStrip />
                {connectivityStatus && !connectivityStatus.ok && (
                  <View
                    style={styles.connectivityWarnBox}
                    accessibilityLiveRegion="polite"
                  >
                    <View style={styles.connectivityWarnCopy}>
                      <Text style={styles.connectivityWarnTitle}>
                        Connection Check
                      </Text>
                      <Text style={styles.connectivityWarnText}>
                        {connectivityStatus.message}
                      </Text>
                    </View>
                    <TouchableOpacity
                      onPress={() => runConnectivityCheck()}
                      disabled={checkingConnectivity}
                      accessibilityRole="button"
                      accessibilityLabel="Retry Server Connection"
                      style={styles.retryPillBtn}
                    >
                      <Text style={styles.retryPillText}>
                        {checkingConnectivity ? '...' : t('common.retry')}
                      </Text>
                    </TouchableOpacity>
                  </View>
                )}
                {/* ================= LOGIN FORM ================= */}
                {mode === 'login' && (
                  <View>
                    <Text style={styles.formTitle}>{t('auth.login.title')}</Text>
                    <Text style={styles.formSubtitle}>
                      {t('auth.login.subtitle')}
                    </Text>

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

                    <IndianMobileField
                      label={t('auth.login.identifierLabel')}
                      value={identifier}
                      onChangeText={(text) => {
                        handleMobileTextChange(text, setIdentifier, setLoginMobileError);
                        if (loginError) setLoginError(null);
                      }}
                      placeholder="9876543210"
                      error={loginMobileError}
                      helperText={t('auth.login.identifierHelper')}
                      accessibilityLabel="Registered Mobile Number"
                      accessibilityHint={t('auth.login.identifierHelper')}
                    />

                    <PasswordField
                      label={t('auth.login.passwordLabel')}
                      value={loginPassword}
                      onChangeText={(text) => {
                        setLoginPassword(text);
                        if (loginError) setLoginError(null);
                      }}
                      placeholder={t('auth.login.passwordPlaceholder')}
                      visible={showLoginPassword}
                      onToggleVisible={() => setShowLoginPassword((v) => !v)}
                      accessibilityHint={t('auth.login.passwordPlaceholder')}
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
                          setResetMobile(identifier.trim());
                          switchMode('forgot');
                        }}
                        accessibilityRole="button"
                        accessibilityLabel="Forgot Password"
                        style={styles.inlineActionBtn}
                      >
                        <Text style={styles.inlineLinkText}>
                          {t('auth.login.forgotPassword')}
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
                    <Text style={styles.formTitle}>
                      {t('auth.register.titleRequest')}
                    </Text>
                    <Text style={styles.formSubtitle}>
                      {t('auth.register.subtitleRequest')}
                    </Text>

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
                          {t('auth.register.inviteTab')}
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
                                setRegisterTab('invite');
                                setRegError(null);
                              }}
                              accessibilityRole="button"
                              style={[styles.primaryButton, styles.mt10]}
                            >
                              <Text style={styles.primaryButtonText}>
                                Have an Approval Token? Activate Invite
                              </Text>
                            </TouchableOpacity>
                          </View>
                        ) : (
                          <>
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
                                  placeholder={t('auth.register.firstNamePlaceholder')}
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
                                  placeholder={t('auth.register.lastNamePlaceholder')}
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
                                {t('auth.register.employeeIdLabel')}
                              </Text>
                              <TextInput
                                value={employeeRef}
                                onChangeText={setEmployeeRef}
                                autoCapitalize="characters"
                                placeholder={t('auth.register.employeeIdPlaceholder')}
                                placeholderTextColor="#64748B"
                                accessibilityLabel="Employee ID"
                                style={styles.input}
                              />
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
                                placeholder={t('auth.register.emailPlaceholder')}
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
                              placeholder="9876543210"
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
                              placeholder="9876543210"
                              error={emergencyError}
                              helperText="Optional alternate contact number (10 digits starting with 6-9)."
                              accessibilityLabel="Emergency Contact Mobile"
                            />

                            <View style={styles.fieldGroup}>
                              <Text style={styles.fieldLabel}>
                                {t('auth.register.addressLabel')}
                              </Text>
                              <TextInput
                                value={address}
                                onChangeText={setAddress}
                                placeholder={t('auth.register.addressPlaceholder')}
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
                                placeholder={t('auth.register.experiencePlaceholder')}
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
                                  I agree to LCW Terms &amp; Privacy Policy and authorize employment &amp; KYC verification prior to account activation.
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
                                      Privacy Policy
                                    </Text>
                                  </TouchableOpacity>
                                  <TouchableOpacity
                                    onPress={() => setShowPolicyNote((v) => !v)}
                                    accessibilityRole="button"
                                    style={styles.policyBtnTarget}
                                  >
                                    <Text style={styles.policyLinkText}>
                                      {showPolicyNote
                                        ? 'Hide Summary'
                                        : 'View Summary'}
                                    </Text>
                                  </TouchableOpacity>
                                </View>
                              </View>
                            </View>

                            {showPolicyNote && (
                              <View style={styles.policyDrawer}>
                                <Text style={styles.policyDrawerText}>
                                  All personal details are transmitted via TLS HTTPS, stored securely, and used solely for authorized LCW technician onboarding (`https://liftcraftworks.in/privacy-policy`).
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
                            </TouchableOpacity>
                          </>
                        )}
                      </>
                    )}

                    {/* ---- TAB B: Activate Approved Invitation Token ---- */}
                    {registerTab === 'invite' && (
                      <>
                        <Text style={styles.inviteNote}>
                          {t('auth.register.subtitleInvite')}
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
                          label={t('auth.register.newPasswordLabel')}
                          value={invitePassword}
                          onChangeText={setInvitePassword}
                          placeholder={t('auth.register.newPasswordPlaceholder')}
                          visible={showInvitePassword}
                          onToggleVisible={() => setShowInvitePassword((v) => !v)}
                          textContentType="newPassword"
                        />

                        {/* Live Password Strength Indicator */}
                        {invitePassword.length > 0 && (
                          <View style={styles.strengthBox}>
                            <View style={styles.strengthBarRow}>
                              {[1, 2, 3, 4].map((segment) => (
                                <View
                                  key={segment}
                                  style={[
                                    styles.strengthSegment,
                                    inviteStrength.score >= segment
                                      ? { backgroundColor: inviteStrength.color }
                                      : styles.strengthInactive,
                                  ]}
                                />
                              ))}
                              <Text
                                style={[
                                  styles.strengthLabel,
                                  { color: inviteStrength.color },
                                ]}
                              >
                                {t(
                                  `auth.validation.strength${inviteStrength.label.replace(/\s+/g, '')}`,
                                  { defaultValue: inviteStrength.label },
                                )}
                              </Text>
                            </View>
                          </View>
                        )}

                        <PasswordField
                          label={t('auth.register.confirmPasswordLabel')}
                          value={inviteConfirmPassword}
                          onChangeText={setInviteConfirmPassword}
                          placeholder={t('auth.register.confirmPasswordPlaceholder')}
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

                {/* ================= FORGOT PASSWORD ================= */}
                {mode === 'forgot' && (
                  <View>
                    <Text style={styles.formTitle}>{t('auth.forgot.title')}</Text>
                    <Text style={styles.formSubtitle}>
                      {t('auth.forgot.subtitle')}
                    </Text>

                    {resetError && (
                      <View style={styles.errorBox} accessibilityLiveRegion="polite">
                        <Text style={styles.errorText}>{resetError}</Text>
                      </View>
                    )}

                    {resetMessage && (
                      <View
                        style={
                          resetStep === 'unsupported'
                            ? styles.warnBox
                            : styles.successBox
                        }
                      >
                        <Text
                          style={
                            resetStep === 'unsupported'
                              ? styles.warnText
                              : styles.successText
                          }
                        >
                          {resetMessage}
                        </Text>
                      </View>
                    )}

                    {resetStep !== 'confirm' ? (
                      <>
                        <View style={styles.fieldGroup}>
                          <Text style={styles.fieldLabel}>
                            {t('auth.forgot.mobileLabel')}
                          </Text>
                          <TextInput
                            value={resetMobile}
                            onChangeText={setResetMobile}
                            keyboardType="phone-pad"
                            placeholder="+91 98765 43210"
                            placeholderTextColor="#64748B"
                            accessibilityLabel="Registered Mobile Number"
                            style={styles.input}
                          />
                        </View>

                        <TouchableOpacity
                          onPress={handleRequestResetSubmit}
                          disabled={resetLoading}
                          accessibilityRole="button"
                          style={[
                            styles.primaryButton,
                            resetLoading && styles.buttonDisabled,
                          ]}
                        >
                          {resetLoading ? (
                            <ActivityIndicator color={colors.WHITE} />
                          ) : (
                            <Text style={styles.primaryButtonText}>
                              {t('auth.forgot.requestResetButton')}
                            </Text>
                          )}
                        </TouchableOpacity>

                        {resetStep === 'unsupported' && (
                          <TouchableOpacity
                            onPress={() => {
                              setRegisterTab('invite');
                              switchMode('register');
                            }}
                            style={[styles.secondaryOutlineBtn, styles.mt10]}
                          >
                            <Text style={styles.secondaryOutlineText}>
                              {t('auth.register.inviteTab')}
                            </Text>
                          </TouchableOpacity>
                        )}
                      </>
                    ) : (
                      <>
                        <View style={styles.fieldGroup}>
                          <Text style={styles.fieldLabel}>
                            {t('auth.forgot.tokenLabel')}
                          </Text>
                          <TextInput
                            value={resetOtp}
                            onChangeText={setResetOtp}
                            placeholder={t('auth.forgot.tokenPlaceholder')}
                            placeholderTextColor="#64748B"
                            accessibilityLabel="Reset Code"
                            style={styles.input}
                          />
                        </View>

                        <PasswordField
                          label={t('auth.forgot.newPasswordLabel')}
                          value={resetNewPassword}
                          onChangeText={setResetNewPassword}
                          placeholder={t('auth.forgot.newPasswordPlaceholder')}
                          visible={showResetPassword}
                          onToggleVisible={() => setShowResetPassword((v) => !v)}
                          textContentType="newPassword"
                        />

                        <TouchableOpacity
                          onPress={handleConfirmResetSubmit}
                          disabled={resetLoading}
                          accessibilityRole="button"
                          style={[
                            styles.primaryButton,
                            resetLoading && styles.buttonDisabled,
                          ]}
                        >
                          {resetLoading ? (
                            <ActivityIndicator color={colors.WHITE} />
                          ) : (
                            <Text style={styles.primaryButtonText}>
                              {t('auth.forgot.confirmResetButton')}
                            </Text>
                          )}
                        </TouchableOpacity>
                      </>
                    )}

                    <TouchableOpacity
                      onPress={() => switchMode('login')}
                      accessibilityRole="button"
                      style={styles.bottomSwitchRow}
                    >
                      <Text style={styles.bottomBoldLink}>
                        {t('auth.forgot.backToLogin')}
                      </Text>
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
    marginTop: -16,
  },
  formContainerCompact: {
    paddingHorizontal: 10,
    marginTop: -12,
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
    borderRadius: 22,
    padding: 20,
    borderWidth: 1,
    borderColor: '#E2E8F0',
    shadowColor: '#071A32',
    shadowOpacity: 0.08,
    shadowRadius: 16,
    shadowOffset: { width: 0, height: 6 },
    elevation: 4,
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
    marginBottom: 14,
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
  connectivityWarnBox: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 10,
    backgroundColor: '#F1F5F9',
    borderWidth: 1,
    borderColor: '#CBD5E1',
    borderRadius: 12,
    paddingHorizontal: 12,
    paddingVertical: 10,
    marginBottom: 14,
  },
  connectivityWarnCopy: {
    flex: 1,
  },
  connectivityWarnTitle: {
    color: colors.PRIMARY_NAVY,
    fontSize: 11,
    fontWeight: '800',
    textTransform: 'uppercase',
  },
  connectivityWarnText: {
    color: '#334155',
    fontSize: 12,
    fontWeight: '600',
    marginTop: 2,
    lineHeight: 16,
  },
  retryPillBtn: {
    minWidth: 64,
    minHeight: 44,
    paddingHorizontal: 12,
    borderRadius: 10,
    backgroundColor: colors.PRIMARY_NAVY,
    alignItems: 'center',
    justifyContent: 'center',
  },
  retryPillText: {
    color: colors.WHITE,
    fontSize: 12,
    fontWeight: '800',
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
    marginTop: 14,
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
