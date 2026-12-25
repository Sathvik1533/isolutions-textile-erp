/**
 * Synthetic fixtures for the sync tests. No clock, no randomness, no network.
 * `feedChangesSince` is a small TypeScript port of the TEMP feed's changes_since
 * (services/ai-sync/aisync/synthetic/feed.py at 6b65be8): same order, same cursor, same page rules.
 */
export const TENANT_A = 'tenant-alpha';
export const TENANT_B = 'tenant-beta';

const BASE_TIME_MS = Date.UTC(2026, 0, 1);
const MS_PER_MINUTE = 60_000;

export interface RawRecord {
  tenant_id: unknown;
  entity: unknown;
  record_id: unknown;
  updated_at: unknown;
  version: unknown;
  deleted: unknown;
  fields: unknown;
}

/** The backend's own schema tag, written out here on purpose and not imported from src. */
export const BACKEND_SCHEMA_TAG = 'TEMP-SYNTHETIC-v1';

export interface RawPage {
  schema: string;
  records: RawRecord[];
  next_cursor: string | null;
  has_more: boolean;
}

export function uuid(n: number): string {
  return `00000000-0000-4000-8000-${String(n).padStart(12, '0')}`;
}

/** Minutes after 2026-01-01T00:00Z, formatted with six decimal places like the feed. */
export function ts(minutes: number): string {
  return new Date(BASE_TIME_MS + minutes * MS_PER_MINUTE).toISOString().replace('Z', '000Z');
}

export function rawRecord(overrides: Partial<RawRecord> = {}): RawRecord {
  return {
    tenant_id: TENANT_A,
    entity: 'yarn',
    record_id: uuid(1),
    updated_at: ts(1),
    version: 1,
    deleted: false,
    fields: { code: 'YRN-00001', count: '20s', stock_kg: '10.000' },
    ...overrides,
  };
}

export function cursorOf(record: RawRecord): string {
  return `${String(record.updated_at)}|${String(record.record_id)}`;
}

export function rawPage(records: RawRecord[], hasMore = false): RawPage {
  const last = records[records.length - 1];
  return {
    schema: BACKEND_SCHEMA_TAG,
    records,
    next_cursor: last === undefined ? null : cursorOf(last),
    has_more: hasMore,
  };
}

/** n ascending synthetic yarn records for one tenant, ids start+0..start+n-1. */
export function rawRecords(n: number, tenant = TENANT_A, start = 1): RawRecord[] {
  return Array.from({ length: n }, (_, i) =>
    rawRecord({
      tenant_id: tenant,
      record_id: uuid(start + i),
      updated_at: ts(start + i),
      fields: { code: `YRN-${String(start + i).padStart(5, '0')}`, count: '30s' },
    }),
  );
}

function key(record: RawRecord): string {
  return cursorOf(record);
}

/** Port of changes_since: one tenant, strictly after the cursor, ordered, at most pageSize. */
export function feedChangesSince(
  all: readonly RawRecord[],
  tenantId: string,
  cursor: string | null,
  pageSize: number,
): RawPage {
  const selected = all
    .filter((r) => r.tenant_id === tenantId && (cursor === null || key(r) > cursor))
    .sort((a, b) => (key(a) < key(b) ? -1 : key(a) > key(b) ? 1 : 0));
  const page = selected.slice(0, pageSize);
  const last = page[page.length - 1];
  return {
    schema: BACKEND_SCHEMA_TAG,
    records: page,
    next_cursor: last !== undefined ? cursorOf(last) : cursor,
    has_more: selected.length > pageSize,
  };
}

/** Deep copy so tests cannot share objects with the code under test. */
export function clone<T>(value: T): T {
  return JSON.parse(JSON.stringify(value)) as T;
}
