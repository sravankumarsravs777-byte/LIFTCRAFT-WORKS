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
  SUPABASE_URL?: string;
  SUPABASE_SECRET_KEY?: string;
  SUPABASE_PUBLIC_BUCKET?: string;
  SUPABASE_PRIVATE_BUCKET?: string;
  META_APP_SECRET?: string;
  META_WEBHOOK_VERIFY_TOKEN?: string;
  META_PAGE_ACCESS_TOKEN?: string;
  WHATSAPP_CLOUD_API_TOKEN?: string;
  WHATSAPP_PHONE_NUMBER_ID?: string;
  INSTAGRAM_ACCESS_TOKEN?: string;
  GOOGLE_ADS_WEBHOOK_KEY?: string;
  MONGO_POOL: DurableObjectNamespace<MongoPoolDO>;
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
  allowedDepartments?: string[];
  technicianId?: string;
  technicianCode?: string;
  verificationStatus?: string;
  isTechnicianActive?: boolean;
}

export interface AppVariables {
  user?: AuthenticatedWorkerUser;
  requestId: string;
}
