'use client';

import React, { useEffect, useState } from 'react';
import {
  AlertCircle,
  ArrowLeft,
  ArrowRight,
  CheckCircle2,
  Loader2,
  Mail,
  ShieldCheck,
} from 'lucide-react';
import { useAuth } from '../../hooks/useAuth';
import {
  fetchApi,
  getRememberedIdentifier,
  setRememberedIdentifier,
} from '../../modules/api-client';
import { PasswordInput } from './PasswordInput';

function isValidEmailOrIndianMobile(raw: string): boolean {
  const trimmed = raw.trim();
  if (!trimmed) return false;
  // Support standard email addresses
  if (/^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/.test(trimmed)) {
    return true;
  }
  // Preserve support for existing 10-digit Indian mobile CRM logins (+91 optional)
  const digits = trimmed.replace(/[\s\-+]/g, '');
  const normalized = digits.startsWith('91') && digits.length === 12 ? digits.slice(2) : digits;
  return /^[6-9]\d{9}$/.test(normalized);
}

export function LoginForm() {
  const { login, verifyMfa } = useAuth();

  const [identifier, setIdentifier] = useState('');
  const [password, setPassword] = useState('');
  const [rememberMe, setRememberMe] = useState(true);
  const [submitting, setSubmitting] = useState(false);

  const [fieldError, setFieldError] = useState<'identifier' | 'password' | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [successInfo, setSuccessInfo] = useState<string | null>(null);

  // MFA challenge state when MFA is enabled on an account
  const [mfaChallengeToken, setMfaChallengeToken] = useState<string | null>(null);
  const [mfaCode, setMfaCode] = useState('');

  // Forgot password recovery state
  const [resetMode, setResetMode] = useState(false);
  const [resetStage, setResetStage] = useState<'request' | 'confirm'>('request');
  const [resetMobile, setResetMobile] = useState('');
  const [resetToken, setResetToken] = useState('');
  const [newPassword, setNewPassword] = useState('');

  useEffect(() => {
    const saved = getRememberedIdentifier();
    if (saved) {
      setIdentifier(saved);
    }
  }, []);

  async function handleLogin(e: React.FormEvent) {
    e.preventDefault();
    setError(null);
    setSuccessInfo(null);
    setFieldError(null);

    const trimmedIdentifier = identifier.trim();
    if (!trimmedIdentifier) {
      setFieldError('identifier');
      setError('Please enter your registered email address or mobile number.');
      return;
    }
    if (!isValidEmailOrIndianMobile(trimmedIdentifier)) {
      setFieldError('identifier');
      setError('Please enter a valid email address (e.g. name@liftcraftworks.in).');
      return;
    }
    if (!password) {
      setFieldError('password');
      setError('Please enter your password.');
      return;
    }

    setSubmitting(true);
    try {
      setRememberedIdentifier(trimmedIdentifier, rememberMe);
      const res = await login(trimmedIdentifier, password, rememberMe);
      if (res?.mfaRequired && res.mfaChallengeToken) {
        setMfaChallengeToken(res.mfaChallengeToken);
        setSuccessInfo('Enter the 6-digit verification code from your authenticator app.');
        return;
      }
      setSuccessInfo('Signed in successfully. Redirecting to your workspace...');
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to sign in');
    } finally {
      setSubmitting(false);
    }
  }

  async function handleMfaSubmit(e: React.FormEvent) {
    e.preventDefault();
    if (!mfaChallengeToken) return;
    setError(null);
    setSubmitting(true);
    try {
      await verifyMfa(mfaChallengeToken, mfaCode.trim(), rememberMe);
      setSuccessInfo('Verification complete. Redirecting...');
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Invalid verification code');
    } finally {
      setSubmitting(false);
    }
  }

  async function handleRequestReset(e: React.FormEvent) {
    e.preventDefault();
    setError(null);
    setSuccessInfo(null);
    setSubmitting(true);
    try {
      const res = await fetchApi('/auth/password-reset/request', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ mobile: resetMobile.trim() }),
      });
      if (!res.ok) {
        throw new Error(
          res.status >= 500
            ? 'The LCW authentication service is temporarily unavailable. Please try again later.'
            : 'Unable to initiate password reset.',
        );
      }
      setResetStage('confirm');
      setSuccessInfo(
        'If this mobile number is registered, a recovery code has been issued.',
      );
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Request failed');
    } finally {
      setSubmitting(false);
    }
  }

  async function handleConfirmReset(e: React.FormEvent) {
    e.preventDefault();
    setError(null);
    setSuccessInfo(null);
    setSubmitting(true);
    try {
      const res = await fetchApi('/auth/password-reset/confirm', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          mobile: resetMobile.trim(),
          token: resetToken.trim(),
          newPassword,
        }),
      });
      const json = await res.json().catch(() => null);
      if (res.status >= 500) {
        throw new Error(
          'The LCW authentication service is temporarily unavailable. Please try again later.',
        );
      }
      if (!res.ok || !json?.success) {
        throw new Error(json?.message || 'Invalid reset code');
      }
      setResetMode(false);
      setResetStage('request');
      setResetToken('');
      setNewPassword('');
      setSuccessInfo('Password updated successfully. You may now sign in.');
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Reset failed');
    } finally {
      setSubmitting(false);
    }
  }

  return (
    <div className="w-full max-w-[440px] rounded-2xl border border-slate-200/80 bg-white p-7 shadow-[0_20px_50px_rgba(7,26,50,0.09)] sm:p-9">
      {/* Header */}
      <div className="text-center">
        <div className="mx-auto mb-3 inline-flex items-center gap-1.5 rounded-full border border-[#2563EB]/20 bg-[#EFF6FF] px-3 py-1 text-[11px] font-bold uppercase tracking-wider text-[#2563EB]">
          <span className="h-1.5 w-1.5 rounded-full bg-[#FF8A00]" aria-hidden="true" />
          Internal Enterprise Portal
        </div>
        <h2 className="text-2xl font-bold tracking-tight text-[#071A32]">
          {mfaChallengeToken
            ? 'Two-Factor Verification'
            : resetMode
              ? 'Reset Account Password'
              : 'Welcome Back to LCW CRM'}
        </h2>
        <p className="mt-1.5 text-xs leading-relaxed text-slate-500 sm:text-sm">
          {mfaChallengeToken
            ? 'Verify your identity to access your LCW CRM session.'
            : resetMode
              ? 'Recover access using your registered staff mobile number.'
              : 'Login to manage projects, services and business operations.'}
        </p>
      </div>

      {/* Feedback Alerts */}
      {error && (
        <div
          role="alert"
          className="mt-5 flex items-start gap-2.5 rounded-xl border border-[#DC2626]/25 bg-rose-50 px-3.5 py-2.5 text-xs font-medium text-[#DC2626]"
        >
          <AlertCircle className="mt-0.5 h-4 w-4 shrink-0" aria-hidden="true" />
          <span>{error}</span>
        </div>
      )}

      {successInfo && (
        <div
          role="status"
          className="mt-5 flex items-start gap-2.5 rounded-xl border border-[#16A36A]/25 bg-emerald-50 px-3.5 py-2.5 text-xs font-medium text-[#16A36A]"
        >
          <CheckCircle2 className="mt-0.5 h-4 w-4 shrink-0" aria-hidden="true" />
          <span>{successInfo}</span>
        </div>
      )}

      {/* MFA Form */}
      {mfaChallengeToken ? (
        <form onSubmit={handleMfaSubmit} className="mt-6 space-y-4">
          <div>
            <label
              htmlFor="mfaCode"
              className="block text-xs font-semibold text-[#172033]"
            >
              Authenticator or Recovery Code
            </label>
            <div className="relative mt-1.5">
              <ShieldCheck
                className="pointer-events-none absolute left-3.5 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-400"
                aria-hidden="true"
              />
              <input
                id="mfaCode"
                type="text"
                required
                autoFocus
                value={mfaCode}
                onChange={(e) => setMfaCode(e.target.value)}
                placeholder="Enter 6-digit code"
                className="w-full rounded-xl border border-slate-300/90 bg-[#F8FAFC] py-2.5 pl-10 pr-4 text-sm tracking-widest text-[#172033] focus:border-[#2563EB] focus:bg-white focus:outline-none focus:ring-2 focus:ring-[#2563EB]/15"
              />
            </div>
          </div>

          <button
            type="submit"
            disabled={submitting}
            className="flex w-full items-center justify-center gap-2 rounded-xl bg-[#2563EB] py-2.5 text-sm font-bold text-white shadow-sm transition hover:bg-[#1D4ED8] disabled:opacity-60"
          >
            {submitting ? (
              <>
                <Loader2 className="h-4 w-4 animate-spin" aria-hidden="true" />
                <span>Verifying...</span>
              </>
            ) : (
              <>
                <span>Verify & Continue</span>
                <ArrowRight className="h-4 w-4" aria-hidden="true" />
              </>
            )}
          </button>

          <button
            type="button"
            onClick={() => {
              setMfaChallengeToken(null);
              setMfaCode('');
              setError(null);
            }}
            className="flex w-full items-center justify-center gap-1.5 text-xs font-semibold text-slate-600 hover:text-[#071A32]"
          >
            <ArrowLeft className="h-3.5 w-3.5" aria-hidden="true" />
            <span>Back to Sign In</span>
          </button>
        </form>
      ) : !resetMode ? (
        /* Primary Sign In Form */
        <form onSubmit={handleLogin} noValidate className="mt-6 space-y-4">
          <div>
            <label
              htmlFor="identifier"
              className="block text-xs font-semibold text-[#172033]"
            >
              Email Address
            </label>
            <div className="relative mt-1.5">
              <Mail
                className="pointer-events-none absolute left-3.5 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-400"
                aria-hidden="true"
              />
              <input
                id="identifier"
                name="identifier"
                type="text"
                inputMode="email"
                required
                disabled={submitting}
                autoComplete="username"
                value={identifier}
                onChange={(e) => {
                  setIdentifier(e.target.value);
                  if (fieldError === 'identifier') setFieldError(null);
                }}
                placeholder="admin@liftcraftworks.in"
                className={`w-full rounded-xl border bg-[#F8FAFC] py-2.5 pl-10 pr-4 text-sm text-[#172033] placeholder:text-slate-400 transition focus:bg-white focus:outline-none focus:ring-2 ${
                  fieldError === 'identifier'
                    ? 'border-[#DC2626] focus:border-[#DC2626] focus:ring-[#DC2626]/15'
                    : 'border-slate-300/90 focus:border-[#2563EB] focus:ring-[#2563EB]/15'
                }`}
              />
            </div>
            <p className="mt-1 text-[11px] text-slate-400">
              Sign in with your work email or registered mobile number.
            </p>
          </div>

          <PasswordInput
            id="password"
            label="Password"
            value={password}
            onChange={(val) => {
              setPassword(val);
              if (fieldError === 'password') setFieldError(null);
            }}
            disabled={submitting}
            hasError={fieldError === 'password'}
          />

          <div className="flex items-center justify-between pt-0.5">
            <label className="inline-flex cursor-pointer items-center gap-2 text-xs font-medium text-slate-600 select-none">
              <input
                type="checkbox"
                checked={rememberMe}
                onChange={(e) => setRememberMe(e.target.checked)}
                className="h-4 w-4 rounded border-slate-300 text-[#2563EB] focus:ring-[#2563EB]"
              />
              <span>Remember me</span>
            </label>

            <button
              type="button"
              onClick={() => {
                setResetMode(true);
                setError(null);
                setSuccessInfo(null);
              }}
              className="text-xs font-semibold text-[#2563EB] transition hover:text-[#1D4ED8] hover:underline"
            >
              Forgot Password?
            </button>
          </div>

          <button
            type="submit"
            disabled={submitting}
            className="mt-2 flex w-full items-center justify-center gap-2 rounded-xl bg-[#2563EB] py-3 text-sm font-bold text-white shadow-[0_6px_18px_rgba(37,99,235,0.28)] transition hover:bg-[#1D4ED8] focus:outline-none focus-visible:ring-2 focus-visible:ring-[#2563EB] focus-visible:ring-offset-2 disabled:opacity-60"
          >
            {submitting ? (
              <>
                <Loader2 className="h-4 w-4 animate-spin" aria-hidden="true" />
                <span>Signing In...</span>
              </>
            ) : (
              <>
                <span>Sign In</span>
                <ArrowRight className="h-4 w-4" aria-hidden="true" />
              </>
            )}
          </button>

          <p className="pt-2 text-center text-[11px] text-slate-400">
            Authorized LIFTCRAFT WORKS staff & management only.
          </p>
        </form>
      ) : resetStage === 'request' ? (
        /* Forgot Password Step 1 */
        <form onSubmit={handleRequestReset} className="mt-6 space-y-4">
          <div>
            <label
              htmlFor="resetMobile"
              className="block text-xs font-semibold text-[#172033]"
            >
              Registered Mobile Number
            </label>
            <input
              id="resetMobile"
              type="tel"
              required
              disabled={submitting}
              value={resetMobile}
              onChange={(e) => setResetMobile(e.target.value)}
              placeholder="e.g. 9440409484"
              className="mt-1.5 w-full rounded-xl border border-slate-300/90 bg-[#F8FAFC] px-3.5 py-2.5 text-sm text-[#172033] focus:border-[#2563EB] focus:bg-white focus:outline-none focus:ring-2 focus:ring-[#2563EB]/15"
            />
          </div>

          <button
            type="submit"
            disabled={submitting}
            className="flex w-full items-center justify-center gap-2 rounded-xl bg-[#2563EB] py-2.5 text-sm font-bold text-white transition hover:bg-[#1D4ED8] disabled:opacity-60"
          >
            {submitting ? (
              <>
                <Loader2 className="h-4 w-4 animate-spin" aria-hidden="true" />
                <span>Requesting...</span>
              </>
            ) : (
              <span>Request Recovery Code</span>
            )}
          </button>

          <button
            type="button"
            onClick={() => {
              setResetMode(false);
              setError(null);
            }}
            className="flex w-full items-center justify-center gap-1.5 text-xs font-semibold text-slate-600 hover:text-[#071A32]"
          >
            <ArrowLeft className="h-3.5 w-3.5" aria-hidden="true" />
            <span>Back to Login</span>
          </button>
        </form>
      ) : (
        /* Forgot Password Step 2 */
        <form onSubmit={handleConfirmReset} className="mt-6 space-y-4">
          <div>
            <label
              htmlFor="resetToken"
              className="block text-xs font-semibold text-[#172033]"
            >
              Recovery Code
            </label>
            <input
              id="resetToken"
              type="text"
              required
              disabled={submitting}
              value={resetToken}
              onChange={(e) => setResetToken(e.target.value)}
              placeholder="Enter recovery code"
              className="mt-1.5 w-full rounded-xl border border-slate-300/90 bg-[#F8FAFC] px-3.5 py-2.5 text-sm text-[#172033] focus:border-[#2563EB] focus:bg-white focus:outline-none focus:ring-2 focus:ring-[#2563EB]/15"
            />
          </div>

          <PasswordInput
            id="newPassword"
            label="New Password (min 8 chars)"
            value={newPassword}
            onChange={setNewPassword}
            minLength={8}
            autoComplete="new-password"
            placeholder="Enter a strong new password"
            disabled={submitting}
          />

          <button
            type="submit"
            disabled={submitting}
            className="flex w-full items-center justify-center gap-2 rounded-xl bg-[#2563EB] py-2.5 text-sm font-bold text-white transition hover:bg-[#1D4ED8] disabled:opacity-60"
          >
            {submitting ? (
              <>
                <Loader2 className="h-4 w-4 animate-spin" aria-hidden="true" />
                <span>Updating Password...</span>
              </>
            ) : (
              <span>Reset Password</span>
            )}
          </button>

          <button
            type="button"
            onClick={() => {
              setResetStage('request');
              setError(null);
            }}
            className="flex w-full items-center justify-center gap-1.5 text-xs font-semibold text-slate-600 hover:text-[#071A32]"
          >
            <ArrowLeft className="h-3.5 w-3.5" aria-hidden="true" />
            <span>Back</span>
          </button>
        </form>
      )}
    </div>
  );
}
