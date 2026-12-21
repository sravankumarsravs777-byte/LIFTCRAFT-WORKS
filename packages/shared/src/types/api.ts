export interface PaginationMeta {
  page: number;
  limit: number;
  total: number;
  totalRecords: number;
  totalPages: number;
  hasNextPage: boolean;
  hasPreviousPage: boolean;
}

export type SortOrder = 'asc' | 'desc';

export interface PaginationQueryParams {
  page?: number;
  limit?: number;
  search?: string;
  sortBy?: string;
  sortOrder?: SortOrder;
  filters?: Record<string, string | number | boolean | undefined | null>;
}

export interface PaginatedResponseData<T> {
  data: T[];
  /** Backward-compatible alias preserved for incremental consumers. */
  items: T[];
  page: number;
  limit: number;
  /** Backward-compatible alias preserved for incremental consumers. */
  total: number;
  totalRecords: number;
  totalPages: number;
  hasNextPage: boolean;
  hasPreviousPage: boolean;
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
    | 'MATERIAL_USAGE'
    | 'MATERIAL_RETURN'
    | 'EXPENSE_CLAIM';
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
