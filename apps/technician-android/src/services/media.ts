import { PermissionsAndroid, Platform } from 'react-native';
import {
  Asset,
  ImagePickerResponse,
  launchCamera,
  launchImageLibrary,
} from 'react-native-image-picker';

export interface PickedImageFile {
  uri: string;
  fileName: string;
  mimeType: string;
  fileSize?: number;
}

function toPickedFile(asset: Asset): PickedImageFile | null {
  if (!asset.uri) return null;
  return {
    uri: asset.uri,
    fileName: asset.fileName || `lcw-${Date.now()}.jpg`,
    mimeType: asset.type || 'image/jpeg',
    fileSize: asset.fileSize,
  };
}

function extractAsset(res: ImagePickerResponse): PickedImageFile | null {
  if (res.didCancel || res.errorCode || !res.assets?.[0]?.uri) {
    return null;
  }
  return toPickedFile(res.assets[0]);
}

export async function requestCameraPermission(): Promise<boolean> {
  if (Platform.OS !== 'android') return true;
  const granted = await PermissionsAndroid.request(
    PermissionsAndroid.PERMISSIONS.CAMERA,
    {
      title: 'Camera Permission Required',
      message:
        'LIFTCRAFT WORKS uses your camera only when capturing site photos, KYC documents, or scanning QR asset tags.',
      buttonPositive: 'Allow',
      buttonNegative: 'Deny',
    },
  );
  return granted === PermissionsAndroid.RESULTS.GRANTED;
}

export async function pickFromCamera(): Promise<PickedImageFile | null> {
  const allowed = await requestCameraPermission();
  if (!allowed) return null;

  const res = await launchCamera({
    mediaType: 'photo',
    quality: 0.8,
    maxWidth: 1600,
    maxHeight: 1600,
  });
  return extractAsset(res);
}

export async function pickFromGallery(): Promise<PickedImageFile | null> {
  const res = await launchImageLibrary({
    mediaType: 'photo',
    quality: 0.8,
    maxWidth: 1600,
    maxHeight: 1600,
  });
  return extractAsset(res);
}

export async function pickMultipleFromGallery(
  selectionLimit = 5,
): Promise<PickedImageFile[]> {
  const res = await launchImageLibrary({
    mediaType: 'photo',
    quality: 0.8,
    maxWidth: 1600,
    maxHeight: 1600,
    selectionLimit,
  });
  if (res.didCancel || res.errorCode || !res.assets) {
    return [];
  }
  return res.assets
    .map(toPickedFile)
    .filter((item): item is PickedImageFile => Boolean(item));
}
