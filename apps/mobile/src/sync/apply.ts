// BASELINE (careless first version, replaced in the fix step). Always overwrites, hard-deletes,
// changes the caller's map in place, never checks the company.
import type { SyncRecord, SyncState, SyncStore } from './types';
import type { SyncPage } from './types';

export function createEmptyStore(tenantId: unknown): SyncStore {
  return { tenantId: tenantId as string, records: new Map<string, SyncRecord>() };
}

export function applyPage(state: SyncState, page: SyncPage): SyncState {
  const records = state.store.records as Map<string, SyncRecord>;
  for (const record of page.records) {
    const key = `${record.entity}|${record.recordId}`;
    if (record.deleted) {
      records.delete(key);
    } else {
      records.set(key, record);
    }
  }
  return { store: state.store, cursor: page.nextCursor };
}

export function liveRecords(store: SyncStore): SyncRecord[] {
  return [...store.records.values()].filter((r) => !r.deleted);
}
