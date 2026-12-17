import { BadRequestException, ConflictException } from '@nestjs/common';
import {
  AttendanceStatus,
  TechnicianRegistrationStatus,
  UserRole,
  UserStatus,
  UserType,
} from '@lcw/shared';
import * as bcrypt from 'bcryptjs';
import * as crypto from 'crypto';
import { Types } from 'mongoose';
import { verifyCompatPasswordHash } from '../common/crypto/password-hash.util';
import { GpsService } from '../gps/gps.service';
import {
  parseOptionalIndianMobile,
  TechniciansService,
} from './technicians.service';

function makeWorkerPbkdf2Hash(plain: string, iterations = 100000): string {
  const salt = crypto.randomBytes(16);
  const digest = crypto.pbkdf2Sync(plain, salt, iterations, 32, 'sha256');
  return `pbkdf2_sha256$${iterations}$${salt.toString('hex')}$${digest.toString('hex')}`;
}

describe('TechniciansService onboarding, password setup & parity', () => {
  const baseEnv = { ...process.env };

  beforeEach(() => {
    process.env.NODE_ENV = 'test';
    process.env.MONGODB_URI = 'mongodb://127.0.0.1:27017/lcw_test';
    process.env.JWT_ACCESS_SECRET = 'a'.repeat(48);
    process.env.JWT_REFRESH_SECRET = 'b'.repeat(48);
    process.env.KYC_ENCRYPTION_KEY = '0123456789abcdef'.repeat(4);
    process.env.WEBSITE_URL = 'https://staging.lcw-website.pages.dev';
  });

  afterEach(() => {
    process.env = { ...baseEnv };
  });

  it('treats emergencyContact as strictly optional without defaulting to primary mobile', () => {
    expect(parseOptionalIndianMobile(undefined)).toEqual({
      ok: true,
      value: undefined,
    });
    expect(parseOptionalIndianMobile(null)).toEqual({
      ok: true,
      value: undefined,
    });
    expect(parseOptionalIndianMobile('   ')).toEqual({
      ok: true,
      value: undefined,
    });
    expect(parseOptionalIndianMobile('9876543210')).toEqual({
      ok: true,
      value: '9876543210',
    });
    expect(parseOptionalIndianMobile('12345')).toEqual({ ok: false });
  });

  it('accepts technician self-registration without emergencyContact and omits the field', async () => {
    const createMock = jest.fn().mockImplementation(async (doc) => ({
      _id: new Types.ObjectId('6b234d0d0bc4e4bb75cf8761'),
      ...doc,
      toObject() {
        return { _id: this._id, ...doc };
      },
    }));

    const regModel = {
      findOne: jest.fn().mockReturnValue({
        sort: jest.fn().mockResolvedValue(null),
      }),
      exists: jest.fn().mockResolvedValue(null),
      create: createMock,
    } as any;

    const service = new TechniciansService(
      { exists: jest.fn().mockResolvedValue(null) } as any,
      regModel,
      { exists: jest.fn().mockResolvedValue(null) } as any,
      {} as any,
      { nextCode: jest.fn().mockResolvedValue('LCW-REG-0001') } as any,
      { log: jest.fn().mockResolvedValue(undefined) } as any,
      { notifyCrmAdmins: jest.fn().mockResolvedValue(undefined) } as any,
      {} as any,
    );

    const res = await service.submitRegistrationRequest({
      fullName: 'Ravi Kumar',
      mobile: '9502326793',
      email: 'ravi@liftcraftworks.in',
      address: 'Hyderabad Madhapur Site 14',
      emergencyContact: '',
      experienceYears: 4,
      skills: ['Passenger Elevators'],
      preferredDepartment: 'Field Operations',
      consentAccepted: true,
    });

    expect(createMock).toHaveBeenCalledTimes(1);
    const savedPayload = createMock.mock.calls[0][0];
    expect(savedPayload.requestCode).toBe('LCW-REG-0001');
    expect(savedPayload.status).toBe(
      TechnicianRegistrationStatus.PENDING_APPROVAL,
    );
    expect('emergencyContact' in savedPayload).toBe(false);
    expect(res.request.requestCode).toBe('LCW-REG-0001');
  });

  it('approves registration request, stores hashed setup token, and completes setupPassword flow', async () => {
    const reqId = new Types.ObjectId();
    const userId = new Types.ObjectId();
    const techId = new Types.ObjectId();
    const roleId = new Types.ObjectId();
    const actorUserId = new Types.ObjectId().toString();

    const pendingReq: Record<string, any> = {
      _id: reqId,
      requestCode: 'LCW-REG-0001',
      firstName: 'Ravi',
      lastName: 'Kumar',
      fullName: 'Ravi Kumar',
      mobile: '9502326793',
      email: 'ravi@liftcraftworks.in',
      address: 'Hyderabad Madhapur',
      experienceYears: 4,
      skills: ['Elevators'],
      preferredDepartment: 'Field Operations',
      status: TechnicianRegistrationStatus.PENDING_APPROVAL,
      toObject() {
        return { ...this };
      },
    };

    const userStore: Record<string, any> = {};

    const registrationRequestModel = {
      findById: jest.fn().mockResolvedValue(pendingReq),
      findOneAndUpdate: jest.fn().mockImplementation(async (_q, update) => ({
        ...pendingReq,
        ...(update.$set || {}),
        toObject() {
          return { ...pendingReq, ...(update.$set || {}) };
        },
      })),
      findByIdAndUpdate: jest.fn().mockImplementation(async (_id, update) => ({
        ...pendingReq,
        ...(update.$set || {}),
        technicianId: techId,
        userId,
        status: TechnicianRegistrationStatus.APPROVED,
        toObject() {
          return {
            ...pendingReq,
            ...(update.$set || {}),
            technicianId: techId,
            userId,
            status: TechnicianRegistrationStatus.APPROVED,
          };
        },
      })),
    } as any;

    const userModel = {
      exists: jest.fn().mockResolvedValue(null),
      create: jest.fn().mockImplementation(async (doc) => {
        Object.assign(userStore, { _id: userId, ...doc });
        return userStore;
      }),
      updateOne: jest.fn().mockImplementation(async (filter, update) => {
        if (
          filter.passwordSetupTokenHash &&
          filter.passwordSetupTokenHash !== userStore.passwordSetupTokenHash
        ) {
          return { matchedCount: 0 };
        }
        if (update.$set) Object.assign(userStore, update.$set);
        if (update.$unset) {
          for (const key of Object.keys(update.$unset)) {
            delete userStore[key];
          }
        }
        return { matchedCount: 1 };
      }),
      findOne: jest.fn().mockImplementation(async (filter) => {
        if (
          filter.passwordSetupTokenHash &&
          filter.passwordSetupTokenHash === userStore.passwordSetupTokenHash
        ) {
          return userStore;
        }
        return null;
      }),
    } as any;

    const techModel = {
      exists: jest.fn().mockResolvedValue(null),
      findOne: jest.fn().mockResolvedValue(null),
      create: jest.fn().mockImplementation(async (doc) => ({
        _id: techId,
        ...doc,
      })),
    } as any;

    const counterMock = {
      nextCode: jest.fn().mockResolvedValue('LCW-TECH-0002'),
    } as any;

    const service = new TechniciansService(
      techModel,
      registrationRequestModel,
      userModel,
      { findOne: jest.fn().mockResolvedValue({ _id: roleId, name: UserRole.TECHNICIAN }) } as any,
      counterMock,
      { log: jest.fn().mockResolvedValue(undefined) } as any,
      { notifyCrmAdmins: jest.fn().mockResolvedValue(undefined) } as any,
      {} as any,
    );

    const approved = await service.approveRegistrationRequest(
      reqId.toString(),
      {
        userId: actorUserId,
        role: UserRole.SUPER_ADMIN,
        userType: UserType.CRM_STAFF,
        permissions: ['technicians.verify'],
        fullName: 'Super Admin',
        mobile: '9000000000',
      },
    );

    expect(approved.technicianCode).toBe('LCW-TECH-0002');
    expect(approved.setupUrl).toBeDefined();
    expect(approved.setupUrl).toContain(
      'https://staging.lcw-website.pages.dev/technician/setup-password?token=',
    );

    const rawToken = decodeURIComponent(
      (approved.setupUrl || '').split('token=')[1] || '',
    );
    expect(rawToken.length).toBeGreaterThanOrEqual(32);
    const expectedHash = crypto
      .createHash('sha256')
      .update(rawToken)
      .digest('hex');
    expect(userStore.passwordSetupTokenHash).toBe(expectedHash);

    await expect(
      service.setupTechnicianPassword({
        token: rawToken,
        password: 'short',
      }),
    ).rejects.toThrow(BadRequestException);

    const done = await service.setupTechnicianPassword({
      token: rawToken,
      password: 'ValidTechnicianPassword#2026',
    });
    expect(done.setupComplete).toBe(true);
    expect(userStore.passwordSetupTokenHash).toBeUndefined();
    expect(userStore.status).toBe(UserStatus.ACTIVE);
    expect(
      await bcrypt.compare('ValidTechnicianPassword#2026', userStore.passwordHash),
    ).toBe(true);

    await expect(
      service.setupTechnicianPassword({
        token: rawToken,
        password: 'AnotherValidPassword#2026',
      }),
    ).rejects.toThrow(BadRequestException);
  });

  it('verifies both Worker PBKDF2-SHA256 hashes and NestJS bcrypt hashes identically', async () => {
    const plain = 'LiftCraft#Staging99';
    const pbkdf2Hash = makeWorkerPbkdf2Hash(plain);
    const bcryptHash = await bcrypt.hash(plain, 10);

    expect(pbkdf2Hash.startsWith('pbkdf2_sha256$')).toBe(true);
    expect(await verifyCompatPasswordHash(plain, pbkdf2Hash)).toBe(true);
    expect(await verifyCompatPasswordHash('WrongPass123', pbkdf2Hash)).toBe(
      false,
    );
    expect(await verifyCompatPasswordHash(plain, bcryptHash)).toBe(true);
    expect(await verifyCompatPasswordHash('WrongPass123', bcryptHash)).toBe(
      false,
    );
  });

  it('upserts PRESENT attendance automatically on GPS CHECK_IN event', async () => {
    const techId = new Types.ObjectId();
    const userId = new Types.ObjectId();
    const jobId = new Types.ObjectId();
    const siteId = new Types.ObjectId();
    const createGps = jest.fn().mockResolvedValue({ _id: new Types.ObjectId() });
    const updateAttendance = jest.fn().mockResolvedValue({});

    const gpsService = new GpsService(
      { create: createGps } as any,
      {
        findById: jest.fn().mockReturnValue({
          lean: jest.fn().mockResolvedValue({
            _id: jobId,
            jobCode: 'LCW-JOB-0001',
            siteId,
            activeTechnicianIds: [techId],
          }),
        }),
      } as any,
      {
        findById: jest.fn().mockReturnValue({
          select: jest.fn().mockReturnValue({
            lean: jest.fn().mockResolvedValue({ _id: techId, userId }),
          }),
        }),
      } as any,
      { updateOne: updateAttendance } as any,
    );

    await gpsService.recordEvent(techId.toString(), {
      jobId: jobId.toString(),
      eventType: 'CHECK_IN',
      latitude: 17.44,
      longitude: 78.39,
    });

    expect(createGps).toHaveBeenCalledTimes(1);
    expect(updateAttendance).toHaveBeenCalledTimes(1);
    expect(updateAttendance.mock.calls[0][1].$set.status).toBe(
      AttendanceStatus.PRESENT,
    );
    expect(updateAttendance.mock.calls[0][1].$set.source).toBe('MOBILE_GPS');
    expect(updateAttendance.mock.calls[0][2]).toEqual({ upsert: true });
  });

  it('rejects duplicate active technician registration on save conflict', async () => {
    const techModel = { exists: jest.fn().mockResolvedValue(null) } as any;
    const regModel = {
      findOne: jest.fn().mockReturnValue({ sort: jest.fn().mockResolvedValue(null) }),
      exists: jest.fn().mockResolvedValue({ _id: new Types.ObjectId() }),
    } as any;

    const service = new TechniciansService(
      techModel,
      regModel,
      { exists: jest.fn().mockResolvedValue(null) } as any,
      {} as any,
      {} as any,
      {} as any,
      {} as any,
      {} as any,
    );

    await expect(
      service.submitRegistrationRequest({
        fullName: 'Duplicate Tech',
        mobile: '9876543210',
        email: 'dup@liftcraftworks.in',
        address: 'Hyderabad Site 1',
        experienceYears: 2,
        skills: ['CCTV'],
        preferredDepartment: 'CCTV & Security',
        consentAccepted: true,
      }),
    ).rejects.toThrow(ConflictException);
  });
});
