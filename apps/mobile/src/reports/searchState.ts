import { sessionManager } from '../auth/sessionManager';
import { DEFAULT_GRID_FEATURES } from './fixtures';
import type {
  CustomDateRangeValue,
  ReportFilterValue,
  ReportFiltersMap,
  ReportGridConfig,
  ReportGridFeatures,
  ReportParameter,
  ReportSearchResponse,
} from './types';

export const REPORT_COPY = {
  INITIAL: 'Records dekhne ke liye Search dabayein.',
  SEARCHING: 'Searching\u2026',
  FAILURE: 'Search poori nahi ho paayi. Dobara Search karein.',
  RESULT_LIMIT_PROMPT: 'Too many records match. Narrow the date range or filters and search again.',
  EMPTY:
    'Selected filters ke liye koi record nahi mila. Date range ya Company badalkar dobara Search karein.',
  OPTIONS_TRUNCATED: 'Showing first 500 options',
  OUTPUT_PENDING_NOTICE: 'Export will be enabled in a future update (T15).',
  STALE_SNAPSHOT: 'Report snapshot is no longer current. Please Search again.',
} as const;

export function resolveGridFeatures(grid: ReportGridConfig): ReportGridFeatures {
  if (!grid.features) {
    return DEFAULT_GRID_FEATURES;
  }
  return {
    resize: grid.features.resize ?? true,
    reorder: grid.features.reorder ?? true,
    hide_show: grid.features.hide_show ?? true,
    freeze: grid.features.freeze ?? true,
    page_size: grid.features.page_size ?? true,
  };
}

const ISO_DATE_RE = /^\d{4}-\d{2}-\d{2}$/;

const seqBySessionAndReport = new Map<string, number>();
let lastObservedSid: string | null = sessionManager.getSession()?.sid ?? null;

function seqKey(sessionSid: string, reportId: string): string {
  return `${sessionSid}::${reportId}`;
}

export function resetReportSearchSeqStore(): void {
  seqBySessionAndReport.clear();
  lastObservedSid = sessionManager.getSession()?.sid ?? null;
}

sessionManager.subscribe((session) => {
  const nextSid = session?.sid ?? null;
  if (nextSid === null || (lastObservedSid !== null && nextSid !== lastObservedSid)) {
    seqBySessionAndReport.clear();
  }
  lastObservedSid = nextSid;
});

export const reportSearchSeqStore = {
  getLatestSearchSeq(sessionSid: string, reportId: string): number {
    return seqBySessionAndReport.get(seqKey(sessionSid, reportId)) ?? 0;
  },

  nextSearchSeq(sessionSid: string, reportId: string): number {
    const key = seqKey(sessionSid, reportId);
    const next = (seqBySessionAndReport.get(key) ?? 0) + 1;
    seqBySessionAndReport.set(key, next);
    return next;
  },
};

export function getTransitiveDependents(
  parameters: readonly ReportParameter[],
  changedParamId: string,
): string[] {
  const result: string[] = [];
  const visited = new Set<string>([changedParamId]);
  const queue: string[] = [changedParamId];

  while (queue.length > 0) {
    const current = queue.shift()!;
    for (const param of parameters) {
      if (!visited.has(param.id) && param.depends_on.includes(current)) {
        visited.add(param.id);
        result.push(param.id);
        queue.push(param.id);
      }
    }
  }

  return result;
}

export function initFilterValues(parameters: readonly ReportParameter[]): ReportFiltersMap {
  const initial: Record<string, ReportFilterValue> = {};
  for (const param of parameters) {
    if (param.default === null || param.default === undefined) {
      initial[param.id] = null;
    } else if (Array.isArray(param.default)) {
      initial[param.id] = [...param.default];
    } else {
      initial[param.id] = param.default as ReportFilterValue;
    }
  }
  return initial;
}

function isValidIsoCalendarDate(raw: string): boolean {
  if (!ISO_DATE_RE.test(raw)) {
    return false;
  }
  const [yStr, mStr, dStr] = raw.split('-');
  const year = Number.parseInt(yStr, 10);
  const month = Number.parseInt(mStr, 10);
  const day = Number.parseInt(dStr, 10);
  const dt = new Date(Date.UTC(year, month - 1, day));
  return dt.getUTCFullYear() === year && dt.getUTCMonth() === month - 1 && dt.getUTCDate() === day;
}

export function validateCustomDateRange(value: CustomDateRangeValue): string | null {
  if (!isValidIsoCalendarDate(value.from) || !isValidIsoCalendarDate(value.to)) {
    return 'Enter valid From and To dates in YYYY-MM-DD format.';
  }
  if (value.from > value.to) {
    return 'From date must be on or before To date.';
  }
  return null;
}

export function normalizeSearchFilters(
  parameters: readonly ReportParameter[],
  rawFilters: ReportFiltersMap,
): ReportFiltersMap {
  const normalized: Record<string, ReportFilterValue> = {};

  for (const param of parameters) {
    const raw = rawFilters[param.id];

    if (raw === undefined || raw === null) {
      normalized[param.id] = null;
      continue;
    }

    if (param.type === 'text') {
      if (typeof raw !== 'string') {
        normalized[param.id] = null;
      } else {
        const trimmed = raw.trim();
        normalized[param.id] = trimmed.length === 0 ? null : trimmed;
      }
      continue;
    }

    if (param.type === 'multi_select') {
      if (raw === 'all') {
        normalized[param.id] = 'all';
      } else if (Array.isArray(raw)) {
        const deduped = Array.from(
          new Set(raw.filter((v) => typeof v === 'string' && v.length > 0)),
        );
        normalized[param.id] = deduped.length === 0 ? null : deduped;
      } else {
        normalized[param.id] = null;
      }
      continue;
    }

    if (param.type === 'select') {
      if (raw === 'all') {
        normalized[param.id] = 'all';
      } else if (typeof raw === 'string' && raw.length > 0) {
        normalized[param.id] = raw;
      } else {
        normalized[param.id] = null;
      }
      continue;
    }

    // date_range
    normalized[param.id] = raw;
  }

  return normalized;
}

export interface SearchErrorState {
  readonly code: string;
  readonly message: string;
  readonly detailPrompt?: string;
  readonly requestId?: string;
  readonly retryable: boolean;
}

export interface ReportSearchState {
  readonly hasSearched: boolean;
  readonly isSearching: boolean;
  readonly latestSearchSeq: number;
  readonly result: ReportSearchResponse | null;
  readonly error: SearchErrorState | null;
  readonly outputsEnabled: boolean;
  readonly latestPermissionEpoch: number | null;
  readonly snapshotEpoch: number | null;
}

export function createInitialSearchState(initialSeq = 0): ReportSearchState {
  return {
    hasSearched: false,
    isSearching: false,
    latestSearchSeq: initialSeq,
    result: null,
    error: null,
    outputsEnabled: false,
    latestPermissionEpoch: null,
    snapshotEpoch: null,
  };
}

export function invalidateOutputsOnFilterChange(state: ReportSearchState): ReportSearchState {
  if (!state.outputsEnabled) {
    return state;
  }
  return {
    ...state,
    outputsEnabled: false,
  };
}

export function beginSearch(
  state: ReportSearchState,
  searchSeq: number,
): { readonly started: boolean; readonly state: ReportSearchState } {
  if (state.isSearching) {
    return { started: false, state };
  }
  return {
    started: true,
    state: {
      ...state,
      isSearching: true,
      latestSearchSeq: searchSeq,
    },
  };
}

export function applySearchSuccess(
  state: ReportSearchState,
  responseSeq: number,
  payload: ReportSearchResponse,
  responseEpoch: number | null,
  filtersUnchanged = true,
): ReportSearchState {
  if (responseSeq !== state.latestSearchSeq) {
    return state;
  }
  if (
    responseEpoch !== null &&
    state.latestPermissionEpoch !== null &&
    responseEpoch < state.latestPermissionEpoch
  ) {
    return state.isSearching ? { ...state, isSearching: false } : state;
  }

  const nextLatestEpoch =
    responseEpoch !== null
      ? Math.max(state.latestPermissionEpoch ?? 0, responseEpoch)
      : state.latestPermissionEpoch;
  const nextSnapshotEpoch = responseEpoch !== null ? responseEpoch : state.snapshotEpoch;

  return {
    ...state,
    isSearching: false,
    hasSearched: true,
    error: null,
    result: payload,
    outputsEnabled: filtersUnchanged && payload.total_rows > 0,
    latestPermissionEpoch: nextLatestEpoch,
    snapshotEpoch: nextSnapshotEpoch,
  };
}

export function applySearchSuperseded(
  state: ReportSearchState,
  responseSeq: number,
): ReportSearchState {
  if (responseSeq !== state.latestSearchSeq) {
    return state;
  }
  if (!state.isSearching) {
    return state;
  }
  return {
    ...state,
    isSearching: false,
  };
}

const PERMISSION_DENIED_CODES = new Set([
  'PERMISSION_DENIED',
  'CONTEXT_REVOKED',
  'CONTEXT_NO_ACCESS',
]);

export function applySearchFailure(
  state: ReportSearchState,
  responseSeq: number,
  err: {
    readonly status?: number;
    readonly code: string;
    readonly requestId?: string;
    readonly retryable?: boolean;
  },
): ReportSearchState {
  if (responseSeq !== state.latestSearchSeq) {
    return state;
  }
  const detailPrompt = err.code === 'RESULT_LIMIT' ? REPORT_COPY.RESULT_LIMIT_PROMPT : undefined;
  const clearSnapshot = err.status === 403 || PERMISSION_DENIED_CODES.has(err.code);

  return {
    ...state,
    isSearching: false,
    hasSearched: clearSnapshot ? false : state.hasSearched,
    result: clearSnapshot ? null : state.result,
    snapshotEpoch: clearSnapshot ? null : state.snapshotEpoch,
    outputsEnabled: false,
    error: {
      code: err.code,
      message: REPORT_COPY.FAILURE,
      detailPrompt,
      requestId: err.requestId,
      retryable: Boolean(err.retryable),
    },
  };
}

export function isSnapshotExpired(
  result: ReportSearchResponse | null,
  nowMs = Date.now(),
): boolean {
  if (!result) {
    return false;
  }
  const expiresAtMs = Date.parse(result.expires_at);
  if (!Number.isFinite(expiresAtMs)) {
    return false;
  }
  return expiresAtMs <= nowMs;
}

export function expireSearchSnapshot(state: ReportSearchState): ReportSearchState {
  if (!state.result && !state.outputsEnabled && !state.hasSearched) {
    return state;
  }
  return {
    ...state,
    hasSearched: false,
    result: null,
    outputsEnabled: false,
    snapshotEpoch: null,
  };
}

export function applyNonSearchPermissionEpoch(
  state: ReportSearchState,
  responseEpoch: number | null,
): ReportSearchState {
  if (responseEpoch === null) {
    return state;
  }
  const nextLatest = Math.max(state.latestPermissionEpoch ?? 0, responseEpoch);

  if (state.snapshotEpoch !== null && responseEpoch > state.snapshotEpoch) {
    return {
      ...state,
      result: null,
      outputsEnabled: false,
      hasSearched: false,
      latestPermissionEpoch: nextLatest,
      snapshotEpoch: null,
    };
  }

  if (nextLatest !== state.latestPermissionEpoch) {
    return {
      ...state,
      latestPermissionEpoch: nextLatest,
    };
  }

  return state;
}
