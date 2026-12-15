import type { Context } from 'hono';
import type { AppVariables, WorkerEnv } from '../types';

export type WorkerContext = Context<{ Bindings: WorkerEnv; Variables: AppVariables }>;

export class HttpApiError extends Error {
  readonly statusCode: number;
  readonly errorName: string;

  constructor(statusCode: number, message: string, errorName?: string) {
    super(message);
    this.statusCode = statusCode;
    this.errorName = errorName || defaultErrorName(statusCode);
  }
}

function defaultErrorName(status: number): string {
  switch (status) {
    case 400:
      return 'BadRequestException';
    case 401:
      return 'UnauthorizedException';
    case 403:
      return 'ForbiddenException';
    case 404:
      return 'NotFoundException';
    case 409:
      return 'ConflictException';
    case 429:
      return 'ThrottlerException';
    case 503:
      return 'ServiceUnavailableException';
    case 502:
      return 'BadGatewayException';
    default:
      return 'InternalServerErrorException';
  }
}

export function ok<T>(
  c: WorkerContext,
  data: T,
  status: 200 | 201 = 200,
  meta?: Record<string, unknown>,
) {
  return c.json(
    {
      success: true,
      data,
      ...(meta ? { meta } : {}),
      timestamp: new Date().toISOString(),
    },
    status,
  );
}

export function fail(
  c: WorkerContext,
  statusCode: number,
  message: string | string[],
  errorName?: string,
) {
  return c.json(
    {
      success: false,
      statusCode,
      error: errorName || defaultErrorName(statusCode),
      message,
      path: new URL(c.req.url).pathname,
      timestamp: new Date().toISOString(),
    },
    statusCode as 400 | 401 | 403 | 404 | 409 | 429 | 500 | 502 | 503,
  );
}

export function getJwtAccessSecret(env: WorkerEnv): string {
  const secret = env.JWT_ACCESS_SECRET?.trim() || env.JWT_SECRET?.trim();
  if (!secret) {
    throw new HttpApiError(500, 'JWT_ACCESS_SECRET is not configured');
  }
  return secret;
}

export function parseExpiresInSeconds(spec: string | undefined, fallbackSeconds: number): number {
  if (!spec) return fallbackSeconds;
  const trimmed = spec.trim();
  const match = trimmed.match(/^(\d+)([smhd])$/i);
  if (!match) {
    const asNum = Number(trimmed);
    return Number.isFinite(asNum) && asNum > 0 ? Math.floor(asNum) : fallbackSeconds;
  }
  const amount = Number(match[1]);
  switch (match[2].toLowerCase()) {
    case 's':
      return amount;
    case 'm':
      return amount * 60;
    case 'h':
      return amount * 3600;
    case 'd':
      return amount * 86400;
    default:
      return fallbackSeconds;
  }
}
