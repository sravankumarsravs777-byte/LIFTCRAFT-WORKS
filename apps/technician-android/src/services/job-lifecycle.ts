import { BusinessDivision, JobStatus } from '@lcw/shared';

export type JobAction =
  | 'ACCEPT'
  | 'DECLINE'
  | 'GPS_CHECKIN'
  | 'WORK_PROGRESS'
  | 'CHECKLIST'
  | 'PHOTO_UPLOAD'
  | 'MATERIAL_REQUEST'
  | 'SITE_REPORT'
  | 'GPS_CHECKOUT';

const VALID_JOB_TRANSITIONS: Record<string, string[]> = {
  [JobStatus.OPEN]: [JobStatus.ASSIGNED, JobStatus.IN_PROGRESS, JobStatus.CANCELLED],
  [JobStatus.ASSIGNED]: [
    JobStatus.IN_PROGRESS,
    JobStatus.PAUSED,
    JobStatus.WAITING_MATERIAL,
    JobStatus.CANCELLED,
  ],
  [JobStatus.IN_PROGRESS]: [
    JobStatus.PAUSED,
    JobStatus.WAITING_MATERIAL,
    JobStatus.FOLLOW_UP_REQUIRED,
    JobStatus.COMPLETED,
  ],
  [JobStatus.PAUSED]: [
    JobStatus.IN_PROGRESS,
    JobStatus.WAITING_MATERIAL,
    JobStatus.FOLLOW_UP_REQUIRED,
    JobStatus.COMPLETED,
  ],
  [JobStatus.WAITING_MATERIAL]: [
    JobStatus.IN_PROGRESS,
    JobStatus.PAUSED,
    JobStatus.FOLLOW_UP_REQUIRED,
    JobStatus.COMPLETED,
  ],
  [JobStatus.FOLLOW_UP_REQUIRED]: [JobStatus.IN_PROGRESS, JobStatus.COMPLETED],
  [JobStatus.COMPLETED]: [],
  [JobStatus.CANCELLED]: [],
};

export function canTransitionJobStatus(fromStatus: string, toStatus: string): boolean {
  const from = (fromStatus || '').toUpperCase();
  const to = (toStatus || '').toUpperCase();
  if (from === to) return true;
  return (VALID_JOB_TRANSITIONS[from] || []).includes(to);
}

export function isJobActionAllowed(status: string, action: JobAction): boolean {
  const normalized = (status || '').toUpperCase();
  if (normalized === JobStatus.CANCELLED) return false;

  switch (action) {
    case 'ACCEPT':
    case 'DECLINE':
      return normalized === JobStatus.ASSIGNED || normalized === JobStatus.OPEN;
    case 'GPS_CHECKIN':
    case 'WORK_PROGRESS':
    case 'CHECKLIST':
    case 'PHOTO_UPLOAD':
    case 'MATERIAL_REQUEST':
    case 'SITE_REPORT':
    case 'GPS_CHECKOUT':
      return (
        normalized !== JobStatus.OPEN &&
        normalized !== JobStatus.ASSIGNED &&
        normalized !== JobStatus.COMPLETED
      );
    default:
      return false;
  }
}

export function detectJobDivision(job: {
  title?: string;
  description?: string;
  project_code?: string;
  division?: string;
}): BusinessDivision {
  if (Object.values(BusinessDivision).includes(job.division as BusinessDivision)) return job.division as BusinessDivision;
  const haystack = `${job.title || ''} ${job.description || ''} ${job.project_code || ''}`.toLowerCase();
  if (
    /\b(cctv|camera|dvr|nvr|biometric|access\s*control|surveillance|security)\b/.test(
      haystack,
    )
  ) {
    return BusinessDivision.CCTV_SECURITY;
  }
  if (
    /\b(electrical|wiring|panel|db\s|distribution\s*board|earthing|lighting|breaker|mcb|transformer)\b/.test(
      haystack,
    )
  ) {
    return BusinessDivision.ELECTRICAL;
  }
  return BusinessDivision.LIFTS_ELEVATORS;
}

export type JobWorkCategory = 'ALL' | 'INSTALLATION' | 'MAINTENANCE' | 'BREAKDOWN';

export function matchesJobWorkCategory(
  job: { title?: string; description?: string; priority?: string },
  category: JobWorkCategory,
): boolean {
  if (category === 'ALL') return true;
  const text = `${job.title || ''} ${job.description || ''}`.toLowerCase();
  if (category === 'INSTALLATION') {
    return /\b(install|installation|commissioning|new\s*setup|erection)\b/.test(text);
  }
  if (category === 'BREAKDOWN') {
    return (
      (job.priority || '').toUpperCase() === 'CRITICAL' ||
      (job.priority || '').toUpperCase() === 'HIGH' ||
      /\b(breakdown|emergency|fault|repair|entrapment|not\s*working|urgent|outage)\b/.test(
        text,
      )
    );
  }
  return /\b(maint|amc|service|preventive|inspection|checkup)\b/.test(text);
}

export interface DivisionChecklistItem {
  itemId: string;
  label: string;
  critical?: boolean;
}

export const DIVISION_CHECKLISTS: Record<BusinessDivision, DivisionChecklistItem[]> = {
  [BusinessDivision.LIFTS_ELEVATORS]: [
    { itemId: 'elv-1', label: 'Main isolator, phase sequence & supply voltage verified', critical: true },
    { itemId: 'elv-2', label: 'Landing & car door interlocks and IR curtain tested', critical: true },
    { itemId: 'elv-3', label: 'Emergency alarm, intercom & ARD lowering verified', critical: true },
    { itemId: 'elv-4', label: 'Guide rails, traction ropes/belts & lubrication inspected' },
    { itemId: 'elv-5', label: 'Pit stop switch, buffers & machine room cleanliness checked' },
  ],
  [BusinessDivision.CCTV_SECURITY]: [
    { itemId: 'cctv-1', label: 'Camera mounting stability, weatherproofing & FOV aligned' },
    { itemId: 'cctv-2', label: 'PoE / DC power supply & surge protection verified', critical: true },
    { itemId: 'cctv-3', label: 'DVR/NVR storage health, recording schedule & retention checked' },
    { itemId: 'cctv-4', label: 'Access control / biometric relay & fail-safe release tested', critical: true },
    { itemId: 'cctv-5', label: 'Network link status verified without storing plaintext credentials', critical: true },
  ],
  [BusinessDivision.ELECTRICAL]: [
    { itemId: 'elec-1', label: 'SAFETY: LOTO isolation & zero-voltage lock verified before work', critical: true },
    { itemId: 'elec-2', label: 'SAFETY: Insulated PPE, rubber mat & RCCB/ELCB trip tested', critical: true },
    { itemId: 'elec-3', label: 'Distribution board MCB/MCCB terminations & thermal check passed' },
    { itemId: 'elec-4', label: 'Earthing pit resistance & neutral-to-earth voltage within limit', critical: true },
    { itemId: 'elec-5', label: 'Load balancing, labelling & lighting circuit operation verified' },
  ],
};

export interface ParsedQrPayload {
  raw: string;
  kind: 'JOB' | 'SITE' | 'ASSET' | 'UNKNOWN';
  code: string;
}

export function parseScannedAssetPayload(input: string): ParsedQrPayload {
  const trimmed = (input || '').trim();
  if (!trimmed) {
    return { raw: '', kind: 'UNKNOWN', code: '' };
  }
  try {
    const json = JSON.parse(trimmed) as Record<string, unknown>;
    const code = String(
      json.code || json.jobCode || json.siteCode || json.assetCode || json.id || '',
    ).trim();
    const type = String(json.type || '').toUpperCase();
    if (type === 'JOB' || /^LCW-JOB-/i.test(code)) {
      return { raw: trimmed, kind: 'JOB', code };
    }
    if (type === 'SITE' || /^LCW-SITE-/i.test(code)) {
      return { raw: trimmed, kind: 'SITE', code };
    }
    if (code) {
      return { raw: trimmed, kind: 'ASSET', code };
    }
  } catch {
    // Not JSON — inspect string prefixes
  }

  if (/^LCW-JOB-/i.test(trimmed) || /^JOB[-_]/i.test(trimmed)) {
    return { raw: trimmed, kind: 'JOB', code: trimmed.toUpperCase() };
  }
  if (/^LCW-SITE-/i.test(trimmed) || /^SITE[-_]/i.test(trimmed)) {
    return { raw: trimmed, kind: 'SITE', code: trimmed.toUpperCase() };
  }
  if (/^(ELV|LIFT|CCTV|CAM|NVR|DVR|ELEC|DB|PNL)[-_]/i.test(trimmed)) {
    return { raw: trimmed, kind: 'ASSET', code: trimmed.toUpperCase() };
  }
  return { raw: trimmed, kind: 'UNKNOWN', code: trimmed };
}

/**
 * Prevents technicians from accidentally saving plaintext passwords/PINs in CCTV/network notes.
 */
export function containsSensitiveNetworkSecret(text: string): boolean {
  if (!text) return false;
  return /\b(password|passwd|pwd|pin\s*code|secret\s*key|admin\s*pass)\s*[:=]/i.test(
    text,
  );
}
