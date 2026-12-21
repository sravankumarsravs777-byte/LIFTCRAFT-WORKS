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
      'https://crm.liftcraftworks.in',
    );
    expect(cfg.corsOrigins).not.toContain('*');
  });

  it('preserves explicit production CORS origins and includes the LCW Website and CRM origins', () => {
    const cfg = getAppConfig({
      ...validProd,
      CORS_ORIGINS: 'https://admin.example.test, https://crm.example.test',
    });
    expect(cfg.corsOrigins).toEqual([
      'https://admin.example.test',
      'https://crm.example.test',
      'https://liftcraftworks.in',
      'https://www.liftcraftworks.in',
      'https://crm.liftcraftworks.in',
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

  it('validates Supabase storage and staging secrets requirements cleanly', () => {
    expect(() =>
      validateEnv({
        NODE_ENV: 'development',
        MONGODB_URI: 'mongodb://localhost:27017/lcw-test',
        STORAGE_DRIVER: 'supabase',
      }),
    ).toThrow('SUPABASE_URL');

    expect(() =>
      validateEnv({
        NODE_ENV: 'staging',
        MONGODB_URI: 'mongodb://localhost:27017/lcw_staging',
      }),
    ).toThrow('Missing required staging environment variable: JWT_ACCESS_SECRET');

    const supaCfg = getAppConfig({
      NODE_ENV: 'staging',
      MONGODB_URI: 'mongodb://localhost:27017/lcw_staging',
      JWT_ACCESS_SECRET: 'a'.repeat(32),
      JWT_REFRESH_SECRET: 'b'.repeat(32),
      KYC_ENCRYPTION_KEY: '0123456789abcdef'.repeat(4),
      STORAGE_DRIVER: 'supabase',
      SUPABASE_URL: 'https://example.supabase.co/',
      SUPABASE_SECRET_KEY: 'sb_secret_valid_staging_key_123456',
    });
    expect(supaCfg.mongodbDbName).toBe('lcw_staging');
    expect(supaCfg.storageDriver).toBe('supabase');
    expect(supaCfg.supabase).toEqual({
      url: 'https://example.supabase.co',
      secretKey: 'sb_secret_valid_staging_key_123456',
      publicBucket: 'lcw-public-media',
      privateBucket: 'lcw-private-documents',
    });
  });

  it('enforces MongoDB database name guardrail in staging, production, and development', () => {
    const baseStaging = {
      NODE_ENV: 'staging',
      JWT_ACCESS_SECRET: 'a'.repeat(32),
      JWT_REFRESH_SECRET: 'b'.repeat(32),
      KYC_ENCRYPTION_KEY: '0123456789abcdef'.repeat(4),
    };

    // Reject empty DB paths in staging
    expect(() =>
      validateEnv({
        ...baseStaging,
        MONGODB_URI: 'mongodb+srv://user:pass@cluster.example.net/?retryWrites=true',
      }),
    ).toThrow('Missing MongoDB database name');

    expect(() =>
      validateEnv({
        ...baseStaging,
        MONGODB_URI: 'mongodb+srv://user:pass@cluster.example.net?retryWrites=true/lcw_staging',
      }),
    ).toThrow('Missing MongoDB database name');

    // Reject unsafe "test" and "lcw_production" in staging
    expect(() =>
      validateEnv({
        ...baseStaging,
        MONGODB_URI: 'mongodb+srv://user:pass@cluster.example.net/test?retryWrites=true',
      }),
    ).toThrow('Unsafe MongoDB database "test" rejected in staging');

    expect(() =>
      validateEnv({
        ...baseStaging,
        MONGODB_URI: 'mongodb+srv://user:pass@cluster.example.net/lcw_production?retryWrites=true',
      }),
    ).toThrow('Unsafe MongoDB database "lcw_production" rejected in staging');

    expect(() =>
      validateEnv({
        ...baseStaging,
        MONGODB_URI: 'mongodb+srv://user:pass@cluster.example.net/',
        MONGODB_DB_NAME: 'other_db',
      }),
    ).toThrow('expected "lcw_staging"');

    // Reject conflicting URI DB vs MONGODB_DB_NAME
    expect(() =>
      validateEnv({
        ...baseStaging,
        MONGODB_URI: 'mongodb+srv://user:pass@cluster.example.net/lcw_staging',
        MONGODB_DB_NAME: 'lcw_production',
      }),
    ).toThrow('Conflicting MongoDB database configuration');

    // Accept explicit URI path /lcw_staging and empty-path URI + MONGODB_DB_NAME=lcw_staging
    const viaUri = getAppConfig({
      ...baseStaging,
      MONGODB_URI: 'mongodb+srv://user:pass@cluster.example.net/lcw_staging?retryWrites=true',
    });
    expect(viaUri.mongodbDbName).toBe('lcw_staging');

    const viaEnvVar = getAppConfig({
      ...baseStaging,
      MONGODB_URI: 'mongodb+srv://user:pass@cluster.example.net/?retryWrites=true',
      MONGODB_DB_NAME: 'lcw_staging',
    });
    expect(viaEnvVar.mongodbDbName).toBe('lcw_staging');

    // Reject staging/test DB in production
    expect(() =>
      validateEnv({
        ...validProd,
        MONGODB_URI: 'mongodb+srv://cluster.example.net/lcw_staging',
      }),
    ).toThrow('Unsafe MongoDB database "lcw_staging" rejected in production');
  });
});
