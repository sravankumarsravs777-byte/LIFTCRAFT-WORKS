'use client';

import React, { useState } from 'react';
import { LCW_BRAND } from '@lcw/shared';
import { BrandLogo } from '../../components/BrandLogo';
import { useAuth } from '../../hooks/useAuth';
import { fetchApi } from '../../modules/api-client';

export default function LoginPage() {
  const { login } = useAuth();
  const [identifier, setIdentifier] = useState('');
  const [password, setPassword] = useState('');
  const [error, setError] = useState<string | null>(null);
  const [submitting, setSubmitting] = useState(false);

  const [resetMode, setResetMode] = useState(false);
  const [resetMobile, setResetMobile] = useState('');
  const [resetToken, setResetToken] = useState('');
  const [newPassword, setNewPassword] = useState('');
  const [resetStage, setResetStage] = useState<'request' | 'confirm'>('request');
  const [resetInfo, setResetInfo] = useState<string | null>(null);

  async function handleLogin(e: React.FormEvent) {
    e.preventDefault();
    setError(null);
    setSubmitting(true);
    try {
      await login(identifier.trim(), password);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to sign in');
    } finally {
      setSubmitting(false);
    }
  }

  async function handleRequestReset(e: React.FormEvent) {
    e.preventDefault();
    setError(null);
    setResetInfo(null);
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
      setResetInfo(
        'If this mobile number is registered, a recovery code has been issued.',
      );
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Request failed');
    }
  }

  async function handleConfirmReset(e: React.FormEvent) {
    e.preventDefault();
    setError(null);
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
      setResetInfo('Password updated. You may now sign in.');
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Reset failed');
    }
  }

  return (
    <main className="flex min-h-screen items-center justify-center bg-lcw-bg px-4 py-12">
      <div className="w-full max-w-md rounded-xl border border-slate-200 bg-lcw-white p-8 shadow-sm">
        <div className="flex flex-col items-center text-center">
          <BrandLogo />
          <p className="mt-4 text-xs font-bold uppercase tracking-widest text-lcw-blue">
            {LCW_BRAND.SHORT_NAME} Internal CRM
          </p>
          <h1 className="mt-1 text-2xl font-bold text-lcw-navy">
            {resetMode ? 'Recover Account Password' : 'Admin & Staff Sign In'}
          </h1>
        </div>

        {error && (
          <div className="mt-4 rounded-lg border border-lcw-navy/20 bg-lcw-bg px-4 py-2.5 text-xs font-semibold text-lcw-navy">
            {error}
          </div>
        )}
        {resetInfo && (
          <div className="mt-4 rounded-lg border border-lcw-blue/30 bg-lcw-bg px-4 py-2.5 text-xs font-semibold text-lcw-blue">
            {resetInfo}
          </div>
        )}

        {!resetMode ? (
          <form onSubmit={handleLogin} className="mt-6 space-y-4">
            <div>
              <label
                htmlFor="identifier"
                className="block text-xs font-bold uppercase tracking-wider text-lcw-navy"
              >
                Mobile Number or Email
              </label>
              <input
                id="identifier"
                type="text"
                required
                value={identifier}
                onChange={(e) => setIdentifier(e.target.value)}
                placeholder="9876500001 or admin@liftcraftworks.in"
                className="mt-1.5 w-full rounded-lg border border-slate-300 px-3.5 py-2.5 text-sm text-lcw-navy focus:border-lcw-blue focus:outline-none"
              />
            </div>

            <div>
              <label
                htmlFor="password"
                className="block text-xs font-bold uppercase tracking-wider text-lcw-navy"
              >
                Password
              </label>
              <input
                id="password"
                type="password"
                required
                value={password}
                onChange={(e) => setPassword(e.target.value)}
                placeholder="Enter your password"
                className="mt-1.5 w-full rounded-lg border border-slate-300 px-3.5 py-2.5 text-sm text-lcw-navy focus:border-lcw-blue focus:outline-none"
              />
            </div>

            <button
              type="submit"
              disabled={submitting}
              className="w-full rounded-lg bg-lcw-navy py-2.5 text-sm font-bold text-lcw-white transition-opacity hover:opacity-95 disabled:opacity-60"
            >
              {submitting ? 'Signing In...' : 'Sign In to CRM'}
            </button>

            <div className="text-center">
              <button
                type="button"
                onClick={() => {
                  setResetMode(true);
                  setError(null);
                }}
                className="text-xs font-semibold text-lcw-blue hover:underline"
              >
                Forgot password?
              </button>
            </div>
          </form>
        ) : resetStage === 'request' ? (
          <form onSubmit={handleRequestReset} className="mt-6 space-y-4">
            <div>
              <label className="block text-xs font-bold uppercase tracking-wider text-lcw-navy">
                Registered Mobile Number
              </label>
              <input
                type="tel"
                required
                value={resetMobile}
                onChange={(e) => setResetMobile(e.target.value)}
                className="mt-1.5 w-full rounded-lg border border-slate-300 px-3.5 py-2.5 text-sm focus:border-lcw-blue focus:outline-none"
              />
            </div>
            <button
              type="submit"
              className="w-full rounded-lg bg-lcw-blue py-2.5 text-sm font-bold text-lcw-white"
            >
              Request Recovery Code
            </button>
            <button
              type="button"
              onClick={() => setResetMode(false)}
              className="w-full text-xs font-semibold text-slate-600 hover:underline"
            >
              Back to Login
            </button>
          </form>
        ) : (
          <form onSubmit={handleConfirmReset} className="mt-6 space-y-4">
            <div>
              <label className="block text-xs font-bold uppercase tracking-wider text-lcw-navy">
                Recovery Code
              </label>
              <input
                type="text"
                required
                value={resetToken}
                onChange={(e) => setResetToken(e.target.value)}
                className="mt-1.5 w-full rounded-lg border border-slate-300 px-3.5 py-2.5 text-sm focus:border-lcw-blue focus:outline-none"
              />
            </div>
            <div>
              <label className="block text-xs font-bold uppercase tracking-wider text-lcw-navy">
                New Password (min 8 chars)
              </label>
              <input
                type="password"
                required
                minLength={8}
                value={newPassword}
                onChange={(e) => setNewPassword(e.target.value)}
                className="mt-1.5 w-full rounded-lg border border-slate-300 px-3.5 py-2.5 text-sm focus:border-lcw-blue focus:outline-none"
              />
            </div>
            <button
              type="submit"
              className="w-full rounded-lg bg-lcw-blue py-2.5 text-sm font-bold text-lcw-white"
            >
              Reset Password
            </button>
          </form>
        )}
      </div>
    </main>
  );
}
