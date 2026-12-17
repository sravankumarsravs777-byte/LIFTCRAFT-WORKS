import { ForbiddenException, NotFoundException } from '@nestjs/common';
import { UserRole, UserType } from '@lcw/shared';
import { Types } from 'mongoose';
import { EncryptionService } from '../common/crypto/encryption.service';
import { MediaService } from '../media/media.service';
import { UploadsService } from './uploads.service';
import { VerificationService } from '../verification/verification.service';

describe('Supabase Storage driver, private-bucket isolation, and rollback', () => {
  const baseEnv = { ...process.env };
  const originalFetch = global.fetch;

  beforeEach(() => {
    process.env.NODE_ENV = 'staging';
    process.env.MONGODB_URI = 'mongodb://127.0.0.1:27017/lcw_staging';
    process.env.JWT_ACCESS_SECRET = 'a'.repeat(48);
    process.env.JWT_REFRESH_SECRET = 'b'.repeat(48);
    process.env.KYC_ENCRYPTION_KEY = '0123456789abcdef'.repeat(4);
    process.env.STORAGE_DRIVER = 'supabase';
    process.env.SUPABASE_URL = 'https://oddqlkwpeooqavphbtwd.supabase.co';
    process.env.SUPABASE_SECRET_KEY = 'sb_secret_staging_test_only';
    process.env.SUPABASE_PUBLIC_BUCKET = 'lcw-public-media';
    process.env.SUPABASE_PRIVATE_BUCKET = 'lcw-private-documents';
  });

  afterEach(() => {
    process.env = { ...baseEnv };
    global.fetch = originalFetch;
    jest.restoreAllMocks();
  });

  it('routes public buckets to lcw-public-media and private/KYC/operations buckets to lcw-private-documents', async () => {
    const fetchMock = jest.fn().mockResolvedValue({
      ok: true,
      status: 200,
      text: async () => '',
    });
    global.fetch = fetchMock as unknown as typeof fetch;

    const encryption = new EncryptionService();
    const uploads = new UploadsService(encryption);

    const pngHeader = Buffer.from([
      0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, 0, 0, 0, 1,
    ]);
    const file = {
      buffer: pngHeader,
      mimetype: 'image/png',
      originalname: 'photo.png',
      size: pngHeader.length,
    } as Express.Multer.File;

    const pubRes = await uploads.storeFile(file, {
      bucket: 'lcw-public-website',
      folder: 'portfolio',
      allowedMimes: ['image/png'],
      encrypt: false,
    });
    expect(pubRes.bucket).toBe('lcw-public-media');
    expect(fetchMock.mock.calls[0][0]).toContain(
      '/storage/v1/object/lcw-public-media/portfolio/',
    );

    const privRes = await uploads.storeFile(file, {
      bucket: 'lcw-private-kyc',
      folder: 'kyc/LCW-TECH-0001',
      allowedMimes: ['image/png'],
      encrypt: true,
    });
    expect(privRes.bucket).toBe('lcw-private-documents');
    expect(fetchMock.mock.calls[1][0]).toContain(
      '/storage/v1/object/lcw-private-documents/kyc/LCW-TECH-0001/',
    );
  });

  it('reads both Worker unencrypted private images and NestJS AES-GCM encrypted KYC buffers seamlessly', async () => {
    const encryption = new EncryptionService();
    const uploads = new UploadsService(encryption);

    const jpegBytes = Buffer.from([
      0xff, 0xd8, 0xff, 0xe0, 0x00, 0x10, 0x4a, 0x46, 0x49, 0x46, 0x00, 0x01,
    ]);
    const encryptedBytes = encryption.encryptBuffer(jpegBytes);

    const fetchMock = jest
      .fn()
      .mockResolvedValueOnce({
        ok: true,
        status: 200,
        arrayBuffer: async () => jpegBytes,
      })
      .mockResolvedValueOnce({
        ok: true,
        status: 200,
        arrayBuffer: async () => encryptedBytes,
      });
    global.fetch = fetchMock as unknown as typeof fetch;

    const workerRead = await uploads.readFileBuffer(
      'lcw-private-documents',
      'kyc/worker-file.jpg',
      true,
    );
    expect(workerRead.equals(jpegBytes)).toBe(true);

    const nestRead = await uploads.readFileBuffer(
      'lcw-private-documents',
      'kyc/nest-file.jpg.enc',
      true,
    );
    expect(nestRead.equals(jpegBytes)).toBe(true);
  });

  it('blocks public delivery of private buckets and rolls back Supabase object if Media create fails', async () => {
    const fetchMock = jest.fn().mockResolvedValue({
      ok: true,
      status: 200,
      text: async () => '',
    });
    global.fetch = fetchMock as unknown as typeof fetch;

    const encryption = new EncryptionService();
    const uploads = new UploadsService(encryption);

    const privateAssetId = new Types.ObjectId();
    const mediaService = new MediaService(
      {
        findOne: jest.fn().mockReturnValue({
          select: jest.fn().mockReturnValue({
            lean: jest.fn().mockResolvedValue(null),
          }),
        }),
        findById: jest.fn().mockReturnValue({
          lean: jest.fn().mockResolvedValue({
            _id: privateAssetId,
            bucket: 'lcw-private-documents',
            storageKey: 'enquiries/secret.png',
          }),
        }),
        create: jest.fn().mockRejectedValue(new Error('DB write error')),
      } as any,
      {} as any,
      uploads,
      { nextCode: jest.fn().mockResolvedValue('LCW-MED-0001') } as any,
      { log: jest.fn() } as any,
    );

    const pngHeader = Buffer.from([
      0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, 0, 0, 0, 1,
    ]);
    await expect(
      mediaService.uploadAsset(
        {
          buffer: pngHeader,
          mimetype: 'image/png',
          originalname: 'hero.png',
          size: pngHeader.length,
        } as Express.Multer.File,
        { title: 'Hero Image' },
        {
          userId: new Types.ObjectId().toString(),
          role: UserRole.SUPER_ADMIN,
          userType: UserType.CRM_STAFF,
          permissions: ['media.write'],
          fullName: 'Admin',
          mobile: '9000000000',
        },
      ),
    ).rejects.toThrow('DB write error');

    // Second fetch call is the rollback DELETE against lcw-public-media
    expect(fetchMock).toHaveBeenCalledTimes(2);
    expect(fetchMock.mock.calls[1][1].method).toBe('DELETE');

    await expect(
      mediaService.getPublicFile(privateAssetId.toString()),
    ).rejects.toThrow(NotFoundException);
  });

  it('prevents cross-technician KYC signed URL access with 403 Forbidden', async () => {
    const ownerTechId = new Types.ObjectId();
    const otherTechId = new Types.ObjectId();

    const verification = new VerificationService(
      {} as any,
      {
        findById: jest.fn().mockReturnValue({
          lean: jest.fn().mockResolvedValue({
            _id: new Types.ObjectId(),
            technicianId: ownerTechId,
            storageBucket: 'lcw-private-documents',
            storageKey: 'kyc/LCW-TECH-0001/id.pdf.enc',
            mimeType: 'application/pdf',
            documentType: 'AADHAAR',
          }),
        }),
      } as any,
      {} as any,
      {
        createSignedDownloadToken: jest.fn().mockReturnValue('signed-token'),
      } as any,
      new EncryptionService(),
      { log: jest.fn().mockResolvedValue(undefined) } as any,
      {} as any,
    );

    await expect(
      verification.getSignedDocumentUrl(new Types.ObjectId().toString(), {
        userId: new Types.ObjectId().toString(),
        role: UserRole.TECHNICIAN,
        userType: UserType.TECHNICIAN,
        permissions: [],
        technicianId: otherTechId.toString(),
        fullName: 'Other Tech',
        mobile: '9000000009',
      }),
    ).rejects.toThrow(ForbiddenException);
  });
});
