import React from 'react';
import { AccessibilityInfo, Appearance } from 'react-native';
import {
  act,
  cleanup,
  fireEvent,
  render,
  screen,
  waitFor,
  within,
} from '@testing-library/react-native';

import ReportsTabScreen from '../app/(tabs)/reports';
import ReportDetailScreen from '../app/reports/[id]';
import { AuthProvider } from '../src/auth/AuthContext';
import {
  ORG_SETUP_STORAGE_KEY,
  OrgSetupProvider,
  type OrganizationInfo,
} from '../src/auth/orgSetup';
import { SESSION_STORAGE_KEY, sessionManager } from '../src/auth/sessionManager';
import { contextManager, OrgContextProvider } from '../src/context';
import {
  DISPATCH_REGISTER_MANIFEST,
  FIVE_PIECE_ROWS,
  STOCK_PIECES_MANIFEST,
  makeLargeGroupFixtureRows,
} from '../src/reports/fixtures';
import { setReportsTransportMode } from '../src/reports/reportsApi';
import { resetReportSearchSeqStore } from '../src/reports/searchState';
import { buildWorkspaceContextKey, reportTabsStore, resetReportTabsStore } from '../src/reports';
import type {
  ReportCatalogueResponse,
  ReportGridPreferencesResponse,
  ReportManifest,
  ReportResultRow,
  ReportSearchResponse,
  SnapshotDrillResponse,
  SnapshotGroupResponse,
  SnapshotPageResponse,
} from '../src/reports/types';
import { ThemeProvider } from '../src/theme/ThemeContext';
import {
  mockRouter,
  mockSecureStore,
  mockSecureStoreBacking,
  mockUseLocalSearchParams,
} from '../jest.setup';
import { makeFakeJwt } from './auth.test';

const UUID_COMPANY_A = '11111111-1111-4111-8111-111111111111';
const UUID_COMPANY_B = '11111111-1111-4111-8111-222222222222';
const UUID_BRANCH_A = '22222222-2222-4222-8222-111111111111';
const UUID_FY_A = '44444444-4444-4444-8444-111111111111';

function jsonResponse(
  status: number,
  body: unknown,
  headers: Record<string, string> = {},
): Response {
  const responseHeaders = new Headers({
    'content-type': status >= 400 ? 'application/problem+json' : 'application/json',
    'Cache-Control': 'no-store',
    'X-Permission-Epoch': '1',
    ...headers,
  });
  return {
    ok: status >= 200 && status < 300,
    status,
    headers: responseHeaders,
    json: async () => body,
    text: async () => (typeof body === 'string' ? body : JSON.stringify(body)),
    clone() {
      return jsonResponse(status, body, headers);
    },
  } as unknown as Response;
}

function noContentResponse(headers: Record<string, string> = {}): Response {
  const responseHeaders = new Headers({
    'Cache-Control': 'no-store',
    'X-Permission-Epoch': '1',
    ...headers,
  });
  return {
    ok: true,
    status: 204,
    headers: responseHeaders,
    json: async () => {
      throw new Error('204 No Content has no JSON body');
    },
    text: async () => '',
    clone() {
      return noContentResponse(headers);
    },
  } as unknown as Response;
}

function problemResponse(
  status: number,
  code: string,
  detail = 'Error detail',
  requestId = 'req-m2-1',
  retryable = status === 503,
): Response {
  return jsonResponse(
    status,
    {
      type: `https://api.isolutions.example/problems/${code.toLowerCase()}`,
      title: code,
      status,
      code,
      detail,
      request_id: requestId,
      retryable,
    },
    { 'X-Request-ID': requestId },
  );
}

function seedStoredOrg(
  org: OrganizationInfo = {
    workspaceCode: 'site-a',
    displayName: 'Surat & Textile Demo Org',
    source: 'mock',
  },
) {
  mockSecureStoreBacking.set(ORG_SETUP_STORAGE_KEY, JSON.stringify(org));
}

function seedStoredSession(sid = 'sid-m2-1') {
  const access = makeFakeJwt({ sid });
  mockSecureStoreBacking.set(
    SESSION_STORAGE_KEY,
    JSON.stringify({
      access,
      refresh: `ref-${sid}`,
      sid,
      expiresAt: Date.now() + 300_000,
      rotationPending: false,
    }),
  );
}

async function renderWithAllProviders(ui: React.ReactElement) {
  const result = await render(
    <ThemeProvider initialMode="light">
      <AuthProvider>
        <OrgSetupProvider>
          <OrgContextProvider>{ui}</OrgContextProvider>
        </OrgSetupProvider>
      </AuthProvider>
    </ThemeProvider>,
  );
  await act(async () => {
    await Promise.resolve();
    await Promise.resolve();
    await Promise.resolve();
    await Promise.resolve();
  });
  return result;
}

function makeDefaultPreferences(manifest: ReportManifest): ReportGridPreferencesResponse {
  const features = manifest.grid.features ?? {
    resize: true,
    reorder: true,
    hide_show: true,
    freeze: true,
    page_size: true,
  };
  return {
    saved: {},
    effective: {
      order: manifest.columns.map((c) => c.id),
      widths: Object.fromEntries(manifest.columns.map((c) => [c.id, c.width])),
      visibility: Object.fromEntries(manifest.columns.map((c) => [c.id, c.visible])),
      frozen: 0,
      page_size: manifest.grid.page_size,
    },
    features,
  };
}

function makeFivePieceSearchResponse(
  overrides: Partial<ReportSearchResponse> = {},
): ReportSearchResponse {
  return {
    snapshot_id: 'snap-m2-1',
    summary: [
      { id: 'pieces', label: 'Pieces', op: 'count', value: 5 },
      { id: 'total_m', label: 'Total Meters', op: 'sum', column: 'meters', value: '534.25' },
      { id: 'avg_m', label: 'Avg Meters', op: 'avg', column: 'meters', value: '106.85' },
      { id: 'max_m', label: 'Max Meters', op: 'max', column: 'meters', value: '120.25' },
    ],
    total_rows: 5,
    page_size: 25,
    rows: FIVE_PIECE_ROWS,
    report_id: 'stock_pieces',
    manifest_version: 1,
    context: {
      company_id: UUID_COMPANY_A,
      branch_id: UUID_BRANCH_A,
      outlet_id: null,
      financial_year_id: UUID_FY_A,
    },
    filters: { received: 'this_financial_year', quality: 'all' },
    watermark: '2025-07-05T12:00:00Z',
    expires_at: new Date(Date.now() + 1_800_000).toISOString(),
    ...overrides,
  };
}

// These render full report screens and walk multi-step flows; shared CI runners need more than Jest's 5 s default.
jest.setTimeout(30000);

describe('MR1 M2 UI: T09 Grid/Prefs, T10 Group/Drill Tree, T11 Favourites/Recents/Tabs', () => {
  const mockFetch = jest.fn();
  let originalFetch: typeof fetch;

  beforeEach(async () => {
    mockFetch.mockReset();
    mockSecureStoreBacking.clear();
    mockSecureStore.getItemAsync.mockImplementation(
      async (key: string) => mockSecureStoreBacking.get(key) ?? null,
    );
    mockSecureStore.setItemAsync.mockImplementation(async (key: string, value: string) => {
      mockSecureStoreBacking.set(key, value);
    });
    mockSecureStore.deleteItemAsync.mockImplementation(async (key: string) => {
      mockSecureStoreBacking.delete(key);
    });
    jest.clearAllMocks();
    originalFetch = globalThis.fetch;
    globalThis.fetch = mockFetch as unknown as typeof fetch;
    setReportsTransportMode('live');
    resetReportSearchSeqStore();
    resetReportTabsStore();
    contextManager.resetContextState();
    await sessionManager.logout();
    mockFetch.mockReset();
    mockSecureStoreBacking.clear();
    jest.clearAllMocks();
    mockRouter.canGoBack.mockReturnValue(true);
    mockUseLocalSearchParams.mockReturnValue({ id: 'stock_pieces' });
    jest.spyOn(AccessibilityInfo, 'announceForAccessibility').mockImplementation(jest.fn());
    jest.spyOn(AccessibilityInfo, 'isReduceMotionEnabled').mockResolvedValue(false);
    jest
      .spyOn(AccessibilityInfo, 'addEventListener')
      .mockReturnValue({ remove: jest.fn() } as never);
    jest.spyOn(Appearance, 'getColorScheme').mockReturnValue('light');
  });

  afterEach(async () => {
    await cleanup();
    setReportsTransportMode(null);
    resetReportSearchSeqStore();
    resetReportTabsStore();
    contextManager.resetContextState();
    globalThis.fetch = originalFetch;
    jest.restoreAllMocks();
  });

  describe('T09 Grid Rendering, Paging, around & Preferences UI', () => {
    it('paginates with unchanged summary, preserves around across page_size change with server fallback, and handles 409 STALE_SNAPSHOT', async () => {
      seedStoredOrg();
      seedStoredSession('sid-t09-ui');

      const manifest: ReportManifest = {
        ...STOCK_PIECES_MANIFEST,
        grid: {
          page_size: 5,
          page_sizes: [5, 10, 25],
          default_sort: [{ column: 'piece_no', direction: 'asc' }],
          features: {
            resize: true,
            reorder: true,
            hide_show: true,
            freeze: true,
            page_size: true,
          },
        },
      };

      const rows12: ReportResultRow[] = Array.from({ length: 12 }, (_, idx) => ({
        ...FIVE_PIECE_ROWS[idx % FIVE_PIECE_ROWS.length],
        id: `P${String(idx + 1).padStart(3, '0')}`,
        piece_no: `P${String(idx + 1).padStart(3, '0')}`,
      }));

      const pageCalls: unknown[] = [];
      const patchCalls: unknown[] = [];
      let searchCount = 0;
      let prefsState = makeDefaultPreferences(manifest);
      let triggerStaleOnNextPage = false;

      mockFetch.mockImplementation(async (url: string, init?: RequestInit) => {
        if (url.endsWith('/api/v1/context')) {
          return jsonResponse(200, {
            state: 'selected',
            company: UUID_COMPANY_A,
            branch: UUID_BRANCH_A,
            outlet: null,
            financial_year: UUID_FY_A,
          });
        }
        if (url.endsWith('/manifest')) {
          return jsonResponse(200, manifest);
        }
        if (url.endsWith('/preferences')) {
          if (init?.method === 'PATCH') {
            const patch = JSON.parse(String(init.body)) as Record<string, unknown>;
            patchCalls.push(patch);
            const nextSaved = { ...prefsState.saved, ...patch };
            prefsState = {
              ...prefsState,
              saved: nextSaved,
              effective: {
                ...prefsState.effective,
                page_size:
                  typeof patch.page_size === 'number'
                    ? patch.page_size
                    : prefsState.effective.page_size,
              },
            };
            return jsonResponse(200, prefsState);
          }
          return jsonResponse(200, prefsState);
        }
        if (url.endsWith('/options')) {
          return jsonResponse(200, { values: ['Cotton 60'], truncated: false });
        }
        if (url.endsWith('/search')) {
          searchCount += 1;
          return jsonResponse(
            200,
            makeFivePieceSearchResponse({
              snapshot_id: `snap-${searchCount}`,
              total_rows: 12,
              page_size: 5,
              rows: rows12.slice(0, 5),
            }),
          );
        }
        if (url.endsWith('/page')) {
          if (triggerStaleOnNextPage) {
            triggerStaleOnNextPage = false;
            return problemResponse(409, 'STALE_SNAPSHOT', 'Snapshot expired', 'req-409-ui', false);
          }
          const body = JSON.parse(String(init?.body)) as {
            page_size: number;
            page?: number;
            around?: string;
          };
          pageCalls.push(body);
          if (body.around !== undefined) {
            const resp: SnapshotPageResponse = {
              snapshot_id: 'snap-1',
              page: 1,
              pages: 1,
              page_size: body.page_size,
              total_rows: 12,
              current_id: 'P003', // server fallback from P002 -> next live P003
              summary: makeFivePieceSearchResponse().summary,
              rows: rows12,
            };
            return jsonResponse(200, resp);
          }
          const page = body.page ?? 1;
          const start = (page - 1) * body.page_size;
          const resp: SnapshotPageResponse = {
            snapshot_id: 'snap-1',
            page,
            pages: Math.ceil(12 / body.page_size),
            page_size: body.page_size,
            total_rows: 12,
            current_id: null,
            summary: makeFivePieceSearchResponse().summary,
            rows: rows12.slice(start, start + body.page_size),
          };
          return jsonResponse(200, resp);
        }
        return problemResponse(404, 'NOT_FOUND');
      });

      await renderWithAllProviders(<ReportDetailScreen />);
      await waitFor(() => {
        expect(screen.getByTestId('report-search-button')).toBeTruthy();
      });

      await fireEvent.press(screen.getByTestId('report-search-button'));
      await waitFor(() => {
        expect(screen.getByTestId('report-grid-view')).toBeTruthy();
      });

      expect(screen.getByText('5')).toBeTruthy();
      expect(screen.getByText('534.25 m')).toBeTruthy();
      expect(screen.getByText(/106\.85/)).toBeTruthy();
      expect(screen.getByText(/Page 1 of 3/)).toBeTruthy();

      // Select P001 as current record
      await fireEvent.press(screen.getByTestId('report-grid-row-P001'));
      expect(screen.getByTestId('report-grid-row-P001').props.accessibilityState?.selected).toBe(
        true,
      );

      // Next page calls POST /page with { page_size: 5, page: 2 }, sets current_id: null, keeps summary unchanged
      await fireEvent.press(screen.getByTestId('report-page-next'));
      await waitFor(() => {
        expect(screen.getByText(/Page 2 of 3/)).toBeTruthy();
      });
      expect(pageCalls[0]).toEqual({ page_size: 5, page: 2 });
      expect(screen.getByText('P006')).toBeTruthy();
      expect(screen.getByText('534.25 m')).toBeTruthy();

      // Prev page returns to page 1 with current_id null (P001 no longer selected)
      await fireEvent.press(screen.getByTestId('report-page-prev'));
      await waitFor(() => {
        expect(screen.getByText(/Page 1 of 3/)).toBeTruthy();
      });
      expect(pageCalls[1]).toEqual({ page_size: 5, page: 1 });
      expect(screen.getByTestId('report-grid-row-P001').props.accessibilityState?.selected).toBe(
        false,
      );

      // Select P002, open prefs panel, change page_size -> PATCH /preferences + POST /page with around: 'P002'
      await fireEvent.press(screen.getByTestId('report-grid-row-P002'));
      await fireEvent.press(screen.getByTestId('report-grid-prefs-toggle'));
      await waitFor(() => {
        expect(screen.getByTestId('report-grid-prefs-panel')).toBeTruthy();
      });

      await fireEvent.press(screen.getByTestId('pref-page-size-25'));
      await waitFor(() => {
        expect(screen.getByText(/Page 1 of 1/)).toBeTruthy();
      });
      expect(patchCalls).toContainEqual({ page_size: 25 });
      expect(pageCalls[2]).toEqual({ page_size: 25, around: 'P002' });
      // Server fallback P002 -> P003 is highlighted
      expect(screen.getByTestId('report-grid-row-P003').props.accessibilityState?.selected).toBe(
        true,
      );

      // 409 STALE_SNAPSHOT on /page -> shows stale banner without crashing or stale rows, preserves saved prefs, re-searches on action
      await fireEvent.press(screen.getByTestId('pref-page-size-10'));
      await waitFor(() => {
        expect(screen.getByText(/Showing 12 of 12/)).toBeTruthy();
      });
      triggerStaleOnNextPage = true;
      await fireEvent.press(screen.getByTestId('pref-page-size-5'));
      await waitFor(() => {
        expect(screen.getByTestId('report-stale-snapshot-banner')).toBeTruthy();
      });
      expect(screen.queryByTestId('report-grid-row-P001')).toBeNull();
      expect(prefsState.saved.page_size).toBe(5);

      // Prompted Search again button triggers fresh search
      const banner = screen.getByTestId('report-stale-snapshot-banner');
      await fireEvent.press(within(banner).getByRole('button'));
      await waitFor(() => {
        expect(searchCount).toBe(2);
      });
    });

    it('manages whole-part grid preferences, frozen leading pane isolation, per-part null resets without Reset All, and disabled grid.features', async () => {
      seedStoredOrg();
      seedStoredSession('sid-t09-prefs');

      let currentManifest: ReportManifest = {
        ...STOCK_PIECES_MANIFEST,
        grid: {
          page_size: 25,
          page_sizes: [10, 25],
          default_sort: [{ column: 'piece_no', direction: 'asc' }],
          features: {
            resize: true,
            reorder: true,
            hide_show: true,
            freeze: true,
            page_size: true,
          },
        },
      };

      let prefsState = makeDefaultPreferences(currentManifest);
      const patchBodies: Record<string, unknown>[] = [];
      const searchBodies: Record<string, unknown>[] = [];

      mockFetch.mockImplementation(async (url: string, init?: RequestInit) => {
        if (url.endsWith('/api/v1/context')) {
          return jsonResponse(200, {
            state: 'selected',
            company: UUID_COMPANY_A,
            branch: UUID_BRANCH_A,
            outlet: null,
            financial_year: UUID_FY_A,
          });
        }
        if (url.endsWith('/manifest')) {
          return jsonResponse(200, currentManifest);
        }
        if (url.endsWith('/preferences')) {
          if (init?.method === 'PATCH') {
            const patch = JSON.parse(String(init.body)) as Record<string, unknown>;
            patchBodies.push(patch);
            const saved = { ...prefsState.saved };
            const effective = { ...prefsState.effective };
            if ('widths' in patch) {
              if (patch.widths === null) {
                delete saved.widths;
                effective.widths = Object.fromEntries(
                  currentManifest.columns.map((c) => [c.id, c.width]),
                );
              } else {
                saved.widths = patch.widths as Record<string, number>;
                effective.widths = {
                  ...Object.fromEntries(currentManifest.columns.map((c) => [c.id, c.width])),
                  ...saved.widths,
                };
              }
            }
            if ('visibility' in patch) {
              if (patch.visibility === null) {
                delete saved.visibility;
                effective.visibility = Object.fromEntries(
                  currentManifest.columns.map((c) => [c.id, c.visible]),
                );
              } else {
                saved.visibility = patch.visibility as Record<string, boolean>;
                effective.visibility = {
                  ...Object.fromEntries(currentManifest.columns.map((c) => [c.id, c.visible])),
                  ...saved.visibility,
                };
              }
            }
            if ('order' in patch) {
              if (patch.order === null) {
                delete saved.order;
                effective.order = currentManifest.columns.map((c) => c.id);
              } else {
                saved.order = patch.order as string[];
                effective.order = saved.order;
              }
            }
            if ('frozen' in patch) {
              if (patch.frozen === null) {
                delete saved.frozen;
                effective.frozen = 0;
              } else {
                saved.frozen = patch.frozen as number;
                effective.frozen = saved.frozen;
              }
            }
            if ('page_size' in patch) {
              if (patch.page_size === null) {
                delete saved.page_size;
                effective.page_size = currentManifest.grid.page_size;
              } else {
                saved.page_size = patch.page_size as number;
                effective.page_size = saved.page_size;
              }
            }
            prefsState = { saved, effective, features: currentManifest.grid.features! };
          }
          return jsonResponse(200, prefsState);
        }
        if (url.endsWith('/options')) {
          return jsonResponse(200, { values: ['Cotton 60'], truncated: false });
        }
        if (url.endsWith('/search')) {
          searchBodies.push(JSON.parse(String(init?.body)) as Record<string, unknown>);
          return jsonResponse(200, makeFivePieceSearchResponse());
        }
        return problemResponse(404, 'NOT_FOUND');
      });

      await renderWithAllProviders(<ReportDetailScreen />);
      await waitFor(() => {
        expect(screen.getByTestId('report-search-button')).toBeTruthy();
      });

      // Pre-search page_size change patches /preferences only (never /page)
      await fireEvent.press(screen.getByTestId('report-grid-prefs-toggle'));
      await waitFor(() => {
        expect(screen.getByTestId('report-grid-prefs-panel')).toBeTruthy();
      });
      expect(screen.queryByText(/reset all/i)).toBeNull();

      await fireEvent.press(screen.getByTestId('pref-page-size-10'));
      await waitFor(() => {
        expect(patchBodies).toContainEqual({ page_size: 10 });
      });

      // Search uses effective.page_size (10)
      await fireEvent.press(screen.getByTestId('report-search-button'));
      await waitFor(() => {
        expect(screen.getByTestId('report-grid-view')).toBeTruthy();
      });
      expect(searchBodies[0].page_size).toBe(10);

      // Width resize uses 120 fallback -> +20 = 140
      await fireEvent.press(screen.getByTestId('pref-col-width-inc-piece_no'));
      await waitFor(() => {
        expect(
          patchBodies.some((b) => (b.widths as Record<string, number>)?.piece_no === 140),
        ).toBe(true);
      });

      // Reorder moves piece_no right
      await fireEvent.press(screen.getByTestId('pref-col-move-right-piece_no'));
      await waitFor(() => {
        expect(
          patchBodies.some(
            (b) => Array.isArray(b.order) && b.order[0] === 'quality' && b.order[1] === 'piece_no',
          ),
        ).toBe(true);
      });

      // Freeze 1 leading column: pinned pane renders ONLY col0 ('quality'), scroll pane renders col1..end ('piece_no'...)
      await fireEvent.press(screen.getByTestId('pref-frozen-1'));
      await waitFor(() => {
        expect(patchBodies).toContainEqual({ frozen: 1 });
      });
      const frozenPane = screen.getByTestId('report-grid-frozen-pane');
      const scrollPane = screen.getByTestId('report-grid-scroll-pane');
      expect(within(frozenPane).getByTestId('report-grid-cell-P001-quality')).toBeTruthy();
      expect(within(frozenPane).queryByTestId('report-grid-cell-P001-piece_no')).toBeNull();
      expect(within(scrollPane).getByTestId('report-grid-cell-P001-piece_no')).toBeTruthy();
      expect(within(scrollPane).queryByTestId('report-grid-cell-P001-quality')).toBeNull();
      expect(screen.getAllByTestId('report-grid-cell-P001-quality')).toHaveLength(1);

      // Hide all except last visible column -> last visible toggle must be disabled
      for (const colId of ['piece_no', 'design', 'colour', 'lot', 'meters', 'received_on']) {
        await fireEvent.press(screen.getByTestId(`pref-col-visibility-${colId}`));
      }
      await waitFor(() => {
        expect(
          screen.getByTestId('pref-col-visibility-quality').props.accessibilityState?.disabled,
        ).toBe(true);
      });

      // Independent per-part resets (NO Reset All)
      await fireEvent.press(screen.getByTestId('pref-reset-visibility'));
      await fireEvent.press(screen.getByTestId('pref-reset-order'));
      await fireEvent.press(screen.getByTestId('pref-reset-widths'));
      await fireEvent.press(screen.getByTestId('pref-reset-freeze'));
      await fireEvent.press(screen.getByTestId('pref-reset-page-size'));
      await waitFor(() => {
        expect(patchBodies).toContainEqual({ visibility: null });
        expect(patchBodies).toContainEqual({ order: null });
        expect(patchBodies).toContainEqual({ widths: null });
        expect(patchBodies).toContainEqual({ frozen: null });
        expect(patchBodies).toContainEqual({ page_size: null });
      });

      // Disabled grid.features: hides/disables edit controls + reset buttons and Search uses manifest default page_size
      await cleanup();
      currentManifest = {
        ...STOCK_PIECES_MANIFEST,
        grid: {
          page_size: 25,
          page_sizes: [10, 25],
          default_sort: [{ column: 'piece_no', direction: 'asc' }],
          features: {
            resize: false,
            reorder: false,
            hide_show: false,
            freeze: false,
            page_size: false,
          },
        },
      };
      prefsState = {
        saved: { page_size: 10, frozen: 2 },
        effective: {
          order: currentManifest.columns.map((c) => c.id),
          widths: Object.fromEntries(currentManifest.columns.map((c) => [c.id, c.width])),
          visibility: Object.fromEntries(currentManifest.columns.map((c) => [c.id, c.visible])),
          frozen: 0,
          page_size: 25,
        },
        features: currentManifest.grid.features!,
      };
      searchBodies.length = 0;

      await renderWithAllProviders(<ReportDetailScreen />);
      await waitFor(() => {
        expect(screen.getByTestId('report-search-button')).toBeTruthy();
      });
      await fireEvent.press(screen.getByTestId('report-grid-prefs-toggle'));

      // Disabled feature controls & reset buttons are hidden or disabled
      for (const id of [
        'pref-col-width-inc-piece_no',
        'pref-col-move-right-piece_no',
        'pref-col-visibility-piece_no',
        'pref-frozen-1',
        'pref-page-size-10',
        'pref-reset-widths',
        'pref-reset-order',
        'pref-reset-visibility',
        'pref-reset-freeze',
        'pref-reset-page-size',
      ]) {
        const el = screen.queryByTestId(id);
        if (el !== null) {
          expect(el.props.accessibilityState?.disabled).toBe(true);
        }
      }

      await fireEvent.press(screen.getByTestId('report-search-button'));
      await waitFor(() => {
        expect(searchBodies.length).toBe(1);
      });
      expect(searchBodies[0].page_size).toBe(25);
    });
  });

  describe('T10 Tree Rendering, 5-Piece by Lot, Inline Pieces & Drill', () => {
    it('disables Group when manifest.group_by is empty, renders 5-piece fixture grouped by lot with exact totals & inline pieces, and clears stale groups on dimension change', async () => {
      seedStoredOrg();
      seedStoredSession('sid-t10-lot');

      let activeManifest: ReportManifest = {
        ...DISPATCH_REGISTER_MANIFEST,
        group_by: [],
      };
      const groupBodies: Record<string, unknown>[] = [];

      mockFetch.mockImplementation(async (url: string, init?: RequestInit) => {
        if (url.endsWith('/api/v1/context')) {
          return jsonResponse(200, {
            state: 'selected',
            company: UUID_COMPANY_A,
            branch: UUID_BRANCH_A,
            outlet: null,
            financial_year: UUID_FY_A,
          });
        }
        if (url.endsWith('/manifest')) {
          return jsonResponse(200, activeManifest);
        }
        if (url.endsWith('/preferences')) {
          return jsonResponse(200, {
            ...makeDefaultPreferences(activeManifest),
            effective: {
              ...makeDefaultPreferences(activeManifest).effective,
              visibility: {
                ...makeDefaultPreferences(activeManifest).effective.visibility,
                colour: false, // verify group inline pieces respect effective.visibility
              },
            },
          });
        }
        if (url.endsWith('/options')) {
          return jsonResponse(200, { values: ['Cotton 60'], truncated: false });
        }
        if (url.endsWith('/search')) {
          return jsonResponse(
            200,
            makeFivePieceSearchResponse({
              rows: FIVE_PIECE_ROWS.map((r) =>
                r.piece_no === 'P001' ? { ...r, design: null } : r,
              ),
            }),
          );
        }
        if (url.endsWith('/group')) {
          groupBodies.push(JSON.parse(String(init?.body)) as Record<string, unknown>);
          const resp: SnapshotGroupResponse = {
            snapshot_id: 'snap-m2-1',
            dimensions: ['lot'],
            page: 1,
            pages: 1,
            page_size: 25,
            total_groups: 3,
            summary: makeFivePieceSearchResponse().summary,
            groups: [
              {
                key: 'k-007',
                values: { lot: '007' },
                count: 2,
                summary: [
                  { id: 'pieces', label: 'Pieces', op: 'count', value: 2 },
                  {
                    id: 'total_m',
                    label: 'Total Meters',
                    op: 'sum',
                    column: 'meters',
                    value: '204.00',
                  },
                  {
                    id: 'avg_m',
                    label: 'Avg Meters',
                    op: 'avg',
                    column: 'meters',
                    value: '102.00',
                  },
                  {
                    id: 'max_m',
                    label: 'Max Meters',
                    op: 'max',
                    column: 'meters',
                    value: '102.50',
                  },
                ],
                pieces: [{ ...FIVE_PIECE_ROWS[0], design: null }, FIVE_PIECE_ROWS[1]],
                drill: false,
              },
              {
                key: 'k-010',
                values: { lot: '010' },
                count: 2,
                summary: [
                  { id: 'pieces', label: 'Pieces', op: 'count', value: 2 },
                  {
                    id: 'total_m',
                    label: 'Total Meters',
                    op: 'sum',
                    column: 'meters',
                    value: '210.00',
                  },
                  {
                    id: 'avg_m',
                    label: 'Avg Meters',
                    op: 'avg',
                    column: 'meters',
                    value: '105.00',
                  },
                  {
                    id: 'max_m',
                    label: 'Max Meters',
                    op: 'max',
                    column: 'meters',
                    value: '109.00',
                  },
                ],
                pieces: [FIVE_PIECE_ROWS[2], FIVE_PIECE_ROWS[3]],
                drill: false,
              },
              {
                key: 'k-011',
                values: { lot: '011' },
                count: 1,
                summary: [
                  { id: 'pieces', label: 'Pieces', op: 'count', value: 1 },
                  {
                    id: 'total_m',
                    label: 'Total Meters',
                    op: 'sum',
                    column: 'meters',
                    value: '120.25',
                  },
                  {
                    id: 'avg_m',
                    label: 'Avg Meters',
                    op: 'avg',
                    column: 'meters',
                    value: '120.25',
                  },
                  {
                    id: 'max_m',
                    label: 'Max Meters',
                    op: 'max',
                    column: 'meters',
                    value: '120.25',
                  },
                ],
                pieces: [FIVE_PIECE_ROWS[4]],
                drill: false,
              },
            ],
          };
          return jsonResponse(200, resp);
        }
        return problemResponse(404, 'NOT_FOUND');
      });

      // Empty group_by disables Group button
      await renderWithAllProviders(<ReportDetailScreen />);
      await waitFor(() => {
        expect(screen.getByTestId('report-search-button')).toBeTruthy();
      });
      await fireEvent.press(screen.getByTestId('report-search-button'));
      await waitFor(() => {
        expect(screen.getByTestId('report-view-mode-group')).toBeTruthy();
      });
      expect(screen.getByTestId('report-view-mode-group').props.accessibilityState?.disabled).toBe(
        true,
      );

      // Stock pieces with group_by including 'lot'
      await cleanup();
      activeManifest = STOCK_PIECES_MANIFEST;
      await renderWithAllProviders(<ReportDetailScreen />);
      await waitFor(() => {
        expect(screen.getByTestId('report-search-button')).toBeTruthy();
      });
      await fireEvent.press(screen.getByTestId('report-search-button'));
      await waitFor(() => {
        expect(screen.getByTestId('report-view-mode-group')).toBeTruthy();
      });

      await fireEvent.press(screen.getByTestId('report-view-mode-group'));
      await waitFor(() => {
        expect(screen.getByTestId('report-group-tree-view')).toBeTruthy();
      });

      await fireEvent.press(screen.getByTestId('group-dim-chip-lot'));
      await fireEvent.press(screen.getByTestId('group-apply-button'));

      await waitFor(() => {
        expect(screen.getByTestId('group-node-k-007')).toBeTruthy();
      });
      expect(groupBodies[0]).toEqual({
        dimensions: ['lot'],
        page_size: 25,
        page: 1,
      });

      // Overall summary & 3 group headers with exact totals
      expect(screen.getByText('534.25 m')).toBeTruthy();
      expect(screen.getByText(/106\.85/)).toBeTruthy();
      expect(
        within(screen.getByTestId('group-node-k-007')).getAllByText(/204\.00/).length,
      ).toBeGreaterThanOrEqual(1);
      expect(
        within(screen.getByTestId('group-node-k-010')).getAllByText(/210\.00/).length,
      ).toBeGreaterThanOrEqual(1);
      expect(
        within(screen.getByTestId('group-node-k-011')).getAllByText(/120\.25/).length,
      ).toBeGreaterThanOrEqual(1);

      // Expand lot '007' and '010' -> inline pieces preserve '007', '101.00', '—' for null, and hide invisible 'colour'
      await fireEvent.press(screen.getByTestId('group-node-k-007'));
      await fireEvent.press(screen.getByTestId('group-node-k-010'));
      await waitFor(() => {
        expect(screen.getByTestId('group-piece-row-k-007-P001')).toBeTruthy();
        expect(screen.getByTestId('group-piece-row-k-010-P003')).toBeTruthy();
      });
      expect(screen.getByText('101.00')).toBeTruthy();
      expect(screen.getAllByText('—').length).toBeGreaterThanOrEqual(1);
      expect(screen.queryByText('Red')).toBeNull(); // colour hidden via effective.visibility

      // Changing selected dimension clears stale groupResponse
      await fireEvent.press(screen.getByTestId('group-dim-chip-quality'));
      expect(screen.queryByTestId('group-node-k-007')).toBeNull();
    });

    it('drills large groups (> 20 pieces) with pagination, and handles empty groups, 503 SEARCH_TIMEOUT & 409 STALE_SNAPSHOT', async () => {
      seedStoredOrg();
      seedStoredSession('sid-t10-drill');

      const largeRows = makeLargeGroupFixtureRows(25);
      let groupMode: 'drill' | 'empty' | 'timeout' | 'stale' = 'drill';
      const drillCalls: unknown[] = [];

      mockFetch.mockImplementation(async (url: string, init?: RequestInit) => {
        if (url.endsWith('/api/v1/context')) {
          return jsonResponse(200, {
            state: 'selected',
            company: UUID_COMPANY_A,
            branch: UUID_BRANCH_A,
            outlet: null,
            financial_year: UUID_FY_A,
          });
        }
        if (url.endsWith('/manifest')) {
          return jsonResponse(200, STOCK_PIECES_MANIFEST);
        }
        if (url.endsWith('/preferences')) {
          return jsonResponse(200, {
            ...makeDefaultPreferences(STOCK_PIECES_MANIFEST),
            effective: {
              ...makeDefaultPreferences(STOCK_PIECES_MANIFEST).effective,
              page_size: 10,
            },
          });
        }
        if (url.endsWith('/options')) {
          return jsonResponse(200, { values: ['Cotton 60'], truncated: false });
        }
        if (url.endsWith('/search')) {
          return jsonResponse(
            200,
            makeFivePieceSearchResponse({
              total_rows: 25,
              page_size: 10,
              rows: largeRows.slice(0, 10),
            }),
          );
        }
        if (url.endsWith('/group')) {
          if (groupMode === 'empty') {
            return jsonResponse(200, {
              snapshot_id: 'snap-m2-1',
              dimensions: ['lot'],
              page: 1,
              pages: 1,
              page_size: 10,
              total_groups: 0,
              summary: makeFivePieceSearchResponse().summary,
              groups: [],
            });
          }
          if (groupMode === 'timeout') {
            return problemResponse(503, 'SEARCH_TIMEOUT', 'Timed out', 'req-503-grp', true);
          }
          if (groupMode === 'stale') {
            return problemResponse(409, 'STALE_SNAPSHOT', 'Expired', 'req-409-grp', false);
          }
          const resp: SnapshotGroupResponse = {
            snapshot_id: 'snap-m2-1',
            dimensions: ['lot'],
            page: 1,
            pages: 1,
            page_size: 10,
            total_groups: 1,
            summary: [{ id: 'pieces', label: 'Pieces', op: 'count', value: 25 }],
            groups: [
              {
                key: 'k-big',
                values: { lot: '007' },
                count: 25,
                summary: [{ id: 'pieces', label: 'Pieces', op: 'count', value: 25 }],
                pieces: null,
                drill: true,
              },
            ],
          };
          return jsonResponse(200, resp);
        }
        if (url.endsWith('/drill')) {
          const body = JSON.parse(String(init?.body)) as {
            group_key: string;
            page_size: number;
            page: number;
          };
          drillCalls.push(body);
          const start = (body.page - 1) * body.page_size;
          const resp: SnapshotDrillResponse = {
            snapshot_id: 'snap-m2-1',
            group: { key: body.group_key, values: { lot: '007' }, count: 25 },
            page: body.page,
            pages: Math.ceil(25 / body.page_size),
            page_size: body.page_size,
            rows: largeRows.slice(start, start + body.page_size),
          };
          return jsonResponse(200, resp);
        }
        return problemResponse(404, 'NOT_FOUND');
      });

      await renderWithAllProviders(<ReportDetailScreen />);
      await waitFor(() => {
        expect(screen.getByTestId('report-search-button')).toBeTruthy();
      });
      await fireEvent.press(screen.getByTestId('report-search-button'));
      await waitFor(() => {
        expect(screen.getByTestId('report-view-mode-group')).toBeTruthy();
      });
      await fireEvent.press(screen.getByTestId('report-view-mode-group'));
      await fireEvent.press(screen.getByTestId('group-dim-chip-lot'));
      await fireEvent.press(screen.getByTestId('group-apply-button'));

      await waitFor(() => {
        expect(screen.getByTestId('group-node-k-big')).toBeTruthy();
      });

      // Expanding drillable group triggers POST /drill page 1
      await fireEvent.press(screen.getByTestId('group-node-k-big'));
      await waitFor(() => {
        expect(screen.getByTestId('group-piece-row-k-big-P001')).toBeTruthy();
      });
      expect(drillCalls[0]).toEqual({ group_key: 'k-big', page_size: 10, page: 1 });
      expect(screen.getByTestId('group-drill-page-k-big')).toBeTruthy();
      expect(screen.getByText(/Page 1 of 3/)).toBeTruthy();

      // Next drill page -> page 2
      await fireEvent.press(screen.getByTestId('group-drill-next-k-big'));
      await waitFor(() => {
        expect(screen.getByTestId('group-piece-row-k-big-P011')).toBeTruthy();
      });
      expect(drillCalls[1]).toEqual({ group_key: 'k-big', page_size: 10, page: 2 });

      // Empty groups -> empty StateBanner
      groupMode = 'empty';
      await fireEvent.press(screen.getByTestId('group-apply-button'));
      await waitFor(() => {
        expect(screen.getByTestId('report-group-empty')).toBeTruthy();
      });

      // 503 SEARCH_TIMEOUT -> error banner
      groupMode = 'timeout';
      await fireEvent.press(screen.getByTestId('group-apply-button'));
      await waitFor(() => {
        expect(screen.getByTestId('report-group-error')).toBeTruthy();
      });

      // 409 STALE_SNAPSHOT -> stale snapshot banner
      groupMode = 'stale';
      await fireEvent.press(screen.getByTestId('group-apply-button'));
      await waitFor(() => {
        expect(screen.getByTestId('report-stale-snapshot-banner')).toBeTruthy();
      });
    });
  });

  describe('T11 Favourites, Recents, Focus Refresh & Open Tabs Workspace UI', () => {
    it('renders Favourites, Recents, star/unstar toggle, non-blocking POST /opened, and refreshes catalogue on focus return', async () => {
      seedStoredOrg();
      seedStoredSession('sid-t11-list');

      let catalogueGetCount = 0;
      let isStarred = true;
      const favRequests: { method: string; url: string }[] = [];
      const openedCalls: string[] = [];

      mockFetch.mockImplementation(async (url: string, init?: RequestInit) => {
        if (url.endsWith('/api/v1/context')) {
          return jsonResponse(200, {
            state: 'selected',
            company: UUID_COMPANY_A,
            branch: UUID_BRANCH_A,
            outlet: null,
            financial_year: UUID_FY_A,
          });
        }
        if (url.endsWith('/api/v1/reports')) {
          catalogueGetCount += 1;
          const cat: ReportCatalogueResponse = {
            groups: [
              {
                id: 'stock',
                name: 'Stock',
                reports: [{ id: 'stock_pieces', name: 'Stock pieces', version: 1 }],
              },
              {
                id: 'sales',
                name: 'Sales',
                reports: [{ id: 'dispatch_register', name: 'Dispatch register', version: 1 }],
              },
            ],
            favourites: isStarred
              ? [{ id: 'stock_pieces', name: 'Stock pieces', version: 1, group_id: 'stock' }]
              : [],
            recents:
              catalogueGetCount > 1
                ? [
                    {
                      id: 'dispatch_register',
                      name: 'Dispatch register',
                      version: 1,
                      group_id: 'sales',
                    },
                  ]
                : [
                    {
                      id: 'stock_pieces',
                      name: 'Stock pieces',
                      version: 1,
                      group_id: 'stock',
                    },
                  ],
          };
          return jsonResponse(200, cat);
        }
        if (url.endsWith('/favourite')) {
          const method = init?.method ?? 'GET';
          favRequests.push({ method, url });
          isStarred = method === 'PUT';
          return noContentResponse();
        }
        if (url.endsWith('/opened')) {
          openedCalls.push(url);
          return noContentResponse();
        }
        return problemResponse(404, 'NOT_FOUND');
      });

      await renderWithAllProviders(<ReportsTabScreen />);
      await waitFor(() => {
        expect(screen.getByTestId('reports-favourites-section')).toBeTruthy();
        expect(screen.getByTestId('reports-recents-section')).toBeTruthy();
      });
      // Initial mount fetches GET /reports once
      expect(catalogueGetCount).toBe(1);
      expect(screen.getByTestId('report-favourite-item-stock_pieces')).toBeTruthy();
      expect(screen.getByTestId('report-recent-item-stock_pieces')).toBeTruthy();

      // Unstar stock_pieces via DELETE /favourite
      await fireEvent.press(screen.getByTestId('report-star-stock_pieces'));
      await waitFor(() => {
        expect(favRequests).toContainEqual(
          expect.objectContaining({
            method: 'DELETE',
            url: expect.stringMatching(/stock_pieces\/favourite$/),
          }),
        );
      });

      // Star dispatch_register via PUT /favourite
      await fireEvent.press(screen.getByTestId('report-star-dispatch_register'));
      await waitFor(() => {
        expect(favRequests).toContainEqual(
          expect.objectContaining({
            method: 'PUT',
            url: expect.stringMatching(/dispatch_register\/favourite$/),
          }),
        );
      });

      // Tapping a report opens tab, fires POST /opened non-blockingly, and navigates
      await fireEvent.press(screen.getByTestId('report-item-dispatch_register'));
      expect(mockRouter.push).toHaveBeenCalledWith('/reports/dispatch_register');
      await waitFor(() => {
        expect(openedCalls.some((u) => u.endsWith('/dispatch_register/opened'))).toBe(true);
      });
      expect(screen.getByTestId('open-tab-chip-dispatch_register')).toBeTruthy();

      // Focus return refreshes catalogue & recents
      // eslint-disable-next-line @typescript-eslint/no-require-imports
      const expoRouter = require('expo-router') as { useFocusEffect: jest.Mock };
      const lastFocusCb = expoRouter.useFocusEffect.mock.calls.at(-1)?.[0] as
        (() => void) | undefined;
      expect(lastFocusCb).toBeDefined();
      await act(async () => {
        lastFocusCb?.();
        await Promise.resolve();
        await Promise.resolve();
      });
      await waitFor(() => {
        expect(catalogueGetCount).toBe(2);
      });
      expect(screen.getByTestId('report-recent-item-dispatch_register')).toBeTruthy();
    });

    it('switches/closes open tabs with cached state hydration, clears on manifest bump/logout, separates contexts, and auto-closes on 404 (while GET /preferences 404 degrades gracefully)', async () => {
      seedStoredOrg();
      seedStoredSession('sid-t11-tabs');

      let activeCompany = UUID_COMPANY_A;
      let stockManifestVersion = 1;
      let prefsStatus: 200 | 404 = 404; // verify GET /preferences 404 degrades gracefully!
      let searchFail404 = false;

      const ctxKeyA = buildWorkspaceContextKey('sid-t11-tabs', {
        company: UUID_COMPANY_A,
        branch: UUID_BRANCH_A,
        outlet: null,
        financial_year: UUID_FY_A,
      });

      reportTabsStore.openTab(ctxKeyA, {
        id: 'stock_pieces',
        name: 'Stock pieces',
        group_id: 'stock',
      });
      reportTabsStore.openTab(ctxKeyA, {
        id: 'dispatch_register',
        name: 'Dispatch register',
        group_id: 'sales',
      });
      reportTabsStore.setActiveTab(ctxKeyA, 'stock_pieces');

      mockFetch.mockImplementation(async (url: string) => {
        if (url.endsWith('/api/v1/context')) {
          return jsonResponse(200, {
            state: 'selected',
            company: activeCompany,
            branch: UUID_BRANCH_A,
            outlet: null,
            financial_year: UUID_FY_A,
          });
        }
        if (url.endsWith('/stock_pieces/manifest')) {
          return jsonResponse(200, { ...STOCK_PIECES_MANIFEST, version: stockManifestVersion });
        }
        if (url.endsWith('/dispatch_register/manifest')) {
          return jsonResponse(200, DISPATCH_REGISTER_MANIFEST);
        }
        if (url.endsWith('/preferences')) {
          if (prefsStatus === 404) {
            return problemResponse(404, 'NOT_FOUND');
          }
          return jsonResponse(200, makeDefaultPreferences(STOCK_PIECES_MANIFEST));
        }
        if (url.endsWith('/options')) {
          return jsonResponse(200, { values: ['Cotton 60'], truncated: false });
        }
        if (url.endsWith('/search')) {
          if (searchFail404) {
            return problemResponse(404, 'NOT_FOUND', 'Report removed', 'req-404-search', false);
          }
          return jsonResponse(
            200,
            makeFivePieceSearchResponse({ manifest_version: stockManifestVersion }),
          );
        }
        return problemResponse(404, 'NOT_FOUND');
      });

      await renderWithAllProviders(<ReportDetailScreen />);
      await waitFor(() => {
        expect(screen.getByTestId('report-search-button')).toBeTruthy();
      });

      // GET /preferences returned 404 -> degraded gracefully, tab remains open!
      expect(screen.getByTestId('open-tab-chip-stock_pieces')).toBeTruthy();
      expect(screen.getByTestId('open-tab-chip-dispatch_register')).toBeTruthy();

      // Enter filter & search
      await fireEvent.changeText(screen.getByTestId('filter-text-piece'), 'P001');
      await fireEvent.press(screen.getByTestId('report-search-button'));
      await waitFor(() => {
        expect(screen.getByText('P001')).toBeTruthy();
      });

      // Switch to dispatch_register via open tabs bar
      await fireEvent.press(screen.getByTestId('open-tab-chip-dispatch_register'));
      expect(mockRouter.replace).toHaveBeenCalledWith('/reports/dispatch_register');

      // Re-mount stock_pieces (same manifest version 1) -> hydrates cached filter & search result
      await cleanup();
      mockUseLocalSearchParams.mockReturnValue({ id: 'stock_pieces' });
      await renderWithAllProviders(<ReportDetailScreen />);
      await waitFor(() => {
        expect(screen.getByTestId('filter-text-piece').props.value).toBe('P001');
        expect(screen.getByTestId('report-grid-view')).toBeTruthy();
      });

      // Manifest version bump on re-entry clears cached search result and prompts Search again
      await cleanup();
      stockManifestVersion = 2;
      prefsStatus = 200;
      await renderWithAllProviders(<ReportDetailScreen />);
      await waitFor(() => {
        expect(screen.getByTestId('report-initial-state')).toBeTruthy();
      });

      // Close dispatch_register tab from open tabs bar
      await fireEvent.press(screen.getByTestId('open-tab-close-dispatch_register'));
      expect(screen.queryByTestId('open-tab-chip-dispatch_register')).toBeNull();

      // Per-context separation: switch to Company B -> empty tabs, switch back to Company A -> stock_pieces tab restored
      activeCompany = UUID_COMPANY_B;
      await act(async () => {
        await contextManager.loadInitialContext('sid-t11-tabs');
      });
      await waitFor(() => {
        expect(screen.queryByTestId('open-tab-chip-stock_pieces')).toBeNull();
      });

      activeCompany = UUID_COMPANY_A;
      await act(async () => {
        await contextManager.loadInitialContext('sid-t11-tabs');
      });
      await waitFor(() => {
        expect(screen.getByTestId('open-tab-chip-stock_pieces')).toBeTruthy();
      });

      // 404 NOT_FOUND on /search auto-closes tab & clears its data
      searchFail404 = true;
      await fireEvent.press(screen.getByTestId('report-search-button'));
      await waitFor(() => {
        expect(reportTabsStore.getTab(ctxKeyA, 'stock_pieces')).toBeUndefined();
      });
      expect(screen.getByTestId('report-manifest-error')).toBeTruthy();

      // Logout clears ALL workspaces (fresh workspace)
      await act(async () => {
        reportTabsStore.openTab(ctxKeyA, {
          id: 'dispatch_register',
          name: 'Dispatch register',
          group_id: 'sales',
        });
      });
      await act(async () => {
        await sessionManager.logout();
      });
      expect(reportTabsStore.getWorkspace(ctxKeyA).tabs).toEqual([]);
    });
  });
});
