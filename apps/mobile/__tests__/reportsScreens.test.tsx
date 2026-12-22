import fs from 'node:fs';
import path from 'node:path';
import React from 'react';
import {
  AccessibilityInfo,
  Appearance,
  AppState,
  FlatList,
  type AppStateStatus,
} from 'react-native';
import { act, cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react-native';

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
import { setReportsTransportMode } from '../src/reports/reportsApi';
import { resetReportSearchSeqStore } from '../src/reports/searchState';
import { FIVE_PIECE_ROWS, STOCK_PIECES_MANIFEST } from '../src/reports/fixtures';
import type { ReportManifest, ReportSearchResponse } from '../src/reports/types';
import { ThemeProvider } from '../src/theme/ThemeContext';
import {
  mockRouter,
  mockSecureStore,
  mockSecureStoreBacking,
  mockUseLocalSearchParams,
} from '../jest.setup';
import { makeFakeJwt } from './auth.test';
import { scanSourceForSafetyViolations } from './safety.test';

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

function problemResponse(
  status: number,
  code: string,
  detail = 'Error detail',
  requestId = 'req-ui-1',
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

function seedStoredSession(sid = 'sid-rep-ui-1') {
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

function collectTreeOrder(node: unknown, out: string[] = []): string[] {
  if (typeof node === 'string' || typeof node === 'number') {
    out.push(String(node));
    return out;
  }
  if (Array.isArray(node)) {
    for (const child of node) {
      collectTreeOrder(child, out);
    }
    return out;
  }
  if (node && typeof node === 'object') {
    const record = node as { props?: { testID?: unknown }; children?: unknown };
    if (typeof record.props?.testID === 'string') {
      out.push(record.props.testID);
    }
    if (record.children !== undefined) {
      collectTreeOrder(record.children, out);
    }
  }
  return out;
}

function makeFivePieceSearchResponse(
  overrides: Partial<ReportSearchResponse> = {},
): ReportSearchResponse {
  return {
    snapshot_id: 'snap-five-1',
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

describe('MR1 Reports screens (List & Detail)', () => {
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
    contextManager.resetContextState();
    await sessionManager.logout();
    mockFetch.mockReset();
    mockSecureStoreBacking.clear();
    jest.clearAllMocks();
    jest.useFakeTimers();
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
    contextManager.resetContextState();
    globalThis.fetch = originalFetch;
    jest.runOnlyPendingTimers();
    jest.useRealTimers();
    jest.restoreAllMocks();
  });

  describe('ReportListScreen (app/(tabs)/reports.tsx)', () => {
    it('shows 200ms loading skeleton, renders grouped reports, and navigates to /reports/stock_pieces', async () => {
      seedStoredOrg();
      seedStoredSession();

      let resolveCatalogue!: (res: Response) => void;
      mockFetch.mockImplementation(async (url: string) => {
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
          return new Promise<Response>((resolve) => {
            resolveCatalogue = resolve;
          });
        }
        return problemResponse(404, 'NOT_FOUND');
      });

      await renderWithAllProviders(<ReportsTabScreen />);
      await waitFor(() => {
        expect(contextManager.getSnapshot().status).toBe('selected');
      });

      expect(screen.queryByTestId('reports-list-skeleton')).toBeNull();
      await act(async () => {
        jest.advanceTimersByTime(250);
      });
      expect(screen.getByTestId('reports-list-skeleton')).toBeTruthy();

      await act(async () => {
        resolveCatalogue(
          jsonResponse(200, {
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
          }),
        );
        await Promise.resolve();
        await Promise.resolve();
      });

      expect(screen.getByText('Stock')).toBeTruthy();
      expect(screen.getByText('Sales')).toBeTruthy();
      const stockPiecesRow = screen.getByTestId('report-item-stock_pieces');
      expect(screen.getByText('Stock pieces')).toBeTruthy();
      expect(screen.getByText('Dispatch register')).toBeTruthy();

      await fireEvent.press(stockPiecesRow);
      expect(mockRouter.push).toHaveBeenCalledWith('/reports/stock_pieces');
    });

    it('renders empty state and error state with Retry and reloads when orgContext.selection changes', async () => {
      seedStoredOrg();
      seedStoredSession();

      let companyId = UUID_COMPANY_A;
      let catalogueMode: 'error' | 'empty' | 'ready' = 'error';

      mockFetch.mockImplementation(async (url: string) => {
        if (url.endsWith('/api/v1/context')) {
          return jsonResponse(200, {
            state: 'selected',
            company: companyId,
            branch: UUID_BRANCH_A,
            outlet: null,
            financial_year: UUID_FY_A,
          });
        }
        if (url.endsWith('/api/v1/reports')) {
          if (catalogueMode === 'error') {
            return problemResponse(503, 'TENANT_UNAVAILABLE', 'Busy', 'req-cat-503', true);
          }
          if (catalogueMode === 'empty') {
            return jsonResponse(200, { groups: [] });
          }
          return jsonResponse(200, {
            groups: [
              {
                id: 'stock',
                name: 'Stock',
                reports: [{ id: 'stock_pieces', name: 'Stock pieces', version: 1 }],
              },
            ],
          });
        }
        return problemResponse(404, 'NOT_FOUND');
      });

      await renderWithAllProviders(<ReportsTabScreen />);
      // CR-01: a transient 503 on a read is retried with backoff (1 try + 3 retries) before the
      // error state appears, so allow for the real backoff delays.
      await waitFor(
        () => {
          expect(screen.getByTestId('reports-error-state')).toBeTruthy();
        },
        { timeout: 15_000 },
      );
      expect(screen.getByText('Support code: req-cat-503')).toBeTruthy();
      const catalogueCalls = mockFetch.mock.calls.filter(([url]) =>
        String(url).endsWith('/api/v1/reports'),
      );
      expect(catalogueCalls).toHaveLength(4);

      catalogueMode = 'empty';
      await fireEvent.press(screen.getByLabelText('Retry'));
      await waitFor(() => {
        expect(screen.getByTestId('reports-empty-state')).toBeTruthy();
      });

      // Context change reloads catalogue
      catalogueMode = 'ready';
      companyId = UUID_COMPANY_B;
      await act(async () => {
        await contextManager.loadInitialContext('sid-rep-ui-1');
      });

      await waitFor(() => {
        expect(screen.getByTestId('report-item-stock_pieces')).toBeTruthy();
      });
    });
  });

  describe('ReportDetailScreen (app/reports/[id].tsx) guards & navigation', () => {
    it('redirects unauthenticated users to / and enforces context guards', async () => {
      await renderWithAllProviders(<ReportDetailScreen />);
      await waitFor(() => {
        expect(screen.getByTestId('redirect').props.accessibilityLabel).toBe('/');
      });

      await cleanup();
      seedStoredOrg();
      seedStoredSession('sid-guard-no-access');
      mockFetch.mockResolvedValueOnce(jsonResponse(200, { state: 'none' })).mockResolvedValueOnce(
        jsonResponse(200, {
          state: 'no_access',
          level: 'company',
          selected: { company: null, branch: null, outlet: null, financial_year: null },
          auto_selected: [],
          skipped: [],
          options: [],
        }),
      );

      await renderWithAllProviders(<ReportDetailScreen />);
      await waitFor(() => {
        expect(screen.getByTestId('redirect').props.accessibilityLabel).toBe('/no-access');
      });
    });

    it('redirects to /context when needs_selection and shows error banner on context error', async () => {
      seedStoredOrg();
      seedStoredSession('sid-guard-ctx');
      mockFetch.mockResolvedValueOnce(jsonResponse(200, { state: 'none' })).mockResolvedValueOnce(
        jsonResponse(200, {
          state: 'ok',
          level: 'company',
          selected: { company: null, branch: null, outlet: null, financial_year: null },
          auto_selected: [],
          skipped: [],
          options: [{ id: UUID_COMPANY_A, code: 'C01', name: 'Surat Mills' }],
        }),
      );

      await renderWithAllProviders(<ReportDetailScreen />);
      await waitFor(() => {
        expect(screen.getByTestId('redirect').props.accessibilityLabel).toBe('/context');
      });

      await cleanup();
      contextManager.resetContextState();
      mockFetch.mockReset();
      mockFetch.mockResolvedValueOnce(
        problemResponse(503, 'AUTH_UNAVAILABLE', 'Down', 'req-ctx-err'),
      );

      await renderWithAllProviders(<ReportDetailScreen />);
      await waitFor(() => {
        expect(screen.getByTestId('report-context-error-banner')).toBeTruthy();
      });
    });

    it('custom Back button calls router.back() when canGoBack() is true and replaces to /(tabs)/reports otherwise', async () => {
      seedStoredOrg();
      seedStoredSession();
      mockFetch.mockImplementation(async (url: string) => {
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
        if (url.endsWith('/options')) {
          return jsonResponse(200, { values: ['Cotton 60'], truncated: false });
        }
        return problemResponse(404, 'NOT_FOUND');
      });

      mockRouter.canGoBack.mockReturnValue(true);
      await renderWithAllProviders(<ReportDetailScreen />);
      await waitFor(() => {
        expect(screen.getByTestId('report-back-button')).toBeTruthy();
      });

      await fireEvent.press(screen.getByTestId('report-back-button'));
      expect(mockRouter.back).toHaveBeenCalledTimes(1);

      mockRouter.canGoBack.mockReturnValue(false);
      await fireEvent.press(screen.getByTestId('report-back-button'));
      expect(mockRouter.replace).toHaveBeenCalledWith('/(tabs)/reports');
    });
  });

  describe('ReportDetailScreen filters, search state machine & results rendering', () => {
    function setupStandardFetch(
      options: {
        manifest?: ReportManifest;
        onOptions?: (body: {
          parameter: string;
          filters: Record<string, unknown>;
        }) => Response | Promise<Response>;
        onSearch?: (body: {
          search_seq: number;
          filters: Record<string, unknown>;
        }) => Response | Promise<Response>;
      } = {},
    ) {
      const manifest = options.manifest ?? STOCK_PIECES_MANIFEST;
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
          return jsonResponse(200, {
            groups: [
              {
                id: 'stock',
                name: 'Stock',
                reports: [{ id: 'stock_pieces', name: 'Stock pieces', version: 1 }],
              },
            ],
          });
        }
        if (url.endsWith(`/api/v1/reports/${manifest.id}/manifest`)) {
          return jsonResponse(200, manifest);
        }
        if (url.endsWith(`/api/v1/reports/${manifest.id}/options`)) {
          const parsed = JSON.parse(String(init?.body ?? '{}')) as {
            parameter: string;
            filters: Record<string, unknown>;
          };
          if (options.onOptions) {
            return options.onOptions(parsed);
          }
          if (parsed.parameter === 'quality') {
            return jsonResponse(200, { values: ['Cotton 60', 'Linen'], truncated: false });
          }
          if (parsed.parameter === 'design') {
            const q = parsed.filters.quality;
            const values =
              Array.isArray(q) && q.includes('Cotton 60') ? ['D101'] : ['D101', 'D105'];
            return jsonResponse(200, { values, truncated: false });
          }
          if (parsed.parameter === 'colour') {
            return jsonResponse(200, { values: ['Red', 'Black'], truncated: false });
          }
          if (parsed.parameter === 'party') {
            return jsonResponse(200, {
              values: ['Ramesh Traders', 'Kiran Fabrics'],
              truncated: false,
            });
          }
          return jsonResponse(200, { values: [], truncated: false });
        }
        if (url.endsWith(`/api/v1/reports/${manifest.id}/search`)) {
          const parsed = JSON.parse(String(init?.body ?? '{}')) as {
            search_seq: number;
            filters: Record<string, unknown>;
          };
          if (options.onSearch) {
            return options.onSearch(parsed);
          }
          return jsonResponse(200, makeFivePieceSearchResponse());
        }
        return problemResponse(404, 'NOT_FOUND');
      });
    }

    it('M3 search cancellation: leaving the screen aborts the in-flight search request', async () => {
      seedStoredOrg();
      seedStoredSession();
      setupStandardFetch();
      const standard = mockFetch.getMockImplementation();
      let searchSignal: AbortSignal | null | undefined;
      mockFetch.mockImplementation((url: string, init?: RequestInit) => {
        if (String(url).endsWith('/search')) {
          searchSignal = init?.signal;
          return new Promise(() => {});
        }
        return standard?.(url, init);
      });

      const view = await renderWithAllProviders(<ReportDetailScreen />);
      await waitFor(() => {
        expect(screen.getByTestId('report-search-button')).toBeTruthy();
      });
      await fireEvent.press(screen.getByTestId('report-search-button'));
      await waitFor(() => {
        expect(searchSignal).toBeDefined();
      });
      expect(searchSignal?.aborted).toBe(false);

      await act(async () => {
        view.unmount();
      });

      expect(searchSignal?.aborted).toBe(true);
    });

    it('renders initial copy without auto-loading, builds all 4 filter types, reloads cascading child options, and shows retry/truncated states', async () => {
      seedStoredOrg();
      seedStoredSession();

      let failDesignOptionsOnce = true;
      const optionCalls: { parameter: string; filters: Record<string, unknown> }[] = [];

      setupStandardFetch({
        onOptions: (body) => {
          optionCalls.push(body);
          if (body.parameter === 'design' && failDesignOptionsOnce) {
            failDesignOptionsOnce = false;
            return problemResponse(503, 'TENANT_UNAVAILABLE', 'Options down', 'req-opt-1', true);
          }
          if (body.parameter === 'design') {
            const q = body.filters.quality;
            const values =
              Array.isArray(q) && q.includes('Cotton 60') ? ['D101'] : ['D101', 'D105'];
            return jsonResponse(200, { values, truncated: true });
          }
          if (body.parameter === 'quality') {
            return jsonResponse(200, { values: ['Cotton 60', 'Linen'], truncated: false });
          }
          return jsonResponse(200, { values: ['Red', 'Ramesh Traders'], truncated: false });
        },
      });

      await renderWithAllProviders(<ReportDetailScreen />);

      await waitFor(() => {
        expect(screen.getByTestId('report-search-button')).toBeTruthy();
      });

      // No auto-load: initial message shown and /search was NEVER called
      expect(screen.getByTestId('report-initial-state')).toBeTruthy();
      expect(screen.getByText('Records dekhne ke liye Search dabayein.')).toBeTruthy();
      const searchCalls = mockFetch.mock.calls.filter(([u]) => String(u).endsWith('/search'));
      expect(searchCalls).toHaveLength(0);

      // Outputs initially disabled
      expect(screen.getByTestId('report-output-excel').props.accessibilityState?.disabled).toBe(
        true,
      );

      // Design options failed initially -> inline retry button shown
      await waitFor(() => {
        expect(screen.getByTestId('filter-options-retry-design')).toBeTruthy();
      });
      await fireEvent.press(screen.getByTestId('filter-options-retry-design'));
      await waitFor(() => {
        expect(screen.getByTestId('filter-options-truncated-design')).toBeTruthy();
      });
      expect(screen.getByText('Showing first 500 options')).toBeTruthy();

      // Custom date range inputs & validation
      await fireEvent.press(screen.getByTestId('filter-quick-range-received-custom'));
      const fromInput = screen.getByTestId('filter-date-from-received');
      const toInput = screen.getByTestId('filter-date-to-received');
      await fireEvent.changeText(fromInput, '2025-07-10');
      await fireEvent.changeText(toInput, '2025-06-01');
      expect(screen.getByTestId('filter-date-error-received')).toBeTruthy();

      // Pressing Search while invalid custom date range is blocked
      await fireEvent.press(screen.getByTestId('report-search-button'));
      expect(mockFetch.mock.calls.filter(([u]) => String(u).endsWith('/search'))).toHaveLength(0);

      // Fix custom date range
      await fireEvent.changeText(fromInput, '2025-06-01');
      await fireEvent.changeText(toInput, '2025-07-31');

      // Select parent quality ('Cotton 60') -> triggers child design /options reload with parent value
      await fireEvent.press(screen.getByTestId('filter-multi-select-quality'));
      await fireEvent.press(screen.getByTestId('filter-option-quality-Cotton 60'));

      await waitFor(() => {
        expect(
          optionCalls.some(
            (c) =>
              c.parameter === 'design' &&
              Array.isArray(c.filters.quality) &&
              c.filters.quality.includes('Cotton 60'),
          ),
        ).toBe(true);
      });

      // Single select & text box
      await fireEvent.press(screen.getByTestId('filter-select-party'));
      await fireEvent.changeText(screen.getByTestId('filter-text-piece'), 'P001');
      expect(screen.getByTestId('filter-text-piece').props.maxLength).toBe(100);
    });

    it('shows "Searching…", enforces repeat-tap guard, scrolls to top on success, renders summary before rows with exact strings & leading zeros, hides invisible columns, renders null as "—", and shows T09 pagination bar', async () => {
      seedStoredOrg();
      seedStoredSession();

      const scrollSpy = jest
        .spyOn(FlatList.prototype, 'scrollToOffset')
        .mockImplementation(jest.fn());
      let resolveSearch!: (res: Response) => void;
      let searchCount = 0;

      const customManifest: ReportManifest = {
        ...STOCK_PIECES_MANIFEST,
        columns: [
          ...STOCK_PIECES_MANIFEST.columns,
          {
            id: 'internal_notes',
            label: 'Internal Notes',
            type: 'text',
            unit: null,
            visible: false,
            width: null,
          },
        ],
      };

      setupStandardFetch({
        manifest: customManifest,
        onSearch: () => {
          searchCount += 1;
          return new Promise<Response>((resolve) => {
            resolveSearch = resolve;
          });
        },
      });

      await renderWithAllProviders(<ReportDetailScreen />);
      await waitFor(() => {
        expect(screen.getByTestId('report-search-button')).toBeTruthy();
      });

      await fireEvent.press(screen.getByTestId('report-search-button'));
      expect(screen.getByText('Searching…')).toBeTruthy();
      expect(screen.getByTestId('report-search-button').props.accessibilityState?.disabled).toBe(
        true,
      );

      // Repeat tap while searching MUST be ignored
      await fireEvent.press(screen.getByTestId('report-search-button'));
      expect(searchCount).toBe(1);

      const rowsWithEdgeCases = [
        {
          id: 'P001',
          piece_no: '00042',
          quality: 'Cotton 60',
          design: 'D101',
          colour: null,
          lot: '007',
          meters: '101.50',
          received_on: '2025-06-01',
          internal_notes: 'SECRET_HIDDEN_COL',
        },
        ...FIVE_PIECE_ROWS.slice(1).map((r) => ({ ...r, internal_notes: 'SECRET_HIDDEN_COL' })),
      ];

      await act(async () => {
        resolveSearch(
          jsonResponse(
            200,
            makeFivePieceSearchResponse({
              total_rows: 12,
              page_size: 5,
              rows: rowsWithEdgeCases,
            }),
          ),
        );
        await Promise.resolve();
        await Promise.resolve();
      });

      await waitFor(() => {
        expect(screen.getByTestId('report-summary-cards')).toBeTruthy();
      });

      // Scroll to top on success
      expect(scrollSpy).toHaveBeenCalledWith(expect.objectContaining({ offset: 0 }));

      // Summary values: 5, 534.25 m, 106.85
      expect(screen.getByText('5')).toBeTruthy();
      expect(screen.getByText('534.25 m')).toBeTruthy();
      expect(screen.getByText(/106\.85/)).toBeTruthy();

      // Exact strings, leading zeros, trailing .00, null as "—", visible: false hidden
      expect(screen.getByText('00042')).toBeTruthy();
      expect(screen.getAllByText('007').length).toBeGreaterThanOrEqual(1);
      expect(screen.getByText('101.00')).toBeTruthy();
      expect(screen.getAllByText('—').length).toBeGreaterThanOrEqual(1);
      expect(screen.queryByText('SECRET_HIDDEN_COL')).toBeNull();

      // T09 pagination bar (Page 1 of 3, Showing 5 of 12, Next page control)
      expect(screen.getByTestId('report-pagination-bar')).toBeTruthy();
      expect(screen.getByText(/Page 1 of 3/)).toBeTruthy();
      expect(screen.getByText(/Showing 5 of 12/)).toBeTruthy();
      expect(screen.getByTestId('report-page-next')).toBeTruthy();
      expect(screen.queryByText(/Load more/i)).toBeNull();

      // Summary cards rendered BEFORE first-page rows in the tree
      const treeOrder = collectTreeOrder(screen.toJSON());
      const summaryIndex = treeOrder.indexOf('report-summary-cards');
      const firstRowIndex = treeOrder.indexOf('00042');
      expect(summaryIndex).toBeGreaterThanOrEqual(0);
      expect(firstRowIndex).toBeGreaterThan(summaryIndex);

      // Output buttons enabled -> tapping shows honest T15 notice
      const excelBtn = screen.getByTestId('report-output-excel');
      expect(excelBtn.props.accessibilityState?.disabled).toBe(false);
      await fireEvent.press(excelBtn);
      expect(screen.getByTestId('report-output-notice')).toBeTruthy();
      expect(screen.getByText('Export will be enabled in a future update (T15).')).toBeTruthy();

      // Changing a main filter immediately disables outputs until next successful search
      await fireEvent.changeText(screen.getByTestId('filter-text-piece'), 'P002');
      expect(screen.getByTestId('report-output-excel').props.accessibilityState?.disabled).toBe(
        true,
      );
      expect(screen.getByTestId('report-output-pdf').props.accessibilityState?.disabled).toBe(true);
      expect(screen.getByTestId('report-output-print').props.accessibilityState?.disabled).toBe(
        true,
      );
    });

    it('handles 409 SEARCH_SUPERSEDED cleanly, keeps previous results & disables outputs on 503/422 failure, and shows exact empty message', async () => {
      seedStoredOrg();
      seedStoredSession();

      let nextSearchMode: 'success' | 'superseded' | 'timeout' | 'limit' | 'empty' = 'success';
      setupStandardFetch({
        onSearch: () => {
          if (nextSearchMode === 'superseded') {
            return problemResponse(409, 'SEARCH_SUPERSEDED', 'Stale seq', 'req-409', false);
          }
          if (nextSearchMode === 'timeout') {
            return problemResponse(503, 'SEARCH_TIMEOUT', 'Timed out', 'req-503', true);
          }
          if (nextSearchMode === 'limit') {
            return problemResponse(422, 'RESULT_LIMIT', 'Too many rows', 'req-422', false);
          }
          if (nextSearchMode === 'empty') {
            return jsonResponse(
              200,
              makeFivePieceSearchResponse({
                summary: [{ id: 'pieces', label: 'Pieces', op: 'count', value: 0 }],
                total_rows: 0,
                rows: [],
              }),
            );
          }
          return jsonResponse(200, makeFivePieceSearchResponse());
        },
      });

      await renderWithAllProviders(<ReportDetailScreen />);
      await waitFor(() => {
        expect(screen.getByTestId('report-search-button')).toBeTruthy();
      });

      // 1. Successful search loads 5 rows & enables outputs
      await fireEvent.press(screen.getByTestId('report-search-button'));
      await waitFor(() => {
        expect(screen.getByText('P001')).toBeTruthy();
      });
      expect(screen.getByTestId('report-output-excel').props.accessibilityState?.disabled).toBe(
        false,
      );

      // 2. 409 SEARCH_SUPERSEDED ignored cleanly -> keeps rows & no error banner
      nextSearchMode = 'superseded';
      await fireEvent.press(screen.getByTestId('report-search-button'));
      await waitFor(() => {
        expect(screen.getByText('Search')).toBeTruthy();
      });
      expect(screen.queryByTestId('report-search-error')).toBeNull();
      expect(screen.getByText('P001')).toBeTruthy();
      expect(screen.getByTestId('report-output-excel').props.accessibilityState?.disabled).toBe(
        false,
      );

      // 3. 503 SEARCH_TIMEOUT failure -> shows failure banner below Search, keeps old rows, disables outputs
      nextSearchMode = 'timeout';
      await fireEvent.press(screen.getByTestId('report-search-button'));
      await waitFor(() => {
        expect(screen.getByTestId('report-search-error')).toBeTruthy();
      });
      expect(screen.getByText('Search poori nahi ho paayi. Dobara Search karein.')).toBeTruthy();
      expect(screen.getByText('P001')).toBeTruthy();
      expect(screen.getByTestId('report-output-excel').props.accessibilityState?.disabled).toBe(
        true,
      );

      // 4. 422 RESULT_LIMIT -> prompts user to narrow filters, keeps old rows, disables outputs
      nextSearchMode = 'limit';
      await fireEvent.press(screen.getByTestId('report-search-button'));
      await waitFor(() => {
        expect(screen.getByText(/narrow/i)).toBeTruthy();
      });
      expect(screen.getByText('Search poori nahi ho paayi. Dobara Search karein.')).toBeTruthy();
      expect(screen.getByText('P001')).toBeTruthy();
      expect(screen.getByTestId('report-output-excel').props.accessibilityState?.disabled).toBe(
        true,
      );

      // 5. Empty result -> shows exact empty copy & outputs disabled
      nextSearchMode = 'empty';
      await fireEvent.press(screen.getByTestId('report-search-button'));
      await waitFor(() => {
        expect(screen.getByTestId('report-empty-result')).toBeTruthy();
      });
      expect(
        screen.getByText(
          'Selected filters ke liye koi record nahi mila. Date range ya Company badalkar dobara Search karein.',
        ),
      ).toBeTruthy();
      expect(screen.getByTestId('report-output-excel').props.accessibilityState?.disabled).toBe(
        true,
      );
    });

    it('renders mock-data notice banner on ReportsTabScreen and ReportDetailScreen only in mock mode', async () => {
      seedStoredOrg();
      seedStoredSession();
      setupStandardFetch();

      // Live mode: no mock banner
      setReportsTransportMode('live');
      await renderWithAllProviders(<ReportsTabScreen />);
      await waitFor(() => {
        expect(screen.getByTestId('report-item-stock_pieces')).toBeTruthy();
      });
      expect(screen.queryByTestId('reports-mock-banner')).toBeNull();
      await cleanup();

      await renderWithAllProviders(<ReportDetailScreen />);
      await waitFor(() => {
        expect(screen.getByTestId('report-search-button')).toBeTruthy();
      });
      expect(screen.queryByTestId('reports-mock-banner')).toBeNull();
      await cleanup();

      // Mock mode: renders subtle mock-data banner on both screens
      setReportsTransportMode('mock');
      await renderWithAllProviders(<ReportsTabScreen />);
      await waitFor(() => {
        expect(screen.getByTestId('reports-mock-banner')).toBeTruthy();
      });
      await cleanup();

      await renderWithAllProviders(<ReportDetailScreen />);
      await waitFor(() => {
        expect(screen.getByTestId('reports-mock-banner')).toBeTruthy();
      });
    });

    it('clears displayed snapshot and disables outputs on 403 PERMISSION_DENIED search failure', async () => {
      seedStoredOrg();
      seedStoredSession();

      let fail403 = false;
      setupStandardFetch({
        onSearch: () => {
          if (fail403) {
            return problemResponse(
              403,
              'PERMISSION_DENIED',
              'Access denied',
              'req-403-deny',
              false,
            );
          }
          return jsonResponse(200, makeFivePieceSearchResponse());
        },
      });

      await renderWithAllProviders(<ReportDetailScreen />);
      await waitFor(() => {
        expect(screen.getByTestId('report-search-button')).toBeTruthy();
      });

      await fireEvent.press(screen.getByTestId('report-search-button'));
      await waitFor(() => {
        expect(screen.getByText('P001')).toBeTruthy();
      });
      expect(screen.getByTestId('report-output-excel').props.accessibilityState?.disabled).toBe(
        false,
      );

      fail403 = true;
      await fireEvent.press(screen.getByTestId('report-search-button'));
      await waitFor(() => {
        expect(screen.getByTestId('report-search-error')).toBeTruthy();
      });
      expect(screen.queryByText('P001')).toBeNull();
      expect(screen.queryByTestId('report-summary-cards')).toBeNull();
      expect(screen.getByTestId('report-output-excel').props.accessibilityState?.disabled).toBe(
        true,
      );
    });

    it('keeps outputs disabled if a filter changes while search is in-flight', async () => {
      seedStoredOrg();
      seedStoredSession();

      let resolveSearch!: (res: Response) => void;
      setupStandardFetch({
        onSearch: () =>
          new Promise<Response>((resolve) => {
            resolveSearch = resolve;
          }),
      });

      await renderWithAllProviders(<ReportDetailScreen />);
      await waitFor(() => {
        expect(screen.getByTestId('report-search-button')).toBeTruthy();
      });

      await fireEvent.press(screen.getByTestId('report-search-button'));
      expect(screen.getByText('Searching…')).toBeTruthy();

      // Mutate filter while search is still in-flight
      await fireEvent.changeText(screen.getByTestId('filter-text-piece'), 'P002');

      await act(async () => {
        resolveSearch(jsonResponse(200, makeFivePieceSearchResponse()));
        await Promise.resolve();
        await Promise.resolve();
      });

      await waitFor(() => {
        expect(screen.getByText('P001')).toBeTruthy();
      });
      expect(screen.getByTestId('report-output-excel').props.accessibilityState?.disabled).toBe(
        true,
      );
      expect(screen.getByTestId('report-output-pdf').props.accessibilityState?.disabled).toBe(true);
      expect(screen.getByTestId('report-output-print').props.accessibilityState?.disabled).toBe(
        true,
      );
    });

    it('clears stale child options during loading/failure and ignores stale-epoch /options responses', async () => {
      seedStoredOrg();
      seedStoredSession();

      let resolveChildOptions!: (res: Response) => void;
      let designCallCount = 0;

      setupStandardFetch({
        onOptions: (body) => {
          if (body.parameter === 'quality') {
            return jsonResponse(
              200,
              { values: ['Cotton 60', 'Linen'], truncated: false },
              { 'X-Permission-Epoch': '1' },
            );
          }
          if (body.parameter === 'design') {
            designCallCount += 1;
            if (designCallCount === 1) {
              return jsonResponse(
                200,
                { values: ['D101-INITIAL'], truncated: false },
                { 'X-Permission-Epoch': '1' },
              );
            }
            return new Promise<Response>((resolve) => {
              resolveChildOptions = resolve;
            });
          }
          return jsonResponse(
            200,
            { values: ['Red'], truncated: false },
            { 'X-Permission-Epoch': '1' },
          );
        },
        onSearch: () =>
          jsonResponse(200, makeFivePieceSearchResponse(), { 'X-Permission-Epoch': '2' }),
      });

      await renderWithAllProviders(<ReportDetailScreen />);
      await waitFor(() => {
        expect(screen.getByTestId('filter-multi-select-design')).toBeTruthy();
      });

      await fireEvent.press(screen.getByTestId('filter-multi-select-design'));
      await waitFor(() => {
        expect(screen.getByTestId('filter-option-design-D101-INITIAL')).toBeTruthy();
      });

      // Trigger parent change -> child options MUST clear immediately while loading
      await fireEvent.press(screen.getByTestId('filter-multi-select-quality'));
      await fireEvent.press(screen.getByTestId('filter-option-quality-Cotton 60'));
      expect(screen.queryByTestId('filter-option-design-D101-INITIAL')).toBeNull();

      // Reject loading -> child options stay cleared (not retaining D101-INITIAL)
      await act(async () => {
        resolveChildOptions(problemResponse(503, 'TENANT_UNAVAILABLE', 'Options down'));
        await Promise.resolve();
        await Promise.resolve();
      });
      await waitFor(() => {
        expect(screen.getByTestId('filter-options-retry-design')).toBeTruthy();
      });
      expect(screen.queryByTestId('filter-option-design-D101-INITIAL')).toBeNull();

      // Retry child options (epoch stays pending), meanwhile run search that advances latestPermissionEpoch to 2
      await fireEvent.press(screen.getByTestId('filter-options-retry-design'));
      await fireEvent.press(screen.getByTestId('report-search-button'));
      await waitFor(() => {
        expect(screen.getByText('P001')).toBeTruthy();
      });

      // Deferred /options resolves with stale X-Permission-Epoch: 1 < 2 -> MUST be ignored
      await act(async () => {
        resolveChildOptions(
          jsonResponse(
            200,
            { values: ['D101-STALE-EPOCH'], truncated: false },
            { 'X-Permission-Epoch': '1' },
          ),
        );
        await Promise.resolve();
        await Promise.resolve();
      });
      expect(screen.queryByTestId('filter-option-design-D101-STALE-EPOCH')).toBeNull();
    });

    it('expires displayed snapshot at expires_at deadline and disables outputs', async () => {
      seedStoredOrg();
      seedStoredSession();

      const appStateListeners: ((state: AppStateStatus) => void)[] = [];
      jest.spyOn(AppState, 'addEventListener').mockImplementation(((
        event: string,
        listener: (state: AppStateStatus) => void,
      ) => {
        if (event === 'change') {
          appStateListeners.push(listener);
        }
        return { remove: jest.fn() };
      }) as typeof AppState.addEventListener);

      setupStandardFetch({
        onSearch: () =>
          jsonResponse(
            200,
            makeFivePieceSearchResponse({
              expires_at: new Date(Date.now() + 5_000).toISOString(),
            }),
          ),
      });

      await renderWithAllProviders(<ReportDetailScreen />);
      await waitFor(() => {
        expect(screen.getByTestId('report-search-button')).toBeTruthy();
      });

      await fireEvent.press(screen.getByTestId('report-search-button'));
      await waitFor(() => {
        expect(screen.getByText('P001')).toBeTruthy();
      });
      expect(screen.getByTestId('report-output-excel').props.accessibilityState?.disabled).toBe(
        false,
      );

      // Advance clock past the 5_000ms expires_at deadline
      await act(async () => {
        jest.advanceTimersByTime(5_100);
        await Promise.resolve();
      });

      await waitFor(() => {
        expect(screen.queryByText('P001')).toBeNull();
      });
      expect(screen.getByTestId('report-initial-state')).toBeTruthy();
      expect(screen.getByTestId('report-output-excel').props.accessibilityState?.disabled).toBe(
        true,
      );
      expect(appStateListeners.length).toBeGreaterThanOrEqual(1);

      // Also verify AppState 'active' recheck expires snapshot when system clock advances past expires_at
      await fireEvent.press(screen.getByTestId('report-search-button'));
      await waitFor(() => {
        expect(screen.getByText('P001')).toBeTruthy();
      });
      expect(screen.getByTestId('report-output-excel').props.accessibilityState?.disabled).toBe(
        false,
      );

      jest.setSystemTime(Date.now() + 10_000);
      await act(async () => {
        for (const listener of appStateListeners) {
          listener('active');
        }
        await Promise.resolve();
      });

      await waitFor(() => {
        expect(screen.queryByText('P001')).toBeNull();
      });
      expect(screen.getByTestId('report-output-excel').props.accessibilityState?.disabled).toBe(
        true,
      );
    });
  });

  describe('Static safety & platform adapter checks for MR1 UI files', () => {
    const mobileRoot = path.resolve(__dirname, '..');
    const reportUiFiles = [
      'app/(tabs)/reports.tsx',
      'app/reports/[id].tsx',
      'src/components/ReportFilterRows.tsx',
      'src/components/ReportGridView.tsx',
      'src/components/ReportGroupTreeView.tsx',
      'src/components/ReportOpenTabsBar.tsx',
      'src/components/ReportResultsView.tsx',
    ];

    it('passes scanSourceForSafetyViolations and uses getPlatformAdapter() on all new/modified UI files', () => {
      for (const relPath of reportUiFiles) {
        const fullPath = path.join(mobileRoot, relPath);
        expect(fs.existsSync(fullPath)).toBe(true);
        const source = fs.readFileSync(fullPath, 'utf8');
        expect(scanSourceForSafetyViolations(source, relPath)).toEqual([]);
      }

      const detailAndComponentsSource = [
        'app/reports/[id].tsx',
        'src/components/ReportFilterRows.tsx',
        'src/components/ReportResultsView.tsx',
      ]
        .map((relPath) => fs.readFileSync(path.join(mobileRoot, relPath), 'utf8'))
        .join('\n');
      expect(detailAndComponentsSource).toContain('getPlatformAdapter');
    });
  });
});
