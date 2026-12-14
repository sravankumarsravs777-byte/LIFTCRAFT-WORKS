import Geolocation from '@react-native-community/geolocation';
import { PermissionsAndroid, Platform } from 'react-native';
import { translate } from '../i18n';

export type GpsCaptureResult =
  | {
      ok: true;
      latitude: number;
      longitude: number;
      accuracyMeters: number;
      capturedAt: string;
    }
  | {
      ok: false;
      failureReason: 'PERMISSION_DENIED' | 'GPS_DISABLED' | 'TIMEOUT' | 'UNKNOWN';
      message: string;
    };

export async function captureSingleGpsFix(): Promise<GpsCaptureResult> {
  if (Platform.OS === 'android') {
    const granted = await PermissionsAndroid.request(
      PermissionsAndroid.PERMISSIONS.ACCESS_FINE_LOCATION,
      {
        title: translate('field.gps.permissionTitle'),
        message: translate('field.gps.permissionMessage'),
        buttonPositive: translate('field.gps.allow'),
        buttonNegative: translate('field.gps.deny'),
      },
    );

    if (granted !== PermissionsAndroid.RESULTS.GRANTED) {
      return {
        ok: false,
        failureReason: 'PERMISSION_DENIED',
        message: translate('field.gps.permissionDenied'),
      };
    }
  }

  return new Promise((resolve) => {
    Geolocation.getCurrentPosition(
      (pos) => {
        resolve({
          ok: true,
          latitude: pos.coords.latitude,
          longitude: pos.coords.longitude,
          accuracyMeters: Math.round(pos.coords.accuracy || 0),
          capturedAt: new Date(pos.timestamp || Date.now()).toISOString(),
        });
      },
      (err) => {
        const failureReason =
          err.code === 1
            ? 'PERMISSION_DENIED'
            : err.code === 2
              ? 'GPS_DISABLED'
              : err.code === 3
                ? 'TIMEOUT'
                : 'UNKNOWN';
        resolve({
          ok: false,
          failureReason,
          message: err.message || translate('field.gps.unavailable'),
        });
      },
      {
        enableHighAccuracy: true,
        timeout: 15000,
        maximumAge: 10000,
      },
    );
  });
}
