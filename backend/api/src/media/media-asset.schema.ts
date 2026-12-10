import { Prop, Schema, SchemaFactory } from '@nestjs/mongoose';
import { MediaFolder } from '@lcw/shared';
import { HydratedDocument, Types } from 'mongoose';

export type MediaAssetDocument = HydratedDocument<MediaAsset>;

@Schema({ collection: 'media_assets', timestamps: true })
export class MediaAsset {
  @Prop({ type: String, required: true, unique: true })
  mediaCode: string;

  @Prop({
    type: String,
    enum: Object.values(MediaFolder),
    default: MediaFolder.GENERAL,
  })
  folder: MediaFolder;

  @Prop({ type: String, required: true, trim: true })
  title: string;

  @Prop({ type: String, required: true, trim: true })
  originalName: string;

  @Prop({ type: String, trim: true, default: '' })
  altText: string;

  @Prop({ type: [String], default: [] })
  tags: string[];

  @Prop({ type: String, required: true })
  bucket: string;

  @Prop({ type: String, required: true })
  storageKey: string;

  @Prop({ type: String, required: true })
  mimeType: string;

  @Prop({ type: Number, required: true })
  sizeBytes: number;

  @Prop({ type: String, required: true })
  sha256Checksum: string;

  @Prop({ type: Number })
  width?: number;

  @Prop({ type: Number })
  height?: number;

  @Prop({ type: Number })
  durationSeconds?: number;

  @Prop({ type: String, trim: true, default: '' })
  caption?: string;

  @Prop({ type: String, trim: true, default: '' })
  credit?: string;

  @Prop({ type: { x: Number, y: Number }, _id: false })
  focalPoint?: { x: number; y: number };

  @Prop({ type: String, trim: true })
  cropPreset?: string;

  @Prop({ type: Types.ObjectId, ref: 'User' })
  uploadedBy?: Types.ObjectId;
}

export const MediaAssetSchema = SchemaFactory.createForClass(MediaAsset);
MediaAssetSchema.index({ folder: 1, createdAt: -1 });
MediaAssetSchema.index({ sha256Checksum: 1 });
MediaAssetSchema.index({ mimeType: 1 });
