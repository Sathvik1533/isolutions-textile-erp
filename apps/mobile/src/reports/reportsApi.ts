import {
  apiClient,
  ApiClientError,
  createRequestId,
  parseProblemResponse,
  resolveApiBaseUrl,
} from '../auth/apiClient';
import { MappedAuthError, sessionManager } from '../auth/sessionManager';
import { decodeJwtPayload } from '../auth/tokenStorage';
import { sessionScopedCache, type CacheScope } from '../cache/sessionScopedCache';
import { contextManager } from '../context';
import { clientLogger } from '../diagnostics/clientLogger';
import {
  executeWithBackoff,
  isNetworkTransportError,
  resilientFetch,
} from '../network/resilientFetch';
import { isReportPayload, isReportText } from './reportInput';
import { mockReportsTransport } from './mockReportsTransport';
import type {
  ReportCatalogueResponse,
  ReportGridPreferencesPatchRequest,
  ReportGridPreferencesResponse,
  ReportManifest,
  ReportOptionsRequest,
  ReportOptionsResponse,
  ReportSearchRequest,
  ReportSearchResponse,
  ReportsApiResult,
  ReportsTransportMode,
  SnapshotDrillRequest,
  SnapshotDrillResponse,
  SnapshotGroupRequest,
  SnapshotGroupResponse,
  SnapshotPageRequest,
  SnapshotPageResponse,
} from './types';

const PROACTIVE_REFRESH_WINDOW_MS = 30_000;
const RECOVERABLE_401_CODES = new Set(['AUTH_TOKEN_INVALID', 'AUTH_SESSION_ENDED']);
const CONTEXT_403_CODES = new Set(['CONTEXT_REVOKED', 'CONTEXT_REQUIRED', 'CONTEXT_NO_ACCESS']);

export interface ReportsRequestOptions {
  readonly signal?: AbortSignal;
}

export type ReportsRequestSignalOption = AbortSignal | ReportsRequestOptions;

export type ReportsTransportReason =
  | 'override'
  | 'env_mock_enabled'
  | 'env_live_forced'
  | 'test_default_live'
  | 'dev_default_mock'
  | 'release_default_live';

export type ReportsCapabilityState = 'ready' | 'mock_active' | 'misconfigured_base_url';

export interface ReportsTransportDiagnostic {
  readonly mode: ReportsTransportMode;
  readonly reason: ReportsTransportReason;
  readonly isReleaseBuild: boolean;
  readonly apiBaseUrlConfigured: boolean;
  readonly mockFallbackPermitted: boolean;
  readonly capabilityState: ReportsCapabilityState;
  readonly diagnosticNotice: string | null;
}

let transportModeOverride: ReportsTransportMode | null = null;

export function setReportsTransportMode(mode: ReportsTransportMode | null): void {
  transportModeOverride = mode;
}

function resolveTransportWithReason(): {
  readonly mode: ReportsTransportMode;
  readonly reason: ReportsTransportReason;
  readonly isReleaseBuild: boolean;
} {
  const isDev = typeof __DEV__ === 'boolean' && __DEV__;
  const isTest = process.env.NODE_ENV === 'test';
  const isReleaseBuild = !isDev && !isTest;

  if (transportModeOverride !== null) {
    return { mode: transportModeOverride, reason: 'override', isReleaseBuild };
  }
  const envFlag = process.env.EXPO_PUBLIC_REPORTS_MOCK;
  if (envFlag === '0') {
    return { mode: 'live', reason: 'env_live_forced', isReleaseBuild };
  }
  if (envFlag === '1') {
    return { mode: 'mock', reason: 'env_mock_enabled', isReleaseBuild };
  }
  if (isTest) {
    return { mode: 'live', reason: 'test_default_live', isReleaseBuild };
  }
  if (isDev) {
    return { mode: 'mock', reason: 'dev_default_mock', isReleaseBuild };
  }
  return { mode: 'live', reason: 'release_default_live', isReleaseBuild };
}

export function getReportsTransportMode(): ReportsTransportMode {
  return resolveTransportWithReason().mode;
}

export function getReportsTransportDiagnostic(): ReportsTransportDiagnostic {
  const { mode, reason, isReleaseBuild } = resolveTransportWithReason();
  let apiBaseUrlConfigured = false;
  try {
    resolveApiBaseUrl();
    apiBaseUrlConfigured = true;
  } catch {
    apiBaseUrlConfigured = false;
  }

  const mockFallbackPermitted = mode === 'mock';
  let capabilityState: ReportsCapabilityState = 'ready';
  let diagnosticNotice: string | null = null;

  if (mode === 'mock') {
    capabilityState = 'mock_active';
    diagnosticNotice = 'Reports are running on local mock transport.';
  } else if (!apiBaseUrlConfigured) {
    capabilityState = 'misconfigured_base_url';
    diagnosticNotice =
      'Live reports API base URL is missing or invalid; mock fallback is disabled.';
  }

  return {
    mode,
    reason,
    isReleaseBuild,
    apiBaseUrlConfigured,
    mockFallbackPermitted,
    capabilityState,
    diagnosticNotice,
  };
}

function resolveSignal(option?: ReportsRequestSignalOption): AbortSignal | undefined {
  if (!option) {
    return undefined;
  }
  if ('aborted' in option) {
    return option;
  }
  return option.signal;
}

function throwIfAborted(signal: AbortSignal | undefined, operation: string): void {
  if (signal?.aborted) {
    const requestId = createRequestId();
    clientLogger.warn('reports.request_aborted', {
      requestId,
      code: 'REQUEST_ABORTED',
      status: 0,
      operation,
    });
    throw new ApiClientError({
      status: 0,
      code: 'REQUEST_ABORTED',
      requestId,
      retryable: false,
      isNetworkError: false,
      message: 'Request was cancelled',
    });
  }
}

function logLiveFailure(err: ApiClientError, operation: string): void {
  if (err.code === 'REQUEST_ABORTED') {
    return;
  }
  const diagnostic = getReportsTransportDiagnostic();
  const isEndpointUnavailable =
    err.status === 404 || err.status === 503 || err.isNetworkError || err.isConfigError;

  clientLogger.warn(
    isEndpointUnavailable ? 'reports.live_endpoint_unavailable' : 'reports.live_request_failed',
    {
      requestId: err.requestId,
      code: err.code,
      status: err.status,
      operation,
      details: {
        mode: diagnostic.mode,
        isReleaseBuild: diagnostic.isReleaseBuild,
        capabilityState: diagnostic.capabilityState,
        mockFallbackAttempted: false,
      },
    },
  );
}

function parsePermissionEpoch(headers: Headers): number | null {
  const raw = headers.get('x-permission-epoch')?.trim();
  if (!raw || !/^\d+$/.test(raw)) {
    return null;
  }
  const parsed = Number.parseInt(raw, 10);
  return Number.isSafeInteger(parsed) ? parsed : null;
}

const CATALOGUE_CACHE_KEY = 'reports.catalogue';
let lastKnownEpoch: { readonly sid: string; readonly epoch: number } | null = null;

function rememberPermissionEpoch(epoch: number | null): void {
  const sid = sessionManager.getSession()?.sid;
  if (sid && epoch !== null) {
    lastKnownEpoch = { sid, epoch };
  }
}

/**
 * CR-01: cache scope from the verified session (token `tid`/`sub`), the selected context and the
 * last server-confirmed permission epoch (token `pep` hint as fallback). Any missing part returns
 * null, which disables both caching and offline fallback (fail closed).
 */
function currentCacheScope(): CacheScope | null {
  const session = sessionManager.getSession();
  const sel = contextManager.getSnapshot().selection;
  if (!session?.access || !sel) {
    return null;
  }
  let claims: Record<string, unknown>;
  try {
    claims = decodeJwtPayload(session.access);
  } catch {
    return null;
  }
  const { tid, sub, pep } = claims;
  const epoch =
    lastKnownEpoch?.sid === session.sid
      ? lastKnownEpoch.epoch
      : typeof pep === 'number' && Number.isSafeInteger(pep)
        ? pep
        : null;
  if (typeof tid !== 'string' || typeof sub !== 'string' || epoch === null) {
    return null;
  }
  return {
    tenantId: tid,
    userId: sub,
    companyId: sel.company,
    branchId: sel.branch,
    outletId: sel.outlet ?? null,
    fyId: sel.financial_year,
    permissionEpoch: epoch,
  };
}

function requestIdFromResponse(response: Response, fallback?: string): string {
  const raw = response.headers.get('x-request-id');
  return raw && isReportText(raw)
    ? raw.trim() || fallback || createRequestId()
    : fallback || createRequestId();
}

/** Reject unsafe server text before the shared parser can log or display it. */
async function parseReportProblemResponse(
  response: Response,
  fallbackRequestId: string,
  operation?: string,
): Promise<ApiClientError> {
  let body: unknown;
  try {
    body = await response.clone().json();
  } catch {
    body = null;
  }
  const rawRequestId = response.headers.get('x-request-id');
  if (!isReportPayload(body) || (rawRequestId !== null && !isReportText(rawRequestId))) {
    const code =
      body &&
      typeof body === 'object' &&
      'code' in body &&
      isReportText(body.code) &&
      /^[A-Z_]+$/.test(body.code)
        ? body.code
        : 'INVALID_REPORT_RESPONSE';
    return new ApiClientError({
      status: response.status,
      code,
      requestId: createRequestId(),
      retryable: false,
      isNetworkError: false,
      message: 'Unable to load this report.',
    });
  }
  return parseProblemResponse(response, fallbackRequestId, operation);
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
    const data: unknown = await response.json();
    if (!isReportPayload(data)) throw new Error('Invalid report response');
    return data as T;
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

/**
 * CR-01: every live reports read goes through the M2 resilience layer: bounded GET retries with
 * backoff, single-flight dedupe and connectivity reporting (drives OfflineBanner). The dedupe key
 * carries the session and context so concurrent identical reads never cross users or contexts.
 */
export function performLiveGet<T>(
  path: string,
  label: string,
  signal?: AbortSignal,
): Promise<ReportsApiResult<T>> {
  const operation = `GET ${path}`;
  const sid = sessionManager.getSession()?.sid ?? 'no-session';
  const sel = contextManager.getSnapshot().selection;
  const ctx = sel
    ? `${sel.company}|${sel.branch}|${sel.outlet ?? ''}|${sel.financial_year}`
    : 'no-context';
  return resilientFetch(
    ({ signal: attemptSignal }) => performLiveGetOnce<T>(path, label, attemptSignal),
    { method: 'GET', signal, operation, dedupeKey: `${sid}|${ctx}|${operation}` },
  );
}

async function performLiveGetOnce<T>(
  path: string,
  label: string,
  signal?: AbortSignal,
): Promise<ReportsApiResult<T>> {
  const operation = `GET ${path}`;
  throwIfAborted(signal, operation);

  const initiatingSid = sessionManager.getSession()?.sid ?? null;
  await ensureFreshAccessIfNearExpiry(initiatingSid);
  throwIfAborted(signal, operation);

  let response: Response;
  try {
    response = await contextManager.contextAwareFetch(path, { method: 'GET', signal });
  } catch (err) {
    const apiErr = toApiClientError(err);
    logLiveFailure(apiErr, operation);
    throw apiErr;
  }

  if (response.status === 401) {
    await terminateSessionAndContext(initiatingSid);
  }

  if (!response.ok) {
    const problem = await parseReportProblemResponse(
      response,
      requestIdFromResponse(response),
      operation,
    );
    logLiveFailure(problem, operation);
    throw problem;
  }

  const data = await parseJsonOrThrow<T>(response, label);
  return {
    data,
    permissionEpoch: parsePermissionEpoch(response.headers),
  };
}

/**
 * CR-01: writes report connectivity (offline banner, slow notice) but are never retried here:
 * executeWithBackoff allows retries only for GET, so a lost response cannot duplicate an action.
 */
function performLiveAuthorized(
  method: 'POST' | 'PATCH' | 'PUT' | 'DELETE',
  path: string,
  body?: unknown,
  signal?: AbortSignal,
): Promise<{ readonly response: Response; readonly requestId: string }> {
  return executeWithBackoff(
    ({ signal: attemptSignal }) => performLiveAuthorizedOnce(method, path, body, attemptSignal),
    { method, signal, operation: `${method} ${path}` },
  );
}

async function performLiveAuthorizedOnce(
  method: 'POST' | 'PATCH' | 'PUT' | 'DELETE',
  path: string,
  body?: unknown,
  signal?: AbortSignal,
): Promise<{ readonly response: Response; readonly requestId: string }> {
  const operation = `${method} ${path}`;
  throwIfAborted(signal, operation);

  const initiatingSid = sessionManager.getSession()?.sid ?? null;
  await ensureFreshAccessIfNearExpiry(initiatingSid);
  throwIfAborted(signal, operation);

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
  const requestInit: RequestInit =
    body !== undefined
      ? {
          method,
          headers: {
            'Content-Type': 'application/json',
          },
          body: JSON.stringify(body),
          signal,
        }
      : { method, signal };

  let response: Response;
  let requestId: string;
  try {
    const first = await apiClient.rawAuthorizedRequest(path, usedAccess, requestInit);
    response = first.response;
    requestId = first.requestId;
  } catch (err) {
    const apiErr = toApiClientError(err);
    logLiveFailure(apiErr, operation);
    throw apiErr;
  }

  if (response.status === 401) {
    const problem = await parseReportProblemResponse(response, requestId, operation);
    if (RECOVERABLE_401_CODES.has(problem.code)) {
      let freshAccess: string;
      try {
        freshAccess = await sessionManager.refreshOnce(usedAccess);
      } catch (err) {
        await terminateSessionAndContext(initiatingSid);
        const apiErr = toApiClientError(err);
        logLiveFailure(apiErr, operation);
        throw apiErr;
      }

      if ((sessionManager.getSession()?.sid ?? null) !== initiatingSid) {
        throw problem;
      }

      throwIfAborted(signal, operation);

      try {
        const retried = await apiClient.rawAuthorizedRequest(path, freshAccess, requestInit);
        response = retried.response;
        requestId = retried.requestId;
      } catch (err) {
        const apiErr = toApiClientError(err);
        logLiveFailure(apiErr, operation);
        throw apiErr;
      }

      if (response.status === 401) {
        await terminateSessionAndContext(initiatingSid);
        const retryProblem = await parseReportProblemResponse(response, requestId, operation);
        logLiveFailure(retryProblem, operation);
        throw retryProblem;
      }
    } else {
      await terminateSessionAndContext(initiatingSid);
      logLiveFailure(problem, operation);
      throw problem;
    }
  }

  if (response.status === 403) {
    const problem = await parseReportProblemResponse(response, requestId, operation);
    if (
      CONTEXT_403_CODES.has(problem.code) &&
      (initiatingSid === null || (sessionManager.getSession()?.sid ?? null) === initiatingSid)
    ) {
      void contextManager.recoverFromContextProblem(problem.code);
    }
    logLiveFailure(problem, operation);
    throw problem;
  }

  if (!response.ok) {
    const problem = await parseReportProblemResponse(response, requestId, operation);
    logLiveFailure(problem, operation);
    throw problem;
  }

  return { response, requestId };
}

async function performLiveJsonRequest<T>(
  method: 'POST' | 'PATCH',
  path: string,
  body: unknown,
  label: string,
  signal?: AbortSignal,
): Promise<ReportsApiResult<T>> {
  const { response, requestId } = await performLiveAuthorized(method, path, body, signal);
  const data = await parseJsonOrThrow<T>(response, label, requestId);
  return {
    data,
    permissionEpoch: parsePermissionEpoch(response.headers),
  };
}

async function performLiveNoContent(
  method: 'PUT' | 'DELETE' | 'POST',
  path: string,
  signal?: AbortSignal,
): Promise<ReportsApiResult<void>> {
  const { response } = await performLiveAuthorized(method, path, undefined, signal);
  return {
    data: undefined,
    permissionEpoch: parsePermissionEpoch(response.headers),
  };
}

function assertReportInput(value: unknown): void {
  if (!isReportPayload(value)) {
    throw new ApiClientError({
      status: 422,
      code: 'INVALID_REPORT_INPUT',
      requestId: createRequestId(),
      retryable: false,
      isNetworkError: false,
      message: 'Report input contains invalid text or a URL without a host.',
    });
  }
}

export const reportsApi = {
  async getCatalogue(
    options?: ReportsRequestSignalOption,
  ): Promise<ReportsApiResult<ReportCatalogueResponse>> {
    const signal = resolveSignal(options);
    throwIfAborted(signal, 'GET /api/v1/reports');
    if (getReportsTransportMode() === 'mock') {
      return mockReportsTransport.getCatalogue();
    }
    try {
      const res = await performLiveGet<ReportCatalogueResponse>(
        '/api/v1/reports',
        'report catalogue',
        signal,
      );
      rememberPermissionEpoch(res.permissionEpoch);
      const scope = currentCacheScope();
      if (scope) {
        sessionScopedCache.set(scope, CATALOGUE_CACHE_KEY, res.data, {
          asOfUtc: new Date().toISOString(),
        });
      }
      return res;
    } catch (err) {
      // Only a lost network may fall back to the saved copy; a 401/403/4xx/5xx answer never does.
      if (isNetworkTransportError(err)) {
        const scope = currentCacheScope();
        const cached = scope
          ? sessionScopedCache.getWithStaleStatus<ReportCatalogueResponse>(
              scope,
              CATALOGUE_CACHE_KEY,
              { allowExpired: true },
            )
          : null;
        if (scope && cached?.hit && cached.value) {
          return {
            data: cached.value,
            permissionEpoch: scope.permissionEpoch,
            staleAsOfUtc: cached.asOfUtc,
          };
        }
      }
      throw err;
    }
  },

  async starFavourite(
    reportId: string,
    options?: ReportsRequestSignalOption,
  ): Promise<ReportsApiResult<void>> {
    const signal = resolveSignal(options);
    assertReportInput(reportId);
    const path = `/api/v1/reports/${encodeURIComponent(reportId)}/favourite`;
    throwIfAborted(signal, `PUT ${path}`);
    if (getReportsTransportMode() === 'mock') {
      return mockReportsTransport.starFavourite(reportId);
    }
    return performLiveNoContent('PUT', path, signal);
  },

  async unstarFavourite(
    reportId: string,
    options?: ReportsRequestSignalOption,
  ): Promise<ReportsApiResult<void>> {
    const signal = resolveSignal(options);
    assertReportInput(reportId);
    const path = `/api/v1/reports/${encodeURIComponent(reportId)}/favourite`;
    throwIfAborted(signal, `DELETE ${path}`);
    if (getReportsTransportMode() === 'mock') {
      return mockReportsTransport.unstarFavourite(reportId);
    }
    return performLiveNoContent('DELETE', path, signal);
  },

  async recordOpened(
    reportId: string,
    options?: ReportsRequestSignalOption,
  ): Promise<ReportsApiResult<void>> {
    const signal = resolveSignal(options);
    assertReportInput(reportId);
    const path = `/api/v1/reports/${encodeURIComponent(reportId)}/opened`;
    throwIfAborted(signal, `POST ${path}`);
    if (getReportsTransportMode() === 'mock') {
      return mockReportsTransport.recordOpened(reportId);
    }
    return performLiveNoContent('POST', path, signal);
  },

  async getManifest(
    reportId: string,
    options?: ReportsRequestSignalOption,
  ): Promise<ReportsApiResult<ReportManifest>> {
    const signal = resolveSignal(options);
    assertReportInput(reportId);
    const path = `/api/v1/reports/${encodeURIComponent(reportId)}/manifest`;
    throwIfAborted(signal, `GET ${path}`);
    if (getReportsTransportMode() === 'mock') {
      return mockReportsTransport.getManifest(reportId);
    }
    return performLiveGet<ReportManifest>(path, 'report manifest', signal);
  },

  async getOptions(
    reportId: string,
    body: ReportOptionsRequest,
    options?: ReportsRequestSignalOption,
  ): Promise<ReportsApiResult<ReportOptionsResponse>> {
    assertReportInput(body);
    const signal = resolveSignal(options);
    assertReportInput(reportId);
    const path = `/api/v1/reports/${encodeURIComponent(reportId)}/options`;
    throwIfAborted(signal, `POST ${path}`);
    if (getReportsTransportMode() === 'mock') {
      return mockReportsTransport.getOptions(reportId, body);
    }
    return performLiveJsonRequest<ReportOptionsResponse>(
      'POST',
      path,
      body,
      'report options',
      signal,
    );
  },

  async search(
    reportId: string,
    body: ReportSearchRequest,
    options?: ReportsRequestSignalOption,
  ): Promise<ReportsApiResult<ReportSearchResponse>> {
    assertReportInput(body);
    const signal = resolveSignal(options);
    assertReportInput(reportId);
    const path = `/api/v1/reports/${encodeURIComponent(reportId)}/search`;
    throwIfAborted(signal, `POST ${path}`);
    if (getReportsTransportMode() === 'mock') {
      return mockReportsTransport.search(reportId, body);
    }
    return performLiveJsonRequest<ReportSearchResponse>(
      'POST',
      path,
      body,
      'report search',
      signal,
    );
  },

  async page(
    snapshotId: string,
    body: SnapshotPageRequest,
    options?: ReportsRequestSignalOption,
  ): Promise<ReportsApiResult<SnapshotPageResponse>> {
    assertReportInput(body);
    const signal = resolveSignal(options);
    assertReportInput(snapshotId);
    const path = `/api/v1/snapshots/${encodeURIComponent(snapshotId)}/page`;
    throwIfAborted(signal, `POST ${path}`);
    if (getReportsTransportMode() === 'mock') {
      return mockReportsTransport.page(snapshotId, body);
    }
    return performLiveJsonRequest<SnapshotPageResponse>(
      'POST',
      path,
      body,
      'snapshot page',
      signal,
    );
  },

  async group(
    snapshotId: string,
    body: SnapshotGroupRequest,
    options?: ReportsRequestSignalOption,
  ): Promise<ReportsApiResult<SnapshotGroupResponse>> {
    assertReportInput(body);
    const signal = resolveSignal(options);
    assertReportInput(snapshotId);
    const path = `/api/v1/snapshots/${encodeURIComponent(snapshotId)}/group`;
    throwIfAborted(signal, `POST ${path}`);
    if (getReportsTransportMode() === 'mock') {
      return mockReportsTransport.group(snapshotId, body);
    }
    return performLiveJsonRequest<SnapshotGroupResponse>(
      'POST',
      path,
      body,
      'snapshot group',
      signal,
    );
  },

  async drill(
    snapshotId: string,
    body: SnapshotDrillRequest,
    options?: ReportsRequestSignalOption,
  ): Promise<ReportsApiResult<SnapshotDrillResponse>> {
    assertReportInput(body);
    const signal = resolveSignal(options);
    assertReportInput(snapshotId);
    const path = `/api/v1/snapshots/${encodeURIComponent(snapshotId)}/drill`;
    throwIfAborted(signal, `POST ${path}`);
    if (getReportsTransportMode() === 'mock') {
      return mockReportsTransport.drill(snapshotId, body);
    }
    return performLiveJsonRequest<SnapshotDrillResponse>(
      'POST',
      path,
      body,
      'snapshot drill',
      signal,
    );
  },

  async getPreferences(
    reportId: string,
    options?: ReportsRequestSignalOption,
  ): Promise<ReportsApiResult<ReportGridPreferencesResponse>> {
    const signal = resolveSignal(options);
    assertReportInput(reportId);
    const path = `/api/v1/reports/${encodeURIComponent(reportId)}/preferences`;
    throwIfAborted(signal, `GET ${path}`);
    if (getReportsTransportMode() === 'mock') {
      return mockReportsTransport.getPreferences(reportId);
    }
    return performLiveGet<ReportGridPreferencesResponse>(path, 'report preferences', signal);
  },

  async patchPreferences(
    reportId: string,
    body: ReportGridPreferencesPatchRequest,
    options?: ReportsRequestSignalOption,
  ): Promise<ReportsApiResult<ReportGridPreferencesResponse>> {
    assertReportInput(body);
    const signal = resolveSignal(options);
    assertReportInput(reportId);
    const path = `/api/v1/reports/${encodeURIComponent(reportId)}/preferences`;
    throwIfAborted(signal, `PATCH ${path}`);
    if (getReportsTransportMode() === 'mock') {
      return mockReportsTransport.patchPreferences(reportId, body);
    }
    return performLiveJsonRequest<ReportGridPreferencesResponse>(
      'PATCH',
      path,
      body,
      'report preferences',
      signal,
    );
  },
};
