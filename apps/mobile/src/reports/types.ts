export type ReportParameterType = 'date_range' | 'select' | 'multi_select' | 'text';

export type QuickRangeKey =
  'today' | 'yesterday' | 'this_week' | 'this_month' | 'last_month' | 'this_financial_year';

export interface CustomDateRangeValue {
  readonly from: string;
  readonly to: string;
}

export type DateRangeFilterValue = QuickRangeKey | CustomDateRangeValue;

export type ReportFilterValue = DateRangeFilterValue | 'all' | readonly string[] | string | null;

export type ReportFiltersMap = Readonly<Record<string, ReportFilterValue>>;

export interface ReportCatalogueItem {
  readonly id: string;
  readonly name: string;
  readonly version: number;
}

export interface ReportCatalogueGroup {
  readonly id: string;
  readonly name: string;
  readonly reports: readonly ReportCatalogueItem[];
}

export interface ReportShortcutItem {
  readonly id: string;
  readonly name: string;
  readonly version: number;
  readonly group_id: string;
}

export interface ReportCatalogueResponse {
  readonly groups: readonly ReportCatalogueGroup[];
  readonly favourites?: readonly ReportShortcutItem[];
  readonly recents?: readonly ReportShortcutItem[];
}

export interface ReportParameter {
  readonly id: string;
  readonly label: string;
  readonly type: ReportParameterType;
  readonly required: boolean;
  readonly default: QuickRangeKey | string | readonly string[] | null;
  readonly depends_on: readonly string[];
}

export type ReportColumnType = 'text' | 'decimal' | 'integer' | 'date';

export interface ReportColumn {
  readonly id: string;
  readonly label: string;
  readonly type: ReportColumnType;
  readonly unit: string | null;
  readonly visible: boolean;
  readonly width: number | null;
}

export type SortDirection = 'asc' | 'desc';

export interface ReportSortRule {
  readonly column: string;
  readonly direction: SortDirection;
}

export interface ReportGridFeatures {
  readonly resize: boolean;
  readonly reorder: boolean;
  readonly hide_show: boolean;
  readonly freeze: boolean;
  readonly page_size: boolean;
}

export interface ReportGridConfig {
  readonly page_size: number;
  readonly page_sizes: readonly number[];
  readonly default_sort: readonly ReportSortRule[];
  readonly features?: ReportGridFeatures;
}

export type SummaryOp = 'count' | 'sum' | 'avg' | 'min' | 'max';

export interface ReportSummaryDef {
  readonly id: string;
  readonly label: string;
  readonly op: SummaryOp;
  readonly column?: string;
}

export type ReportOutputType = 'excel' | 'pdf' | 'print';

/** Exact client_view shape from core/reports/manifest.py (no data_source, permission, or parameter.filter). */
export interface ReportManifest {
  readonly id: string;
  readonly version: number;
  readonly name: string;
  readonly group: { readonly id: string; readonly name: string };
  readonly parameters: readonly ReportParameter[];
  readonly columns: readonly ReportColumn[];
  readonly grid: ReportGridConfig;
  readonly group_by: readonly string[];
  readonly summary: readonly ReportSummaryDef[];
  readonly outputs: readonly ReportOutputType[];
}

export interface ReportOptionsRequest {
  readonly parameter: string;
  readonly filters: ReportFiltersMap;
}

export interface ReportOptionsResponse {
  readonly values: readonly string[];
  readonly truncated: boolean;
}

export interface ReportSearchRequest {
  readonly search_seq: number;
  readonly filters: ReportFiltersMap;
  readonly page_size?: number;
}

export interface ReportSummaryCard {
  readonly id: string;
  readonly label: string;
  readonly op: SummaryOp;
  readonly column?: string;
  readonly value: number | string | null;
}

export type ReportCellValue = string | number | null;

export interface ReportResultRow {
  readonly id: string;
  readonly [columnId: string]: ReportCellValue;
}

export interface ReportSearchContext {
  readonly company_id: string;
  readonly branch_id: string;
  readonly outlet_id: string | null;
  readonly financial_year_id: string;
}

export interface ReportSearchResponse {
  readonly snapshot_id: string;
  readonly summary: readonly ReportSummaryCard[];
  readonly total_rows: number;
  readonly page_size: number;
  readonly rows: readonly ReportResultRow[];
  readonly report_id: string;
  readonly manifest_version: number;
  readonly context: ReportSearchContext;
  readonly filters: ReportFiltersMap;
  readonly watermark: string;
  readonly expires_at: string;
}

export type SnapshotPageRequest =
  | { readonly page_size: number; readonly page: number }
  | { readonly page_size: number; readonly around: string };

export interface SnapshotPageResponse {
  readonly snapshot_id: string;
  readonly page: number;
  readonly pages: number;
  readonly page_size: number;
  readonly total_rows: number;
  readonly current_id: string | null;
  readonly summary: readonly ReportSummaryCard[];
  readonly rows: readonly ReportResultRow[];
}

export interface ReportGridPreferencesSaved {
  readonly order?: readonly string[];
  readonly widths?: Readonly<Record<string, number>>;
  readonly visibility?: Readonly<Record<string, boolean>>;
  readonly frozen?: number;
  readonly page_size?: number;
}

export interface ReportGridPreferencesEffective {
  readonly order: readonly string[];
  readonly widths: Readonly<Record<string, number | null>>;
  readonly visibility: Readonly<Record<string, boolean>>;
  readonly frozen: number;
  readonly page_size: number;
}

export interface ReportGridPreferencesResponse {
  readonly saved: ReportGridPreferencesSaved;
  readonly effective: ReportGridPreferencesEffective;
  readonly features: ReportGridFeatures;
}

export interface ReportGridPreferencesPatchRequest {
  readonly order?: readonly string[] | null;
  readonly widths?: Readonly<Record<string, number>> | null;
  readonly visibility?: Readonly<Record<string, boolean>> | null;
  readonly frozen?: number | null;
  readonly page_size?: number | null;
}

export interface SnapshotGroupRequest {
  readonly dimensions: readonly string[];
  readonly page_size: number;
  readonly page: number;
}

export interface SnapshotGroupItem {
  readonly key: string;
  readonly values: Readonly<Record<string, string>>;
  readonly count: number;
  readonly summary: readonly ReportSummaryCard[];
  readonly pieces: readonly ReportResultRow[] | null;
  readonly drill: boolean;
}

export interface SnapshotGroupResponse {
  readonly snapshot_id: string;
  readonly dimensions: readonly string[];
  readonly page: number;
  readonly pages: number;
  readonly page_size: number;
  readonly total_groups: number;
  readonly summary: readonly ReportSummaryCard[];
  readonly groups: readonly SnapshotGroupItem[];
}

export interface SnapshotDrillRequest {
  readonly group_key: string;
  readonly page_size: number;
  readonly page: number;
}

export interface SnapshotDrillGroupInfo {
  readonly key: string;
  readonly values: Readonly<Record<string, string>>;
  readonly count: number;
}

export interface SnapshotDrillResponse {
  readonly snapshot_id: string;
  readonly group: SnapshotDrillGroupInfo;
  readonly page: number;
  readonly pages: number;
  readonly page_size: number;
  readonly rows: readonly ReportResultRow[];
}

export type ReportsTransportMode = 'mock' | 'live';

export interface ReportsApiResult<T> {
  readonly data: T;
  readonly permissionEpoch: number | null;
  /** Set only when the network is down and this is a saved copy; server-UTC time it was saved. */
  readonly staleAsOfUtc?: string | null;
}

export type MockReportEndpoint =
  | 'catalogue'
  | 'manifest'
  | 'options'
  | 'search'
  | 'page'
  | 'group'
  | 'drill'
  | 'preferences'
  | 'favourite'
  | 'opened';

export interface MockReportsErrorSpec {
  readonly status: number;
  readonly code: string;
  readonly detail?: string;
  readonly requestId?: string;
  readonly retryable?: boolean;
}
