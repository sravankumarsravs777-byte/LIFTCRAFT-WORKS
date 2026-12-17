import { LCW_BRAND } from '@lcw/shared';
import { Hono } from 'hono';
import { WorkerDb } from '../lib/db';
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
        checks: {
          database: 'up',
          dbName: ping.dbName,
          storage:
            c.env.SUPABASE_URL && c.env.SUPABASE_SECRET_KEY
              ? 'supabase_configured'
              : 'supabase_unconfigured',
        },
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
