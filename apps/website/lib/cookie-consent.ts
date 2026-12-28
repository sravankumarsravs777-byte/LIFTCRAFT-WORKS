
'use client';

import { useEffect, useState } from 'react';

export const CONSENT_KEY = 'lcw_cookie_consent_v2';
export const ATTRIBUTION_KEY = 'lcw_site_attribution_v1';
export const CONSENT_CHANGE = 'lcw:cookie-consent-change';
export const CONSENT_SETTINGS = 'lcw:cookie-settings';

const CONSENT_VERSION = 2 as const;
const CONSENT_LIFETIME = 180 * 24 * 60 * 60 * 1000;

export type ConsentChoices = {
  analytics: boolean;
  attribution: boolean;
  externalMedia: boolean;
};

export type CookieConsent = ConsentChoices & {
  version: typeof CONSENT_VERSION;
  expiresAt: number;
};

export const REJECT_OPTIONAL: ConsentChoices = {
  analytics: false,
  attribution: false,
  externalMedia: false,
};

export const ACCEPT_OPTIONAL: ConsentChoices = {
  analytics: true,
  attribution: true,
  externalMedia: true,
};

let sessionConsent: CookieConsent | null = null;
let storageWriteFailed = false;

export function parseConsent(
  raw: string | null,
  now = Date.now()
): CookieConsent | null {
  if (!raw) return null;

  try {
    const value = JSON.parse(raw);

    if (
      !value ||
      value.version !== CONSENT_VERSION ||
      !Number.isFinite(value.expiresAt) ||
      value.expiresAt <= now ||
      typeof value.analytics !== 'boolean' ||
      typeof value.attribution !== 'boolean' ||
      typeof value.externalMedia !== 'boolean'
    ) {
      return null;
    }

    return {
      version: CONSENT_VERSION,
      expiresAt: value.expiresAt,
      analytics: value.analytics,
      attribution: value.attribution,
      externalMedia: value.externalMedia,
    };
  } catch {
    return null;
  }
}

export function readCookieConsent(): CookieConsent | null {
  if (typeof window === 'undefined') return null;

  const fallback = () =>
    sessionConsent && sessionConsent.expiresAt > Date.now()
      ? sessionConsent
      : null;

  try {
    if (storageWriteFailed) return fallback();

    return parseConsent(
      window.localStorage.getItem(CONSENT_KEY)
    );
  } catch {
    return fallback();
  }
}

export function saveCookieConsent(
  choices: ConsentChoices
): CookieConsent {
  const consent: CookieConsent = {
    version: CONSENT_VERSION,
    expiresAt: Date.now() + CONSENT_LIFETIME,
    analytics: choices.analytics,
    attribution: choices.attribution,
    externalMedia: choices.externalMedia,
  };

  sessionConsent = consent;

  if (typeof window !== 'undefined') {
    try {
      window.localStorage.setItem(
        CONSENT_KEY,
        JSON.stringify(consent)
      );

      storageWriteFailed = false;

      window.localStorage.removeItem(
        'lcw_cookie_consent_v1'
      );
    } catch {
      storageWriteFailed = true;
    }

    if (!consent.attribution) {
      try {
        window.sessionStorage.removeItem(
          ATTRIBUTION_KEY
        );
      } catch {
        // Browser storage unavailable.
      }
    }

    window.dispatchEvent(new Event(CONSENT_CHANGE));
  }

  return consent;
}

export function openCookieSettings() {
  if (typeof window !== 'undefined') {
    window.dispatchEvent(new Event(CONSENT_SETTINGS));
  }
}

export function useCookieConsent() {
  const [state, setState] = useState<{
    ready: boolean;
    consent: CookieConsent | null;
  }>({
    ready: false,
    consent: null,
  });

  useEffect(() => {
    const update = () => {
      const consent = readCookieConsent();

      if (!consent?.attribution) {
        try {
          window.sessionStorage.removeItem(
            ATTRIBUTION_KEY
          );
        } catch {
          // Browser storage unavailable.
        }
      }

      setState({
        ready: true,
        consent,
      });
    };

    update();

    window.addEventListener(CONSENT_CHANGE, update);
    window.addEventListener('storage', update);

    return () => {
      window.removeEventListener(CONSENT_CHANGE, update);
      window.removeEventListener('storage', update);
    };
  }, []);

  return state;
}
