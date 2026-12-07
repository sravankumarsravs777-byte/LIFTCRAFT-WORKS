import {
  getAppConfig,
  getInitialSuperAdminBootstrap,
  validateEnv,
} from './env.config';

describe('env.config validateEnv & getAppConfig', () => {
  const validProd = {
    NODE_ENV: 'production',
    PORT: '4000',
    MONGODB_URI: 'mongodb+srv://cluster.example.net/lcw',
    JWT_ACCESS_SECRET: 'a'.repeat(48),
    JWT_REFRESH_SECRET: 'b'.repeat(48),
    KYC_ENCRYPTION_KEY: '0123456789abcdef'.repeat(4),
  };

  it('accepts valid production configuration and preserves variable names', () => {
    const cfg = getAppConfig(validProd);
    expect(cfg.nodeEnv).toBe('production');
    expect(cfg.port).toBe(4000);
    expect(cfg.storageDriver).toBe('local');
    expect(cfg.corsOrigins).toContain(
      'https://lcwcrm-production.up.railway.app',
    );
    expect(cfg.corsOrigins).not.toContain('*');
  });

  it('preserves explicit production CORS origins and includes the CRM origin', () => {
    const cfg = getAppConfig({
      ...validProd,
      CORS_ORIGINS: 'https://admin.example.test, https://crm.example.test',
    });
    expect(cfg.corsOrigins).toEqual([
      'https://admin.example.test',
      'https://crm.example.test',
      'https://lcwcrm-production.up.railway.app',
    ]);
  });

  it('rejects missing required production variables without exposing values', () => {
    const { KYC_ENCRYPTION_KEY: _omitted, ...missingKyc } = validProd;
    expect(() => validateEnv(missingKyc)).toThrow(
      'Missing required production environment variable: KYC_ENCRYPTION_KEY',
    );
  });

  it('rejects invalid KYC key format, identical JWT secrets, invalid port, and invalid URI scheme', () => {
    expect(() =>
      validateEnv({ ...validProd, KYC_ENCRYPTION_KEY: 'too-short-secret' }),
    ).toThrow('64-character hexadecimal');

    expect(() =>
      validateEnv({
        ...validProd,
        JWT_REFRESH_SECRET: validProd.JWT_ACCESS_SECRET,
      }),
    ).toThrow('must be distinct');

    expect(() => validateEnv({ NODE_ENV: 'development', PORT: '99999' })).toThrow(
      'Invalid PORT',
    );

    expect(() =>
      validateEnv({ NODE_ENV: 'development', MONGODB_URI: 'postgres://bad' }),
    ).toThrow('Invalid MONGODB_URI format');
  });

  it('requires an explicit MongoDB URI in development instead of defaulting to localhost', () => {
    expect(() =>
      getAppConfig({ NODE_ENV: 'development', PORT: '4000' }),
    ).toThrow('Missing required environment variable: MONGODB_URI');
  });

  it('requires all initial Super Admin variables when bootstrap is configured', () => {
    expect(getInitialSuperAdminBootstrap({ NODE_ENV: 'test' })).toBeUndefined();

    expect(() =>
      validateEnv({
        NODE_ENV: 'development',
        INITIAL_SUPER_ADMIN_MOBILE: '9876543210',
      }),
    ).toThrow('set all four variables');

    const validBootstrap = {
      MONGODB_URI: 'mongodb://localhost:27017/lcw-test',
      INITIAL_SUPER_ADMIN_NAME: 'Initial Admin',
      INITIAL_SUPER_ADMIN_MOBILE: '9876543210',
      INITIAL_SUPER_ADMIN_EMAIL: 'admin@example.test',
      INITIAL_SUPER_ADMIN_PASSWORD: 'BootstrapPassword1!',
    };

    expect(() =>
      validateEnv({ NODE_ENV: 'development', ...validBootstrap }),
    ).not.toThrow();

    expect(() =>
      validateEnv({
        NODE_ENV: 'development',
        ...validBootstrap,
        INITIAL_SUPER_ADMIN_EMAIL: '',
      }),
    ).toThrow('Missing: INITIAL_SUPER_ADMIN_EMAIL');

    expect(() =>
      validateEnv({
        NODE_ENV: 'development',
        ...validBootstrap,
        INITIAL_SUPER_ADMIN_NAME: '  ',
      }),
    ).toThrow('Missing: INITIAL_SUPER_ADMIN_NAME');

    expect(() =>
      validateEnv({
        NODE_ENV: 'development',
        ...validBootstrap,
        INITIAL_SUPER_ADMIN_MOBILE: '123',
      }),
    ).toThrow('Invalid INITIAL_SUPER_ADMIN_MOBILE');

    expect(() =>
      validateEnv({
        NODE_ENV: 'development',
        ...validBootstrap,
        INITIAL_SUPER_ADMIN_EMAIL: 'not-an-email',
      }),
    ).toThrow('Invalid INITIAL_SUPER_ADMIN_EMAIL');

    expect(() =>
      validateEnv({
        NODE_ENV: 'development',
        ...validBootstrap,
        INITIAL_SUPER_ADMIN_PASSWORD: 'short',
      }),
    ).toThrow('at least 8 characters');

    const passwordWithSpaces = '  BootstrapPassword1!  ';
    expect(
      getInitialSuperAdminBootstrap({
        ...validBootstrap,
        INITIAL_SUPER_ADMIN_PASSWORD: passwordWithSpaces,
      })?.password,
    ).toBe(passwordWithSpaces);

    expect(
      getInitialSuperAdminBootstrap({
        ...validBootstrap,
        INITIAL_SUPER_ADMIN_MOBILE: '+91 (98765) 43210',
        INITIAL_SUPER_ADMIN_EMAIL: ' ADMIN@EXAMPLE.TEST ',
      }),
    ).toMatchObject({
      mobile: '9876543210',
      email: 'admin@example.test',
    });

    expect(() =>
      getInitialSuperAdminBootstrap({
        ...validBootstrap,
        INITIAL_SUPER_ADMIN_PASSWORD: '        ',
      }),
    ).toThrow('Missing: INITIAL_SUPER_ADMIN_PASSWORD');
  });

  it('validates S3/R2 storage configuration when STORAGE_DRIVER=s3', () => {
    expect(() =>
      validateEnv({
        NODE_ENV: 'development',
        MONGODB_URI: 'mongodb://localhost:27017/lcw-test',
        STORAGE_DRIVER: 's3',
      }),
    ).toThrow('Missing required S3 storage environment variable: S3_ENDPOINT');

    const cfg = getAppConfig({
      NODE_ENV: 'development',
      MONGODB_URI: 'mongodb://localhost:27017/lcw-test',
      STORAGE_DRIVER: 's3',
      S3_ENDPOINT: 'https://r2.example.invalid/',
      S3_REGION: 'auto',
      S3_ACCESS_KEY_ID: 'key-id',
      S3_SECRET_ACCESS_KEY: 'secret-key',
    });
    expect(cfg.storageDriver).toBe('s3');
    expect(cfg.s3).toEqual({
      endpoint: 'https://r2.example.invalid',
      region: 'auto',
      accessKeyId: 'key-id',
      secretAccessKey: 'secret-key',
    });
  });
});
