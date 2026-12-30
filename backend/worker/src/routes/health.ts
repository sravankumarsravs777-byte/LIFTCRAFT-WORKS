import { LCW_BRAND } from '@lcw/shared';
import { Hono } from 'hono';
import { WorkerDb } from '../lib/db';
import { supabaseConfig } from '../lib/supabase-storage';
import type { AppVariables, WorkerEnv } from '../types';

export const healthRoutes = new Hono<{
  Bindings: WorkerEnv;
  Variables: AppVariables;
}>();

function healthPayload() {
  return {
    success: true,
    data: {
      service: 'liftcraft-works-api',
      company: LCW_BRAND.COMPANY_NAME,
      shortName: LCW_BRAND.SHORT_NAME,
      runtime: 'cloudflare-workers',
      status: 'ok',
    },
    timestamp: new Date().toISOString(),
  };
}

healthRoutes.get('/', (c) => c.json(healthPayload()));
healthRoutes.get('/live', (c) => c.json(healthPayload()));

healthRoutes.get('/ready', async (c) => {
  if (c.env.STORAGE_DRIVER === 'supabase') {
    try { supabaseConfig(c.env); }
    catch {
      return c.json({
        success: false,
        statusCode: 503,
        error: 'ServiceUnavailableException',
        message: 'Storage configuration readiness check failed',
        status: 'not_ready',
      }, 503);
    }
  }
  try {
    const db = new WorkerDb(c.env);
    const ping = await db.ping();
    await db.ensureCoreIndexes().catch(() => {});
    return c.json({
      success: true,
      data: {
        service: 'liftcraft-works-api',
        runtime: 'cloudflare-workers',
        status: 'ready',
        checks: { database: 'up', dbName: ping.dbName },
      },
      timestamp: new Date().toISOString(),
    });
  } catch (err) {
    return c.json(
      {
        success: false,
        statusCode: 503,
        error: 'ServiceUnavailableException',
        message: 'Database readiness check failed',
        status: 'not_ready',
        checks: {
          database: 'down',
          detail:
            c.env.NODE_ENV === 'production'
              ? undefined
              : err instanceof Error
                ? err.message
                : String(err),
        },
        path: new URL(c.req.url).pathname,
        timestamp: new Date().toISOString(),
      },
      503,
    );
  }
});
