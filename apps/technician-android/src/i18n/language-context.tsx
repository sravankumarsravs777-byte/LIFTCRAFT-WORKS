import React, {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useState,
} from 'react';
import { useTranslation } from 'react-i18next';
import { useTechnicianAuth } from '../services/auth-context';
import i18n, { getActiveLanguage } from './index';
import {
  getTechnicianLanguagePreference,
  hasCompletedLanguageSetup,
  markLanguageSetupCompleted,
  saveTechnicianLanguagePreference,
} from './language-storage';
import { DEFAULT_LANGUAGE, SupportedLanguage } from './types';

interface LanguageContextValue {
  language: SupportedLanguage;
  ready: boolean;
  setupCompleted: boolean;
  setLanguage: (next: SupportedLanguage) => Promise<void>;
  dismissFirstTimeSetup: (selected?: SupportedLanguage) => Promise<void>;
}

const LanguageContext = createContext<LanguageContextValue | null>(null);

export function LanguageProvider({ children }: { children: React.ReactNode }) {
  const { session, initializing } = useTechnicianAuth();
  const [language, setLanguageState] = useState<SupportedLanguage>(
    getActiveLanguage(),
  );
  const [ready, setReady] = useState(false);
  const [setupCompleted, setSetupCompleted] = useState(true);

  const technicianId = session?.technicianId || null;
  const profilePreferredLanguage = session?.preferredLanguage || null;

  useEffect(() => {
    if (initializing) return;
    let cancelled = false;

    Promise.all([
      getTechnicianLanguagePreference(technicianId, profilePreferredLanguage),
      hasCompletedLanguageSetup(),
    ])
      .then(async ([resolvedLang, isSetupDone]) => {
        if (cancelled) return;
        if (i18n.language !== resolvedLang) {
          await i18n.changeLanguage(resolvedLang);
        }
        setLanguageState(resolvedLang);
        setSetupCompleted(technicianId ? true : isSetupDone);
        setReady(true);
      })
      .catch(() => {
        if (!cancelled) {
          setLanguageState(DEFAULT_LANGUAGE);
          setReady(true);
        }
      });

    return () => {
      cancelled = true;
    };
  }, [initializing, technicianId, profilePreferredLanguage]);

  const setLanguage = useCallback(
    async (next: SupportedLanguage) => {
      if (i18n.language !== next) {
        await i18n.changeLanguage(next);
      }
      setLanguageState(next);
      setSetupCompleted(true);
      await saveTechnicianLanguagePreference(next, technicianId);
    },
    [technicianId],
  );

  const dismissFirstTimeSetup = useCallback(
    async (selected?: SupportedLanguage) => {
      if (selected) {
        await setLanguage(selected);
        return;
      }
      setSetupCompleted(true);
      await markLanguageSetupCompleted();
    },
    [setLanguage],
  );

  const value = useMemo<LanguageContextValue>(
    () => ({
      language,
      ready,
      setupCompleted,
      setLanguage,
      dismissFirstTimeSetup,
    }),
    [language, ready, setupCompleted, setLanguage, dismissFirstTimeSetup],
  );

  return (
    <LanguageContext.Provider value={value}>{children}</LanguageContext.Provider>
  );
}

export function useAppLanguage(): LanguageContextValue {
  const ctx = useContext(LanguageContext);
  const { i18n: reactI18n } = useTranslation();

  if (ctx) return ctx;

  // Fallback when a component/screen is rendered directly in unit tests without LanguageProvider
  const currentLang: SupportedLanguage =
    reactI18n.language === 'te' || reactI18n.language === 'hi'
      ? reactI18n.language
      : 'en';

  return {
    language: currentLang,
    ready: true,
    setupCompleted: true,
    setLanguage: async (next: SupportedLanguage) => {
      await i18n.changeLanguage(next);
      await saveTechnicianLanguagePreference(next, null);
    },
    dismissFirstTimeSetup: async () => {
      await markLanguageSetupCompleted();
    },
  };
}
