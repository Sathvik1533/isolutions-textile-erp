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
import {
  DISPATCH_REGISTER_MANIFEST,
  FIVE_PIECE_ROWS,
  STOCK_PIECES_MANIFEST,
} from '../src/reports/fixtures';
import type {
  MockReportEndpoint,
  ReportGridPreferencesPatchRequest,
  ReportParameter,
  ReportResultRow,
  ReportSearchResponse,
  SnapshotDrillRequest,
  SnapshotGroupRequest,
  SnapshotPageRequest,
} from '../src/reports/types';
import { ApiClientError } from '../src/auth/apiClient';
import { sessionManager } from '../src/auth/sessionManager';
import { contextManager } from '../src/context';
import { mockSecureStore, mockSecureStoreBacking } from '../jest.setup';
import { makeFakeJwt } from './auth.test';

// Opaque group key for lot 007, built at runtime (base64url of the JSON pairs) so no high-entropy literal sits in source.
const LOT_007_GROUP_KEY = Buffer.from(JSON.stringify([['lot', '007']])).toString('base64url');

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

      const mutRes = await sessionManager.authorizedFetch('/api/v1/reports/rep-1/opened', {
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

  describe('T09 mock: snapshot paging, current_id & grid preferences', () => {
    beforeEach(() => {
      setReportsTransportMode('mock');
    });

    function makeStockRows(count: number, lotOverride?: string): ReportResultRow[] {
      return Array.from({ length: count }, (_, idx) => {
        const num = idx + 1;
        const id = `P${String(num).padStart(3, '0')}`;
        return {
          id,
          piece_no: id,
          quality: 'Cotton 60',
          design: 'D101',
          colour: 'Red',
          lot: lotOverride ?? '007',
          party: 'Ramesh Traders',
          meters: '100.00',
          received_on: '2025-06-01',
        };
      });
    }

    async function seedContextSelection(
      sid: string,
      selection = {
        company: 'comp-1',
        branch: 'branch-1',
        outlet: null as string | null,
        financial_year: 'fy-1',
      },
    ) {
      mockFetch.mockResolvedValueOnce(
        jsonResponse(200, {
          state: 'selected',
          ...selection,
        }),
      );
      await contextManager.loadInitialContext(sid);
      mockFetch.mockClear();
    }

    it('POST /snapshots/{id}/page paginates with unchanged summary, current_id null on page nav, and preserves around across page_size changes', async () => {
      const rows25 = makeStockRows(25);
      mockReportsTransport.setRowsOverride(rows25);

      const searchRes = await reportsApi.search('stock_pieces', {
        search_seq: 1,
        filters: { received: 'this_financial_year', quality: 'all' },
        page_size: 10,
      });
      expect(searchRes.data.total_rows).toBe(25);
      expect(searchRes.data.rows).toHaveLength(10);

      const snapId = searchRes.data.snapshot_id;

      // Explicit { page_size, page } sets current_id: null and keeps summary unchanged
      const page2 = await reportsApi.page(snapId, { page_size: 10, page: 2 });
      expect(page2.data.snapshot_id).toBe(snapId);
      expect(page2.data.page).toBe(2);
      expect(page2.data.pages).toBe(3);
      expect(page2.data.page_size).toBe(10);
      expect(page2.data.total_rows).toBe(25);
      expect(page2.data.current_id).toBeNull();
      expect(page2.data.summary).toEqual(searchRes.data.summary);
      expect(page2.data.rows.map((r) => r.id)).toEqual(rows25.slice(10, 20).map((r) => r.id));

      const page3 = await reportsApi.page(snapId, { page_size: 10, page: 3 });
      expect(page3.data.page).toBe(3);
      expect(page3.data.rows.map((r) => r.id)).toEqual(rows25.slice(20, 25).map((r) => r.id));
      expect(page3.data.summary).toEqual(searchRes.data.summary);

      // { page_size, around } preserves current_id across page_size changes
      const switchedTo25 = await reportsApi.page(snapId, { page_size: 25, around: 'P015' });
      expect(switchedTo25.data.page).toBe(1);
      expect(switchedTo25.data.pages).toBe(1);
      expect(switchedTo25.data.current_id).toBe('P015');
      expect(switchedTo25.data.rows).toHaveLength(25);
      expect(switchedTo25.data.summary).toEqual(searchRes.data.summary);

      const backTo10 = await reportsApi.page(snapId, { page_size: 10, around: 'P015' });
      expect(backTo10.data.page).toBe(2);
      expect(backTo10.data.pages).toBe(3);
      expect(backTo10.data.current_id).toBe('P015');
      expect(backTo10.data.rows.map((r) => r.id)).toContain('P015');
    });

    it('POST /snapshots/{id}/page falls back current_id (next -> prev -> null) when target row disappears', async () => {
      const [p1, p2, p3] = FIVE_PIECE_ROWS;
      mockReportsTransport.setRowsOverride([p1, p2, p3]);

      const searchRes = await reportsApi.search('stock_pieces', {
        search_seq: 1,
        filters: { received: 'this_financial_year', quality: 'all' },
        page_size: 10,
      });
      const snapId = searchRes.data.snapshot_id;

      // Target P002 gone -> falls back to next live row P003
      mockReportsTransport.setRowsOverride([p1, p3]);
      const nextFallback = await reportsApi.page(snapId, { page_size: 10, around: 'P002' });
      expect(nextFallback.data.current_id).toBe('P003');

      // Target P002 & next P003 gone -> falls back to previous live row P001
      mockReportsTransport.setRowsOverride([p1]);
      const prevFallback = await reportsApi.page(snapId, { page_size: 10, around: 'P002' });
      expect(prevFallback.data.current_id).toBe('P001');

      // All rows gone -> current_id falls back to null
      mockReportsTransport.setRowsOverride([]);
      const nullFallback = await reportsApi.page(snapId, { page_size: 10, around: 'P002' });
      expect(nullFallback.data.current_id).toBeNull();
      expect(nullFallback.data.rows).toEqual([]);
    });

    it('POST /snapshots/{id}/page validates request body with 400 VALIDATION_ERROR', async () => {
      const searchRes = await reportsApi.search('stock_pieces', {
        search_seq: 1,
        filters: { received: 'this_financial_year', quality: 'all' },
        page_size: 10,
      });
      const snapId = searchRes.data.snapshot_id;

      const invalidPayloads: unknown[] = [
        { page_size: 10, page: 0 },
        { page_size: 10, page: -1 },
        { page_size: 10, page: 2 }, // only 1 page for 5 rows at page_size 10
        { page_size: 10, page: 1.5 },
        { page_size: 10, page: true },
        { page_size: 10, around: 'UNKNOWN_ID' },
        { page_size: 99, page: 1 }, // not in manifest.grid.page_sizes
        { page_size: 10 }, // missing page & around
        { page_size: 10, page: 1, around: 'P001' }, // both page & around
        { page_size: 10, page: 1, extra: 'bad' }, // extra key
      ];

      for (const payload of invalidPayloads) {
        await expect(reportsApi.page(snapId, payload as SnapshotPageRequest)).rejects.toMatchObject(
          {
            status: 400,
            code: 'VALIDATION_ERROR',
          },
        );
      }
    });

    it('POST /snapshots/{id}/page returns 409 STALE_SNAPSHOT on context switch, manifest version bump, or expiry', async () => {
      await seedAuthenticatedSession(mockFetch, 'sid-t09-stale', 300);
      await seedContextSelection('sid-t09-stale', {
        company: 'comp-1',
        branch: 'branch-1',
        outlet: null,
        financial_year: 'fy-1',
      });

      const s1 = await reportsApi.search('stock_pieces', {
        search_seq: 1,
        filters: { received: 'this_financial_year', quality: 'all' },
        page_size: 10,
      });

      // Context switch triggers 409 STALE_SNAPSHOT
      await seedContextSelection('sid-t09-stale', {
        company: 'comp-2',
        branch: 'branch-1',
        outlet: null,
        financial_year: 'fy-1',
      });
      await expect(
        reportsApi.page(s1.data.snapshot_id, { page_size: 10, page: 1 }),
      ).rejects.toMatchObject({
        status: 409,
        code: 'STALE_SNAPSHOT',
        retryable: false,
      });

      // Manifest version bump triggers 409 STALE_SNAPSHOT
      const s2 = await reportsApi.search('stock_pieces', {
        search_seq: 2,
        filters: { received: 'this_financial_year', quality: 'all' },
        page_size: 10,
      });
      mockReportsTransport.setManifestOverride('stock_pieces', {
        ...STOCK_PIECES_MANIFEST,
        version: STOCK_PIECES_MANIFEST.version + 1,
      });
      await expect(
        reportsApi.page(s2.data.snapshot_id, { page_size: 10, page: 1 }),
      ).rejects.toMatchObject({
        status: 409,
        code: 'STALE_SNAPSHOT',
        retryable: false,
      });

      // Expiry triggers 409 STALE_SNAPSHOT
      mockReportsTransport.setManifestOverride('stock_pieces', null);
      const baseNow = Date.now();
      const nowSpy = jest.spyOn(Date, 'now').mockReturnValue(baseNow);
      const s3 = await reportsApi.search('stock_pieces', {
        search_seq: 3,
        filters: { received: 'this_financial_year', quality: 'all' },
        page_size: 10,
      });
      nowSpy.mockReturnValue(baseNow + 3_600_001);
      await expect(
        reportsApi.page(s3.data.snapshot_id, { page_size: 10, page: 1 }),
      ).rejects.toMatchObject({
        status: 409,
        code: 'STALE_SNAPSHOT',
        retryable: false,
      });
    });

    it('POST /snapshots/{id}/page returns 404 NOT_FOUND on unknown, replaced, or other-session snapshot', async () => {
      await expect(
        reportsApi.page('unknown-snap-id', { page_size: 10, page: 1 }),
      ).rejects.toMatchObject({
        status: 404,
        code: 'NOT_FOUND',
      });

      await seedAuthenticatedSession(mockFetch, 'sid-owner-1', 300);
      const first = await reportsApi.search('stock_pieces', {
        search_seq: 1,
        filters: { received: 'this_financial_year', quality: 'all' },
        page_size: 10,
      });

      // Replaced by newer search in same context+report
      const second = await reportsApi.search('stock_pieces', {
        search_seq: 2,
        filters: { received: 'this_financial_year', quality: 'all' },
        page_size: 10,
      });
      await expect(
        reportsApi.page(first.data.snapshot_id, { page_size: 10, page: 1 }),
      ).rejects.toMatchObject({
        status: 404,
        code: 'NOT_FOUND',
      });

      // Other session cannot read second snapshot
      await seedAuthenticatedSession(mockFetch, 'sid-other-2', 300);
      await expect(
        reportsApi.page(second.data.snapshot_id, { page_size: 10, page: 1 }),
      ).rejects.toMatchObject({
        status: 404,
        code: 'NOT_FOUND',
      });
    });

    it('GET & PATCH /reports/{id}/preferences supports defaults, whole-part PATCH, independent null resets, validation, manifest evolution & grid.features', async () => {
      const initial = await reportsApi.getPreferences('stock_pieces');
      expect(initial.data.saved).toEqual({});
      expect(initial.data.features).toEqual({
        resize: true,
        reorder: true,
        hide_show: true,
        freeze: true,
        page_size: true,
      });
      expect(initial.data.effective).toEqual({
        order: STOCK_PIECES_MANIFEST.columns.map((c) => c.id),
        widths: Object.fromEntries(STOCK_PIECES_MANIFEST.columns.map((c) => [c.id, c.width])),
        visibility: Object.fromEntries(STOCK_PIECES_MANIFEST.columns.map((c) => [c.id, c.visible])),
        frozen: 0,
        page_size: 25,
      });

      // Partial PATCH: whole-part replacement (widths replaces prior widths map while preserving order/frozen)
      const p1 = await reportsApi.patchPreferences('stock_pieces', {
        widths: { piece_no: 140, quality: 180 },
        frozen: 2,
      });
      expect(p1.data.saved.widths).toEqual({ piece_no: 140, quality: 180 });
      expect(p1.data.saved.frozen).toBe(2);
      expect(p1.data.effective.widths.piece_no).toBe(140);
      expect(p1.data.effective.widths.quality).toBe(180);
      expect(p1.data.effective.frozen).toBe(2);

      const p2 = await reportsApi.patchPreferences('stock_pieces', {
        widths: { meters: 120 },
      });
      expect(p2.data.saved.widths).toEqual({ meters: 120 });
      expect(p2.data.effective.widths.piece_no).toBeNull();
      expect(p2.data.effective.widths.meters).toBe(120);
      expect(p2.data.saved.frozen).toBe(2);

      // Independent per-part null reset (only resets that part)
      const p3 = await reportsApi.patchPreferences('stock_pieces', {
        widths: null,
      });
      expect(p3.data.saved.widths).toBeUndefined();
      expect(p3.data.saved.frozen).toBe(2);
      expect(p3.data.effective.widths.meters).toBeNull();
      expect(p3.data.effective.frozen).toBe(2);

      // Validation errors (400, atomic: saved stays intact)
      const allColsHidden = Object.fromEntries(
        STOCK_PIECES_MANIFEST.columns.map((c) => [c.id, false]),
      );
      const invalidPatches: unknown[] = [
        {},
        { reset_all: true },
        { widths: { piece_no: 39 } },
        { widths: { piece_no: 601 } },
        { widths: { unknown_col: 120 } },
        { visibility: allColsHidden },
        { frozen: -1 },
        { frozen: 4 },
        { order: ['piece_no'] }, // missing columns
        { order: [...STOCK_PIECES_MANIFEST.columns.map((c) => c.id), 'piece_no'] }, // duplicate
        { page_size: 50 }, // not in [10, 25]
      ];
      for (const invalid of invalidPatches) {
        await expect(
          reportsApi.patchPreferences('stock_pieces', invalid as ReportGridPreferencesPatchRequest),
        ).rejects.toMatchObject({
          status: 400,
          code: 'VALIDATION_ERROR',
        });
      }
      const afterInvalid = await reportsApi.getPreferences('stock_pieces');
      expect(afterInvalid.data.saved.frozen).toBe(2);

      // Save full order + visibility + widths + page_size before testing manifest evolution & features
      const defaultOrder = STOCK_PIECES_MANIFEST.columns.map((c) => c.id);
      const reversedOrder = [...defaultOrder].reverse();
      await reportsApi.patchPreferences('stock_pieces', {
        order: reversedOrder,
        widths: { lot: 90, meters: 150 },
        visibility: { lot: true, piece_no: false },
        page_size: 10,
      });

      // Manifest evolution: drop 'lot', add 'party' -> saved keeps 'lot', effective drops 'lot' and appends 'party'
      mockReportsTransport.setManifestOverride('stock_pieces', {
        ...STOCK_PIECES_MANIFEST,
        columns: [
          ...STOCK_PIECES_MANIFEST.columns.filter((c) => c.id !== 'lot'),
          { id: 'party', label: 'Party', type: 'text', unit: null, visible: true, width: 160 },
        ],
      });
      const evolved = await reportsApi.getPreferences('stock_pieces');
      expect(evolved.data.saved.order).toEqual(reversedOrder);
      expect(evolved.data.saved.widths).toEqual({ lot: 90, meters: 150 });
      expect(evolved.data.effective.order).not.toContain('lot');
      expect(evolved.data.effective.order[evolved.data.effective.order.length - 1]).toBe('party');
      expect(evolved.data.effective.widths.lot).toBeUndefined();
      expect(evolved.data.effective.widths.party).toBe(160);
      expect(evolved.data.effective.visibility.lot).toBeUndefined();
      expect(evolved.data.effective.visibility.party).toBe(true);

      // Feature switches disabled -> effective falls back to manifest defaults while saved remains untouched; PATCH rejects with 400
      mockReportsTransport.setManifestOverride('stock_pieces', {
        ...STOCK_PIECES_MANIFEST,
        grid: {
          ...STOCK_PIECES_MANIFEST.grid,
          features: {
            resize: false,
            reorder: false,
            hide_show: false,
            freeze: false,
            page_size: false,
          },
        },
      });
      const disabledFeatures = await reportsApi.getPreferences('stock_pieces');
      expect(disabledFeatures.data.saved.frozen).toBe(2);
      expect(disabledFeatures.data.saved.page_size).toBe(10);
      expect(disabledFeatures.data.saved.widths).toEqual({ lot: 90, meters: 150 });
      expect(disabledFeatures.data.effective.frozen).toBe(0);
      expect(disabledFeatures.data.effective.page_size).toBe(25);
      expect(disabledFeatures.data.effective.order).toEqual(defaultOrder);
      expect(disabledFeatures.data.effective.widths.meters).toBeNull();
      expect(disabledFeatures.data.effective.visibility.piece_no).toBe(true);

      for (const patch of [
        { widths: { meters: 200 } },
        { widths: null },
        { order: reversedOrder },
        { order: null },
        { visibility: { lot: false } },
        { visibility: null },
        { frozen: 1 },
        { frozen: null },
        { page_size: 10 },
        { page_size: null },
      ] satisfies ReportGridPreferencesPatchRequest[]) {
        await expect(reportsApi.patchPreferences('stock_pieces', patch)).rejects.toMatchObject({
          status: 400,
          code: 'VALIDATION_ERROR',
        });
      }

      // When grid.features.page_size is false, POST /page rejects non-default page_size
      const snapWhileDisabled = await reportsApi.search('stock_pieces', {
        search_seq: 1,
        filters: { received: 'this_financial_year', quality: 'all' },
        page_size: 25,
      });
      await expect(
        reportsApi.page(snapWhileDisabled.data.snapshot_id, { page_size: 10, page: 1 }),
      ).rejects.toMatchObject({
        status: 400,
        code: 'VALIDATION_ERROR',
      });
    });
  });

  describe('T10 mock: grouping, 5-piece lot contract, multi-dim & drill', () => {
    beforeEach(() => {
      setReportsTransportMode('mock');
    });

    it('STOCK_PIECES_MANIFEST.group_by includes lot', () => {
      expect(STOCK_PIECES_MANIFEST.group_by).toContain('lot');
      expect(STOCK_PIECES_MANIFEST.group_by).toEqual(['quality', 'design', 'colour', 'lot']);
    });

    it('POST /snapshots/{id}/group on 5-piece fixture grouped by lot returns exact group totals, overall avg 106.85, and preserves leading zeros', async () => {
      const searchRes = await reportsApi.search('stock_pieces', {
        search_seq: 1,
        filters: { received: 'this_financial_year', quality: 'all' },
        page_size: 25,
      });

      const grouped = await reportsApi.group(searchRes.data.snapshot_id, {
        dimensions: ['lot'],
        page_size: 25,
        page: 1,
      });

      expect(grouped.data.snapshot_id).toBe(searchRes.data.snapshot_id);
      expect(grouped.data.dimensions).toEqual(['lot']);
      expect(grouped.data.total_groups).toBe(3);
      expect(grouped.data.page).toBe(1);
      expect(grouped.data.pages).toBe(1);

      const overall = Object.fromEntries(grouped.data.summary.map((s) => [s.id, s.value]));
      expect(overall.pieces).toBe(5);
      expect(overall.total_m).toBe('534.25');
      expect(overall.avg_m).toBe('106.85');
      expect(overall.max_m).toBe('120.25');

      const byLot = new Map(grouped.data.groups.map((g) => [g.values.lot, g]));
      expect(Array.from(byLot.keys())).toEqual(['007', '010', '011']);

      const lot007 = byLot.get('007')!;
      expect(lot007.count).toBe(2);
      expect(lot007.drill).toBe(false);
      expect(Object.fromEntries(lot007.summary.map((s) => [s.id, s.value]))).toEqual({
        pieces: 2,
        total_m: '204.00',
        avg_m: '102.00',
        max_m: '102.50',
      });
      expect(lot007.pieces?.map((p) => p.piece_no)).toEqual(['P001', 'P002']);
      expect(lot007.pieces?.[0].lot).toBe('007');

      const lot010 = byLot.get('010')!;
      expect(lot010.count).toBe(2);
      expect(lot010.drill).toBe(false);
      expect(Object.fromEntries(lot010.summary.map((s) => [s.id, s.value]))).toEqual({
        pieces: 2,
        total_m: '210.00',
        avg_m: '105.00',
        max_m: '109.00',
      });
      expect(lot010.pieces?.map((p) => p.piece_no)).toEqual(['P003', 'P004']);
      expect(lot010.pieces?.[0].meters).toBe('101.00');

      const lot011 = byLot.get('011')!;
      expect(lot011.count).toBe(1);
      expect(lot011.drill).toBe(false);
      expect(Object.fromEntries(lot011.summary.map((s) => [s.id, s.value]))).toEqual({
        pieces: 1,
        total_m: '120.25',
        avg_m: '120.25',
        max_m: '120.25',
      });
      expect(lot011.pieces?.map((p) => p.piece_no)).toEqual(['P005']);
    });

    it('supports 1..3 dimension grouping and validates group requests with 400 VALIDATION_ERROR', async () => {
      const searchRes = await reportsApi.search('stock_pieces', {
        search_seq: 1,
        filters: { received: 'this_financial_year', quality: 'all' },
      });
      const snapId = searchRes.data.snapshot_id;

      const multi = await reportsApi.group(snapId, {
        dimensions: ['quality', 'design', 'colour'],
        page_size: 25,
        page: 1,
      });
      expect(multi.data.dimensions).toEqual(['quality', 'design', 'colour']);
      expect(multi.data.total_groups).toBe(5);
      expect(multi.data.groups[0].key).not.toContain('=');

      const invalidGroupRequests: unknown[] = [
        { dimensions: [], page_size: 25, page: 1 },
        { dimensions: ['quality', 'design', 'colour', 'lot'], page_size: 25, page: 1 }, // > 3
        { dimensions: ['lot', 'lot'], page_size: 25, page: 1 }, // duplicate
        { dimensions: ['meters'], page_size: 25, page: 1 }, // non-groupable
        { dimensions: ['lot'], page_size: 25, page: 0 },
        { dimensions: ['lot'], page_size: 99, page: 1 },
        { dimensions: ['lot'], page_size: 25, page: 1, extra: true },
      ];
      for (const req of invalidGroupRequests) {
        await expect(reportsApi.group(snapId, req as SnapshotGroupRequest)).rejects.toMatchObject({
          status: 400,
          code: 'VALIDATION_ERROR',
        });
      }

      // Empty manifest.group_by disables grouping -> 400
      mockReportsTransport.setManifestOverride('dispatch_register', {
        ...DISPATCH_REGISTER_MANIFEST,
        group_by: [],
      });
      const dispatchSearch = await reportsApi.search('dispatch_register', {
        search_seq: 1,
        filters: { received: 'this_financial_year' },
      });
      await expect(
        reportsApi.group(dispatchSearch.data.snapshot_id, {
          dimensions: ['party'],
          page_size: 25,
          page: 1,
        }),
      ).rejects.toMatchObject({
        status: 400,
        code: 'VALIDATION_ERROR',
      });
    });

    it('setRowsOverride with > 20 pieces sets pieces: null, drill: true and POST /drill pages pieces in snapshot order (plus empty & 400)', async () => {
      const rows25: ReportResultRow[] = Array.from({ length: 25 }, (_, i) => {
        const id = `P${String(i + 1).padStart(3, '0')}`;
        return {
          id,
          piece_no: id,
          quality: 'Cotton 60',
          design: 'D101',
          colour: 'Red',
          lot: '007',
          party: 'Ramesh Traders',
          meters: '10.00',
          received_on: '2025-06-01',
        };
      });
      mockReportsTransport.setRowsOverride(rows25);

      const searchRes = await reportsApi.search('stock_pieces', {
        search_seq: 1,
        filters: { received: 'this_financial_year', quality: 'all' },
        page_size: 25,
      });

      const grouped = await reportsApi.group(searchRes.data.snapshot_id, {
        dimensions: ['lot'],
        page_size: 25,
        page: 1,
      });
      expect(grouped.data.groups).toHaveLength(1);
      const grp = grouped.data.groups[0];
      expect(grp.count).toBe(25);
      expect(grp.pieces).toBeNull();
      expect(grp.drill).toBe(true);

      // Drill pages in snapshot order
      const d1 = await reportsApi.drill(searchRes.data.snapshot_id, {
        group_key: grp.key,
        page_size: 10,
        page: 1,
      });
      expect(d1.data.group).toEqual({ key: grp.key, values: { lot: '007' }, count: 25 });
      expect(d1.data.page).toBe(1);
      expect(d1.data.pages).toBe(3);
      expect(d1.data.rows.map((r) => r.piece_no)).toEqual(
        rows25.slice(0, 10).map((r) => r.piece_no),
      );

      const d3 = await reportsApi.drill(searchRes.data.snapshot_id, {
        group_key: grp.key,
        page_size: 10,
        page: 3,
      });
      expect(d3.data.page).toBe(3);
      expect(d3.data.rows.map((r) => r.piece_no)).toEqual(
        rows25.slice(20, 25).map((r) => r.piece_no),
      );

      // Invalid drill requests -> 400
      for (const bad of [
        { group_key: '', page_size: 10, page: 1 },
        { group_key: 'not-valid-base64!!!', page_size: 10, page: 1 },
        { group_key: 'a'.repeat(2001), page_size: 10, page: 1 },
        { group_key: grp.key, page_size: 10, page: 4 },
        { group_key: grp.key, page_size: 99, page: 1 },
        { group_key: grp.key, page_size: 10, page: 1, extra: 1 },
      ]) {
        await expect(
          reportsApi.drill(searchRes.data.snapshot_id, bad as SnapshotDrillRequest),
        ).rejects.toMatchObject({
          status: 400,
          code: 'VALIDATION_ERROR',
        });
      }

      // Live rows disappeared -> 200 with count: 0, pages: 1, rows: []
      mockReportsTransport.setRowsOverride([]);
      const emptyDrill = await reportsApi.drill(searchRes.data.snapshot_id, {
        group_key: grp.key,
        page_size: 10,
        page: 1,
      });
      expect(emptyDrill.data.group.count).toBe(0);
      expect(emptyDrill.data.pages).toBe(1);
      expect(emptyDrill.data.rows).toEqual([]);
    });
  });

  describe('T11 mock & MockReportEndpoint organization', () => {
    beforeEach(() => {
      setReportsTransportMode('mock');
    });

    it('GET /reports returns favourites (oldest-starred first) and recents (newest-opened first, max 10 unique, 11th evicts oldest)', async () => {
      // Register 11 reports in mock via setManifestOverride
      const extraIds = Array.from({ length: 11 }, (_, i) => `extra_rep_${i + 1}`);
      for (const id of extraIds) {
        mockReportsTransport.setManifestOverride(id, {
          ...DISPATCH_REGISTER_MANIFEST,
          id,
          name: `Extra ${id}`,
        });
      }

      const initial = await reportsApi.getCatalogue();
      expect(initial.data.favourites).toEqual([]);
      expect(initial.data.recents).toEqual([]);

      // Star oldest-first & verify idempotency preserves order
      await reportsApi.starFavourite('dispatch_register');
      await reportsApi.starFavourite('stock_pieces');
      await reportsApi.starFavourite('dispatch_register'); // idempotent, keeps dispatch_register first
      let cat = await reportsApi.getCatalogue();
      expect(cat.data.favourites?.map((f) => f.id)).toEqual(['dispatch_register', 'stock_pieces']);

      // Unstar idempotently
      await reportsApi.unstarFavourite('dispatch_register');
      await reportsApi.unstarFavourite('dispatch_register');
      cat = await reportsApi.getCatalogue();
      expect(cat.data.favourites?.map((f) => f.id)).toEqual(['stock_pieces']);

      // Unknown report -> 404 on PUT /favourite and POST /opened
      await expect(reportsApi.starFavourite('nonexistent_rep')).rejects.toMatchObject({
        status: 404,
        code: 'NOT_FOUND',
      });
      await expect(reportsApi.recordOpened('nonexistent_rep')).rejects.toMatchObject({
        status: 404,
        code: 'NOT_FOUND',
      });

      // Open 11 reports -> max 10 unique, newest-opened first, 11th evicts oldest (extra_rep_1)
      for (const id of extraIds) {
        await reportsApi.recordOpened(id);
      }
      cat = await reportsApi.getCatalogue();
      expect(cat.data.recents).toHaveLength(10);
      expect(cat.data.recents?.map((r) => r.id)).toEqual([
        'extra_rep_11',
        'extra_rep_10',
        'extra_rep_9',
        'extra_rep_8',
        'extra_rep_7',
        'extra_rep_6',
        'extra_rep_5',
        'extra_rep_4',
        'extra_rep_3',
        'extra_rep_2',
      ]);

      // Reopening moves to top without duplicating
      await reportsApi.recordOpened('extra_rep_3');
      cat = await reportsApi.getCatalogue();
      expect(cat.data.recents).toHaveLength(10);
      expect(cat.data.recents?.[0].id).toBe('extra_rep_3');
      expect(cat.data.recents?.filter((r) => r.id === 'extra_rep_3')).toHaveLength(1);
    });

    it('mockReportsTransport.setNextError supports all 10 MockReportEndpoint values and resetMockReportsState resets overrides', async () => {
      const searchRes = await reportsApi.search('stock_pieces', {
        search_seq: 1,
        filters: { received: 'this_financial_year', quality: 'all' },
      });
      const snapId = searchRes.data.snapshot_id;

      const cases: {
        endpoint: MockReportEndpoint;
        invoke: () => Promise<unknown>;
      }[] = [
        { endpoint: 'catalogue', invoke: () => reportsApi.getCatalogue() },
        { endpoint: 'manifest', invoke: () => reportsApi.getManifest('stock_pieces') },
        {
          endpoint: 'options',
          invoke: () =>
            reportsApi.getOptions('stock_pieces', {
              parameter: 'design',
              filters: { quality: 'all' },
            }),
        },
        {
          endpoint: 'search',
          invoke: () =>
            reportsApi.search('stock_pieces', {
              search_seq: 2,
              filters: { received: 'this_financial_year' },
            }),
        },
        { endpoint: 'page', invoke: () => reportsApi.page(snapId, { page_size: 25, page: 1 }) },
        {
          endpoint: 'group',
          invoke: () => reportsApi.group(snapId, { dimensions: ['lot'], page_size: 25, page: 1 }),
        },
        {
          endpoint: 'drill',
          invoke: () =>
            reportsApi.drill(snapId, { group_key: LOT_007_GROUP_KEY, page_size: 10, page: 1 }),
        },
        { endpoint: 'preferences', invoke: () => reportsApi.getPreferences('stock_pieces') },
        { endpoint: 'favourite', invoke: () => reportsApi.starFavourite('stock_pieces') },
        { endpoint: 'opened', invoke: () => reportsApi.recordOpened('stock_pieces') },
      ];

      for (const { endpoint, invoke } of cases) {
        mockReportsTransport.setNextError(endpoint, {
          status: 503,
          code: 'SEARCH_TIMEOUT',
          detail: `Simulated failure for ${endpoint}`,
          retryable: true,
        });
        await expect(invoke()).rejects.toMatchObject({
          status: 503,
          code: 'SEARCH_TIMEOUT',
        });
      }

      mockReportsTransport.setRowsOverride(FIVE_PIECE_ROWS.slice(0, 1));
      resetMockReportsState();
      const afterReset = await reportsApi.search('stock_pieces', {
        search_seq: 1,
        filters: { received: 'this_financial_year', quality: 'all' },
      });
      expect(afterReset.data.total_rows).toBe(5);
    });
  });

  describe('live transport for T09, T10 & T11 (204, 401 single-flight retry, 403 CONTEXT_*, 409, 503)', () => {
    function noContentResponse(headers: Record<string, string> = {}): Response {
      const responseHeaders = new Headers({
        'Cache-Control': 'no-store',
        ...headers,
      });
      return {
        ok: true,
        status: 204,
        headers: responseHeaders,
        json: jest.fn(async () => {
          throw new Error('204 No Content must not call response.json()');
        }),
        text: async () => '',
        clone() {
          return noContentResponse(headers);
        },
      } as unknown as Response;
    }

    it('handles GET/PATCH /preferences, POST /page, /group, /drill on live transport with 401 retry, 403 CONTEXT_* reload, 409 STALE_SNAPSHOT, and 503 SEARCH_TIMEOUT', async () => {
      await seedAuthenticatedSession(mockFetch, 'sid-live-t09', 300);

      // GET /preferences
      mockFetch.mockResolvedValueOnce(
        jsonResponse(
          200,
          {
            saved: { frozen: 1 },
            effective: {
              order: ['piece_no', 'quality'],
              widths: { piece_no: 120, quality: null },
              visibility: { piece_no: true, quality: true },
              frozen: 1,
              page_size: 25,
            },
            features: {
              resize: true,
              reorder: true,
              hide_show: true,
              freeze: true,
              page_size: true,
            },
          },
          { 'X-Permission-Epoch': '5' },
        ),
      );
      const prefs = await reportsApi.getPreferences('stock_pieces');
      expect(prefs.permissionEpoch).toBe(5);
      expect(prefs.data.effective.frozen).toBe(1);
      expect(String(mockFetch.mock.calls[0][0])).toMatch(
        /\/api\/v1\/reports\/stock_pieces\/preferences$/,
      );

      // PATCH /preferences with 401 single-flight refresh + single retry
      mockFetch.mockClear();
      const freshAccess = makeFakeJwt({ sid: 'sid-live-t09', seq: 2 });
      mockFetch
        .mockResolvedValueOnce(
          problemResponse(401, 'AUTH_TOKEN_INVALID', 'Expired', 'req-401-patch'),
        )
        .mockResolvedValueOnce(
          jsonResponse(200, {
            access: freshAccess,
            refresh: 'ref-live-t09-2',
            token_type: 'Bearer',
            expires_in: 300,
          }),
        )
        .mockResolvedValueOnce(
          jsonResponse(
            200,
            {
              saved: { frozen: 2 },
              effective: {
                order: ['piece_no', 'quality'],
                widths: { piece_no: 120, quality: null },
                visibility: { piece_no: true, quality: true },
                frozen: 2,
                page_size: 25,
              },
              features: {
                resize: true,
                reorder: true,
                hide_show: true,
                freeze: true,
                page_size: true,
              },
            },
            { 'X-Permission-Epoch': '6' },
          ),
        );

      const patched = await reportsApi.patchPreferences('stock_pieces', { frozen: 2 });
      expect(patched.data.effective.frozen).toBe(2);
      expect(patched.permissionEpoch).toBe(6);
      expect(mockFetch).toHaveBeenCalledTimes(3);
      expect((mockFetch.mock.calls[2][1] as RequestInit).method).toBe('PATCH');

      // POST /page -> 409 STALE_SNAPSHOT
      mockFetch.mockClear();
      mockFetch.mockResolvedValueOnce(
        problemResponse(409, 'STALE_SNAPSHOT', 'Snapshot expired', 'req-409-page', false),
      );
      await expect(reportsApi.page('snap-1', { page_size: 25, page: 2 })).rejects.toMatchObject({
        status: 409,
        code: 'STALE_SNAPSHOT',
        retryable: false,
      });

      // POST /group -> 503 SEARCH_TIMEOUT
      mockFetch.mockResolvedValueOnce(
        problemResponse(503, 'SEARCH_TIMEOUT', 'Group timed out', 'req-503-group', true),
      );
      await expect(
        reportsApi.group('snap-1', { dimensions: ['lot'], page_size: 25, page: 1 }),
      ).rejects.toMatchObject({
        status: 503,
        code: 'SEARCH_TIMEOUT',
        retryable: true,
      });

      // POST /drill -> 403 CONTEXT_REVOKED triggers contextManager recovery
      const recoverCtxSpy = jest
        .spyOn(contextManager, 'recoverFromContextProblem')
        .mockResolvedValueOnce(undefined);
      mockFetch.mockResolvedValueOnce(
        problemResponse(403, 'CONTEXT_REVOKED', 'Context changed', 'req-403-drill', false),
      );
      await expect(
        reportsApi.drill('snap-1', { group_key: LOT_007_GROUP_KEY, page_size: 10, page: 1 }),
      ).rejects.toMatchObject({
        status: 403,
        code: 'CONTEXT_REVOKED',
      });
      expect(recoverCtxSpy).toHaveBeenCalledWith('CONTEXT_REVOKED');
    });

    it('handles PUT/DELETE /favourite and POST /opened 204 No Content without calling response.json() and supports 401 retry & 403 CONTEXT_*', async () => {
      await seedAuthenticatedSession(mockFetch, 'sid-live-t11', 300);

      const resPut = noContentResponse({ 'X-Permission-Epoch': '8' });
      const resDel = noContentResponse({ 'X-Permission-Epoch': '8' });
      const resOpen = noContentResponse({ 'X-Permission-Epoch': '9' });

      mockFetch
        .mockResolvedValueOnce(resPut)
        .mockResolvedValueOnce(resDel)
        .mockResolvedValueOnce(resOpen);

      const starResult = await reportsApi.starFavourite('stock_pieces');
      expect(starResult.data).toBeUndefined();
      expect(starResult.permissionEpoch).toBe(8);
      expect(resPut.json).not.toHaveBeenCalled();

      const unstarResult = await reportsApi.unstarFavourite('stock_pieces');
      expect(unstarResult.data).toBeUndefined();
      expect(resDel.json).not.toHaveBeenCalled();

      const openResult = await reportsApi.recordOpened('stock_pieces');
      expect(openResult.data).toBeUndefined();
      expect(openResult.permissionEpoch).toBe(9);
      expect(resOpen.json).not.toHaveBeenCalled();

      // 401 single-flight refresh + single retry on PUT /favourite
      mockFetch.mockClear();
      const freshAccess = makeFakeJwt({ sid: 'sid-live-t11', seq: 2 });
      const retry204 = noContentResponse({ 'X-Permission-Epoch': '10' });
      mockFetch
        .mockResolvedValueOnce(problemResponse(401, 'AUTH_TOKEN_INVALID', 'Expired', 'req-401-fav'))
        .mockResolvedValueOnce(
          jsonResponse(200, {
            access: freshAccess,
            refresh: 'ref-live-t11-2',
            token_type: 'Bearer',
            expires_in: 300,
          }),
        )
        .mockResolvedValueOnce(retry204);

      const retriedFav = await reportsApi.starFavourite('stock_pieces');
      expect(retriedFav.permissionEpoch).toBe(10);
      expect(retry204.json).not.toHaveBeenCalled();
      expect(mockFetch).toHaveBeenCalledTimes(3);

      // 403 CONTEXT_REQUIRED triggers context recovery
      const recoverCtxSpy = jest
        .spyOn(contextManager, 'recoverFromContextProblem')
        .mockResolvedValueOnce(undefined);
      mockFetch.mockResolvedValueOnce(
        problemResponse(403, 'CONTEXT_REQUIRED', 'Context required', 'req-403-open', false),
      );
      await expect(reportsApi.recordOpened('stock_pieces')).rejects.toMatchObject({
        status: 403,
        code: 'CONTEXT_REQUIRED',
      });
      expect(recoverCtxSpy).toHaveBeenCalledWith('CONTEXT_REQUIRED');
    });

    it('shares a single refreshOnce call across concurrent 401s on live T09/T10/T11 requests', async () => {
      await seedAuthenticatedSession(mockFetch, 'sid-live-sf', 300);

      const refreshedAccess = makeFakeJwt({ sid: 'sid-live-sf', seq: 2 });
      let refreshCount = 0;
      mockFetch.mockImplementation(async (input: RequestInfo | URL, init?: RequestInit) => {
        const url = String(input);
        const auth = new Headers(init?.headers).get('authorization');

        if (url.endsWith('/api/v1/auth/refresh')) {
          refreshCount += 1;
          return jsonResponse(200, {
            access: refreshedAccess,
            refresh: 'ref-live-sf-2',
            token_type: 'Bearer',
            expires_in: 300,
          });
        }

        if (auth !== `Bearer ${refreshedAccess}`) {
          return problemResponse(401, 'AUTH_TOKEN_INVALID', 'Expired', 'req-401-sf');
        }

        if (url.endsWith('/favourite')) {
          return noContentResponse({ 'X-Permission-Epoch': '11' });
        }

        return jsonResponse(
          200,
          {
            snapshot_id: 'snap-sf',
            page: 1,
            pages: 1,
            page_size: 25,
            total_rows: 5,
            current_id: null,
            summary: makeSearchPayload().summary,
            rows: FIVE_PIECE_ROWS,
          },
          { 'X-Permission-Epoch': '11' },
        );
      });

      const [pageRes, favRes] = await Promise.all([
        reportsApi.page('snap-sf', { page_size: 25, page: 1 }),
        reportsApi.starFavourite('stock_pieces'),
      ]);

      expect(refreshCount).toBe(1);
      expect(pageRes.data.rows).toHaveLength(5);
      expect(favRes.permissionEpoch).toBe(11);
    });
  });
});
