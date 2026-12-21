import { Hono } from 'hono';
import { cors } from 'hono/cors';
import { MongoPoolDO } from './do/mongo-pool.do';
import { fail, HttpApiError } from './lib/http';
import { authRoutes } from './routes/auth';
import { cmsAdminRoutes } from './routes/cms-admin';
import { commerceRoutes } from './routes/commerce';
import { documentStudioRoutes } from './routes/document-studio';
import { enquiriesRoutes } from './routes/enquiries';
import { healthRoutes } from './routes/health';
import { integrationsRoutes } from './routes/integrations';
import { mediaRoutes } from './routes/media';
import { operationsRoutes } from './routes/operations';
import { pipelineRoutes } from './routes/pipeline';
import { procurementRoutes } from './routes/procurement';
import { publicCmsRoutes } from './routes/public-cms';
import { parityRoutes } from './routes/parity';
import { reportsSuiteRoutes } from './routes/reports-suite';
import { syncRoutes } from './routes/sync';
import { technicianPaymentRoutes } from './routes/technician-payments';
import { technicianOnboardingRoutes } from './routes/technician-onboarding';
import { verificationRoutes } from './routes/verification';
import { workspacesRoutes } from './routes/workspaces';
import type { AppVariables, WorkerEnv } from './types';

export { MongoPoolDO };

const PRODUCTION_ORIGINS = [
  'https://liftcraftworks.in',
  'https://www.liftcraftworks.in',
  'https://crm.liftcraftworks.in',
];

const STAGING_ORIGINS = [
  'https://staging.lcw-website.pages.dev',
  'https://staging.lcw-crm.pages.dev',
];

function normalizeOrigin(raw: string): string | null {
  try {
    return new URL(raw.trim()).origin.toLowerCase();
  } catch {
    return null;
  }
}

function resolveAllowedOrigins(env: WorkerEnv): string[] {
  const configured = (env.CORS_ORIGINS || '')
    .split(',')
    .map(normalizeOrigin)
    .filter((origin): origin is string => Boolean(origin));

  const base =
    configured.length > 0
      ? [...configured]
      : env.NODE_ENV === 'production'
        ? [...PRODUCTION_ORIGINS]
        : env.NODE_ENV === 'staging'
          ? [...STAGING_ORIGINS]
          : ['http://localhost:3000', 'http://localhost:3001'];

  if (env.NODE_ENV === 'production') {
    for (const origin of PRODUCTION_ORIGINS) {
      if (!base.includes(origin)) base.push(origin);
    }
  } else if (env.NODE_ENV === 'staging') {
    for (const origin of STAGING_ORIGINS) {
      if (!base.includes(origin)) base.push(origin);
    }
  }
  return Array.from(new Set(base));
}

export function createApp() {
  const app = new Hono<{ Bindings: WorkerEnv; Variables: AppVariables }>();

  app.use('*', async (c, next) => {
    c.set('requestId', crypto.randomUUID());
    await next();
    c.header('X-Content-Type-Options', 'nosniff');
    c.header('X-Frame-Options', 'DENY');
    c.header('Referrer-Policy', 'strict-origin-when-cross-origin');
  });

  app.use('*', async (c, next) => {
    const allowed = resolveAllowedOrigins(c.env);
    const corsMiddleware = cors({
      origin: (origin) => {
        if (!origin) return origin;
        const normalized = normalizeOrigin(origin);
        return normalized && allowed.includes(normalized) ? origin : '';
      },
      credentials: false,
      allowMethods: ['GET', 'POST', 'PATCH', 'PUT', 'DELETE', 'OPTIONS'],
      allowHeaders: ['Content-Type', 'Authorization'],
      maxAge: 86400,
    });
    return corsMiddleware(c, next);
  });

  app.onError((err, c) => {
    if (err instanceof HttpApiError) {
      return fail(c, err.statusCode, err.message, err.errorName);
    }
    const message =
      c.env.NODE_ENV === 'production'
        ? 'Internal server error'
        : err instanceof Error
          ? err.message
          : String(err);
    return fail(c, 500, message, 'InternalServerErrorException');
  });

  app.notFound((c) => fail(c, 404, 'Route not found', 'NotFoundException'));

  const v1 = new Hono<{ Bindings: WorkerEnv; Variables: AppVariables }>();
  v1.route('/health', healthRoutes);
  v1.route('/auth', authRoutes);
  v1.route('/public/cms', publicCmsRoutes);
  v1.route('/cms', cmsAdminRoutes);
  v1.route('/', mediaRoutes);
  v1.route('/', enquiriesRoutes);
  v1.route('/', technicianOnboardingRoutes);
  v1.route('/', verificationRoutes);
  v1.route('/', syncRoutes);
  v1.route('/', operationsRoutes);
  v1.route('/', pipelineRoutes);
  v1.route('/', commerceRoutes);
  v1.route('/', documentStudioRoutes);
  v1.route('/', technicianPaymentRoutes);
  v1.route('/', procurementRoutes);
  v1.route('/', reportsSuiteRoutes);
  v1.route('/', workspacesRoutes);
  v1.route('/', integrationsRoutes);
  v1.route('/', parityRoutes);

  app.route('/api/v1', v1);

  return app;
}

const app = createApp();
export default app;
