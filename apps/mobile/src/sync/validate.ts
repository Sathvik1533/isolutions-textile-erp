/**
 * Runtime checks for everything the server sends. TypeScript types are gone when the app runs,
 * so these checks are the only real protection. Any problem refuses the whole page.
 * Wire format: TEMP-SYNTHETIC-v1 (not an approved contract, D7 open).
 */
import {
  SYNC_CONTROL_CHARS_PATTERN,
  SYNC_CURSOR_PATTERN,
  SYNC_ENTITIES,
  SYNC_FIELD_NAME_PATTERN,
  SYNC_MAX_CURSOR_LENGTH_CHARS,
  SYNC_MAX_FIELDS_COUNT,
  SYNC_MAX_FIELD_NAME_LENGTH_CHARS,
  SYNC_MAX_FIELD_VALUE_LENGTH_CHARS,
  SYNC_MAX_PAGE_RECORDS_COUNT,
  SYNC_MAX_TENANT_ID_LENGTH_CHARS,
  SYNC_SCHEMA_TAG,
  SYNC_TENANT_ID_PATTERN,
  SYNC_TIMESTAMP_PATTERN,
  SYNC_UUID_PATTERN,
} from './constants';
import { SyncError } from './errors';
import type { SyncEntity, SyncPage, SyncRecord } from './types';

type Plain = Record<string, unknown>;

/** The four keys the backend sends on every page (http.py handle_changes_with_source). */
const PAGE_KEYS = ['schema', 'records', 'next_cursor', 'has_more'] as const;
/** The page shape before the schema key existed (M-SYNC-CLIENT). Only used to name the problem. */
const OLD_PAGE_KEYS = ['records', 'next_cursor', 'has_more'] as const;
const RECORD_KEYS = [
  'tenant_id',
  'entity',
  'record_id',
  'updated_at',
  'version',
  'deleted',
  'fields',
] as const;

function isPlainObject(value: unknown): value is Plain {
  if (typeof value !== 'object' || value === null || Array.isArray(value)) return false;
  const proto: unknown = Object.getPrototypeOf(value);
  return proto === Object.prototype || proto === null;
}

function hasExactKeys(value: Plain, expected: readonly string[]): boolean {
  const actual = Object.keys(value);
  return (
    actual.length === expected.length &&
    expected.every((key) => Object.prototype.hasOwnProperty.call(value, key))
  );
}

/** True only for a real calendar moment: no 30 February, no month 13, no hour 24. */
function isRealTimestamp(text: string): boolean {
  const match = SYNC_TIMESTAMP_PATTERN.exec(text);
  if (match === null) return false;
  const [year, month, day, hour, minute, second] = match.slice(1, 7).map(Number) as [
    number,
    number,
    number,
    number,
    number,
    number,
  ];
  const date = new Date(0);
  date.setUTCFullYear(year, month - 1, day);
  date.setUTCHours(hour, minute, second, 0);
  return (
    date.getUTCFullYear() === year &&
    date.getUTCMonth() === month - 1 &&
    date.getUTCDate() === day &&
    date.getUTCHours() === hour &&
    date.getUTCMinutes() === minute &&
    date.getUTCSeconds() === second
  );
}

export function parseCursor(value: unknown): string {
  if (typeof value !== 'string' || value.length > SYNC_MAX_CURSOR_LENGTH_CHARS) {
    throw new SyncError('INVALID_CURSOR');
  }
  const match = SYNC_CURSOR_PATTERN.exec(value);
  if (match === null || !isRealTimestamp(match[1] as string)) {
    throw new SyncError('INVALID_CURSOR');
  }
  return value;
}

function parseFields(value: unknown, path: string): Readonly<Record<string, string>> {
  if (!isPlainObject(value)) throw new SyncError('INVALID_RECORD', { path });
  const names = Object.keys(value);
  if (names.length > SYNC_MAX_FIELDS_COUNT) throw new SyncError('INVALID_RECORD', { path });
  // No prototype, so a field called "constructor" is just data.
  const fields: Record<string, string> = Object.create(null) as Record<string, string>;
  for (const name of names) {
    const fieldValue = value[name];
    if (
      name.length > SYNC_MAX_FIELD_NAME_LENGTH_CHARS ||
      !SYNC_FIELD_NAME_PATTERN.test(name) ||
      typeof fieldValue !== 'string' ||
      fieldValue.length > SYNC_MAX_FIELD_VALUE_LENGTH_CHARS ||
      SYNC_CONTROL_CHARS_PATTERN.test(fieldValue)
    ) {
      throw new SyncError('INVALID_RECORD', { path });
    }
    fields[name] = fieldValue;
  }
  return Object.freeze(fields);
}

function parseRecord(raw: unknown, index: number): SyncRecord {
  const path = `records[${index}]`;
  if (!isPlainObject(raw) || !hasExactKeys(raw, RECORD_KEYS)) {
    throw new SyncError('INVALID_RECORD', { path });
  }
  const tenantId = raw.tenant_id;
  const entity = raw.entity;
  const recordId = raw.record_id;
  const updatedAt = raw.updated_at;
  const version = raw.version;
  const deleted = raw.deleted;

  if (
    typeof tenantId !== 'string' ||
    tenantId.length > SYNC_MAX_TENANT_ID_LENGTH_CHARS ||
    !SYNC_TENANT_ID_PATTERN.test(tenantId)
  ) {
    throw new SyncError('INVALID_RECORD', { path: `${path}.tenant_id` });
  }
  if (typeof entity !== 'string' || !(SYNC_ENTITIES as readonly string[]).includes(entity)) {
    throw new SyncError('INVALID_RECORD', { path: `${path}.entity` });
  }
  if (typeof recordId !== 'string' || !SYNC_UUID_PATTERN.test(recordId)) {
    throw new SyncError('INVALID_RECORD', { path: `${path}.record_id` });
  }
  if (typeof updatedAt !== 'string' || !isRealTimestamp(updatedAt)) {
    throw new SyncError('INVALID_RECORD', { path: `${path}.updated_at` });
  }
  if (typeof version !== 'number' || !Number.isSafeInteger(version) || version < 1) {
    throw new SyncError('INVALID_RECORD', { path: `${path}.version` });
  }
  if (typeof deleted !== 'boolean') {
    throw new SyncError('INVALID_RECORD', { path: `${path}.deleted` });
  }
  const fields = parseFields(raw.fields, `${path}.fields`);

  return Object.freeze({
    tenantId,
    entity: entity as SyncEntity,
    recordId,
    updatedAt,
    version,
    deleted,
    fields,
  });
}

const cursorKeyOf = (record: SyncRecord): string => `${record.updatedAt}|${record.recordId}`;

/**
 * Turns a raw server page into a clean page, or throws. Nothing is returned for a bad page,
 * so nothing can be half-applied. `currentCursor` is where the phone stopped last time.
 */
export function parsePage(value: unknown, currentCursor: string | null = null): SyncPage {
  if (!isPlainObject(value)) throw new SyncError('INVALID_PAGE');
  if (!hasExactKeys(value, PAGE_KEYS)) {
    // The three old keys and nothing else: an older server that has no schema key yet.
    // Any other shape, such as an error body, stays a plain bad page.
    if (hasExactKeys(value, OLD_PAGE_KEYS)) throw new SyncError('SCHEMA_MISMATCH');
    throw new SyncError('INVALID_PAGE');
  }
  // Checked before anything else is read: a different schema means the rest cannot be trusted.
  if (value.schema !== SYNC_SCHEMA_TAG) throw new SyncError('SCHEMA_MISMATCH');
  const rawRecords = value.records;
  if (!Array.isArray(rawRecords)) throw new SyncError('INVALID_PAGE');
  if (rawRecords.length > SYNC_MAX_PAGE_RECORDS_COUNT) throw new SyncError('PAGE_TOO_LARGE');
  if (typeof value.has_more !== 'boolean') throw new SyncError('INVALID_PAGE');
  const nextCursor = value.next_cursor === null ? null : parseCursor(value.next_cursor);
  if (currentCursor !== null) parseCursor(currentCursor);

  const records = rawRecords.map((raw: unknown, index: number) => parseRecord(raw, index));
  for (let i = 1; i < records.length; i += 1) {
    if (cursorKeyOf(records[i] as SyncRecord) <= cursorKeyOf(records[i - 1] as SyncRecord)) {
      throw new SyncError('INVALID_PAGE', { path: `records[${i}]` });
    }
  }

  const last = records[records.length - 1];
  if (last === undefined) {
    if (nextCursor !== currentCursor) throw new SyncError('INVALID_PAGE', { path: 'next_cursor' });
  } else {
    if (nextCursor !== cursorKeyOf(last))
      throw new SyncError('INVALID_PAGE', { path: 'next_cursor' });
    if (currentCursor !== null && nextCursor <= currentCursor) {
      throw new SyncError('CURSOR_REGRESSION', { path: 'next_cursor' });
    }
  }

  return Object.freeze({ records: Object.freeze(records), nextCursor, hasMore: value.has_more });
}
