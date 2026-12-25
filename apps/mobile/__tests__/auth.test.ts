import { mockSecureStore, mockSecureStoreBacking } from '../jest.setup';
import { resolveApiBaseUrl } from '../src/auth/apiClient';
import {
  clearSession,
  decodeSidFromJwt,
  readSession,
  SESSION_STORAGE_KEY,
  writeSession,
} from '../src/auth/tokenStorage';
import { sessionManager } from '../src/auth/sessionManager';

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

export function makeFakeJwt(payload: Record<string, unknown>): string {
  const header = makeBase64Url(JSON.stringify({ alg: 'EdDSA', typ: 'at+jwt', kid: 'k1' }));
  const body = makeBase64Url(JSON.stringify(payload));
  return `${header}.${body}.fakesig`;
}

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

describe('apiClient.resolveApiBaseUrl (dev fallback vs release fail-closed)', () => {
  const globals = globalThis as { __DEV__?: boolean };
  let originalDev: boolean | undefined;
  let originalUrl: string | undefined;

  beforeEach(() => {
    originalDev = globals.__DEV__;
    originalUrl = process.env.EXPO_PUBLIC_API_BASE_URL;
  });

  afterEach(() => {
    globals.__DEV__ = originalDev;
    if (originalUrl === undefined) {
      delete process.env.EXPO_PUBLIC_API_BASE_URL;
    } else {
      process.env.EXPO_PUBLIC_API_BASE_URL = originalUrl;
    }
  });

  it('falls back to http://127.0.0.1:18000 only in __DEV__ when env var is unset', () => {
    globals.__DEV__ = true;
    delete process.env.EXPO_PUBLIC_API_BASE_URL;
    expect(resolveApiBaseUrl()).toBe('http://127.0.0.1:18000');
  });

  it('negative: outside __DEV__, missing or non-HTTPS URL fails closed', () => {
    globals.__DEV__ = false;
    delete process.env.EXPO_PUBLIC_API_BASE_URL;
    expect(() => resolveApiBaseUrl()).toThrow();

    process.env.EXPO_PUBLIC_API_BASE_URL = 'http://api.isolutions.example';
    expect(() => resolveApiBaseUrl()).toThrow();

    process.env.EXPO_PUBLIC_API_BASE_URL = 'https://user:pass@api.isolutions.example';
    expect(() => resolveApiBaseUrl()).toThrow();
  });

  it('control: outside __DEV__, explicit HTTPS URL is accepted and normalized', () => {
    globals.__DEV__ = false;
    process.env.EXPO_PUBLIC_API_BASE_URL = 'https://erp.isolutions.example///';
    expect(resolveApiBaseUrl()).toBe('https://erp.isolutions.example');
  });
});

describe('tokenStorage & Hermes-safe JWT sid decoding', () => {
  beforeEach(() => {
    mockSecureStoreBacking.clear();
    jest.clearAllMocks();
  });

  it('decodes sid from JWT payload without atob or Buffer', () => {
    const globals = globalThis as { atob?: unknown; Buffer?: unknown };
    const origAtob = globals.atob;
    const origBuffer = globals.Buffer;
    try {
      globals.atob = undefined;
      globals.Buffer = undefined;

      const token = makeFakeJwt({
        sub: 'u1',
        tid: 't1',
        sid: '11111111-2222-3333-4444-555555555555',
        note: 'ટેસ્ટ-देवनागरी',
      });
      expect(decodeSidFromJwt(token)).toBe('11111111-2222-3333-4444-555555555555');
    } finally {
      globals.atob = origAtob;
      globals.Buffer = origBuffer;
    }
  });

  it('negative: rejects malformed JWT or missing sid', () => {
    expect(() => decodeSidFromJwt('not-a-jwt')).toThrow();
    expect(() => decodeSidFromJwt('hdr.!!!.sig')).toThrow();
    expect(() => decodeSidFromJwt(makeFakeJwt({ sub: 'u1' }))).toThrow();
  });

  it('stores only the expected envelope fields and never persists extra/password fields', async () => {
    const extra = {
      access: 'acc-1',
      refresh: 'ref-1',
      sid: 'sid-1',
      expiresAt: 123456,
      rotationPending: false,
      password: 'secret-should-not-be-saved',
    };
    await writeSession(extra as never);
    const raw = mockSecureStoreBacking.get(SESSION_STORAGE_KEY);
    expect(raw).toBeTruthy();
    expect(raw).not.toContain('secret-should-not-be-saved');
    expect(await readSession()).toEqual({
      access: 'acc-1',
      refresh: 'ref-1',
      sid: 'sid-1',
      expiresAt: 123456,
      rotationPending: false,
    });
    await clearSession();
    expect(await readSession()).toBeNull();
  });
});

describe('sessionManager real-world invariants', () => {
  const mockFetch = jest.fn();
  let originalFetch: typeof fetch;

  beforeEach(async () => {
    mockSecureStoreBacking.clear();
    jest.clearAllMocks();
    originalFetch = globalThis.fetch;
    globalThis.fetch = mockFetch as unknown as typeof fetch;
    await sessionManager.logout();
    mockSecureStoreBacking.clear();
    jest.clearAllMocks();
  });

  afterEach(() => {
    globalThis.fetch = originalFetch;
    jest.restoreAllMocks();
  });

  it('login stores session atomically, handles Gujarati/pasted spaces, and never logs password', async () => {
    const access = makeFakeJwt({ sid: 'sid-login-1' });
    const logSpies = [
      jest.spyOn(console, 'log'),
      jest.spyOn(console, 'warn'),
      jest.spyOn(console, 'error'),
    ];
    mockFetch.mockResolvedValueOnce(
      jsonResponse(200, { access, refresh: 'ref-login-1', token_type: 'Bearer', expires_in: 300 }),
    );

    const session = await sessionManager.login(
      '  \u0a95\u0acd\u0ab2\u0ab0\u0acd\u0a995\n ',
      'Pa55!secret',
    );
    expect(session.sid).toBe('sid-login-1');
    expect(session.rotationPending).toBe(false);
    expect(mockFetch).toHaveBeenCalledTimes(1);

    const [, init] = mockFetch.mock.calls[0] as [string, RequestInit];
    expect(JSON.parse(init.body as string)).toEqual({
      username: '\u0a95\u0acd\u0ab2\u0ab0\u0acd\u0a995',
      password: 'Pa55!secret',
    });
    const storedRaw = mockSecureStoreBacking.get(SESSION_STORAGE_KEY) ?? '';
    expect(storedRaw).not.toContain('Pa55!secret');
    for (const spy of logSpies) {
      expect(JSON.stringify(spy.mock.calls)).not.toContain('Pa55!secret');
    }
  });

  it('maps 429 AUTH_RATE_LIMITED with Retry-After and 503/500 with request_id', async () => {
    mockFetch.mockResolvedValueOnce(
      jsonResponse(
        429,
        {
          code: 'AUTH_RATE_LIMITED',
          status: 429,
          request_id: 'req-429-abc',
        },
        { 'Retry-After': '45', 'X-Request-ID': 'req-429-abc' },
      ),
    );

    await expect(sessionManager.login('clerk', 'bad')).rejects.toMatchObject({
      code: 'AUTH_RATE_LIMITED',
      status: 429,
      retryAfterSeconds: 45,
      requestId: 'req-429-abc',
      message: 'Too many sign-in attempts. Please wait and try again.',
    });

    mockFetch.mockResolvedValueOnce(
      jsonResponse(
        503,
        {
          code: 'AUTH_VERIFIER_UNAVAILABLE',
          status: 503,
          request_id: 'req-503-xyz',
        },
        { 'X-Request-ID': 'req-503-xyz' },
      ),
    );

    await expect(sessionManager.login('clerk', 'bad')).rejects.toMatchObject({
      code: 'AUTH_VERIFIER_UNAVAILABLE',
      status: 503,
      requestId: 'req-503-xyz',
      message: 'Temporarily unavailable. Try again shortly.',
    });
  });

  it('single-flight: 20 concurrent refreshOnce calls share 1 HTTP request, mark rotationPending BEFORE HTTP, and save new pair BEFORE resolving', async () => {
    const initialAccess = makeFakeJwt({ sid: 'sid-sf-1', seq: 1 });
    const nextAccess = makeFakeJwt({ sid: 'sid-sf-1', seq: 2 });

    mockFetch.mockResolvedValueOnce(
      jsonResponse(200, {
        access: initialAccess,
        refresh: 'ref-sf-1',
        token_type: 'Bearer',
        expires_in: 300,
      }),
    );
    await sessionManager.login('clerk', 'pw');

    const callOrder: string[] = [];
    const origSetItem = mockSecureStore.setItemAsync.getMockImplementation();
    mockSecureStore.setItemAsync.mockImplementation(async (k: string, v: string) => {
      const parsed = JSON.parse(v) as { rotationPending: boolean; refresh: string | null };
      callOrder.push(
        `store:pending=${String(parsed.rotationPending)}:ref=${String(parsed.refresh)}`,
      );
      if (origSetItem) {
        return origSetItem(k, v);
      }
      mockSecureStoreBacking.set(k, v);
    });

    let resolveHttp!: (res: Response) => void;
    mockFetch.mockImplementationOnce(
      () =>
        new Promise<Response>((resolve) => {
          callOrder.push('http:refresh');
          resolveHttp = resolve;
        }),
    );

    const waiters = Array.from({ length: 20 }, () =>
      sessionManager.refreshOnce(initialAccess).then((token) => {
        callOrder.push('waiter:resolved');
        return token;
      }),
    );

    // Wait microtasks until HTTP call is reached
    await new Promise((r) => setTimeout(r, 10));
    expect(mockFetch).toHaveBeenCalledTimes(2); // 1 login + 1 refresh
    expect(callOrder[0]).toBe('store:pending=true:ref=null');
    expect(callOrder[1]).toBe('http:refresh');

    resolveHttp(
      jsonResponse(200, {
        access: nextAccess,
        refresh: 'ref-sf-2',
        token_type: 'Bearer',
        expires_in: 300,
      }),
    );

    const results = await Promise.all(waiters);
    expect(results.every((t) => t === nextAccess)).toBe(true);
    expect(callOrder[2]).toBe('store:pending=false:ref=ref-sf-2');
    expect(callOrder.slice(3).every((entry) => entry === 'waiter:resolved')).toBe(true);

    // Late caller with stale access gets updated token with zero extra HTTP calls
    expect(await sessionManager.refreshOnce(initialAccess)).toBe(nextAccess);
    expect(mockFetch).toHaveBeenCalledTimes(2);
  });

  it('restart recovery: restoreSession clears SecureStore if rotationPending is true; control restores clean session', async () => {
    const access = makeFakeJwt({ sid: 'sid-restart-1' });
    await writeSession({
      access,
      refresh: null,
      sid: 'sid-restart-1',
      expiresAt: Date.now() + 60_000,
      rotationPending: true,
    });

    expect(await sessionManager.restoreSession()).toBeNull();
    expect(mockSecureStoreBacking.has(SESSION_STORAGE_KEY)).toBe(false);

    // Control: clean session restores normally
    await writeSession({
      access,
      refresh: 'ref-clean',
      sid: 'sid-restart-1',
      expiresAt: Date.now() + 60_000,
      rotationPending: false,
    });
    const restored = await sessionManager.restoreSession();
    expect(restored?.sid).toBe('sid-restart-1');
    expect(restored?.rotationPending).toBe(false);
  });

  it('lost response / error during refresh clears SecureStore and transitions to unauthenticated', async () => {
    const initialAccess = makeFakeJwt({ sid: 'sid-lost-1' });
    mockFetch.mockResolvedValueOnce(
      jsonResponse(200, {
        access: initialAccess,
        refresh: 'ref-lost-1',
        token_type: 'Bearer',
        expires_in: 300,
      }),
    );
    await sessionManager.login('clerk', 'pw');

    const transitions: (string | null)[] = [];
    const unsubscribe = sessionManager.subscribe((s) => transitions.push(s?.sid ?? null));

    mockFetch.mockRejectedValueOnce(new TypeError('Network request failed'));
    await expect(sessionManager.refreshOnce(initialAccess)).rejects.toThrow();

    expect(mockSecureStoreBacking.has(SESSION_STORAGE_KEY)).toBe(false);
    expect(sessionManager.getSession()).toBeNull();
    expect(transitions).toContain(null);
    unsubscribe();
  });

  it('server idle expiry (401 AUTH_SESSION_EXPIRED on refresh, 15-minute rule) signs out with "Session ended"', async () => {
    const initialAccess = makeFakeJwt({ sid: 'sid-idle-1' });
    mockFetch.mockResolvedValueOnce(
      jsonResponse(200, {
        access: initialAccess,
        refresh: 'ref-idle-1',
        token_type: 'Bearer',
        expires_in: 300,
      }),
    );
    await sessionManager.login('clerk', 'pw');

    mockFetch.mockResolvedValueOnce(
      jsonResponse(401, { code: 'AUTH_SESSION_EXPIRED', status: 401 }),
    );
    await expect(sessionManager.refreshOnce(initialAccess)).rejects.toMatchObject({
      code: 'AUTH_SESSION_EXPIRED',
      title: 'Session ended',
      retryable: false,
    });

    expect(mockSecureStoreBacking.has(SESSION_STORAGE_KEY)).toBe(false);
    expect(sessionManager.getSession()).toBeNull();
  });

  it('logout mid-flight during refresh discards late 200 OK response and keeps store cleared', async () => {
    const initialAccess = makeFakeJwt({ sid: 'sid-midlogout-1' });
    const lateAccess = makeFakeJwt({ sid: 'sid-midlogout-1', seq: 2 });
    mockFetch.mockResolvedValueOnce(
      jsonResponse(200, {
        access: initialAccess,
        refresh: 'ref-ml-1',
        token_type: 'Bearer',
        expires_in: 300,
      }),
    );
    await sessionManager.login('clerk', 'pw');

    let resolveRefresh!: (res: Response) => void;
    mockFetch.mockImplementationOnce(
      () =>
        new Promise<Response>((resolve) => {
          resolveRefresh = resolve;
        }),
    );

    const refreshPromise = sessionManager.refreshOnce(initialAccess);
    await new Promise((r) => setTimeout(r, 10));

    await sessionManager.logout();
    expect(sessionManager.getSession()).toBeNull();
    expect(mockSecureStoreBacking.has(SESSION_STORAGE_KEY)).toBe(false);

    resolveRefresh(
      jsonResponse(200, {
        access: lateAccess,
        refresh: 'ref-ml-late',
        token_type: 'Bearer',
        expires_in: 300,
      }),
    );

    await expect(refreshPromise).rejects.toThrow();
    expect(sessionManager.getSession()).toBeNull();
    expect(mockSecureStoreBacking.has(SESSION_STORAGE_KEY)).toBe(false);
  });

  it('authorizedFetch retries GET once after 401 AUTH_TOKEN_INVALID, and NEVER retries POST after 401', async () => {
    const access1 = makeFakeJwt({ sid: 'sid-af-1', seq: 1 });
    const access2 = makeFakeJwt({ sid: 'sid-af-1', seq: 2 });
    const access3 = makeFakeJwt({ sid: 'sid-af-1', seq: 3 });

    mockFetch
      .mockResolvedValueOnce(
        jsonResponse(200, {
          access: access1,
          refresh: 'ref-af-1',
          token_type: 'Bearer',
          expires_in: 300,
        }),
      )
      // 1st GET -> 401 AUTH_TOKEN_INVALID
      .mockResolvedValueOnce(jsonResponse(401, { code: 'AUTH_TOKEN_INVALID', status: 401 }))
      // refresh -> 200
      .mockResolvedValueOnce(
        jsonResponse(200, {
          access: access2,
          refresh: 'ref-af-2',
          token_type: 'Bearer',
          expires_in: 300,
        }),
      )
      // retried GET -> 200
      .mockResolvedValueOnce(jsonResponse(200, { user_id: 'u1', display_name: 'Clerk' }))
      // POST -> 401 AUTH_TOKEN_INVALID
      .mockResolvedValueOnce(jsonResponse(401, { code: 'AUTH_TOKEN_INVALID', status: 401 }))
      // refresh -> 200
      .mockResolvedValueOnce(
        jsonResponse(200, {
          access: access3,
          refresh: 'ref-af-3',
          token_type: 'Bearer',
          expires_in: 300,
        }),
      );

    await sessionManager.login('clerk', 'pw');

    const getRes = await sessionManager.authorizedFetch('/api/v1/me');
    expect(getRes.status).toBe(200);
    expect(mockFetch).toHaveBeenCalledTimes(4);

    const postRes = await sessionManager.authorizedFetch('/api/v1/reports/rep-1/opened', {
      method: 'POST',
      body: JSON.stringify({ x: 1 }),
    });
    expect(postRes.status).toBe(401);
    // Only 1 POST attempt + 1 refresh = 6 total calls; NEVER a second POST!
    expect(mockFetch).toHaveBeenCalledTimes(6);
    const postCalls = mockFetch.mock.calls.filter(([url]) =>
      String(url).endsWith('/api/v1/reports/rep-1/opened'),
    );
    expect(postCalls).toHaveLength(1);
  });
});
