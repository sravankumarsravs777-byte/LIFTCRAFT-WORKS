import { SyncStatus } from '@lcw/shared';
import NetInfo from '@react-native-community/netinfo';
import { offlineDb } from '../src/database/sqlite';
import { mobileApiFetch } from '../src/services/api-client';
import { syncEngine } from '../src/sync/sync-engine';

jest.mock('@react-native-community/netinfo', () => ({
  addEventListener: jest.fn(() => jest.fn()),
  fetch: jest.fn(),
}));

jest.mock('../src/services/api-client', () => ({
  mobileApiFetch: jest.fn(),
}));

describe('Offline SyncEngine state preservation & idempotency', () => {
  beforeEach(() => {
    jest.restoreAllMocks();
    jest.clearAllMocks();
  });

  it('does not start API calls when initialized or on reconnect', async () => {
    await syncEngine.init();
    expect(NetInfo.addEventListener).not.toHaveBeenCalled();
    expect(NetInfo.fetch).not.toHaveBeenCalled();
    expect(mobileApiFetch).not.toHaveBeenCalled();
  });

  it('locks before checking connectivity to prevent duplicate concurrent syncs', async () => {
    let resolveNet!: (value: { isConnected: boolean; isInternetReachable: boolean }) => void;
    (NetInfo.fetch as jest.Mock).mockReturnValueOnce(new Promise((resolve) => {
      resolveNet = resolve;
    }));
    const first = syncEngine.syncNow();
    await syncEngine.syncNow();
    expect(NetInfo.fetch).toHaveBeenCalledTimes(1);
    resolveNet({ isConnected: false, isInternetReachable: false });
    expect((await first).skippedOffline).toBe(true);
  });

  it('push-only mode performs no unrelated pull or verification call', async () => {
    (NetInfo.fetch as jest.Mock).mockResolvedValue({
      isConnected: true, isInternetReachable: true,
    });
    jest.spyOn(offlineDb, 'getSession').mockResolvedValue({
      userId: 'u1', technicianId: 't1', technicianCode: 'LCW-TECH-0001',
      firstName: 'Test', lastName: 'Technician', mobile: '9988776655',
      verificationStatus: 'VERIFIED', isActive: true,
    });
    jest.spyOn(offlineDb, 'getAllSyncOperations').mockResolvedValue([]);
    await syncEngine.syncNow({ pull: false });
    expect(mobileApiFetch).not.toHaveBeenCalled();
  });

  it('skips push without deleting queued data when offline', async () => {
    (NetInfo.fetch as jest.Mock).mockResolvedValue({
      isConnected: false,
      isInternetReachable: false,
    });

    const spyUpdate = jest.spyOn(offlineDb, 'updateOperationStatus');
    const result = await syncEngine.syncNow();
    expect(result.skippedOffline).toBe(true);
    expect(spyUpdate).not.toHaveBeenCalled();
    expect(mobileApiFetch).not.toHaveBeenCalled();
  });

  it('pushes pending operations and marks SYNCED on server ACK', async () => {
    (NetInfo.fetch as jest.Mock).mockResolvedValue({
      isConnected: true,
      isInternetReachable: true,
    });

    jest.spyOn(offlineDb, 'getSession').mockResolvedValue({
      userId: 'u1',
      technicianId: 't1',
      technicianCode: 'LCW-TECH-0001',
      firstName: 'Kiran',
      lastName: 'Rao',
      mobile: '9988776655',
      verificationStatus: 'VERIFIED',
      isActive: true,
    });

    jest.spyOn(offlineDb, 'getAllSyncOperations').mockResolvedValue([
      {
        operation_id: 'op-123',
        entity_type: 'GPS_CHECKIN',
        payload_json: JSON.stringify({ jobId: 'job-1', latitude: 17.4, longitude: 78.4 }),
        sync_status: SyncStatus.PENDING,
        retry_count: 0,
        last_error: null,
        created_at: '2026-12-04T06:00:00.000Z',
        synced_at: null,
      },
    ]);

    jest.spyOn(offlineDb, 'getPendingMediaForOperation').mockResolvedValue([]);
    const statusSpy = jest
      .spyOn(offlineDb, 'updateOperationStatus')
      .mockResolvedValue();
    jest.spyOn(offlineDb, 'savePulledDelta').mockResolvedValue();

    (mobileApiFetch as jest.Mock)
      .mockResolvedValueOnce({
        results: [{ operationId: 'op-123', status: 'SYNCED', serverId: 'srv-1' }],
      })
      .mockResolvedValueOnce({ serverTimestamp: '2026-12-04T06:01:00.000Z', jobs: [] });

    const res = await syncEngine.syncNow();
    expect(res.synced).toBe(1);
    expect(res.failed).toBe(0);
    expect(statusSpy).toHaveBeenCalledWith('op-123', SyncStatus.UPLOADING);
    expect(statusSpy).toHaveBeenCalledWith(
      'op-123',
      SyncStatus.SYNCED,
      undefined,
      expect.any(String),
    );
  });
});
