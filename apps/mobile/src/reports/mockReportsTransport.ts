import { ApiClientError, createRequestId } from '../auth/apiClient';
import { sessionManager } from '../auth/sessionManager';
import { contextManager } from '../context';
import {
  DEFAULT_REPORT_CATALOGUE,
  DISPATCH_REGISTER_MANIFEST,
  FIVE_PIECE_ROWS,
  STOCK_PIECES_MANIFEST,
} from './fixtures';
import type {
  CustomDateRangeValue,
  MockReportEndpoint,
  MockReportsErrorSpec,
  QuickRangeKey,
  ReportCatalogueResponse,
  ReportFilterValue,
  ReportManifest,
  ReportOptionsRequest,
  ReportOptionsResponse,
  ReportParameter,
  ReportResultRow,
  ReportSearchRequest,
  ReportSearchResponse,
  ReportSummaryCard,
  ReportsApiResult,
} from './types';

const MAX_OPTIONS = 500;
const MAX_LIST_ITEMS = 100;
const MAX_TEXT_LENGTH = 100;
const ISO_DATE_RE = /^\d{4}-\d{2}-\d{2}$/;

const QUICK_RANGES: ReadonlySet<string> = new Set<QuickRangeKey>([
  'today',
  'yesterday',
  'this_week',
  'this_month',
  'last_month',
  'this_financial_year',
]);

const MANIFESTS = new Map<string, ReportManifest>([
  ['stock_pieces', STOCK_PIECES_MANIFEST],
  ['dispatch_register', DISPATCH_REGISTER_MANIFEST],
]);

const PARAM_TO_ROW_FIELD: Readonly<Record<string, string>> = {
  received: 'received_on',
  quality: 'quality',
  design: 'design',
  colour: 'colour',
  party: 'party',
  piece: 'piece_no',
};

let lastSeenSid: string | null = null;
const lastSearchSeqByKey = new Map<string, number>();
const nextErrorByEndpoint = new Map<MockReportEndpoint, MockReportsErrorSpec>();
let permissionEpoch = 1;
let optionsTruncatedOverride: boolean | null = null;

function currentSessionSid(): string {
  const sid = sessionManager.getSession()?.sid ?? 'anonymous';
  if (lastSeenSid !== null && lastSeenSid !== sid) {
    lastSearchSeqByKey.clear();
  }
  lastSeenSid = sid;
  return sid;
}

function makeProblemError(spec: MockReportsErrorSpec): ApiClientError {
  return new ApiClientError({
    status: spec.status,
    code: spec.code,
    requestId: spec.requestId ?? createRequestId(),
    retryable: spec.retryable ?? (spec.status === 503 || spec.status === 429),
    isNetworkError: false,
    message: spec.detail ?? `API error (${spec.status}: ${spec.code})`,
  });
}

function consumeNextError(endpoint: MockReportEndpoint): void {
  const spec = nextErrorByEndpoint.get(endpoint);
  if (spec) {
    nextErrorByEndpoint.delete(endpoint);
    throw makeProblemError(spec);
  }
}

function validationError(detail: string): ApiClientError {
  return makeProblemError({
    status: 400,
    code: 'VALIDATION_ERROR',
    detail,
    retryable: false,
  });
}

function notFoundError(detail = 'Not found'): ApiClientError {
  return makeProblemError({
    status: 404,
    code: 'NOT_FOUND',
    detail,
    retryable: false,
  });
}

function isValidIsoDate(raw: unknown): raw is string {
  if (typeof raw !== 'string' || !ISO_DATE_RE.test(raw)) {
    return false;
  }
  const [yStr, mStr, dStr] = raw.split('-');
  const year = Number.parseInt(yStr, 10);
  const month = Number.parseInt(mStr, 10);
  const day = Number.parseInt(dStr, 10);
  const dt = new Date(Date.UTC(year, month - 1, day));
  return dt.getUTCFullYear() === year && dt.getUTCMonth() === month - 1 && dt.getUTCDate() === day;
}

function formatUtcDate(dt: Date): string {
  const y = dt.getUTCFullYear().toString().padStart(4, '0');
  const m = (dt.getUTCMonth() + 1).toString().padStart(2, '0');
  const d = dt.getUTCDate().toString().padStart(2, '0');
  return `${y}-${m}-${d}`;
}

function resolveQuickRange(key: QuickRangeKey): CustomDateRangeValue {
  if (key === 'this_financial_year') {
    return { from: '2025-04-01', to: '2026-03-31' };
  }
  const now = new Date();
  const todayUtc = new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), now.getUTCDate()));

  if (key === 'today') {
    const d = formatUtcDate(todayUtc);
    return { from: d, to: d };
  }
  if (key === 'yesterday') {
    const y = new Date(todayUtc.getTime() - 86_400_000);
    const d = formatUtcDate(y);
    return { from: d, to: d };
  }
  if (key === 'this_week') {
    const dayOfWeek = todayUtc.getUTCDay();
    const diffToMonday = (dayOfWeek + 6) % 7;
    const monday = new Date(todayUtc.getTime() - diffToMonday * 86_400_000);
    const sunday = new Date(monday.getTime() + 6 * 86_400_000);
    return { from: formatUtcDate(monday), to: formatUtcDate(sunday) };
  }
  if (key === 'this_month') {
    const start = new Date(Date.UTC(todayUtc.getUTCFullYear(), todayUtc.getUTCMonth(), 1));
    const end = new Date(Date.UTC(todayUtc.getUTCFullYear(), todayUtc.getUTCMonth() + 1, 0));
    return { from: formatUtcDate(start), to: formatUtcDate(end) };
  }
  // last_month
  const start = new Date(Date.UTC(todayUtc.getUTCFullYear(), todayUtc.getUTCMonth() - 1, 1));
  const end = new Date(Date.UTC(todayUtc.getUTCFullYear(), todayUtc.getUTCMonth(), 0));
  return { from: formatUtcDate(start), to: formatUtcDate(end) };
}

function validateTextValue(raw: unknown, where: string): string {
  if (typeof raw !== 'string' || raw.length < 1 || raw.length > MAX_TEXT_LENGTH) {
    throw validationError(`invalid ${where}`);
  }
  for (let i = 0; i < raw.length; i += 1) {
    const code = raw.charCodeAt(i);
    if (code < 32 || code === 127) {
      throw validationError(`invalid ${where}`);
    }
  }
  return raw;
}

function validateAndResolveParamValue(param: ReportParameter, raw: unknown): ReportFilterValue {
  const where = `filters.${param.id}`;

  if (param.type === 'date_range') {
    if (typeof raw === 'string') {
      if (!QUICK_RANGES.has(raw)) {
        throw validationError(`invalid ${where}`);
      }
      return resolveQuickRange(raw as QuickRangeKey);
    }
    if (typeof raw !== 'object' || raw === null || Array.isArray(raw)) {
      throw validationError(`invalid ${where}`);
    }
    const keys = Object.keys(raw);
    if (keys.length !== 2 || !('from' in raw) || !('to' in raw)) {
      throw validationError(`invalid ${where}`);
    }
    const obj = raw as { from: unknown; to: unknown };
    if (!isValidIsoDate(obj.from) || !isValidIsoDate(obj.to) || obj.from > obj.to) {
      throw validationError(`invalid ${where}`);
    }
    return { from: obj.from, to: obj.to };
  }

  if (raw === 'all' && (param.type === 'select' || param.type === 'multi_select')) {
    return 'all';
  }

  if (param.type === 'multi_select') {
    if (!Array.isArray(raw) || raw.length < 1 || raw.length > MAX_LIST_ITEMS) {
      throw validationError(`invalid ${where}`);
    }
    const deduped: string[] = [];
    const seen = new Set<string>();
    for (const item of raw) {
      const validated = validateTextValue(item, where);
      if (!seen.has(validated)) {
        seen.add(validated);
        deduped.push(validated);
      }
    }
    return deduped;
  }

  if (param.type === 'select') {
    return validateTextValue(raw, where);
  }

  // text
  if (typeof raw !== 'string' || raw.length > MAX_TEXT_LENGTH) {
    throw validationError(`invalid ${where}`);
  }
  const trimmed = raw.trim();
  if (trimmed.length === 0) {
    return null;
  }
  return validateTextValue(trimmed, where);
}

function validateAndResolveFilters(
  manifest: ReportManifest,
  rawFilters: unknown,
  applyDefaults: boolean,
): Record<string, ReportFilterValue> {
  if (typeof rawFilters !== 'object' || rawFilters === null || Array.isArray(rawFilters)) {
    throw validationError('invalid filters');
  }
  const rawRecord = rawFilters as Record<string, unknown>;
  const knownIds = new Set(manifest.parameters.map((p) => p.id));
  for (const key of Object.keys(rawRecord)) {
    if (!knownIds.has(key)) {
      throw validationError(`unknown filter: ${key}`);
    }
  }

  const resolved: Record<string, ReportFilterValue> = {};
  for (const param of manifest.parameters) {
    let given = rawRecord[param.id];
    if (given === undefined) {
      given = null;
    }
    if (given === null && applyDefaults) {
      given = param.default;
    }
    resolved[param.id] = given === null ? null : validateAndResolveParamValue(param, given);
    if (
      applyDefaults &&
      param.required &&
      (resolved[param.id] === null || resolved[param.id] === 'all')
    ) {
      throw validationError(`missing required filter: ${param.id}`);
    }
  }
  return resolved;
}

function rowMatchesFilters(
  row: ReportResultRow,
  manifest: ReportManifest,
  resolvedFilters: Record<string, ReportFilterValue>,
  onlyParamIds?: ReadonlySet<string>,
): boolean {
  for (const param of manifest.parameters) {
    if (onlyParamIds && !onlyParamIds.has(param.id)) {
      continue;
    }
    const val = resolvedFilters[param.id];
    if (val === null || val === 'all') {
      continue;
    }
    const field = PARAM_TO_ROW_FIELD[param.id] ?? param.id;
    const cell = row[field];
    if (cell === null || cell === undefined) {
      return false;
    }
    const cellStr = String(cell);

    if (param.type === 'date_range') {
      const range = val as CustomDateRangeValue;
      if (cellStr < range.from || cellStr > range.to) {
        return false;
      }
    } else if (param.type === 'multi_select') {
      const list = val as readonly string[];
      if (!list.includes(cellStr)) {
        return false;
      }
    } else if (param.type === 'select') {
      if (cellStr !== String(val)) {
        return false;
      }
    } else {
      // text: case-insensitive substring match
      if (!cellStr.toLowerCase().includes(String(val).toLowerCase())) {
        return false;
      }
    }
  }
  return true;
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

    // min / max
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

export function resetMockReportsState(): void {
  lastSeenSid = null;
  lastSearchSeqByKey.clear();
  nextErrorByEndpoint.clear();
  permissionEpoch = 1;
  optionsTruncatedOverride = null;
}

export const mockReportsTransport = {
  resetState: resetMockReportsState,

  setNextError(endpoint: MockReportEndpoint, spec: MockReportsErrorSpec): void {
    nextErrorByEndpoint.set(endpoint, spec);
  },

  setPermissionEpoch(epoch: number): void {
    permissionEpoch = epoch;
  },

  setOptionsTruncatedOverride(truncated: boolean | null): void {
    optionsTruncatedOverride = truncated;
  },

  async getCatalogue(): Promise<ReportsApiResult<ReportCatalogueResponse>> {
    currentSessionSid();
    consumeNextError('catalogue');
    return {
      data: DEFAULT_REPORT_CATALOGUE,
      permissionEpoch,
    };
  },

  async getManifest(reportId: string): Promise<ReportsApiResult<ReportManifest>> {
    currentSessionSid();
    consumeNextError('manifest');
    const manifest = MANIFESTS.get(reportId);
    if (!manifest) {
      throw notFoundError(`Report ${reportId} not found`);
    }
    return {
      data: manifest,
      permissionEpoch,
    };
  },

  async getOptions(
    reportId: string,
    body: ReportOptionsRequest,
  ): Promise<ReportsApiResult<ReportOptionsResponse>> {
    currentSessionSid();
    consumeNextError('options');
    const manifest = MANIFESTS.get(reportId);
    if (!manifest) {
      throw notFoundError(`Report ${reportId} not found`);
    }

    const targetParam = manifest.parameters.find((p) => p.id === body.parameter);
    if (!targetParam || (targetParam.type !== 'select' && targetParam.type !== 'multi_select')) {
      throw validationError('invalid parameter');
    }

    const resolvedFilters = validateAndResolveFilters(manifest, body.filters, false);
    const parentDeps = new Set(targetParam.depends_on);
    const matchingRows = FIVE_PIECE_ROWS.filter((row) =>
      rowMatchesFilters(row, manifest, resolvedFilters, parentDeps),
    );

    const field = PARAM_TO_ROW_FIELD[targetParam.id] ?? targetParam.id;
    const distinct = new Set<string>();
    for (const row of matchingRows) {
      const val = row[field];
      if (val !== null && val !== undefined) {
        distinct.add(String(val));
      }
    }

    const sortedValues = Array.from(distinct).sort((a, b) => (a < b ? -1 : a > b ? 1 : 0));
    const truncated =
      optionsTruncatedOverride !== null
        ? optionsTruncatedOverride
        : sortedValues.length > MAX_OPTIONS;

    return {
      data: {
        values: sortedValues.slice(0, MAX_OPTIONS),
        truncated,
      },
      permissionEpoch,
    };
  },

  async search(
    reportId: string,
    body: ReportSearchRequest,
  ): Promise<ReportsApiResult<ReportSearchResponse>> {
    const sid = currentSessionSid();
    consumeNextError('search');
    const manifest = MANIFESTS.get(reportId);
    if (!manifest) {
      throw notFoundError(`Report ${reportId} not found`);
    }

    const seq = body.search_seq;
    if (!Number.isInteger(seq) || seq < 1) {
      throw validationError('invalid search_seq');
    }

    const pageSize = body.page_size ?? manifest.grid.page_size;
    if (!Number.isInteger(pageSize) || !manifest.grid.page_sizes.includes(pageSize)) {
      throw validationError('invalid page_size');
    }

    const resolvedFilters = validateAndResolveFilters(manifest, body.filters, true);

    const seqKey = `${sid}::${reportId}`;
    const prevSeq = lastSearchSeqByKey.get(seqKey) ?? 0;
    if (seq <= prevSeq) {
      throw makeProblemError({
        status: 409,
        code: 'SEARCH_SUPERSEDED',
        detail: 'Search sequence superseded',
        retryable: false,
      });
    }
    lastSearchSeqByKey.set(seqKey, seq);

    const matchingRows = FIVE_PIECE_ROWS.filter((row) =>
      rowMatchesFilters(row, manifest, resolvedFilters),
    );
    const sorted = sortRows(manifest, matchingRows);
    const summary = computeSummary(manifest, sorted);
    const pageRows = projectRowsForManifest(manifest, sorted.slice(0, pageSize));

    const selection = contextManager.getSnapshot().selection;
    const nowIso = new Date().toISOString();
    const expiresIso = new Date(Date.now() + 3_600_000).toISOString();

    return {
      data: {
        snapshot_id: `mock-snap-${reportId}-${seq}`,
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
      permissionEpoch,
    };
  },
};
