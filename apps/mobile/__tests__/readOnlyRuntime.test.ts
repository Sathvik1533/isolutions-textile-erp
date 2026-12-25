/**
 * T1 (M2, M9): the read-only rule at the real request funnel, and over every request the app makes.
 * "No create, edit or change action may exist on any screen or in any request."
 * All paths, ids and tokens are made up.
 */
import { ApiClientError, apiClient } from '../src/auth/apiClient';
import { sessionManager } from '../src/auth/sessionManager';
import { getWallet } from '../src/billing/walletApi';
import { contextManager } from '../src/context';
import { contextApi } from '../src/context/contextApi';
import { reportsApi, setReportsTransportMode } from '../src/reports/reportsApi';
import { mockSecureStore, mockSecureStoreBacking } from '../jest.setup';
import { makeFakeJwt } from './auth.test';

const FAKE_ACCESS = 'test-access-token';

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

/** What the app really sent: method and path only (no host, no query, no token). */
function sentRequests(mockFetch: jest.Mock): string[] {
  return mockFetch.mock.calls.map(([url, init]) => {
    const method = String((init as RequestInit | undefined)?.method ?? 'GET').toUpperCase();
    return `${method} ${new URL(String(url)).pathname}`;
  });
}

describe('read-only guard at the request funnel (rawAuthorizedRequest)', () => {
  const mockFetch = jest.fn();
  let originalFetch: typeof fetch;

  beforeEach(() => {
    mockFetch.mockReset();
    mockFetch.mockResolvedValue(jsonResponse(200, {}));
    originalFetch = globalThis.fetch;
    globalThis.fetch = mockFetch as unknown as typeof fetch;
  });

  afterEach(() => {
    globalThis.fetch = originalFetch;
  });

  it.each([
    ['PUT', '/api/v1/sales/123'],
    ['POST', '/api/v1/invoices'],
    ['PATCH', '/api/v1/stock/rep-1'],
    ['DELETE', '/api/v1/purchases/9'],
    ['POST', '/api/v1/ai/drafts/confirm'],
    ['PUT', '/api/v1/reports/../sales/rep-1/favourite'],
    ['POST', '/api/v1/reports/rep-1/favourite'],
  ])('refuses %s %s before anything is sent', async (method, path) => {
    const attempt = apiClient.rawAuthorizedRequest(path, FAKE_ACCESS, { method });
    await expect(attempt).rejects.toBeInstanceOf(ApiClientError);
    await expect(attempt).rejects.toMatchObject({
      code: 'READ_ONLY_VIOLATION',
      status: 0,
      retryable: false,
      isNetworkError: false,
    });
    expect(mockFetch).not.toHaveBeenCalled();
  });

  it('refuses a write with a body and sends neither the body nor the token', async () => {
    await expect(
      apiClient.rawAuthorizedRequest('/api/v1/sales/123', FAKE_ACCESS, {
        method: 'PUT',
        body: JSON.stringify({ amount: '100.00' }),
      }),
    ).rejects.toMatchObject({ code: 'READ_ONLY_VIOLATION' });
    expect(mockFetch).not.toHaveBeenCalled();
  });

  it('the refusal message is plain and shows no path, id or code', async () => {
    const error = (await apiClient
      .rawAuthorizedRequest('/api/v1/sales/123', FAKE_ACCESS, { method: 'PUT' })
      .catch((e: unknown) => e)) as ApiClientError;
    expect(error.message).toBe('This app can only view business data.');
    expect(error.message).not.toMatch(/sales|123|READ_ONLY|api\/v1/);
  });

  it.each([
    ['GET', '/api/v1/reports'],
    ['GET', '/api/v1/billing/wallet'],
    ['PUT', '/api/v1/context'],
    ['DELETE', '/api/v1/reports/rep-1/favourite'],
    ['POST', '/api/v1/snapshots/snap-1/page'],
  ])('still sends the allowed %s %s', async (method, path) => {
    const { response } = await apiClient.rawAuthorizedRequest(path, FAKE_ACCESS, { method });
    expect(response.status).toBe(200);
    expect(mockFetch).toHaveBeenCalledTimes(1);
    expect(sentRequests(mockFetch)).toEqual([`${method} ${path}`]);
  });

  it('sends a request with no method as a read', async () => {
    await apiClient.rawAuthorizedRequest('/api/v1/reports', FAKE_ACCESS);
    expect(sentRequests(mockFetch)).toEqual(['GET /api/v1/reports']);
  });
});

describe('every request the app can make (live transport)', () => {
  const mockFetch = jest.fn();
  let originalFetch: typeof fetch;

  beforeEach(async () => {
    mockFetch.mockReset();
    mockSecureStoreBacking.clear();
    originalFetch = globalThis.fetch;
    globalThis.fetch = mockFetch as unknown as typeof fetch;
    setReportsTransportMode(null);
    contextManager.resetContextState();
    await sessionManager.logout();
    mockFetch.mockReset();
    mockSecureStoreBacking.clear();
  });

  afterEach(() => {
    setReportsTransportMode(null);
    contextManager.resetContextState();
    globalThis.fetch = originalFetch;
    jest.restoreAllMocks();
  });

  it('sends only reads, plus the eleven named requests, and the guard refuses none of them', async () => {
    const sid = 'sid-ro-1';
    mockFetch.mockResolvedValueOnce(
      jsonResponse(200, {
        access: makeFakeJwt({ sid, seq: 1 }),
        refresh: `ref-${sid}`,
        token_type: 'Bearer',
        expires_in: 300,
      }),
    );
    await sessionManager.login('reporter', 'pw');
    mockFetch.mockResolvedValueOnce(
      jsonResponse(200, {
        state: 'selected',
        company: 'comp-1',
        branch: 'branch-1',
        outlet: null,
        financial_year: 'fy-1',
      }),
    );
    await contextManager.loadInitialContext(sid);
    mockSecureStore.setItemAsync.mockClear();
    mockFetch.mockClear();
    mockFetch.mockImplementation(async () => jsonResponse(200, {}));
    setReportsTransportMode('live');

    const failures: unknown[] = [];
    const run = async (call: () => Promise<unknown>): Promise<void> => {
      try {
        await call();
      } catch (error) {
        failures.push(error); // a response of {} may fail to parse; only what was sent matters here
      }
    };
    const selection = {
      company: 'comp-1',
      branch: 'branch-1',
      outlet: null,
      financial_year: 'fy-1',
    };

    await run(() => reportsApi.getCatalogue());
    await run(() => reportsApi.getManifest('rep-1'));
    await run(() => reportsApi.getPreferences('rep-1'));
    await run(() => reportsApi.starFavourite('rep-1'));
    await run(() => reportsApi.unstarFavourite('rep-1'));
    await run(() => reportsApi.recordOpened('rep-1'));
    await run(() => reportsApi.patchPreferences('rep-1', {} as never));
    await run(() => reportsApi.getOptions('rep-1', {} as never));
    await run(() => reportsApi.search('rep-1', {} as never));
    await run(() => reportsApi.page('snap-1', {} as never));
    await run(() => reportsApi.group('snap-1', {} as never));
    await run(() => reportsApi.drill('snap-1', {} as never));
    await run(() => getWallet());
    await run(() => contextApi.getContext());
    await run(() => contextApi.getOptions());
    await run(() => contextApi.putContext(selection));
    await run(() => contextApi.deleteContext());

    const sent = sentRequests(mockFetch);
    const writes = [...new Set(sent.filter((r) => !r.startsWith('GET ')))].sort();
    expect(writes).toEqual(
      [
        'DELETE /api/v1/context',
        'DELETE /api/v1/reports/rep-1/favourite',
        'PATCH /api/v1/reports/rep-1/preferences',
        'POST /api/v1/reports/rep-1/opened',
        'POST /api/v1/reports/rep-1/options',
        'POST /api/v1/reports/rep-1/search',
        'POST /api/v1/snapshots/snap-1/drill',
        'POST /api/v1/snapshots/snap-1/group',
        'POST /api/v1/snapshots/snap-1/page',
        'PUT /api/v1/context',
        'PUT /api/v1/reports/rep-1/favourite',
      ].sort(),
    );
    // Real reads happened too, so this test is looking at real traffic.
    expect(sent).toEqual(
      expect.arrayContaining([
        'GET /api/v1/reports',
        'GET /api/v1/reports/rep-1/manifest',
        'GET /api/v1/billing/wallet',
        'GET /api/v1/context',
      ]),
    );
    // The guard refused nothing the app really sends.
    expect(
      failures.filter((f) => f instanceof ApiClientError && f.code === 'READ_ONLY_VIOLATION'),
    ).toEqual([]);
  });
});
