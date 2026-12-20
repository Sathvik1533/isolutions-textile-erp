import {
  apiClient,
  ApiClientError,
  createRequestId,
  parseProblemResponse,
} from '../auth/apiClient';
import { MappedAuthError, sessionManager } from '../auth/sessionManager';
import { contextManager } from '../context';
import { mockReportsTransport } from './mockReportsTransport';
import type {
  ReportCatalogueResponse,
  ReportManifest,
  ReportOptionsRequest,
  ReportOptionsResponse,
  ReportSearchRequest,
  ReportSearchResponse,
  ReportsApiResult,
  ReportsTransportMode,
} from './types';

const PROACTIVE_REFRESH_WINDOW_MS = 30_000;
const RECOVERABLE_401_CODES = new Set(['AUTH_TOKEN_INVALID', 'AUTH_SESSION_ENDED']);
const CONTEXT_403_CODES = new Set(['CONTEXT_REVOKED', 'CONTEXT_REQUIRED', 'CONTEXT_NO_ACCESS']);

let transportModeOverride: ReportsTransportMode | null = null;

export function setReportsTransportMode(mode: ReportsTransportMode | null): void {
  transportModeOverride = mode;
}

export function getReportsTransportMode(): ReportsTransportMode {
  if (transportModeOverride !== null) {
    return transportModeOverride;
  }
  const envFlag = process.env.EXPO_PUBLIC_REPORTS_MOCK;
  if (envFlag === '0') {
    return 'live';
  }
  if (envFlag === '1') {
    return 'mock';
  }
  if (process.env.NODE_ENV === 'test') {
    return 'live';
  }
  const isDev = typeof __DEV__ === 'boolean' && __DEV__;
  if (isDev) {
    return 'mock';
  }
  return 'live';
}

function parsePermissionEpoch(headers: Headers): number | null {
  const raw = headers.get('x-permission-epoch')?.trim();
  if (!raw || !/^\d+$/.test(raw)) {
    return null;
  }
  const parsed = Number.parseInt(raw, 10);
  return Number.isSafeInteger(parsed) ? parsed : null;
}

function requestIdFromResponse(response: Response, fallback?: string): string {
  return response.headers.get('x-request-id')?.trim() || fallback || createRequestId();
}

function toApiClientError(err: unknown): ApiClientError {
  if (err instanceof ApiClientError) {
    return err;
  }
  if (err instanceof MappedAuthError) {
    return new ApiClientError({
      status: err.status,
      code: err.code,
      requestId: err.requestId,
      retryAfterSeconds: err.retryAfterSeconds,
      retryable: err.retryable,
      isNetworkError: err.isNetworkError,
      message: err.message,
    });
  }
  return new ApiClientError({
    status: 500,
    code: 'INTERNAL_ERROR',
    requestId: createRequestId(),
    retryable: false,
    isNetworkError: false,
    message: err instanceof Error ? err.message : 'Unexpected reports API error',
  });
}

async function parseJsonOrThrow<T>(
  response: Response,
  label: string,
  fallbackRequestId?: string,
): Promise<T> {
  try {
    return (await response.json()) as T;
  } catch {
    throw new ApiClientError({
      status: response.status,
      code: 'INTERNAL_ERROR',
      requestId: requestIdFromResponse(response, fallbackRequestId),
      retryable: true,
      isNetworkError: false,
      message: `Malformed ${label} response`,
    });
  }
}

async function terminateSessionAndContext(initiatingSid: string | null): Promise<void> {
  if (initiatingSid !== null && (sessionManager.getSession()?.sid ?? null) === initiatingSid) {
    await sessionManager.logout().catch(() => {});
    contextManager.resetContextState();
  }
}

async function ensureFreshAccessIfNearExpiry(initiatingSid: string | null): Promise<void> {
  const session = sessionManager.getSession();
  if (!session || !session.access) {
    return;
  }
  if (session.expiresAt - Date.now() <= PROACTIVE_REFRESH_WINDOW_MS) {
    try {
      await sessionManager.refreshOnce(session.access);
    } catch (err) {
      await terminateSessionAndContext(initiatingSid);
      throw toApiClientError(err);
    }
  }
}

async function performLiveGet<T>(path: string, label: string): Promise<ReportsApiResult<T>> {
  const initiatingSid = sessionManager.getSession()?.sid ?? null;
  await ensureFreshAccessIfNearExpiry(initiatingSid);

  let response: Response;
  try {
    response = await contextManager.contextAwareFetch(path, { method: 'GET' });
  } catch (err) {
    throw toApiClientError(err);
  }

  if (response.status === 401) {
    await terminateSessionAndContext(initiatingSid);
  }

  if (!response.ok) {
    throw await parseProblemResponse(response, requestIdFromResponse(response));
  }

  const data = await parseJsonOrThrow<T>(response, label);
  return {
    data,
    permissionEpoch: parsePermissionEpoch(response.headers),
  };
}

async function performLiveReadPost<T>(
  path: string,
  body: unknown,
  label: string,
): Promise<ReportsApiResult<T>> {
  const initiatingSid = sessionManager.getSession()?.sid ?? null;
  await ensureFreshAccessIfNearExpiry(initiatingSid);

  const session = sessionManager.getSession();
  if (!session || !session.access || (initiatingSid !== null && session.sid !== initiatingSid)) {
    await terminateSessionAndContext(initiatingSid);
    throw new ApiClientError({
      status: 401,
      code: 'AUTH_SESSION_ENDED',
      requestId: createRequestId(),
      retryable: false,
      isNetworkError: false,
      message: 'Your session has ended. Please sign in again.',
    });
  }

  const usedAccess = session.access;
  const requestInit: RequestInit = {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
    },
    body: JSON.stringify(body),
  };

  let { response, requestId } = await apiClient.rawAuthorizedRequest(path, usedAccess, requestInit);

  if (response.status === 401) {
    const problem = await parseProblemResponse(response, requestId);
    if (RECOVERABLE_401_CODES.has(problem.code)) {
      let freshAccess: string;
      try {
        freshAccess = await sessionManager.refreshOnce(usedAccess);
      } catch (err) {
        await terminateSessionAndContext(initiatingSid);
        throw toApiClientError(err);
      }

      if ((sessionManager.getSession()?.sid ?? null) !== initiatingSid) {
        throw problem;
      }

      const retried = await apiClient.rawAuthorizedRequest(path, freshAccess, requestInit);
      response = retried.response;
      requestId = retried.requestId;

      if (response.status === 401) {
        await terminateSessionAndContext(initiatingSid);
        throw await parseProblemResponse(response, requestId);
      }
    } else {
      await terminateSessionAndContext(initiatingSid);
      throw problem;
    }
  }

  if (response.status === 403) {
    const problem = await parseProblemResponse(response, requestId);
    if (
      CONTEXT_403_CODES.has(problem.code) &&
      (initiatingSid === null || (sessionManager.getSession()?.sid ?? null) === initiatingSid)
    ) {
      void contextManager.recoverFromContextProblem(problem.code);
    }
    throw problem;
  }

  if (!response.ok) {
    throw await parseProblemResponse(response, requestId);
  }

  const data = await parseJsonOrThrow<T>(response, label, requestId);
  return {
    data,
    permissionEpoch: parsePermissionEpoch(response.headers),
  };
}

export const reportsApi = {
  async getCatalogue(): Promise<ReportsApiResult<ReportCatalogueResponse>> {
    if (getReportsTransportMode() === 'mock') {
      return mockReportsTransport.getCatalogue();
    }
    return performLiveGet<ReportCatalogueResponse>('/api/v1/reports', 'report catalogue');
  },

  async getManifest(reportId: string): Promise<ReportsApiResult<ReportManifest>> {
    if (getReportsTransportMode() === 'mock') {
      return mockReportsTransport.getManifest(reportId);
    }
    return performLiveGet<ReportManifest>(
      `/api/v1/reports/${encodeURIComponent(reportId)}/manifest`,
      'report manifest',
    );
  },

  async getOptions(
    reportId: string,
    body: ReportOptionsRequest,
  ): Promise<ReportsApiResult<ReportOptionsResponse>> {
    if (getReportsTransportMode() === 'mock') {
      return mockReportsTransport.getOptions(reportId, body);
    }
    return performLiveReadPost<ReportOptionsResponse>(
      `/api/v1/reports/${encodeURIComponent(reportId)}/options`,
      body,
      'report options',
    );
  },

  async search(
    reportId: string,
    body: ReportSearchRequest,
  ): Promise<ReportsApiResult<ReportSearchResponse>> {
    if (getReportsTransportMode() === 'mock') {
      return mockReportsTransport.search(reportId, body);
    }
    return performLiveReadPost<ReportSearchResponse>(
      `/api/v1/reports/${encodeURIComponent(reportId)}/search`,
      body,
      'report search',
    );
  },
};
