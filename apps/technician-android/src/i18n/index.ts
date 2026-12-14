import i18n, { TFunction } from 'i18next';
import { initReactI18next } from 'react-i18next';
import en from './locales/en.json';
import hi from './locales/hi.json';
import te from './locales/te.json';
import { DEFAULT_LANGUAGE, SupportedLanguage } from './types';

export const resources = {
  en: { translation: en },
  te: { translation: te },
  hi: { translation: hi },
} as const;

if (!i18n.isInitialized) {
  i18n.use(initReactI18next).init({
    resources,
    lng: DEFAULT_LANGUAGE,
    fallbackLng: DEFAULT_LANGUAGE,
    supportedLngs: ['en', 'te', 'hi'],
    interpolation: {
      escapeValue: false,
    },
    react: {
      useSuspense: false,
    },
  });
}

export function translate(
  key: string,
  options?: Record<string, string | number>,
): string {
  return options ? String(i18n.t(key, options as never)) : String(i18n.t(key));
}

export function getActiveLanguage(): SupportedLanguage {
  const current = i18n.language;
  if (current === 'te' || current === 'hi') return current;
  return 'en';
}

export function formatStatusLabel(
  rawStatus: string | undefined | null,
  tFn?: TFunction<'translation', undefined>,
): string {
  if (!rawStatus) return '';
  const normalized = rawStatus.trim().toUpperCase().replace(/[\s-]+/g, '_');
  const key = `statuses.${normalized}`;
  const translated = tFn
    ? String(tFn(key, { defaultValue: '' }))
    : String(i18n.t(key, { defaultValue: '' }));
  if (translated) return translated;
  return rawStatus.replace(/_/g, ' ');
}

export default i18n;
