import { ApiClientError, createRequestId } from '../auth/apiClient';
import { MappedAuthError } from '../auth/sessionManager';
import { clientLogger } from '../diagnostics/clientLogger';

export const DEFAULT_DEBOUNCE_MS = 300;
export const DEFAULT_MAX_RETRIES = 3;
export const DEFAULT_BASE_BACKOFF_MS = 250;
export const DEFAULT_MAX_BACKOFF_MS = 5_000;
export const DEFAULT_SLOW_CONNECTION_MS = 4_000;

const NON_RETRYABLE_STATUS_CODES = new Set([400, 401, 403, 404, 409, 422]);
const RETRYABLE_STATUS_CODES = new Set([408, 429, 500, 502, 503, 504]);
const NON_RETRYABLE_CODES = new Set([
  'REQUEST_ABORTED',
  'CONFIG_ERROR',
  'AUTH_INVALID_CREDENTIALS',
  'AUTH_REQUIRED',
  'AUTH_TOKEN_INVALID',
  'AUTH_SESSION_ENDED',
  'AUTH_SESSION_EXPIRED',
  'PERMISSION_DENIED',
  'TENANT_ACCESS_DENIED',
  'CONTEXT_REVOKED',
  'CONTEXT_REQUIRED',
  'CONTEXT_NO_ACCESS',
  'VALIDATION_ERROR',
  'NOT_FOUND',
  'STALE_SNAPSHOT',
]);

export type NetworkConnectivityState = 'online' | 'offline' | 'slow' | 'unknown';

export interface NetworkStatusSnapshot {
  readonly state: NetworkConnectivityState;
  readonly isConnected: boolean;
  readonly isInternetReachable: boolean | null;
  readonly isSlow: boolean;
  readonly lastFailureAtUtc: string | null;
  readonly lastRecoveryAtUtc: string | null;
  readonly lastErrorCode: string | null;
}

export type NetworkStatusListener = (snapshot: NetworkStatusSnapshot) => void;

export interface NetworkStatusProvider {
  getSnapshot(): NetworkStatusSnapshot;
  subscribe(listener: NetworkStatusListener): () => void;
  reportSuccess?(operation?: string): void;
  reportSlow?(operation?: string): void;
  reportAbort?(operation?: string): void;
  reportFailure?(details: {
    readonly isNetworkError: boolean;
    readonly code?: string;
    readonly operation?: string;
  }): void;
}

function createInitialNetworkSnapshot(): NetworkStatusSnapshot {
  return {
    state: 'online',
    isConnected: true,
    isInternetReachable: true,
    isSlow: false,
    lastFailureAtUtc: null,
    lastRecoveryAtUtc: null,
    lastErrorCode: null,
  };
}

function sanitizeOperationLabel(operation?: string): string | undefined {
  if (!operation) {
    return undefined;
  }
  const stripped = operation.split('?')[0]?.split('#')[0]?.trim();
  if (!stripped) {
    return undefined;
  }
  return stripped.slice(0, 120);
}

class DefaultNetworkStatusMonitor implements NetworkStatusProvider {
  private snapshot: NetworkStatusSnapshot = createInitialNetworkSnapshot();
  private externalProvider: NetworkStatusProvider | null = null;
  private externalUnsubscribe: (() => void) | null = null;
  private cachedMergedExt: NetworkStatusSnapshot | null = null;
  private cachedMergedSlow = false;
  private cachedMergedSnapshot: NetworkStatusSnapshot | null = null;
  private readonly listeners = new Set<NetworkStatusListener>();

  getSnapshot(): NetworkStatusSnapshot {
    if (this.externalProvider) {
      const ext = this.externalProvider.getSnapshot();
      const slow = ext.isSlow || this.snapshot.isSlow;
      if (
        this.cachedMergedSnapshot &&
        this.cachedMergedExt === ext &&
        this.cachedMergedSlow === slow
      ) {
        return this.cachedMergedSnapshot;
      }
      this.cachedMergedExt = ext;
      this.cachedMergedSlow = slow;
      this.cachedMergedSnapshot = {
        ...ext,
        isSlow: slow,
        state: !ext.isConnected || ext.state === 'offline' ? 'offline' : slow ? 'slow' : ext.state,
      };
      return this.cachedMergedSnapshot;
    }
    return this.snapshot;
  }

  subscribe(listener: NetworkStatusListener): () => void {
    this.listeners.add(listener);
    return () => {
      this.listeners.delete(listener);
    };
  }

  setProvider(provider: NetworkStatusProvider | null): void {
    if (this.externalUnsubscribe) {
      this.externalUnsubscribe();
      this.externalUnsubscribe = null;
    }
    this.externalProvider = provider;
    this.cachedMergedExt = null;
    this.cachedMergedSnapshot = null;
    if (provider) {
      this.externalUnsubscribe = provider.subscribe(() => {
        this.notify();
      });
    }
    this.notify();
  }

  reportSuccess(operation?: string): void {
    this.externalProvider?.reportSuccess?.(operation);
    const wasDegraded =
      !this.snapshot.isConnected || this.snapshot.state !== 'online' || this.snapshot.isSlow;
    const nowUtc = new Date().toISOString();
    this.snapshot = {
      state: 'online',
      isConnected: true,
      isInternetReachable: true,
      isSlow: false,
      lastFailureAtUtc: this.snapshot.lastFailureAtUtc,
      lastRecoveryAtUtc: wasDegraded ? nowUtc : this.snapshot.lastRecoveryAtUtc,
      lastErrorCode: null,
    };
    if (wasDegraded) {
      clientLogger.info('network.recovered', {
        operation: sanitizeOperationLabel(operation),
      });
    }
    this.notify();
  }

  reportSlow(operation?: string): void {
    this.externalProvider?.reportSlow?.(operation);
    if (!this.snapshot.isConnected) {
      return;
    }
    if (!this.snapshot.isSlow) {
      this.snapshot = {
        ...this.snapshot,
        state: 'slow',
        isSlow: true,
      };
      this.notify();
    }
    clientLogger.warn('network.slow_connection', {
      operation: sanitizeOperationLabel(operation),
      details: { thresholdMs: DEFAULT_SLOW_CONNECTION_MS },
    });
  }

  reportAbort(operation?: string): void {
    this.externalProvider?.reportAbort?.(operation);
    if (!this.snapshot.isSlow) {
      return;
    }
    this.snapshot = {
      ...this.snapshot,
      state: this.snapshot.isConnected ? 'online' : 'offline',
      isSlow: false,
    };
    clientLogger.info('network.slow_cleared_on_abort', {
      operation: sanitizeOperationLabel(operation),
    });
    this.notify();
  }

  reportFailure(details: {
    readonly isNetworkError: boolean;
    readonly code?: string;
    readonly operation?: string;
  }): void {
    this.externalProvider?.reportFailure?.(details);
    if (!details.isNetworkError) {
      if (this.snapshot.isSlow) {
        this.snapshot = {
          ...this.snapshot,
          state: this.snapshot.isConnected ? 'online' : 'offline',
          isSlow: false,
        };
        this.notify();
      }
      return;
    }
    const nowUtc = new Date().toISOString();
    this.snapshot = {
      state: 'offline',
      isConnected: false,
      isInternetReachable: false,
      isSlow: false,
      lastFailureAtUtc: nowUtc,
      lastRecoveryAtUtc: this.snapshot.lastRecoveryAtUtc,
      lastErrorCode: details.code ?? 'NETWORK_ERROR',
    };
    clientLogger.warn('network.offline_detected', {
      code: details.code ?? 'NETWORK_ERROR',
      operation: sanitizeOperationLabel(details.operation),
    });
    this.notify();
  }

  reset(): void {
    if (this.externalUnsubscribe) {
      this.externalUnsubscribe();
      this.externalUnsubscribe = null;
    }
    this.externalProvider = null;
    this.cachedMergedExt = null;
    this.cachedMergedSlow = false;
    this.cachedMergedSnapshot = null;
    this.snapshot = createInitialNetworkSnapshot();
    this.notify();
  }

  private notify(): void {
    const current = this.getSnapshot();
    for (const listener of this.listeners) {
      try {
        listener(current);
      } catch {
        // Listener failures must never cascade into network transport.
      }
    }
  }
}

export const networkStatusMonitor = new DefaultNetworkStatusMonitor();

export function createAbortedError(requestId = createRequestId()): ApiClientError {
  return new ApiClientError({
    status: 0,
    code: 'REQUEST_ABORTED',
    requestId,
    retryable: false,
    isNetworkError: false,
    message: 'Request was cancelled',
  });
}

export function isRequestAbortedError(err: unknown): boolean {
  if (err instanceof ApiClientError) {
    return err.code === 'REQUEST_ABORTED';
  }
  if (err instanceof Error) {
    return err.name === 'AbortError';
  }
  return false;
}

export function isNetworkTransportError(err: unknown): boolean {
  if (err instanceof ApiClientError) {
    return err.isNetworkError || err.code === 'NETWORK_ERROR' || err.code === 'REQUEST_TIMEOUT';
  }
  if (err instanceof MappedAuthError) {
    return err.isNetworkError || err.code === 'NETWORK_ERROR' || err.code === 'REQUEST_TIMEOUT';
  }
  if (err instanceof TypeError) {
    return true;
  }
  return false;
}

export function isRetryableGetError(err: unknown, method = 'GET'): boolean {
  if (method.trim().toUpperCase() !== 'GET') {
    return false;
  }
  if (isRequestAbortedError(err)) {
    return false;
  }
  if (err instanceof ApiClientError) {
    if (err.isConfigError || NON_RETRYABLE_CODES.has(err.code)) {
      return false;
    }
    if (NON_RETRYABLE_STATUS_CODES.has(err.status)) {
      return false;
    }
    if (err.isNetworkError || err.code === 'NETWORK_ERROR' || err.code === 'REQUEST_TIMEOUT') {
      return true;
    }
    if (RETRYABLE_STATUS_CODES.has(err.status)) {
      return true;
    }
    if (err.status >= 500 && err.status < 600) {
      return true;
    }
    if (err.status > 0 && err.status < 500) {
      return false;
    }
    return err.retryable;
  }
  if (err instanceof MappedAuthError) {
    if (NON_RETRYABLE_CODES.has(err.code) || NON_RETRYABLE_STATUS_CODES.has(err.status)) {
      return false;
    }
    return err.isNetworkError || err.retryable;
  }
  if (err instanceof TypeError) {
    return true;
  }
  return false;
}

function defaultJitter(): number {
  const cryptoApi = (globalThis as { crypto?: { getRandomValues?: (arr: Uint32Array) => void } })
    .crypto;
  if (cryptoApi && typeof cryptoApi.getRandomValues === 'function') {
    const buf = new Uint32Array(1);
    cryptoApi.getRandomValues(buf);
    return buf[0] / 0x1_0000_0000;
  }
  return Math.random();
}

export function computeBackoffDelayMs(
  attemptIndex: number,
  options?: {
    readonly baseDelayMs?: number;
    readonly maxDelayMs?: number;
    readonly retryAfterSeconds?: number;
    readonly jitterFn?: () => number;
  },
): number {
  const baseDelayMs = Math.max(1, options?.baseDelayMs ?? DEFAULT_BASE_BACKOFF_MS);
  const maxDelayMs = Math.max(baseDelayMs, options?.maxDelayMs ?? DEFAULT_MAX_BACKOFF_MS);
  const exponential = Math.min(maxDelayMs, baseDelayMs * 2 ** Math.max(0, attemptIndex));
  const rawJitter = options?.jitterFn ? options.jitterFn() : defaultJitter();
  const clampedJitter = Number.isFinite(rawJitter) ? Math.min(1, Math.max(0, rawJitter)) : 0;
  // Equal-jitter style bounded between 50% and 100% of exponential backoff, capped at maxDelayMs.
  const jittered = Math.round(exponential * 0.5 + exponential * 0.5 * clampedJitter);

  if (
    typeof options?.retryAfterSeconds === 'number' &&
    Number.isFinite(options.retryAfterSeconds) &&
    options.retryAfterSeconds > 0
  ) {
    const retryAfterMs = Math.min(maxDelayMs, Math.round(options.retryAfterSeconds * 1000));
    return Math.max(jittered, retryAfterMs);
  }
  return Math.min(maxDelayMs, jittered);
}

function sleepWithAbort(ms: number, signal?: AbortSignal): Promise<void> {
  if (signal?.aborted) {
    return Promise.reject(createAbortedError());
  }
  return new Promise<void>((resolve, reject) => {
    let settled = false;
    const onAbort = () => {
      if (settled) {
        return;
      }
      settled = true;
      clearTimeout(timer);
      signal?.removeEventListener('abort', onAbort);
      reject(createAbortedError());
    };
    const timer = setTimeout(() => {
      if (settled) {
        return;
      }
      settled = true;
      signal?.removeEventListener('abort', onAbort);
      resolve();
    }, ms);
    signal?.addEventListener('abort', onAbort);
  });
}

export interface ExecuteWithBackoffOptions {
  readonly method?: string;
  readonly signal?: AbortSignal;
  readonly maxRetries?: number;
  readonly baseDelayMs?: number;
  readonly maxDelayMs?: number;
  readonly slowThresholdMs?: number;
  readonly onSlowConnection?: () => void;
  readonly jitterFn?: () => number;
  readonly operation?: string;
  readonly statusProvider?: NetworkStatusProvider;
  readonly shouldRetry?: (err: unknown, attempt: number) => boolean;
}

export async function executeWithBackoff<T>(
  executor: (context: { readonly signal: AbortSignal; readonly attempt: number }) => Promise<T>,
  options: ExecuteWithBackoffOptions = {},
): Promise<T> {
  const method = (options.method ?? 'GET').trim().toUpperCase();
  const isGet = method === 'GET';
  const maxRetries = isGet ? Math.max(0, options.maxRetries ?? DEFAULT_MAX_RETRIES) : 0;
  const slowThresholdMs = options.slowThresholdMs ?? DEFAULT_SLOW_CONNECTION_MS;
  const operation = sanitizeOperationLabel(options.operation);
  const statusProvider = options.statusProvider ?? networkStatusMonitor;

  if (options.signal?.aborted) {
    throw createAbortedError();
  }

  let slowTimer: ReturnType<typeof setTimeout> | null = null;
  let slowFired = false;

  if (slowThresholdMs > 0) {
    slowTimer = setTimeout(() => {
      if (!slowFired) {
        slowFired = true;
        statusProvider.reportSlow?.(operation);
        options.onSlowConnection?.();
      }
    }, slowThresholdMs);
  }

  try {
    let attempt = 0;
    while (true) {
      if (options.signal?.aborted) {
        if (slowFired) {
          statusProvider.reportAbort?.(operation);
        }
        throw createAbortedError();
      }

      const attemptController = new AbortController();
      const callerSignal = options.signal;
      const onCallerAbort = () => {
        attemptController.abort();
      };
      if (callerSignal) {
        callerSignal.addEventListener('abort', onCallerAbort);
      }

      try {
        const result = await executor({ signal: attemptController.signal, attempt });
        statusProvider.reportSuccess?.(operation);
        return result;
      } catch (err) {
        if (callerSignal?.aborted || isRequestAbortedError(err)) {
          const abortedErr = err instanceof ApiClientError ? err : createAbortedError();
          if (slowFired) {
            statusProvider.reportAbort?.(operation);
          }
          clientLogger.warn('network.request_aborted', {
            requestId: abortedErr.requestId,
            code: 'REQUEST_ABORTED',
            status: 0,
            operation,
          });
          throw abortedErr;
        }

        const baseRetryable = isRetryableGetError(err, method);
        const canRetry =
          attempt < maxRetries &&
          baseRetryable &&
          (options.shouldRetry ? options.shouldRetry(err, attempt) : true);

        const errCode = err instanceof ApiClientError ? err.code : 'NETWORK_ERROR';
        const errStatus = err instanceof ApiClientError ? err.status : 0;
        const errRequestId = err instanceof ApiClientError ? err.requestId : createRequestId();
        const retryAfterSeconds = err instanceof ApiClientError ? err.retryAfterSeconds : undefined;

        if (!canRetry) {
          if (isNetworkTransportError(err)) {
            statusProvider.reportFailure?.({
              isNetworkError: true,
              code: errCode,
              operation,
            });
          } else {
            statusProvider.reportFailure?.({
              isNetworkError: false,
              code: errCode,
              operation,
            });
          }
          clientLogger.error('network.request_failed', {
            requestId: errRequestId,
            code: errCode,
            status: errStatus,
            operation,
            details: { attempts: attempt + 1, retried: attempt > 0 },
          });
          throw err;
        }

        const delayMs = computeBackoffDelayMs(attempt, {
          baseDelayMs: options.baseDelayMs,
          maxDelayMs: options.maxDelayMs,
          retryAfterSeconds,
          jitterFn: options.jitterFn,
        });

        clientLogger.warn('network.retry_scheduled', {
          requestId: errRequestId,
          code: errCode,
          status: errStatus,
          operation,
          details: { attempt: attempt + 1, maxRetries, delayMs },
        });

        attempt += 1;
        try {
          await sleepWithAbort(delayMs, callerSignal);
        } catch (sleepErr) {
          if (slowFired && (callerSignal?.aborted || isRequestAbortedError(sleepErr))) {
            statusProvider.reportAbort?.(operation);
          }
          throw sleepErr;
        }
      } finally {
        if (callerSignal) {
          callerSignal.removeEventListener('abort', onCallerAbort);
        }
      }
    }
  } finally {
    if (slowTimer !== null) {
      clearTimeout(slowTimer);
      slowTimer = null;
    }
  }
}

export type DebouncedTaskOutcome<T> =
  { readonly status: 'completed'; readonly value: T } | { readonly status: 'cancelled' };

export interface DebouncedTaskOptions<T> {
  readonly delayMs?: number;
  readonly onCancel?: () => void;
  readonly onSuccess?: (value: T) => void;
  readonly onError?: (err: unknown) => void;
}

export interface DebouncedTask<TArgs extends unknown[], TResult> {
  run(...args: TArgs): Promise<DebouncedTaskOutcome<TResult>>;
  cancel(): void;
  isPending(): boolean;
}

export function createDebouncedTask<TArgs extends unknown[], TResult>(
  fn: (signal: AbortSignal, ...args: TArgs) => Promise<TResult> | TResult,
  options: DebouncedTaskOptions<TResult> = {},
): DebouncedTask<TArgs, TResult> {
  const delayMs = Math.max(0, options.delayMs ?? DEFAULT_DEBOUNCE_MS);
  let timer: ReturnType<typeof setTimeout> | null = null;
  let activeController: AbortController | null = null;
  let pendingResolve: ((outcome: DebouncedTaskOutcome<TResult>) => void) | null = null;
  let activeToken = 0;

  const cancelPending = () => {
    activeToken += 1;
    if (timer !== null) {
      clearTimeout(timer);
      timer = null;
    }
    if (activeController) {
      activeController.abort();
      activeController = null;
    }
    if (pendingResolve) {
      const resolvePrev = pendingResolve;
      pendingResolve = null;
      resolvePrev({ status: 'cancelled' });
      options.onCancel?.();
    }
  };

  return {
    run(...args: TArgs): Promise<DebouncedTaskOutcome<TResult>> {
      cancelPending();
      const myToken = activeToken;

      return new Promise<DebouncedTaskOutcome<TResult>>((resolve, reject) => {
        pendingResolve = resolve;

        const executeNow = () => {
          timer = null;
          if (myToken !== activeToken) {
            return;
          }
          const controller = new AbortController();
          activeController = controller;

          let execPromise: Promise<TResult>;
          try {
            execPromise = Promise.resolve(fn(controller.signal, ...args));
          } catch (syncErr) {
            execPromise = Promise.reject(syncErr);
          }

          execPromise
            .then((value) => {
              if (activeController === controller) {
                activeController = null;
              }
              if (myToken !== activeToken || controller.signal.aborted) {
                if (pendingResolve === resolve) {
                  pendingResolve = null;
                }
                resolve({ status: 'cancelled' });
                return;
              }
              if (pendingResolve === resolve) {
                pendingResolve = null;
              }
              options.onSuccess?.(value);
              resolve({ status: 'completed', value });
            })
            .catch((err: unknown) => {
              if (activeController === controller) {
                activeController = null;
              }
              if (
                myToken !== activeToken ||
                controller.signal.aborted ||
                isRequestAbortedError(err)
              ) {
                if (pendingResolve === resolve) {
                  pendingResolve = null;
                }
                resolve({ status: 'cancelled' });
                return;
              }
              if (pendingResolve === resolve) {
                pendingResolve = null;
              }
              options.onError?.(err);
              reject(err);
            });
        };

        if (delayMs === 0) {
          executeNow();
        } else {
          timer = setTimeout(executeNow, delayMs);
        }
      });
    },

    cancel(): void {
      cancelPending();
    },

    isPending(): boolean {
      return timer !== null || activeController !== null;
    },
  };
}

export interface DebouncedFunction<TArgs extends unknown[]> {
  (...args: TArgs): void;
  cancel(): void;
  isPending(): boolean;
}

export function debounce<TArgs extends unknown[]>(
  fn: (signal: AbortSignal, ...args: TArgs) => unknown,
  delayMs = DEFAULT_DEBOUNCE_MS,
): DebouncedFunction<TArgs> {
  const task = createDebouncedTask(fn, { delayMs });
  const wrapped = (...args: TArgs): void => {
    void task.run(...args).catch(() => {
      // Errors in fire-and-forget debounced handlers are expected to be handled inside fn or via createDebouncedTask.
    });
  };
  wrapped.cancel = () => task.cancel();
  wrapped.isPending = () => task.isPending();
  return wrapped;
}

interface InFlightEntry<T> {
  readonly promise: Promise<T>;
  readonly controller: AbortController;
  activeCallers: number;
}

export interface InFlightDeduper {
  run<T>(
    key: string,
    executor: (signal: AbortSignal) => Promise<T>,
    options?: { readonly signal?: AbortSignal },
  ): Promise<T>;
  inFlightCount(): number;
  clear(): void;
}

export function createInFlightDeduper(): InFlightDeduper {
  const inFlight = new Map<string, InFlightEntry<unknown>>();

  return {
    run<T>(
      key: string,
      executor: (signal: AbortSignal) => Promise<T>,
      options?: { readonly signal?: AbortSignal },
    ): Promise<T> {
      const callerSignal = options?.signal;
      if (callerSignal?.aborted) {
        return Promise.reject(createAbortedError());
      }

      let entry = inFlight.get(key) as InFlightEntry<T> | undefined;
      if (!entry) {
        const controller = new AbortController();
        let rawPromise: Promise<T>;
        try {
          rawPromise = Promise.resolve(executor(controller.signal));
        } catch (syncErr) {
          rawPromise = Promise.reject(syncErr);
        }
        const sharedPromise = rawPromise.finally(() => {
          if (inFlight.get(key)?.promise === sharedPromise) {
            inFlight.delete(key);
          }
        });
        entry = {
          promise: sharedPromise,
          controller,
          activeCallers: 0,
        };
        inFlight.set(key, entry as InFlightEntry<unknown>);
      }

      const activeEntry = entry;
      activeEntry.activeCallers += 1;

      return new Promise<T>((resolve, reject) => {
        let settled = false;

        const cleanupCaller = () => {
          if (callerSignal) {
            callerSignal.removeEventListener('abort', onCallerAbort);
          }
        };

        const onCallerAbort = () => {
          if (settled) {
            return;
          }
          settled = true;
          cleanupCaller();
          activeEntry.activeCallers = Math.max(0, activeEntry.activeCallers - 1);
          if (activeEntry.activeCallers === 0) {
            activeEntry.controller.abort();
            if (inFlight.get(key) === activeEntry) {
              inFlight.delete(key);
            }
          }
          reject(createAbortedError());
        };

        if (callerSignal) {
          callerSignal.addEventListener('abort', onCallerAbort);
        }

        activeEntry.promise.then(
          (value) => {
            if (settled) {
              return;
            }
            settled = true;
            cleanupCaller();
            resolve(value);
          },
          (err: unknown) => {
            if (settled) {
              return;
            }
            settled = true;
            cleanupCaller();
            reject(err);
          },
        );
      });
    },

    inFlightCount(): number {
      return inFlight.size;
    },

    clear(): void {
      for (const entry of inFlight.values()) {
        entry.controller.abort();
      }
      inFlight.clear();
    },
  };
}

const defaultDeduper = createInFlightDeduper();

export function dedupeInFlight<T>(
  key: string,
  executor: (signal: AbortSignal) => Promise<T>,
  options?: { readonly signal?: AbortSignal },
): Promise<T> {
  return defaultDeduper.run(key, executor, options);
}

export function getInFlightCount(): number {
  return defaultDeduper.inFlightCount();
}

/** Aborts and forgets every shared in-flight read (session end, session change, test isolation). */
export function clearInFlightRequests(): void {
  defaultDeduper.clear();
}

export interface ResilientFetchOptions extends ExecuteWithBackoffOptions {
  readonly dedupeKey?: string;
  readonly deduper?: InFlightDeduper;
}

export async function resilientFetch<T>(
  executor: (context: { readonly signal: AbortSignal; readonly attempt: number }) => Promise<T>,
  options: ResilientFetchOptions = {},
): Promise<T> {
  const method = (options.method ?? 'GET').trim().toUpperCase();
  const deduper = options.deduper ?? defaultDeduper;
  const operation = sanitizeOperationLabel(options.operation);

  if (method === 'GET' && options.dedupeKey) {
    return deduper.run(
      options.dedupeKey,
      (sharedSignal) =>
        executeWithBackoff(executor, {
          ...options,
          method,
          signal: sharedSignal,
          operation,
        }),
      { signal: options.signal },
    );
  }

  return executeWithBackoff(executor, {
    ...options,
    method,
    operation,
  });
}
