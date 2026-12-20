import React from 'react';
import { AccessibilityInfo, Appearance } from 'react-native';
import { act, cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react-native';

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
} from '../src/reports/fixtures';
import { resetMockReportsState } from '../src/reports/mockReportsTransport';
import { reportsApi, setReportsTransportMode } from '../src/reports/reportsApi';
import {
  applySearchFailure,
  applySearchSuccess,
  applySearchSuperseded,
  beginSearch,
  createInitialSearchState,
  getTransitiveDependents,
  normalizeSearchFilters,
  reportSearchSeqStore,
  resetReportSearchSeqStore,
  validateCustomDateRange,
} from '../src/reports/searchState';
import type { ReportParameter, ReportSearchResponse } from '../src/reports/types';
import { formatReportCellValue, formatSummaryCardValue } from '../src/components/ReportResultsView';
import { ThemeProvider } from '../src/theme/ThemeContext';
import {
  mockRouter,
  mockSecureStore,
  mockSecureStoreBacking,
  mockUseLocalSearchParams,
} from '../jest.setup';

function makeBase64Url(jsonText: string): string {
  const utf8Bytes = encodeURIComponent(jsonText).replace(/%([0-9A-F]{2})/g, (_, hex: string) =>
    String.fromCharCode(Number.parseInt(hex, 16)),
  );
  const chars = 'ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789+/';
  let out = '';
  for (let i = 0; i < utf8Bytes.length; i += 3) {
    const b0 = utf8Bytes.charCodeAt(i);
    const b1 = i + 1 < utf8Bytes.length ? utf8Bytes.charCodeAt(i + 1) : 0;
    const b2 = i + 2 < utf8Bytes.length ? utf8Bytes.charCodeAt(i + 2) : 0;
    out += chars[b0 >> 2];
    out += chars[((b0 & 3) << 4) | (b1 >> 4)];
    out += i + 1 < utf8Bytes.length ? chars[((b1 & 15) << 2) | (b2 >> 6)] : '';
    out += i + 2 < utf8Bytes.length ? chars[b2 & 63] : '';
  }
  return out.replace(/\+/g, '-').replace(/\//g, '_');
}

function makeFakeJwt(payload: Record<string, unknown>): string {
  const header = makeBase64Url(JSON.stringify({ alg: 'EdDSA', typ: 'at+jwt', kid: 'k1' }));
  const body = makeBase64Url(JSON.stringify(payload));
  return `${header}.${body}.fakesig`;
}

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
  requestId = 'req-chal-1',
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

function seedStoredSession(sid = 'sid-chal-1') {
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

async function seedAuthenticatedSession(
  mockFetch: jest.Mock,
  sid = 'sid-chal-api',
  expiresIn = 300,
) {
  const access = makeFakeJwt({ sid, seq: 1 });
  mockFetch.mockResolvedValueOnce(
    jsonResponse(200, {
      access,
      refresh: `ref-${sid}`,
      token_type: 'Bearer',
      expires_in: expiresIn,
    }),
  );
  await sessionManager.login('reporter', 'pw');
  mockFetch.mockClear();
  mockSecureStore.setItemAsync.mockClear();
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

function makeSearchPayload(overrides: Partial<ReportSearchResponse> = {}): ReportSearchResponse {
  return {
    snapshot_id: 'snap-chal-1',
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

describe('MR1 Gate 2 Challenge Probes & Edge Cases', () => {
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
    resetMockReportsState();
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
    resetMockReportsState();
    resetReportSearchSeqStore();
    contextManager.resetContextState();
    globalThis.fetch = originalFetch;
    jest.runOnlyPendingTimers();
    jest.useRealTimers();
    jest.restoreAllMocks();
  });

  describe('Edge-case regression checks (passing invariants)', () => {
    it('getTransitiveDependents handles multi-hop C->B->A, diamond DAGs, and cycles without infinite loops', () => {
      const diamondAndCycle: ReportParameter[] = [
        { id: 'a', label: 'A', type: 'select', required: false, default: null, depends_on: ['c'] },
        { id: 'b', label: 'B', type: 'select', required: false, default: null, depends_on: ['a'] },
        { id: 'c', label: 'C', type: 'select', required: false, default: null, depends_on: ['a'] },
        {
          id: 'd',
          label: 'D',
          type: 'multi_select',
          required: false,
          default: null,
          depends_on: ['b', 'c'],
        },
        {
          id: 'self',
          label: 'Self',
          type: 'text',
          required: false,
          default: null,
          depends_on: ['self'],
        },
      ];

      expect(getTransitiveDependents(diamondAndCycle, 'a')).toEqual(['b', 'c', 'd']);
      expect(getTransitiveDependents(diamondAndCycle, 'self')).toEqual([]);
    });

    it('validateCustomDateRange rejects invalid calendar dates like 2025-02-30 and 2025-02-29, accepts leap day 2024-02-29', () => {
      expect(validateCustomDateRange({ from: '2025-02-30', to: '2025-03-01' })).toBeTruthy();
      expect(validateCustomDateRange({ from: '2025-02-29', to: '2025-03-01' })).toBeTruthy();
      expect(validateCustomDateRange({ from: '2024-02-29', to: '2024-03-01' })).toBeNull();
      expect(validateCustomDateRange({ from: '2025-06-05', to: '2025-06-05' })).toBeNull();
      expect(validateCustomDateRange({ from: '2025-06-06', to: '2025-06-05' })).toBeTruthy();
    });

    it('numeric & cell formatters preserve "-007.50", "00042", "101.00", 0 vs null vs undefined', () => {
      expect(formatReportCellValue('-007.50')).toBe('-007.50');
      expect(formatReportCellValue('00042')).toBe('00042');
      expect(formatReportCellValue('101.00')).toBe('101.00');
      expect(formatReportCellValue(0)).toBe('0');
      expect(formatReportCellValue(null)).toBe('—');
      expect(formatReportCellValue(undefined)).toBe('—');

      const cols = STOCK_PIECES_MANIFEST.columns;
      expect(
        formatSummaryCardValue({ id: 'p', label: 'Pieces', op: 'count', value: 0 }, cols),
      ).toBe('0');
      expect(
        formatSummaryCardValue(
          { id: 't', label: 'Total', op: 'sum', column: 'meters', value: '0.00' },
          cols,
        ),
      ).toBe('0.00 m');
      expect(
        formatSummaryCardValue(
          { id: 'a', label: 'Avg', op: 'avg', column: 'meters', value: null },
          cols,
        ),
      ).toBe('—');
      expect(
        formatSummaryCardValue(
          { id: 'n', label: 'Neg', op: 'sum', column: 'meters', value: '-007.50' },
          cols,
        ),
      ).toBe('-007.50 m');
    });

    it('mockReportsTransport returns 0/0.00/null/null summary on 0 matching rows and preserves [] rejection', async () => {
      setReportsTransportMode('mock');
      const emptyRes = await reportsApi.search('stock_pieces', {
        search_seq: 1,
        filters: { received: 'this_financial_year', piece: 'NO_SUCH_PIECE' },
      });
      expect(emptyRes.data.total_rows).toBe(0);
      expect(emptyRes.data.rows).toEqual([]);
      expect(Object.fromEntries(emptyRes.data.summary.map((s) => [s.id, s.value]))).toEqual({
        pieces: 0,
        total_m: '0.00',
        avg_m: null,
        max_m: null,
      });

      const normalized = normalizeSearchFilters(STOCK_PIECES_MANIFEST.parameters, {
        quality: [],
      });
      expect(normalized.quality).toBeNull();
    });

    it('reportsApi handles concurrent 401s with single-flight refresh and triggers context reload on 403 CONTEXT_REVOKED', async () => {
      await seedAuthenticatedSession(mockFetch, 'sid-conc-401', 300);
      mockFetch.mockResolvedValueOnce(
        jsonResponse(200, {
          state: 'selected',
          company: UUID_COMPANY_A,
          branch: UUID_BRANCH_A,
          outlet: null,
          financial_year: UUID_FY_A,
        }),
      );
      await contextManager.loadInitialContext('sid-conc-401');
      mockFetch.mockClear();

      const freshAccess = makeFakeJwt({ sid: 'sid-conc-401', seq: 2 });
      let refreshCount = 0;

      mockFetch.mockImplementation(async (url: string, init?: RequestInit) => {
        if (url.endsWith('/api/v1/auth/refresh')) {
          refreshCount += 1;
          return jsonResponse(200, {
            access: freshAccess,
            refresh: 'ref-conc-2',
            token_type: 'Bearer',
            expires_in: 300,
          });
        }
        if (url.endsWith('/options')) {
          const authHeader = new Headers(init?.headers).get('authorization');
          if (authHeader !== `Bearer ${freshAccess}`) {
            return problemResponse(401, 'AUTH_TOKEN_INVALID', 'Expired', 'req-401-opt');
          }
          return jsonResponse(200, { values: ['Cotton 60'], truncated: false });
        }
        return problemResponse(404, 'NOT_FOUND');
      });

      const [r1, r2] = await Promise.all([
        reportsApi.getOptions('stock_pieces', { parameter: 'quality', filters: {} }),
        reportsApi.getOptions('stock_pieces', { parameter: 'colour', filters: {} }),
      ]);
      expect(r1.data.values).toEqual(['Cotton 60']);
      expect(r2.data.values).toEqual(['Cotton 60']);
      expect(refreshCount).toBe(1);

      // 403 CONTEXT_REVOKED on read-POST triggers recoverFromContextProblem -> restartRootOptions(true, false)
      mockFetch.mockReset();
      mockFetch
        .mockResolvedValueOnce(problemResponse(403, 'CONTEXT_REVOKED', 'Revoked', 'req-403-rev'))
        .mockResolvedValueOnce(
          jsonResponse(200, {
            state: 'ok',
            level: 'company',
            selected: { company: null, branch: null, outlet: null, financial_year: null },
            auto_selected: [],
            skipped: [],
            options: [{ id: UUID_COMPANY_A, code: 'C01', name: 'Company A' }],
          }),
        );

      await expect(
        reportsApi.search('stock_pieces', {
          search_seq: 1,
          filters: { received: 'this_financial_year' },
        }),
      ).rejects.toMatchObject({ status: 403, code: 'CONTEXT_REVOKED' });

      await waitFor(() => {
        expect(contextManager.getSnapshot().status).toBe('needs_selection');
        expect(contextManager.getSnapshot().revokedNotice).toBe(true);
      });
    });

    it('drops out-of-order /options slow-parent-1 vs fast-parent-2 and ignores Back while searching', async () => {
      seedStoredOrg();
      seedStoredSession();

      let resolveSlowDesign!: (res: Response) => void;
      let resolvePendingSearch!: (res: Response) => void;
      let designCallCount = 0;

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
        if (url.endsWith('/options')) {
          const body = JSON.parse(String(init?.body ?? '{}')) as { parameter: string };
          if (body.parameter === 'quality') {
            return jsonResponse(200, { values: ['Cotton 60', 'Linen'], truncated: false });
          }
          if (body.parameter === 'design') {
            designCallCount += 1;
            if (designCallCount === 2) {
              // Slow parent-1 response
              return new Promise<Response>((resolve) => {
                resolveSlowDesign = resolve;
              });
            }
            if (designCallCount === 3) {
              // Fast parent-2 response
              return jsonResponse(200, { values: ['D105-FAST'], truncated: false });
            }
            return jsonResponse(200, { values: ['D101-INIT'], truncated: false });
          }
          return jsonResponse(200, { values: ['Red'], truncated: false });
        }
        if (url.endsWith('/search')) {
          return new Promise<Response>((resolve) => {
            resolvePendingSearch = resolve;
          });
        }
        return problemResponse(404, 'NOT_FOUND');
      });

      const view = await renderWithAllProviders(<ReportDetailScreen />);
      await waitFor(() => {
        expect(screen.getByTestId('filter-multi-select-quality')).toBeTruthy();
      });

      // Trigger parent-1 (slow design options) then parent-2 (fast design options)
      await fireEvent.press(screen.getByTestId('filter-multi-select-quality'));
      await fireEvent.press(screen.getByTestId('filter-option-quality-Cotton 60'));
      await fireEvent.press(screen.getByTestId('filter-option-quality-Linen'));

      await fireEvent.press(screen.getByTestId('filter-multi-select-design'));
      await waitFor(() => {
        expect(screen.getByTestId('filter-option-design-D105-FAST')).toBeTruthy();
      });

      // Slow parent-1 resolves AFTER fast parent-2 -> must be dropped
      await act(async () => {
        resolveSlowDesign(jsonResponse(200, { values: ['D101-STALE'], truncated: false }));
        await Promise.resolve();
      });
      expect(screen.queryByTestId('filter-option-design-D101-STALE')).toBeNull();
      expect(screen.getByTestId('filter-option-design-D105-FAST')).toBeTruthy();

      // Start search, tap Back while searching, then unmount and resolve pending search cleanly
      await fireEvent.press(screen.getByTestId('report-search-button'));
      expect(screen.getByText('Searching…')).toBeTruthy();
      await fireEvent.press(screen.getByTestId('report-back-button'));
      expect(mockRouter.back).toHaveBeenCalledTimes(1);

      await act(async () => {
        view.unmount();
        resolvePendingSearch(jsonResponse(200, makeSearchPayload()));
        await Promise.resolve();
        await Promise.resolve();
      });
    });

    it('supports switching report [id] param in place without unmount when idle', async () => {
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
        if (url.endsWith('/api/v1/reports/stock_pieces/manifest')) {
          return jsonResponse(200, STOCK_PIECES_MANIFEST);
        }
        if (url.endsWith('/api/v1/reports/dispatch_register/manifest')) {
          return jsonResponse(200, DISPATCH_REGISTER_MANIFEST);
        }
        if (url.endsWith('/options')) {
          return jsonResponse(200, { values: ['Ramesh Traders'], truncated: false });
        }
        return problemResponse(404, 'NOT_FOUND');
      });

      const view = await renderWithAllProviders(<ReportDetailScreen />);
      await waitFor(() => {
        expect(screen.getByText('Stock pieces')).toBeTruthy();
      });

      mockUseLocalSearchParams.mockReturnValue({ id: 'dispatch_register' });
      await act(async () => {
        view.rerender(
          <ThemeProvider initialMode="light">
            <AuthProvider>
              <OrgSetupProvider>
                <OrgContextProvider>
                  <ReportDetailScreen />
                </OrgContextProvider>
              </OrgSetupProvider>
            </AuthProvider>
          </ThemeProvider>,
        );
      });

      await waitFor(() => {
        expect(screen.getByText('Dispatch register')).toBeTruthy();
      });
      expect(screen.queryByTestId('filter-row-quality')).toBeNull();
    });

    it('distinguishes late 409 SEARCH_SUPERSEDED (keeps seq 2 searching) vs current 409, and clears seq store across session switches & anonymous fallback', async () => {
      let state = createInitialSearchState();
      state = beginSearch(state, 1).state;
      state = applySearchSuccess(state, 1, makeSearchPayload({ snapshot_id: 'snap-1' }), 1);

      // Simulate seq 2 in flight, late 409 for seq 1 arrives -> must NOT stop seq 2 searching
      state = beginSearch(state, 2).state;
      const afterLate409 = applySearchSuperseded(state, 1);
      expect(afterLate409).toBe(state);
      expect(afterLate409.isSearching).toBe(true);

      // 409 for current seq 2 -> stops searching without error or wiping snap-1
      const afterCurrent409 = applySearchSuperseded(state, 2);
      expect(afterCurrent409.isSearching).toBe(false);
      expect(afterCurrent409.error).toBeNull();
      expect(afterCurrent409.result?.snapshot_id).toBe('snap-1');
      expect(afterCurrent409.outputsEnabled).toBe(true);

      // Late failure for seq 1 while seq 2 is searching is also dropped
      const afterLateFail = applySearchFailure(state, 1, {
        code: 'SEARCH_TIMEOUT',
        retryable: true,
      });
      expect(afterLateFail).toBe(state);

      // Session switch & anonymous fallback on reportSearchSeqStore
      expect(reportSearchSeqStore.nextSearchSeq('anonymous', 'stock_pieces')).toBe(1);
      await seedAuthenticatedSession(mockFetch, 'sid-seq-a', 300);
      expect(reportSearchSeqStore.nextSearchSeq('sid-seq-a', 'stock_pieces')).toBe(1);
      expect(reportSearchSeqStore.nextSearchSeq('sid-seq-a', 'stock_pieces')).toBe(2);
      await seedAuthenticatedSession(mockFetch, 'sid-seq-b', 300);
      expect(reportSearchSeqStore.getLatestSearchSeq('sid-seq-a', 'stock_pieces')).toBe(0);
      expect(reportSearchSeqStore.nextSearchSeq('sid-seq-b', 'stock_pieces')).toBe(1);
    });

    it('deselecting all items in multi_select sends null (never []) when Search is pressed', async () => {
      seedStoredOrg();
      seedStoredSession();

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
          return jsonResponse(200, STOCK_PIECES_MANIFEST);
        }
        if (url.endsWith('/options')) {
          return jsonResponse(200, { values: ['Cotton 60', 'Linen'], truncated: false });
        }
        if (url.endsWith('/search')) {
          searchBodies.push(JSON.parse(String(init?.body ?? '{}')) as Record<string, unknown>);
          return jsonResponse(200, makeSearchPayload());
        }
        return problemResponse(404, 'NOT_FOUND');
      });

      await renderWithAllProviders(<ReportDetailScreen />);
      await waitFor(() => {
        expect(screen.getByTestId('filter-multi-select-quality')).toBeTruthy();
      });

      // Select Cotton 60, then deselect Cotton 60 -> filter becomes null, never []
      await fireEvent.press(screen.getByTestId('filter-multi-select-quality'));
      await fireEvent.press(screen.getByTestId('filter-option-quality-Cotton 60'));
      await fireEvent.press(screen.getByTestId('filter-option-quality-Cotton 60'));

      await fireEvent.press(screen.getByTestId('report-search-button'));
      await waitFor(() => {
        expect(searchBodies).toHaveLength(1);
      });
      const filters = searchBodies[0].filters as Record<string, unknown>;
      expect(filters.quality).toBeNull();
    });
  });

  describe('Reproducible bugs uncovered by Gate 2 challenge', () => {
    it('BUG-1: stale /options response from prior company context overwrites new context options because optionsReqSeqRef resets to {}', async () => {
      seedStoredOrg();
      seedStoredSession();

      let currentCompany = UUID_COMPANY_A;
      let resolveOldCompanyQuality!: (res: Response) => void;
      let qualityCall = 0;

      mockFetch.mockImplementation(async (url: string, init?: RequestInit) => {
        if (url.endsWith('/api/v1/context')) {
          return jsonResponse(200, {
            state: 'selected',
            company: currentCompany,
            branch: UUID_BRANCH_A,
            outlet: null,
            financial_year: UUID_FY_A,
          });
        }
        if (url.endsWith('/manifest')) {
          return jsonResponse(200, STOCK_PIECES_MANIFEST);
        }
        if (url.endsWith('/options')) {
          const body = JSON.parse(String(init?.body ?? '{}')) as { parameter: string };
          if (body.parameter === 'quality') {
            qualityCall += 1;
            if (qualityCall === 1) {
              // Slow Company A options (seq = 1)
              return new Promise<Response>((resolve) => {
                resolveOldCompanyQuality = resolve;
              });
            }
            // Slow/pending Company B options (also gets seq = 1 after optionsReqSeqRef = {})
            return new Promise<Response>(() => {});
          }
          return jsonResponse(200, { values: [], truncated: false });
        }
        return problemResponse(404, 'NOT_FOUND');
      });

      await renderWithAllProviders(<ReportDetailScreen />);
      await waitFor(() => {
        expect(qualityCall).toBe(1);
      });

      // Switch context to Company B while Company A's /options is still in-flight
      currentCompany = UUID_COMPANY_B;
      await act(async () => {
        await contextManager.loadInitialContext('sid-chal-1');
      });
      await waitFor(() => {
        expect(qualityCall).toBe(2);
      });

      // Company A's stale /options resolves late -> MUST NOT populate Company B's filter
      await act(async () => {
        resolveOldCompanyQuality(
          jsonResponse(200, { values: ['STALE_COMPANY_A_QUALITY'], truncated: false }),
        );
        await Promise.resolve();
        await Promise.resolve();
      });

      await fireEvent.press(screen.getByTestId('filter-multi-select-quality'));
      expect(screen.queryByTestId('filter-option-quality-STALE_COMPANY_A_QUALITY')).toBeNull();
    });

    it('BUG-2: slow in-flight /search from Company A bleeds into Company B report screen after context switch', async () => {
      seedStoredOrg();
      seedStoredSession();

      let currentCompany = UUID_COMPANY_A;
      let resolveCompanyASearch!: (res: Response) => void;

      mockFetch.mockImplementation(async (url: string) => {
        if (url.endsWith('/api/v1/context')) {
          return jsonResponse(200, {
            state: 'selected',
            company: currentCompany,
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
        if (url.endsWith('/search')) {
          return new Promise<Response>((resolve) => {
            resolveCompanyASearch = resolve;
          });
        }
        return problemResponse(404, 'NOT_FOUND');
      });

      await renderWithAllProviders(<ReportDetailScreen />);
      await waitFor(() => {
        expect(screen.getByTestId('report-search-button')).toBeTruthy();
      });

      // Start Search in Company A (seq = 1)
      await fireEvent.press(screen.getByTestId('report-search-button'));
      expect(screen.getByText('Searching…')).toBeTruthy();

      // Switch context to Company B while Company A's search is still in-flight
      currentCompany = UUID_COMPANY_B;
      await act(async () => {
        await contextManager.loadInitialContext('sid-chal-1');
      });
      await waitFor(() => {
        expect(screen.getByTestId('report-initial-state')).toBeTruthy();
      });

      // Company A's slow search resolves -> MUST be dropped and NOT shown in Company B
      await act(async () => {
        resolveCompanyASearch(
          jsonResponse(
            200,
            makeSearchPayload({
              snapshot_id: 'snap-company-a',
              rows: [
                {
                  ...FIVE_PIECE_ROWS[0],
                  piece_no: 'COMPANY_A_LEAK_P001',
                },
              ],
              total_rows: 1,
            }),
          ),
        );
        await Promise.resolve();
        await Promise.resolve();
      });

      expect(screen.queryByText('COMPANY_A_LEAK_P001')).toBeNull();
      expect(screen.getByTestId('report-initial-state')).toBeTruthy();
      expect(screen.getByTestId('report-output-excel').props.accessibilityState?.disabled).toBe(
        true,
      );
    });

    it('BUG-3: non-recoverable 401 AUTH_REQUIRED on read-POST resets context without invalidating session, wedging ReportDetailScreen on infinite skeleton', async () => {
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
        if (url.endsWith('/search')) {
          return problemResponse(401, 'AUTH_REQUIRED', 'Authentication required', 'req-401-req');
        }
        return problemResponse(404, 'NOT_FOUND');
      });

      await renderWithAllProviders(<ReportDetailScreen />);
      await waitFor(() => {
        expect(screen.getByTestId('report-search-button')).toBeTruthy();
      });

      await fireEvent.press(screen.getByTestId('report-search-button'));

      // Expected: session invalidated -> redirects to '/' (login), NOT stuck on report-detail-skeleton
      await waitFor(() => {
        expect(screen.getByTestId('redirect').props.accessibilityLabel).toBe('/');
      });
    });

    it('BUG-4: showDateErrors stays true when switching from Custom back to quick range and reopening Custom', async () => {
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

      await renderWithAllProviders(<ReportDetailScreen />);
      await waitFor(() => {
        expect(screen.getByTestId('report-search-button')).toBeTruthy();
      });

      // Open Custom and hit Search with empty dates -> triggers date validation error
      await fireEvent.press(screen.getByTestId('filter-quick-range-received-custom'));
      await fireEvent.press(screen.getByTestId('report-search-button'));
      expect(screen.getByTestId('filter-date-error-received')).toBeTruthy();

      // Switch back to quick range, then open Custom again -> fresh empty Custom should NOT pre-show error
      await fireEvent.press(screen.getByTestId('filter-quick-range-received-this_financial_year'));
      await fireEvent.press(screen.getByTestId('filter-quick-range-received-custom'));
      expect(screen.queryByTestId('filter-date-error-received')).toBeNull();
    });

    it('BUG-5: discarding a 200 response for current latestSearchSeq due to stale X-Permission-Epoch leaves isSearching stuck true', () => {
      let state = createInitialSearchState();
      state = beginSearch(state, 1).state;
      state = applySearchSuccess(state, 1, makeSearchPayload(), 3); // latestPermissionEpoch = 3

      // Start search seq 2; server responds 200 with stale epoch 2 < 3
      state = beginSearch(state, 2).state;
      expect(state.isSearching).toBe(true);

      const afterStaleEpoch = applySearchSuccess(state, 2, makeSearchPayload(), 2);
      expect(afterStaleEpoch.isSearching).toBe(false);
    });
  });
});
