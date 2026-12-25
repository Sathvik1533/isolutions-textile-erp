/**
 * The pull loop: ask for a page, check it, apply it, move on. No storage and no network of its
 * own: the caller supplies `fetchPage`. Returns a result instead of throwing, because pages
 * applied before a failure are real progress and the caller must keep that store and cursor.
 *
 * Caller rule (gap G20, documented, not enforced): run one pull per company at a time and start
 * the next pull from the previous result. Two pulls on the same starting state would each return
 * their own copy, and whichever the caller keeps last would lose the other's pages.
 */
import { applyPage } from './apply';
import {
  SYNC_DEFAULT_PAGE_SIZE_COUNT,
  SYNC_FETCH_TIMEOUT_MS,
  SYNC_MAX_PAGES_PER_PULL_COUNT,
  SYNC_MAX_PAGE_RECORDS_COUNT,
  SYNC_MAX_TENANT_ID_LENGTH_CHARS,
  SYNC_RETRY_BASE_DELAY_MS,
  SYNC_RETRY_JITTER_FRACTION,
  SYNC_RETRY_MAX_DELAY_MS,
  SYNC_RETRY_MAX_RETRIES_COUNT,
  SYNC_TENANT_ID_PATTERN,
} from './constants';
import { SYNC_RETRYABLE_KINDS, SyncError, SyncFetchError } from './errors';
import type { PullOptions, PullResult, SyncRequest, SyncState, SyncTimers } from './types';
import { parseCursor, parsePage } from './validate';

const DEFAULT_TIMERS: SyncTimers = {
  setTimeout: (callback, ms) => setTimeout(callback, ms),
  clearTimeout: (handle) => clearTimeout(handle as ReturnType<typeof setTimeout>),
};

type DelayFn = NonNullable<PullOptions['delay']>;

function makeDefaultDelay(timers: SyncTimers): DelayFn {
  return (ms, signal) =>
    new Promise<void>((resolve, reject) => {
      if (signal?.aborted) {
        reject(new SyncError('ABORTED'));
        return;
      }
      let handle: unknown;
      const onAbort = (): void => {
        timers.clearTimeout(handle);
        reject(new SyncError('ABORTED'));
      };
      handle = timers.setTimeout(() => {
        signal?.removeEventListener('abort', onAbort);
        resolve();
      }, ms);
      signal?.addEventListener('abort', onAbort, { once: true });
    });
}

/** Wait before retry number `attemptIndex` (0 is the first retry), in milliseconds. */
function retryDelayMs(attemptIndex: number, random: () => number, retryAfterMs?: number): number {
  const exponentialMs = Math.min(
    SYNC_RETRY_MAX_DELAY_MS,
    SYNC_RETRY_BASE_DELAY_MS * 2 ** attemptIndex,
  );
  const rawJitter = random();
  const jitter = Number.isFinite(rawJitter) ? Math.min(1, Math.max(0, rawJitter)) : 0;
  let delayMs = Math.min(
    SYNC_RETRY_MAX_DELAY_MS,
    Math.round(exponentialMs + exponentialMs * SYNC_RETRY_JITTER_FRACTION * jitter),
  );
  if (typeof retryAfterMs === 'number' && Number.isFinite(retryAfterMs) && retryAfterMs > 0) {
    delayMs = Math.max(delayMs, Math.min(SYNC_RETRY_MAX_DELAY_MS, Math.round(retryAfterMs)));
  }
  return delayMs;
}

/** One request with a timeout and cancel support. Settles exactly once. */
function fetchOnce(
  fetchPage: PullOptions['fetchPage'],
  request: SyncRequest,
  timers: SyncTimers,
  outer: AbortSignal | undefined,
): Promise<unknown> {
  return new Promise<unknown>((resolve, reject) => {
    const controller = new AbortController();
    let handle: unknown;
    const cleanup = (): void => {
      timers.clearTimeout(handle);
      outer?.removeEventListener('abort', onAbort);
    };
    const onAbort = (): void => {
      cleanup();
      controller.abort();
      reject(new SyncError('ABORTED'));
    };
    handle = timers.setTimeout(() => {
      cleanup();
      controller.abort();
      reject(new SyncFetchError('timeout'));
    }, SYNC_FETCH_TIMEOUT_MS);
    outer?.addEventListener('abort', onAbort, { once: true });
    // The extra step also turns a fetch function that throws at once into a normal rejection.
    Promise.resolve()
      .then(() => fetchPage(request, controller.signal))
      .then(
        (value) => {
          cleanup();
          resolve(value);
        },
        (error: unknown) => {
          cleanup();
          reject(error);
        },
      );
  });
}

async function fetchWithRetry(
  options: PullOptions,
  request: SyncRequest,
  timers: SyncTimers,
  delay: DelayFn,
  random: () => number,
): Promise<unknown> {
  for (let attempt = 0; ; attempt += 1) {
    if (options.signal?.aborted) throw new SyncError('ABORTED');
    try {
      return await fetchOnce(options.fetchPage, request, timers, options.signal);
    } catch (error) {
      if (error instanceof SyncError) throw error;
      if (options.signal?.aborted) throw new SyncError('ABORTED');
      if (!(error instanceof SyncFetchError)) {
        throw new SyncError('FETCH_FAILED', { fetchKind: 'unknown' });
      }
      if (!SYNC_RETRYABLE_KINDS.includes(error.kind) || attempt >= SYNC_RETRY_MAX_RETRIES_COUNT) {
        throw new SyncError('FETCH_FAILED', { fetchKind: error.kind });
      }
      await delay(retryDelayMs(attempt, random, error.retryAfterMs), options.signal);
    }
  }
}

function checkOptions(options: PullOptions): number {
  const { store, cursor, fetchPage, pageSize } = options;
  const tenantOk =
    typeof store?.tenantId === 'string' &&
    store.tenantId.length <= SYNC_MAX_TENANT_ID_LENGTH_CHARS &&
    SYNC_TENANT_ID_PATTERN.test(store.tenantId) &&
    store.records instanceof Map;
  if (!tenantOk || typeof fetchPage !== 'function') throw new SyncError('INVALID_OPTIONS');
  if (cursor !== null) {
    try {
      parseCursor(cursor);
    } catch {
      throw new SyncError('INVALID_OPTIONS');
    }
  }
  const size = pageSize === undefined ? SYNC_DEFAULT_PAGE_SIZE_COUNT : pageSize;
  if (!Number.isInteger(size) || size < 1 || size > SYNC_MAX_PAGE_RECORDS_COUNT) {
    throw new SyncError('INVALID_OPTIONS');
  }
  return size;
}

export async function pullChanges(options: PullOptions): Promise<PullResult> {
  let state: SyncState = { store: options.store, cursor: options.cursor };
  let pagesApplied = 0;
  let recordsApplied = 0;
  const finish = (error?: SyncError): PullResult => ({
    status: error === undefined ? 'complete' : 'failed',
    store: state.store,
    cursor: state.cursor,
    pagesApplied,
    recordsApplied,
    ...(error === undefined ? {} : { error }),
  });

  try {
    const pageSize = checkOptions(options);
    const timers = options.timers ?? DEFAULT_TIMERS;
    const delay = options.delay ?? makeDefaultDelay(timers);
    const random = options.random ?? Math.random;

    for (let pageNumber = 0; pageNumber < SYNC_MAX_PAGES_PER_PULL_COUNT; pageNumber += 1) {
      const request: SyncRequest = {
        tenantId: state.store.tenantId,
        cursor: state.cursor,
        pageSize,
      };
      const raw = await fetchWithRetry(options, request, timers, delay, random);
      const page = parsePage(raw, state.cursor);
      const next = applyPage(state, page);
      const moved = next.cursor !== state.cursor;
      // The cursor moves here, and only here: after the whole page was checked and applied.
      state = next;
      pagesApplied += 1;
      recordsApplied += page.records.length;
      if (!page.hasMore) return finish();
      if (!moved) throw new SyncError('NO_PROGRESS');
    }
    throw new SyncError('TOO_MANY_PAGES');
  } catch (error) {
    return finish(error instanceof SyncError ? error : new SyncError('INTERNAL'));
  }
}
