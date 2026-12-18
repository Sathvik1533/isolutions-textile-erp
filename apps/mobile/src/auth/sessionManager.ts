import { apiClient, ApiClientError, createRequestId, parseProblemResponse } from './apiClient';
import {
  clearSession,
  decodeSidFromJwt,
  readSession,
  SESSION_STORAGE_KEY,
  type StoredSession,
  writeSession,
} from './tokenStorage';

export { SESSION_STORAGE_KEY, decodeSidFromJwt, type StoredSession };

export class MappedAuthError extends Error {
  readonly status: number;
  readonly code: string;
  readonly title: string;
  readonly requestId: string;
  readonly retryAfterSeconds?: number;
  readonly retryable: boolean;
  readonly isNetworkError: boolean;

  constructor(params: {
    readonly status: number;
    readonly code: string;
    readonly title: string;
    readonly message: string;
    readonly requestId: string;
    readonly retryAfterSeconds?: number;
    readonly retryable: boolean;
    readonly isNetworkError: boolean;
  }) {
    super(params.message);
    this.name = 'MappedAuthError';
    this.status = params.status;
    this.code = params.code;
    this.title = params.title;
    this.requestId = params.requestId;
    this.retryAfterSeconds = params.retryAfterSeconds;
    this.retryable = params.retryable;
    this.isNetworkError = params.isNetworkError;
  }
}

export function mapAuthError(err: unknown): MappedAuthError {
  if (err instanceof MappedAuthError) {
    return err;
  }

  if (err instanceof ApiClientError) {
    switch (err.code) {
      case 'AUTH_INVALID_CREDENTIALS':
        return new MappedAuthError({
          status: err.status,
          code: err.code,
          title: 'Sign in failed',
          message: 'Username or password is incorrect.',
          requestId: err.requestId,
          retryable: false,
          isNetworkError: false,
        });
      case 'AUTH_REQUIRED':
      case 'AUTH_TOKEN_INVALID':
      case 'AUTH_SESSION_ENDED':
      case 'AUTH_SESSION_EXPIRED':
        return new MappedAuthError({
          status: err.status,
          code: err.code,
          title: 'Session ended',
          message: 'Your session has ended. Please sign in again.',
          requestId: err.requestId,
          retryable: false,
          isNetworkError: false,
        });
      case 'PERMISSION_DENIED':
      case 'TENANT_ACCESS_DENIED':
        return new MappedAuthError({
          status: err.status,
          code: err.code,
          title: 'Access denied',
          message: "You don't have access to this. Contact your administrator.",
          requestId: err.requestId,
          retryable: false,
          isNetworkError: false,
        });
      case 'AUTH_RATE_LIMITED':
        return new MappedAuthError({
          status: err.status,
          code: err.code,
          title: 'Too many attempts',
          message: 'Too many sign-in attempts. Please wait and try again.',
          requestId: err.requestId,
          retryAfterSeconds: err.retryAfterSeconds ?? 60,
          retryable: true,
          isNetworkError: false,
        });
      case 'AUTH_VERIFIER_UNAVAILABLE':
      case 'AUTH_UNAVAILABLE':
      case 'AI_UNAVAILABLE':
        return new MappedAuthError({
          status: err.status,
          code: err.code,
          title: 'Service unavailable',
          message: 'Temporarily unavailable. Try again shortly.',
          requestId: err.requestId,
          retryable: true,
          isNetworkError: false,
        });
      case 'NETWORK_ERROR':
      case 'REQUEST_TIMEOUT':
        return new MappedAuthError({
          status: 0,
          code: err.code,
          title: 'Connection unavailable',
          message: 'Temporarily unavailable. Try again shortly.',
          requestId: err.requestId,
          retryable: true,
          isNetworkError: true,
        });
      case 'CONFIG_ERROR':
        return new MappedAuthError({
          status: 0,
          code: err.code,
          title: 'Sign in unavailable',
          message: 'Sign in is not available in this configuration.',
          requestId: err.requestId,
          retryable: false,
          isNetworkError: false,
        });
      default:
        return new MappedAuthError({
          status: err.status,
          code: err.code || 'INTERNAL_ERROR',
          title: 'Something went wrong',
          message: 'Something went wrong on our side.',
          requestId: err.requestId,
          retryable: false,
          isNetworkError: false,
        });
    }
  }

  return new MappedAuthError({
    status: 500,
    code: 'INTERNAL_ERROR',
    title: 'Something went wrong',
    message: 'Something went wrong on our side.',
    requestId: createRequestId(),
    retryable: false,
    isNetworkError: false,
  });
}

type SessionListener = (session: StoredSession | null) => void;

let currentSession: StoredSession | null = null;
let generation = 0;
let inFlightRefresh: { readonly promise: Promise<string>; readonly generation: number } | null =
  null;
const listeners = new Set<SessionListener>();

function notifyListeners(): void {
  for (const listener of listeners) {
    listener(currentSession);
  }
}

async function safeClearStorage(): Promise<void> {
  try {
    await clearSession();
  } catch {
    // Best-effort clear; in-memory state and generation bump remain authoritative.
  }
}

function createSessionEndedError(requestId = createRequestId()): MappedAuthError {
  return new MappedAuthError({
    status: 401,
    code: 'AUTH_SESSION_ENDED',
    title: 'Session ended',
    message: 'Your session has ended. Please sign in again.',
    requestId,
    retryable: false,
    isNetworkError: false,
  });
}

async function invalidateLocalSession(): Promise<void> {
  generation += 1;
  inFlightRefresh = null;
  currentSession = null;
  notifyListeners();
  await safeClearStorage();
}

export const sessionManager = {
  getSession(): StoredSession | null {
    return currentSession;
  },

  subscribe(listener: SessionListener): () => void {
    listeners.add(listener);
    return () => {
      listeners.delete(listener);
    };
  },

  async restoreSession(): Promise<StoredSession | null> {
    const startGen = generation;
    let stored: StoredSession | null = null;
    try {
      stored = await readSession();
    } catch {
      stored = null;
    }

    if (generation !== startGen) {
      return currentSession;
    }

    if (!stored || stored.rotationPending || !stored.access || !stored.refresh) {
      currentSession = null;
      await safeClearStorage();
      notifyListeners();
      return null;
    }

    currentSession = stored;
    notifyListeners();
    return stored;
  },

  async login(username: string, password: string, deviceLabel?: string): Promise<StoredSession> {
    const trimmedUsername = username.trim();
    let tokenRes;
    try {
      tokenRes = await apiClient.login({
        username: trimmedUsername,
        password,
        deviceLabel,
      });
    } catch (err) {
      throw mapAuthError(err);
    }

    let sid: string;
    try {
      sid = decodeSidFromJwt(tokenRes.access);
    } catch {
      throw mapAuthError(
        new ApiClientError({
          status: 500,
          code: 'INTERNAL_ERROR',
          requestId: createRequestId(),
          retryable: false,
          isNetworkError: false,
          message: 'Invalid access token received from server',
        }),
      );
    }

    const nextSession: StoredSession = {
      access: tokenRes.access,
      refresh: tokenRes.refresh,
      sid,
      expiresAt: Date.now() + tokenRes.expires_in * 1000,
      rotationPending: false,
    };

    generation += 1;
    inFlightRefresh = null;

    try {
      await writeSession(nextSession);
    } catch {
      await invalidateLocalSession();
      throw mapAuthError(
        new ApiClientError({
          status: 500,
          code: 'INTERNAL_ERROR',
          requestId: createRequestId(),
          retryable: false,
          isNetworkError: false,
          message: 'Failed to persist session securely',
        }),
      );
    }

    currentSession = nextSession;
    notifyListeners();
    return nextSession;
  },

  async refreshOnce(staleAccess: string): Promise<string> {
    const startGen = generation;
    const active = currentSession;

    if (!active) {
      await safeClearStorage();
      notifyListeners();
      throw createSessionEndedError();
    }

    if (active.access && active.access !== staleAccess && !active.rotationPending) {
      return active.access;
    }

    if (inFlightRefresh && inFlightRefresh.generation === startGen) {
      return inFlightRefresh.promise;
    }

    const refreshPromise = (async () => {
      const refreshToken = active.refresh;
      if (!refreshToken || active.rotationPending) {
        if (generation === startGen) {
          await invalidateLocalSession();
        }
        throw createSessionEndedError();
      }

      const pendingEnvelope: StoredSession = {
        access: active.access,
        refresh: null,
        sid: active.sid,
        expiresAt: active.expiresAt,
        rotationPending: true,
      };
      currentSession = pendingEnvelope;

      try {
        await writeSession(pendingEnvelope);
      } catch (err) {
        if (generation === startGen) {
          await invalidateLocalSession();
        }
        throw mapAuthError(err);
      }

      if (generation !== startGen) {
        await safeClearStorage();
        throw createSessionEndedError();
      }

      let tokenRes;
      try {
        tokenRes = await apiClient.refresh({ refresh: refreshToken });
      } catch (err) {
        if (generation === startGen) {
          await invalidateLocalSession();
        } else {
          await safeClearStorage();
        }
        throw mapAuthError(err);
      }

      if (generation !== startGen) {
        await safeClearStorage();
        throw createSessionEndedError();
      }

      let nextSid: string;
      try {
        nextSid = decodeSidFromJwt(tokenRes.access);
      } catch {
        if (generation === startGen) {
          await invalidateLocalSession();
        }
        throw createSessionEndedError();
      }

      const nextSession: StoredSession = {
        access: tokenRes.access,
        refresh: tokenRes.refresh,
        sid: nextSid,
        expiresAt: Date.now() + tokenRes.expires_in * 1000,
        rotationPending: false,
      };

      try {
        await writeSession(nextSession);
      } catch (err) {
        if (generation === startGen) {
          await invalidateLocalSession();
        } else {
          await safeClearStorage();
        }
        throw mapAuthError(err);
      }

      if (generation !== startGen) {
        await safeClearStorage();
        throw createSessionEndedError();
      }

      currentSession = nextSession;
      notifyListeners();
      return tokenRes.access;
    })();

    inFlightRefresh = { promise: refreshPromise, generation: startGen };
    try {
      return await refreshPromise;
    } finally {
      if (inFlightRefresh?.promise === refreshPromise) {
        inFlightRefresh = null;
      }
    }
  },

  async logout(): Promise<void> {
    const refreshToken = currentSession?.refresh ?? null;
    await invalidateLocalSession();
    if (refreshToken) {
      await apiClient.logout({ refresh: refreshToken }).catch(() => {});
    }
  },

  async logoutAll(): Promise<void> {
    const refreshToken = currentSession?.refresh ?? null;
    await invalidateLocalSession();
    if (refreshToken) {
      await apiClient.logoutAll({ refresh: refreshToken }).catch(() => {});
    }
  },

  async authorizedFetch(path: string, options: RequestInit = {}): Promise<Response> {
    const active = currentSession;
    if (!active || !active.access) {
      await invalidateLocalSession();
      throw createSessionEndedError();
    }

    const usedAccess = active.access;
    const { response, requestId } = await apiClient.rawAuthorizedRequest(path, usedAccess, options);

    if (response.status !== 401) {
      return response;
    }

    const problem = await parseProblemResponse(response, requestId);
    if (problem.code === 'AUTH_TOKEN_INVALID' || problem.code === 'AUTH_SESSION_ENDED') {
      const method = (options.method ?? 'GET').toUpperCase();
      const isSafeMethod = method === 'GET' || method === 'HEAD';
      const freshAccess = await this.refreshOnce(usedAccess);
      if (!isSafeMethod) {
        return response;
      }
      const retried = await apiClient.rawAuthorizedRequest(path, freshAccess, options);
      return retried.response;
    }

    await invalidateLocalSession();
    return response;
  },
};
