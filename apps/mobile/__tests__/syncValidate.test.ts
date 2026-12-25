import { SyncError, parseCursor, parsePage } from '../src/sync';
import {
  SYNC_MAX_FIELDS_COUNT,
  SYNC_MAX_FIELD_NAME_LENGTH_CHARS,
  SYNC_MAX_FIELD_VALUE_LENGTH_CHARS,
  SYNC_MAX_PAGE_RECORDS_COUNT,
} from '../src/sync/constants';
import {
  BACKEND_SCHEMA_TAG,
  cursorOf,
  rawPage,
  rawRecord,
  rawRecords,
  ts,
  uuid,
} from './syncFixtures';
import type { RawPage, RawRecord } from './syncFixtures';

function codeOf(fn: () => unknown): string {
  try {
    fn();
  } catch (error) {
    if (error instanceof SyncError) return error.code;
    return `NOT_SYNC_ERROR:${String(error)}`;
  }
  return 'NO_ERROR';
}

const VALID_CURSOR = `${ts(5)}|${uuid(5)}`;
/** A valid id that contains letters, so upper-casing it really changes it. */
const LETTER_UUID = '0000000a-0000-4000-8000-00000000000b';

describe('parseCursor (G8)', () => {
  it('accepts a valid cursor and returns it unchanged', () => {
    expect(parseCursor(VALID_CURSOR)).toBe(VALID_CURSOR);
  });

  it('accepts a real leap day', () => {
    expect(parseCursor(`2028-02-29T00:00:00.000000Z|${uuid(1)}`)).toContain('2028-02-29');
  });

  it.each([
    ['empty', ''],
    ['words', 'not-a-cursor'],
    ['short timestamp', `2026-01-01T00:00:00Z|${uuid(1)}`],
    ['short uuid', '2026-01-01T00:00:00.000000Z|11111111-2222-4333-8444-55555555555'],
    ['trailing newline', `${VALID_CURSOR}\n`],
    ['injection text', `${VALID_CURSOR}; DROP TABLE x`],
    ['month 99', `9999-99-99T00:00:00.000000Z|${uuid(1)}`],
    ['month 13', `2026-13-01T00:00:00.000000Z|${uuid(1)}`],
    ['30 February', `2026-02-30T00:00:00.000000Z|${uuid(1)}`],
    ['29 February in a non-leap year', `2026-02-29T00:00:00.000000Z|${uuid(1)}`],
    ['hour 24', `2026-01-01T24:00:00.000000Z|${uuid(1)}`],
    ['minute 60', `2026-01-01T00:60:00.000000Z|${uuid(1)}`],
    ['upper case uuid', `${ts(1)}|${LETTER_UUID.toUpperCase()}`],
    ['control char inside', `${ts(1)}|${uuid(1).slice(0, 10)}\u0000${uuid(1).slice(11)}`],
    ['500 characters', 'x'.repeat(500)],
    ['number', 123],
    ['null', null],
    ['undefined', undefined],
    ['object', {}],
    ['list', ['a']],
  ])('refuses %s', (_name, value) => {
    expect(codeOf(() => parseCursor(value))).toBe('INVALID_CURSOR');
  });
});

describe('parsePage: good pages', () => {
  it('turns a valid wire page into a clean page', () => {
    const page = parsePage(rawPage([rawRecord()]), null);
    expect(page.hasMore).toBe(false);
    expect(page.nextCursor).toBe(`${ts(1)}|${uuid(1)}`);
    expect(page.records[0]).toMatchObject({
      tenantId: 'tenant-alpha',
      entity: 'yarn',
      recordId: uuid(1),
      updatedAt: ts(1),
      version: 1,
      deleted: false,
    });
    expect(page.records[0]?.fields).toEqual({
      code: 'YRN-00001',
      count: '20s',
      stock_kg: '10.000',
    });
  });

  it('accepts an empty first page with a null cursor', () => {
    const page = parsePage(
      { schema: BACKEND_SCHEMA_TAG, records: [], next_cursor: null, has_more: false },
      null,
    );
    expect(page.records).toHaveLength(0);
    expect(page.nextCursor).toBeNull();
  });

  it('accepts an empty page that repeats the current cursor', () => {
    const page = parsePage(
      { schema: BACKEND_SCHEMA_TAG, records: [], next_cursor: VALID_CURSOR, has_more: false },
      VALID_CURSOR,
    );
    expect(page.nextCursor).toBe(VALID_CURSOR);
  });

  it('accepts exactly the largest allowed page (G7)', () => {
    const page = parsePage(rawPage(rawRecords(SYNC_MAX_PAGE_RECORDS_COUNT)), null);
    expect(page.records).toHaveLength(SYNC_MAX_PAGE_RECORDS_COUNT);
  });

  it('accepts a value at the longest allowed length and a name at the longest allowed length', () => {
    const fields = {
      ['a'.repeat(SYNC_MAX_FIELD_NAME_LENGTH_CHARS)]: 'v'.repeat(SYNC_MAX_FIELD_VALUE_LENGTH_CHARS),
    };
    expect(codeOf(() => parsePage(rawPage([rawRecord({ fields })]), null))).toBe('NO_ERROR');
  });
});

describe('parsePage: refused pages (G2, G7, G8)', () => {
  it.each([
    ['null', null],
    ['undefined', undefined],
    ['a string', 'page'],
    ['a number', 5],
    ['a list', []],
  ])('refuses a page that is %s', (_name, value) => {
    expect(codeOf(() => parsePage(value, null))).toBe('INVALID_PAGE');
  });

  it('refuses a page missing schema as a schema mismatch (an older server)', () => {
    const page: Record<string, unknown> = { ...rawPage([rawRecord()]) };
    delete page.schema;
    expect(codeOf(() => parsePage(page, null))).toBe('SCHEMA_MISMATCH');
  });

  it.each(['records', 'next_cursor', 'has_more'])('refuses a page missing %s', (missing) => {
    const page: Record<string, unknown> = { ...rawPage([rawRecord()]) };
    delete page[missing];
    expect(codeOf(() => parsePage(page, null))).toBe('INVALID_PAGE');
  });

  it('refuses an unknown extra key on the page', () => {
    expect(codeOf(() => parsePage({ ...rawPage([rawRecord()]), extra: 1 }, null))).toBe(
      'INVALID_PAGE',
    );
  });

  it('refuses records that are not a list', () => {
    const page = { ...rawPage([rawRecord()]), records: 'nope' };
    expect(codeOf(() => parsePage(page, null))).toBe('INVALID_PAGE');
  });

  it('refuses has_more that is not a real boolean', () => {
    for (const bad of ['true', 1, null, undefined]) {
      const page = { ...rawPage([rawRecord()]), has_more: bad };
      expect(codeOf(() => parsePage(page, null))).toBe('INVALID_PAGE');
    }
  });

  it('refuses more records than the page limit, without looking at the records', () => {
    const tooMany = rawRecords(SYNC_MAX_PAGE_RECORDS_COUNT + 1);
    expect(codeOf(() => parsePage(rawPage(tooMany), null))).toBe('PAGE_TOO_LARGE');
  });

  it('refuses a malformed next_cursor', () => {
    const page = { ...rawPage([rawRecord()]), next_cursor: '2026-02-30T00:00:00.000000Z|x' };
    expect(codeOf(() => parsePage(page, null))).toBe('INVALID_CURSOR');
  });

  it('refuses a next_cursor that is not the last record cursor', () => {
    const page = { ...rawPage(rawRecords(3)), next_cursor: `${ts(99)}|${uuid(99)}` };
    expect(codeOf(() => parsePage(page, null))).toBe('INVALID_PAGE');
  });

  it('refuses a non-empty page with a null next_cursor', () => {
    const page = { ...rawPage(rawRecords(2)), next_cursor: null };
    expect(codeOf(() => parsePage(page, null))).toBe('INVALID_PAGE');
  });

  it('refuses a next_cursor older than the current cursor', () => {
    const page = rawPage([rawRecord({ record_id: uuid(2), updated_at: ts(2) })]);
    expect(codeOf(() => parsePage(page, `${ts(50)}|${uuid(50)}`))).toBe('CURSOR_REGRESSION');
  });

  it('refuses an empty page whose cursor differs from the current one', () => {
    const page = {
      schema: BACKEND_SCHEMA_TAG,
      records: [],
      next_cursor: `${ts(9)}|${uuid(9)}`,
      has_more: false,
    };
    expect(codeOf(() => parsePage(page, VALID_CURSOR))).toBe('INVALID_PAGE');
  });

  it('refuses records that are out of order', () => {
    const [first, second] = rawRecords(2);
    const page = rawPage([second as RawRecord, first as RawRecord]);
    expect(codeOf(() => parsePage(page, null))).toBe('INVALID_PAGE');
  });
});

describe('parsePage: refused records (G2, G8, G9, G10)', () => {
  const pageWith = (record: unknown): RawPage =>
    ({
      schema: BACKEND_SCHEMA_TAG,
      records: [record],
      next_cursor: `${ts(1)}|${uuid(1)}`,
      has_more: false,
    }) as RawPage;

  it.each(['tenant_id', 'entity', 'record_id', 'updated_at', 'version', 'deleted', 'fields'])(
    'refuses a record missing %s',
    (missing) => {
      const record: Record<string, unknown> = { ...rawRecord() };
      delete record[missing];
      expect(codeOf(() => parsePage(pageWith(record), null))).toBe('INVALID_RECORD');
    },
  );

  it('refuses an unknown extra key on a record', () => {
    expect(codeOf(() => parsePage(pageWith({ ...rawRecord(), extra: 1 }), null))).toBe(
      'INVALID_RECORD',
    );
  });

  it.each([null, 'record', 5, [], undefined])('refuses a record that is %p', (bad) => {
    expect(codeOf(() => parsePage(pageWith(bad), null))).toBe('INVALID_RECORD');
  });

  it.each([
    ['version as text', { version: '1' }],
    ['version zero', { version: 0 }],
    ['version negative', { version: -1 }],
    ['version fraction', { version: 1.5 }],
    ['version Infinity', { version: Infinity }],
    ['version past safe integer', { version: Number.MAX_SAFE_INTEGER + 1 }],
    ['version boolean', { version: true }],
    ['deleted as text', { deleted: 'false' }],
    ['deleted as number', { deleted: 0 }],
    ['unknown entity', { entity: 'widget' }],
    ['entity wrong type', { entity: 5 }],
    ['record id not a uuid', { record_id: 'abc' }],
    ['record id upper case', { record_id: LETTER_UUID.toUpperCase() }],
    ['tenant id with space', { tenant_id: 'tenant id' }],
    ['tenant id too long', { tenant_id: 'a'.repeat(65) }],
    ['tenant id wrong type', { tenant_id: 5 }],
    ['impossible updated_at', { updated_at: '2026-02-30T00:00:00.000000Z' }],
    ['updated_at without microseconds', { updated_at: '2026-01-01T00:00:00Z' }],
    ['updated_at with offset', { updated_at: '2026-01-01T00:00:00.000000+05:30' }],
    ['updated_at wrong type', { updated_at: 1700000000 }],
    ['fields as list', { fields: [['code', 'x']] }],
    ['fields null', { fields: null }],
    ['field value not text', { fields: { code: 5 } }],
    ['field value null', { fields: { code: null } }],
    [
      'field value too long',
      { fields: { code: 'v'.repeat(SYNC_MAX_FIELD_VALUE_LENGTH_CHARS + 1) } },
    ],
    ['field name upper case', { fields: { Code: 'x' } }],
    ['field name starts with digit', { fields: { '1a': 'x' } }],
    ['field name with space', { fields: { 'a b': 'x' } }],
    [
      'field name too long',
      { fields: { ['a'.repeat(SYNC_MAX_FIELD_NAME_LENGTH_CHARS + 1)]: 'x' } },
    ],
    [
      'too many fields',
      {
        fields: Object.fromEntries(
          Array.from({ length: SYNC_MAX_FIELDS_COUNT + 1 }, (_, i) => [`f${i}`, 'x']),
        ),
      },
    ],
  ])('refuses %s', (_name, override) => {
    expect(codeOf(() => parsePage(pageWith(rawRecord(override as Partial<RawRecord>)), null))).toBe(
      'INVALID_RECORD',
    );
  });

  it('refuses the whole page when only the third record is bad (nothing partial)', () => {
    const records = rawRecords(3);
    records[2] = { ...(records[2] as RawRecord), version: 'x' };
    expect(codeOf(() => parsePage(rawPage(records), null))).toBe('INVALID_RECORD');
  });

  describe('control characters (G9)', () => {
    const BAD_CHARS: readonly [string, string][] = [
      ['line feed', '\n'],
      ['carriage return', '\r'],
      ['tab', '\t'],
      ['null', '\u0000'],
      ['delete', '\u007f'],
      ['next line (C1)', '\u0085'],
      ['line separator', '\u2028'],
      ['paragraph separator', '\u2029'],
    ];

    it.each(BAD_CHARS)('refuses %s in a field value', (_name, ch) => {
      const record = rawRecord({ fields: { code: `YRN${ch}001` } });
      expect(codeOf(() => parsePage(pageWith(record), null))).toBe('INVALID_RECORD');
    });

    it.each(BAD_CHARS)('refuses %s in a field name', (_name, ch) => {
      const record = rawRecord({ fields: { [`code${ch}`]: 'x' } });
      expect(codeOf(() => parsePage(pageWith(record), null))).toBe('INVALID_RECORD');
    });

    it.each(BAD_CHARS)('refuses %s in tenant id, entity, record id and updated_at', (_name, ch) => {
      for (const override of [
        { tenant_id: `tenant${ch}` },
        { entity: `yarn${ch}` },
        { record_id: `${uuid(1)}${ch}` },
        { updated_at: `${ts(1)}${ch}` },
      ]) {
        expect(codeOf(() => parsePage(pageWith(rawRecord(override)), null))).toBe('INVALID_RECORD');
      }
    });

    it.each(BAD_CHARS)('refuses %s in a cursor', (_name, ch) => {
      expect(codeOf(() => parseCursor(`${VALID_CURSOR}${ch}`))).toBe('INVALID_CURSOR');
    });
  });

  describe('field names that could pollute objects (G10)', () => {
    it.each(['__proto__', 'toString', 'hasOwnProperty'])(
      'refuses a field named %s (not a plain lower-case name)',
      (name) => {
        const fields = JSON.parse(`{"${name}": "x"}`) as unknown;
        const record = rawRecord({ fields });
        expect(codeOf(() => parsePage(pageWith(record), null))).toBe('INVALID_RECORD');
        expect(({} as Record<string, unknown>)[name]).not.toBe('x');
      },
    );

    it('keeps a field named constructor as plain data and does not touch Object.prototype', () => {
      const fields = JSON.parse('{"constructor": "x", "code": "c"}') as unknown;
      const page = parsePage(pageWith(rawRecord({ fields })), null);
      expect(page.records[0]?.fields.constructor).toBe('x');
      expect(({} as Record<string, unknown>).constructor).toBe(Object);
      expect(Object.getPrototypeOf(page.records[0]?.fields)).toBeNull();
    });
  });
});

describe('parsePage: cursor key order helper uses real cursors', () => {
  it('cursorOf matches the next_cursor the fixtures build', () => {
    const records = rawRecords(2);
    expect(rawPage(records).next_cursor).toBe(cursorOf(records[1] as RawRecord));
  });
});
