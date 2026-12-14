export type SupportedLanguage = 'en' | 'te' | 'hi';

export interface LanguageOptionMeta {
  code: SupportedLanguage;
  /** Display format requested across Language Selection UI */
  displayLabel: string;
  nativeName: string;
  englishName: string;
  shortGlyph: string;
}

export const DEFAULT_LANGUAGE: SupportedLanguage = 'en';

export const LANGUAGE_OPTIONS: readonly LanguageOptionMeta[] = [
  {
    code: 'en',
    displayLabel: 'English',
    nativeName: 'English',
    englishName: 'English',
    shortGlyph: 'EN',
  },
  {
    code: 'te',
    displayLabel: 'తెలుగు Telugu',
    nativeName: 'తెలుగు',
    englishName: 'Telugu',
    shortGlyph: 'తె',
  },
  {
    code: 'hi',
    displayLabel: 'हिन्दी Hindi',
    nativeName: 'हिन्दी',
    englishName: 'Hindi',
    shortGlyph: 'हि',
  },
] as const;

export function normalizeSupportedLanguage(
  value?: string | null,
): SupportedLanguage | null {
  if (!value || typeof value !== 'string') return null;
  const clean = value.trim().toLowerCase();
  if (!clean) return null;
  if (clean === 'en' || clean.startsWith('en-') || clean.startsWith('en_') || clean === 'english') {
    return 'en';
  }
  if (clean === 'te' || clean.startsWith('te-') || clean.startsWith('te_') || clean === 'telugu' || clean.includes('తెలుగు')) {
    return 'te';
  }
  if (clean === 'hi' || clean.startsWith('hi-') || clean.startsWith('hi_') || clean === 'hindi' || clean.includes('हिन्दी')) {
    return 'hi';
  }
  return null;
}

export function getLanguageMeta(code: SupportedLanguage): LanguageOptionMeta {
  return (
    LANGUAGE_OPTIONS.find((item) => item.code === code) || LANGUAGE_OPTIONS[0]
  );
}
