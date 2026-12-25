import { SyncError, SyncFetchError, createEmptyStore, liveRecords, pullChanges } from '../src/sync';
import {
  SYNC_DEFAULT_PAGE_SIZE_COUNT,
  SYNC_FETCH_TIMEOUT_MS,
  SYNC_MAX_PAGES_PER_PULL_COUNT,
  SYNC_MAX_PAGE_RECORDS_COUNT,
  SYNC_RETRY_MAX_DELAY_MS,
  SYNC_RETRY_MAX_RETRIES_COUNT,
} from '../src/sync/constants';
import type { PullOptions, PullResult, SyncFetchErrorKind, SyncRequest } from '../src/sync';
import {
  BACKEND_SCHEMA_TAG,
  TENANT_A,
  TENANT_B,
  cursorOf,
  feedChangesSince,
  rawPage,
  rawRecords,
  ts,
  uuid,
} from './syncFixtures';
import type { RawRecord } from './syncFixtures';

afterEach(() => {
  jest.useRealTimers();
});

const NO_JITTER = (): number => 0;

/** Records every wait instead of waiting, so no test touches the real clock. */
function fakeDelay(): { delays: number[]; delay: NonNullable<PullOptions['delay']> } {
  const delays: number[] = [];
  return {
    delays,
    delay: async (ms: number) => {
      delays.push(ms);
    },
  };
}

function baseOptions(
  fetchPage: PullOptions['fetchPage'],
  extra: Partial<PullOptions> = {},
): PullOptions & { delays: number[] } {
  const { delays, delay } = fakeDelay();
  return {
    store: createEmptyStore(TENANT_A),
    cursor: null,
    fetchPage,
    delay,
    random: NO_JITTER,
    delays,
    ...extra,
  };
}

/** Each call returns or throws the next scripted outcome; the last one repeats. */
function scripted(outcomes: readonly unknown[]): jest.Mock<Promise<unknown>, [SyncRequest]> {
  let index = 0;
  return jest.fn(async (_request: SyncRequest) => {
    const outcome = outcomes[Math.min(index, outcomes.length - 1)];
    index += 1;
    if (outcome instanceof Error) throw outcome;
    return outcome;
  });
}

const serverFor = (all: RawRecord[]): jest.Mock<Promise<unknown>, [SyncRequest]> =>
  jest.fn(async (req: SyncRequest) =>
    feedChangesSince(all, req.tenantId, req.cursor, req.pageSize),
  );

const fail = (kind: SyncFetchErrorKind, retryAfterMs?: number): SyncFetchError =>
  new SyncFetchError(kind, retryAfterMs);

function expectFailed(result: PullResult, code: string): void {
  expect(result.status).toBe('failed');
  expect(result.error).toBeInstanceOf(SyncError);
  expect(result.error?.code).toBe(code);
}

describe('pullChanges: normal pulls', () => {
  it('pulls every page, asks with the saved cursor, and ends on the last cursor', async () => {
    const all = rawRecords(7);
    const fetchPage = serverFor(all);
    const result = await pullChanges(baseOptions(fetchPage, { pageSize: 3 }));
    expect(result.status).toBe('complete');
    expect(result.pagesApplied).toBe(3);
    expect(result.recordsApplied).toBe(7);
    expect(result.store.records.size).toBe(7);
    expect(result.cursor).toBe(cursorOf(all[6] as RawRecord));
    expect(fetchPage.mock.calls.map(([req]) => req.cursor)).toEqual([
      null,
      cursorOf(all[2] as RawRecord),
      cursorOf(all[5] as RawRecord),
    ]);
    expect(fetchPage.mock.calls[0]?.[0]).toEqual({ tenantId: TENANT_A, cursor: null, pageSize: 3 });
  });

  it('uses the default page size when none is given', async () => {
    const fetchPage = serverFor(rawRecords(2));
    await pullChanges(baseOptions(fetchPage));
    expect(fetchPage.mock.calls[0]?.[0].pageSize).toBe(SYNC_DEFAULT_PAGE_SIZE_COUNT);
  });

  it('an empty feed completes with no cursor', async () => {
    const result = await pullChanges(baseOptions(serverFor([])));
    expect(result.status).toBe('complete');
    expect(result.cursor).toBeNull();
    expect(result.pagesApplied).toBe(1);
    expect(result.recordsApplied).toBe(0);
  });
});

describe('G7 and options: bad settings are refused before any fetch', () => {
  it.each([0, -1, SYNC_MAX_PAGE_RECORDS_COUNT + 1, 1.5, '10', true, null, Number.NaN])(
    'refuses page size %p',
    async (bad) => {
      const fetchPage = serverFor(rawRecords(1));
      const result = await pullChanges(baseOptions(fetchPage, { pageSize: bad as number }));
      expectFailed(result, 'INVALID_OPTIONS');
      expect(fetchPage).not.toHaveBeenCalled();
    },
  );

  it('accepts the smallest and largest page size', async () => {
    for (const size of [1, SYNC_MAX_PAGE_RECORDS_COUNT]) {
      const result = await pullChanges(baseOptions(serverFor(rawRecords(2)), { pageSize: size }));
      expect(result.status).toBe('complete');
    }
  });

  it('refuses a malformed starting cursor and keeps what it was given', async () => {
    const fetchPage = serverFor(rawRecords(1));
    const options = baseOptions(fetchPage, { cursor: 'not-a-cursor' });
    const result = await pullChanges(options);
    expectFailed(result, 'INVALID_OPTIONS');
    expect(result.cursor).toBe('not-a-cursor');
    expect(fetchPage).not.toHaveBeenCalled();
  });

  it('refuses a missing fetch function', async () => {
    const result = await pullChanges(baseOptions(undefined as unknown as PullOptions['fetchPage']));
    expectFailed(result, 'INVALID_OPTIONS');
  });
});

describe('G1: the cursor only moves after a page is fully applied', () => {
  it('keeps the page-1 cursor and page-1 data when page 2 is refused', async () => {
    const good = rawRecords(2);
    const badSecond = rawRecords(2, TENANT_A, 10);
    badSecond[1] = { ...(badSecond[1] as RawRecord), version: 'one' };
    const fetchPage = scripted([rawPage(good, true), rawPage(badSecond, false)]);
    const result = await pullChanges(baseOptions(fetchPage));
    expectFailed(result, 'INVALID_RECORD');
    expect(result.pagesApplied).toBe(1);
    expect(result.store.records.size).toBe(2);
    expect(result.cursor).toBe(cursorOf(good[1] as RawRecord));
    expect(fetchPage).toHaveBeenCalledTimes(2);
  });

  it('keeps the old cursor and store when a page contains another company', async () => {
    const mixed = [...rawRecords(1, TENANT_A), ...rawRecords(1, TENANT_B, 5)];
    const result = await pullChanges(baseOptions(scripted([rawPage(mixed)])));
    expectFailed(result, 'TENANT_MISMATCH');
    expect(result.cursor).toBeNull();
    expect(result.store.records.size).toBe(0);
  });

  it('refuses a server that moves the cursor backwards', async () => {
    const start = `${ts(50)}|${uuid(50)}`;
    const page = rawPage(rawRecords(1, TENANT_A, 2));
    const result = await pullChanges(baseOptions(scripted([page]), { cursor: start }));
    expectFailed(result, 'CURSOR_REGRESSION');
    expect(result.cursor).toBe(start);
  });

  it('does not retry a page that failed validation', async () => {
    const fetchPage = scripted([
      { schema: BACKEND_SCHEMA_TAG, records: 'nope', next_cursor: null, has_more: false },
    ]);
    const options = baseOptions(fetchPage);
    const result = await pullChanges(options);
    expectFailed(result, 'INVALID_PAGE');
    expect(fetchPage).toHaveBeenCalledTimes(1);
    expect(options.delays).toEqual([]);
  });
});

describe('G11: retry with backoff and a maximum', () => {
  it('waits 250, 500, 1000 ms and stops after 3 retries', async () => {
    const fetchPage = scripted([fail('server')]);
    const options = baseOptions(fetchPage);
    const result = await pullChanges(options);
    expectFailed(result, 'FETCH_FAILED');
    expect(result.error?.fetchKind).toBe('server');
    expect(fetchPage).toHaveBeenCalledTimes(SYNC_RETRY_MAX_RETRIES_COUNT + 1);
    expect(options.delays).toEqual([250, 500, 1000]);
  });

  it('recovers when a later attempt works, and has waited only as often as needed', async () => {
    const fetchPage = scripted([fail('network'), fail('server'), rawPage(rawRecords(2))]);
    const options = baseOptions(fetchPage);
    const result = await pullChanges(options);
    expect(result.status).toBe('complete');
    expect(result.store.records.size).toBe(2);
    expect(options.delays).toEqual([250, 500]);
  });

  it('adds jitter on top of the wait, never below it', async () => {
    const options = baseOptions(scripted([fail('server')]), { random: () => 1 });
    await pullChanges(options);
    expect(options.delays).toEqual([313, 625, 1250]);
  });

  it.each([Number.NaN, -3, Infinity])('treats a bad random value %p as no jitter', async (bad) => {
    const options = baseOptions(scripted([fail('server')]), { random: () => bad });
    await pullChanges(options);
    expect(options.delays).toEqual([250, 500, 1000]);
  });

  it('honours a retry-after hint but never waits longer than the maximum', async () => {
    const hint = baseOptions(scripted([fail('rate_limited', 2000), rawPage(rawRecords(1))]));
    await pullChanges(hint);
    expect(hint.delays).toEqual([2000]);

    const huge = baseOptions(scripted([fail('rate_limited', 600_000), rawPage(rawRecords(1))]));
    await pullChanges(huge);
    expect(huge.delays).toEqual([SYNC_RETRY_MAX_DELAY_MS]);
  });

  it.each([-5, Number.NaN, 0])('ignores a useless retry-after hint %p', async (hint) => {
    const options = baseOptions(scripted([fail('rate_limited', hint), rawPage(rawRecords(1))]));
    await pullChanges(options);
    expect(options.delays).toEqual([250]);
  });

  it('keeps pages applied before the failure, and the cursor that goes with them', async () => {
    const first = rawRecords(2);
    const fetchPage = scripted([rawPage(first, true), fail('server')]);
    const result = await pullChanges(baseOptions(fetchPage));
    expectFailed(result, 'FETCH_FAILED');
    expect(result.pagesApplied).toBe(1);
    expect(result.cursor).toBe(cursorOf(first[1] as RawRecord));
    expect(result.store.records.size).toBe(2);
  });
});

describe('G12: only temporary failures are retried', () => {
  it.each(['network', 'timeout', 'server', 'rate_limited'] as const)('retries %s', async (kind) => {
    const fetchPage = scripted([fail(kind), rawPage(rawRecords(1))]);
    const result = await pullChanges(baseOptions(fetchPage));
    expect(result.status).toBe('complete');
    expect(fetchPage).toHaveBeenCalledTimes(2);
  });

  it.each(['auth', 'client'] as const)('does not retry %s', async (kind) => {
    const fetchPage = scripted([fail(kind)]);
    const options = baseOptions(fetchPage);
    const result = await pullChanges(options);
    expectFailed(result, 'FETCH_FAILED');
    expect(result.error?.fetchKind).toBe(kind);
    expect(fetchPage).toHaveBeenCalledTimes(1);
    expect(options.delays).toEqual([]);
  });

  it('does not retry an unknown error from the fetch function', async () => {
    const fetchPage = scripted([new Error('boom: secret-token-123')]);
    const result = await pullChanges(baseOptions(fetchPage));
    expectFailed(result, 'FETCH_FAILED');
    expect(result.error?.fetchKind).toBe('unknown');
    expect(result.error?.message).not.toContain('secret-token-123');
    expect(fetchPage).toHaveBeenCalledTimes(1);
  });

  it('turns a fetch function that throws before returning a promise into a failure', async () => {
    const fetchPage = jest.fn(() => {
      throw new Error('sync throw');
    });
    const result = await pullChanges(baseOptions(fetchPage as unknown as PullOptions['fetchPage']));
    expectFailed(result, 'FETCH_FAILED');
  });
});

describe('G13: the loop always ends', () => {
  it('stops when the server says there is more but the cursor does not move', async () => {
    const fetchPage = scripted([
      { schema: BACKEND_SCHEMA_TAG, records: [], next_cursor: null, has_more: true },
    ]);
    const result = await pullChanges(baseOptions(fetchPage));
    expectFailed(result, 'NO_PROGRESS');
    expect(fetchPage).toHaveBeenCalledTimes(1);
  });

  it('stops after the page limit when the server never says it is done', async () => {
    let n = 0;
    const fetchPage = jest.fn(async () => {
      n += 1;
      return rawPage(rawRecords(1, TENANT_A, n), true);
    });
    const result = await pullChanges(baseOptions(fetchPage));
    expectFailed(result, 'TOO_MANY_PAGES');
    expect(result.pagesApplied).toBe(SYNC_MAX_PAGES_PER_PULL_COUNT);
    expect(fetchPage).toHaveBeenCalledTimes(SYNC_MAX_PAGES_PER_PULL_COUNT);
  });
});

describe('G14: a fetch that never answers times out', () => {
  it('counts as a timeout, aborts the request, and is retried up to the limit', async () => {
    jest.useFakeTimers();
    const signals: AbortSignal[] = [];
    const fetchPage = jest.fn((_req: SyncRequest, signal: AbortSignal) => {
      signals.push(signal);
      return new Promise<unknown>(() => undefined);
    });
    const pending = pullChanges(baseOptions(fetchPage));
    for (let attempt = 0; attempt <= SYNC_RETRY_MAX_RETRIES_COUNT; attempt += 1) {
      await jest.advanceTimersByTimeAsync(SYNC_FETCH_TIMEOUT_MS);
    }
    const result = await pending;
    expectFailed(result, 'FETCH_FAILED');
    expect(result.error?.fetchKind).toBe('timeout');
    expect(fetchPage).toHaveBeenCalledTimes(SYNC_RETRY_MAX_RETRIES_COUNT + 1);
    expect(signals.every((s) => s.aborted)).toBe(true);
    expect(jest.getTimerCount()).toBe(0);
  });
});

describe('G15: cancelling', () => {
  it('stops during the wait between retries and makes no more requests', async () => {
    jest.useFakeTimers();
    const controller = new AbortController();
    const fetchPage = scripted([fail('server')]);
    // delay is left undefined on purpose, so the real default wait (on fake timers) is used
    const pending = pullChanges({
      ...baseOptions(fetchPage, { delay: undefined }),
      signal: controller.signal,
    });
    await jest.advanceTimersByTimeAsync(10); // first fetch failed, now waiting 250 ms
    controller.abort();
    const result = await pending;
    expectFailed(result, 'ABORTED');
    expect(fetchPage).toHaveBeenCalledTimes(1);
    expect(jest.getTimerCount()).toBe(0);
  });

  it('stops a request that is in flight', async () => {
    const controller = new AbortController();
    const fetchPage = jest.fn(() => new Promise<unknown>(() => undefined));
    const pending = pullChanges({ ...baseOptions(fetchPage), signal: controller.signal });
    await Promise.resolve();
    controller.abort();
    expectFailed(await pending, 'ABORTED');
  });

  it('does nothing when already cancelled before it starts', async () => {
    const controller = new AbortController();
    controller.abort();
    const fetchPage = serverFor(rawRecords(1));
    const result = await pullChanges({ ...baseOptions(fetchPage), signal: controller.signal });
    expectFailed(result, 'ABORTED');
    expect(fetchPage).not.toHaveBeenCalled();
  });
});

describe('G5 at pull level: companies stay apart', () => {
  it('a pull for company A never changes the company B store', async () => {
    const all = [...rawRecords(3, TENANT_A), ...rawRecords(3, TENANT_B, 20)];
    const storeB = (
      await pullChanges({
        ...baseOptions(serverFor(all)),
        store: createEmptyStore(TENANT_B),
      })
    ).store;
    const bBefore = JSON.stringify([...storeB.records.entries()]);
    const resultA = await pullChanges(baseOptions(serverFor(all)));
    expect(liveRecords(resultA.store).every((r) => r.tenantId === TENANT_A)).toBe(true);
    expect(JSON.stringify([...storeB.records.entries()])).toBe(bBefore);
    expect(liveRecords(storeB).every((r) => r.tenantId === TENANT_B)).toBe(true);
  });
});
