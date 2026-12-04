import {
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

function extractAsset(res: ImagePickerResponse): PickedImageFile | null {
  if (res.didCancel || res.errorCode || !res.assets?.[0]?.uri) {
    return null;
  }
  const asset = res.assets[0];
  return {
    uri: asset.uri!,
    fileName: asset.fileName || `lcw-${Date.now()}.jpg`,
    mimeType: asset.type || 'image/jpeg',
    fileSize: asset.fileSize,
  };
}

export async function pickFromCamera(): Promise<PickedImageFile | null> {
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
