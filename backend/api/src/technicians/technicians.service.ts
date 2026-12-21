import {
  BadRequestException,
  ConflictException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import { InjectModel } from '@nestjs/mongoose';
import {
  BusinessDivision,
  IdentityDocumentType,
  isValidOptionalEmail,
  isValidTechnicianPin,
  LCW_ID_PREFIXES,
  normalizeIndianMobile,
  NotificationType,
  TechnicianRegistrationStatus,
  UPLOAD_LIMITS,
  UserRole,
  UserStatus,
  UserType,
  VerificationStatus,
} from '@lcw/shared';
import * as bcrypt from 'bcryptjs';
import * as crypto from 'crypto';
import { FilterQuery, Model, Types } from 'mongoose';
import { AuditLogsService } from '../audit-logs/audit-logs.service';
import { EncryptionService } from '../common/crypto/encryption.service';
import { AuthenticatedUser } from '../common/decorators/auth.decorators';
import {
  formatNestPaginated,
  resolveNestPagination,
} from '../common/pagination.helper';
import { CounterService } from '../database/counter.service';
import { NotificationsService } from '../notifications/notifications.service';
import { StorageBucket, UploadsService } from '../uploads/uploads.service';
import { Role, RoleDocument } from '../users/schemas/role.schema';
import { User, UserDocument } from '../users/schemas/user.schema';
import {
  VerificationDocument,
  VerificationDocumentDoc,
} from '../verification/verification-document.schema';
import {
  buildTechnicianDossierPdf,
  TechnicianDossierPdfDocumentItem,
} from './technician-dossier-pdf';
import {
  TechnicianRegistrationRequest,
  TechnicianRegistrationRequestDocument,
} from './technician-registration-request.schema';
import { Technician, TechnicianDocument } from './technician.schema';

export function parseOptionalIndianMobile(
  raw?: string | null,
): { ok: true; value: string | undefined } | { ok: false } {
  const trimmed = typeof raw === 'string' ? raw.trim() : '';
  if (!trimmed) {
    return { ok: true, value: undefined };
  }
  const normalized = normalizeIndianMobile(trimmed);
  if (!normalized) {
    return { ok: false };
  }
  return { ok: true, value: normalized };
}

function splitFullName(fullName: string): {
  firstName: string;
  lastName: string;
} {
  const parts = fullName.trim().split(/\s+/);
  return {
    firstName: parts.shift() || fullName.trim(),
    lastName: parts.join(' ') || fullName.trim(),
  };
}

function normalizeStorageBucket(bucket?: string): StorageBucket {
  if (!bucket || bucket === 'private') {
    return 'lcw-private-documents';
  }
  return bucket as StorageBucket;
}

function publicRegistrationRequest(
  request:
    | TechnicianRegistrationRequestDocument
    | (TechnicianRegistrationRequest & { _id: unknown }),
  options?: { loginPin?: string | null },
) {
  const plain =
    typeof (request as { toObject?: () => Record<string, unknown> })
      .toObject === 'function'
      ? (
          request as unknown as { toObject: () => Record<string, unknown> }
        ).toObject()
      : { ...(request as unknown as Record<string, unknown>) };

  delete plain.activeRegistrationKey;
  delete plain.approvalAttemptStartedAt;
  delete plain.pinEncrypted;

  if (options && options.loginPin !== undefined) {
    plain.loginPin = options.loginPin;
  }

  const rawDocs = Array.isArray(plain.documents)
    ? (plain.documents as Array<Record<string, unknown>>)
    : [];
  plain.documents = rawDocs.map((doc) => ({
    category: doc.category,
    documentType: doc.documentType,
    mimeType: doc.mimeType,
    sizeBytes: doc.sizeBytes,
    uploadedAt: doc.uploadedAt,
  }));

  return plain;
}

@Injectable()
export class TechniciansService {
  constructor(
    @InjectModel(Technician.name)
    private readonly technicianModel: Model<TechnicianDocument>,
    @InjectModel(TechnicianRegistrationRequest.name)
    private readonly registrationRequestModel: Model<TechnicianRegistrationRequestDocument>,
    @InjectModel(User.name)
    private readonly userModel: Model<UserDocument>,
    @InjectModel(Role.name)
    private readonly roleModel: Model<RoleDocument>,
    @InjectModel(VerificationDocument.name)
    private readonly verificationDocModel: Model<VerificationDocumentDoc>,
    private readonly counterService: CounterService,
    private readonly auditLogsService: AuditLogsService,
    private readonly notificationsService: NotificationsService,
    private readonly uploadsService: UploadsService,
    private readonly encryptionService: EncryptionService,
  ) {}

  private decryptPinSafe(pinEncrypted?: string | null): string | null {
    if (!pinEncrypted) return null;
    try {
      const decrypted = this.encryptionService.decryptText(pinEncrypted);
      return isValidTechnicianPin(decrypted) ? decrypted : null;
    } catch {
      return null;
    }
  }

  private generateSixDigitPin(): string {
    return String(crypto.randomInt(100000, 1000000));
  }

  private async ensureNoDuplicateIdentity(
    mobile: string,
    email?: string,
  ): Promise<boolean> {
    const identityClauses: Array<Record<string, unknown>> = [{ mobile }];
    if (email) identityClauses.push({ email });

    const [existingUser, existingTechnician, existingRequest] =
      await Promise.all([
        this.userModel.exists({ $or: identityClauses }),
        this.technicianModel.exists({ $or: identityClauses }),
        this.registrationRequestModel.exists({
          $or: identityClauses,
          status: {
            $in: [
              TechnicianRegistrationStatus.PENDING_APPROVAL,
              TechnicianRegistrationStatus.NEEDS_INFORMATION,
            ],
          },
        }),
      ]);
    return Boolean(existingUser || existingTechnician || existingRequest);
  }

  private async createTechnicianAccount(input: {
    firstName?: string;
    lastName?: string;
    fullName: string;
    mobile: string;
    email?: string;
    pin?: string;
    pinEncrypted?: string;
    address: string;
    emergencyContact?: string;
    joiningDate?: string;
    department: string;
    designation?: string;
    serviceAreas?: string[];
    reportingManagerId?: Types.ObjectId;
    specializations?: BusinessDivision[];
    experienceYears?: number;
    skills?: string[];
    source: 'MANUAL' | 'REGISTRATION';
    registrationRequestId?: string;
  }): Promise<{
    userId: Types.ObjectId;
    technicianId: Types.ObjectId;
    technicianCode: string;
    loginPin: string;
  }> {
    const identityClauses: Array<Record<string, unknown>> = [
      { mobile: input.mobile },
    ];
    if (input.email) identityClauses.push({ email: input.email });

    const [existingUser, existingTechnician] = await Promise.all([
      this.userModel.exists({ $or: identityClauses }),
      this.technicianModel.exists({ $or: identityClauses }),
    ]);
    if (existingUser || existingTechnician) {
      throw new ConflictException('Mobile number or email already exists');
    }

    const techRole = await this.roleModel.findOne({ name: UserRole.TECHNICIAN });
    if (!techRole) {
      throw new Error('Technician role missing');
    }

    const split = splitFullName(input.fullName);
    const firstName = (input.firstName || split.firstName).trim();
    const lastName = (input.lastName || split.lastName).trim();
    const loginPin =
      input.pin && isValidTechnicianPin(input.pin)
        ? input.pin.trim()
        : this.generateSixDigitPin();
    const pinEncrypted =
      input.pinEncrypted || this.encryptionService.encryptText(loginPin);
    const passwordHash = await bcrypt.hash(loginPin, 12);

    const user = await this.userModel.create({
      fullName: input.fullName,
      mobile: input.mobile,
      email: input.email,
      passwordHash,
      userType: UserType.TECHNICIAN,
      roleId: techRole._id,
      department: input.department,
      status: UserStatus.ACTIVE,
    });

    const technicianCode = await this.counterService.nextCode(
      'TECH',
      LCW_ID_PREFIXES.TECHNICIAN,
    );

    const now = new Date();
    const technician = await this.technicianModel.create({
      technicianCode,
      userId: user._id,
      fullName: input.fullName,
      firstName,
      lastName,
      mobile: input.mobile,
      email: input.email,
      address: input.address,
      ...(input.emergencyContact
        ? { emergencyContact: input.emergencyContact }
        : {}),
      ...(input.joiningDate ? { joiningDate: input.joiningDate } : {}),
      department: input.department,
      designation: input.designation || 'Technician',
      serviceAreas: input.serviceAreas || [],
      ...(input.reportingManagerId
        ? { reportingManagerId: input.reportingManagerId }
        : {}),
      specializations: input.specializations?.length
        ? input.specializations
        : [BusinessDivision.LIFTS_ELEVATORS],
      ...(typeof input.experienceYears === 'number'
        ? { experienceYears: input.experienceYears }
        : {}),
      skills: input.skills || [],
      source: input.source,
      ...(input.registrationRequestId
        ? { registrationRequestId: input.registrationRequestId }
        : {}),
      pinEncrypted,
      verificationStatus: VerificationStatus.VERIFIED,
      consentAccepted: true,
      consentAcceptedAt: now,
      consentVersion: '1.0',
      isActive: true,
      verifiedAt: now,
    });

    return {
      userId: user._id,
      technicianId: technician._id,
      technicianCode: technician.technicianCode,
      loginPin,
    };
  }

  async submitRegistrationRequest(dto: {
    firstName?: string;
    lastName?: string;
    fullName?: string;
    mobile: string;
    email?: string;
    pin?: string;
    confirmPin?: string;
    address?: string;
    emergencyContact?: string | null;
    experienceYears?: number;
    skills?: string[];
    preferredDepartment?: string;
    consentAccepted: boolean;
  }) {
    if (dto.consentAccepted !== true) {
      throw new BadRequestException(
        'Informed privacy consent must be accepted to register',
      );
    }

    const splitFromFull = dto.fullName ? splitFullName(dto.fullName) : undefined;
    const firstName = (dto.firstName || splitFromFull?.firstName || '').trim();
    const lastName = (dto.lastName || splitFromFull?.lastName || '').trim();
    if (!firstName || !lastName) {
      throw new BadRequestException('First name and last name are required');
    }
    const fullName = `${firstName} ${lastName}`.trim();

    const mobile = normalizeIndianMobile(dto.mobile);
    if (!mobile) {
      throw new BadRequestException(
        'Valid 10-digit Indian mobile number is required',
      );
    }

    const parsedEmergency = parseOptionalIndianMobile(dto.emergencyContact);
    if (!parsedEmergency.ok) {
      throw new BadRequestException(
        'Emergency contact must be a valid 10-digit Indian mobile number',
      );
    }

    const rawEmail = dto.email?.trim().toLowerCase() || '';
    if (!rawEmail || !isValidOptionalEmail(rawEmail)) {
      throw new BadRequestException('Valid email address is required');
    }

    const address = dto.address?.trim() || '';
    if (address.length < 5) {
      throw new BadRequestException(
        'Residential or site address (at least 5 characters) is required',
      );
    }

    const preferredDepartment = dto.preferredDepartment?.trim() || '';
    if (preferredDepartment.length < 2) {
      throw new BadRequestException('Preferred department is required');
    }

    const skills = Array.isArray(dto.skills)
      ? dto.skills.map((s) => s.trim()).filter(Boolean)
      : [];
    if (skills.length === 0) {
      throw new BadRequestException('At least one skill is required');
    }

    const experienceYears =
      typeof dto.experienceYears === 'number' &&
      Number.isFinite(dto.experienceYears) &&
      dto.experienceYears >= 0 &&
      dto.experienceYears <= 60
        ? Math.round(dto.experienceYears * 100) / 100
        : undefined;
    if (experienceYears === undefined) {
      throw new BadRequestException('Valid experienceYears (0–60) is required');
    }

    const pin = typeof dto.pin === 'string' ? dto.pin.trim() : '';
    if (!isValidTechnicianPin(pin)) {
      throw new BadRequestException('A valid 6-digit login PIN is required');
    }
    if (dto.confirmPin !== undefined && dto.confirmPin.trim() !== pin) {
      throw new BadRequestException('Entered 6-digit PINs do not match');
    }
    const pinEncrypted = this.encryptionService.encryptText(pin);

    const existingRequest = await this.registrationRequestModel
      .findOne({ $or: [{ mobile }, { email: rawEmail }] })
      .sort({ createdAt: -1 });
    if (
      existingRequest &&
      (existingRequest.status === TechnicianRegistrationStatus.PENDING_APPROVAL ||
        existingRequest.status ===
          TechnicianRegistrationStatus.NEEDS_INFORMATION)
    ) {
      return {
        request: publicRegistrationRequest(existingRequest),
        duplicate: true,
      };
    }

    if (await this.ensureNoDuplicateIdentity(mobile, rawEmail)) {
      throw new ConflictException(
        'Mobile number or email is already registered or pending approval',
      );
    }

    const now = new Date();
    const requestCode = await this.counterService.nextCode(
      'TECHREG',
      LCW_ID_PREFIXES.TECHNICIAN_REGISTRATION,
    );

    const request = await this.registrationRequestModel.create({
      requestCode,
      firstName,
      lastName,
      fullName,
      mobile,
      email: rawEmail,
      address,
      ...(parsedEmergency.value
        ? { emergencyContact: parsedEmergency.value }
        : {}),
      experienceYears,
      skills,
      preferredDepartment,
      pinEncrypted,
      status: TechnicianRegistrationStatus.PENDING_APPROVAL,
      activeRegistrationKey: `${mobile}:${rawEmail}`,
      consentAccepted: true,
      consentAcceptedAt: now,
      consentVersion: '1.0',
      submittedAt: now,
    });

    await this.auditLogsService.log({
      action: 'TECHNICIAN_REGISTRATION_SUBMITTED',
      entityType: 'TechnicianRegistrationRequest',
      entityId: request._id.toString(),
      afterState: { requestCode, mobile, status: request.status },
    });

    await this.notificationsService.notifyCrmAdmins({
      type: NotificationType.NEW_TECHNICIAN_REGISTRATION,
      title: 'New Technician Registration Request',
      message: `${fullName} (${requestCode}) submitted a registration request awaiting Super Admin approval.`,
      entityType: 'TechnicianRegistrationRequest',
      entityId: request._id.toString(),
    });

    return {
      request: publicRegistrationRequest(request),
    };
  }

  async checkRegistrationStatus(dto: { requestId: string; mobile: string }) {
    if (!Types.ObjectId.isValid(dto.requestId)) {
      throw new NotFoundException('Registration request not found');
    }
    const mobile = normalizeIndianMobile(dto.mobile);
    if (!mobile) {
      throw new BadRequestException('Valid mobile number is required');
    }

    const request = await this.registrationRequestModel.findOne({
      _id: new Types.ObjectId(dto.requestId),
      mobile,
    });
    if (!request) {
      throw new NotFoundException('Registration request not found');
    }
    return { request: publicRegistrationRequest(request) };
  }

  async uploadRegistrationDocument(
    dto: {
      requestId: string;
      mobile: string;
      documentType: IdentityDocumentType;
    },
    file?: Express.Multer.File,
  ) {
    if (!file) {
      throw new BadRequestException('Document file is required');
    }
    if (!Types.ObjectId.isValid(dto.requestId)) {
      throw new NotFoundException('Registration request not found');
    }
    const mobile = normalizeIndianMobile(dto.mobile);
    if (!mobile) {
      throw new BadRequestException('Valid mobile number is required');
    }

    const request = await this.registrationRequestModel.findOne({
      _id: new Types.ObjectId(dto.requestId),
      mobile,
    });
    if (!request) {
      throw new NotFoundException('Registration request not found');
    }
    if (
      request.status !== TechnicianRegistrationStatus.PENDING_APPROVAL &&
      request.status !== TechnicianRegistrationStatus.NEEDS_INFORMATION
    ) {
      throw new ConflictException(
        'Registration request is no longer editable',
      );
    }

    const stored = await this.uploadsService.storeFile(file, {
      bucket: 'lcw-private-documents',
      folder: `technician-registration/${request.requestCode}`,
      allowedMimes: UPLOAD_LIMITS.ALLOWED_KYC_MIME_TYPES,
      encrypt: false,
    });

    const document = {
      category: 'IDENTITY_PROOF' as const,
      documentType: dto.documentType,
      bucket: stored.bucket,
      storageKey: stored.storageKey,
      mimeType: stored.mimeType,
      sizeBytes: stored.sizeBytes,
      sha256Checksum: stored.sha256Checksum,
      uploadedAt: new Date(),
    };
    const previousDoc = request.documents?.[0];

    try {
      await this.registrationRequestModel.updateOne(
        { _id: request._id, mobile },
        { $set: { documents: [document] } },
      );
    } catch (error) {
      await this.uploadsService
        .deleteFile(stored.bucket, stored.storageKey)
        .catch(() => undefined);
      throw error;
    }

    if (
      previousDoc?.storageKey &&
      previousDoc.storageKey !== stored.storageKey
    ) {
      await this.uploadsService
        .deleteFile(
          (previousDoc.bucket === 'private'
            ? 'lcw-private-documents'
            : previousDoc.bucket || 'lcw-private-documents') as StorageBucket,
          previousDoc.storageKey,
        )
        .catch(() => undefined);
    }

    await this.auditLogsService.log({
      action: 'TECHNICIAN_REGISTRATION_DOCUMENT_UPLOADED',
      entityType: 'TechnicianRegistrationRequest',
      entityId: request._id.toString(),
      afterState: {
        documentType: dto.documentType,
        mimeType: stored.mimeType,
        sizeBytes: stored.sizeBytes,
      },
    });

    return {
      document: {
        category: document.category,
        documentType: document.documentType,
        mimeType: document.mimeType,
        sizeBytes: document.sizeBytes,
        uploadedAt: document.uploadedAt,
      },
    };
  }

  async listRegistrationRequests(query: Record<string, unknown>) {
    const rawStatus =
      typeof query.status === 'string' ? query.status.trim() : undefined;
    const { page, limit, skip, sort, search } = resolveNestPagination(query, {
      defaultLimit: 20,
      defaultSortBy: 'submittedAt',
      defaultSortOrder: 'desc',
      allowedSortFields: [
        'submittedAt',
        'createdAt',
        'requestCode',
        'fullName',
        'status',
      ],
    });

    const filter: FilterQuery<TechnicianRegistrationRequestDocument> = {};
    if (rawStatus) {
      const validStatuses = new Set<string>(
        Object.values(TechnicianRegistrationStatus),
      );
      const statuses = rawStatus
        .split(',')
        .map((s) => s.trim())
        .filter(Boolean);
      if (statuses.some((s) => !validStatuses.has(s))) {
        throw new BadRequestException('Invalid registration status filter');
      }
      if (statuses.length === 1) {
        filter.status = statuses[0];
      } else if (statuses.length > 1) {
        filter.status = { $in: statuses };
      }
    }

    if (search) {
      const regex = new RegExp(
        search.replace(/[.*+?^${}()|[\]\\]/g, '\\$&'),
        'i',
      );
      filter.$or = [
        { requestCode: regex },
        { fullName: regex },
        { mobile: regex },
        { email: regex },
        { preferredDepartment: regex },
      ];
    }

    const [items, total] = await Promise.all([
      this.registrationRequestModel
        .find(filter)
        .select('+pinEncrypted')
        .sort(sort)
        .skip(skip)
        .limit(limit)
        .lean(),
      this.registrationRequestModel.countDocuments(filter),
    ]);

    return formatNestPaginated(
      items.map((item) =>
        publicRegistrationRequest(
          item as unknown as TechnicianRegistrationRequestDocument,
          {
            loginPin: this.decryptPinSafe(
              (item as { pinEncrypted?: string }).pinEncrypted,
            ),
          },
        ),
      ),
      total,
      page,
      limit,
    );
  }

  async getRegistrationRequest(id: string) {
    if (!Types.ObjectId.isValid(id)) {
      throw new BadRequestException('Invalid registration request ID');
    }
    const request = await this.registrationRequestModel
      .findById(id)
      .select('+pinEncrypted')
      .lean();
    if (!request) {
      throw new NotFoundException('Registration request not found');
    }
    return {
      request: publicRegistrationRequest(
        request as unknown as TechnicianRegistrationRequestDocument,
        {
          loginPin: this.decryptPinSafe(
            (request as { pinEncrypted?: string }).pinEncrypted,
          ),
        },
      ),
    };
  }

  async getRegistrationDocumentBuffer(id: string, actor: AuthenticatedUser) {
    if (!Types.ObjectId.isValid(id)) {
      throw new BadRequestException('Invalid registration request ID');
    }
    const request = await this.registrationRequestModel.findById(id).lean();
    const document = request?.documents?.[0];
    if (!document) {
      throw new NotFoundException('Document not found');
    }

    const bucket = (
      document.bucket === 'private'
        ? 'lcw-private-documents'
        : document.bucket || 'lcw-private-documents'
    ) as StorageBucket;

    const buffer = await this.uploadsService.readFileBuffer(
      bucket,
      document.storageKey,
      false,
    );

    await this.auditLogsService.log({
      actorUserId: actor.userId,
      actorRole: actor.role,
      action: 'TECHNICIAN_REGISTRATION_DOCUMENT_ACCESSED',
      entityType: 'TechnicianRegistrationRequest',
      entityId: id,
      afterState: { documentType: document.documentType },
    });

    return { buffer, mimeType: document.mimeType };
  }

  async approveRegistrationRequest(id: string, actor: AuthenticatedUser) {
    if (!Types.ObjectId.isValid(id)) {
      throw new BadRequestException('Invalid registration request ID');
    }
    const reqObjId = new Types.ObjectId(id);
    const request = await this.registrationRequestModel
      .findById(reqObjId)
      .select('+pinEncrypted');
    if (!request) {
      throw new NotFoundException('Registration request not found');
    }

    if (
      request.status === TechnicianRegistrationStatus.APPROVED &&
      request.technicianId
    ) {
      const existingTech = await this.technicianModel
        .findById(request.technicianId)
        .select('+pinEncrypted')
        .lean();
      const loginPin =
        this.decryptPinSafe(existingTech?.pinEncrypted) ||
        this.decryptPinSafe(request.pinEncrypted);
      return {
        request: publicRegistrationRequest(request, { loginPin }),
        alreadyApproved: true,
        technicianId: request.technicianId.toString(),
        technicianCode: existingTech?.technicianCode,
        mobile: request.mobile,
        loginPin,
      };
    }

    if (
      request.status === TechnicianRegistrationStatus.APPROVED &&
      request.approvalAttemptStartedAt &&
      Date.now() - new Date(request.approvalAttemptStartedAt).getTime() <
        10 * 60_000
    ) {
      throw new ConflictException(
        'Registration approval is already in progress',
      );
    }

    if (request.status === TechnicianRegistrationStatus.APPROVED) {
      const recovered = await this.registrationRequestModel.findOneAndUpdate(
        {
          _id: reqObjId,
          status: TechnicianRegistrationStatus.APPROVED,
          approvalAttemptStartedAt: {
            $lte: new Date(Date.now() - 10 * 60_000),
          },
        },
        {
          $set: {
            status: TechnicianRegistrationStatus.PENDING_APPROVAL,
            activeRegistrationKey: `${request.mobile}:${request.email || ''}`,
          },
        },
      );
      if (!recovered) {
        throw new ConflictException(
          'Registration approval cannot be retried yet',
        );
      }
    } else if (
      request.status !== TechnicianRegistrationStatus.PENDING_APPROVAL &&
      request.status !== TechnicianRegistrationStatus.NEEDS_INFORMATION
    ) {
      throw new ConflictException('Registration request cannot be approved');
    }

    const lock = await this.registrationRequestModel.findOneAndUpdate(
      {
        _id: reqObjId,
        status: {
          $in: [
            TechnicianRegistrationStatus.PENDING_APPROVAL,
            TechnicianRegistrationStatus.NEEDS_INFORMATION,
          ],
        },
      },
      {
        $set: {
          status: TechnicianRegistrationStatus.APPROVED,
          approvedBy: new Types.ObjectId(actor.userId),
          approvedAt: new Date(),
          approvalAttemptStartedAt: new Date(),
        },
        $unset: { activeRegistrationKey: '' },
      },
      { new: true },
    );
    if (!lock) {
      throw new ConflictException('Registration request was already processed');
    }

    const identityClauses: Array<Record<string, unknown>> = [
      { mobile: request.mobile },
    ];
    if (request.email) identityClauses.push({ email: request.email });

    const requestedPin = this.decryptPinSafe(request.pinEncrypted);
    const resolvedPin = requestedPin || this.generateSixDigitPin();
    const resolvedPinEncrypted =
      requestedPin && request.pinEncrypted
        ? request.pinEncrypted
        : this.encryptionService.encryptText(resolvedPin);

    const existingTech = await this.technicianModel
      .findOne({ $or: identityClauses })
      .select('+pinEncrypted');
    let created: {
      userId: Types.ObjectId;
      technicianId: Types.ObjectId;
      technicianCode: string;
      loginPin: string;
    };

    if (existingTech) {
      let existingPin = this.decryptPinSafe(existingTech.pinEncrypted);
      if (!existingPin) {
        existingPin = resolvedPin;
        const passwordHash = await bcrypt.hash(existingPin, 12);
        await Promise.all([
          this.userModel.updateOne(
            { _id: existingTech.userId },
            { $set: { passwordHash, status: UserStatus.ACTIVE } },
          ),
          this.technicianModel.updateOne(
            { _id: existingTech._id },
            { $set: { pinEncrypted: resolvedPinEncrypted } },
          ),
        ]);
      }
      created = {
        userId: existingTech.userId,
        technicianId: existingTech._id,
        technicianCode: existingTech.technicianCode,
        loginPin: existingPin,
      };
    } else {
      const existingUser = await this.userModel.exists({
        $or: identityClauses,
      });
      if (existingUser) {
        await this.registrationRequestModel.updateOne(
          { _id: reqObjId },
          {
            $set: {
              status: TechnicianRegistrationStatus.PENDING_APPROVAL,
              activeRegistrationKey: `${request.mobile}:${request.email || ''}`,
            },
          },
        );
        throw new ConflictException(
          'Mobile number or email already belongs to another account',
        );
      }

      created = await this.createTechnicianAccount({
        firstName: request.firstName,
        lastName: request.lastName,
        fullName: request.fullName,
        mobile: request.mobile,
        email: request.email,
        pin: resolvedPin,
        pinEncrypted: resolvedPinEncrypted,
        address: request.address,
        emergencyContact: request.emergencyContact,
        department: request.preferredDepartment,
        designation: 'Technician',
        specializations: [BusinessDivision.LIFTS_ELEVATORS],
        experienceYears: request.experienceYears,
        skills: request.skills,
        source: 'REGISTRATION',
        registrationRequestId: id,
      });
    }

    const updatedRequest = await this.registrationRequestModel
      .findByIdAndUpdate(
        reqObjId,
        {
          $set: {
            technicianId: created.technicianId,
            userId: created.userId,
            status: TechnicianRegistrationStatus.APPROVED,
            pinEncrypted: resolvedPinEncrypted,
          },
        },
        { new: true },
      )
      .select('+pinEncrypted');

    await this.auditLogsService.log({
      actorUserId: actor.userId,
      actorRole: actor.role,
      action: 'TECHNICIAN_REGISTRATION_APPROVED',
      entityType: 'TechnicianRegistrationRequest',
      entityId: id,
      afterState: {
        technicianId: created.technicianId.toString(),
        technicianCode: created.technicianCode,
        status: TechnicianRegistrationStatus.APPROVED,
      },
    });

    return {
      request: publicRegistrationRequest(updatedRequest || lock, {
        loginPin: created.loginPin,
      }),
      technicianId: created.technicianId.toString(),
      technicianCode: created.technicianCode,
      mobile: request.mobile,
      loginPin: created.loginPin,
    };
  }

  async rejectRegistrationRequest(
    id: string,
    reason: string,
    actor: AuthenticatedUser,
  ) {
    if (!Types.ObjectId.isValid(id)) {
      throw new BadRequestException('Invalid registration request ID');
    }
    const trimmed = reason?.trim() || '';
    if (trimmed.length < 10 || trimmed.length > 500) {
      throw new BadRequestException(
        'Rejection reason must be between 10 and 500 characters',
      );
    }

    const request = await this.registrationRequestModel.findById(id);
    if (!request) {
      throw new NotFoundException('Registration request not found');
    }
    if (
      request.status !== TechnicianRegistrationStatus.PENDING_APPROVAL &&
      request.status !== TechnicianRegistrationStatus.NEEDS_INFORMATION
    ) {
      throw new ConflictException('Registration request cannot be rejected');
    }

    const updated = await this.registrationRequestModel.findOneAndUpdate(
      {
        _id: new Types.ObjectId(id),
        status: {
          $in: [
            TechnicianRegistrationStatus.PENDING_APPROVAL,
            TechnicianRegistrationStatus.NEEDS_INFORMATION,
          ],
        },
      },
      {
        $set: {
          status: TechnicianRegistrationStatus.REJECTED,
          rejectionReason: trimmed,
          rejectedBy: new Types.ObjectId(actor.userId),
          rejectedAt: new Date(),
        },
        $unset: { activeRegistrationKey: '' },
      },
      { new: true },
    );
    if (!updated) {
      throw new ConflictException('Registration request was already processed');
    }

    await this.auditLogsService.log({
      actorUserId: actor.userId,
      actorRole: actor.role,
      action: 'TECHNICIAN_REGISTRATION_REJECTED',
      entityType: 'TechnicianRegistrationRequest',
      entityId: id,
      afterState: {
        status: TechnicianRegistrationStatus.REJECTED,
        rejectionReason: trimmed,
      },
    });

    return { request: publicRegistrationRequest(updated) };
  }

  async requestRegistrationInfo(
    id: string,
    message: string,
    actor: AuthenticatedUser,
  ) {
    if (!Types.ObjectId.isValid(id)) {
      throw new BadRequestException('Invalid registration request ID');
    }
    const trimmed = message?.trim() || '';
    if (trimmed.length < 10 || trimmed.length > 500) {
      throw new BadRequestException(
        'Information request message must be between 10 and 500 characters',
      );
    }

    const updated = await this.registrationRequestModel.findOneAndUpdate(
      {
        _id: new Types.ObjectId(id),
        status: TechnicianRegistrationStatus.PENDING_APPROVAL,
      },
      {
        $set: {
          status: TechnicianRegistrationStatus.NEEDS_INFORMATION,
          informationRequest: trimmed,
          informationRequestedBy: new Types.ObjectId(actor.userId),
          informationRequestedAt: new Date(),
        },
      },
      { new: true },
    );
    if (!updated) {
      throw new ConflictException('Registration request cannot be updated');
    }

    await this.auditLogsService.log({
      actorUserId: actor.userId,
      actorRole: actor.role,
      action: 'TECHNICIAN_REGISTRATION_INFORMATION_REQUESTED',
      entityType: 'TechnicianRegistrationRequest',
      entityId: id,
      afterState: { status: TechnicianRegistrationStatus.NEEDS_INFORMATION },
    });

    return { request: publicRegistrationRequest(updated) };
  }

  async createManualTechnician(
    dto: {
      fullName: string;
      mobile: string;
      email: string;
      pin?: string;
      address: string;
      emergencyContact?: string | null;
      joiningDate: string;
      department: string;
      designation: string;
      serviceAreas?: string[];
      reportingManagerId?: string;
      specializations?: BusinessDivision[];
    },
    actor: AuthenticatedUser,
  ) {
    const mobile = normalizeIndianMobile(dto.mobile);
    if (!mobile) {
      throw new BadRequestException('Valid Indian mobile number is required');
    }
    const parsedEmergency = parseOptionalIndianMobile(dto.emergencyContact);
    if (!parsedEmergency.ok) {
      throw new BadRequestException('Invalid emergency contact mobile number');
    }
    const email = dto.email.trim().toLowerCase();
    if (!isValidOptionalEmail(email)) {
      throw new BadRequestException('Valid email address is required');
    }
    const requestedPin = typeof dto.pin === 'string' ? dto.pin.trim() : undefined;
    if (requestedPin !== undefined && requestedPin !== '' && !isValidTechnicianPin(requestedPin)) {
      throw new BadRequestException('Login PIN must be exactly 6 digits');
    }
    if (await this.ensureNoDuplicateIdentity(mobile, email)) {
      throw new ConflictException('Mobile number or email already exists');
    }

    let managerOid: Types.ObjectId | undefined;
    if (dto.reportingManagerId) {
      if (!Types.ObjectId.isValid(dto.reportingManagerId)) {
        throw new BadRequestException('Invalid reporting manager ID');
      }
      managerOid = new Types.ObjectId(dto.reportingManagerId);
      const manager = await this.userModel.exists({
        _id: managerOid,
        userType: UserType.CRM_STAFF,
        status: UserStatus.ACTIVE,
      });
      if (!manager) {
        throw new BadRequestException(
          'Reporting manager must be an active CRM user',
        );
      }
    }

    const created = await this.createTechnicianAccount({
      fullName: dto.fullName.trim(),
      mobile,
      email,
      ...(requestedPin ? { pin: requestedPin } : {}),
      address: dto.address.trim(),
      ...(parsedEmergency.value
        ? { emergencyContact: parsedEmergency.value }
        : {}),
      joiningDate: dto.joiningDate.trim(),
      department: dto.department.trim(),
      designation: dto.designation.trim(),
      serviceAreas: dto.serviceAreas,
      reportingManagerId: managerOid,
      specializations: dto.specializations,
      source: 'MANUAL',
    });

    await this.auditLogsService.log({
      actorUserId: actor.userId,
      actorRole: actor.role,
      action: 'TECHNICIAN_MANUAL_CREATED',
      entityType: 'Technician',
      entityId: created.technicianId.toString(),
      afterState: {
        technicianCode: created.technicianCode,
        mobile,
        department: dto.department,
        isActive: true,
      },
    });

    return {
      technicianId: created.technicianId.toString(),
      technicianCode: created.technicianCode,
      mobile,
      loginPin: created.loginPin,
    };
  }

  async updateProfile(
    id: string,
    dto: {
      fullName?: string;
      mobile?: string;
      email?: string;
      address?: string;
      emergencyContact?: string | null;
      joiningDate?: string;
      department?: string;
      designation?: string;
      serviceAreas?: string[];
      reportingManagerId?: string | null;
      specializations?: BusinessDivision[];
    },
    actor: AuthenticatedUser,
  ) {
    if (!Types.ObjectId.isValid(id)) {
      throw new BadRequestException('Invalid technician ID');
    }
    const before = await this.technicianModel.findById(id);
    if (!before) throw new NotFoundException('Technician not found');

    const $set: Record<string, unknown> = {};
    const $unset: Record<string, ''> = {};

    for (const key of [
      'fullName',
      'address',
      'joiningDate',
      'department',
      'designation',
      'serviceAreas',
      'specializations',
    ] as const) {
      if (dto[key] !== undefined) {
        $set[key] = dto[key];
      }
    }

    if (dto.emergencyContact !== undefined) {
      const parsedEmergency = parseOptionalIndianMobile(dto.emergencyContact);
      if (!parsedEmergency.ok) {
        throw new BadRequestException(
          'Invalid emergency contact mobile number',
        );
      }
      if (parsedEmergency.value) {
        $set.emergencyContact = parsedEmergency.value;
      } else {
        $unset.emergencyContact = '';
      }
    }

    if (dto.fullName) {
      const names = splitFullName(dto.fullName);
      $set.firstName = names.firstName;
      $set.lastName = names.lastName;
      await this.userModel.updateOne(
        { _id: before.userId },
        { $set: { fullName: dto.fullName.trim() } },
      );
    }

    if (dto.mobile) {
      const mobile = normalizeIndianMobile(dto.mobile);
      if (!mobile) {
        throw new BadRequestException('Invalid mobile number');
      }
      const [dupTech, dupUser] = await Promise.all([
        this.technicianModel.exists({ _id: { $ne: before._id }, mobile }),
        this.userModel.exists({ _id: { $ne: before.userId }, mobile }),
      ]);
      if (dupTech || dupUser) {
        throw new ConflictException(
          'Mobile number already belongs to another technician',
        );
      }
      $set.mobile = mobile;
      await this.userModel.updateOne(
        { _id: before.userId },
        { $set: { mobile } },
      );
    }

    if (dto.email) {
      const email = dto.email.trim().toLowerCase();
      if (!isValidOptionalEmail(email)) {
        throw new BadRequestException('Invalid email address');
      }
      const [dupTech, dupUser] = await Promise.all([
        this.technicianModel.exists({ _id: { $ne: before._id }, email }),
        this.userModel.exists({ _id: { $ne: before.userId }, email }),
      ]);
      if (dupTech || dupUser) {
        throw new ConflictException(
          'Email already belongs to another technician',
        );
      }
      $set.email = email;
      await this.userModel.updateOne(
        { _id: before.userId },
        { $set: { email } },
      );
    }

    if (dto.reportingManagerId !== undefined) {
      if (dto.reportingManagerId === null || dto.reportingManagerId === '') {
        $unset.reportingManagerId = '';
      } else {
        if (!Types.ObjectId.isValid(dto.reportingManagerId)) {
          throw new BadRequestException('Invalid reporting manager ID');
        }
        const managerOid = new Types.ObjectId(dto.reportingManagerId);
        const manager = await this.userModel.exists({
          _id: managerOid,
          userType: UserType.CRM_STAFF,
          status: UserStatus.ACTIVE,
        });
        if (!manager) {
          throw new BadRequestException(
            'Reporting manager must be an active CRM user',
          );
        }
        $set.reportingManagerId = managerOid;
      }
    }

    if (
      Object.keys($set).length === 0 &&
      Object.keys($unset).length === 0
    ) {
      throw new BadRequestException(
        'At least one valid technician field is required',
      );
    }

    const updated = await this.technicianModel.findByIdAndUpdate(
      before._id,
      {
        ...(Object.keys($set).length > 0 ? { $set } : {}),
        ...(Object.keys($unset).length > 0 ? { $unset } : {}),
      },
      { new: true },
    );

    await this.auditLogsService.log({
      actorUserId: actor.userId,
      actorRole: actor.role,
      action: 'TECHNICIAN_UPDATED',
      entityType: 'Technician',
      entityId: id,
      beforeState: before.toObject() as unknown as Record<string, unknown>,
      afterState: (updated?.toObject() ||
        before.toObject()) as unknown as Record<string, unknown>,
    });

    return updated || before;
  }

  async issueSetupInvitation(_id: string): Promise<never> {
    throw new BadRequestException(
      'Password setup invitations are disabled. Technicians sign in with their registered mobile number and 6-digit PIN.',
    );
  }

  async setupTechnicianPassword(_dto: {
    token: string;
    password: string;
  }): Promise<never> {
    throw new BadRequestException(
      'Password setup has been replaced by 6-digit PIN authentication. Sign in using your mobile number and 6-digit PIN in the Technician App.',
    );
  }

  async resetTechnicianPin(
    id: string,
    dto: { pin?: string },
    actor: AuthenticatedUser,
  ) {
    if (!Types.ObjectId.isValid(id)) {
      throw new BadRequestException('Invalid technician ID');
    }
    const tech = await this.technicianModel.findById(id);
    if (!tech) {
      throw new NotFoundException('Technician not found');
    }

    const customPin = typeof dto.pin === 'string' ? dto.pin.trim() : '';
    if (customPin && !isValidTechnicianPin(customPin)) {
      throw new BadRequestException('PIN must be exactly 6 digits');
    }
    const newPin = customPin || this.generateSixDigitPin();
    const pinEncrypted = this.encryptionService.encryptText(newPin);
    const passwordHash = await bcrypt.hash(newPin, 12);

    await Promise.all([
      this.technicianModel.updateOne(
        { _id: tech._id },
        { $set: { pinEncrypted } },
      ),
      this.userModel.updateOne(
        { _id: tech.userId },
        {
          $set: { passwordHash },
          $unset: { passwordSetupTokenHash: '', passwordSetupExpiresAt: '' },
        },
      ),
      ...(tech.registrationRequestId &&
      Types.ObjectId.isValid(tech.registrationRequestId)
        ? [
            this.registrationRequestModel.updateOne(
              { _id: new Types.ObjectId(tech.registrationRequestId) },
              { $set: { pinEncrypted } },
            ),
          ]
        : []),
    ]);

    await this.auditLogsService.log({
      actorUserId: actor.userId,
      actorRole: actor.role,
      action: 'TECHNICIAN_PIN_RESET',
      entityType: 'Technician',
      entityId: tech._id.toString(),
      afterState: {
        technicianCode: tech.technicianCode,
        mode: customPin ? 'CUSTOM' : 'GENERATED',
      },
    });

    return {
      technicianId: tech._id.toString(),
      technicianCode: tech.technicianCode,
      mobile: tech.mobile,
      loginPin: newPin,
    };
  }

  private async loadMergedDocumentsForTechnicians(
    items: Array<{ _id: Types.ObjectId; registrationRequestId?: string }>,
  ) {
    const techIds = items.map((t) => t._id);
    const reqIds = items
      .map((t) => t.registrationRequestId)
      .filter((id): id is string => Boolean(id && Types.ObjectId.isValid(id)))
      .map((id) => new Types.ObjectId(id));

    const [kycDocs, regReqs] = await Promise.all([
      techIds.length > 0
        ? this.verificationDocModel
            .find({ technicianId: { $in: techIds } })
            .sort({ createdAt: -1 })
            .lean()
        : Promise.resolve([]),
      reqIds.length > 0
        ? this.registrationRequestModel
            .find({ _id: { $in: reqIds } })
            .select('documents')
            .lean()
        : Promise.resolve([]),
    ]);

    const regDocsByReqId = new Map<string, Array<Record<string, unknown>>>();
    for (const req of regReqs) {
      regDocsByReqId.set(
        req._id.toString(),
        (req.documents || []) as unknown as Array<Record<string, unknown>>,
      );
    }

    const kycDocsByTechId = new Map<string, Array<Record<string, unknown>>>();
    for (const doc of kycDocs) {
      const key = doc.technicianId.toString();
      const list = kycDocsByTechId.get(key) || [];
      list.push(doc as unknown as Record<string, unknown>);
      kycDocsByTechId.set(key, list);
    }

    return { kycDocsByTechId, regDocsByReqId };
  }

  private sanitizeTechnicianRecord(
    tech: Record<string, unknown>,
    kycDocs: Array<Record<string, unknown>>,
    regDocs: Array<Record<string, unknown>>,
  ) {
    const loginPin = this.decryptPinSafe(
      typeof tech.pinEncrypted === 'string' ? tech.pinEncrypted : undefined,
    );
    const plain: Record<string, unknown> = { ...tech };
    delete plain.pinEncrypted;

    const mergedDocs = [
      ...kycDocs.map((d) => ({
        id: String(d._id || ''),
        source: 'KYC' as const,
        category: String(d.documentCategory || 'IDENTITY_PROOF'),
        documentType: String(d.documentType || ''),
        maskedDocumentNumber: d.maskedDocumentNumber
          ? String(d.maskedDocumentNumber)
          : undefined,
        mimeType: String(d.mimeType || ''),
        sizeBytes: typeof d.sizeBytes === 'number' ? d.sizeBytes : undefined,
        reviewStatus: d.reviewStatus ? String(d.reviewStatus) : undefined,
        uploadedAt: d.createdAt || d.uploadedAt,
      })),
      ...regDocs.map((d, idx) => ({
        id: `reg-${idx}`,
        source: 'REGISTRATION' as const,
        category: String(d.category || 'IDENTITY_PROOF'),
        documentType: String(d.documentType || ''),
        mimeType: String(d.mimeType || ''),
        sizeBytes: typeof d.sizeBytes === 'number' ? d.sizeBytes : undefined,
        reviewStatus: 'SUBMITTED_WITH_REGISTRATION',
        uploadedAt: d.uploadedAt,
      })),
    ];

    return {
      ...plain,
      loginPin,
      hasProfilePhoto: Boolean(plain.profilePhotoStorageKey),
      documents: mergedDocs,
    };
  }

  async generateTechnicianPdf(id: string, actor: AuthenticatedUser) {
    if (!Types.ObjectId.isValid(id)) {
      throw new NotFoundException('Technician not found');
    }
    const tech = await this.technicianModel
      .findById(id)
      .select('+pinEncrypted')
      .lean();
    if (!tech) {
      throw new NotFoundException('Technician not found');
    }

    const { kycDocsByTechId, regDocsByReqId } =
      await this.loadMergedDocumentsForTechnicians([tech]);
    const kycDocs = kycDocsByTechId.get(tech._id.toString()) || [];
    const regDocs = tech.registrationRequestId
      ? regDocsByReqId.get(tech.registrationRequestId) || []
      : [];

    let profilePhoto: { buffer: Buffer; mimeType: string } | undefined;
    if (tech.profilePhotoStorageKey) {
      try {
        const photoBuf = await this.uploadsService.readFileBuffer(
          'lcw-private-documents',
          tech.profilePhotoStorageKey,
          false,
        );
        const lower = tech.profilePhotoStorageKey.toLowerCase();
        profilePhoto = {
          buffer: photoBuf,
          mimeType: lower.endsWith('.png') ? 'image/png' : 'image/jpeg',
        };
      } catch {
        profilePhoto = undefined;
      }
    }

    const pdfDocs: TechnicianDossierPdfDocumentItem[] = [];
    for (const d of kycDocs) {
      let buffer: Buffer | undefined;
      try {
        buffer = await this.uploadsService.readFileBuffer(
          normalizeStorageBucket(
            typeof d.storageBucket === 'string' ? d.storageBucket : undefined,
          ),
          String(d.storageKey || ''),
          true,
        );
      } catch {
        buffer = undefined;
      }
      pdfDocs.push({
        source: 'KYC',
        category: String(d.documentCategory || 'IDENTITY_PROOF'),
        documentType: String(d.documentType || ''),
        maskedDocumentNumber: d.maskedDocumentNumber
          ? String(d.maskedDocumentNumber)
          : undefined,
        mimeType: String(d.mimeType || 'application/octet-stream'),
        sizeBytes: typeof d.sizeBytes === 'number' ? d.sizeBytes : undefined,
        reviewStatus: d.reviewStatus ? String(d.reviewStatus) : undefined,
        uploadedAt: d.createdAt as Date | string | undefined,
        buffer,
      });
    }

    for (const d of regDocs) {
      let buffer: Buffer | undefined;
      try {
        buffer = await this.uploadsService.readFileBuffer(
          normalizeStorageBucket(
            typeof d.bucket === 'string' ? d.bucket : undefined,
          ),
          String(d.storageKey || ''),
          false,
        );
      } catch {
        buffer = undefined;
      }
      pdfDocs.push({
        source: 'REGISTRATION',
        category: String(d.category || 'IDENTITY_PROOF'),
        documentType: String(d.documentType || ''),
        mimeType: String(d.mimeType || 'application/octet-stream'),
        sizeBytes: typeof d.sizeBytes === 'number' ? d.sizeBytes : undefined,
        reviewStatus: 'SUBMITTED_WITH_REGISTRATION',
        uploadedAt: d.uploadedAt as Date | string | undefined,
        buffer,
      });
    }

    const loginPin = this.decryptPinSafe(
      typeof (tech as { pinEncrypted?: string }).pinEncrypted === 'string'
        ? (tech as { pinEncrypted?: string }).pinEncrypted
        : undefined,
    );
    const displayName =
      tech.fullName || `${tech.firstName} ${tech.lastName}`.trim();

    const buffer = await buildTechnicianDossierPdf({
      title: 'Technician Profile & KYC Dossier',
      subtitle: `${tech.designation || 'Technician'} • ${tech.department || 'Field Operations'}`,
      referenceCode: tech.technicianCode,
      generatedAt: new Date(),
      fullName: displayName,
      mobile: tech.mobile,
      loginPin,
      email: tech.email,
      address: tech.address,
      emergencyContact: tech.emergencyContact,
      department: tech.department,
      designation: tech.designation,
      joiningDate: tech.joiningDate,
      experienceYears: tech.experienceYears,
      skills: tech.skills,
      specializations: tech.specializations,
      serviceAreas: tech.serviceAreas,
      statusLabel: tech.isActive ? 'ACTIVE' : 'INACTIVE',
      verificationLabel: tech.verificationStatus || 'VERIFIED',
      sourceLabel: tech.source,
      profilePhoto,
      documents: pdfDocs,
    });

    await this.auditLogsService.log({
      actorUserId: actor.userId,
      actorRole: actor.role,
      action: 'TECHNICIAN_PDF_DOWNLOADED',
      entityType: 'Technician',
      entityId: tech._id.toString(),
      afterState: {
        technicianCode: tech.technicianCode,
        documentCount: pdfDocs.length,
      },
    });

    return {
      buffer,
      filename: `${tech.technicianCode}-dossier.pdf`,
    };
  }

  async generateRegistrationRequestPdf(id: string, actor: AuthenticatedUser) {
    if (!Types.ObjectId.isValid(id)) {
      throw new BadRequestException('Invalid registration request ID');
    }
    const request = await this.registrationRequestModel
      .findById(id)
      .select('+pinEncrypted')
      .lean();
    if (!request) {
      throw new NotFoundException('Registration request not found');
    }

    const pdfDocs: TechnicianDossierPdfDocumentItem[] = [];
    for (const d of request.documents || []) {
      let buffer: Buffer | undefined;
      try {
        buffer = await this.uploadsService.readFileBuffer(
          normalizeStorageBucket(d.bucket),
          d.storageKey,
          false,
        );
      } catch {
        buffer = undefined;
      }
      pdfDocs.push({
        source: 'REGISTRATION',
        category: d.category || 'IDENTITY_PROOF',
        documentType: d.documentType || '',
        mimeType: d.mimeType || 'application/octet-stream',
        sizeBytes: d.sizeBytes,
        reviewStatus: request.status,
        uploadedAt: d.uploadedAt,
        buffer,
      });
    }

    const loginPin = this.decryptPinSafe(
      (request as { pinEncrypted?: string }).pinEncrypted,
    );

    const buffer = await buildTechnicianDossierPdf({
      title: 'Technician Registration Request Dossier',
      subtitle: `Department: ${request.preferredDepartment} • Request Status: ${request.status}`,
      referenceCode: request.requestCode,
      generatedAt: new Date(),
      fullName: request.fullName,
      mobile: request.mobile,
      loginPin,
      email: request.email,
      address: request.address,
      emergencyContact: request.emergencyContact,
      department: request.preferredDepartment,
      experienceYears: request.experienceYears,
      skills: request.skills,
      statusLabel: request.status,
      verificationLabel: request.status,
      sourceLabel: 'SELF_REGISTRATION',
      rejectionReason: request.rejectionReason,
      requestedInfoMessage: request.informationRequest,
      documents: pdfDocs,
    });

    await this.auditLogsService.log({
      actorUserId: actor.userId,
      actorRole: actor.role,
      action: 'TECHNICIAN_REGISTRATION_PDF_DOWNLOADED',
      entityType: 'TechnicianRegistrationRequest',
      entityId: request._id.toString(),
      afterState: {
        requestCode: request.requestCode,
        documentCount: pdfDocs.length,
      },
    });

    return {
      buffer,
      filename: `${request.requestCode}-registration.pdf`,
    };
  }

  async getHistory(id: string) {
    if (!Types.ObjectId.isValid(id)) {
      throw new BadRequestException('Invalid technician ID');
    }
    const exists = await this.technicianModel.exists({ _id: id });
    if (!exists) throw new NotFoundException('Technician not found');

    const res = await this.auditLogsService.findAll({
      entityId: id,
      limit: 100,
    });
    return { items: res.items };
  }

  async findAll(query: {
    page?: number;
    limit?: number;
    verificationStatus?: VerificationStatus;
    isActive?: boolean;
    search?: string;
  }) {
    const page = Math.max(1, Number(query.page || 1));
    const limit = Math.min(100, Math.max(1, Number(query.limit || 20)));
    const filter: FilterQuery<TechnicianDocument> = {};
    if (query.verificationStatus) {
      filter.verificationStatus = query.verificationStatus;
    }
    if (typeof query.isActive === 'boolean') {
      filter.isActive = query.isActive;
    }
    if (query.search) {
      filter.$or = [
        { technicianCode: { $regex: query.search, $options: 'i' } },
        { fullName: { $regex: query.search, $options: 'i' } },
        { firstName: { $regex: query.search, $options: 'i' } },
        { lastName: { $regex: query.search, $options: 'i' } },
        { mobile: { $regex: query.search, $options: 'i' } },
      ];
    }

    const [items, total] = await Promise.all([
      this.technicianModel
        .find(filter)
        .select('+pinEncrypted')
        .sort({ createdAt: -1 })
        .skip((page - 1) * limit)
        .limit(limit)
        .lean(),
      this.technicianModel.countDocuments(filter),
    ]);

    const { kycDocsByTechId, regDocsByReqId } =
      await this.loadMergedDocumentsForTechnicians(items);

    const enrichedItems = items.map((item) =>
      this.sanitizeTechnicianRecord(
        item as unknown as Record<string, unknown>,
        kycDocsByTechId.get(item._id.toString()) || [],
        item.registrationRequestId
          ? regDocsByReqId.get(item.registrationRequestId) || []
          : [],
      ),
    );

    return {
      items: enrichedItems,
      meta: { page, limit, total, totalPages: Math.ceil(total / limit) || 1 },
    };
  }

  async findById(id: string) {
    if (!Types.ObjectId.isValid(id)) {
      throw new NotFoundException('Technician not found');
    }
    const tech = await this.technicianModel
      .findById(id)
      .select('+pinEncrypted')
      .lean();
    if (!tech) throw new NotFoundException('Technician not found');

    const { kycDocsByTechId, regDocsByReqId } =
      await this.loadMergedDocumentsForTechnicians([tech]);

    return this.sanitizeTechnicianRecord(
      tech as unknown as Record<string, unknown>,
      kycDocsByTechId.get(tech._id.toString()) || [],
      tech.registrationRequestId
        ? regDocsByReqId.get(tech.registrationRequestId) || []
        : [],
    );
  }

  async updateActiveStatus(
    id: string,
    isActive: boolean,
    actorId: string,
    actorRole: string,
  ) {
    if (!Types.ObjectId.isValid(id)) {
      throw new NotFoundException('Technician not found');
    }
    const tech = await this.technicianModel.findById(id);
    if (!tech) throw new NotFoundException('Technician not found');

    const prev = tech.isActive;
    tech.isActive =
      tech.verificationStatus === VerificationStatus.VERIFIED ? isActive : false;
    await tech.save();

    await this.auditLogsService.log({
      actorUserId: actorId,
      actorRole,
      action: tech.isActive
        ? 'TECHNICIAN_ACTIVATED'
        : 'TECHNICIAN_DEACTIVATED',
      entityType: 'Technician',
      entityId: tech._id.toString(),
      beforeState: { isActive: prev },
      afterState: { isActive: tech.isActive },
    });

    return tech;
  }
}
