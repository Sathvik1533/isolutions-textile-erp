import { SyncError, applyPage, createEmptyStore, liveRecords, parsePage } from '../src/sync';
import { SYNC_MAX_STORE_RECORDS_COUNT } from '../src/sync/constants';
import type { SyncPage, SyncRecord, SyncState } from '../src/sync';
import { TENANT_A, TENANT_B, rawPage, rawRecord, rawRecords, ts, uuid } from './syncFixtures';
import type { RawRecord } from './syncFixtures';

const empty = (tenant = TENANT_A): SyncState => ({ store: createEmptyStore(tenant), cursor: null });
const page = (records: RawRecord[], hasMore = false): SyncPage =>
  parsePage(rawPage(records, hasMore), null);
const keyOf = (id: number): string => `yarn|${uuid(id)}`;

/** Full text picture of a state, to prove nothing changed. */
function snapshot(state: SyncState): string {
  return JSON.stringify({
    cursor: state.cursor,
    tenant: state.store.tenantId,
    records: [...state.store.records.entries()],
  });
}

function codeOf(fn: () => unknown): string {
  try {
    fn();
  } catch (error) {
    return error instanceof SyncError ? error.code : `NOT_SYNC_ERROR:${String(error)}`;
  }
  return 'NO_ERROR';
}

const code = (state: SyncState, id = 1): string | undefined =>
  state.store.records.get(keyOf(id))?.fields.code;

/** One record with a visible marker in the code field so tests can tell which version won. */
const rec = (
  minutes: number,
  version: number,
  marker: string,
  extra: Partial<RawRecord> = {},
): RawRecord =>
  rawRecord({
    record_id: uuid(1),
    updated_at: ts(minutes),
    version,
    fields: { code: marker },
    ...extra,
  });

describe('createEmptyStore', () => {
  it('makes an empty store for a valid company id', () => {
    const store = createEmptyStore(TENANT_A);
    expect(store.tenantId).toBe(TENANT_A);
    expect(store.records.size).toBe(0);
  });

  it.each(['', ' ', 'tenant id', '../etc', 'a'.repeat(65), 'tenant\nx', null, undefined, 5])(
    'refuses company id %p',
    (bad) => {
      expect(codeOf(() => createEmptyStore(bad))).toBe('INVALID_OPTIONS');
    },
  );
});

describe('applyPage: basics', () => {
  it('stores every record and moves the cursor to the page cursor', () => {
    const p = page(rawRecords(3));
    const next = applyPage(empty(), p);
    expect(next.store.records.size).toBe(3);
    expect(next.cursor).toBe(p.nextCursor);
  });

  it('an empty page changes nothing and keeps the cursor', () => {
    const start = applyPage(empty(), page(rawRecords(2)));
    const before = snapshot(start);
    const next = applyPage(start, { records: [], nextCursor: start.cursor, hasMore: false });
    expect(snapshot(next)).toBe(before);
  });

  it('never moves the cursor backwards', () => {
    const start = applyPage(empty(), page(rawRecords(5)));
    const older = page([rec(2, 1, 'OLD', { record_id: uuid(9) })]);
    const next = applyPage(start, older);
    expect(next.cursor).toBe(start.cursor);
  });
});

describe('G6: applying the same page twice (idempotent)', () => {
  it('gives the same store and cursor', () => {
    const p = page(rawRecords(5, TENANT_A));
    const once = applyPage(empty(), p);
    const twice = applyPage(once, p);
    expect(snapshot(twice)).toBe(snapshot(once));
  });

  it('holds when the page contains a deletion', () => {
    const p = page([
      rec(1, 1, 'A', { record_id: uuid(1) }),
      rec(2, 2, 'B', { record_id: uuid(2), deleted: true }),
    ]);
    const once = applyPage(empty(), p);
    expect(snapshot(applyPage(once, p))).toBe(snapshot(once));
    expect(liveRecords(once.store)).toHaveLength(1);
  });
});

describe('G3: older versions do not replace newer ones', () => {
  it('an older updated_at does not replace a newer one, even with a higher version', () => {
    const s1 = applyPage(empty(), page([rec(10, 1, 'NEW')]));
    const s2 = applyPage(s1, page([rec(5, 9, 'OLD')]));
    expect(code(s2)).toBe('NEW');
  });

  it('the same updated_at with a higher version replaces', () => {
    const s1 = applyPage(empty(), page([rec(10, 1, 'V1')]));
    const s2 = applyPage(s1, page([rec(10, 2, 'V2')]));
    expect(code(s2)).toBe('V2');
  });

  it('the same updated_at with a lower version does not replace', () => {
    const s1 = applyPage(empty(), page([rec(10, 3, 'V3')]));
    const s2 = applyPage(s1, page([rec(10, 2, 'V2')]));
    expect(code(s2)).toBe('V3');
  });

  it('a newer updated_at replaces even when its version is lower', () => {
    const s1 = applyPage(empty(), page([rec(5, 5, 'T5')]));
    const s2 = applyPage(s1, page([rec(6, 1, 'T6')]));
    expect(code(s2)).toBe('T6');
  });
});

describe('G4: deletions', () => {
  it('a deletion marks the record removed and keeps it as a tombstone', () => {
    const s1 = applyPage(empty(), page([rec(1, 1, 'A')]));
    const s2 = applyPage(s1, page([rec(5, 2, 'A', { deleted: true })]));
    expect(s2.store.records.get(keyOf(1))?.deleted).toBe(true);
    expect(liveRecords(s2.store)).toHaveLength(0);
  });

  it('an older live version arriving later cannot bring a deleted record back', () => {
    const s1 = applyPage(empty(), page([rec(5, 2, 'A', { deleted: true })]));
    const s2 = applyPage(s1, page([rec(3, 1, 'LIVE')]));
    expect(s2.store.records.get(keyOf(1))?.deleted).toBe(true);
    expect(liveRecords(s2.store)).toHaveLength(0);
  });

  it('the same time with a lower version cannot bring a deleted record back', () => {
    const s1 = applyPage(empty(), page([rec(5, 2, 'A', { deleted: true })]));
    const s2 = applyPage(s1, page([rec(5, 1, 'LIVE')]));
    expect(liveRecords(s2.store)).toHaveLength(0);
  });

  it('a genuinely newer live version does bring it back', () => {
    const s1 = applyPage(empty(), page([rec(5, 2, 'A', { deleted: true })]));
    const s2 = applyPage(s1, page([rec(8, 3, 'BACK')]));
    expect(code(s2)).toBe('BACK');
    expect(liveRecords(s2.store)).toHaveLength(1);
  });

  it('a deletion for a record never seen is kept, so an older version cannot revive it later', () => {
    const s1 = applyPage(empty(), page([rec(9, 4, 'A', { deleted: true })]));
    const s2 = applyPage(s1, page([rec(2, 1, 'LIVE')]));
    expect(liveRecords(s2.store)).toHaveLength(0);
  });
});

describe('G5: one company never changes another company store', () => {
  it('a record from another company refuses the page and changes nothing', () => {
    const start = applyPage(empty(TENANT_A), page(rawRecords(2, TENANT_A)));
    const before = snapshot(start);
    const foreign = page(rawRecords(1, TENANT_B, 50));
    expect(codeOf(() => applyPage(start, foreign))).toBe('TENANT_MISMATCH');
    expect(snapshot(start)).toBe(before);
  });

  it('applying a page to company A never touches company B', () => {
    const a = empty(TENANT_A);
    const b = applyPage(empty(TENANT_B), page(rawRecords(2, TENANT_B)));
    const bBefore = snapshot(b);
    applyPage(a, page(rawRecords(3, TENANT_A, 10)));
    expect(snapshot(b)).toBe(bBefore);
  });
});

describe('G1 and G2: a failing record means nothing is applied and the cursor stays', () => {
  it('a foreign record at the end leaves the earlier records unapplied and the cursor unmoved', () => {
    const start = applyPage(empty(), page(rawRecords(2, TENANT_A)));
    const before = snapshot(start);
    const mixed = page([...rawRecords(2, TENANT_A, 10), ...rawRecords(1, TENANT_B, 20)]);
    expect(codeOf(() => applyPage(start, mixed))).toBe('TENANT_MISMATCH');
    expect(snapshot(start)).toBe(before);
    expect(start.store.records.size).toBe(2);
  });

  it('a conflict on the last record leaves everything before it unapplied', () => {
    const start = applyPage(empty(), page([rec(10, 2, 'ORIGINAL')]));
    const before = snapshot(start);
    const bad = page([
      rec(9, 1, 'FRESH', { record_id: uuid(2) }), // fine on its own
      rec(10, 2, 'DIFFERENT'), // same updated_at and version as stored, different content
    ]);
    expect(codeOf(() => applyPage(start, bad))).toBe('CONFLICT');
    expect(snapshot(start)).toBe(before);
    expect(start.store.records.has(keyOf(2))).toBe(false);
  });
});

describe('G17: inputs are not changed', () => {
  it('leaves the caller store and page untouched', () => {
    const start = empty();
    const p = page(rawRecords(3));
    const pageBefore = JSON.stringify(p);
    const next = applyPage(start, p);
    expect(start.store.records.size).toBe(0);
    expect(start.cursor).toBeNull();
    expect(JSON.stringify(p)).toBe(pageBefore);
    expect(next.store).not.toBe(start.store);
    expect(next.store.records).not.toBe(start.store.records);
  });

  it('works when the page and its records are frozen', () => {
    const p = page(rawRecords(2));
    Object.freeze(p.records);
    p.records.forEach((r) => Object.freeze(r));
    Object.freeze(p);
    expect(applyPage(empty(), p).store.records.size).toBe(2);
  });
});

describe('G16: the store has a size limit', () => {
  function fullStore(count: number): SyncState {
    const records = new Map<string, SyncRecord>();
    for (let i = 1; i <= count; i += 1) {
      records.set(keyOf(i), {
        tenantId: TENANT_A,
        entity: 'yarn',
        recordId: uuid(i),
        updatedAt: ts(1),
        version: 1,
        deleted: false,
        fields: {},
      });
    }
    return { store: { tenantId: TENANT_A, records }, cursor: null };
  }

  it('refuses a page that would pass the limit and changes nothing', () => {
    const start = fullStore(SYNC_MAX_STORE_RECORDS_COUNT - 1);
    const two = page(rawRecords(2, TENANT_A, SYNC_MAX_STORE_RECORDS_COUNT + 10));
    expect(codeOf(() => applyPage(start, two))).toBe('STORE_FULL');
    expect(start.store.records.size).toBe(SYNC_MAX_STORE_RECORDS_COUNT - 1);
  });

  it('accepts a page that lands exactly on the limit', () => {
    const start = fullStore(SYNC_MAX_STORE_RECORDS_COUNT - 1);
    const one = page(rawRecords(1, TENANT_A, SYNC_MAX_STORE_RECORDS_COUNT + 10));
    expect(applyPage(start, one).store.records.size).toBe(SYNC_MAX_STORE_RECORDS_COUNT);
  });

  it('still lets a full store update records it already holds', () => {
    const start = fullStore(SYNC_MAX_STORE_RECORDS_COUNT);
    const update = page([rec(50, 2, 'UPDATED')]);
    expect(code(applyPage(start, update))).toBe('UPDATED');
  });
});

describe('G18: same time and version with different content', () => {
  it('refuses the page', () => {
    const s1 = applyPage(empty(), page([rec(10, 2, 'ONE')]));
    expect(codeOf(() => applyPage(s1, page([rec(10, 2, 'TWO')])))).toBe('CONFLICT');
  });

  it('refuses when only the deleted flag differs', () => {
    const s1 = applyPage(empty(), page([rec(10, 2, 'ONE')]));
    expect(codeOf(() => applyPage(s1, page([rec(10, 2, 'ONE', { deleted: true })])))).toBe(
      'CONFLICT',
    );
  });

  it('does nothing when the content is identical', () => {
    const s1 = applyPage(empty(), page([rec(10, 2, 'ONE')]));
    const s2 = applyPage(s1, page([rec(10, 2, 'ONE')]));
    expect(snapshot(s2)).toBe(snapshot(s1));
  });
});
