export interface PaginationMeta {
  page: number;
  limit: number;
  total: number;
  totalPages: number;
}

export interface ApiResponse<T> {
  success: boolean;
  data: T;
  meta?: PaginationMeta;
  message?: string;
  timestamp: string;
}

export interface ApiErrorResponse {
  success: false;
  statusCode: number;
  error: string;
  message: string | string[];
  path: string;
  timestamp: string;
}

export interface SyncOperationInput {
  operationId: string;
  entityType:
    | 'JOB_RESPONSE'
    | 'GPS_CHECKIN'
    | 'GPS_CHECKOUT'
    | 'GPS_FAILURE'
    | 'SITE_PROGRESS'
    | 'SITE_REPORT'
    | 'MATERIAL_REQUEST'
    | 'MATERIAL_RECEIPT'
    | 'MATERIAL_USAGE';
  deviceTimestamp: string;
  payload: Record<string, unknown>;
}

export interface SyncOperationResult {
  operationId: string;
  status: 'SYNCED' | 'CONFLICT' | 'REJECTED';
  serverId?: string;
  serverCode?: string;
  serverTimestamp: string;
  error?: string;
}
