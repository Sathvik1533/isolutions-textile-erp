import type {
  CustomDateRangeValue,
  QuickRangeKey,
  ReportFilterValue,
  ReportManifest,
  ReportOptionsRequest,
  ReportOptionsResponse,
  ReportParameter,
  ReportResultRow,
  ReportsApiResult,
} from '../types';
import {
  consumeNextError,
  currentSessionSid,
  getManifestById,
  getOptionsTruncatedOverride,
  getPermissionEpoch,
  getSourceRows,
  notFoundError,
  validationError,
} from './state';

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

export const PARAM_TO_ROW_FIELD: Readonly<Record<string, string>> = {
  received: 'received_on',
  quality: 'quality',
  design: 'design',
  colour: 'colour',
  party: 'party',
  piece: 'piece_no',
};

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

  if (typeof raw !== 'string' || raw.length > MAX_TEXT_LENGTH) {
    throw validationError(`invalid ${where}`);
  }
  const trimmed = raw.trim();
  if (trimmed.length === 0) {
    return null;
  }
  return validateTextValue(trimmed, where);
}

export function validateAndResolveFilters(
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

export function rowMatchesFilters(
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
      if (!cellStr.toLowerCase().includes(String(val).toLowerCase())) {
        return false;
      }
    }
  }
  return true;
}

export async function mockGetManifest(reportId: string): Promise<ReportsApiResult<ReportManifest>> {
  currentSessionSid();
  consumeNextError('manifest');
  const manifest = getManifestById(reportId);
  if (!manifest) {
    throw notFoundError(`Report ${reportId} not found`);
  }
  return {
    data: manifest,
    permissionEpoch: getPermissionEpoch(),
  };
}

export async function mockGetOptions(
  reportId: string,
  body: ReportOptionsRequest,
): Promise<ReportsApiResult<ReportOptionsResponse>> {
  currentSessionSid();
  consumeNextError('options');
  const manifest = getManifestById(reportId);
  if (!manifest) {
    throw notFoundError(`Report ${reportId} not found`);
  }

  const targetParam = manifest.parameters.find((p) => p.id === body.parameter);
  if (!targetParam || (targetParam.type !== 'select' && targetParam.type !== 'multi_select')) {
    throw validationError('invalid parameter');
  }

  const resolvedFilters = validateAndResolveFilters(manifest, body.filters, false);
  const parentDeps = new Set(targetParam.depends_on);
  const matchingRows = getSourceRows().filter((row) =>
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
  const truncatedOverride = getOptionsTruncatedOverride();
  const truncated =
    truncatedOverride !== null ? truncatedOverride : sortedValues.length > MAX_OPTIONS;

  return {
    data: {
      values: sortedValues.slice(0, MAX_OPTIONS),
      truncated,
    },
    permissionEpoch: getPermissionEpoch(),
  };
}
