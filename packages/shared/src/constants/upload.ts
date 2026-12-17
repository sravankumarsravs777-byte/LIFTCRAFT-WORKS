export const UPLOAD_LIMITS = {
  MAX_IMAGE_BYTES: 5 * 1024 * 1024, // 5 MB
  MAX_PDF_BYTES: 10 * 1024 * 1024, // 10 MB
  MAX_VIDEO_BYTES: 50 * 1024 * 1024, // 50 MB (Supabase Free plan bucket/global limit)
  MAX_ENQUIRY_IMAGES: 5,
  ALLOWED_IMAGE_MIME_TYPES: ['image/jpeg', 'image/png', 'image/webp'] as const,
  ALLOWED_KYC_MIME_TYPES: [
    'image/jpeg',
    'image/png',
    'image/webp',
    'application/pdf',
  ] as const,
  ALLOWED_CMS_MEDIA_MIME_TYPES: [
    'image/jpeg',
    'image/png',
    'image/webp',
    'image/avif',
    'video/mp4',
    'video/webm',
    'application/pdf',
  ] as const,
  KYC_RETENTION_DAYS_REJECTED: 90,
} as const;
