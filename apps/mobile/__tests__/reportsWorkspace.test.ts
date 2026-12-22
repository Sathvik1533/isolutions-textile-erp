import { sessionManager } from '../src/auth/sessionManager';
import {
  DISPATCH_REGISTER_MANIFEST,
  FIVE_PIECE_ROWS,
  STOCK_PIECES_MANIFEST,
} from '../src/reports/fixtures';
import { mockReportsTransport, resetMockReportsState } from '../src/reports/mockReportsTransport';
import { reportsApi, setReportsTransportMode } from '../src/reports/reportsApi';
import {
  applySearchSuccess,
  beginSearch,
  createInitialSearchState,
} from '../src/reports/searchState';
import {
  buildWorkspaceContextKey,
  reportTabsStore,
  resetReportTabsStore,
} from '../src/reports/tabsWorkspace';
import type {
  ReportGridPreferencesResponse,
  ReportResultRow,
  ReportSearchResponse,
  SnapshotGroupResponse,
} from '../src/reports/types';
import { mockSecureStoreBacking } from '../jest.setup';
import { makeFakeJwt } from './auth.test';

function jsonResponse(status: number, body: unknown): Response {
  return {
    ok: status >= 200 && status < 300,
    status,
    headers: new Headers({ 'content-type': 'application/json' }),
    json: async () => body,
    text: async () => JSON.stringify(body),
    clone() {
      return jsonResponse(status, body);
    },
  } as unknown as Response;
}

async function seedAuthenticatedSession(mockFetch: jest.Mock, sid: string) {
  const access = makeFakeJwt({ sid, seq: 1 });
  mockFetch.mockResolvedValueOnce(
    jsonResponse(200, {
      access,
      refresh: `ref-${sid}`,
      token_type: 'Bearer',
      expires_in: 300,
    }),
  );
  await sessionManager.login('reporter', 'pw');
  mockFetch.mockClear();
}

function makeSearchPayload(snapshotId: string): ReportSearchResponse {
  return {
    snapshot_id: snapshotId,
    summary: [
      { id: 'pieces', label: 'Pieces', op: 'count', value: 5 },
      { id: 'total_m', label: 'Total Meters', op: 'sum', column: 'meters', value: '534.25' },
    ],
    total_rows: 5,
    page_size: 25,
    rows: FIVE_PIECE_ROWS,
    report_id: 'stock_pieces',
    manifest_version: 1,
    context: {
      company_id: 'comp-1',
      branch_id: 'branch-1',
      outlet_id: null,
      financial_year_id: 'fy-1',
    },
    filters: { received: 'this_financial_year', quality: 'all' },
    watermark: '2025-07-05T12:00:00Z',
    expires_at: '2025-07-05T12:30:00Z',
  };
}

describe('T11 reportTabsStore (tabsWorkspace) & per-context workspaces', () => {
  const mockFetch = jest.fn();
  let originalFetch: typeof fetch;

  beforeEach(async () => {
    mockFetch.mockReset();
    mockSecureStoreBacking.clear();
    originalFetch = globalThis.fetch;
    globalThis.fetch = mockFetch as unknown as typeof fetch;
    setReportsTransportMode(null);
    resetMockReportsState();
    resetReportTabsStore();
    await sessionManager.logout();
    mockFetch.mockReset();
    mockSecureStoreBacking.clear();
  });

  afterEach(() => {
    setReportsTransportMode(null);
    resetMockReportsState();
    resetReportTabsStore();
    globalThis.fetch = originalFetch;
    jest.restoreAllMocks();
  });

  it('builds deterministic workspace keys per session & org context', () => {
    expect(buildWorkspaceContextKey(null, null)).toBe('anonymous::none');
    expect(
      buildWorkspaceContextKey('sid-1', {
        company: 'c1',
        branch: 'b1',
        outlet: null,
        financial_year: 'fy1',
      }),
    ).toBe('sid-1::c1|b1||fy1');
    expect(
      buildWorkspaceContextKey('sid-1', {
        company: 'c1',
        branch: 'b1',
        outlet: 'o2',
        financial_year: 'fy1',
      }),
    ).toBe('sid-1::c1|b1|o2|fy1');
  });

  it('opens, switches, caches full tab state, and closes tabs with adjacent tab selection', () => {
    const ctxKey = 'sid-1::c1|b1||fy1';
    const listener = jest.fn();
    const unsubscribe = reportTabsStore.subscribe(listener);

    reportTabsStore.openTab(ctxKey, {
      id: 'stock_pieces',
      name: 'Stock pieces',
      group_id: 'stock',
    });
    reportTabsStore.openTab(ctxKey, {
      id: 'dispatch_register',
      name: 'Dispatch register',
      group_id: 'sales',
    });

    let ws = reportTabsStore.getWorkspace(ctxKey);
    expect(ws.tabs.map((t) => t.reportId)).toEqual(['stock_pieces', 'dispatch_register']);
    expect(ws.activeReportId).toBe('dispatch_register');
    expect(listener).toHaveBeenCalledTimes(2);

    // Cache rich per-tab state on stock_pieces
    let sState = beginSearch(createInitialSearchState(), 1).state;
    sState = applySearchSuccess(sState, 1, makeSearchPayload('snap-tab-1'), 3);
    const prefs: ReportGridPreferencesResponse = {
      saved: { frozen: 1 },
      effective: {
        order: ['piece_no', 'quality'],
        widths: { piece_no: 140, quality: null },
        visibility: { piece_no: true, quality: true },
        frozen: 1,
        page_size: 10,
      },
      features: {
        resize: true,
        reorder: true,
        hide_show: true,
        freeze: true,
        page_size: true,
      },
    };
    const groupRes: SnapshotGroupResponse = {
      snapshot_id: 'snap-tab-1',
      dimensions: ['lot'],
      page: 1,
      pages: 1,
      page_size: 10,
      total_groups: 1,
      summary: [{ id: 'pieces', label: 'Pieces', op: 'count', value: 5 }],
      groups: [],
    };

    reportTabsStore.updateTabState(ctxKey, 'stock_pieces', {
      manifest: STOCK_PIECES_MANIFEST,
      filters: { received: 'this_financial_year', quality: ['Cotton 60'] },
      searchState: sState,
      pageState: {
        page: 2,
        pages: 3,
        pageSize: 10,
        currentId: 'P002',
        rows: FIVE_PIECE_ROWS.slice(0, 2),
        staleSnapshot: false,
      },
      preferences: prefs,
      viewMode: 'group',
      groupDimensions: ['lot'],
      groupResponse: groupRes,
      drillByGroupKey: {
        grpKey1: {
          snapshotId: 'snap-tab-1',
          page: 1,
          pages: 2,
          rows: FIVE_PIECE_ROWS,
        },
      },
    });

    // Switch back to stock_pieces & reopen without duplicating
    reportTabsStore.setActiveTab(ctxKey, 'stock_pieces');
    expect(reportTabsStore.getWorkspace(ctxKey).activeReportId).toBe('stock_pieces');
    reportTabsStore.openTab(ctxKey, {
      id: 'stock_pieces',
      name: 'Stock pieces',
      group_id: 'stock',
    });
    expect(reportTabsStore.getWorkspace(ctxKey).tabs).toHaveLength(2);

    const stockTab = reportTabsStore.getTab(ctxKey, 'stock_pieces');
    expect(stockTab?.filters).toEqual({ received: 'this_financial_year', quality: ['Cotton 60'] });
    expect(stockTab?.searchState?.result?.snapshot_id).toBe('snap-tab-1');
    expect(stockTab?.pageState?.currentId).toBe('P002');
    expect(stockTab?.preferences?.effective.frozen).toBe(1);
    expect(stockTab?.viewMode).toBe('group');
    expect(stockTab?.groupDimensions).toEqual(['lot']);
    expect(stockTab?.groupResponse?.snapshot_id).toBe('snap-tab-1');
    expect(stockTab?.drillByGroupKey?.grpKey1.pages).toBe(2);

    // Close active tab stock_pieces -> selects adjacent dispatch_register and clears stock_pieces data
    reportTabsStore.closeTabAndClearData(ctxKey, 'stock_pieces');
    ws = reportTabsStore.getWorkspace(ctxKey);
    expect(ws.tabs.map((t) => t.reportId)).toEqual(['dispatch_register']);
    expect(ws.activeReportId).toBe('dispatch_register');
    expect(reportTabsStore.getTab(ctxKey, 'stock_pieces')).toBeUndefined();

    // Reopening stock_pieces starts fresh with no stale cached state
    reportTabsStore.openTab(ctxKey, {
      id: 'stock_pieces',
      name: 'Stock pieces',
      group_id: 'stock',
    });
    const reopened = reportTabsStore.getTab(ctxKey, 'stock_pieces');
    expect(reopened?.searchState).toBeUndefined();
    expect(reopened?.pageState).toBeUndefined();
    expect(reopened?.groupResponse).toBeUndefined();

    // closeReport also closes and clears data; closing last tab sets activeReportId to null
    reportTabsStore.closeReport(ctxKey, 'stock_pieces');
    reportTabsStore.closeReport(ctxKey, 'dispatch_register');
    ws = reportTabsStore.getWorkspace(ctxKey);
    expect(ws.tabs).toEqual([]);
    expect(ws.activeReportId).toBeNull();

    unsubscribe();
  });

  it('maintains per-context workspace separation and clears ALL workspaces on logout or session change', async () => {
    await seedAuthenticatedSession(mockFetch, 'sid-ws-1');
    const ctxA = buildWorkspaceContextKey('sid-ws-1', {
      company: 'c1',
      branch: 'b1',
      outlet: null,
      financial_year: 'fy1',
    });
    const ctxB = buildWorkspaceContextKey('sid-ws-1', {
      company: 'c2',
      branch: 'b2',
      outlet: null,
      financial_year: 'fy1',
    });

    reportTabsStore.openTab(ctxA, {
      id: 'stock_pieces',
      name: 'Stock pieces',
      group_id: 'stock',
    });
    reportTabsStore.updateTabState(ctxA, 'stock_pieces', {
      filters: { quality: ['Cotton 60'] },
    });

    reportTabsStore.openTab(ctxB, {
      id: 'dispatch_register',
      name: 'Dispatch register',
      group_id: 'sales',
    });

    expect(reportTabsStore.getWorkspace(ctxA).tabs.map((t) => t.reportId)).toEqual([
      'stock_pieces',
    ]);
    expect(reportTabsStore.getTab(ctxA, 'stock_pieces')?.filters).toEqual({
      quality: ['Cotton 60'],
    });
    expect(reportTabsStore.getWorkspace(ctxB).tabs.map((t) => t.reportId)).toEqual([
      'dispatch_register',
    ]);

    // Logout wipes all workspaces -> fresh workspace
    const listener = jest.fn();
    const unsub = reportTabsStore.subscribe(listener);
    await sessionManager.logout();
    expect(reportTabsStore.getWorkspace(ctxA).tabs).toEqual([]);
    expect(reportTabsStore.getWorkspace(ctxB).tabs).toEqual([]);
    expect(listener).toHaveBeenCalled();
    unsub();

    // Session change (login with sid-ws-2 after sid-ws-1) also yields fresh workspace
    await seedAuthenticatedSession(mockFetch, 'sid-ws-1');
    reportTabsStore.openTab(ctxA, {
      id: 'stock_pieces',
      name: 'Stock pieces',
      group_id: 'stock',
    });
    await seedAuthenticatedSession(mockFetch, 'sid-ws-2');
    expect(reportTabsStore.getWorkspace(ctxA).tabs).toEqual([]);
  });

  it('reconcileWithVisibleReportIds removes revoked/deleted tabs and selects remaining adjacent tab', () => {
    const ctxKey = 'sid-1::c1|b1||fy1';
    reportTabsStore.openTab(ctxKey, {
      id: 'stock_pieces',
      name: 'Stock pieces',
      group_id: 'stock',
    });
    reportTabsStore.openTab(ctxKey, {
      id: 'dispatch_register',
      name: 'Dispatch register',
      group_id: 'sales',
    });
    reportTabsStore.openTab(ctxKey, {
      id: 'revoked_report',
      name: 'Revoked',
      group_id: 'sales',
    });
    expect(reportTabsStore.getWorkspace(ctxKey).activeReportId).toBe('revoked_report');

    reportTabsStore.reconcileWithVisibleReportIds(ctxKey, ['stock_pieces', 'dispatch_register']);
    const ws = reportTabsStore.getWorkspace(ctxKey);
    expect(ws.tabs.map((t) => t.reportId)).toEqual(['stock_pieces', 'dispatch_register']);
    expect(ws.activeReportId).toBe('dispatch_register');
    expect(reportTabsStore.getTab(ctxKey, 'revoked_report')).toBeUndefined();
  });
});

describe('T09 preferences & T10 grouping boundary unit contracts', () => {
  beforeEach(() => {
    setReportsTransportMode('mock');
    resetMockReportsState();
    resetReportTabsStore();
  });

  afterEach(() => {
    setReportsTransportMode(null);
    resetMockReportsState();
    resetReportTabsStore();
  });

  it('clamps effective.frozen to order.length and falls back to manifest visibility when evolution leaves zero visible columns', async () => {
    await reportsApi.patchPreferences('stock_pieces', {
      frozen: 3,
      visibility: {
        piece_no: false,
        quality: false,
        design: false,
        colour: false,
        lot: true,
        meters: false,
        received_on: false,
      },
    });

    // Manifest evolves to only 2 columns and drops 'lot' (the only visible column)
    mockReportsTransport.setManifestOverride('stock_pieces', {
      ...STOCK_PIECES_MANIFEST,
      columns: [
        { id: 'piece_no', label: 'Piece', type: 'text', unit: null, visible: true, width: null },
        { id: 'meters', label: 'Meters', type: 'decimal', unit: 'm', visible: true, width: null },
      ],
    });

    const prefs = await reportsApi.getPreferences('stock_pieces');
    expect(prefs.data.effective.order).toEqual(['piece_no', 'meters']);
    expect(prefs.data.effective.frozen).toBe(2); // clamped from 3 to order.length (2)
    expect(prefs.data.effective.visibility).toEqual({
      piece_no: true,
      meters: true,
    });
  });

  it('toggling individual grid.features only disables that part while leaving enabled parts editable', async () => {
    await reportsApi.patchPreferences('stock_pieces', {
      frozen: 2,
      widths: { piece_no: 150 },
    });

    mockReportsTransport.setManifestOverride('stock_pieces', {
      ...STOCK_PIECES_MANIFEST,
      grid: {
        ...STOCK_PIECES_MANIFEST.grid,
        features: {
          resize: true,
          reorder: true,
          hide_show: true,
          freeze: false,
          page_size: true,
        },
      },
    });

    const res = await reportsApi.getPreferences('stock_pieces');
    expect(res.data.saved.frozen).toBe(2);
    expect(res.data.effective.frozen).toBe(0);
    expect(res.data.effective.widths.piece_no).toBe(150);

    // Freeze cannot be changed or reset when disabled, but widths still works
    await expect(reportsApi.patchPreferences('stock_pieces', { frozen: 1 })).rejects.toMatchObject({
      status: 400,
      code: 'VALIDATION_ERROR',
    });
    const updated = await reportsApi.patchPreferences('stock_pieces', {
      widths: { piece_no: 180 },
    });
    expect(updated.data.effective.widths.piece_no).toBe(180);
    expect(updated.data.saved.frozen).toBe(2);
    expect(updated.data.effective.frozen).toBe(0);
  });

  it('enforces INLINE_MAX = 20 boundary (20 inline vs 21 drill) and group pagination with unchanged overall summary', async () => {
    const makeLotRows = (lot: string, count: number, meters: string): ReportResultRow[] =>
      Array.from({ length: count }, (_, i) => ({
        id: `${lot}-${i + 1}`,
        piece_no: `${lot}-${String(i + 1).padStart(3, '0')}`,
        quality: 'Cotton 60',
        design: 'D101',
        colour: 'Red',
        lot,
        party: 'Ramesh Traders',
        meters,
        received_on: '2025-06-01',
      }));

    // 20 rows in lot '001' (inline), 21 rows in lot '002' (drill), plus 10 more lots for paging
    const mixedRows: ReportResultRow[] = [
      ...makeLotRows('001', 20, '10.00'),
      ...makeLotRows('002', 21, '10.00'),
      ...Array.from({ length: 10 }, (_, i) => ({
        id: `extra-${i}`,
        piece_no: `Z-${i}`,
        quality: 'Cotton 60',
        design: 'D101',
        colour: 'Red',
        lot: `L${String(i + 10).padStart(2, '0')}`,
        party: 'Ramesh Traders',
        meters: '5.00',
        received_on: '2025-06-01',
      })),
    ];
    mockReportsTransport.setRowsOverride(mixedRows);

    const searchRes = await reportsApi.search('stock_pieces', {
      search_seq: 1,
      filters: { received: 'this_financial_year', quality: 'all' },
      page_size: 10,
    });

    const page1 = await reportsApi.group(searchRes.data.snapshot_id, {
      dimensions: ['lot'],
      page_size: 10,
      page: 1,
    });
    expect(page1.data.total_groups).toBe(12);
    expect(page1.data.pages).toBe(2);

    const grp001 = page1.data.groups.find((g) => g.values.lot === '001')!;
    expect(grp001.count).toBe(20);
    expect(grp001.drill).toBe(false);
    expect(grp001.pieces).toHaveLength(20);

    const grp002 = page1.data.groups.find((g) => g.values.lot === '002')!;
    expect(grp002.count).toBe(21);
    expect(grp002.drill).toBe(true);
    expect(grp002.pieces).toBeNull();
    expect(grp002.key).not.toContain('=');

    const page2 = await reportsApi.group(searchRes.data.snapshot_id, {
      dimensions: ['lot'],
      page_size: 10,
      page: 2,
    });
    expect(page2.data.groups).toHaveLength(2);
    expect(page2.data.summary).toEqual(page1.data.summary);

    // Multi-dimension dispatch_register grouping by ['party']
    const dispatchSearch = await reportsApi.search(DISPATCH_REGISTER_MANIFEST.id, {
      search_seq: 1,
      filters: { received: 'this_financial_year' },
    });
    const dispatchGrouped = await reportsApi.group(dispatchSearch.data.snapshot_id, {
      dimensions: ['party'],
      page_size: 25,
      page: 1,
    });
    expect(dispatchGrouped.data.total_groups).toBe(1);
    expect(dispatchGrouped.data.groups[0].values).toEqual({ party: 'Ramesh Traders' });
  });
});
