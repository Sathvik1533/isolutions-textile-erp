// BASELINE (careless first version, replaced in the fix step). Maps names only, checks nothing.
import type { SyncPage, SyncRecord } from './types';

interface RawRecord {
  tenant_id: string;
  entity: SyncRecord['entity'];
  record_id: string;
  updated_at: string;
  version: number;
  deleted: boolean;
  fields: Record<string, string>;
}

export function parseCursor(value: unknown): string {
  return value as string;
}

export function parsePage(value: unknown, _currentCursor: string | null = null): SyncPage {
  const raw = value as { records: RawRecord[]; next_cursor: string | null; has_more: boolean };
  return {
    records: raw.records.map((r) => ({
      tenantId: r.tenant_id,
      entity: r.entity,
      recordId: r.record_id,
      updatedAt: r.updated_at,
      version: r.version,
      deleted: r.deleted,
      fields: r.fields,
    })),
    nextCursor: raw.next_cursor,
    hasMore: raw.has_more,
  };
}
