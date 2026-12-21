import { TechnicianRegistrationStatus } from '@lcw/shared';
import { saveStoredSession } from './api-client';
import {
  approveTechnicianRegistrationRequest,
  canReviewRegistrationRequest,
  fetchPendingRegistrationCount,
  fetchTechnicianRegistrationRequests,
  REGISTRATION_QUEUE_DEFAULT_FILTER,
  rejectTechnicianRegistrationRequest,
  requestTechnicianRegistrationInfo,
  resetTechnicianPin,
  updateTechnicianProfile,
  validateRegistrationDecisionNote,
} from './technicians';

function createMemoryStorage(): Storage {
  const store = new Map<string, string>();
  return {
    get length() {
      return store.size;
    },
    clear() {
      store.clear();
    },
    getItem(key: string) {
      return store.has(key) ? store.get(key)! : null;
    },
    key(index: number) {
      return Array.from(store.keys())[index] ?? null;
    },
    removeItem(key: string) {
      store.delete(key);
    },
    setItem(key: string, value: string) {
      store.set(key, value);
    },
  };
}

describe('CRM Technician Registration & Approval helpers', () => {
  beforeEach(() => {
    const localStore = createMemoryStorage();
    const sessionStore = createMemoryStorage();
    Object.defineProperty(globalThis, 'window', {
      value: {
        dispatchEvent: jest.fn(),
        localStorage: localStore,
        sessionStorage: sessionStore,
      },
      configurable: true,
    });
    Object.defineProperty(globalThis, 'localStorage', {
      value: localStore,
      configurable: true,
    });
    Object.defineProperty(globalThis, 'sessionStorage', {
      value: sessionStore,
      configurable: true,
    });
    saveStoredSession(
      'crm-access-token',
      'crm-refresh-token',
      {
        id: 'admin-1',
        fullName: 'Super Admin',
        mobile: '9999999999',
        role: 'SUPER_ADMIN',
        department: 'Management',
        permissions: ['*'],
      },
      true,
    );
  });

  test('lists pending registration requests (LCW-REG-0001) and normalizes pagination metadata', async () => {
    const requests: Array<{ url: string; method: string; auth: string | null }> = [];
    globalThis.fetch = jest.fn(async (input: RequestInfo | URL, init?: RequestInit) => {
      const headers = new Headers(init?.headers || {});
      requests.push({
        url: String(input),
        method: init?.method || 'GET',
        auth: headers.get('Authorization'),
      });
      return new Response(
        JSON.stringify({
          success: true,
          data: {
            items: [
              {
                _id: 'reg-oid-1',
                requestCode: 'LCW-REG-0001',
                firstName: 'Sravan',
                lastName: 'Tech',
                fullName: 'Sravan Tech',
                mobile: '9502326793',
                email: 'tech@example.com',
                address: 'Hyderabad',
                experienceYears: 3,
                skills: ['Lifts & Elevators'],
                preferredDepartment: 'Lifts & Elevators',
                status: TechnicianRegistrationStatus.PENDING_APPROVAL,
                submittedAt: '2026-12-17T02:30:00.000Z',
              },
            ],
            total: 1,
            page: 1,
            limit: 10,
          },
        }),
        { status: 200, headers: { 'Content-Type': 'application/json' } },
      );
    }) as typeof fetch;

    const result = await fetchTechnicianRegistrationRequests({
      page: 1,
      limit: 10,
      sortBy: 'submittedAt',
      sortOrder: 'desc',
      filters: { status: REGISTRATION_QUEUE_DEFAULT_FILTER },
    });

    expect(requests).toHaveLength(1);
    expect(requests[0].method).toBe('GET');
    expect(requests[0].auth).toBe('Bearer crm-access-token');
    expect(requests[0].url).toContain('/technician-registration-requests?');
    expect(requests[0].url).toContain(
      `status=${encodeURIComponent(REGISTRATION_QUEUE_DEFAULT_FILTER)}`,
    );
    expect(result.totalRecords).toBe(1);
    expect(result.data).toHaveLength(1);
    expect(result.data[0].requestCode).toBe('LCW-REG-0001');
    expect(result.data[0].mobile).toBe('9502326793');
    expect(result.data[0].status).toBe(
      TechnicianRegistrationStatus.PENDING_APPROVAL,
    );

    const badgeCount = await fetchPendingRegistrationCount();
    expect(badgeCount).toBe(1);
    expect(requests[1].url).toContain('limit=1');
  });

  test('executes manual approval, info request, rejection, PIN reset, and profile update against Worker endpoints', async () => {
    const calls: Array<{ url: string; method: string; body?: string }> = [];
    globalThis.fetch = jest.fn(async (input: RequestInfo | URL, init?: RequestInit) => {
      calls.push({
        url: String(input),
        method: init?.method || 'GET',
        body: typeof init?.body === 'string' ? init.body : undefined,
      });
      return new Response(
        JSON.stringify({
          success: true,
          data: {
            technicianId: 'tech-oid-1',
            technicianCode: 'LCW-TECH-0002',
            mobile: '9502326793',
            pinConfigured: true,
            request: {
              _id: 'reg-oid-1',
              requestCode: 'LCW-REG-0001',
              pinConfigured: true,
              status: TechnicianRegistrationStatus.APPROVED,
            },
          },
        }),
        { status: 201, headers: { 'Content-Type': 'application/json' } },
      );
    }) as typeof fetch;

    const approved = await approveTechnicianRegistrationRequest('reg-oid-1');
    expect(approved.technicianCode).toBe('LCW-TECH-0002');
    expect(approved.pinConfigured).toBe(true);
    expect(calls[0]).toEqual({
      url: 'http://localhost:4000/api/v1/technician-registration-requests/reg-oid-1/approve',
      method: 'POST',
      body: '{}',
    });

    await requestTechnicianRegistrationInfo(
      'reg-oid-1',
      'Please clarify elevator safety certification details.',
    );
    expect(calls[1].url).toContain(
      '/technician-registration-requests/reg-oid-1/request-information',
    );

    await rejectTechnicianRegistrationRequest(
      'reg-oid-1',
      'Duplicate technician submission with incomplete address.',
    );
    expect(calls[2].url).toContain(
      '/technician-registration-requests/reg-oid-1/reject',
    );

    const resetRes = await resetTechnicianPin('tech-oid-1', '654321');
    expect(resetRes.pinConfigured).toBe(true);
    expect(calls[3]).toEqual({
      url: 'http://localhost:4000/api/v1/technicians/tech-oid-1/reset-pin',
      method: 'POST',
      body: JSON.stringify({ pin: '654321' }),
    });

    await updateTechnicianProfile('tech-oid-1', {
      fullName: 'Sravan Kumar',
      department: 'Field Operations',
    });
    expect(calls[4]).toEqual({
      url: 'http://localhost:4000/api/v1/technicians/tech-oid-1',
      method: 'PATCH',
      body: JSON.stringify({
        fullName: 'Sravan Kumar',
        department: 'Field Operations',
      }),
    });
  });

  test('enforces review status eligibility and mandatory remarks length', () => {
    expect(
      canReviewRegistrationRequest(TechnicianRegistrationStatus.PENDING_APPROVAL),
    ).toBe(true);
    expect(
      canReviewRegistrationRequest(TechnicianRegistrationStatus.NEEDS_INFORMATION),
    ).toBe(true);
    expect(
      canReviewRegistrationRequest(TechnicianRegistrationStatus.APPROVED),
    ).toBe(false);
    expect(
      canReviewRegistrationRequest(TechnicianRegistrationStatus.REJECTED),
    ).toBe(false);

    expect(validateRegistrationDecisionNote('too short', 'reject').valid).toBe(false);
    expect(
      validateRegistrationDecisionNote('Please upload clearer address details.', 'request_info'),
    ).toEqual({
      valid: true,
      trimmed: 'Please upload clearer address details.',
    });
  });
});

