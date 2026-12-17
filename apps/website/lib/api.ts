import { ServiceCategory } from '@lcw/shared';

const API_BASE =
  process.env.NEXT_PUBLIC_API_BASE_URL || '';

export interface UploadedImageRef {
  storageKey: string;
  mimeType: string;
  sizeBytes: number;
}

export interface SubmitEnquiryPayload {
  customerName: string;
  mobile: string;
  email?: string;
  serviceCategory: ServiceCategory;
  location: string;
  projectDescription: string;
  attachmentKeys?: string[];
  sourcePage?: string;
  websitePage?: string;
  landingPage?: string;
  enquiryForm?: string;
  referrer?: string;
  utmSource?: string;
  utmMedium?: string;
  utmCampaign?: string;
  utmContent?: string;
  utmTerm?: string;
  websiteHoneypot?: string;
}

export interface SubmitEnquiryResponse {
  id: string;
  enquiryCode: string;
  leadStatus: string;
  createdAt: string;
}

async function safeParseJson(res: Response): Promise<{
  success?: boolean;
  message?: string | string[];
  data?: unknown;
} | null> {
  try {
    return (await res.json()) as {
      success?: boolean;
      message?: string | string[];
      data?: unknown;
    };
  } catch {
    return null;
  }
}

export async function uploadEnquiryImage(file: File): Promise<UploadedImageRef> {
  const formData = new FormData();
  formData.append('file', file);

  if (!API_BASE) throw new Error('Website API is not configured. Please contact LCW support.');
  const res = await fetch(`${API_BASE}/public/uploads/enquiry-image`, {
    method: 'POST',
    body: formData,
  });
  const json = await safeParseJson(res);
  if (!res.ok || !json?.success) {
    const msg = Array.isArray(json?.message)
      ? json.message.join(', ')
      : json?.message || `Image upload failed (HTTP ${res.status})`;
    throw new Error(msg);
  }
  return json.data as UploadedImageRef;
}

export async function submitPublicEnquiry(
  payload: SubmitEnquiryPayload,
): Promise<SubmitEnquiryResponse> {
  if (!API_BASE) throw new Error('Website API is not configured. Please contact LCW support.');
  const res = await fetch(`${API_BASE}/public/enquiries`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(payload),
  });
  const json = await safeParseJson(res);
  if (!res.ok || !json?.success) {
    const msg = Array.isArray(json?.message)
      ? json.message.join(', ')
      : json?.message ||
        `Unable to submit enquiry (HTTP ${res.status}). Please check your details.`;
    throw new Error(msg);
  }
  return json.data as SubmitEnquiryResponse;
}
