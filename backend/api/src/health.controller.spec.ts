import { ServiceUnavailableException } from '@nestjs/common';
import { Connection } from 'mongoose';
import { HealthController } from './health.controller';

describe('HealthController', () => {
  it('returns healthy LCW liveness metadata cleanly', () => {
    const controller = new HealthController();
    const result = controller.getHealth();
    expect(result.success).toBe(true);
    expect(result.data.shortName).toBe('LCW');
    expect(result.data.status).toBe('ok');
    expect(controller.getLiveness().data.status).toBe('ok');
  });

  it('returns ready status when MongoDB connection is up and ping succeeds', async () => {
    const mockConn = {
      readyState: 1,
      db: {
        admin: () => ({
          ping: jest.fn().mockResolvedValue({ ok: 1 }),
        }),
      },
    } as unknown as Connection;

    const controller = new HealthController(mockConn);
    const res = await controller.getReadiness();
    expect(res.success).toBe(true);
    expect(res.data.status).toBe('ready');
    expect(res.data.checks.database).toBe('up');
  });

  it('throws 503 ServiceUnavailableException without leaking secrets when MongoDB is down', async () => {
    const disconnectedConn = { readyState: 0 } as unknown as Connection;
    const downController = new HealthController(disconnectedConn);
    await expect(downController.getReadiness()).rejects.toThrow(
      ServiceUnavailableException,
    );

    const failingPingConn = {
      readyState: 1,
      db: {
        admin: () => ({
          ping: jest
            .fn()
            .mockRejectedValue(
              new Error('mongodb://secret:pass@host:27017 failed'),
            ),
        }),
      },
    } as unknown as Connection;
    const failingController = new HealthController(failingPingConn);
    try {
      await failingController.getReadiness();
      fail('Expected ServiceUnavailableException');
    } catch (err) {
      expect(err).toBeInstanceOf(ServiceUnavailableException);
      const body = (err as ServiceUnavailableException).getResponse();
      expect(JSON.stringify(body)).not.toContain('secret:pass');
      expect(body).toEqual({
        status: 'not_ready',
        checks: { database: 'down' },
      });
    }
  });
});
