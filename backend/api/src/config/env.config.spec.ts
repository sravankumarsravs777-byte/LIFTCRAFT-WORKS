import { getAppConfig, validateEnv } from './env.config';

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

  it('rejects partial or malformed INITIAL_SUPER_ADMIN_* configuration', () => {
    expect(() =>
      validateEnv({
        NODE_ENV: 'development',
        INITIAL_SUPER_ADMIN_MOBILE: '9876543210',
      }),
    ).toThrow('must both be set');

    expect(() =>
      validateEnv({
        NODE_ENV: 'development',
        INITIAL_SUPER_ADMIN_MOBILE: '123',
        INITIAL_SUPER_ADMIN_PASSWORD: 'ValidPassword1!',
      }),
    ).toThrow('Invalid INITIAL_SUPER_ADMIN_MOBILE');
  });
});
