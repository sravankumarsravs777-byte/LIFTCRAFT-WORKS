import { NativeModules } from 'react-native';

interface NativeSecureStorage {
  setItem(key: string, value: string): Promise<boolean>;
  getItem(key: string): Promise<string | null>;
  removeItem(key: string): Promise<boolean>;
}

const memoryFallback = new Map<string, string>();
const nativeModule = NativeModules.LcwSecureStorage as
  | NativeSecureStorage
  | undefined;

export const secureStorage = {
  isDeviceBacked(): boolean { return Boolean(nativeModule?.setItem && nativeModule?.getItem); },
  async setItem(key: string, value: string): Promise<void> {
    if (nativeModule?.setItem) {
      await nativeModule.setItem(key, value);
      return;
    }
    memoryFallback.set(key, value);
  },

  async getItem(key: string): Promise<string | null> {
    if (nativeModule?.getItem) {
      return nativeModule.getItem(key);
    }
    return memoryFallback.get(key) ?? null;
  },

  async removeItem(key: string): Promise<void> {
    if (nativeModule?.removeItem) {
      await nativeModule.removeItem(key);
      return;
    }
    memoryFallback.delete(key);
  },
};
