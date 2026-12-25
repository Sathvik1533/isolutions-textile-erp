/**
 * Sync client constants. Record shape is TEMP-SYNTHETIC-v1 (not an approved contract, D7 open).
 * Every limit carries its unit in the name.
 */
export const SYNC_SCHEMA_TAG = 'TEMP-SYNTHETIC-v1';

export const SYNC_ENTITIES = ['yarn', 'fabric', 'roll'] as const;

// SHORTCUT: all limits below are provisional, upgrade when paging is measured (NFR N03) and D7 is approved.
export const SYNC_MAX_PAGE_RECORDS_COUNT = 500;
export const SYNC_DEFAULT_PAGE_SIZE_COUNT = 50;
export const SYNC_MAX_PAGES_PER_PULL_COUNT = 1_000;
export const SYNC_MAX_STORE_RECORDS_COUNT = 30_000;
export const SYNC_MAX_FIELDS_COUNT = 32;
export const SYNC_MAX_FIELD_NAME_LENGTH_CHARS = 64;
export const SYNC_MAX_FIELD_VALUE_LENGTH_CHARS = 256;
export const SYNC_MAX_TENANT_ID_LENGTH_CHARS = 64;
export const SYNC_MAX_CURSOR_LENGTH_CHARS = 128;

export const SYNC_FETCH_TIMEOUT_MS = 15_000;
export const SYNC_RETRY_MAX_RETRIES_COUNT = 3;
export const SYNC_RETRY_BASE_DELAY_MS = 250;
export const SYNC_RETRY_MAX_DELAY_MS = 5_000;
/** Extra random wait, as a fraction of the base wait for that attempt. 0 means no jitter. */
export const SYNC_RETRY_JITTER_FRACTION = 0.25;

/** C0 controls, DEL, C1 controls, and the Unicode line and paragraph separators. */
export const SYNC_CONTROL_CHARS_PATTERN = /[\u0000-\u001f\u007f-\u009f\u2028\u2029]/;
export const SYNC_TENANT_ID_PATTERN = /^[A-Za-z0-9][A-Za-z0-9_-]{0,63}$/;
export const SYNC_UUID_PATTERN = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/;
export const SYNC_TIMESTAMP_PATTERN = /^(\d{4})-(\d{2})-(\d{2})T(\d{2}):(\d{2}):(\d{2})\.(\d{6})Z$/;
export const SYNC_CURSOR_PATTERN =
  /^(\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}\.\d{6}Z)\|([0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12})$/;
export const SYNC_FIELD_NAME_PATTERN = /^[a-z][a-z0-9_]{0,63}$/;
