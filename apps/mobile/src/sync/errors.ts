export type SyncErrorCode =
  | 'INVALID_OPTIONS'
  | 'INVALID_PAGE'
  | 'INVALID_RECORD'
  | 'INVALID_CURSOR'
  | 'SCHEMA_MISMATCH'
  | 'PAGE_TOO_LARGE'
  | 'TENANT_MISMATCH'
  | 'CURSOR_REGRESSION'
  | 'STORE_FULL'
  | 'CONFLICT'
  | 'NO_PROGRESS'
  | 'TOO_MANY_PAGES'
  | 'FETCH_FAILED'
  | 'ABORTED'
  | 'INTERNAL';

/** Fixed, user-safe text per code. Never contains record values, ids or field names from the feed. */
const SYNC_ERROR_MESSAGES: Readonly<Record<SyncErrorCode, string>> = {
  INVALID_OPTIONS: 'Sync could not start because its settings were not valid.',
  INVALID_PAGE:
    'The server sent data in a shape this app does not accept. This page was not applied.',
  INVALID_RECORD: 'The server sent a record this app does not accept. This page was not applied.',
  INVALID_CURSOR: 'The server sent a bad position marker. This page was not applied.',
  SCHEMA_MISMATCH:
    'The server uses a data format this version of the app does not know. Update the app and try again. This page was not applied.',
  PAGE_TOO_LARGE: 'The server sent more data at once than allowed. This page was not applied.',
  TENANT_MISMATCH: 'The server sent data for a different company. This page was not applied.',
  CURSOR_REGRESSION: 'The server position went backwards. This page was not applied.',
  STORE_FULL: 'There is more data than this phone is set up to hold. This page was not applied.',
  CONFLICT: 'The server sent two different versions marked as the same. This page was not applied.',
  NO_PROGRESS: 'The server kept saying there was more but sent nothing new. Sync stopped.',
  TOO_MANY_PAGES: 'Sync stopped because it needed more pages than allowed. Try again later.',
  FETCH_FAILED: 'Could not reach the server. Check the connection and try again.',
  ABORTED: 'Sync was cancelled.',
  INTERNAL: 'Sync hit an unexpected problem. This page was not applied.',
};

export class SyncError extends Error {
  readonly code: SyncErrorCode;
  /** Short path like "records[2].updated_at" built only from schema names and indexes. */
  readonly path?: string;
  /** Set when code is FETCH_FAILED: what kind of failure the caller reported. */
  readonly fetchKind?: SyncFetchErrorKind | 'unknown';

  constructor(
    code: SyncErrorCode,
    extra?: { path?: string; fetchKind?: SyncFetchErrorKind | 'unknown' },
  ) {
    super(SYNC_ERROR_MESSAGES[code]);
    this.name = 'SyncError';
    this.code = code;
    this.path = extra?.path;
    this.fetchKind = extra?.fetchKind;
  }
}

export type SyncFetchErrorKind =
  'network' | 'timeout' | 'server' | 'rate_limited' | 'auth' | 'client';

/** The caller's fetch adapter throws this so the sync client knows whether a retry is sensible. */
export class SyncFetchError extends Error {
  readonly kind: SyncFetchErrorKind;
  readonly retryAfterMs?: number;

  constructor(kind: SyncFetchErrorKind, retryAfterMs?: number) {
    super(`sync fetch failed: ${kind}`);
    this.name = 'SyncFetchError';
    this.kind = kind;
    this.retryAfterMs = retryAfterMs;
  }
}

export const SYNC_RETRYABLE_KINDS: readonly SyncFetchErrorKind[] = [
  'network',
  'timeout',
  'server',
  'rate_limited',
];
