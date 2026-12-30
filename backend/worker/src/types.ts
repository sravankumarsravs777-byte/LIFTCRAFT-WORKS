import type { MongoPoolDO } from './do/mongo-pool.do';

export interface WorkerEnv {
  NODE_ENV?: string;
  API_PREFIX?: string;
  MONGODB_URI: string;
  MONGODB_DB_NAME?: string;
  JWT_ACCESS_SECRET?: string;
  JWT_SECRET?: string;
  JWT_REFRESH_SECRET: string;
  JWT_ACCESS_EXPIRES_IN?: string;
  JWT_REFRESH_EXPIRES_IN?: string;
  KYC_ENCRYPTION_KEY: string;
  CORS_ORIGINS?: string;
  WEBSITE_URL?: string;
  CRM_URL?: string;
  STORAGE_DRIVER?: string;
  SUPABASE_URL?: string;
  SUPABASE_SECRET_KEY?: string;
  SUPABASE_PUBLIC_BUCKET?: string;
  SUPABASE_PRIVATE_BUCKET?: string;
  R2_ACCOUNT_ID?: string;
  R2_ACCESS_KEY_ID?: string;
  R2_SECRET_ACCESS_KEY?: string;
  R2_BUCKET_NAME?: string;
  MONGO_POOL: DurableObjectNamespace<MongoPoolDO>;
  R2_PUBLIC?: R2Bucket;
  R2_MEDIA?: R2Bucket;
  R2_KYC?: R2Bucket;
}

export interface AuthenticatedWorkerUser {
  userId: string;
  role: string;
  userType: string;
  permissions: string[];
  fullName: string;
  mobile: string;
  email?: string;
  department?: string;
  technicianId?: string;
  technicianCode?: string;
  verificationStatus?: string;
  isTechnicianActive?: boolean;
}

export interface AppVariables {
  user?: AuthenticatedWorkerUser;
  requestId: string;
}
