import { SyncFetchError, createEmptyStore, liveRecords, pullChanges } from '../src/sync';
import type { PullOptions, SyncRequest } from '../src/sync';
import { TENANT_A, TENANT_B, feedChangesSince, rawRecords, ts, uuid } from './syncFixtures';
import type { RawRecord } from './syncFixtures';

const PAGE_SIZE_COUNT = 6;
const A_RECORDS_COUNT = 20;
const keyOf = (id: number): string => `yarn|${uuid(id)}`;

function setup(): {
  server: RawRecord[];
  fetched: string[];
  fetchPage: (req: SyncRequest) => Promise<unknown>;
  base: Pick<PullOptions, 'delay' | 'random'>;
  delays: number[];
} {
  const server: RawRecord[] = [
    ...rawRecords(A_RECORDS_COUNT, TENANT_A, 1),
    ...rawRecords(5, TENANT_B, 100),
  ];
  const fetched: string[] = [];
  const delays: number[] = [];
  return {
    server,
    fetched,
    delays,
    fetchPage: async (req) => {
      const page = feedChangesSince(server, req.tenantId, req.cursor, req.pageSize);
      page.records.forEach((r) => fetched.push(String(r.record_id)));
      return page;
    },
    base: {
      delay: async (ms: number) => {
        delays.push(ms);
      },
      random: () => 0,
    },
  };
}

describe('scenario: first full pull, then one update and one deletion', () => {
  it('the incremental pull from the saved cursor applies exactly those two changes', async () => {
    const { server, fetched, fetchPage, base } = setup();

    // 1. First full pull for company A.
    const first = await pullChanges({
      ...base,
      fetchPage,
      store: createEmptyStore(TENANT_A),
      cursor: null,
      pageSize: PAGE_SIZE_COUNT,
    });
    expect(first.status).toBe('complete');
    expect(first.pagesApplied).toBe(4); // 20 records in pages of 6
    expect(first.store.records.size).toBe(A_RECORDS_COUNT);
    expect(liveRecords(first.store)).toHaveLength(A_RECORDS_COUNT);
    const savedCursor = first.cursor;
    expect(savedCursor).toBe(`${ts(A_RECORDS_COUNT)}|${uuid(A_RECORDS_COUNT)}`);

    // 2. The server changes: record 3 is updated, record 7 is deleted.
    const updated: RawRecord = {
      ...(server.find((r) => r.record_id === uuid(3)) as RawRecord),
      updated_at: ts(500),
      version: 2,
      fields: { code: 'YRN-UPDATED' },
    };
    const removed: RawRecord = {
      ...(server.find((r) => r.record_id === uuid(7)) as RawRecord),
      updated_at: ts(501),
      version: 2,
      deleted: true,
    };
    const changed = server.filter((r) => r.record_id !== uuid(3) && r.record_id !== uuid(7));
    server.length = 0;
    server.push(...changed, updated, removed);
    fetched.length = 0;

    // 3. Incremental pull. One server error happens in the middle and is retried.
    let calls = 0;
    const flaky = async (req: SyncRequest): Promise<unknown> => {
      calls += 1;
      if (calls === 1) throw new SyncFetchError('server');
      return fetchPage(req);
    };
    const second = await pullChanges({
      ...base,
      fetchPage: flaky,
      store: first.store,
      cursor: savedCursor,
      pageSize: PAGE_SIZE_COUNT,
    });

    expect(second.status).toBe('complete');
    expect(calls).toBe(2); // one failure, one retry that worked
    expect(second.recordsApplied).toBe(2);
    expect(fetched).toEqual([uuid(3), uuid(7)]);
    expect(second.store.records.get(keyOf(3))?.fields.code).toBe('YRN-UPDATED');
    expect(second.store.records.get(keyOf(3))?.version).toBe(2);
    expect(second.store.records.get(keyOf(7))?.deleted).toBe(true);
    expect(liveRecords(second.store)).toHaveLength(A_RECORDS_COUNT - 1);
    expect(second.cursor).toBe(`${ts(501)}|${uuid(7)}`);

    // Every other record is the very same object as before: nothing else was touched.
    for (let id = 1; id <= A_RECORDS_COUNT; id += 1) {
      if (id === 3 || id === 7) continue;
      expect(second.store.records.get(keyOf(id))).toBe(first.store.records.get(keyOf(id)));
    }

    // 4. Pulling again with no new changes applies nothing and keeps the cursor.
    const third = await pullChanges({
      ...base,
      fetchPage,
      store: second.store,
      cursor: second.cursor,
      pageSize: PAGE_SIZE_COUNT,
    });
    expect(third.status).toBe('complete');
    expect(third.recordsApplied).toBe(0);
    expect(third.cursor).toBe(second.cursor);
  });

  it('company B is not changed by company A pulls', async () => {
    const { fetchPage, base } = setup();
    const b = await pullChanges({
      ...base,
      fetchPage,
      store: createEmptyStore(TENANT_B),
      cursor: null,
    });
    const before = JSON.stringify([...b.store.records.entries()]);
    await pullChanges({ ...base, fetchPage, store: createEmptyStore(TENANT_A), cursor: null });
    expect(JSON.stringify([...b.store.records.entries()])).toBe(before);
    expect(b.store.records.size).toBe(5);
  });
});

describe('scenario: the server keeps failing mid-pull, then the user tries again', () => {
  it('keeps the progress made, and the next pull resumes from the saved cursor', async () => {
    const { fetched, fetchPage, base } = setup();

    // Page 1 works. Page 2 fails on every attempt (4 tries), so the pull gives up.
    let calls = 0;
    const down = async (req: SyncRequest): Promise<unknown> => {
      calls += 1;
      if (calls > 1) throw new SyncFetchError('server');
      return fetchPage(req);
    };
    const failed = await pullChanges({
      ...base,
      fetchPage: down,
      store: createEmptyStore(TENANT_A),
      cursor: null,
      pageSize: PAGE_SIZE_COUNT,
    });
    expect(failed.status).toBe('failed');
    expect(failed.pagesApplied).toBe(1);
    expect(failed.store.records.size).toBe(PAGE_SIZE_COUNT);
    expect(failed.cursor).toBe(`${ts(PAGE_SIZE_COUNT)}|${uuid(PAGE_SIZE_COUNT)}`);

    // The server is back. Resuming from the kept store and cursor finishes the job
    // and does not fetch the first six records again.
    fetched.length = 0;
    const resumed = await pullChanges({
      ...base,
      fetchPage,
      store: failed.store,
      cursor: failed.cursor,
      pageSize: PAGE_SIZE_COUNT,
    });
    expect(resumed.status).toBe('complete');
    expect(resumed.store.records.size).toBe(A_RECORDS_COUNT);
    expect(fetched).toHaveLength(A_RECORDS_COUNT - PAGE_SIZE_COUNT);
    expect(fetched).not.toContain(uuid(1));
  });
});
