
'use client';

import { useEffect, useState } from 'react';
import Link from 'next/link';
import {
  ACCEPT_OPTIONAL,
  CONSENT_SETTINGS,
  REJECT_OPTIONAL,
  openCookieSettings,
  readCookieConsent,
  saveCookieConsent,
  useCookieConsent,
  type ConsentChoices,
} from '../lib/cookie-consent';

const options: Array<{
  key: keyof ConsentChoices;
  name: string;
  description: string;
}> = [
  {
    key: 'analytics',
    name: 'Analytics',
    description:
      'Allow Google Analytics 4 and LCW blog visit tracking to help us understand website usage, visitor interactions, traffic sources and website performance.',
  },
  {
    key: 'attribution',
    name: 'Enquiry attribution',
    description:
      'Include referral and campaign information with an enquiry you submit.',
  },
  {
    key: 'externalMedia',
    name: 'External videos',
    description:
      'Allow YouTube embeds when you choose to play a video. The provider may receive connection information.',
  },
];

const button =
  'min-h-[44px] rounded-xl px-4 py-2.5 text-sm font-semibold focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-lcw-blue';

export function CookieSettingsButton({
  className = '',
}: {
  className?: string;
}) {
  return (
    <button
      type="button"
      onClick={openCookieSettings}
      className={className}
    >
      Cookie settings
    </button>
  );
}

export function CookieConsentBanner() {
  const { ready, consent } = useCookieConsent();
  const [settingsOpen, setSettingsOpen] = useState(false);
  const [customize, setCustomize] = useState(false);
  const [choices, setChoices] =
    useState<ConsentChoices>(REJECT_OPTIONAL);

  useEffect(() => {
    const show = () => {
      setChoices(readCookieConsent() ?? REJECT_OPTIONAL);
      setSettingsOpen(true);
      setCustomize(true);
    };

    window.addEventListener(CONSENT_SETTINGS, show);

    return () =>
      window.removeEventListener(CONSENT_SETTINGS, show);
  }, []);

  if (!ready || (consent && !settingsOpen)) return null;

  const save = (next: ConsentChoices) => {
    saveCookieConsent(next);
    setSettingsOpen(false);
    setCustomize(false);
  };

  return (
    <aside
      aria-labelledby="lcw-cookie-heading"
      className="fixed inset-x-2 bottom-2 z-[90] mx-auto max-h-[calc(100dvh-1rem)] max-w-6xl overflow-y-auto rounded-2xl border border-slate-200 bg-white p-4 text-lcw-navy shadow-2xl sm:inset-x-5 sm:bottom-5 sm:p-6"
    >
      <div className="flex flex-col gap-4 lg:flex-row lg:items-center lg:justify-between">
        <div className="max-w-2xl">
          <h2
            id="lcw-cookie-heading"
            className="text-lg font-extrabold"
          >
            Your privacy, your choice
          </h2>

          <p className="mt-1 text-sm leading-relaxed text-slate-600">
            We remember your preferences on this device.
            Optional analytics, including Google Analytics,
            enquiry attribution and external videos are enabled
            only with your permission.{' '}
            <Link
              className="font-semibold text-lcw-blue underline"
              href="/privacy-policy#cookie-policy"
            >
              Cookie policy
            </Link>
          </p>
        </div>

        <div className="grid shrink-0 grid-cols-2 gap-2 sm:flex sm:flex-wrap">
          <button
            type="button"
            onClick={() => {
              setChoices(consent ?? REJECT_OPTIONAL);
              setCustomize(value => !value);
            }}
            aria-expanded={customize}
            aria-controls="lcw-cookie-options"
            className={`${button} col-span-2 border border-slate-300 bg-slate-50 text-lcw-navy hover:bg-slate-100`}
          >
            Customize
          </button>

          <button
            type="button"
            onClick={() => save(REJECT_OPTIONAL)}
            className={`${button} bg-lcw-navy text-white hover:bg-lcw-navy-light`}
          >
            Reject All
          </button>

          <button
            type="button"
            onClick={() => save(ACCEPT_OPTIONAL)}
            className={`${button} bg-lcw-blue text-white hover:bg-blue-700`}
          >
            Accept All
          </button>
        </div>
      </div>

      {customize && (
        <div
          id="lcw-cookie-options"
          className="mt-4 border-t border-slate-200 pt-4"
        >
          <div className="grid gap-2 sm:grid-cols-2">
            <div className="rounded-xl border border-slate-200 p-3">
              <p className="text-sm font-bold">
                Necessary
                <span className="ml-2 text-xs font-medium text-emerald-700">
                  Always active
                </span>
              </p>

              <p className="mt-1 text-xs leading-relaxed text-slate-600">
                Store your privacy choice and support essential
                site and enquiry functions.
              </p>
            </div>

            {options.map(option => (
              <label
                key={option.key}
                className="flex cursor-pointer items-start gap-3 rounded-xl border border-slate-200 p-3"
              >
                <input
                  type="checkbox"
                  checked={choices[option.key]}
                  onChange={event =>
                    setChoices(current => ({
                      ...current,
                      [option.key]: event.target.checked,
                    }))
                  }
                  className="mt-1 h-5 w-5 shrink-0 accent-lcw-blue"
                />

                <span>
                  <span className="block text-sm font-bold">
                    {option.name}
                  </span>

                  <span className="mt-1 block text-xs leading-relaxed text-slate-600">
                    {option.description}
                  </span>
                </span>
              </label>
            ))}
          </div>

          <div className="mt-3 flex justify-end gap-2">
            {consent && (
              <button
                type="button"
                onClick={() => {
                  setCustomize(false);
                  setSettingsOpen(false);
                }}
                className={`${button} border border-slate-300`}
              >
                Cancel
              </button>
            )}

            <button
              type="button"
              onClick={() => save(choices)}
              className={`${button} bg-lcw-blue text-white hover:bg-blue-700`}
            >
              Save preferences
            </button>
          </div>
        </div>
      )}
    </aside>
  );
}
