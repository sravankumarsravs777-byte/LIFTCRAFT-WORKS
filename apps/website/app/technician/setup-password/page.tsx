'use client';

import React, { useEffect, useState } from 'react';
import Link from 'next/link';
import { LCWInlineLoader } from '../../../components/loaders/LcwLoaders';
import { resolveWebsiteApiBaseUrl } from '../../../lib/api-base';
import { LCW_CONTACT } from '../../../lib/contact-config';

export default function TechnicianSetupPasswordPage() {
  const [token, setToken] = useState('');
  const [tokenChecked, setTokenChecked] = useState(false);
  const [password, setPassword] = useState('');
  const [confirmPassword, setConfirmPassword] = useState('');
  const [showPassword, setShowPassword] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [completed, setCompleted] = useState(false);

  useEffect(() => {
    const params = new URLSearchParams(window.location.search);
    const urlToken = (params.get('token') || '').trim();
    setToken(urlToken);
    setTokenChecked(true);
  }, []);

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    setError(null);

    if (!token || token.length < 32) {
      setError(
        'Your setup link is missing or incomplete. Please use the exact link shared by LCW Super Admin after your technician approval.',
      );
      return;
    }
    if (password.length < 12) {
      setError('Password must be at least 12 characters long.');
      return;
    }
    if (password.length > 128) {
      setError('Password must not exceed 128 characters.');
      return;
    }
    if (password !== confirmPassword) {
      setError('Password and Confirm Password do not match.');
      return;
    }

    setSubmitting(true);
    try {
      const res = await fetch(
        `${resolveWebsiteApiBaseUrl()}/auth/technician/setup-password`,
        {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ token, password }),
        },
      );
      const json = (await res.json().catch(() => ({}))) as {
        success?: boolean;
        message?: string | string[];
      };

      if (!res.ok || json.success === false) {
        const msg = Array.isArray(json.message)
          ? json.message.join(', ')
          : json.message;
        throw new Error(
          msg || 'Unable to set password. The setup link may have expired.',
        );
      }

      setCompleted(true);
      setPassword('');
      setConfirmPassword('');
    } catch (err) {
      setError(
        err instanceof Error
          ? err.message
          : 'Unable to reach the LCW server. Please try again.',
      );
    } finally {
      setSubmitting(false);
    }
  }

  return (
    <div>
      <section className="bg-lcw-navy py-14 text-lcw-white">
        <div className="mx-auto max-w-7xl px-4 sm:px-6 lg:px-8">
          <p className="text-xs font-bold uppercase tracking-widest text-blue-400">
            LCW Technician Onboarding
          </p>
          <h1 className="mt-2 text-3xl font-extrabold sm:text-4xl">
            Set Your Technician App Password
          </h1>
          <p className="mt-3 max-w-2xl text-base text-slate-300">
            Complete your {LCW_CONTACT.companyName} technician account activation
            to sign in on the LCW Technician Android application.
          </p>
        </div>
      </section>

      <section className="mx-auto max-w-xl px-4 py-12 sm:px-6 lg:px-8">
        <div className="rounded-2xl border border-slate-200 bg-lcw-white p-6 shadow-sm sm:p-8">
          {!tokenChecked ? (
            <div className="flex justify-center py-6">
              <LCWInlineLoader size="sm" message="Validating setup link..." />
            </div>
          ) : completed ? (
            <div className="space-y-4">
              <div className="rounded-xl border border-emerald-200 bg-emerald-50 p-4 text-sm text-emerald-900">
                <p className="font-bold">Password Activated Successfully</p>
                <p className="mt-1">
                  Your technician login password is now set. Open the LCW
                  Technician Android app and sign in using your registered
                  10-digit mobile number and your new password.
                </p>
              </div>
              <div className="flex flex-wrap items-center gap-3 pt-2">
                <Link
                  href="/"
                  className="rounded-lg bg-lcw-navy px-5 py-2.5 text-sm font-bold text-lcw-white transition-opacity hover:opacity-90"
                >
                  Back to Home
                </Link>
                <Link
                  href="/contact"
                  className="rounded-lg border border-slate-300 px-5 py-2.5 text-sm font-semibold text-lcw-navy hover:bg-lcw-bg"
                >
                  Need Support?
                </Link>
              </div>
            </div>
          ) : !token || token.length < 32 ? (
            <div className="space-y-4">
              <div className="rounded-xl border border-amber-200 bg-amber-50 p-4 text-sm text-amber-900">
                <p className="font-bold">Invalid or Missing Setup Token</p>
                <p className="mt-1">
                  This page requires the secure onboarding link generated when
                  the LCW Super Admin approves your technician registration.
                  Please request a fresh setup link from {LCW_CONTACT.companyName}.
                </p>
              </div>
              <p className="text-sm text-slate-600">
                Need help? Call{' '}
                <a
                  href={LCW_CONTACT.phoneHref}
                  className="font-semibold text-lcw-blue hover:underline"
                >
                  {LCW_CONTACT.phone}
                </a>{' '}
                or email{' '}
                <a
                  href={LCW_CONTACT.emailHref}
                  className="font-semibold text-lcw-blue hover:underline"
                >
                  {LCW_CONTACT.email}
                </a>
                .
              </p>
            </div>
          ) : (
            <form onSubmit={handleSubmit} className="space-y-5">
              <div>
                <h2 className="text-lg font-bold text-lcw-navy">
                  Create Account Password
                </h2>
                <p className="mt-1 text-xs text-slate-500">
                  Choose a strong password of at least 12 characters. This setup
                  link can only be used once.
                </p>
              </div>

              {error && (
                <div
                  role="alert"
                  className="rounded-lg border border-red-200 bg-red-50 px-4 py-3 text-sm font-medium text-red-800"
                >
                  {error}
                </div>
              )}

              <div>
                <label
                  htmlFor="tech-password"
                  className="block text-xs font-semibold uppercase tracking-wider text-lcw-navy"
                >
                  New Password *
                </label>
                <input
                  id="tech-password"
                  type={showPassword ? 'text' : 'password'}
                  required
                  minLength={12}
                  maxLength={128}
                  autoComplete="new-password"
                  value={password}
                  onChange={(e) => setPassword(e.target.value)}
                  placeholder="Minimum 12 characters"
                  className="mt-1.5 w-full rounded-lg border border-slate-300 bg-lcw-white px-3.5 py-2.5 text-sm text-lcw-navy focus:border-lcw-blue focus:outline-none"
                />
              </div>

              <div>
                <label
                  htmlFor="tech-confirm-password"
                  className="block text-xs font-semibold uppercase tracking-wider text-lcw-navy"
                >
                  Confirm Password *
                </label>
                <input
                  id="tech-confirm-password"
                  type={showPassword ? 'text' : 'password'}
                  required
                  minLength={12}
                  maxLength={128}
                  autoComplete="new-password"
                  value={confirmPassword}
                  onChange={(e) => setConfirmPassword(e.target.value)}
                  placeholder="Re-enter your password"
                  className="mt-1.5 w-full rounded-lg border border-slate-300 bg-lcw-white px-3.5 py-2.5 text-sm text-lcw-navy focus:border-lcw-blue focus:outline-none"
                />
              </div>

              <label className="flex cursor-pointer items-center gap-2 text-xs text-slate-600">
                <input
                  type="checkbox"
                  checked={showPassword}
                  onChange={(e) => setShowPassword(e.target.checked)}
                  className="h-4 w-4 rounded border-slate-300 text-lcw-blue"
                />
                Show passwords
              </label>

              <div className="flex flex-wrap items-center gap-3 pt-1">
                <button
                  type="submit"
                  disabled={submitting}
                  className="w-full rounded-lg bg-lcw-blue px-6 py-3 text-sm font-bold text-lcw-white transition-opacity hover:opacity-90 disabled:opacity-60 sm:w-auto"
                >
                  {submitting ? 'Activating Account...' : 'Activate Password'}
                </button>
                {submitting && (
                  <LCWInlineLoader size="xs" message="Saving password..." />
                )}
              </div>
            </form>
          )}
        </div>
      </section>
    </div>
  );
}
