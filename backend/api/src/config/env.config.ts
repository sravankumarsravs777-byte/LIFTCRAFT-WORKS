import { isValidOptionalEmail, normalizeIndianMobile } from '@lcw/shared';
import * as crypto from 'crypto';

const EPHEMERAL_DEV_KEY = crypto.randomBytes(32).toString('hex');
const EPHEMERAL_JWT_ACCESS = crypto.randomBytes(32).toString('hex');
const EPHEMERAL_JWT_REFRESH = crypto.randomBytes(32).toString('hex');

export interface AppConfig {
  nodeEnv: string;
  port: number;
  apiPrefix: string;
  mongodbUri: string;
  jwtAccessSecret: string;
  jwtAccessExpiresIn: string;
  jwtRefreshSecret: string;
  jwtRefreshExpiresIn: string;
  kycEncryptionKey: string;
  corsOrigins: string[];
  storageDriver: 'local' | 's3';
  localStorageRoot: string;
}

function readString(
  source: Record<string, unknown>,
  key: string,
): string | undefined {
  const val = source[key];
  if (typeof val !== 'string') return undefined;
  const trimmed = val.trim();
  return trimmed.length > 0 ? trimmed : undefined;
}

export function validateEnv(
  source: Record<string, unknown> = process.env,
): Record<string, unknown> {
  const nodeEnv = readString(source, 'NODE_ENV') || 'development';
  if (!['development', 'test', 'staging', 'production'].includes(nodeEnv)) {
    throw new Error(
      'Invalid NODE_ENV: expected development, test, staging, or production',
    );
  }

  const rawPort = readString(source, 'PORT');
  if (rawPort !== undefined) {
    const parsedPort = Number(rawPort);
    if (!Number.isInteger(parsedPort) || parsedPort < 1 || parsedPort > 65535) {
      throw new Error('Invalid PORT environment variable: expected integer 1-65535');
    }
  }

  const rawMongoUri = readString(source, 'MONGODB_URI');
  if (
    rawMongoUri !== undefined &&
    !rawMongoUri.startsWith('mongodb://') &&
    !rawMongoUri.startsWith('mongodb+srv://')
  ) {
    throw new Error(
      'Invalid MONGODB_URI format: expected mongodb:// or mongodb+srv://',
    );
  }

  const rawStorageDriver = readString(source, 'STORAGE_DRIVER');
  if (
    rawStorageDriver !== undefined &&
    rawStorageDriver !== 'local' &&
    rawStorageDriver !== 's3'
  ) {
    throw new Error("Invalid STORAGE_DRIVER: expected 'local' or 's3'");
  }

  const adminMobile = readString(source, 'INITIAL_SUPER_ADMIN_MOBILE');
  const adminPassword = readString(source, 'INITIAL_SUPER_ADMIN_PASSWORD');
  const adminEmail = readString(source, 'INITIAL_SUPER_ADMIN_EMAIL');
  if ((adminMobile && !adminPassword) || (!adminMobile && adminPassword)) {
    throw new Error(
      'INITIAL_SUPER_ADMIN_MOBILE and INITIAL_SUPER_ADMIN_PASSWORD must both be set when configuring initial Super Admin bootstrap',
    );
  }
  if (adminMobile && !normalizeIndianMobile(adminMobile)) {
    throw new Error('Invalid INITIAL_SUPER_ADMIN_MOBILE format');
  }
  if (adminPassword && adminPassword.length < 8) {
    throw new Error(
      'INITIAL_SUPER_ADMIN_PASSWORD must be at least 8 characters',
    );
  }
  if (adminEmail && !isValidOptionalEmail(adminEmail)) {
    throw new Error('Invalid INITIAL_SUPER_ADMIN_EMAIL format');
  }

  if (nodeEnv === 'production') {
    const required = [
      'MONGODB_URI',
      'JWT_ACCESS_SECRET',
      'JWT_REFRESH_SECRET',
      'KYC_ENCRYPTION_KEY',
    ];
    for (const key of required) {
      if (!readString(source, key)) {
        throw new Error(
          `Missing required production environment variable: ${key}`,
        );
      }
    }

    const accessSecret = readString(source, 'JWT_ACCESS_SECRET')!;
    const refreshSecret = readString(source, 'JWT_REFRESH_SECRET')!;
    const kycKey = readString(source, 'KYC_ENCRYPTION_KEY')!;
    if (accessSecret.length < 32 || refreshSecret.length < 32) {
      throw new Error(
        'JWT_ACCESS_SECRET and JWT_REFRESH_SECRET must each be at least 32 characters in production',
      );
    }
    if (accessSecret === refreshSecret) {
      throw new Error(
        'JWT_ACCESS_SECRET and JWT_REFRESH_SECRET must be distinct in production',
      );
    }
    if (!/^[0-9a-fA-F]{64}$/.test(kycKey)) {
      throw new Error(
        'KYC_ENCRYPTION_KEY must be a 64-character hexadecimal AES-256 key in production',
      );
    }
  }

  return source;
}

export function getAppConfig(
  source: Record<string, unknown> = process.env,
): AppConfig {
  validateEnv(source);
  const nodeEnv = readString(source, 'NODE_ENV') || 'development';
  const rawPort = readString(source, 'PORT');

  return {
    nodeEnv,
    port: rawPort ? Number(rawPort) : 4000,
    apiPrefix: readString(source, 'API_PREFIX') || 'api/v1',
    mongodbUri:
      readString(source, 'MONGODB_URI') ||
      'mongodb://127.0.0.1:27017/liftcraft_works',
    jwtAccessSecret:
      readString(source, 'JWT_ACCESS_SECRET') || EPHEMERAL_JWT_ACCESS,
    jwtAccessExpiresIn: readString(source, 'JWT_ACCESS_EXPIRES_IN') || '15m',
    jwtRefreshSecret:
      readString(source, 'JWT_REFRESH_SECRET') || EPHEMERAL_JWT_REFRESH,
    jwtRefreshExpiresIn: readString(source, 'JWT_REFRESH_EXPIRES_IN') || '30d',
    kycEncryptionKey:
      readString(source, 'KYC_ENCRYPTION_KEY') || EPHEMERAL_DEV_KEY,
    corsOrigins: (
      readString(source, 'CORS_ORIGINS') ||
      'http://localhost:3000,http://localhost:3001'
    )
      .split(',')
      .map((s) => s.trim())
      .filter(Boolean),
    storageDriver: (readString(source, 'STORAGE_DRIVER') === 's3'
      ? 's3'
      : 'local') as 'local' | 's3',
    localStorageRoot: readString(source, 'LOCAL_STORAGE_ROOT') || './storage',
  };
}
