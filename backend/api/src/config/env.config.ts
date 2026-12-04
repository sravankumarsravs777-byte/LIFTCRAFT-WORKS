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

export function getAppConfig(): AppConfig {
  const nodeEnv = process.env.NODE_ENV || 'development';
  if (nodeEnv === 'production') {
    const required = [
      'MONGODB_URI',
      'JWT_ACCESS_SECRET',
      'JWT_REFRESH_SECRET',
      'KYC_ENCRYPTION_KEY',
    ];
    for (const key of required) {
      if (!process.env[key]) {
        throw new Error(`Missing required production environment variable: ${key}`);
      }
    }
  }

  return {
    nodeEnv,
    port: Number(process.env.PORT || 4000),
    apiPrefix: process.env.API_PREFIX || 'api/v1',
    mongodbUri:
      process.env.MONGODB_URI || 'mongodb://127.0.0.1:27017/liftcraft_works',
    jwtAccessSecret: process.env.JWT_ACCESS_SECRET || EPHEMERAL_JWT_ACCESS,
    jwtAccessExpiresIn: process.env.JWT_ACCESS_EXPIRES_IN || '15m',
    jwtRefreshSecret: process.env.JWT_REFRESH_SECRET || EPHEMERAL_JWT_REFRESH,
    jwtRefreshExpiresIn: process.env.JWT_REFRESH_EXPIRES_IN || '30d',
    kycEncryptionKey: process.env.KYC_ENCRYPTION_KEY || EPHEMERAL_DEV_KEY,
    corsOrigins: (
      process.env.CORS_ORIGINS || 'http://localhost:3000,http://localhost:3001'
    )
      .split(',')
      .map((s) => s.trim())
      .filter(Boolean),
    storageDriver: (process.env.STORAGE_DRIVER === 's3' ? 's3' : 'local') as
      | 'local'
      | 's3',
    localStorageRoot: process.env.LOCAL_STORAGE_ROOT || './storage',
  };
}
