import { resetMockReportsState, mockReportsTransport } from '../src/reports/mockReportsTransport';
import {
  getReportsTransportMode,
  reportsApi,
  setReportsTransportMode,
} from '../src/reports/reportsApi';
import {
  applyNonSearchPermissionEpoch,
  applySearchFailure,
  applySearchSuccess,
  applySearchSuperseded,
  beginSearch,
  createInitialSearchState,
  expireSearchSnapshot,
  getTransitiveDependents,
  initFilterValues,
  invalidateOutputsOnFilterChange,
  isSnapshotExpired,
  normalizeSearchFilters,
  REPORT_COPY,
  reportSearchSeqStore,
  resetReportSearchSeqStore,
  validateCustomDateRange,
} from '../src/reports/searchState';
import { FIVE_PIECE_ROWS, STOCK_PIECES_MANIFEST } from '../src/reports/fixtures';
import type { ReportParameter, ReportSearchResponse } from '../src/reports/types';
import { ApiClientError } from '../src/auth/apiClient';
import { sessionManager } from '../src/auth/sessionManager';
import { contextManager } from '../src/context';
import { mockSecureStore, mockSecureStoreBacking } from '../jest.setup';
import { makeFakeJwt } from './auth.test';

function jsonResponse(
  status: number,
  body: unknown,
  headers: Record<string, string> = {},
): Response {
  const responseHeaders = new Headers({
    'content-type': status >= 400 ? 'application/problem+json' : 'application/json',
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
  requestId = 'req-rep-1',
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

async function seedAuthenticatedSession(mockFetch: jest.Mock, sid = 'sid-rep-1', expiresIn = 300) {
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

function makeSearchPayload(overrides: Partial<ReportSearchResponse> = {}): ReportSearchResponse {
  return {
    snapshot_id: 'snap-1',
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
      company_id: 'comp-1',
      branch_id: 'branch-1',
      outlet_id: null,
      financial_year_id: 'fy-1',
    },
    filters: { received: 'this_financial_year', quality: 'all' },
    watermark: '2025-07-05T12:00:00Z',
    expires_at: new Date(Date.now() + 1_800_000).toISOString(),
    ...overrides,
  };
}

describe('MR1 reportsApi, mockReportsTransport & auth boundary', () => {
  const mockFetch = jest.fn();
  let originalFetch: typeof fetch;

  beforeEach(async () => {
    mockFetch.mockReset();
    mockSecureStoreBacking.clear();
    jest.clearAllMocks();
    originalFetch = globalThis.fetch;
    globalThis.fetch = mockFetch as unknown as typeof fetch;
    setReportsTransportMode(null);
    resetMockReportsState();
    resetReportSearchSeqStore();
    contextManager.resetContextState();
    await sessionManager.logout();
    mockFetch.mockReset();
    mockSecureStoreBacking.clear();
    jest.clearAllMocks();
  });

  afterEach(() => {
    setReportsTransportMode(null);
    resetMockReportsState();
    resetReportSearchSeqStore();
    contextManager.resetContextState();
    globalThis.fetch = originalFetch;
    jest.restoreAllMocks();
  });

  describe('mockReportsTransport parity & contract shapes', () => {
    beforeEach(() => {
      setReportsTransportMode('mock');
    });

    it('GET /api/v1/reports returns grouped catalogue with permissionEpoch', async () => {
      const res = await reportsApi.getCatalogue();
      expect(res.permissionEpoch).toEqual(expect.any(Number));
      expect(res.data.groups.length).toBeGreaterThanOrEqual(1);
      const stockGroup = res.data.groups.find((g) => g.id === 'stock');
      expect(stockGroup).toBeDefined();
      expect(stockGroup?.reports).toEqual(
        expect.arrayContaining([
          expect.objectContaining({ id: 'stock_pieces', name: 'Stock pieces', version: 1 }),
        ]),
      );
    });

    it('GET /api/v1/reports/{id}/manifest returns client_view without data_source, permission, or parameter.filter', async () => {
      const res = await reportsApi.getManifest('stock_pieces');
      expect(res.permissionEpoch).toEqual(expect.any(Number));
      const manifest = res.data as unknown as Record<string, unknown>;
      expect(manifest.id).toBe('stock_pieces');
      expect(manifest).not.toHaveProperty('data_source');
      expect(manifest).not.toHaveProperty('permission');

      for (const param of res.data.parameters) {
        expect(param as unknown as Record<string, unknown>).not.toHaveProperty('filter');
      }

      const paramTypes = res.data.parameters.map((p) => p.type);
      expect(paramTypes).toContain('date_range');
      expect(paramTypes).toContain('select');
      expect(paramTypes).toContain('multi_select');
      expect(paramTypes).toContain('text');

      await expect(reportsApi.getManifest('nonexistent_report')).rejects.toMatchObject({
        status: 404,
        code: 'NOT_FOUND',
      });

      await expect(reportsApi.getManifest('toString')).rejects.toMatchObject({
        status: 404,
        code: 'NOT_FOUND',
      });
      await expect(reportsApi.getManifest('__proto__')).rejects.toMatchObject({
        status: 404,
        code: 'NOT_FOUND',
      });
    });

    it('POST /api/v1/reports/{id}/options narrows child options by depends_on, reports truncated, and rejects []', async () => {
      const allDesigns = await reportsApi.getOptions('stock_pieces', {
        parameter: 'design',
        filters: { quality: 'all' },
      });
      expect(allDesigns.data.values).toEqual(['D101', 'D102', 'D103', 'D104', 'D105']);
      expect(allDesigns.data.truncated).toBe(false);

      const narrowed = await reportsApi.getOptions('stock_pieces', {
        parameter: 'design',
        filters: { quality: ['Cotton 60'] },
      });
      expect(narrowed.data.values).toEqual(['D101']);

      await expect(
        reportsApi.getOptions('stock_pieces', {
          parameter: 'design',
          filters: { quality: [] },
        }),
      ).rejects.toMatchObject({
        status: 400,
        code: 'VALIDATION_ERROR',
      });
    });

    it('POST /api/v1/reports/{id}/search returns exact 5-piece fixture strings without float drift & preserves leading zeros', async () => {
      const res = await reportsApi.search('stock_pieces', {
        search_seq: 1,
        filters: {
          received: 'this_financial_year',
          quality: 'all',
        },
        page_size: 25,
      });

      expect(res.data.total_rows).toBe(5);
      expect(res.data.rows).toHaveLength(5);

      const summaryMap = Object.fromEntries(res.data.summary.map((s) => [s.id, s.value]));
      expect(summaryMap.pieces).toBe(5);
      expect(summaryMap.total_m).toBe('534.25');
      expect(summaryMap.avg_m).toBe('106.85');
      expect(summaryMap.max_m).toBe('120.25');
      expect(typeof summaryMap.total_m).toBe('string');
      expect(typeof summaryMap.avg_m).toBe('string');

      const row1 = res.data.rows.find((r) => r.piece_no === 'P001');
      const row3 = res.data.rows.find((r) => r.piece_no === 'P003');
      expect(row1?.lot).toBe('007');
      expect(row3?.meters).toBe('101.00');
    });

    it('POST /api/v1/reports/{id}/search rejects stale/repeated search_seq with 409 SEARCH_SUPERSEDED', async () => {
      await reportsApi.search('stock_pieces', {
        search_seq: 2,
        filters: { received: 'this_financial_year', quality: 'all' },
      });

      await expect(
        reportsApi.search('stock_pieces', {
          search_seq: 1,
          filters: { received: 'this_financial_year', quality: 'all' },
        }),
      ).rejects.toMatchObject({
        status: 409,
        code: 'SEARCH_SUPERSEDED',
      });

      await expect(
        reportsApi.search('stock_pieces', {
          search_seq: 2,
          filters: { received: 'this_financial_year', quality: 'all' },
        }),
      ).rejects.toMatchObject({
        status: 409,
        code: 'SEARCH_SUPERSEDED',
      });

      resetMockReportsState();
      const afterReset = await reportsApi.search('stock_pieces', {
        search_seq: 1,
        filters: { received: 'this_financial_year', quality: 'all' },
      });
      expect(afterReset.data.total_rows).toBe(5);
    });

    it('mockReportsTransport supports test overrides for 422 RESULT_LIMIT, 503 SEARCH_TIMEOUT, and truncated options', async () => {
      mockReportsTransport.setNextError('search', {
        status: 422,
        code: 'RESULT_LIMIT',
        retryable: false,
      });
      await expect(
        reportsApi.search('stock_pieces', {
          search_seq: 1,
          filters: { received: 'this_financial_year' },
        }),
      ).rejects.toMatchObject({
        status: 422,
        code: 'RESULT_LIMIT',
        retryable: false,
      });

      mockReportsTransport.setNextError('search', {
        status: 503,
        code: 'SEARCH_TIMEOUT',
        retryable: true,
      });
      await expect(
        reportsApi.search('stock_pieces', {
          search_seq: 2,
          filters: { received: 'this_financial_year' },
        }),
      ).rejects.toMatchObject({
        status: 503,
        code: 'SEARCH_TIMEOUT',
        retryable: true,
      });
    });
  });

  describe('live transport, headers, proactive refresh, and safe read-POST 401 retry', () => {
    it('sends Bearer + X-Request-ID without client-forged tenant/company headers and parses X-Permission-Epoch', async () => {
      await seedAuthenticatedSession(mockFetch, 'sid-live-1', 300);

      mockFetch.mockResolvedValueOnce(
        jsonResponse(
          200,
          { groups: [{ id: 'stock', name: 'Stock', reports: [] }] },
          { 'Cache-Control': 'no-store', 'X-Permission-Epoch': '7' },
        ),
      );

      const res = await reportsApi.getCatalogue();
      expect(res.permissionEpoch).toBe(7);
      expect(mockFetch).toHaveBeenCalledTimes(1);
      const [url, init] = mockFetch.mock.calls[0] as [string, RequestInit];
      expect(url).toMatch(/\/api\/v1\/reports$/);
      const headers = new Headers(init.headers);
      expect(headers.get('authorization')).toMatch(/^Bearer /);
      expect(headers.get('x-request-id')).toBeTruthy();
      expect(headers.get('accept')).toContain('application/json');
      expect(headers.get('x-tenant-id')).toBeNull();
      expect(headers.get('x-company-id')).toBeNull();
    });

    it('proactively refreshes near-expiry token (<= 30s) before calling report endpoint', async () => {
      await seedAuthenticatedSession(mockFetch, 'sid-near-exp', 20); // expires in 20s <= 30s
      const refreshedAccess = makeFakeJwt({ sid: 'sid-near-exp', seq: 2 });

      mockFetch
        .mockResolvedValueOnce(
          jsonResponse(200, {
            access: refreshedAccess,
            refresh: 'ref-near-exp-2',
            token_type: 'Bearer',
            expires_in: 300,
          }),
        )
        .mockResolvedValueOnce(
          jsonResponse(200, makeSearchPayload(), {
            'Cache-Control': 'no-store',
            'X-Permission-Epoch': '2',
          }),
        );

      const res = await reportsApi.search('stock_pieces', {
        search_seq: 1,
        filters: { received: 'this_financial_year' },
      });

      expect(res.data.total_rows).toBe(5);
      expect(mockFetch).toHaveBeenCalledTimes(2);
      expect(String(mockFetch.mock.calls[0][0])).toMatch(/\/api\/v1\/auth\/refresh$/);
      expect(String(mockFetch.mock.calls[1][0])).toMatch(
        /\/api\/v1\/reports\/stock_pieces\/search$/,
      );
      const searchHeaders = new Headers((mockFetch.mock.calls[1][1] as RequestInit).headers);
      expect(searchHeaders.get('authorization')).toBe(`Bearer ${refreshedAccess}`);
    });

    it('retries idempotent read-POST (/search, /options) ONCE on 401 AUTH_TOKEN_INVALID without resetting context, while keeping sessionManager mutation-POST non-retry', async () => {
      await seedAuthenticatedSession(mockFetch, 'sid-read-retry', 300);

      // Seed active context so we verify context is NOT wiped on recoverable 401
      mockFetch.mockResolvedValueOnce(
        jsonResponse(200, {
          state: 'selected',
          company: 'c1',
          branch: 'b1',
          outlet: null,
          financial_year: 'fy1',
        }),
      );
      await contextManager.loadInitialContext('sid-read-retry');
      mockFetch.mockClear();

      const freshAccess = makeFakeJwt({ sid: 'sid-read-retry', seq: 2 });
      mockFetch
        .mockResolvedValueOnce(problemResponse(401, 'AUTH_TOKEN_INVALID', 'req-401-search'))
        .mockResolvedValueOnce(
          jsonResponse(200, {
            access: freshAccess,
            refresh: 'ref-read-retry-2',
            token_type: 'Bearer',
            expires_in: 300,
          }),
        )
        .mockResolvedValueOnce(
          jsonResponse(200, makeSearchPayload(), {
            'Cache-Control': 'no-store',
            'X-Permission-Epoch': '4',
          }),
        );

      const searchRes = await reportsApi.search('stock_pieces', {
        search_seq: 1,
        filters: { received: 'this_financial_year' },
      });

      expect(searchRes.data.total_rows).toBe(5);
      expect(searchRes.permissionEpoch).toBe(4);
      expect(contextManager.getSnapshot().status).toBe('selected');
      expect(mockFetch).toHaveBeenCalledTimes(3);
      expect(String(mockFetch.mock.calls[1][0])).toMatch(/\/api\/v1\/auth\/refresh$/);
      const retryHeaders = new Headers((mockFetch.mock.calls[2][1] as RequestInit).headers);
      expect(retryHeaders.get('authorization')).toBe(`Bearer ${freshAccess}`);

      // Verify sessionManager.authorizedFetch mutation-POST STILL does NOT retry on 401
      mockFetch.mockClear();
      const postAccess = makeFakeJwt({ sid: 'sid-read-retry', seq: 3 });
      mockFetch
        .mockResolvedValueOnce(problemResponse(401, 'AUTH_TOKEN_INVALID', 'req-401-mut'))
        .mockResolvedValueOnce(
          jsonResponse(200, {
            access: postAccess,
            refresh: 'ref-read-retry-3',
            token_type: 'Bearer',
            expires_in: 300,
          }),
        );

      const mutRes = await sessionManager.authorizedFetch('/api/v1/orders', {
        method: 'POST',
        body: JSON.stringify({ ok: true }),
      });
      expect(mutRes.status).toBe(401);
      expect(mockFetch).toHaveBeenCalledTimes(2); // initial POST + refresh, NO retry POST
    });

    it('invalidates session and resets contextManager on terminal 401 (non-recoverable 401 or 401 after retry)', async () => {
      await seedAuthenticatedSession(mockFetch, 'sid-term-401-a', 300);
      mockFetch.mockResolvedValueOnce(
        jsonResponse(200, {
          state: 'selected',
          company: 'c1',
          branch: 'b1',
          outlet: null,
          financial_year: 'fy1',
        }),
      );
      await contextManager.loadInitialContext('sid-term-401-a');
      mockFetch.mockClear();

      // Case 1: non-recoverable 401 AUTH_REQUIRED (plus best-effort logout call if any)
      mockFetch
        .mockResolvedValueOnce(
          problemResponse(401, 'AUTH_REQUIRED', 'Login required', 'req-401-req'),
        )
        .mockResolvedValueOnce(jsonResponse(204, ''));

      await expect(
        reportsApi.search('stock_pieces', {
          search_seq: 1,
          filters: { received: 'this_financial_year' },
        }),
      ).rejects.toMatchObject({
        status: 401,
        code: 'AUTH_REQUIRED',
      });
      expect(sessionManager.getSession()).toBeNull();
      expect(contextManager.getSnapshot().status).toBe('idle');

      // Case 2: 401 AUTH_TOKEN_INVALID -> refresh succeeds -> retry STILL returns 401
      await seedAuthenticatedSession(mockFetch, 'sid-term-401-b', 300);
      mockFetch.mockResolvedValueOnce(
        jsonResponse(200, {
          state: 'selected',
          company: 'c1',
          branch: 'b1',
          outlet: null,
          financial_year: 'fy1',
        }),
      );
      await contextManager.loadInitialContext('sid-term-401-b');
      mockFetch.mockClear();

      const freshAccess = makeFakeJwt({ sid: 'sid-term-401-b', seq: 2 });
      mockFetch
        .mockResolvedValueOnce(problemResponse(401, 'AUTH_TOKEN_INVALID', 'Expired', 'req-401-1'))
        .mockResolvedValueOnce(
          jsonResponse(200, {
            access: freshAccess,
            refresh: 'ref-term-401-b-2',
            token_type: 'Bearer',
            expires_in: 300,
          }),
        )
        .mockResolvedValueOnce(problemResponse(401, 'AUTH_TOKEN_INVALID', 'Revoked', 'req-401-2'))
        .mockResolvedValueOnce(jsonResponse(204, ''));

      await expect(
        reportsApi.search('stock_pieces', {
          search_seq: 1,
          filters: { received: 'this_financial_year' },
        }),
      ).rejects.toMatchObject({
        status: 401,
        code: 'AUTH_TOKEN_INVALID',
      });
      expect(sessionManager.getSession()).toBeNull();
      expect(contextManager.getSnapshot().status).toBe('idle');
    });

    it('throws ApiClientError for 422 RESULT_LIMIT and 503 SEARCH_TIMEOUT on live transport', async () => {
      await seedAuthenticatedSession(mockFetch, 'sid-err-1', 300);

      mockFetch.mockResolvedValueOnce(
        problemResponse(422, 'RESULT_LIMIT', 'Too many rows', 'req-422', false),
      );
      await expect(
        reportsApi.search('stock_pieces', {
          search_seq: 1,
          filters: { received: 'this_financial_year' },
        }),
      ).rejects.toThrow(ApiClientError);

      mockFetch.mockResolvedValueOnce(
        problemResponse(503, 'SEARCH_TIMEOUT', 'Query timed out', 'req-503', true),
      );
      await expect(
        reportsApi.search('stock_pieces', {
          search_seq: 2,
          filters: { received: 'this_financial_year' },
        }),
      ).rejects.toMatchObject({
        status: 503,
        code: 'SEARCH_TIMEOUT',
        retryable: true,
        requestId: 'req-503',
      });
    });

    it('aborts 401 retry and does not send session B token if session changes before retry', async () => {
      await seedAuthenticatedSession(mockFetch, 'sid-old-a', 300);
      mockFetch.mockResolvedValueOnce(
        jsonResponse(200, {
          state: 'selected',
          company: 'c1',
          branch: 'b1',
          outlet: null,
          financial_year: 'fy1',
        }),
      );
      await contextManager.loadInitialContext('sid-old-a');
      mockFetch.mockClear();

      const accessB = makeFakeJwt({ sid: 'sid-new-b', seq: 1 });
      let searchCallCount = 0;

      mockFetch.mockImplementation(async (url: string) => {
        if (url.endsWith('/api/v1/auth/login')) {
          return jsonResponse(200, {
            access: accessB,
            refresh: 'ref-new-b',
            token_type: 'Bearer',
            expires_in: 300,
          });
        }
        if (url.endsWith('/search')) {
          searchCallCount += 1;
          const headers = new Headers({
            'content-type': 'application/problem+json',
            'X-Request-ID': 'req-401-stale-retry',
          });
          const resObj = {
            ok: false,
            status: 401,
            headers,
            json: async () => {
              await sessionManager.login('userb', 'pw');
              return {
                type: 'https://api.isolutions.example/problems/auth_token_invalid',
                title: 'AUTH_TOKEN_INVALID',
                status: 401,
                code: 'AUTH_TOKEN_INVALID',
                detail: 'Expired',
                request_id: 'req-401-stale-retry',
                retryable: false,
              };
            },
            clone() {
              return resObj;
            },
          };
          return resObj as unknown as Response;
        }
        return problemResponse(404, 'NOT_FOUND');
      });

      await expect(
        reportsApi.search('stock_pieces', {
          search_seq: 1,
          filters: { received: 'this_financial_year' },
        }),
      ).rejects.toMatchObject({
        status: 401,
        code: 'AUTH_TOKEN_INVALID',
      });

      expect(searchCallCount).toBe(1);
      expect(sessionManager.getSession()?.sid).toBe('sid-new-b');
      expect(contextManager.getSnapshot().status).toBe('selected');
    });

    it('does not log out session B or reset context on terminal 401 from stale session A', async () => {
      await seedAuthenticatedSession(mockFetch, 'sid-stale-term-a', 300);
      mockFetch.mockResolvedValueOnce(
        jsonResponse(200, {
          state: 'selected',
          company: 'c1',
          branch: 'b1',
          outlet: null,
          financial_year: 'fy1',
        }),
      );
      await contextManager.loadInitialContext('sid-stale-term-a');
      mockFetch.mockClear();

      const accessB = makeFakeJwt({ sid: 'sid-active-b', seq: 1 });
      let logoutCalls = 0;

      mockFetch.mockImplementation(async (url: string) => {
        if (url.endsWith('/api/v1/auth/login')) {
          return jsonResponse(200, {
            access: accessB,
            refresh: 'ref-active-b',
            token_type: 'Bearer',
            expires_in: 300,
          });
        }
        if (url.endsWith('/api/v1/auth/logout')) {
          logoutCalls += 1;
          return jsonResponse(204, '');
        }
        if (url.endsWith('/search')) {
          const headers = new Headers({
            'content-type': 'application/problem+json',
            'X-Request-ID': 'req-401-stale-term',
          });
          const resObj = {
            ok: false,
            status: 401,
            headers,
            json: async () => {
              await sessionManager.login('userb', 'pw');
              return {
                type: 'https://api.isolutions.example/problems/auth_required',
                title: 'AUTH_REQUIRED',
                status: 401,
                code: 'AUTH_REQUIRED',
                detail: 'Session ended',
                request_id: 'req-401-stale-term',
                retryable: false,
              };
            },
            clone() {
              return resObj;
            },
          };
          return resObj as unknown as Response;
        }
        return problemResponse(404, 'NOT_FOUND');
      });

      await expect(
        reportsApi.search('stock_pieces', {
          search_seq: 1,
          filters: { received: 'this_financial_year' },
        }),
      ).rejects.toMatchObject({
        status: 401,
        code: 'AUTH_REQUIRED',
      });

      expect(logoutCalls).toBe(0);
      expect(sessionManager.getSession()?.sid).toBe('sid-active-b');
      expect(contextManager.getSnapshot().status).toBe('selected');
    });
  });

  describe('getReportsTransportMode release-mode safety', () => {
    const globals = globalThis as { __DEV__?: boolean };
    const env = process.env as Record<string, string | undefined>;
    let origDev: boolean | undefined;
    let origNodeEnv: string | undefined;
    let origMockFlag: string | undefined;
    let origDeviceGate: string | undefined;

    beforeEach(() => {
      origDev = globals.__DEV__;
      origNodeEnv = env.NODE_ENV;
      origMockFlag = env.EXPO_PUBLIC_REPORTS_MOCK;
      origDeviceGate = env.EXPO_PUBLIC_DEVICE_GATE;
      setReportsTransportMode(null);
    });

    afterEach(() => {
      globals.__DEV__ = origDev;
      if (origNodeEnv === undefined) {
        delete env.NODE_ENV;
      } else {
        env.NODE_ENV = origNodeEnv;
      }
      if (origMockFlag === undefined) {
        delete env.EXPO_PUBLIC_REPORTS_MOCK;
      } else {
        env.EXPO_PUBLIC_REPORTS_MOCK = origMockFlag;
      }
      if (origDeviceGate === undefined) {
        delete env.EXPO_PUBLIC_DEVICE_GATE;
      } else {
        env.EXPO_PUBLIC_DEVICE_GATE = origDeviceGate;
      }
      setReportsTransportMode(null);
    });

    it('never falls back to mock in release builds (__DEV__ === false) even when EXPO_PUBLIC_DEVICE_GATE=1', () => {
      globals.__DEV__ = false;
      env.NODE_ENV = 'production';
      delete env.EXPO_PUBLIC_REPORTS_MOCK;
      delete env.EXPO_PUBLIC_DEVICE_GATE;

      expect(getReportsTransportMode()).toBe('live');

      env.EXPO_PUBLIC_DEVICE_GATE = '1';
      expect(getReportsTransportMode()).toBe('live');

      // Failing control: explicit EXPO_PUBLIC_REPORTS_MOCK=1 activates mock; 0 forces live
      env.EXPO_PUBLIC_REPORTS_MOCK = '1';
      expect(getReportsTransportMode()).toBe('mock');

      env.EXPO_PUBLIC_REPORTS_MOCK = '0';
      expect(getReportsTransportMode()).toBe('live');
    });

    it('defaults to live in NODE_ENV=test and mock in __DEV__ when env var is unset', () => {
      env.NODE_ENV = 'test';
      delete env.EXPO_PUBLIC_REPORTS_MOCK;
      expect(getReportsTransportMode()).toBe('live');

      env.NODE_ENV = 'development';
      globals.__DEV__ = true;
      expect(getReportsTransportMode()).toBe('mock');

      env.EXPO_PUBLIC_REPORTS_MOCK = '0';
      expect(getReportsTransportMode()).toBe('live');
    });
  });

  describe('searchState pure state machine & reportSearchSeqStore', () => {
    it('persists monotonic search_seq across report reopen in same session and resets on logout/session change', async () => {
      expect(reportSearchSeqStore.getLatestSearchSeq('sid-a', 'stock_pieces')).toBe(0);
      expect(reportSearchSeqStore.nextSearchSeq('sid-a', 'stock_pieces')).toBe(1);
      expect(reportSearchSeqStore.nextSearchSeq('sid-a', 'stock_pieces')).toBe(2);
      // Simulated unmount & reopen in same session:
      expect(reportSearchSeqStore.getLatestSearchSeq('sid-a', 'stock_pieces')).toBe(2);
      expect(reportSearchSeqStore.nextSearchSeq('sid-a', 'stock_pieces')).toBe(3);

      // Independent per reportId and session
      expect(reportSearchSeqStore.nextSearchSeq('sid-a', 'other_report')).toBe(1);
      expect(reportSearchSeqStore.nextSearchSeq('sid-b', 'stock_pieces')).toBe(1);

      // Reset on logout
      await sessionManager.logout();
      expect(reportSearchSeqStore.getLatestSearchSeq('sid-a', 'stock_pieces')).toBe(0);
    });

    it('enforces repeat-tap guard while searching and drops out-of-order late search_seq responses', () => {
      let state = createInitialSearchState();
      expect(state.hasSearched).toBe(false);
      expect(state.outputsEnabled).toBe(false);

      const first = beginSearch(state, 1);
      expect(first.started).toBe(true);
      state = first.state;
      expect(state.isSearching).toBe(true);
      expect(state.latestSearchSeq).toBe(1);

      // Repeat tap while searching is a no-op
      const repeat = beginSearch(state, 2);
      expect(repeat.started).toBe(false);
      expect(repeat.state).toBe(state);

      // Suppose seq 2 is forced / issued later and seq 1 resolves late after seq 2
      state = { ...state, isSearching: true, latestSearchSeq: 2 };
      const latePayload = makeSearchPayload({ snapshot_id: 'stale-seq-1', total_rows: 1 });
      const afterLate = applySearchSuccess(state, 1, latePayload, 1);
      expect(afterLate).toBe(state);
      expect(afterLate.result).toBeNull();
      expect(afterLate.isSearching).toBe(true);

      // Late failure for seq 1 is also dropped
      const afterLateErr = applySearchFailure(state, 1, {
        code: 'SEARCH_TIMEOUT',
        retryable: true,
      });
      expect(afterLateErr).toBe(state);

      // Seq 2 succeeds
      const freshPayload = makeSearchPayload({ snapshot_id: 'fresh-seq-2' });
      state = applySearchSuccess(state, 2, freshPayload, 1);
      expect(state.isSearching).toBe(false);
      expect(state.hasSearched).toBe(true);
      expect(state.result?.snapshot_id).toBe('fresh-seq-2');
      expect(state.outputsEnabled).toBe(true);
    });

    it('ignores 409 SEARCH_SUPERSEDED without clearing prior results or showing error', () => {
      let state = createInitialSearchState();
      state = beginSearch(state, 1).state;
      state = applySearchSuccess(state, 1, makeSearchPayload({ snapshot_id: 'snap-ok' }), 1);

      state = beginSearch(state, 2).state;
      state = applySearchSuperseded(state, 2);

      expect(state.isSearching).toBe(false);
      expect(state.error).toBeNull();
      expect(state.result?.snapshot_id).toBe('snap-ok');
      expect(state.outputsEnabled).toBe(true);
    });

    it('keeps previous results and disables outputs on failure, and adds narrow-filters prompt on 422 RESULT_LIMIT', () => {
      let state = createInitialSearchState();
      state = beginSearch(state, 1).state;
      state = applySearchSuccess(state, 1, makeSearchPayload({ snapshot_id: 'prev-snap' }), 1);
      expect(state.outputsEnabled).toBe(true);

      state = beginSearch(state, 2).state;
      state = applySearchFailure(state, 2, {
        code: 'RESULT_LIMIT',
        requestId: 'req-422',
        retryable: false,
      });

      expect(state.isSearching).toBe(false);
      expect(state.outputsEnabled).toBe(false);
      expect(state.result?.snapshot_id).toBe('prev-snap');
      expect(state.error?.message).toBe(REPORT_COPY.FAILURE);
      expect(state.error?.detailPrompt).toMatch(/narrow/i);
    });

    it('computes transitive depends_on descendants for cascading reset', () => {
      const params: ReportParameter[] = [
        { id: 'a', label: 'A', type: 'select', required: false, default: null, depends_on: [] },
        {
          id: 'b',
          label: 'B',
          type: 'multi_select',
          required: false,
          default: 'all',
          depends_on: ['a'],
        },
        {
          id: 'c',
          label: 'C',
          type: 'multi_select',
          required: false,
          default: null,
          depends_on: ['b'],
        },
        {
          id: 'd',
          label: 'D',
          type: 'text',
          required: false,
          default: null,
          depends_on: [],
        },
      ];

      expect(getTransitiveDependents(params, 'a')).toEqual(['b', 'c']);
      expect(getTransitiveDependents(params, 'b')).toEqual(['c']);
      expect(getTransitiveDependents(params, 'c')).toEqual([]);
    });

    it('accepts valid 200 Search with increased X-Permission-Epoch and invalidates snapshot on non-search epoch jump', () => {
      let state = createInitialSearchState();
      state = beginSearch(state, 1).state;
      // Search itself ran under epoch 2 -> MUST be accepted
      state = applySearchSuccess(state, 1, makeSearchPayload({ snapshot_id: 'snap-e2' }), 2);
      expect(state.result?.snapshot_id).toBe('snap-e2');
      expect(state.snapshotEpoch).toBe(2);
      expect(state.latestPermissionEpoch).toBe(2);

      // Late response with older epoch 1 MUST discard payload while clearing isSearching for active seq
      state = beginSearch(state, 2).state;
      const discarded = applySearchSuccess(
        state,
        2,
        makeSearchPayload({ snapshot_id: 'snap-e1-stale' }),
        1,
      );
      expect(discarded.isSearching).toBe(false);
      expect(discarded.result?.snapshot_id).toBe('snap-e2');
      expect(discarded.snapshotEpoch).toBe(2);
      expect(discarded.hasSearched).toBe(true);
      expect(discarded.outputsEnabled).toBe(true);

      // Complete seq 2 with epoch 2
      state = applySearchSuccess(state, 2, makeSearchPayload({ snapshot_id: 'snap-e2-b' }), 2);
      expect(state.outputsEnabled).toBe(true);

      // Non-search call (e.g. /options or /manifest) observes epoch 3 > snapshotEpoch 2 -> invalidates prior snapshot
      const invalidated = applyNonSearchPermissionEpoch(state, 3);
      expect(invalidated.result).toBeNull();
      expect(invalidated.outputsEnabled).toBe(false);
      expect(invalidated.hasSearched).toBe(false);
      expect(invalidated.latestPermissionEpoch).toBe(3);
    });

    it('normalizes text (trim & "" -> null), prevents [] for multi_select, validates custom dates, and disables outputs on filter change', () => {
      const defaults = initFilterValues(STOCK_PIECES_MANIFEST.parameters);
      expect(defaults.received).toBe('this_financial_year');
      expect(defaults.quality).toBe('all');

      const normalized = normalizeSearchFilters(STOCK_PIECES_MANIFEST.parameters, {
        received: 'this_financial_year',
        quality: [],
        design: ['D101'],
        colour: 'all',
        party: null,
        piece: '   ',
      });
      expect(normalized.quality).toBeNull();
      expect(normalized.design).toEqual(['D101']);
      expect(normalized.colour).toBe('all');
      expect(normalized.piece).toBeNull();

      const trimmedText = normalizeSearchFilters(STOCK_PIECES_MANIFEST.parameters, {
        piece: '  P001  ',
      });
      expect(trimmedText.piece).toBe('P001');

      expect(validateCustomDateRange({ from: '2025-06-01', to: '2025-06-30' })).toBeNull();
      expect(validateCustomDateRange({ from: '2025-06-30', to: '2025-06-01' })).toBeTruthy();
      expect(validateCustomDateRange({ from: 'bad-date', to: '2025-06-01' })).toBeTruthy();

      let state = createInitialSearchState();
      state = beginSearch(state, 1).state;
      state = applySearchSuccess(state, 1, makeSearchPayload(), 1);
      expect(state.outputsEnabled).toBe(true);
      state = invalidateOutputsOnFilterChange(state);
      expect(state.outputsEnabled).toBe(false);
    });

    it('clears displayed snapshot on 403 / permission-denied search failures while respecting responseSeq', () => {
      let state = createInitialSearchState();
      state = beginSearch(state, 1).state;
      state = applySearchSuccess(state, 1, makeSearchPayload({ snapshot_id: 'snap-perm' }), 2);
      expect(state.result?.snapshot_id).toBe('snap-perm');
      expect(state.outputsEnabled).toBe(true);
      expect(state.snapshotEpoch).toBe(2);

      // Obsolete seq 0 403 must NOT clear newer result
      state = beginSearch(state, 2).state;
      const afterObsolete403 = applySearchFailure(state, 1, {
        status: 403,
        code: 'PERMISSION_DENIED',
        requestId: 'req-old-403',
        retryable: false,
      });
      expect(afterObsolete403).toBe(state);
      expect(afterObsolete403.result?.snapshot_id).toBe('snap-perm');

      // Active seq 2 403 clears result, hasSearched, snapshotEpoch, outputsEnabled
      const afterActive403 = applySearchFailure(state, 2, {
        status: 403,
        code: 'PERMISSION_DENIED',
        requestId: 'req-403',
        retryable: false,
      });
      expect(afterActive403.result).toBeNull();
      expect(afterActive403.hasSearched).toBe(false);
      expect(afterActive403.snapshotEpoch).toBeNull();
      expect(afterActive403.outputsEnabled).toBe(false);
      expect(afterActive403.error?.code).toBe('PERMISSION_DENIED');

      // Also clears for CONTEXT_REVOKED and CONTEXT_NO_ACCESS without explicit status
      let stateRevoked = beginSearch(createInitialSearchState(), 1).state;
      stateRevoked = applySearchSuccess(stateRevoked, 1, makeSearchPayload(), 1);
      stateRevoked = beginSearch(stateRevoked, 2).state;
      stateRevoked = applySearchFailure(stateRevoked, 2, {
        code: 'CONTEXT_REVOKED',
        retryable: false,
      });
      expect(stateRevoked.result).toBeNull();
      expect(stateRevoked.hasSearched).toBe(false);
      expect(stateRevoked.snapshotEpoch).toBeNull();
      expect(stateRevoked.outputsEnabled).toBe(false);
    });

    it('keeps outputsEnabled false when filters changed while search was in-flight', () => {
      let state = createInitialSearchState();
      state = beginSearch(state, 1).state;
      state = applySearchSuccess(state, 1, makeSearchPayload({ total_rows: 5 }), 1, false);
      expect(state.result?.total_rows).toBe(5);
      expect(state.hasSearched).toBe(true);
      expect(state.outputsEnabled).toBe(false);
    });

    it('detects snapshot expiry via isSnapshotExpired and clears snapshot via expireSearchSnapshot', () => {
      const now = Date.now();
      const validPayload = makeSearchPayload({
        expires_at: new Date(now + 60_000).toISOString(),
      });
      const expiredPayload = makeSearchPayload({
        expires_at: new Date(now - 1_000).toISOString(),
      });
      const exactBoundaryPayload = makeSearchPayload({
        expires_at: new Date(now).toISOString(),
      });

      expect(isSnapshotExpired(null, now)).toBe(false);
      expect(isSnapshotExpired(validPayload, now)).toBe(false);
      expect(isSnapshotExpired(expiredPayload, now)).toBe(true);
      expect(isSnapshotExpired(exactBoundaryPayload, now)).toBe(true);

      let state = createInitialSearchState();
      state = beginSearch(state, 1).state;
      state = applySearchSuccess(state, 1, expiredPayload, 2);
      const expiredState = expireSearchSnapshot(state);
      expect(expiredState.result).toBeNull();
      expect(expiredState.hasSearched).toBe(false);
      expect(expiredState.outputsEnabled).toBe(false);
      expect(expiredState.snapshotEpoch).toBeNull();
    });
  });
});
