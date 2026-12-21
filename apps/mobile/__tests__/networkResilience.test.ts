import { ApiClientError } from '../src/auth/apiClient';
import { clientLogger } from '../src/diagnostics/clientLogger';
import {
  computeBackoffDelayMs,
  createDebouncedTask,
  createInFlightDeduper,
  debounce,
  DEFAULT_DEBOUNCE_MS,
  DEFAULT_SLOW_CONNECTION_MS,
  executeWithBackoff,
  networkStatusMonitor,
  resilientFetch,
  type NetworkStatusListener,
  type NetworkStatusProvider,
  type NetworkStatusSnapshot,
} from '../src/network/resilientFetch';

function makeApiError(params: {
  status: number;
  code: string;
  retryable?: boolean;
  isNetworkError?: boolean;
  retryAfterSeconds?: number;
  isConfigError?: boolean;
}): ApiClientError {
  return new ApiClientError({
    status: params.status,
    code: params.code,
    requestId: 'req-net-test-1',
    retryable: params.retryable ?? false,
    isNetworkError: params.isNetworkError ?? false,
    retryAfterSeconds: params.retryAfterSeconds,
    isConfigError: params.isConfigError,
    message: `Error ${params.status} ${params.code}`,
  });
}

describe('M2 network resilience (debounce, single-flight dedupe, backoff, slow timer, provider)', () => {
  beforeEach(() => {
    jest.useFakeTimers();
    networkStatusMonitor.reset();
    clientLogger.clear();
  });

  afterEach(() => {
    networkStatusMonitor.reset();
    clientLogger.clear();
    jest.useRealTimers();
    jest.restoreAllMocks();
  });

  describe('createDebouncedTask & debounce (300ms default + AbortController)', () => {
    it('uses 300ms default debounce and cancels superseded pending executions', async () => {
      const seenQueries: string[] = [];
      const task = createDebouncedTask(async (_signal, query: string) => {
        seenQueries.push(query);
        return `result:${query}`;
      });

      const p1 = task.run('cot');
      jest.advanceTimersByTime(DEFAULT_DEBOUNCE_MS - 100);
      expect(seenQueries).toEqual([]);

      const p2 = task.run('cotton');
      jest.advanceTimersByTime(DEFAULT_DEBOUNCE_MS - 50);
      expect(seenQueries).toEqual([]);

      const p3 = task.run('cotton yarn');
      jest.advanceTimersByTime(DEFAULT_DEBOUNCE_MS);

      const [r1, r2, r3] = await Promise.all([p1, p2, p3]);
      expect(r1).toEqual({ status: 'cancelled' });
      expect(r2).toEqual({ status: 'cancelled' });
      expect(r3).toEqual({ status: 'completed', value: 'result:cotton yarn' });
      expect(seenQueries).toEqual(['cotton yarn']);
      expect(task.isPending()).toBe(false);
    });

    it('aborts prior in-flight AbortController when a newer execution supersedes it', async () => {
      const signals: AbortSignal[] = [];
      let resolveFirst!: (val: string) => void;

      const task = createDebouncedTask(
        (signal, label: string) => {
          signals.push(signal);
          if (label === 'first') {
            return new Promise<string>((resolve) => {
              resolveFirst = resolve;
            });
          }
          return Promise.resolve(`done:${label}`);
        },
        { delayMs: 300 },
      );

      const p1 = task.run('first');
      jest.advanceTimersByTime(300);
      expect(signals).toHaveLength(1);
      expect(signals[0].aborted).toBe(false);

      const p2 = task.run('second');
      expect(signals[0].aborted).toBe(true);
      resolveFirst('stale');

      jest.advanceTimersByTime(300);
      const [o1, o2] = await Promise.all([p1, p2]);
      expect(o1).toEqual({ status: 'cancelled' });
      expect(o2).toEqual({ status: 'completed', value: 'done:second' });
    });

    it('debounce helper debounces at 300ms and cancel() clears pending work and aborts active signal', () => {
      const calls: string[] = [];
      const signals: AbortSignal[] = [];
      const fn = debounce((signal, term: string) => {
        signals.push(signal);
        calls.push(term);
      });

      fn('a');
      fn('ab');
      expect(fn.isPending()).toBe(true);
      jest.advanceTimersByTime(299);
      expect(calls).toEqual([]);

      jest.advanceTimersByTime(1);
      expect(calls).toEqual(['ab']);
      expect(signals).toHaveLength(1);
      expect(signals[0].aborted).toBe(false);

      fn('abc');
      expect(fn.isPending()).toBe(true);
      fn.cancel();
      jest.advanceTimersByTime(300);
      expect(calls).toEqual(['ab']);
      expect(fn.isPending()).toBe(false);
    });
  });

  describe('dedupeInFlight (single-flight GET deduplication & AbortController)', () => {
    it('shares one in-flight execution across identical parallel keys and clears afterward', async () => {
      const deduper = createInFlightDeduper();
      let execCount = 0;
      let resolveReq!: (value: string) => void;

      const makeExecutor = () => (_signal: AbortSignal) => {
        execCount += 1;
        return new Promise<string>((resolve) => {
          resolveReq = resolve;
        });
      };

      const p1 = deduper.run('GET:/api/v1/reports?company=c1', makeExecutor());
      const p2 = deduper.run('GET:/api/v1/reports?company=c1', makeExecutor());

      expect(execCount).toBe(1);
      expect(deduper.inFlightCount()).toBe(1);

      resolveReq('catalogue-payload');
      await expect(Promise.all([p1, p2])).resolves.toEqual([
        'catalogue-payload',
        'catalogue-payload',
      ]);
      expect(deduper.inFlightCount()).toBe(0);

      const p3 = deduper.run('GET:/api/v1/reports?company=c1', async () => {
        execCount += 1;
        return 'fresh-payload';
      });
      await expect(p3).resolves.toBe('fresh-payload');
      expect(execCount).toBe(2);
    });

    it('keeps shared request alive when 1 of 2 callers aborts, and aborts shared signal when all callers abort', async () => {
      const deduper = createInFlightDeduper();
      const sharedSignals: AbortSignal[] = [];
      let resolveReq!: (value: string) => void;

      const c1 = new AbortController();
      const c2 = new AbortController();

      const p1 = deduper.run(
        'GET:/api/v1/me',
        (sig) => {
          sharedSignals.push(sig);
          return new Promise<string>((resolve) => {
            resolveReq = resolve;
          });
        },
        { signal: c1.signal },
      );
      const p2 = deduper.run('GET:/api/v1/me', async () => 'never-called', { signal: c2.signal });

      c1.abort();
      await expect(p1).rejects.toMatchObject({ code: 'REQUEST_ABORTED' });
      expect(sharedSignals[0]?.aborted).toBe(false);

      resolveReq('ok-for-c2');
      await expect(p2).resolves.toBe('ok-for-c2');

      // Now verify when the sole caller aborts, sharedSignal aborts immediately
      const c3 = new AbortController();
      const soloSharedSignals: AbortSignal[] = [];
      const p3 = deduper.run(
        'GET:/api/v1/reports',
        (sig) => {
          soloSharedSignals.push(sig);
          return new Promise<string>(() => {});
        },
        { signal: c3.signal },
      );

      c3.abort();
      await expect(p3).rejects.toMatchObject({ code: 'REQUEST_ABORTED' });
      expect(soloSharedSignals[0]?.aborted).toBe(true);
      expect(deduper.inFlightCount()).toBe(0);
    });

    it('safely handles __proto__/constructor/prototype keys via Map backing', async () => {
      const deduper = createInFlightDeduper();
      await expect(deduper.run('__proto__', async () => 'safe-proto')).resolves.toBe('safe-proto');
      await expect(deduper.run('constructor', async () => 'safe-ctor')).resolves.toBe('safe-ctor');
      expect(({} as Record<string, unknown>).polluted).toBeUndefined();
    });
  });

  describe('executeWithBackoff (idempotent GET retries, non-retry rules, backoff + jitter)', () => {
    it('computes exponential backoff with bounded jitter and respects Retry-After', () => {
      const d0 = computeBackoffDelayMs(0, {
        baseDelayMs: 200,
        maxDelayMs: 5000,
        jitterFn: () => 0,
      });
      const d1 = computeBackoffDelayMs(1, {
        baseDelayMs: 200,
        maxDelayMs: 5000,
        jitterFn: () => 0,
      });
      const d2 = computeBackoffDelayMs(2, {
        baseDelayMs: 200,
        maxDelayMs: 5000,
        jitterFn: () => 1,
      });
      const dRetryAfter = computeBackoffDelayMs(0, {
        baseDelayMs: 200,
        maxDelayMs: 5000,
        retryAfterSeconds: 2,
        jitterFn: () => 0,
      });

      expect(d0).toBe(100); // 50% of 200
      expect(d1).toBe(200); // 50% of 400
      expect(d2).toBe(800); // 100% of 800
      expect(dRetryAfter).toBe(2000);
    });

    it('retries idempotent GET up to 3 times on transient errors and recovers network status', async () => {
      let attempts = 0;
      const promise = executeWithBackoff(
        async () => {
          attempts += 1;
          if (attempts <= 3) {
            throw makeApiError({
              status: 0,
              code: 'NETWORK_ERROR',
              retryable: true,
              isNetworkError: true,
            });
          }
          return 'recovered-data';
        },
        {
          method: 'GET',
          baseDelayMs: 100,
          jitterFn: () => 1,
          operation: 'GET /api/v1/reports?token=secret',
        },
      );

      // Attempt 1 fails -> waits 100ms
      await jest.advanceTimersByTimeAsync(100);
      // Attempt 2 fails -> waits 200ms
      await jest.advanceTimersByTimeAsync(200);
      // Attempt 3 fails -> waits 400ms
      await jest.advanceTimersByTimeAsync(400);

      await expect(promise).resolves.toBe('recovered-data');
      expect(attempts).toBe(4); // 1 initial + 3 retries
      expect(networkStatusMonitor.getSnapshot().state).toBe('online');

      const retryLogs = clientLogger
        .getEvents()
        .filter((e) => e.event === 'network.retry_scheduled');
      expect(retryLogs).toHaveLength(3);
      // Query parameter stripped from operation label
      expect(retryLogs[0].operation).toBe('GET /api/v1/reports');
    });

    it('marks networkStatusMonitor offline after exhausting 3 GET retries on NETWORK_ERROR', async () => {
      let attempts = 0;
      const promise = executeWithBackoff(
        async () => {
          attempts += 1;
          throw makeApiError({
            status: 0,
            code: 'NETWORK_ERROR',
            retryable: true,
            isNetworkError: true,
          });
        },
        {
          method: 'GET',
          baseDelayMs: 100,
          jitterFn: () => 1,
          operation: 'GET /api/v1/me',
        },
      );

      const caught = promise.catch((err: unknown) => err);
      await jest.advanceTimersByTimeAsync(100 + 200 + 400);
      const err = await caught;

      expect(err).toBeInstanceOf(ApiClientError);
      expect((err as ApiClientError).code).toBe('NETWORK_ERROR');
      expect(attempts).toBe(4);
      expect(networkStatusMonitor.getSnapshot().state).toBe('offline');
      expect(networkStatusMonitor.getSnapshot().isConnected).toBe(false);
    });

    it.each([
      { label: 'REQUEST_ABORTED', err: makeApiError({ status: 0, code: 'REQUEST_ABORTED' }) },
      { label: '400 Bad Request', err: makeApiError({ status: 400, code: 'VALIDATION_ERROR' }) },
      { label: '401 Unauthorized', err: makeApiError({ status: 401, code: 'AUTH_SESSION_ENDED' }) },
      { label: '403 Forbidden', err: makeApiError({ status: 403, code: 'CONTEXT_REVOKED' }) },
      { label: '404 Not Found', err: makeApiError({ status: 404, code: 'NOT_FOUND' }) },
      { label: '409 Conflict', err: makeApiError({ status: 409, code: 'STALE_SNAPSHOT' }) },
      { label: '422 Unprocessable', err: makeApiError({ status: 422, code: 'VALIDATION_ERROR' }) },
      {
        label: 'CONFIG_ERROR',
        err: makeApiError({ status: 0, code: 'CONFIG_ERROR', isConfigError: true }),
      },
    ])('never retries GET on $label', async ({ err }) => {
      let attempts = 0;
      await expect(
        executeWithBackoff(
          async () => {
            attempts += 1;
            throw err;
          },
          { method: 'GET', baseDelayMs: 100 },
        ),
      ).rejects.toBe(err);
      expect(attempts).toBe(1);
    });

    it.each(['POST', 'PUT', 'PATCH', 'DELETE'])(
      'never retries non-idempotent %s requests even on 503 or NETWORK_ERROR',
      async (method) => {
        let attempts = 0;
        const err = makeApiError({
          status: 503,
          code: 'AUTH_UNAVAILABLE',
          retryable: true,
        });

        await expect(
          executeWithBackoff(
            async () => {
              attempts += 1;
              throw err;
            },
            { method, baseDelayMs: 100 },
          ),
        ).rejects.toBe(err);
        expect(attempts).toBe(1);
      },
    );

    it('aborts cleanly during backoff sleep when caller AbortController fires', async () => {
      const controller = new AbortController();
      let attempts = 0;

      const promise = executeWithBackoff(
        async () => {
          attempts += 1;
          throw makeApiError({
            status: 503,
            code: 'AUTH_UNAVAILABLE',
            retryable: true,
          });
        },
        {
          method: 'GET',
          signal: controller.signal,
          baseDelayMs: 1000,
          jitterFn: () => 1,
        },
      );

      await Promise.resolve();
      await Promise.resolve();
      expect(attempts).toBe(1);

      controller.abort();
      await expect(promise).rejects.toMatchObject({ code: 'REQUEST_ABORTED' });
      expect(attempts).toBe(1);
      expect(jest.getTimerCount()).toBe(0);
    });
  });

  describe('4-second slow-connection timer & pluggable NetworkStatusProvider', () => {
    it('fires onSlowConnection at 4000ms and clears timer in finally on completion', async () => {
      const onSlowConnection = jest.fn();
      let resolveOp!: (val: string) => void;

      const promise = executeWithBackoff(
        () =>
          new Promise<string>((resolve) => {
            resolveOp = resolve;
          }),
        {
          method: 'GET',
          onSlowConnection,
          operation: 'GET /api/v1/reports/sales/search',
        },
      );

      await jest.advanceTimersByTimeAsync(DEFAULT_SLOW_CONNECTION_MS - 1);
      expect(onSlowConnection).not.toHaveBeenCalled();

      await jest.advanceTimersByTimeAsync(1);
      expect(onSlowConnection).toHaveBeenCalledTimes(1);
      expect(networkStatusMonitor.getSnapshot().state).toBe('slow');
      expect(networkStatusMonitor.getSnapshot().isSlow).toBe(true);

      resolveOp('ok');
      await expect(promise).resolves.toBe('ok');
      expect(networkStatusMonitor.getSnapshot().state).toBe('online');
      expect(networkStatusMonitor.getSnapshot().isSlow).toBe(false);
      expect(jest.getTimerCount()).toBe(0);
    });

    it('clears 4s slow-connection timer in finally on fast success, error, and abort', async () => {
      const onSlow = jest.fn();

      // Fast success
      await expect(
        executeWithBackoff(async () => 'fast', { onSlowConnection: onSlow }),
      ).resolves.toBe('fast');
      expect(jest.getTimerCount()).toBe(0);

      // Fast non-retryable error
      await expect(
        executeWithBackoff(
          async () => {
            throw makeApiError({ status: 400, code: 'VALIDATION_ERROR' });
          },
          { onSlowConnection: onSlow },
        ),
      ).rejects.toMatchObject({ status: 400 });
      expect(jest.getTimerCount()).toBe(0);

      // Caller abort
      const controller = new AbortController();
      const pending = executeWithBackoff(
        ({ signal }) =>
          new Promise((_resolve, reject) => {
            signal.addEventListener('abort', () =>
              reject(makeApiError({ status: 0, code: 'REQUEST_ABORTED' })),
            );
          }),
        { signal: controller.signal, onSlowConnection: onSlow },
      );
      controller.abort();
      await expect(pending).rejects.toMatchObject({ code: 'REQUEST_ABORTED' });
      expect(jest.getTimerCount()).toBe(0);
      expect(onSlow).not.toHaveBeenCalled();
    });

    it('clears isSlow on networkStatusMonitor when aborted after 4s slow timer fired without marking offline', async () => {
      const controller = new AbortController();
      const onSlow = jest.fn();

      const pending = executeWithBackoff(
        ({ signal }) =>
          new Promise((_resolve, reject) => {
            signal.addEventListener('abort', () =>
              reject(makeApiError({ status: 0, code: 'REQUEST_ABORTED' })),
            );
          }),
        {
          method: 'GET',
          signal: controller.signal,
          onSlowConnection: onSlow,
          operation: 'GET /api/v1/reports/slow-abort',
        },
      );

      await jest.advanceTimersByTimeAsync(DEFAULT_SLOW_CONNECTION_MS);
      expect(onSlow).toHaveBeenCalledTimes(1);
      expect(networkStatusMonitor.getSnapshot().isSlow).toBe(true);
      expect(networkStatusMonitor.getSnapshot().state).toBe('slow');

      controller.abort();
      await expect(pending).rejects.toMatchObject({ code: 'REQUEST_ABORTED' });

      expect(networkStatusMonitor.getSnapshot().isSlow).toBe(false);
      expect(networkStatusMonitor.getSnapshot().isConnected).toBe(true);
      expect(networkStatusMonitor.getSnapshot().state).toBe('online');
      expect(jest.getTimerCount()).toBe(0);
    });

    it('supports pluggable NetworkStatusProvider (NetInfo-ready interface) and resilientFetch composition', async () => {
      let externalSnapshot: NetworkStatusSnapshot = {
        state: 'offline',
        isConnected: false,
        isInternetReachable: false,
        isSlow: false,
        lastFailureAtUtc: '2026-12-21T10:00:00.000Z',
        lastRecoveryAtUtc: null,
        lastErrorCode: 'NETINFO_OFFLINE',
      };
      const extListeners = new Set<NetworkStatusListener>();
      const customProvider: NetworkStatusProvider = {
        getSnapshot: () => externalSnapshot,
        subscribe: (listener) => {
          extListeners.add(listener);
          return () => extListeners.delete(listener);
        },
      };

      const seenStates: string[] = [];
      const unsub = networkStatusMonitor.subscribe((snap) => seenStates.push(snap.state));
      networkStatusMonitor.setProvider(customProvider);

      expect(networkStatusMonitor.getSnapshot().state).toBe('offline');
      expect(networkStatusMonitor.getSnapshot().isConnected).toBe(false);

      externalSnapshot = {
        ...externalSnapshot,
        state: 'online',
        isConnected: true,
        isInternetReachable: true,
      };
      for (const l of extListeners) l(externalSnapshot);

      expect(networkStatusMonitor.getSnapshot().state).toBe('online');
      expect(seenStates).toEqual(['offline', 'online']);
      unsub();

      const deduper = createInFlightDeduper();
      let calls = 0;
      const [a, b] = await Promise.all([
        resilientFetch(
          async () => {
            calls += 1;
            return { ok: true };
          },
          { dedupeKey: 'me-profile', deduper },
        ),
        resilientFetch(
          async () => {
            calls += 1;
            return { ok: true };
          },
          { dedupeKey: 'me-profile', deduper },
        ),
      ]);
      expect(calls).toBe(1);
      expect(a).toEqual({ ok: true });
      expect(b).toEqual({ ok: true });
    });
  });
});
