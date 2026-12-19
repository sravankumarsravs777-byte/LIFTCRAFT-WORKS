import { getMobileApiBaseUrl, mobileApiFetch } from './api-client';
import { secureStorage } from './secure-storage';

async function key(mobile: string): Promise<string> {
  return 'lcw_device_pin:' + await getMobileApiBaseUrl() + ':' + mobile.replace(/\D/g, '').slice(-10);
}

export async function saveRegistrationDevicePin(mobile: string, deviceSecret: string): Promise<void> {
  if (!secureStorage.isDeviceBacked() || deviceSecret.length < 32) throw new Error('Secure device enrollment unavailable.');
  const storageKey = await key(mobile);
  await secureStorage.setItem(storageKey, deviceSecret);
  if (await secureStorage.getItem(storageKey) !== deviceSecret) throw new Error('PIN could not be saved on this phone. Contact LCW for a reset invitation.');
}

export async function activateDevicePin(token: string, pin: string): Promise<string> {
  if (!secureStorage.isDeviceBacked()) throw new Error('Secure device storage unavailable.');
  if (!/^\d{6}$/.test(pin)) throw new Error('Enter a six-digit PIN.');
  const response = await mobileApiFetch<{ setupComplete: boolean; mobile: string; deviceSecret: string }>('/auth/technician/setup-pin', { method: 'POST', body: JSON.stringify({ token, pin }) });
  if (!response.setupComplete || !response.mobile || !response.deviceSecret) throw new Error('PIN enrollment failed.');
  await secureStorage.setItem(await key(response.mobile), response.deviceSecret);
  if (await secureStorage.getItem(await key(response.mobile)) !== response.deviceSecret) throw new Error('Secure device enrollment could not be saved. Contact LCW for a new invite.');
  return response.mobile;
}

export async function getPinDeviceSecret(mobile: string): Promise<string> {
  const secret = await secureStorage.getItem(await key(mobile));
  if (!secret) throw new Error('Register with your PIN on this phone, or contact LCW for a PIN reset invitation.');
  return secret;
}

