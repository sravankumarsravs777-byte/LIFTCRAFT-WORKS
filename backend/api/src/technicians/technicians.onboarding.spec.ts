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
import { EncryptionService } from '../common/crypto/encryption.service';
import { verifyCompatPasswordHash } from '../common/crypto/password-hash.util';
import { GpsService } from '../gps/gps.service';
import {
  parseOptionalIndianMobile,
  TechniciansService,
} from './technicians.service';

function makeEncryptionMock() {
  const real = new EncryptionService();
  return {
    encryptText: (v: string) => real.encryptText(v),
    decryptText: (v: string) => real.decryptText(v),
    encryptBuffer: (b: Buffer) => real.encryptBuffer(b),
    decryptBuffer: (b: Buffer) => real.decryptBuffer(b),
  } as any;
}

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
      { find: jest.fn().mockReturnValue({ sort: jest.fn().mockReturnValue({ lean: jest.fn().mockResolvedValue([]) }) }) } as any,
      { nextCode: jest.fn().mockResolvedValue('LCW-REG-0001') } as any,
      { log: jest.fn().mockResolvedValue(undefined) } as any,
      { notifyCrmAdmins: jest.fn().mockResolvedValue(undefined) } as any,
      {} as any,
    );

    const res = await service.submitRegistrationRequest({
      fullName: 'Ravi Kumar',
      mobile: '9502326793',
      email: 'ravi@liftcraftworks.in',
      pin: '123456',
      confirmPin: '123456',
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
    expect(savedPayload.pinHash).toBeDefined();
    expect(savedPayload.pinEncrypted).toBeUndefined();
    expect(await bcrypt.compare('123456', savedPayload.pinHash)).toBe(true);
    expect(savedPayload.status).toBe(
      TechnicianRegistrationStatus.PENDING_APPROVAL,
    );
    expect('emergencyContact' in savedPayload).toBe(false);
    expect(res.request.requestCode).toBe('LCW-REG-0001');
    expect(res.request.pinEncrypted).toBeUndefined();
    expect(res.request.pinHash).toBeUndefined();
    expect(res.request.pinConfigured).toBe(true);
  });

  it('rejects registration when PIN is invalid or confirmPin does not match', async () => {
    const service = new TechniciansService(
      { exists: jest.fn().mockResolvedValue(null) } as any,
      { findOne: jest.fn(), exists: jest.fn().mockResolvedValue(null), create: jest.fn() } as any,
      { exists: jest.fn().mockResolvedValue(null) } as any,
      {} as any,
      {} as any,
      { nextCode: jest.fn() } as any,
      { log: jest.fn() } as any,
      { notifyCrmAdmins: jest.fn() } as any,
      {} as any,
    );

    await expect(
      service.submitRegistrationRequest({
        fullName: 'Ravi Kumar',
        mobile: '9502326793',
        email: 'ravi@liftcraftworks.in',
        pin: '12345',
        confirmPin: '12345',
        address: 'Hyderabad Madhapur Site 14',
        experienceYears: 4,
        skills: ['Passenger Elevators'],
        preferredDepartment: 'Field Operations',
        consentAccepted: true,
      }),
    ).rejects.toThrow(BadRequestException);

    await expect(
      service.submitRegistrationRequest({
        fullName: 'Ravi Kumar',
        mobile: '9502326793',
        email: 'ravi@liftcraftworks.in',
        pin: '123456',
        confirmPin: '654321',
        address: 'Hyderabad Madhapur Site 14',
        experienceYears: 4,
        skills: ['Passenger Elevators'],
        preferredDepartment: 'Field Operations',
        consentAccepted: true,
      }),
    ).rejects.toThrow(BadRequestException);
  });

  it('approves registration request using registration 6-digit PIN, supports CRM PIN reset, and generates PDF dossier', async () => {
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
      pinHash: await bcrypt.hash('246810', 10),
      address: 'Hyderabad Madhapur',
      experienceYears: 4,
      skills: ['Elevators'],
      preferredDepartment: 'Field Operations',
      status: TechnicianRegistrationStatus.PENDING_APPROVAL,
      documents: [],
      toObject() {
        return { ...this };
      },
    };

    const userStore: Record<string, any> = {};
    const techStore: Record<string, any> = {};

    const findByIdSelectMock = {
      select: jest.fn().mockResolvedValue(pendingReq),
    };
    const updatedReqDoc = {
      ...pendingReq,
      technicianId: techId,
      userId,
      status: TechnicianRegistrationStatus.APPROVED,
      toObject() {
        return {
          ...pendingReq,
          technicianId: techId,
          userId,
          status: TechnicianRegistrationStatus.APPROVED,
        };
      },
    };

    const registrationRequestModel = {
      find: jest.fn().mockReturnValue({
        select: jest.fn().mockReturnValue({
          lean: jest.fn().mockResolvedValue([pendingReq]),
        }),
      }),
      findById: jest.fn().mockReturnValue(findByIdSelectMock),
      findOneAndUpdate: jest.fn().mockImplementation(async (_q, update) => ({
        ...pendingReq,
        ...(update.$set || {}),
        toObject() {
          return { ...pendingReq, ...(update.$set || {}) };
        },
      })),
      findByIdAndUpdate: jest.fn().mockResolvedValue(updatedReqDoc),
      updateOne: jest.fn().mockResolvedValue({ matchedCount: 1 }),
    } as any;

    const userModel = {
      exists: jest.fn().mockResolvedValue(null),
      create: jest.fn().mockImplementation(async (doc) => {
        Object.assign(userStore, { _id: userId, ...doc });
        return userStore;
      }),
      updateOne: jest.fn().mockImplementation(async (_filter, update) => {
        if (update.$set) Object.assign(userStore, update.$set);
        return { matchedCount: 1 };
      }),
    } as any;

    const techModel = {
      exists: jest.fn().mockResolvedValue(null),
      findOne: jest.fn().mockReturnValue({
        select: jest.fn().mockResolvedValue(null),
      }),
      findById: jest.fn().mockImplementation(() => {
        const doc = { _id: techId, userId, technicianCode: 'LCW-TECH-0002', ...techStore };
        return {
          ...doc,
          select: jest.fn().mockReturnValue({
            lean: jest.fn().mockResolvedValue(doc),
          }),
        };
      }),
      create: jest.fn().mockImplementation(async (doc) => {
        Object.assign(techStore, { _id: techId, ...doc });
        return techStore;
      }),
      updateOne: jest.fn().mockImplementation(async (_filter, update) => {
        if (update.$set) Object.assign(techStore, update.$set);
        return { matchedCount: 1 };
      }),
    } as any;

    const verificationDocModel = {
      find: jest.fn().mockReturnValue({
        sort: jest.fn().mockReturnValue({
          lean: jest.fn().mockResolvedValue([]),
        }),
      }),
    } as any;

    const service = new TechniciansService(
      techModel,
      registrationRequestModel,
      userModel,
      { findOne: jest.fn().mockResolvedValue({ _id: roleId, name: UserRole.TECHNICIAN }) } as any,
      verificationDocModel,
      { nextCode: jest.fn().mockResolvedValue('LCW-TECH-0002') } as any,
      { log: jest.fn().mockResolvedValue(undefined) } as any,
      { notifyCrmAdmins: jest.fn().mockResolvedValue(undefined) } as any,
      {} as any,
    );

    const actor = {
      userId: actorUserId,
      role: UserRole.SUPER_ADMIN,
      userType: UserType.CRM_STAFF,
      permissions: ['technicians.verify'],
      fullName: 'Super Admin',
      mobile: '9000000000',
    };

    const approved = await service.approveRegistrationRequest(
      reqId.toString(),
      actor,
    );

    expect(approved.technicianCode).toBe('LCW-TECH-0002');
    expect((approved as Record<string, unknown>).loginPin).toBeUndefined();
    expect(approved.pinConfigured).toBe(true);
    expect((approved as Record<string, unknown>).setupUrl).toBeUndefined();
    expect(userStore.status).toBe(UserStatus.ACTIVE);
    expect(await bcrypt.compare('246810', userStore.passwordHash)).toBe(true);

    const reset = await service.resetTechnicianPin(
      techId.toString(),
      { pin: '654321' },
      actor,
    );
    expect((reset as Record<string, unknown>).loginPin).toBeUndefined();
    expect(reset.pinConfigured).toBe(true);
    expect(reset.sessionsRevoked).toBe(true);
    expect(await bcrypt.compare('654321', userStore.passwordHash)).toBe(true);

    const pdf = await service.generateTechnicianPdf(techId.toString(), actor);
    expect(pdf.filename).toBe('LCW-TECH-0002-dossier.pdf');
    expect(pdf.buffer.subarray(0, 5).toString('utf8')).toBe('%PDF-');

    await expect(
      service.setupTechnicianPassword({
        token: 'a'.repeat(40),
        password: 'ValidTechnicianPassword#2026',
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
      {} as any,
    );

    await expect(
      service.submitRegistrationRequest({
        fullName: 'Duplicate Tech',
        mobile: '9876543210',
        email: 'dup@liftcraftworks.in',
        pin: '123456',
        confirmPin: '123456',
        address: 'Hyderabad Site 1',
        experienceYears: 2,
        skills: ['CCTV'],
        preferredDepartment: 'CCTV & Security',
        consentAccepted: true,
      }),
    ).rejects.toThrow(ConflictException);
  });
});
