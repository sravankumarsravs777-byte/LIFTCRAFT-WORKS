import { Prop, Schema, SchemaFactory } from '@nestjs/mongoose';
import { HydratedDocument } from 'mongoose';

export type PermissionDocument = HydratedDocument<Permission>;

@Schema({ collection: 'permissions', timestamps: true })
export class Permission {
  @Prop({ type: String, required: true, unique: true })
  key: string;

  @Prop({ type: String, required: true })
  module: string;

  @Prop({ type: String, required: true })
  description: string;
}

export const PermissionSchema = SchemaFactory.createForClass(Permission);
