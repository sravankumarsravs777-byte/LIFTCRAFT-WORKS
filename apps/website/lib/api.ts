import { ServiceCategory } from '@lcw/shared';
import { resolveWebsiteApiBaseUrl } from './api-base';
import { trackSuccessfulEnquiry } from './analytics-events';

const API_BASE = resolveWebsiteApiBaseUrl();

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
  projectDescription?: string;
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

// No health probe, background retry or fallback to another environment.
async function requestEnquiry(url: string, init: RequestInit): Promise<Response> {
  try {
    return await fetch(url, init);
  } catch {
    throw new Error('Unable to connect right now. Your details are still here. Please try again or contact us directly.');
  }
}

function responseError(res: Response, fallback: string, json: Awaited<ReturnType<typeof safeParseJson>>): string {
  if (res.status === 429) return 'Too many requests. Please wait a minute and try again.';
  if (res.status >= 500) return 'Our enquiry service is temporarily unavailable. Your details are still here. Please try again or contact us directly.';
  return Array.isArray(json?.message) ? json.message.join(', ') : json?.message || fallback;
}

export async function uploadEnquiryImage(file: File): Promise<UploadedImageRef> {
  const formData = new FormData();
  formData.append('file', file);

  const res = await requestEnquiry(`${API_BASE}/public/uploads/enquiry-image`, {
    method: 'POST',
    body: formData,
  });
  const json = await safeParseJson(res);
  if (!res.ok || !json?.success) {
    throw new Error(responseError(res, `Image upload failed (HTTP ${res.status})`, json));
  }
  return json.data as UploadedImageRef;
}

export async function submitPublicEnquiry(
  payload: SubmitEnquiryPayload,
): Promise<SubmitEnquiryResponse> {
  const res = await requestEnquiry(`${API_BASE}/public/enquiries`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(payload),
  });
  const json = await safeParseJson(res);
  if (!res.ok || !json?.success) {
    throw new Error(responseError(res, `Unable to submit enquiry (HTTP ${res.status}). Please check your details.`, json));
  }
  const data = json.data as SubmitEnquiryResponse | undefined;
  if (!data?.enquiryCode) throw new Error('Submission could not be confirmed. Please contact us before trying again.');
  // A successful server response is the only source of the lead event.
  trackSuccessfulEnquiry(data.enquiryCode, payload.websiteHoneypot);
  return data;
}
