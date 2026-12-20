import { ApiClientError, createRequestId } from '../../auth/apiClient';
import { sessionManager } from '../../auth/sessionManager';
import { contextManager } from '../../context';
import { DISPATCH_REGISTER_MANIFEST, FIVE_PIECE_ROWS, STOCK_PIECES_MANIFEST } from '../fixtures';
import type {
  MockReportEndpoint,
  MockReportsErrorSpec,
  ReportGridPreferencesSaved,
  ReportManifest,
  ReportResultRow,
  ReportSummaryCard,
} from '../types';

export interface MockSnapshotRecord {
  readonly snapshotId: string;
  readonly sid: string;
  readonly reportId: string;
  readonly manifestVersion: number;
  readonly contextKey: string;
  readonly rowIds: readonly string[];
  readonly totalRows: number;
  readonly summary: readonly ReportSummaryCard[];
  readonly expiresAt: number;
}

const BASE_MANIFESTS = new Map<string, ReportManifest>([
  ['stock_pieces', STOCK_PIECES_MANIFEST],
  ['dispatch_register', DISPATCH_REGISTER_MANIFEST],
]);

let lastSeenSid: string | null = null;
let permissionEpoch = 1;
let optionsTruncatedOverride: boolean | null = null;
let rowsOverride: readonly ReportResultRow[] | null = null;
let snapshotCounter = 0;

const lastSearchSeqByKey = new Map<string, number>();
const nextErrorByEndpoint = new Map<MockReportEndpoint, MockReportsErrorSpec>();
const manifestOverrides = new Map<string, ReportManifest>();
const snapshotsById = new Map<string, MockSnapshotRecord>();
const activeSnapshotIdBySlot = new Map<string, string>();
const favouritesByUserCompany = new Map<string, string[]>();
const recentsByUserCompany = new Map<string, string[]>();
const preferencesByUserCompanyReport = new Map<string, ReportGridPreferencesSaved>();

export function currentSessionSid(): string {
  const sid = sessionManager.getSession()?.sid ?? 'anonymous';
  if (lastSeenSid !== null && lastSeenSid !== sid) {
    lastSearchSeqByKey.clear();
  }
  lastSeenSid = sid;
  return sid;
}

export function currentContextCompany(): string {
  return contextManager.getSnapshot().selection?.company ?? 'mock-company-1';
}

export function currentContextTupleKey(): string {
  const selection = contextManager.getSnapshot().selection;
  const company = selection?.company ?? 'mock-company-1';
  const branch = selection?.branch ?? 'mock-branch-1';
  const outlet = selection?.outlet ?? '';
  const fy = selection?.financial_year ?? 'mock-fy-1';
  return `${company}|${branch}|${outlet}|${fy}`;
}

export function userCompanyKey(sid: string): string {
  return `${sid}::${currentContextCompany()}`;
}

export function getPermissionEpoch(): number {
  return permissionEpoch;
}

export function setPermissionEpoch(epoch: number): void {
  permissionEpoch = epoch;
}

export function getOptionsTruncatedOverride(): boolean | null {
  return optionsTruncatedOverride;
}

export function setOptionsTruncatedOverride(truncated: boolean | null): void {
  optionsTruncatedOverride = truncated;
}

export function setRowsOverride(rows: readonly ReportResultRow[] | null): void {
  rowsOverride = rows ? [...rows] : null;
}

export function getSourceRows(): readonly ReportResultRow[] {
  return rowsOverride ?? FIVE_PIECE_ROWS;
}

export function setManifestOverride(reportId: string, manifest: ReportManifest | null): void {
  if (manifest === null) {
    manifestOverrides.delete(reportId);
  } else {
    manifestOverrides.set(reportId, manifest);
  }
}

export function getManifestById(reportId: string): ReportManifest | undefined {
  return manifestOverrides.get(reportId) ?? BASE_MANIFESTS.get(reportId);
}

export function makeProblemError(spec: MockReportsErrorSpec): ApiClientError {
  return new ApiClientError({
    status: spec.status,
    code: spec.code,
    requestId: spec.requestId ?? createRequestId(),
    retryable: spec.retryable ?? (spec.status === 503 || spec.status === 429),
    isNetworkError: false,
    message: spec.detail ?? `API error (${spec.status}: ${spec.code})`,
  });
}

export function setNextError(endpoint: MockReportEndpoint, spec: MockReportsErrorSpec): void {
  nextErrorByEndpoint.set(endpoint, spec);
}

export function consumeNextError(endpoint: MockReportEndpoint): void {
  const spec = nextErrorByEndpoint.get(endpoint);
  if (spec) {
    nextErrorByEndpoint.delete(endpoint);
    throw makeProblemError(spec);
  }
}

export function validationError(detail: string): ApiClientError {
  return makeProblemError({
    status: 400,
    code: 'VALIDATION_ERROR',
    detail,
    retryable: false,
  });
}

export function notFoundError(detail = 'Not found'): ApiClientError {
  return makeProblemError({
    status: 404,
    code: 'NOT_FOUND',
    detail,
    retryable: false,
  });
}

export function staleSnapshotError(
  detail = 'Snapshot is stale. Please Search again.',
): ApiClientError {
  return makeProblemError({
    status: 409,
    code: 'STALE_SNAPSHOT',
    detail,
    retryable: false,
  });
}

export function getSearchSeqMap(): Map<string, number> {
  return lastSearchSeqByKey;
}

export function storeSnapshot(
  record: Omit<MockSnapshotRecord, 'snapshotId'>,
  seq: number,
): MockSnapshotRecord {
  const slotKey = `${record.sid}::${record.contextKey}::${record.reportId}`;
  const prevSnapshotId = activeSnapshotIdBySlot.get(slotKey);
  if (prevSnapshotId) {
    snapshotsById.delete(prevSnapshotId);
  }
  snapshotCounter += 1;
  const snapshotId = `mock-snap-${record.reportId}-${seq}-${snapshotCounter}`;
  const fullRecord: MockSnapshotRecord = {
    ...record,
    snapshotId,
  };
  snapshotsById.set(snapshotId, fullRecord);
  activeSnapshotIdBySlot.set(slotKey, snapshotId);
  return fullRecord;
}

export function resolveActiveSnapshot(snapshotId: string): {
  readonly snapshot: MockSnapshotRecord;
  readonly manifest: ReportManifest;
} {
  const sid = currentSessionSid();
  const snapshot = snapshotsById.get(snapshotId);
  if (!snapshot || snapshot.sid !== sid) {
    throw notFoundError(`Snapshot ${snapshotId} not found`);
  }
  const manifest = getManifestById(snapshot.reportId);
  if (!manifest) {
    throw notFoundError(`Report ${snapshot.reportId} not found`);
  }
  const now = Date.now();
  if (
    snapshot.expiresAt <= now ||
    snapshot.contextKey !== currentContextTupleKey() ||
    manifest.version !== snapshot.manifestVersion
  ) {
    throw staleSnapshotError();
  }
  return { snapshot, manifest };
}

export function getFavouritesMap(): Map<string, string[]> {
  return favouritesByUserCompany;
}

export function getRecentsMap(): Map<string, string[]> {
  return recentsByUserCompany;
}

export function getPreferencesMap(): Map<string, ReportGridPreferencesSaved> {
  return preferencesByUserCompanyReport;
}

export function resetMockReportsState(): void {
  lastSeenSid = null;
  permissionEpoch = 1;
  optionsTruncatedOverride = null;
  rowsOverride = null;
  snapshotCounter = 0;
  lastSearchSeqByKey.clear();
  nextErrorByEndpoint.clear();
  manifestOverrides.clear();
  snapshotsById.clear();
  activeSnapshotIdBySlot.clear();
  favouritesByUserCompany.clear();
  recentsByUserCompany.clear();
  preferencesByUserCompanyReport.clear();
}
