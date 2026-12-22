import { apiClient, ApiClientError, createRequestId } from '../src/auth/apiClient';
import { sessionManager } from '../src/auth/sessionManager';
import { clientLogger } from '../src/diagnostics/clientLogger';
import {
  getReportsTransportDiagnostic,
  reportsApi,
  setReportsTransportMode,
} from '../src/reports/reportsApi';
import { mockSecureStoreBacking } from '../jest.setup';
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

async function seedSession(mockFetch: jest.Mock, sid = 'sid-abort-1') {
  const access = makeFakeJwt({ sid, seq: 1 });
  mockFetch.mockResolvedValueOnce(
    jsonResponse(200, {
      access,
      refresh: `ref-${sid}`,
      token_type: 'Bearer',
      expires_in: 300,
    }),
  );
  await sessionManager.login('operator', 'pw');
  mockFetch.mockClear();
  clientLogger.clear();
}

describe('clientLogger redaction, AbortSignal composition, and PW-M04 live guard', () => {
  const mockFetch = jest.fn();
  let originalFetch: typeof fetch;
  const globals = globalThis as { __DEV__?: boolean };
  const env = process.env as Record<string, string | undefined>;
  let origDev: boolean | undefined;
  let origNodeEnv: string | undefined;
  let origApiBase: string | undefined;
  let origMockFlag: string | undefined;

  beforeEach(async () => {
    origDev = globals.__DEV__;
    origNodeEnv = env.NODE_ENV;
    origApiBase = env.EXPO_PUBLIC_API_BASE_URL;
    origMockFlag = env.EXPO_PUBLIC_REPORTS_MOCK;

    mockFetch.mockReset();
    mockSecureStoreBacking.clear();
    clientLogger.clear();
    setReportsTransportMode(null);
    originalFetch = globalThis.fetch;
    globalThis.fetch = mockFetch as unknown as typeof fetch;
    await sessionManager.logout();
    mockFetch.mockReset();
    clientLogger.clear();
  });

  afterEach(() => {
    globals.__DEV__ = origDev;
    if (origNodeEnv === undefined) {
      delete env.NODE_ENV;
    } else {
      env.NODE_ENV = origNodeEnv;
    }
    if (origApiBase === undefined) {
      delete env.EXPO_PUBLIC_API_BASE_URL;
    } else {
      env.EXPO_PUBLIC_API_BASE_URL = origApiBase;
    }
    if (origMockFlag === undefined) {
      delete env.EXPO_PUBLIC_REPORTS_MOCK;
    } else {
      env.EXPO_PUBLIC_REPORTS_MOCK = origMockFlag;
    }
    setReportsTransportMode(null);
    globalThis.fetch = originalFetch;
    clientLogger.clear();
    jest.restoreAllMocks();
  });

  describe('clientLogger redaction and bounded ring buffer', () => {
    it('strips PII, tokens, secrets, URL credentials, query params, and error stacks while keeping metadata', () => {
      const fakeJwt = makeFakeJwt({ sub: 'u1', sid: 's1' });
      const err = new Error(`Failed with Bearer ${fakeJwt} and password=secret123`);
      err.stack = 'Error: secret\n    at secretFrame (/app/secret.ts:10:1)';

      const entry = clientLogger.error('auth.failure', {
        requestId: 'req-redact-1',
        code: 'AUTH_INVALID',
        status: 401,
        screen: 'login',
        operation: 'POST /api/v1/auth/login',
        details: {
          authorization: `Bearer ${fakeJwt}`,
          accessToken: fakeJwt,
          refresh_token: 'ref-secret',
          password: 'my-password',
          phone: '+919876543210',
          email: 'owner@textile.example',
          rows: [{ amount: '99999.00' }],
          endpoint: 'https://user:pass@api.example.com/v1/login?token=abc',
          error: err,
        },
      });

      expect(entry.requestId).toBe('req-redact-1');
      expect(entry.code).toBe('AUTH_INVALID');
      expect(entry.status).toBe(401);
      expect(entry.screen).toBe('login');

      const serialized = JSON.stringify(entry);
      expect(serialized).not.toContain(fakeJwt);
      expect(serialized).not.toContain('ref-secret');
      expect(serialized).not.toContain('my-password');
      expect(serialized).not.toContain('secret123');
      expect(serialized).not.toContain('9876543210');
      expect(serialized).not.toContain('owner@textile.example');
      expect(serialized).not.toContain('99999.00');
      expect(serialized).not.toContain('user:pass');
      expect(serialized).not.toContain('token=abc');
      expect(serialized).not.toContain('secretFrame');
      expect(serialized).toContain('[REDACTED]');
    });

    it('bounds ring buffer capacity to 200 entries', () => {
      for (let i = 0; i < 240; i += 1) {
        clientLogger.info(`evt.${i}`, { requestId: `req-${i}` });
      }
      const events = clientLogger.getEvents();
      expect(events).toHaveLength(200);
      expect(events[0]?.event).toBe('evt.40');
      expect(events[199]?.event).toBe('evt.239');
    });

    it('redacts custom-scheme/relative URL queries, inline code/jwt/x-api-key/camelCase secrets, and uses null-prototype cloning', () => {
      const entry = clientLogger.error('probe.string_patterns', {
        operation: 'GET /api/v1/reports?token=secret1&code=authcode99',
        details: {
          relativeUrl: '/api/v1/cb?code=code_first&token=secret3',
          deepLinkUrl: 'isolutions://auth/callback?code=oauth_code_123&state=xyz',
          camelCaseKv:
            'refreshToken=super_secret_refresh accessToken=super_secret_access apiKey=my_api_key clientSecret=cs_123',
          headerLike: 'x-api-key: my-secret-api-key-123 api-key=ak_456 jwt=hdr.pay.sig code=c_789',
        },
      });

      expect(entry.operation).toBe('GET /api/v1/reports?[REDACTED]');
      expect(entry.details).toBeDefined();
      expect(Object.getPrototypeOf(entry.details)).toBeNull();

      const serialized = JSON.stringify(entry);
      expect(serialized).not.toContain('secret1');
      expect(serialized).not.toContain('authcode99');
      expect(serialized).not.toContain('code_first');
      expect(serialized).not.toContain('secret3');
      expect(serialized).not.toContain('oauth_code_123');
      expect(serialized).not.toContain('super_secret_refresh');
      expect(serialized).not.toContain('super_secret_access');
      expect(serialized).not.toContain('my_api_key');
      expect(serialized).not.toContain('cs_123');
      expect(serialized).not.toContain('my-secret-api-key-123');
      expect(serialized).not.toContain('ak_456');
      expect(serialized).not.toContain('hdr.pay.sig');
      expect(serialized).not.toContain('c_789');
      expect(entry.details?.relativeUrl).toBe('/api/v1/cb?[REDACTED]');
      expect(entry.details?.deepLinkUrl).toBe('isolutions://auth/callback?[REDACTED]');
    });

    it('createRequestId uses CSPRNG (crypto.randomUUID / getRandomValues) when available', () => {
      const mathRandomSpy = jest.spyOn(Math, 'random');
      const id = createRequestId();
      expect(id).toMatch(/^mob-/);
      expect(mathRandomSpy).not.toHaveBeenCalled();
    });
  });

  describe('apiClient AbortSignal composition & redacted failure logging', () => {
    it('throws non-retryable REQUEST_ABORTED immediately when signal is already aborted', async () => {
      const controller = new AbortController();
      controller.abort();

      await expect(
        apiClient.rawAuthorizedRequest('/api/v1/reports', 'access-token-secret', {
          method: 'GET',
          signal: controller.signal,
        }),
      ).rejects.toMatchObject({
        code: 'REQUEST_ABORTED',
        retryable: false,
        isNetworkError: false,
        status: 0,
      });

      expect(mockFetch).not.toHaveBeenCalled();
      const events = clientLogger.getEvents();
      expect(
        events.some((e) => e.event === 'http.request_aborted' && e.code === 'REQUEST_ABORTED'),
      ).toBe(true);
      expect(JSON.stringify(events)).not.toContain('access-token-secret');
    });

    it('distinguishes mid-flight caller abort (REQUEST_ABORTED) from timeout (REQUEST_TIMEOUT) and cleans listener', async () => {
      const controller = new AbortController();
      const removeSpy = jest.spyOn(controller.signal, 'removeEventListener');

      mockFetch.mockImplementationOnce((_url: string, init?: RequestInit) => {
        return new Promise((_resolve, reject) => {
          init?.signal?.addEventListener('abort', () => {
            const abortErr = new Error('Aborted');
            abortErr.name = 'AbortError';
            reject(abortErr);
          });
        });
      });

      const pending = apiClient.rawAuthorizedRequest('/api/v1/reports', 'tok-123', {
        method: 'GET',
        signal: controller.signal,
      });

      controller.abort();

      await expect(pending).rejects.toMatchObject({
        code: 'REQUEST_ABORTED',
        retryable: false,
        isNetworkError: false,
      });
      expect(removeSpy).toHaveBeenCalledWith('abort', expect.any(Function));

      // Control: timeout / non-caller AbortError still produces retryable REQUEST_TIMEOUT
      mockFetch.mockImplementationOnce(async () => {
        const abortErr = new Error('Timed out');
        abortErr.name = 'AbortError';
        throw abortErr;
      });

      await expect(
        apiClient.rawAuthorizedRequest('/api/v1/reports', 'tok-123', { method: 'GET' }),
      ).rejects.toMatchObject({
        code: 'REQUEST_TIMEOUT',
        retryable: true,
        isNetworkError: true,
      });
    });

    it('logs HTTP errors with X-Request-ID without leaking Bearer token', async () => {
      mockFetch.mockResolvedValueOnce(
        jsonResponse(
          503,
          { code: 'SERVICE_UNAVAILABLE', request_id: 'req-hdr-503' },
          { 'X-Request-ID': 'req-hdr-503' },
        ),
      );

      const { response } = await apiClient.rawAuthorizedRequest(
        '/api/v1/reports',
        'super-secret-bearer-token',
        { method: 'GET' },
      );

      expect(response.status).toBe(503);
      const events = clientLogger.getEvents();
      expect(events).toEqual(
        expect.arrayContaining([
          expect.objectContaining({
            event: 'http.response_error',
            requestId: 'req-hdr-503',
            status: 503,
            operation: 'GET /api/v1/reports',
          }),
        ]),
      );
      expect(JSON.stringify(events)).not.toContain('super-secret-bearer-token');
    });
  });

  describe('reportsApi AbortSignal forwarding & PW-M04 diagnostic guard', () => {
    it('forwards signal across GET, POST, PUT, PATCH, DELETE report methods and aborts cleanly', async () => {
      await seedSession(mockFetch, 'sid-rep-sig');

      const controller = new AbortController();
      mockFetch.mockImplementation(async (_url: string, init?: RequestInit) => {
        expect(init?.signal).toBeDefined();
        return jsonResponse(200, { groups: [] });
      });
      await reportsApi.getCatalogue({ signal: controller.signal });

      mockFetch.mockResolvedValueOnce(
        jsonResponse(200, {
          saved: {},
          effective: { order: [], widths: {}, visibility: {}, frozen: 0, page_size: 25 },
          features: {
            resize: false,
            reorder: false,
            hide_show: false,
            freeze: false,
            page_size: false,
          },
        }),
      );
      await reportsApi.patchPreferences(
        'stock_pieces',
        { page_size: 50 },
        { signal: controller.signal },
      );

      mockFetch.mockResolvedValueOnce(jsonResponse(204, ''));
      await reportsApi.starFavourite('stock_pieces', { signal: controller.signal });

      mockFetch.mockResolvedValueOnce(jsonResponse(204, ''));
      await reportsApi.unstarFavourite('stock_pieces', { signal: controller.signal });

      // Aborted search does not call fetch and does not clear session
      const cancelled = new AbortController();
      cancelled.abort();
      mockFetch.mockClear();

      await expect(
        reportsApi.search(
          'stock_pieces',
          { search_seq: 1, filters: { received: 'this_financial_year' } },
          { signal: cancelled.signal },
        ),
      ).rejects.toMatchObject({
        code: 'REQUEST_ABORTED',
        retryable: false,
      });
      expect(mockFetch).not.toHaveBeenCalled();
      expect(sessionManager.getSession()?.sid).toBe('sid-rep-sig');
    });

    it('surfaces getReportsTransportDiagnostic() and never silently falls back to mock on live 404/503 in release', async () => {
      globals.__DEV__ = false;
      process.env.NODE_ENV = 'production';
      delete process.env.EXPO_PUBLIC_REPORTS_MOCK;
      delete process.env.EXPO_PUBLIC_API_BASE_URL;

      const misconfigured = getReportsTransportDiagnostic();
      expect(misconfigured).toEqual({
        mode: 'live',
        reason: 'release_default_live',
        isReleaseBuild: true,
        apiBaseUrlConfigured: false,
        mockFallbackPermitted: false,
        capabilityState: 'misconfigured_base_url',
        diagnosticNotice:
          'Live reports API base URL is missing or invalid; mock fallback is disabled.',
      });

      process.env.EXPO_PUBLIC_API_BASE_URL = 'https://erp.isolutions.example';
      const ready = getReportsTransportDiagnostic();
      expect(ready).toEqual({
        mode: 'live',
        reason: 'release_default_live',
        isReleaseBuild: true,
        apiBaseUrlConfigured: true,
        mockFallbackPermitted: false,
        capabilityState: 'ready',
        diagnosticNotice: null,
      });

      await seedSession(mockFetch, 'sid-release-404');
      mockFetch.mockResolvedValueOnce(
        jsonResponse(
          404,
          { code: 'NOT_FOUND', request_id: 'req-pw-m04-404' },
          { 'X-Request-ID': 'req-pw-m04-404' },
        ),
      );

      await expect(reportsApi.getCatalogue()).rejects.toBeInstanceOf(ApiClientError);

      const events = clientLogger.getEvents();
      expect(events).toEqual(
        expect.arrayContaining([
          expect.objectContaining({
            event: 'reports.live_endpoint_unavailable',
            requestId: 'req-pw-m04-404',
            status: 404,
            code: 'NOT_FOUND',
            details: expect.objectContaining({
              mode: 'live',
              isReleaseBuild: true,
              mockFallbackAttempted: false,
            }),
          }),
        ]),
      );
    });
  });
});
