import { contextManager } from '../../context';
import { INLINE_MAX, MAX_GROUP_DIMENSIONS } from '../fixtures';
import { resolveGridFeatures } from '../searchState';
import type {
  ReportManifest,
  ReportResultRow,
  ReportSearchRequest,
  ReportSearchResponse,
  ReportSummaryCard,
  ReportsApiResult,
  SnapshotDrillRequest,
  SnapshotDrillResponse,
  SnapshotGroupItem,
  SnapshotGroupRequest,
  SnapshotGroupResponse,
  SnapshotPageRequest,
  SnapshotPageResponse,
} from '../types';
import { rowMatchesFilters, validateAndResolveFilters } from './manifestMock';
import {
  consumeNextError,
  currentContextTupleKey,
  currentSessionSid,
  getManifestById,
  getPermissionEpoch,
  getSearchSeqMap,
  getSourceRows,
  makeProblemError,
  notFoundError,
  resolveActiveSnapshot,
  storeSnapshot,
  validationError,
} from './state';

const SNAPSHOT_TTL_MS = 3_600_000;
const B64_CHARS = 'ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789-_';
const B64_LOOKUP = (() => {
  const map = new Map<string, number>();
  for (let i = 0; i < B64_CHARS.length; i += 1) {
    map.set(B64_CHARS[i], i);
  }
  return map;
})();

function encodeUtf8Bytes(input: string): Uint8Array {
  if (typeof TextEncoder !== 'undefined') {
    return new TextEncoder().encode(input);
  }
  const encoded = unescape(encodeURIComponent(input));
  const bytes = new Uint8Array(encoded.length);
  for (let i = 0; i < encoded.length; i += 1) {
    bytes[i] = encoded.charCodeAt(i);
  }
  return bytes;
}

function decodeUtf8Bytes(bytes: Uint8Array): string {
  if (typeof TextDecoder !== 'undefined') {
    return new TextDecoder('utf-8', { fatal: true }).decode(bytes);
  }
  let bin = '';
  for (let i = 0; i < bytes.length; i += 1) {
    bin += String.fromCharCode(bytes[i]);
  }
  return decodeURIComponent(escape(bin));
}

function encodeBase64Url(input: string): string {
  const bytes = encodeUtf8Bytes(input);
  let out = '';
  for (let i = 0; i < bytes.length; i += 3) {
    const b0 = bytes[i];
    const hasB1 = i + 1 < bytes.length;
    const hasB2 = i + 2 < bytes.length;
    const b1 = hasB1 ? bytes[i + 1] : 0;
    const b2 = hasB2 ? bytes[i + 2] : 0;

    out += B64_CHARS[b0 >> 2];
    out += B64_CHARS[((b0 & 0x03) << 4) | (b1 >> 4)];
    if (hasB1) {
      out += B64_CHARS[((b1 & 0x0f) << 2) | (b2 >> 6)];
    }
    if (hasB2) {
      out += B64_CHARS[b2 & 0x3f];
    }
  }
  return out;
}

function decodeBase64Url(raw: string): string {
  if (!/^[A-Za-z0-9_-]+$/.test(raw) || raw.length % 4 === 1) {
    throw validationError('invalid group_key');
  }
  const byteLen = Math.floor((raw.length * 3) / 4);
  const bytes = new Uint8Array(byteLen);
  let byteIdx = 0;

  for (let i = 0; i < raw.length; i += 4) {
    const c0 = B64_LOOKUP.get(raw[i])!;
    const c1 = B64_LOOKUP.get(raw[i + 1])!;
    const c2 = i + 2 < raw.length ? B64_LOOKUP.get(raw[i + 2])! : 0;
    const c3 = i + 3 < raw.length ? B64_LOOKUP.get(raw[i + 3])! : 0;

    bytes[byteIdx++] = (c0 << 2) | (c1 >> 4);
    if (i + 2 < raw.length) {
      bytes[byteIdx++] = ((c1 & 0x0f) << 4) | (c2 >> 2);
    }
    if (i + 3 < raw.length) {
      bytes[byteIdx++] = ((c2 & 0x03) << 6) | c3;
    }
  }

  return decodeUtf8Bytes(bytes);
}

function encodeGroupKey(pairs: readonly [string, string][]): string {
  return encodeBase64Url(JSON.stringify(pairs));
}

function decodeGroupKey(
  raw: unknown,
  allowedDimensions: ReadonlySet<string>,
): readonly [string, string][] {
  if (typeof raw !== 'string' || raw.length === 0 || raw.length > 2000) {
    throw validationError('invalid group_key');
  }
  let parsed: unknown;
  try {
    const decoded = decodeBase64Url(raw);
    parsed = JSON.parse(decoded);
  } catch {
    throw validationError('invalid group_key');
  }
  if (!Array.isArray(parsed) || parsed.length < 1 || parsed.length > MAX_GROUP_DIMENSIONS) {
    throw validationError('invalid group_key');
  }
  const seenDims = new Set<string>();
  const pairs: [string, string][] = [];
  for (const item of parsed) {
    if (
      !Array.isArray(item) ||
      item.length !== 2 ||
      typeof item[0] !== 'string' ||
      typeof item[1] !== 'string'
    ) {
      throw validationError('invalid group_key');
    }
    const [dim, val] = item;
    if (!allowedDimensions.has(dim) || seenDims.has(dim)) {
      throw validationError('invalid group_key');
    }
    seenDims.add(dim);
    pairs.push([dim, val]);
  }
  return pairs;
}

function isPlainObject(val: unknown): val is Record<string, unknown> {
  return typeof val === 'object' && val !== null && !Array.isArray(val);
}

function isStrictInt(val: unknown): val is number {
  return typeof val === 'number' && Number.isInteger(val);
}

function validateAllowedPageSize(manifest: ReportManifest, rawPageSize: unknown): number {
  const features = resolveGridFeatures(manifest.grid);
  const allowed = features.page_size ? manifest.grid.page_sizes : [manifest.grid.page_size];
  if (!isStrictInt(rawPageSize) || !allowed.includes(rawPageSize)) {
    throw validationError('invalid page_size');
  }
  return rawPageSize;
}

function parseCentiUnits(raw: string | number | null | undefined): bigint {
  if (raw === null || raw === undefined) {
    return 0n;
  }
  const str = String(raw).trim();
  const match = str.match(/^(-)?(\d+)(?:\.(\d+))?$/);
  if (!match) {
    throw new Error(`Invalid decimal value in fixture: ${str}`);
  }
  const sign = match[1] === '-' ? -1n : 1n;
  const whole = BigInt(match[2]);
  const fracRaw = (match[3] ?? '').padEnd(2, '0').slice(0, 2);
  const frac = BigInt(fracRaw);
  return sign * (whole * 100n + frac);
}

function formatCentiUnits(centi: bigint): string {
  const neg = centi < 0n;
  const abs = neg ? -centi : centi;
  const whole = abs / 100n;
  const frac = (abs % 100n).toString().padStart(2, '0');
  return `${neg ? '-' : ''}${whole.toString()}.${frac}`;
}

function divideHalfUpCenti(total: bigint, count: bigint): bigint {
  if (total >= 0n) {
    return (total * 2n + count) / (2n * count);
  }
  return -((-total * 2n + count) / (2n * count));
}

function computeSummary(
  manifest: ReportManifest,
  rows: readonly ReportResultRow[],
): ReportSummaryCard[] {
  return manifest.summary.map((def) => {
    if (def.op === 'count') {
      return {
        id: def.id,
        label: def.label,
        op: def.op,
        value: rows.length,
      };
    }

    const colId = def.column;
    const colDef = manifest.columns.find((c) => c.id === colId);
    const values = colId
      ? rows.map((r) => r[colId]).filter((v): v is string | number => v !== null && v !== undefined)
      : [];

    if (def.op === 'sum' || def.op === 'avg') {
      let total = 0n;
      for (const v of values) {
        total += parseCentiUnits(v);
      }
      if (def.op === 'sum') {
        return {
          id: def.id,
          label: def.label,
          op: def.op,
          column: colId,
          value: colDef?.type === 'integer' ? (total / 100n).toString() : formatCentiUnits(total),
        };
      }
      if (values.length === 0) {
        return {
          id: def.id,
          label: def.label,
          op: def.op,
          column: colId,
          value: null,
        };
      }
      const avgCenti = divideHalfUpCenti(total, BigInt(values.length));
      return {
        id: def.id,
        label: def.label,
        op: def.op,
        column: colId,
        value: formatCentiUnits(avgCenti),
      };
    }

    if (values.length === 0) {
      return {
        id: def.id,
        label: def.label,
        op: def.op,
        column: colId,
        value: null,
      };
    }

    const isNumericCol = colDef?.type === 'decimal' || colDef?.type === 'integer';
    let best = values[0];
    for (let i = 1; i < values.length; i += 1) {
      const candidate = values[i];
      if (isNumericCol) {
        const cmp = parseCentiUnits(candidate) - parseCentiUnits(best);
        if ((def.op === 'min' && cmp < 0n) || (def.op === 'max' && cmp > 0n)) {
          best = candidate;
        }
      } else {
        const cStr = String(candidate);
        const bStr = String(best);
        if ((def.op === 'min' && cStr < bStr) || (def.op === 'max' && cStr > bStr)) {
          best = candidate;
        }
      }
    }

    return {
      id: def.id,
      label: def.label,
      op: def.op,
      column: colId,
      value: String(best),
    };
  });
}

function projectRowsForManifest(
  manifest: ReportManifest,
  rows: readonly ReportResultRow[],
): ReportResultRow[] {
  const columnIds = manifest.columns.map((c) => c.id);
  return rows.map((row) => {
    const projected: Record<string, string | number | null> = { id: row.id };
    for (const colId of columnIds) {
      projected[colId] = row[colId] ?? null;
    }
    return projected as ReportResultRow;
  });
}

function sortRows(manifest: ReportManifest, rows: readonly ReportResultRow[]): ReportResultRow[] {
  const rules = manifest.grid.default_sort;
  if (rules.length === 0) {
    return [...rows];
  }
  const colTypes = new Map(manifest.columns.map((c) => [c.id, c.type]));
  return [...rows].sort((a, b) => {
    for (const rule of rules) {
      const va = a[rule.column];
      const vb = b[rule.column];
      if (va === vb) {
        continue;
      }
      if (va === null || va === undefined) {
        return rule.direction === 'asc' ? -1 : 1;
      }
      if (vb === null || vb === undefined) {
        return rule.direction === 'asc' ? 1 : -1;
      }
      const cType = colTypes.get(rule.column);
      let cmp = 0;
      if (cType === 'decimal' || cType === 'integer') {
        const diff = parseCentiUnits(va) - parseCentiUnits(vb);
        cmp = diff < 0n ? -1 : diff > 0n ? 1 : 0;
      } else {
        const sa = String(va);
        const sb = String(vb);
        cmp = sa < sb ? -1 : sa > sb ? 1 : 0;
      }
      if (cmp !== 0) {
        return rule.direction === 'asc' ? cmp : -cmp;
      }
    }
    return 0;
  });
}

function liveRowsMap(): Map<string, ReportResultRow> {
  const map = new Map<string, ReportResultRow>();
  for (const row of getSourceRows()) {
    map.set(row.id, row);
  }
  return map;
}

function resolveSnapshotLiveRows(rowIds: readonly string[]): ReportResultRow[] {
  const liveMap = liveRowsMap();
  const rows: ReportResultRow[] = [];
  for (const id of rowIds) {
    const row = liveMap.get(id);
    if (row) {
      rows.push(row);
    }
  }
  return rows;
}

export async function mockSearch(
  reportId: string,
  body: ReportSearchRequest,
): Promise<ReportsApiResult<ReportSearchResponse>> {
  const sid = currentSessionSid();
  consumeNextError('search');
  const manifest = getManifestById(reportId);
  if (!manifest) {
    throw notFoundError(`Report ${reportId} not found`);
  }

  const seq = body.search_seq;
  if (!isStrictInt(seq) || seq < 1) {
    throw validationError('invalid search_seq');
  }

  const pageSize = validateAllowedPageSize(manifest, body.page_size ?? manifest.grid.page_size);
  const resolvedFilters = validateAndResolveFilters(manifest, body.filters, true);

  const seqKey = `${sid}::${reportId}`;
  const seqMap = getSearchSeqMap();
  const prevSeq = seqMap.get(seqKey) ?? 0;
  if (seq <= prevSeq) {
    throw makeProblemError({
      status: 409,
      code: 'SEARCH_SUPERSEDED',
      detail: 'Search sequence superseded',
      retryable: false,
    });
  }
  seqMap.set(seqKey, seq);

  const matchingRows = getSourceRows().filter((row) =>
    rowMatchesFilters(row, manifest, resolvedFilters),
  );
  const sorted = sortRows(manifest, matchingRows);
  const summary = computeSummary(manifest, sorted);
  const pageRows = projectRowsForManifest(manifest, sorted.slice(0, pageSize));

  const nowMs = Date.now();
  const nowIso = new Date(nowMs).toISOString();
  const expiresMs = nowMs + SNAPSHOT_TTL_MS;
  const expiresIso = new Date(expiresMs).toISOString();

  const stored = storeSnapshot(
    {
      sid,
      reportId: manifest.id,
      manifestVersion: manifest.version,
      contextKey: currentContextTupleKey(),
      rowIds: sorted.map((r) => r.id),
      totalRows: sorted.length,
      summary,
      expiresAt: expiresMs,
    },
    seq,
  );

  const selection = contextManager.getSnapshot().selection;

  return {
    data: {
      snapshot_id: stored.snapshotId,
      summary,
      total_rows: sorted.length,
      page_size: pageSize,
      rows: pageRows,
      report_id: manifest.id,
      manifest_version: manifest.version,
      context: {
        company_id: selection?.company ?? 'mock-company-1',
        branch_id: selection?.branch ?? 'mock-branch-1',
        outlet_id: selection?.outlet ?? null,
        financial_year_id: selection?.financial_year ?? 'mock-fy-1',
      },
      filters: resolvedFilters,
      watermark: nowIso,
      expires_at: expiresIso,
    },
    permissionEpoch: getPermissionEpoch(),
  };
}

export async function mockPage(
  snapshotId: string,
  body: SnapshotPageRequest,
): Promise<ReportsApiResult<SnapshotPageResponse>> {
  currentSessionSid();
  consumeNextError('page');
  const { snapshot, manifest } = resolveActiveSnapshot(snapshotId);

  if (!isPlainObject(body)) {
    throw validationError('invalid page request');
  }
  const keys = Object.keys(body);
  const hasPage = 'page' in body;
  const hasAround = 'around' in body;
  if (keys.length !== 2 || !('page_size' in body) || hasPage === hasAround) {
    throw validationError('request must contain page_size and exactly one of page or around');
  }

  const pageSize = validateAllowedPageSize(manifest, body.page_size);
  const pages = Math.max(1, Math.ceil(snapshot.totalRows / pageSize));
  const liveMap = liveRowsMap();

  let page: number;
  let currentId: string | null = null;

  if (hasPage) {
    const rawPage = (body as { page: unknown }).page;
    if (!isStrictInt(rawPage) || rawPage < 1 || rawPage > pages) {
      throw validationError('invalid page');
    }
    page = rawPage;
    currentId = null;
  } else {
    const rawAround = (body as { around: unknown }).around;
    if (typeof rawAround !== 'string') {
      throw validationError('invalid around');
    }
    const targetIdx = snapshot.rowIds.indexOf(rawAround);
    if (targetIdx === -1) {
      throw validationError('around row id not in snapshot');
    }

    for (let i = targetIdx; i < snapshot.rowIds.length; i += 1) {
      const candidate = snapshot.rowIds[i];
      if (liveMap.has(candidate)) {
        currentId = candidate;
        break;
      }
    }
    if (currentId === null) {
      for (let i = targetIdx - 1; i >= 0; i -= 1) {
        const candidate = snapshot.rowIds[i];
        if (liveMap.has(candidate)) {
          currentId = candidate;
          break;
        }
      }
    }

    if (currentId !== null) {
      const resolvedIdx = snapshot.rowIds.indexOf(currentId);
      page = Math.floor(resolvedIdx / pageSize) + 1;
    } else {
      page = 1;
    }
  }

  const start = (page - 1) * pageSize;
  const pageIds = snapshot.rowIds.slice(start, start + pageSize);
  const livePageRows: ReportResultRow[] = [];
  for (const id of pageIds) {
    const row = liveMap.get(id);
    if (row) {
      livePageRows.push(row);
    }
  }

  return {
    data: {
      snapshot_id: snapshot.snapshotId,
      page,
      pages,
      page_size: pageSize,
      total_rows: snapshot.totalRows,
      current_id: currentId,
      summary: snapshot.summary,
      rows: projectRowsForManifest(manifest, livePageRows),
    },
    permissionEpoch: getPermissionEpoch(),
  };
}

export async function mockGroup(
  snapshotId: string,
  body: SnapshotGroupRequest,
): Promise<ReportsApiResult<SnapshotGroupResponse>> {
  currentSessionSid();
  consumeNextError('group');
  const { snapshot, manifest } = resolveActiveSnapshot(snapshotId);

  if (manifest.group_by.length === 0) {
    throw validationError('grouping is not enabled for this report');
  }

  if (!isPlainObject(body)) {
    throw validationError('invalid group request');
  }
  const keys = Object.keys(body);
  if (keys.length !== 3 || !('dimensions' in body) || !('page_size' in body) || !('page' in body)) {
    throw validationError('group request requires exact keys: dimensions, page_size, page');
  }

  if (
    !Array.isArray(body.dimensions) ||
    body.dimensions.length < 1 ||
    body.dimensions.length > MAX_GROUP_DIMENSIONS
  ) {
    throw validationError('dimensions must have 1 to 3 columns');
  }

  const allowedDims = new Set(manifest.group_by);
  const seenDims = new Set<string>();
  const dimensions: string[] = [];
  for (const dim of body.dimensions) {
    if (typeof dim !== 'string' || !allowedDims.has(dim) || seenDims.has(dim)) {
      throw validationError('invalid or duplicate dimension');
    }
    seenDims.add(dim);
    dimensions.push(dim);
  }

  const pageSize = validateAllowedPageSize(manifest, body.page_size);
  if (!isStrictInt(body.page) || body.page < 1) {
    throw validationError('invalid page');
  }

  const liveRows = resolveSnapshotLiveRows(snapshot.rowIds);
  const overallSummary = computeSummary(manifest, liveRows);

  interface GroupBucket {
    readonly tuple: string[];
    readonly values: Record<string, string>;
    readonly key: string;
    readonly rows: ReportResultRow[];
  }

  const buckets = new Map<string, GroupBucket>();
  for (const row of liveRows) {
    const tuple = dimensions.map((dim) => {
      const v = row[dim];
      return v === null || v === undefined ? '' : String(v);
    });
    const pairs: [string, string][] = dimensions.map((dim, idx) => [dim, tuple[idx]]);
    const key = encodeGroupKey(pairs);
    let bucket = buckets.get(key);
    if (!bucket) {
      const values: Record<string, string> = {};
      for (let i = 0; i < dimensions.length; i += 1) {
        values[dimensions[i]] = tuple[i];
      }
      bucket = { tuple, values, key, rows: [] };
      buckets.set(key, bucket);
    }
    bucket.rows.push(row);
  }

  const sortedBuckets = Array.from(buckets.values()).sort((a, b) => {
    for (let i = 0; i < dimensions.length; i += 1) {
      if (a.tuple[i] < b.tuple[i]) {
        return -1;
      }
      if (a.tuple[i] > b.tuple[i]) {
        return 1;
      }
    }
    return 0;
  });

  const totalGroups = sortedBuckets.length;
  const pages = Math.max(1, Math.ceil(totalGroups / pageSize));
  if (body.page > pages) {
    throw validationError('page out of range');
  }

  const start = (body.page - 1) * pageSize;
  const pageBuckets = sortedBuckets.slice(start, start + pageSize);

  const groups: SnapshotGroupItem[] = pageBuckets.map((bucket) => {
    const count = bucket.rows.length;
    const drill = count > INLINE_MAX;
    return {
      key: bucket.key,
      values: bucket.values,
      count,
      summary: computeSummary(manifest, bucket.rows),
      pieces: drill ? null : projectRowsForManifest(manifest, bucket.rows),
      drill,
    };
  });

  return {
    data: {
      snapshot_id: snapshot.snapshotId,
      dimensions,
      page: body.page,
      pages,
      page_size: pageSize,
      total_groups: totalGroups,
      summary: overallSummary,
      groups,
    },
    permissionEpoch: getPermissionEpoch(),
  };
}

export async function mockDrill(
  snapshotId: string,
  body: SnapshotDrillRequest,
): Promise<ReportsApiResult<SnapshotDrillResponse>> {
  currentSessionSid();
  consumeNextError('drill');
  const { snapshot, manifest } = resolveActiveSnapshot(snapshotId);

  if (!isPlainObject(body)) {
    throw validationError('invalid drill request');
  }
  const keys = Object.keys(body);
  if (keys.length !== 3 || !('group_key' in body) || !('page_size' in body) || !('page' in body)) {
    throw validationError('drill request requires exact keys: group_key, page_size, page');
  }

  const allowedDims = new Set(manifest.group_by);
  const pairs = decodeGroupKey(body.group_key, allowedDims);
  const pageSize = validateAllowedPageSize(manifest, body.page_size);
  if (!isStrictInt(body.page) || body.page < 1) {
    throw validationError('invalid page');
  }

  const values: Record<string, string> = {};
  for (const [dim, val] of pairs) {
    values[dim] = val;
  }

  const liveRows = resolveSnapshotLiveRows(snapshot.rowIds);
  const matched = liveRows.filter((row) =>
    pairs.every(([dim, expected]) => {
      const actual = row[dim];
      const actualStr = actual === null || actual === undefined ? '' : String(actual);
      return actualStr === expected;
    }),
  );

  const count = matched.length;
  const pages = Math.max(1, Math.ceil(count / pageSize));
  if (body.page > pages) {
    throw validationError('page out of range');
  }

  const start = (body.page - 1) * pageSize;
  const pagedRows = projectRowsForManifest(manifest, matched.slice(start, start + pageSize));

  return {
    data: {
      snapshot_id: snapshot.snapshotId,
      group: {
        key: body.group_key,
        values,
        count,
      },
      page: body.page,
      pages,
      page_size: pageSize,
      rows: pagedRows,
    },
    permissionEpoch: getPermissionEpoch(),
  };
}
