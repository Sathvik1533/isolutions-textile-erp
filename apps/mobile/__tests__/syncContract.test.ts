/**
 * Contract tests: the mobile sync client against the backend's own bytes.
 * The golden page is a byte-for-byte copy of
 * services/ai-sync/tests/fixtures/golden_changes.json at backend commit 85a8102.
 * Format: TEMP-SYNTHETIC-v1 (synthetic data, not an approved contract, D7 open).
 */
import { createHash } from 'crypto';
import { readFileSync } from 'fs';
import { join } from 'path';
import {
  SyncError,
  applyPage,
  createEmptyStore,
  liveRecords,
  parsePage,
  pullChanges,
} from '../src/sync';
import type { SyncRecord, SyncRequest } from '../src/sync';

// Source: backend commit 85a8102. The SHA-256 below is the real check; a commit id compared with
// itself would prove nothing.
const GOLDEN_SHA256 = 'e19406bb097af1eac9ddeb4af2b2e13c858bb70b7c760aaaeedcc107027da59d';
const GOLDEN_TENANT = 'tenant-alpha';
const GOLDEN_RECORD_COUNT = 10;
const DELETED_INDEX = 9;

const goldenBytes = readFileSync(join(__dirname, 'fixtures', 'golden_changes.json'));
const goldenText = goldenBytes.toString('utf8');

type Wire = Record<string, unknown>;
interface GoldenBody extends Wire {
  schema: unknown;
  records: Wire[];
  next_cursor: unknown;
  has_more: unknown;
}

/** A fresh copy every call, so one test can never change another test's input. */
const golden = (): GoldenBody => JSON.parse(goldenText) as GoldenBody;

/** The seven keys the backend puts on every record (http.py record_to_json), and where they land. */
const RECORD_KEY_MAP: readonly (readonly [string, keyof SyncRecord])[] = [
  ['record_id', 'recordId'],
  ['tenant_id', 'tenantId'],
  ['entity', 'entity'],
  ['updated_at', 'updatedAt'],
  ['version', 'version'],
  ['deleted', 'deleted'],
  ['fields', 'fields'],
];
const RECORD_KEYS = RECORD_KEY_MAP.map(([wire]) => wire);

function codeOf(fn: () => unknown): string {
  try {
    fn();
  } catch (error) {
    return error instanceof SyncError ? error.code : `NOT_SYNC_ERROR:${String(error)}`;
  }
  return 'NO_ERROR';
}

const parse = (body: unknown, cursor: string | null = null): ReturnType<typeof parsePage> =>
  parsePage(body, cursor);

/** Change one record of a fresh golden body. */
function withRecord(index: number, change: (record: Wire) => void): GoldenBody {
  const body = golden();
  change(body.records[index] as Wire);
  return body;
}

describe('fixture: the golden copy is the backend file, unedited', () => {
  it('matches the recorded SHA-256 (source commit 85a8102)', () => {
    const actual = createHash('sha256').update(goldenBytes).digest('hex');
    expect(actual).toBe(GOLDEN_SHA256);
  });

  it('has the shape these tests rely on: 10 records, one deleted, a non-null cursor', () => {
    const body = golden();
    expect(body.records).toHaveLength(GOLDEN_RECORD_COUNT);
    expect(body.records.filter((r) => r.deleted === true)).toHaveLength(1);
    expect(body.records[DELETED_INDEX]?.deleted).toBe(true);
    expect(typeof body.next_cursor).toBe('string');
    expect(body.has_more).toBe(true);
  });
});

describe('golden page is accepted exactly as the backend sends it', () => {
  it('parses without any change', () => {
    const page = parse(JSON.parse(goldenText));
    expect(page.records).toHaveLength(GOLDEN_RECORD_COUNT);
    expect(page.hasMore).toBe(true);
    expect(page.nextCursor).toBe(golden().next_cursor);
  });

  it('completes a pull when the server returns it', async () => {
    const body = golden();
    const requests: SyncRequest[] = [];
    const fetchPage = jest.fn(async (request: SyncRequest): Promise<unknown> => {
      requests.push(request);
      if (request.cursor === null) return golden();
      // the backend's empty page: same schema, no records, the cursor repeated
      return { schema: body.schema, records: [], next_cursor: request.cursor, has_more: false };
    });
    const result = await pullChanges({
      store: createEmptyStore(GOLDEN_TENANT),
      cursor: null,
      fetchPage,
      delay: async () => undefined,
      random: () => 0,
    });
    expect(result.status).toBe('complete');
    expect(result.recordsApplied).toBe(GOLDEN_RECORD_COUNT);
    expect(result.store.records.size).toBe(GOLDEN_RECORD_COUNT);
    expect(result.cursor).toBe(body.next_cursor);
    expect(requests.map((r) => r.cursor)).toEqual([null, body.next_cursor]);
  });
});

describe('no field dropped: every field the backend sends is read', () => {
  it('the golden records carry exactly the seven keys this test knows', () => {
    for (const record of golden().records) {
      expect(Object.keys(record).sort()).toEqual([...RECORD_KEYS].sort());
    }
  });

  it('the golden page carries exactly the four page keys', () => {
    expect(Object.keys(golden()).sort()).toEqual(['has_more', 'next_cursor', 'records', 'schema']);
  });

  it.each(RECORD_KEY_MAP)('record key %s reaches the parsed record as %s', (wire, mobile) => {
    const body = golden();
    const page = parse(body);
    body.records.forEach((record, index) => {
      expect(page.records[index]?.[mobile]).toEqual(record[wire]);
    });
  });

  it('every entry inside fields keeps its name and its text value', () => {
    const body = golden();
    const page = parse(body);
    body.records.forEach((record, index) => {
      const wireFields = record.fields as Record<string, string>;
      const parsedFields = page.records[index]?.fields ?? {};
      expect(Object.keys(parsedFields).sort()).toEqual(Object.keys(wireFields).sort());
      for (const [name, value] of Object.entries(wireFields)) {
        expect(parsedFields[name]).toBe(value);
      }
    });
  });

  it('the page level values are read: record count, next_cursor and has_more', () => {
    const body = golden();
    const page = parse(body);
    expect(page.records).toHaveLength(body.records.length);
    expect(page.nextCursor).toBe(body.next_cursor);
    expect(page.hasMore).toBe(body.has_more);
  });

  it('the schema key is read: changing it gives a schema mismatch', () => {
    const body = golden();
    body.schema = 'TEMP-SYNTHETIC-v2';
    expect(codeOf(() => parse(body))).toBe('SCHEMA_MISMATCH');
  });

  it('record order is kept as the backend sent it', () => {
    const body = golden();
    const page = parse(body);
    expect(page.records.map((r) => r.recordId)).toEqual(body.records.map((r) => r.record_id));
  });
});

describe('a required record field removed refuses the whole page', () => {
  it.each(RECORD_KEYS)('%s removed', (key) => {
    const body = withRecord(4, (record) => {
      delete record[key];
    });
    expect(codeOf(() => parse(body))).toBe('INVALID_RECORD');
  });
});

describe('a required record field altered refuses the whole page', () => {
  const ALTERED: readonly (readonly [string, unknown])[] = [
    ['record_id', 'not-a-uuid'],
    ['tenant_id', 'tenant alpha'],
    ['entity', 'widget'],
    ['updated_at', '2026-02-30T04:36:00.000000Z'],
    ['version', '1'],
    ['deleted', 'true'],
    ['fields', ['code', 'YRN-00003']],
  ];

  it.each(ALTERED)('%s altered', (key, value) => {
    const body = withRecord(4, (record) => {
      record[key] = value;
    });
    expect(codeOf(() => parse(body))).toBe('INVALID_RECORD');
  });

  it('a record updated_at in another format is refused', () => {
    for (const bad of ['2026-01-10T19:46:00Z', '2026-01-10T19:46:00.000000+00:00', '2026-01-10']) {
      const body = withRecord(4, (record) => {
        record.updated_at = bad;
      });
      expect(codeOf(() => parse(body))).toBe('INVALID_RECORD');
    }
  });
});

describe('schema tag', () => {
  it('a different version is refused as a schema mismatch', () => {
    const body = golden();
    body.schema = 'TEMP-SYNTHETIC-v2';
    expect(codeOf(() => parse(body))).toBe('SCHEMA_MISMATCH');
  });

  it.each([
    ['empty', ''],
    ['lower case', 'temp-synthetic-v1'],
    ['trailing space', 'TEMP-SYNTHETIC-v1 '],
  ])('%s text is refused as a schema mismatch', (_name, value) => {
    const body = golden();
    body.schema = value;
    expect(codeOf(() => parse(body))).toBe('SCHEMA_MISMATCH');
  });

  // A schema that is not text describes a broken server, not a newer one, so "update the app"
  // would be the wrong advice.
  it.each([
    ['a number', 5],
    ['null', null],
    ['a list', ['TEMP-SYNTHETIC-v1']],
    ['an object', {}],
  ])('a schema that is %s is a bad page, not a mismatch', (_name, value) => {
    const body = golden();
    body.schema = value;
    expect(codeOf(() => parse(body))).toBe('INVALID_PAGE');
  });

  // The schema is read before the other keys, so a newer format that also changes the page
  // envelope still gets the "update the app" message.
  it.each([
    ['adds a page key', (b: GoldenBody) => void (b.server_time = 'x')],
    ['renames has_more', (b: GoldenBody) => void ((b.more = b.has_more), delete b.has_more)],
    ['drops records', (b: GoldenBody) => void delete (b as Partial<GoldenBody>).records],
    ['drops next_cursor', (b: GoldenBody) => void delete (b as Partial<GoldenBody>).next_cursor],
  ])('a version 2 page that %s is a schema mismatch', (_name, change) => {
    const body = golden();
    body.schema = 'TEMP-SYNTHETIC-v2';
    change(body);
    expect(codeOf(() => parse(body))).toBe('SCHEMA_MISMATCH');
  });

  it('a page with the right schema but a changed envelope is still a bad page', () => {
    const body = golden();
    body.server_time = 'x';
    expect(codeOf(() => parse(body))).toBe('INVALID_PAGE');
  });

  it('a page with the three old keys and no schema key is a bad page', () => {
    const body = golden();
    delete body.schema;
    expect(codeOf(() => parse(body))).toBe('INVALID_PAGE');
  });

  it('a page with no schema key and an unknown key is a bad page, not a mismatch', () => {
    const body = golden();
    delete body.schema;
    body.surprise = 1;
    expect(codeOf(() => parse(body))).toBe('INVALID_PAGE');
  });

  it('a page with no schema key and a missing page key is a bad page', () => {
    const body = golden();
    delete body.schema;
    delete body.has_more;
    expect(codeOf(() => parse(body))).toBe('INVALID_PAGE');
  });

  it('a pull on a page with no schema key stops as a bad page after one request', async () => {
    const body = golden();
    delete body.schema;
    const fetchPage = jest.fn(async (_request: SyncRequest): Promise<unknown> => body);
    const result = await pullChanges({
      store: createEmptyStore(GOLDEN_TENANT),
      cursor: null,
      fetchPage,
      delay: async () => undefined,
      random: () => 0,
    });
    expect(result.error?.code).toBe('INVALID_PAGE');
    expect(fetchPage).toHaveBeenCalledTimes(1);
    expect(result.store.records.size).toBe(0);
  });

  it('a pull keeps page one and its cursor when page two has a different schema', async () => {
    const pageOne = golden();
    const pageTwo = { ...golden(), schema: 'TEMP-SYNTHETIC-v2', records: [], has_more: false };
    const delays: number[] = [];
    const fetchPage = jest.fn(async (request: SyncRequest): Promise<unknown> =>
      request.cursor === null ? pageOne : pageTwo,
    );
    const result = await pullChanges({
      store: createEmptyStore(GOLDEN_TENANT),
      cursor: null,
      fetchPage,
      delay: async (ms) => {
        delays.push(ms);
      },
      random: () => 0,
    });
    expect(result.status).toBe('failed');
    expect(result.error?.code).toBe('SCHEMA_MISMATCH');
    expect(fetchPage).toHaveBeenCalledTimes(2);
    expect(delays).toEqual([]);
    // Page one was applied for real and stays applied, with the cursor that goes with it.
    expect(result.pagesApplied).toBe(1);
    expect(result.recordsApplied).toBe(GOLDEN_RECORD_COUNT);
    expect(result.store.records.size).toBe(GOLDEN_RECORD_COUNT);
    expect(result.cursor).toBe(pageOne.next_cursor);
    // So the message must not claim that nothing at all was changed.
    expect(result.error?.message).not.toMatch(/nothing was changed/i);
    expect(result.error?.message).toMatch(/this page was not applied/i);
  });

  it('a pull stops on a schema mismatch, makes one request, and changes nothing', async () => {
    const body = golden();
    body.schema = 'TEMP-SYNTHETIC-v2';
    const fetchPage = jest.fn(async (_request: SyncRequest): Promise<unknown> => body);
    const delays: number[] = [];
    const result = await pullChanges({
      store: createEmptyStore(GOLDEN_TENANT),
      cursor: null,
      fetchPage,
      delay: async (ms) => {
        delays.push(ms);
      },
      random: () => 0,
    });
    expect(result.status).toBe('failed');
    expect(result.error?.code).toBe('SCHEMA_MISMATCH');
    expect(fetchPage).toHaveBeenCalledTimes(1);
    expect(delays).toEqual([]);
    expect(result.cursor).toBeNull();
    expect(result.store.records.size).toBe(0);
  });
});

describe('cursor format', () => {
  const cursor = (): string => golden().next_cursor as string;
  const [stamp, id] = cursor().split('|') as [string, string];

  it.each([
    ['wrong separator', `${stamp} ${id}`],
    ['upper case id', `${stamp}|${id.toUpperCase()}`],
    ['no microseconds', `${stamp.replace('.000000', '')}|${id}`],
    ['impossible date', `2026-02-30T21:26:00.000000Z|${id}`],
    ['trailing text', `${stamp}|${id}x`],
    ['trailing line break', `${stamp}|${id}\n`],
    ['an offset instead of Z', `${stamp.replace('Z', '+00:00')}|${id}`],
  ])('%s is refused', (_name, bad) => {
    const body = golden();
    body.next_cursor = bad;
    expect(codeOf(() => parse(body))).toBe('INVALID_CURSOR');
  });

  it('a well-formed cursor that is not the last record cursor is refused', () => {
    const body = golden();
    const first = body.records[0] as Wire;
    body.next_cursor = `${String(first.updated_at)}|${String(first.record_id)}`;
    expect(codeOf(() => parse(body))).toBe('INVALID_PAGE');
  });

  it('a null cursor on a page that has records is refused', () => {
    const body = golden();
    body.next_cursor = null;
    expect(codeOf(() => parse(body))).toBe('INVALID_PAGE');
  });
});

describe('unknown fields', () => {
  it('an extra key on the page is refused', () => {
    const body = golden();
    body.surprise = 1;
    expect(codeOf(() => parse(body))).toBe('INVALID_PAGE');
  });

  it('an extra key on a record is refused', () => {
    const body = withRecord(2, (record) => {
      record.surprise = 1;
    });
    expect(codeOf(() => parse(body))).toBe('INVALID_RECORD');
  });

  it('a new name inside fields is data by design and is kept (fields is a free map)', () => {
    const body = withRecord(2, (record) => {
      (record.fields as Record<string, string>).note = 'extra text';
    });
    const page = parse(body);
    expect(page.records[2]?.fields.note).toBe('extra text');
    expect(page.records[2]?.fields.code).toBe('ROL-00002');
  });
});

describe('the deleted record in the golden page', () => {
  const deletedWire = (): Wire => golden().records[DELETED_INDEX] as Wire;
  const deletedKey = (): string => `yarn|${String(deletedWire().record_id)}`;

  it('is removed from a store that held it', () => {
    // An earlier, live copy of the same record, from before the first golden record, so the
    // golden page is exactly what the backend would send after this cursor.
    const earlierStamp = '2025-12-31T00:00:00.000000Z';
    const live = {
      schema: golden().schema,
      records: [{ ...deletedWire(), deleted: false, updated_at: earlierStamp }],
      next_cursor: `${earlierStamp}|${String(deletedWire().record_id)}`,
      has_more: false,
    };
    const first = applyPage({ store: createEmptyStore(GOLDEN_TENANT), cursor: null }, parse(live));
    expect(liveRecords(first.store).map((r) => r.recordId)).toEqual([deletedWire().record_id]);

    const second = applyPage(first, parse(golden(), first.cursor));
    expect(second.store.records.get(deletedKey())?.deleted).toBe(true);
    expect(liveRecords(second.store).map((r) => r.recordId)).not.toContain(deletedWire().record_id);
    expect(liveRecords(second.store)).toHaveLength(GOLDEN_RECORD_COUNT - 1);
  });

  it('arrives as a tombstone on a fresh store and is not listed', () => {
    const state = applyPage(
      { store: createEmptyStore(GOLDEN_TENANT), cursor: null },
      parse(golden()),
    );
    expect(state.store.records.size).toBe(GOLDEN_RECORD_COUNT);
    expect(state.store.records.get(deletedKey())?.deleted).toBe(true);
    expect(liveRecords(state.store)).toHaveLength(GOLDEN_RECORD_COUNT - 1);
  });

  const olderLivePage = (): GoldenBody => {
    const olderStamp = '2026-01-29T20:00:00.000000Z';
    return {
      schema: golden().schema,
      records: [{ ...deletedWire(), deleted: false, updated_at: olderStamp }],
      next_cursor: `${olderStamp}|${String(deletedWire().record_id)}`,
      has_more: false,
    };
  };

  it('is refused at the page check when an older live copy arrives after the saved cursor', () => {
    const state = applyPage(
      { store: createEmptyStore(GOLDEN_TENANT), cursor: null },
      parse(golden()),
    );
    // This is what a real pull does: it passes the saved cursor, so the old page never reaches the store.
    expect(codeOf(() => parse(olderLivePage(), state.cursor))).toBe('CURSOR_REGRESSION');
  });

  it('applyPage alone: an older live copy cannot undo the tombstone (second line of defence)', () => {
    const state = applyPage(
      { store: createEmptyStore(GOLDEN_TENANT), cursor: null },
      parse(golden()),
    );
    const after = applyPage(state, parse(olderLivePage(), null));
    expect(after.store.records.get(deletedKey())?.deleted).toBe(true);
    expect(after.cursor).toBe(state.cursor);
  });
});

describe('the cursor the client saves', () => {
  it('equals the golden next_cursor after applying the page', () => {
    const body = golden();
    const state = applyPage({ store: createEmptyStore(GOLDEN_TENANT), cursor: null }, parse(body));
    expect(state.cursor).toBe(body.next_cursor);
  });

  it('is the cursor of the last record in the page', () => {
    const body = golden();
    const last = body.records[body.records.length - 1] as Wire;
    expect(body.next_cursor).toBe(`${String(last.updated_at)}|${String(last.record_id)}`);
    const state = applyPage({ store: createEmptyStore(GOLDEN_TENANT), cursor: null }, parse(body));
    expect(state.cursor).toBe(`${String(last.updated_at)}|${String(last.record_id)}`);
  });

  // "kept when a later page is refused" is proven in the schema tag group by the two-page pull
  // test (page one golden, page two a different schema), which drives pullChanges for real.
});

describe('a backend error body is never read as data', () => {
  // The 400 body http.py builds with _problem(...).
  const PROBLEM_BODY = {
    type: 'https://errors.isolutions.example/validation-error',
    title: 'Validation error',
    status: 400,
    code: 'VALIDATION_ERROR',
    detail: 'Some details are missing or invalid.',
    request_id: 'req-12345678',
    retryable: false,
  };

  it('is refused as a page', () => {
    expect(codeOf(() => parse(PROBLEM_BODY))).toBe('INVALID_PAGE');
  });

  it('stops a pull without applying anything or retrying', async () => {
    const fetchPage = jest.fn(async (_request: SyncRequest): Promise<unknown> => PROBLEM_BODY);
    const result = await pullChanges({
      store: createEmptyStore(GOLDEN_TENANT),
      cursor: null,
      fetchPage,
      delay: async () => undefined,
      random: () => 0,
    });
    expect(result.status).toBe('failed');
    expect(result.error?.code).toBe('INVALID_PAGE');
    expect(fetchPage).toHaveBeenCalledTimes(1);
    expect(result.store.records.size).toBe(0);
  });
});
