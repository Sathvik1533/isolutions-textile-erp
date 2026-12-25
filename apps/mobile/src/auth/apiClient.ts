import { clientLogger } from '../diagnostics/clientLogger';
import {
  READ_ONLY_VIOLATION_CODE,
  READ_ONLY_VIOLATION_MESSAGE,
  isRequestAllowedByReadOnlyPolicy,
} from './readOnlyPolicy';

export interface TokenResponse {
  readonly access: string;
  readonly refresh: string;
  readonly token_type: string;
  readonly expires_in: number;
}

export interface MeProfile {
  readonly user_id: string;
  readonly tenant_id: string;
  readonly display_name: string;
  readonly permission_epoch: number;
}

export interface ApiErrorDetails {
  readonly status: number;
  readonly code: string;
  readonly requestId: string;
  readonly retryAfterSeconds?: number;
  readonly retryable: boolean;
  readonly isNetworkError: boolean;
  readonly isConfigError?: boolean;
  readonly message: string;
}

export class ApiClientError extends Error {
  readonly status: number;
  readonly code: string;
  readonly requestId: string;
  readonly retryAfterSeconds?: number;
  readonly retryable: boolean;
  readonly isNetworkError: boolean;
  readonly isConfigError: boolean;

  constructor(details: ApiErrorDetails) {
    super(details.message);
    this.name = 'ApiClientError';
    this.status = details.status;
    this.code = details.code;
    this.requestId = details.requestId;
    this.retryAfterSeconds = details.retryAfterSeconds;
    this.retryable = details.retryable;
    this.isNetworkError = details.isNetworkError;
    this.isConfigError = Boolean(details.isConfigError);
  }
}

const DEFAULT_DEV_API_BASE_URL = 'http://127.0.0.1:18000';
const DEFAULT_TIMEOUT_MS = 10_000;

function safeOperationLabel(urlOrPath: string, method = 'GET'): string {
  const normalizedMethod = method.toUpperCase();
  try {
    const parsed = new URL(urlOrPath);
    return `${normalizedMethod} ${parsed.pathname}`;
  } catch {
    const pathOnly = urlOrPath.split('?')[0]?.split('#')[0] ?? urlOrPath;
    return `${normalizedMethod} ${pathOnly}`;
  }
}

export function createRequestId(): string {
  const cryptoApi = (
    globalThis as {
      crypto?: {
        randomUUID?: () => string;
        getRandomValues?: (arr: Uint8Array) => Uint8Array;
      };
    }
  ).crypto;

  if (cryptoApi && typeof cryptoApi.randomUUID === 'function') {
    return `mob-${cryptoApi.randomUUID()}`;
  }

  if (cryptoApi && typeof cryptoApi.getRandomValues === 'function') {
    const bytes = new Uint8Array(12);
    cryptoApi.getRandomValues(bytes);
    const hex = Array.from(bytes, (b) => b.toString(16).padStart(2, '0')).join('');
    return `mob-${Date.now().toString(36)}-${hex}`;
  }

  const ts = Date.now().toString(36);
  const rand = Math.random().toString(36).slice(2, 10);
  return `mob-${ts}-${rand}`;
}

export function resolveApiBaseUrl(): string {
  const isDev = typeof __DEV__ === 'boolean' ? __DEV__ : process.env.NODE_ENV === 'test';
  const raw = process.env.EXPO_PUBLIC_API_BASE_URL?.trim() ?? '';

  if (!raw) {
    if (isDev) {
      return DEFAULT_DEV_API_BASE_URL;
    }
    throw new ApiClientError({
      status: 0,
      code: 'CONFIG_ERROR',
      requestId: createRequestId(),
      retryable: false,
      isNetworkError: false,
      isConfigError: true,
      message: 'API base URL is required outside development builds',
    });
  }

  let parsed: URL;
  try {
    parsed = new URL(raw);
  } catch {
    throw new ApiClientError({
      status: 0,
      code: 'CONFIG_ERROR',
      requestId: createRequestId(),
      retryable: false,
      isNetworkError: false,
      isConfigError: true,
      message: 'API base URL is invalid',
    });
  }

  if (parsed.username || parsed.password) {
    throw new ApiClientError({
      status: 0,
      code: 'CONFIG_ERROR',
      requestId: createRequestId(),
      retryable: false,
      isNetworkError: false,
      isConfigError: true,
      message: 'API base URL must not embed credentials',
    });
  }

  const protocol = parsed.protocol.toLowerCase();
  const hostname = parsed.hostname.toLowerCase();
  const isDeviceGateLoopback =
    process.env.EXPO_PUBLIC_DEVICE_GATE === '1' &&
    protocol === 'http:' &&
    (hostname === '127.0.0.1' || hostname === 'localhost');

  if (!isDev && protocol !== 'https:' && !isDeviceGateLoopback) {
    throw new ApiClientError({
      status: 0,
      code: 'CONFIG_ERROR',
      requestId: createRequestId(),
      retryable: false,
      isNetworkError: false,
      isConfigError: true,
      message: 'API base URL must use https:// outside development builds',
    });
  }

  if (isDev && protocol !== 'http:' && protocol !== 'https:') {
    throw new ApiClientError({
      status: 0,
      code: 'CONFIG_ERROR',
      requestId: createRequestId(),
      retryable: false,
      isNetworkError: false,
      isConfigError: true,
      message: 'API base URL must use http:// or https://',
    });
  }

  return raw.replace(/\/+$/, '');
}

export function parseRetryAfterSeconds(headerValue: string | null): number | undefined {
  if (!headerValue) {
    return undefined;
  }
  const trimmed = headerValue.trim();
  if (!trimmed) {
    return undefined;
  }
  if (/^\d+$/.test(trimmed)) {
    const parsed = Number.parseInt(trimmed, 10);
    return Number.isFinite(parsed) ? Math.max(1, parsed) : undefined;
  }
  const parsedDateMs = Date.parse(trimmed);
  if (Number.isFinite(parsedDateMs)) {
    const diffSeconds = Math.ceil((parsedDateMs - Date.now()) / 1000);
    return Math.max(1, diffSeconds);
  }
  return undefined;
}

function defaultCodeForStatus(status: number): string {
  switch (status) {
    case 401:
      return 'AUTH_SESSION_ENDED';
    case 403:
      return 'PERMISSION_DENIED';
    case 429:
      return 'AUTH_RATE_LIMITED';
    case 503:
      return 'AUTH_UNAVAILABLE';
    default:
      return 'INTERNAL_ERROR';
  }
}

export async function parseProblemResponse(
  response: Response,
  fallbackRequestId: string,
  operation?: string,
): Promise<ApiClientError> {
  let body: Record<string, unknown> | null = null;
  try {
    const parsed: unknown = await response.clone().json();
    if (typeof parsed === 'object' && parsed !== null && !Array.isArray(parsed)) {
      body = parsed as Record<string, unknown>;
    }
  } catch {
    body = null;
  }

  const code =
    typeof body?.code === 'string' && body.code.trim().length > 0
      ? body.code.trim()
      : defaultCodeForStatus(response.status);

  const headerRequestId = response.headers.get('x-request-id')?.trim();
  const bodyRequestId = typeof body?.request_id === 'string' ? body.request_id.trim() : '';
  const requestId = bodyRequestId || headerRequestId || fallbackRequestId;

  const retryAfterSeconds =
    response.status === 429
      ? (parseRetryAfterSeconds(response.headers.get('retry-after')) ?? 60)
      : undefined;

  const retryable =
    typeof body?.retryable === 'boolean'
      ? body.retryable
      : response.status === 429 || response.status === 503;

  clientLogger.warn('http.problem_response', {
    requestId,
    code,
    status: response.status,
    operation,
  });

  return new ApiClientError({
    status: response.status,
    code,
    requestId,
    retryAfterSeconds,
    retryable,
    isNetworkError: false,
    message: `API error (${response.status}: ${code})`,
  });
}

async function fetchWithTimeout(
  url: string,
  init: RequestInit,
  requestId: string,
  timeoutMs = DEFAULT_TIMEOUT_MS,
): Promise<Response> {
  const callerSignal = init.signal;
  const operation = safeOperationLabel(url, init.method);

  if (callerSignal?.aborted) {
    clientLogger.warn('http.request_aborted', {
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

  const controller = new AbortController();
  let abortedByCaller = false;
  let timedOut = false;

  const onCallerAbort = () => {
    abortedByCaller = true;
    controller.abort();
  };

  if (callerSignal) {
    callerSignal.addEventListener('abort', onCallerAbort);
  }

  const timer = setTimeout(() => {
    timedOut = true;
    controller.abort();
  }, timeoutMs);

  try {
    return await fetch(url, {
      ...init,
      signal: controller.signal,
    });
  } catch (err) {
    if (abortedByCaller || (!timedOut && callerSignal?.aborted)) {
      clientLogger.warn('http.request_aborted', {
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

    const isTimeout = timedOut || (err instanceof Error && err.name === 'AbortError');
    const code = isTimeout ? 'REQUEST_TIMEOUT' : 'NETWORK_ERROR';
    clientLogger.error('http.network_failure', {
      requestId,
      code,
      status: 0,
      operation,
      details: {
        errorName: err instanceof Error ? err.name : typeof err,
      },
    });
    throw new ApiClientError({
      status: 0,
      code,
      requestId,
      retryable: true,
      isNetworkError: true,
      message: isTimeout ? 'Request timed out' : 'Network request failed',
    });
  } finally {
    clearTimeout(timer);
    if (callerSignal) {
      callerSignal.removeEventListener('abort', onCallerAbort);
    }
  }
}

function isTokenResponse(value: unknown): value is TokenResponse {
  if (typeof value !== 'object' || value === null || Array.isArray(value)) {
    return false;
  }
  const obj = value as Record<string, unknown>;
  return (
    typeof obj.access === 'string' &&
    obj.access.length > 0 &&
    typeof obj.refresh === 'string' &&
    obj.refresh.length > 0 &&
    typeof obj.expires_in === 'number' &&
    Number.isFinite(obj.expires_in) &&
    obj.expires_in > 0
  );
}

export const apiClient = {
  async login(params: {
    readonly username: string;
    readonly password: string;
    readonly deviceLabel?: string;
  }): Promise<TokenResponse> {
    const baseUrl = resolveApiBaseUrl();
    const requestId = createRequestId();
    const payload: Record<string, string> = {
      username: params.username,
      password: params.password,
    };
    if (params.deviceLabel !== undefined) {
      payload.device_label = params.deviceLabel;
    }

    const response = await fetchWithTimeout(
      `${baseUrl}/api/v1/auth/login`,
      {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Accept: 'application/json, application/problem+json',
          'X-Request-ID': requestId,
        },
        body: JSON.stringify(payload),
      },
      requestId,
    );

    if (!response.ok) {
      throw await parseProblemResponse(response, requestId, 'POST /api/v1/auth/login');
    }

    let parsed: unknown;
    try {
      parsed = await response.json();
    } catch {
      throw new ApiClientError({
        status: response.status,
        code: 'INTERNAL_ERROR',
        requestId: response.headers.get('x-request-id')?.trim() || requestId,
        retryable: false,
        isNetworkError: false,
        message: 'Malformed login response',
      });
    }

    if (!isTokenResponse(parsed)) {
      throw new ApiClientError({
        status: response.status,
        code: 'INTERNAL_ERROR',
        requestId: response.headers.get('x-request-id')?.trim() || requestId,
        retryable: false,
        isNetworkError: false,
        message: 'Invalid token payload in login response',
      });
    }

    return parsed;
  },

  async refresh(params: { readonly refresh: string }): Promise<TokenResponse> {
    const baseUrl = resolveApiBaseUrl();
    const requestId = createRequestId();

    const response = await fetchWithTimeout(
      `${baseUrl}/api/v1/auth/refresh`,
      {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Accept: 'application/json, application/problem+json',
          'X-Request-ID': requestId,
        },
        body: JSON.stringify({ refresh: params.refresh }),
      },
      requestId,
    );

    if (!response.ok) {
      throw await parseProblemResponse(response, requestId, 'POST /api/v1/auth/refresh');
    }

    let parsed: unknown;
    try {
      parsed = await response.json();
    } catch {
      throw new ApiClientError({
        status: response.status,
        code: 'INTERNAL_ERROR',
        requestId: response.headers.get('x-request-id')?.trim() || requestId,
        retryable: false,
        isNetworkError: false,
        message: 'Malformed refresh response',
      });
    }

    if (!isTokenResponse(parsed)) {
      throw new ApiClientError({
        status: response.status,
        code: 'INTERNAL_ERROR',
        requestId: response.headers.get('x-request-id')?.trim() || requestId,
        retryable: false,
        isNetworkError: false,
        message: 'Invalid token payload in refresh response',
      });
    }

    return parsed;
  },

  async logout(params: { readonly refresh: string }): Promise<void> {
    const baseUrl = resolveApiBaseUrl();
    const requestId = createRequestId();

    const response = await fetchWithTimeout(
      `${baseUrl}/api/v1/auth/logout`,
      {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Accept: 'application/json, application/problem+json',
          'X-Request-ID': requestId,
        },
        body: JSON.stringify({ refresh: params.refresh }),
      },
      requestId,
    );

    if (!response.ok && response.status !== 204) {
      throw await parseProblemResponse(response, requestId, 'POST /api/v1/auth/logout');
    }
  },

  async logoutAll(params: { readonly refresh: string }): Promise<void> {
    const baseUrl = resolveApiBaseUrl();
    const requestId = createRequestId();

    const response = await fetchWithTimeout(
      `${baseUrl}/api/v1/auth/logout-all`,
      {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Accept: 'application/json, application/problem+json',
          'X-Request-ID': requestId,
        },
        body: JSON.stringify({ refresh: params.refresh }),
      },
      requestId,
    );

    if (!response.ok && response.status !== 204) {
      throw await parseProblemResponse(response, requestId, 'POST /api/v1/auth/logout-all');
    }
  },

  async rawAuthorizedRequest(
    path: string,
    access: string,
    options: RequestInit = {},
  ): Promise<{ readonly response: Response; readonly requestId: string }> {
    const baseUrl = resolveApiBaseUrl();
    const requestId = createRequestId();
    const normalizedPath = path.startsWith('/') ? path : `/${path}`;
    // M2, M9: refuse anything that is not a read or a named request, before a byte is sent.
    if (!isRequestAllowedByReadOnlyPolicy(options.method, normalizedPath)) {
      clientLogger.warn('http.read_only_violation', {
        requestId,
        code: READ_ONLY_VIOLATION_CODE,
        status: 0,
        operation: safeOperationLabel(normalizedPath, options.method),
      });
      throw new ApiClientError({
        status: 0,
        code: READ_ONLY_VIOLATION_CODE,
        requestId,
        retryable: false,
        isNetworkError: false,
        message: READ_ONLY_VIOLATION_MESSAGE,
      });
    }

    const headers = new Headers(options.headers);
    headers.set('Authorization', `Bearer ${access}`);
    headers.set('X-Request-ID', requestId);
    if (!headers.has('Accept')) {
      headers.set('Accept', 'application/json, application/problem+json');
    }

    const response = await fetchWithTimeout(
      `${baseUrl}${normalizedPath}`,
      {
        ...options,
        signal: options.signal,
        headers,
      },
      requestId,
    );

    if (!response.ok && response.status !== 204) {
      const responseRequestId = response.headers.get('x-request-id')?.trim() || requestId;
      clientLogger.warn('http.response_error', {
        requestId: responseRequestId,
        status: response.status,
        operation: safeOperationLabel(normalizedPath, options.method),
      });
    }

    return { response, requestId };
  },
};
