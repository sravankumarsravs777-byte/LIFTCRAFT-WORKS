import { isValidOptionalEmail, normalizeIndianMobile } from '@lcw/shared';
import * as crypto from 'crypto';

const EPHEMERAL_DEV_KEY = crypto.randomBytes(32).toString('hex');
const EPHEMERAL_JWT_ACCESS = crypto.randomBytes(32).toString('hex');
const EPHEMERAL_JWT_REFRESH = crypto.randomBytes(32).toString('hex');

export interface S3StorageConfig {
  endpoint: string;
  region: string;
  accessKeyId: string;
  secretAccessKey: string;
}

export interface OmnichannelIntegrationsConfig {
  publicApiBaseUrl: string;
  metaAppSecret?: string;
  metaWebhookVerifyToken?: string;
  metaPageAccessToken?: string;
  metaPageId?: string;
  whatsappCloudApiToken?: string;
  whatsappPhoneNumberId?: string;
  whatsappBusinessAccountId?: string;
  instagramAccessToken?: string;
  instagramAccountId?: string;
  googleAdsWebhookKey?: string;
}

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
  s3?: S3StorageConfig;
  integrations?: OmnichannelIntegrationsConfig;
}

export interface InitialSuperAdminBootstrap {
  name: string;
  mobile: string;
  email: string;
  password: string;
}

const INITIAL_SUPER_ADMIN_KEYS = [
  'INITIAL_SUPER_ADMIN_NAME',
  'INITIAL_SUPER_ADMIN_MOBILE',
  'INITIAL_SUPER_ADMIN_EMAIL',
  'INITIAL_SUPER_ADMIN_PASSWORD',
] as const;
const PRODUCTION_CRM_ORIGIN = 'https://lcwcrm-production.up.railway.app';

function readString(
  source: Record<string, unknown>,
  key: string,
): string | undefined {
  const val = source[key];
  if (typeof val !== 'string') return undefined;
  const trimmed = val.trim();
  return trimmed.length > 0 ? trimmed : undefined;
}

export function getInitialSuperAdminBootstrap(
  source: Record<string, unknown> = process.env,
): InitialSuperAdminBootstrap | undefined {
  const configured = INITIAL_SUPER_ADMIN_KEYS.some((key) =>
    Object.prototype.hasOwnProperty.call(source, key),
  );
  if (!configured) return undefined;

  const name = readString(source, 'INITIAL_SUPER_ADMIN_NAME');
  const mobileInput = readString(source, 'INITIAL_SUPER_ADMIN_MOBILE');
  const emailInput = readString(source, 'INITIAL_SUPER_ADMIN_EMAIL');
  const rawPassword = source.INITIAL_SUPER_ADMIN_PASSWORD;
  const password = typeof rawPassword === 'string' ? rawPassword : undefined;

  const missingKeys = INITIAL_SUPER_ADMIN_KEYS.filter((key) => {
    if (key === 'INITIAL_SUPER_ADMIN_PASSWORD') {
      return password === undefined || password.trim().length === 0;
    }
    return !readString(source, key);
  });
  if (missingKeys.length > 0) {
    throw new Error(
      `Incomplete initial Super Admin bootstrap configuration; set all four variables. Missing: ${missingKeys.join(', ')}`,
    );
  }
  if (!name || !mobileInput || !emailInput || password === undefined) {
    throw new Error('Invalid initial Super Admin bootstrap configuration');
  }

  const mobile = normalizeIndianMobile(mobileInput);
  if (!mobile) {
    throw new Error('Invalid INITIAL_SUPER_ADMIN_MOBILE format');
  }
  if (password.length < 8) {
    throw new Error(
      'INITIAL_SUPER_ADMIN_PASSWORD must be at least 8 characters',
    );
  }

  const email = emailInput.toLowerCase();
  if (!isValidOptionalEmail(email)) {
    throw new Error('Invalid INITIAL_SUPER_ADMIN_EMAIL format');
  }

  return { name, mobile, email, password };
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
  if (rawStorageDriver === 's3') {
    for (const key of ['S3_ENDPOINT', 'S3_ACCESS_KEY_ID', 'S3_SECRET_ACCESS_KEY']) {
      if (!readString(source, key)) {
        throw new Error(`Missing required S3 storage environment variable: ${key}`);
      }
    }
  }

  getInitialSuperAdminBootstrap(source);
  if (!rawMongoUri) {
    throw new Error('Missing required environment variable: MONGODB_URI');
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
  const mongodbUri = readString(source, 'MONGODB_URI');
  if (!mongodbUri) {
    throw new Error('Missing required environment variable: MONGODB_URI');
  }
  const corsOrigins = (
    readString(source, 'CORS_ORIGINS') ||
    (nodeEnv === 'production'
      ? PRODUCTION_CRM_ORIGIN
      : 'http://localhost:3000,http://localhost:3001')
  )
    .split(',')
    .map((origin) => origin.trim())
    .filter(Boolean);
  if (
    nodeEnv === 'production' &&
    !corsOrigins.includes(PRODUCTION_CRM_ORIGIN)
  ) {
    corsOrigins.push(PRODUCTION_CRM_ORIGIN);
  }

  const storageDriver = (readString(source, 'STORAGE_DRIVER') === 's3'
    ? 's3'
    : 'local') as 'local' | 's3';

  return {
    nodeEnv,
    port: rawPort ? Number(rawPort) : 4000,
    apiPrefix: readString(source, 'API_PREFIX') || 'api/v1',
    mongodbUri,
    jwtAccessSecret:
      readString(source, 'JWT_ACCESS_SECRET') || EPHEMERAL_JWT_ACCESS,
    jwtAccessExpiresIn: readString(source, 'JWT_ACCESS_EXPIRES_IN') || '15m',
    jwtRefreshSecret:
      readString(source, 'JWT_REFRESH_SECRET') || EPHEMERAL_JWT_REFRESH,
    jwtRefreshExpiresIn: readString(source, 'JWT_REFRESH_EXPIRES_IN') || '30d',
    kycEncryptionKey:
      readString(source, 'KYC_ENCRYPTION_KEY') || EPHEMERAL_DEV_KEY,
    corsOrigins,
    storageDriver,
    localStorageRoot: readString(source, 'LOCAL_STORAGE_ROOT') || './storage',
    ...(storageDriver === 's3'
      ? {
          s3: {
            endpoint: readString(source, 'S3_ENDPOINT')!.replace(/\/+$/, ''),
            region: readString(source, 'S3_REGION') || 'auto',
            accessKeyId: readString(source, 'S3_ACCESS_KEY_ID')!,
            secretAccessKey: readString(source, 'S3_SECRET_ACCESS_KEY')!,
          },
        }
      : {}),
    integrations: {
      publicApiBaseUrl:
        readString(source, 'PUBLIC_API_BASE_URL')?.replace(/\/+$/, '') ||
        'https://api.liftcraftworks.in/api/v1',
      metaAppSecret: readString(source, 'META_APP_SECRET'),
      metaWebhookVerifyToken: readString(source, 'META_WEBHOOK_VERIFY_TOKEN'),
      metaPageAccessToken: readString(source, 'META_PAGE_ACCESS_TOKEN'),
      metaPageId: readString(source, 'META_PAGE_ID'),
      whatsappCloudApiToken: readString(source, 'WHATSAPP_CLOUD_API_TOKEN'),
      whatsappPhoneNumberId: readString(source, 'WHATSAPP_PHONE_NUMBER_ID'),
      whatsappBusinessAccountId: readString(
        source,
        'WHATSAPP_BUSINESS_ACCOUNT_ID',
      ),
      instagramAccessToken: readString(source, 'INSTAGRAM_ACCESS_TOKEN'),
      instagramAccountId: readString(source, 'INSTAGRAM_ACCOUNT_ID'),
      googleAdsWebhookKey: readString(source, 'GOOGLE_ADS_WEBHOOK_KEY'),
    },
  };
}
