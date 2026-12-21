import { Prop, Schema, SchemaFactory } from '@nestjs/mongoose';
import { UserStatus, UserType } from '@lcw/shared';
import { HydratedDocument, Types } from 'mongoose';

export type UserDocument = HydratedDocument<User>;

@Schema({ _id: false })
export class RefreshTokenEntry {
  @Prop({ type: String, required: true })
  tokenHash: string;

  @Prop({ type: String, default: 'default' })
  deviceId: string;

  @Prop({ type: Date, required: true })
  expiresAt: Date;
}

@Schema({ collection: 'users', timestamps: true })
export class User {
  @Prop({ type: String, trim: true, lowercase: true, unique: true, sparse: true })
  email?: string;

  @Prop({ type: String, required: true, unique: true, trim: true })
  mobile: string;

  @Prop({ type: String, required: true, select: false })
  passwordHash: string;

  @Prop({ type: String, enum: Object.values(UserType), required: true })
  userType: UserType;

  @Prop({ type: Types.ObjectId, ref: 'Role', required: true })
  roleId: Types.ObjectId;

  @Prop({ type: [String], default: [] })
  extraPermissions: string[];

  @Prop({ type: String, default: 'General' })
  department: string;

  @Prop({ type: [String], default: [] })
  allowedDepartments: string[];

  @Prop({ type: String, required: true, trim: true })
  fullName: string;

  @Prop({ type: String, trim: true, unique: true, sparse: true })
  employeeCode?: string;

  @Prop({
    type: String,
    enum: Object.values(UserStatus),
    default: UserStatus.ACTIVE,
  })
  status: UserStatus;

  @Prop({ type: Date })
  lastLoginAt?: Date;

  @Prop({ type: [RefreshTokenEntry], default: [], select: false })
  refreshTokenHashes: RefreshTokenEntry[];

  @Prop({ type: String, select: false })
  resetTokenHash?: string;

  @Prop({ type: Date, select: false })
  resetTokenExpiresAt?: Date;

  @Prop({ type: String, select: false })
  passwordSetupTokenHash?: string;

  @Prop({ type: Date, select: false })
  passwordSetupExpiresAt?: Date;

  @Prop({ type: Boolean, default: false })
  mfaEnabled: boolean;

  @Prop({ type: String, select: false })
  mfaSecretEncrypted?: string;

  @Prop({ type: String, select: false })
  mfaPendingSecretEncrypted?: string;

  @Prop({ type: [String], default: [], select: false })
  mfaRecoveryCodeHashes: string[];
}

export const UserSchema = SchemaFactory.createForClass(User);
UserSchema.index({ userType: 1, status: 1 });
