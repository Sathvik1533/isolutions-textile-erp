/**
 * Applies one clean page to an in-memory store. Pure and all-or-nothing: it builds a new store
 * and returns it only if every record was accepted. On any problem it throws, so the caller
 * still holds the old store and the old cursor.
 */
import {
  SYNC_MAX_STORE_RECORDS_COUNT,
  SYNC_MAX_TENANT_ID_LENGTH_CHARS,
  SYNC_TENANT_ID_PATTERN,
} from './constants';
import { SyncError } from './errors';
import type { SyncPage, SyncRecord, SyncState, SyncStore } from './types';

export function createEmptyStore(tenantId: unknown): SyncStore {
  if (
    typeof tenantId !== 'string' ||
    tenantId.length > SYNC_MAX_TENANT_ID_LENGTH_CHARS ||
    !SYNC_TENANT_ID_PATTERN.test(tenantId)
  ) {
    throw new SyncError('INVALID_OPTIONS');
  }
  return { tenantId, records: new Map<string, SyncRecord>() };
}

const recordKey = (record: SyncRecord): string => `${record.entity}|${record.recordId}`;

/** Positive: `a` is newer. Newer time wins; at the same time the higher version wins. */
function compareVersions(a: SyncRecord, b: SyncRecord): number {
  if (a.updatedAt !== b.updatedAt) return a.updatedAt > b.updatedAt ? 1 : -1;
  return a.version - b.version;
}

function sameContent(a: SyncRecord, b: SyncRecord): boolean {
  if (a.deleted !== b.deleted) return false;
  const aNames = Object.keys(a.fields);
  if (aNames.length !== Object.keys(b.fields).length) return false;
  return aNames.every((name) => a.fields[name] === b.fields[name]);
}

export function applyPage(state: SyncState, page: SyncPage): SyncState {
  const next = new Map(state.store.records);
  for (const record of page.records) {
    if (record.tenantId !== state.store.tenantId) throw new SyncError('TENANT_MISMATCH');
    const key = recordKey(record);
    const existing = next.get(key);
    if (existing === undefined) {
      next.set(key, record);
      continue;
    }
    const order = compareVersions(record, existing);
    if (order > 0) {
      next.set(key, record);
    } else if (order === 0 && !sameContent(record, existing)) {
      throw new SyncError('CONFLICT');
    }
    // order < 0, or an exact repeat: ignore. A removed record stays removed until a newer version.
  }
  if (next.size > SYNC_MAX_STORE_RECORDS_COUNT) throw new SyncError('STORE_FULL');

  // The cursor only ever moves forward, and only here, after every record was accepted.
  const moves =
    page.nextCursor !== null && (state.cursor === null || page.nextCursor > state.cursor);
  return {
    // SHORTCUT: copy on write per page costs O(records), fine up to the store limit; upgrade when the storage decision (G-D13) is made.
    store: { tenantId: state.store.tenantId, records: next },
    cursor: moves ? page.nextCursor : state.cursor,
  };
}

/** Records the app should show: removed records (tombstones) are skipped. */
export function liveRecords(store: SyncStore): SyncRecord[] {
  return [...store.records.values()].filter((record) => !record.deleted);
}
