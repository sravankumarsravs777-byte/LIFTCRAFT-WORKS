import { secureStorage } from '../services/secure-storage';
import {
  DEFAULT_LANGUAGE,
  normalizeSupportedLanguage,
  SupportedLanguage,
} from './types';

const DEVICE_LANGUAGE_KEY = 'lcw_tech_lang_device';
const SETUP_COMPLETED_KEY = 'lcw_tech_lang_setup_done';
const USER_LANGUAGE_PREFIX = 'lcw_tech_lang_user_';

export function buildUserLanguageKey(technicianId: string): string {
  return `${USER_LANGUAGE_PREFIX}${technicianId.trim()}`;
}

export async function getDeviceLanguagePreference(): Promise<SupportedLanguage> {
  const raw = await secureStorage.getItem(DEVICE_LANGUAGE_KEY).catch(() => null);
  return normalizeSupportedLanguage(raw) || DEFAULT_LANGUAGE;
}

export async function setDeviceLanguagePreference(
  language: SupportedLanguage,
): Promise<void> {
  await secureStorage.setItem(DEVICE_LANGUAGE_KEY, language);
}

export async function hasCompletedLanguageSetup(): Promise<boolean> {
  const raw = await secureStorage.getItem(SETUP_COMPLETED_KEY).catch(() => null);
  return raw === 'true';
}

export async function markLanguageSetupCompleted(): Promise<void> {
  await secureStorage.setItem(SETUP_COMPLETED_KEY, 'true');
}

export async function getTechnicianLanguagePreference(
  technicianId?: string | null,
  profilePreferredLanguage?: string | null,
): Promise<SupportedLanguage> {
  if (technicianId) {
    const localUserRaw = await secureStorage
      .getItem(buildUserLanguageKey(technicianId))
      .catch(() => null);
    const localUserLang = normalizeSupportedLanguage(localUserRaw);
    if (localUserLang) {
      return localUserLang;
    }

    // Restore from technician profile when available (e.g. login on another device)
    const profileLang = normalizeSupportedLanguage(profilePreferredLanguage);
    if (profileLang) {
      await secureStorage
        .setItem(buildUserLanguageKey(technicianId), profileLang)
        .catch(() => {});
      return profileLang;
    }

    // Independent per-technician default is English unless this user picked a preference
    return DEFAULT_LANGUAGE;
  }

  return getDeviceLanguagePreference();
}

export async function saveTechnicianLanguagePreference(
  language: SupportedLanguage,
  technicianId?: string | null,
): Promise<void> {
  if (technicianId) {
    await secureStorage.setItem(buildUserLanguageKey(technicianId), language);
  }
  await secureStorage.setItem(DEVICE_LANGUAGE_KEY, language);
  await secureStorage.setItem(SETUP_COMPLETED_KEY, 'true');
}
