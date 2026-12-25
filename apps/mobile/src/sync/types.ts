import type { SYNC_ENTITIES } from './constants';

export type SyncEntity = (typeof SYNC_ENTITIES)[number];

/** TEMP-SYNTHETIC-v1 record, camelCase on the phone. Wire names are snake_case. */
export interface SyncRecord {
  readonly tenantId: string;
  readonly entity: SyncEntity;
  readonly recordId: string;
  /** UTC, six decimal places, trailing Z. Fixed width, so text order equals time order. */
  readonly updatedAt: string;
  readonly version: number;
  readonly deleted: boolean;
  readonly fields: Readonly<Record<string, string>>;
}

export interface SyncPage {
  readonly records: readonly SyncRecord[];
  readonly nextCursor: string | null;
  readonly hasMore: boolean;
}

/** In-memory copy for one company. Key is `${entity}|${recordId}`. Removed records stay as tombstones. */
export interface SyncStore {
  readonly tenantId: string;
  readonly records: ReadonlyMap<string, SyncRecord>;
}

/** What the caller keeps between pulls. Keep both, even after a failed pull. */
export interface SyncState {
  readonly store: SyncStore;
  readonly cursor: string | null;
}

export interface SyncRequest {
  readonly tenantId: string;
  readonly cursor: string | null;
  readonly pageSize: number;
}

export interface SyncTimers {
  setTimeout(callback: () => void, ms: number): unknown;
  clearTimeout(handle: unknown): void;
}

export interface PullOptions {
  readonly store: SyncStore;
  readonly cursor: string | null;
  /** Returns the parsed JSON body. Throw SyncFetchError so the client knows if a retry makes sense. */
  readonly fetchPage: (request: SyncRequest, signal: AbortSignal) => Promise<unknown>;
  readonly pageSize?: number;
  readonly signal?: AbortSignal;
  /** Replaceable in tests. Must reject with SyncError('ABORTED') if the signal aborts. */
  readonly delay?: (ms: number, signal?: AbortSignal) => Promise<void>;
  /** Replaceable in tests. Returns a number from 0 up to but not including 1. */
  readonly random?: () => number;
  readonly timers?: SyncTimers;
}

export interface PullResult {
  readonly status: 'complete' | 'failed';
  readonly store: SyncStore;
  readonly cursor: string | null;
  readonly pagesApplied: number;
  readonly recordsApplied: number;
  readonly error?: import('./errors').SyncError;
}
