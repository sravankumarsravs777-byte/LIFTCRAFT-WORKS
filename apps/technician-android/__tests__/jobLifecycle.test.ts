import { BusinessDivision, JobStatus } from '@lcw/shared';
import {
  canTransitionJobStatus,
  containsSensitiveNetworkSecret,
  detectJobDivision,
  DIVISION_CHECKLISTS,
  isJobActionAllowed,
  matchesJobWorkCategory,
  parseScannedAssetPayload,
} from '../src/services/job-lifecycle';

describe('Technician App Job Lifecycle, Divisions & Security Guards', () => {
  it('enforces valid job status transitions and prevents invalid completed/cancelled jumps', () => {
    expect(canTransitionJobStatus(JobStatus.ASSIGNED, JobStatus.IN_PROGRESS)).toBe(true);
    expect(canTransitionJobStatus(JobStatus.IN_PROGRESS, JobStatus.COMPLETED)).toBe(true);
    expect(canTransitionJobStatus(JobStatus.COMPLETED, JobStatus.IN_PROGRESS)).toBe(false);
    expect(canTransitionJobStatus(JobStatus.CANCELLED, JobStatus.IN_PROGRESS)).toBe(false);

    expect(isJobActionAllowed(JobStatus.ASSIGNED, 'ACCEPT')).toBe(true);
    expect(isJobActionAllowed(JobStatus.ASSIGNED, 'SITE_REPORT')).toBe(false);
    expect(isJobActionAllowed(JobStatus.IN_PROGRESS, 'SITE_REPORT')).toBe(true);
    expect(isJobActionAllowed(JobStatus.COMPLETED, 'ACCEPT')).toBe(false);
    expect(isJobActionAllowed(JobStatus.COMPLETED, 'GPS_CHECKOUT')).toBe(false);
  });

  it('classifies jobs by division and work category cleanly', () => {
    expect(
      detectJobDivision({ title: '8-Passenger MRL Lift Annual AMC' }),
    ).toBe(BusinessDivision.LIFTS_ELEVATORS);
    expect(
      detectJobDivision({ title: '16 Ch IP Camera & NVR Installation' }),
    ).toBe(BusinessDivision.CCTV_SECURITY);
    expect(
      detectJobDivision({ title: 'Main LT Distribution Board Earthing Inspection' }),
    ).toBe(BusinessDivision.ELECTRICAL);

    expect(
      matchesJobWorkCategory({ title: 'New Passenger Lift Installation' }, 'INSTALLATION'),
    ).toBe(true);
    expect(
      matchesJobWorkCategory({ title: 'Lift Entrapment Breakdown', priority: 'CRITICAL' }, 'BREAKDOWN'),
    ).toBe(true);
    expect(
      matchesJobWorkCategory({ title: 'Preventive Maintenance Visit' }, 'MAINTENANCE'),
    ).toBe(true);
  });

  it('provides mandatory safety checklists for Electrical, Elevators & CCTV', () => {
    expect(
      DIVISION_CHECKLISTS[BusinessDivision.ELECTRICAL].some((i) => i.critical),
    ).toBe(true);
    expect(
      DIVISION_CHECKLISTS[BusinessDivision.LIFTS_ELEVATORS].some((i) => i.critical),
    ).toBe(true);
    expect(
      DIVISION_CHECKLISTS[BusinessDivision.CCTV_SECURITY].some((i) => i.critical),
    ).toBe(true);
  });

  it('parses QR/barcode job, site, and asset payloads accurately', () => {
    expect(parseScannedAssetPayload('LCW-JOB-2026-0042')).toEqual({
      raw: 'LCW-JOB-2026-0042',
      kind: 'JOB',
      code: 'LCW-JOB-2026-0042',
    });
    expect(parseScannedAssetPayload('ELV-HYD-009')).toEqual({
      raw: 'ELV-HYD-009',
      kind: 'ASSET',
      code: 'ELV-HYD-009',
    });
    expect(
      parseScannedAssetPayload('{"type":"SITE","code":"LCW-SITE-2026-001"}'),
    ).toEqual({
      raw: '{"type":"SITE","code":"LCW-SITE-2026-001"}',
      kind: 'SITE',
      code: 'LCW-SITE-2026-001',
    });
  });

  it('blocks plaintext passwords or PINs in CCTV/network notes', () => {
    expect(containsSensitiveNetworkSecret('password=admin123')).toBe(true);
    expect(containsSensitiveNetworkSecret('Admin Pass: 9988')).toBe(true);
    expect(
      containsSensitiveNetworkSecret('PoE Switch Port 4, VLAN 20, Static IP subnet'),
    ).toBe(false);
  });
});
