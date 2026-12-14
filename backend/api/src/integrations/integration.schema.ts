import { Prop, Schema, SchemaFactory } from '@nestjs/mongoose';
import {
  IntegrationChannel,
  IntegrationConnectionStatus,
  LeadMessageDirection,
  WebhookEventStatus,
} from '@lcw/shared';
import { HydratedDocument, Types } from 'mongoose';

export type IntegrationConfigDocument = HydratedDocument<IntegrationConfig>;
export type WebhookEventLogDocument = HydratedDocument<WebhookEventLog>;
export type LeadMessageDocument = HydratedDocument<LeadMessage>;

@Schema({ collection: 'integration_configs', timestamps: true })
export class IntegrationConfig {
  @Prop({
    type: String,
    enum: Object.values(IntegrationChannel),
    required: true,
    unique: true,
  })
  channel: IntegrationChannel;

  @Prop({ type: Boolean, default: true })
  enabled: boolean;

  @Prop({
    type: String,
    enum: Object.values(IntegrationConnectionStatus),
    default: IntegrationConnectionStatus.NOT_CONFIGURED,
  })
  status: IntegrationConnectionStatus;

  @Prop({ type: String, trim: true })
  connectedAccount?: string;

  @Prop({ type: Date })
  lastSuccessfulSyncAt?: Date;

  @Prop({ type: Date })
  lastWebhookReceivedAt?: Date;

  @Prop({ type: String, trim: true })
  lastError?: string;

  @Prop({ type: Boolean, default: false })
  reconnectRequired: boolean;

  @Prop({ type: Date })
  tokenExpiresAt?: Date;

  @Prop({ type: Types.ObjectId, ref: 'User' })
  updatedBy?: Types.ObjectId;
}

export const IntegrationConfigSchema =
  SchemaFactory.createForClass(IntegrationConfig);

@Schema({ collection: 'webhook_events', timestamps: true })
export class WebhookEventLog {
  @Prop({
    type: String,
    enum: Object.values(IntegrationChannel),
    required: true,
  })
  channel: IntegrationChannel;

  @Prop({ type: String, required: true, trim: true })
  eventType: string;

  @Prop({ type: String, trim: true })
  idempotencyKey?: string;

  @Prop({ type: String, trim: true })
  externalEventId?: string;

  @Prop({ type: Boolean, default: false })
  signatureVerified: boolean;

  @Prop({
    type: String,
    enum: Object.values(WebhookEventStatus),
    default: WebhookEventStatus.RECEIVED,
  })
  status: WebhookEventStatus;

  @Prop({ type: Number, default: 0 })
  retryCount: number;

  @Prop({ type: String, trim: true })
  lastError?: string;

  @Prop({ type: Types.ObjectId, ref: 'Enquiry' })
  enquiryId?: Types.ObjectId;

  @Prop({ type: Object })
  sanitizedPayload?: Record<string, unknown>;

  @Prop({ type: Date, default: () => new Date() })
  receivedAt: Date;

  @Prop({ type: Date })
  processedAt?: Date;
}

export const WebhookEventLogSchema =
  SchemaFactory.createForClass(WebhookEventLog);
WebhookEventLogSchema.index({ channel: 1, receivedAt: -1 });
WebhookEventLogSchema.index({ status: 1, retryCount: 1 });
WebhookEventLogSchema.index(
  { idempotencyKey: 1 },
  { unique: true, sparse: true },
);

@Schema({ collection: 'lead_messages', timestamps: true })
export class LeadMessage {
  @Prop({ type: Types.ObjectId, ref: 'Enquiry', required: true })
  enquiryId: Types.ObjectId;

  @Prop({
    type: String,
    enum: [IntegrationChannel.WHATSAPP_BUSINESS, IntegrationChannel.INSTAGRAM],
    required: true,
  })
  channel: IntegrationChannel.WHATSAPP_BUSINESS | IntegrationChannel.INSTAGRAM;

  @Prop({
    type: String,
    enum: Object.values(LeadMessageDirection),
    required: true,
  })
  direction: LeadMessageDirection;

  @Prop({ type: String, trim: true })
  externalMessageId?: string;

  @Prop({ type: String, trim: true })
  conversationId?: string;

  @Prop({ type: String, trim: true })
  senderHandle?: string;

  @Prop({ type: String, required: true })
  body: string;

  @Prop({ type: String, default: 'text' })
  messageType: string;

  @Prop({ type: String, trim: true })
  templateName?: string;

  @Prop({ type: String, default: 'RECEIVED' })
  deliveryStatus: string;

  @Prop({ type: Date })
  windowExpiresAt?: Date;

  @Prop({ type: Types.ObjectId, ref: 'User' })
  sentByUserId?: Types.ObjectId;
}

export const LeadMessageSchema = SchemaFactory.createForClass(LeadMessage);
LeadMessageSchema.index({ enquiryId: 1, createdAt: 1 });
LeadMessageSchema.index(
  { externalMessageId: 1 },
  { unique: true, sparse: true },
);
