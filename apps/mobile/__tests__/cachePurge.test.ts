import React from 'react';
import { Text, View } from 'react-native';
import { act, render, waitFor } from '@testing-library/react-native';

import { AuthProvider } from '../src/auth/AuthContext';
import { sessionManager, SESSION_STORAGE_KEY } from '../src/auth/sessionManager';
import {
  SessionScopedCache,
  sessionScopedCache,
  type CacheScope,
} from '../src/cache/sessionScopedCache';
import { contextManager, OrgContextProvider, useOrgContext } from '../src/context';
import { clientLogger } from '../src/diagnostics/clientLogger';
import { mockSecureStoreBacking } from '../jest.setup';
import { makeFakeJwt } from './auth.test';

const BASE_SCOPE: CacheScope = {
  tenantId: 't-101',
  userId: 'u-202',
  companyId: 'c-303',
  branchId: 'b-404',
  outletId: 'o-505',
  fyId: 'fy-2026',
  permissionEpoch: 1,
};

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

describe('M2 SessionScopedCache & synchronous purge (F04 / N04)', () => {
  const mockFetch = jest.fn();
  let originalFetch: typeof fetch;

  beforeEach(async () => {
    jest.clearAllMocks();
    mockFetch.mockReset();
    mockSecureStoreBacking.clear();
    originalFetch = globalThis.fetch;
    globalThis.fetch = mockFetch as unknown as typeof fetch;
    await sessionManager.logout();
    contextManager.resetContextState();
    sessionScopedCache.purgeAll('manual');
    clientLogger.clear();
    mockFetch.mockReset();
  });

  afterEach(() => {
    sessionScopedCache.purgeAll('manual');
    contextManager.resetContextState();
    globalThis.fetch = originalFetch;
    clientLogger.clear();
    jest.restoreAllMocks();
  });

  describe('isolation, prototype-pollution guards, LRU eviction, TTL & UTC watermark', () => {
    it('isolates entries strictly across tenantId, userId, companyId, branchId, outletId, fyId, permissionEpoch, and key', () => {
      const cache = new SessionScopedCache();
      cache.set(BASE_SCOPE, 'sales-summary', { total: 100 });

      expect(cache.get(BASE_SCOPE, 'sales-summary')).toEqual({ total: 100 });
      expect(cache.get({ ...BASE_SCOPE, tenantId: 't-999' }, 'sales-summary')).toBeNull();
      expect(cache.get({ ...BASE_SCOPE, userId: 'u-999' }, 'sales-summary')).toBeNull();
      expect(cache.get({ ...BASE_SCOPE, companyId: 'c-999' }, 'sales-summary')).toBeNull();
      expect(cache.get({ ...BASE_SCOPE, branchId: 'b-999' }, 'sales-summary')).toBeNull();
      expect(cache.get({ ...BASE_SCOPE, outletId: null }, 'sales-summary')).toBeNull();
      expect(cache.get({ ...BASE_SCOPE, outletId: 'o-999' }, 'sales-summary')).toBeNull();
      expect(cache.get({ ...BASE_SCOPE, fyId: 'fy-2025' }, 'sales-summary')).toBeNull();
      expect(cache.get({ ...BASE_SCOPE, permissionEpoch: 2 }, 'sales-summary')).toBeNull();
      expect(cache.get(BASE_SCOPE, 'other-key')).toBeNull();

      // Ensure null outletId does not collide with literal string 'null'
      cache.set({ ...BASE_SCOPE, outletId: null }, 'sales-summary', { total: 200 });
      cache.set({ ...BASE_SCOPE, outletId: 'null' }, 'sales-summary', { total: 300 });
      expect(cache.get({ ...BASE_SCOPE, outletId: null }, 'sales-summary')).toEqual({ total: 200 });
      expect(cache.get({ ...BASE_SCOPE, outletId: 'null' }, 'sales-summary')).toEqual({
        total: 300,
      });
    });

    it('rejects __proto__, constructor, prototype segments and invalid scopes without polluting prototypes', () => {
      const cache = new SessionScopedCache();

      expect(() => cache.set(BASE_SCOPE, '__proto__', { bad: true })).toThrow(/forbidden/i);
      expect(() => cache.set(BASE_SCOPE, 'constructor', { bad: true })).toThrow(/forbidden/i);
      expect(() => cache.set(BASE_SCOPE, 'prototype', { bad: true })).toThrow(/forbidden/i);
      expect(() => cache.set(BASE_SCOPE, 'a:__proto__:b', { bad: true })).toThrow(/forbidden/i);
      expect(() =>
        cache.set({ ...BASE_SCOPE, tenantId: '__proto__' }, 'k1', { bad: true }),
      ).toThrow(/forbidden/i);
      expect(() =>
        cache.set({ ...BASE_SCOPE, companyId: 'constructor' }, 'k1', { bad: true }),
      ).toThrow(/forbidden/i);
      expect(() => cache.set({ ...BASE_SCOPE, permissionEpoch: -1 }, 'k1', { bad: true })).toThrow(
        /permissionEpoch/i,
      );
      expect(() => cache.set({ ...BASE_SCOPE, tenantId: '   ' }, 'k1', { bad: true })).toThrow(
        /non-empty/i,
      );

      expect(({} as Record<string, unknown>).bad).toBeUndefined();
      expect(cache.size()).toBe(0);
    });

    it('evicts least-recently-used entry when bounded capacity is exceeded', () => {
      let nowMs = 1_000_000;
      const cache = new SessionScopedCache({ maxEntries: 2, now: () => nowMs });

      cache.set(BASE_SCOPE, 'k1', 'v1');
      cache.set(BASE_SCOPE, 'k2', 'v2');
      // Touch k1 so k2 becomes least-recently-used
      expect(cache.get(BASE_SCOPE, 'k1')).toBe('v1');

      cache.set(BASE_SCOPE, 'k3', 'v3');

      expect(cache.size()).toBe(2);
      expect(cache.get(BASE_SCOPE, 'k1')).toBe('v1');
      expect(cache.get(BASE_SCOPE, 'k2')).toBeNull();
      expect(cache.get(BASE_SCOPE, 'k3')).toBe('v3');
      nowMs += 10;
    });

    it('expires entries after TTL on get() and exposes stale + server-UTC watermark via getWithStaleStatus()', () => {
      let nowMs = Date.parse('2026-12-21T10:00:00.000Z');
      const cache = new SessionScopedCache({ defaultTtlMs: 60_000, now: () => nowMs });

      cache.set(BASE_SCOPE, 'sales', { count: 42 }, { asOfUtc: '2026-12-21T09:59:30Z' });
      cache.set(BASE_SCOPE, 'stock', { count: 99 }, { asOfUtc: '2026-12-21T10:00:00Z' });

      expect(cache.getLatestWatermark(BASE_SCOPE)).toBe('2026-12-21T10:00:00.000Z');

      const fresh = cache.getWithStaleStatus<{ count: number }>(BASE_SCOPE, 'sales');
      expect(fresh).toMatchObject({
        hit: true,
        value: { count: 42 },
        isStale: false,
        isExpired: false,
        asOfUtc: '2026-12-21T09:59:30.000Z',
      });

      // Advance past 60s TTL
      nowMs += 61_000;

      // Offline/stale fallback keeps saved data with isStale: true and watermark
      const stale = cache.getWithStaleStatus<{ count: number }>(BASE_SCOPE, 'sales');
      expect(stale).toMatchObject({
        hit: true,
        value: { count: 42 },
        isStale: true,
        isExpired: true,
        asOfUtc: '2026-12-21T09:59:30.000Z',
      });

      // Strict read evicts expired entry and returns null
      expect(cache.get(BASE_SCOPE, 'sales')).toBeNull();
      expect(cache.getWithStaleStatus(BASE_SCOPE, 'sales')).toMatchObject({
        hit: false,
        value: null,
      });
    });

    it('rejects NaN/invalid constructor options, treats ttlMs <= 0 as non-stored/evicted, and normalizes NFC/whitespace in purge filters', () => {
      expect(() => new SessionScopedCache({ maxEntries: Number.NaN })).toThrow(RangeError);
      expect(() => new SessionScopedCache({ maxEntries: 0 })).toThrow(RangeError);
      expect(() => new SessionScopedCache({ defaultTtlMs: Number.NaN })).toThrow(RangeError);
      expect(() => new SessionScopedCache({ defaultTtlMs: -50 })).toThrow(RangeError);

      let nowMs = 1_000_000;
      const cache = new SessionScopedCache({ defaultTtlMs: 60_000, now: () => nowMs });
      cache.set(BASE_SCOPE, 'existing', 'v-old');
      expect(cache.get(BASE_SCOPE, 'existing')).toBe('v-old');

      // ttlMs <= 0 deletes existing entry and does not fall back to 5-min defaultTtlMs
      cache.set(BASE_SCOPE, 'existing', 'v-new', { ttlMs: 0 });
      expect(cache.get(BASE_SCOPE, 'existing')).toBeNull();

      cache.set(BASE_SCOPE, 'ttl-neg', 'v-neg', { ttlMs: -100 });
      expect(cache.get(BASE_SCOPE, 'ttl-neg')).toBeNull();
      expect(() => cache.set(BASE_SCOPE, 'ttl-nan', 'v', { ttlMs: Number.NaN })).toThrow(
        RangeError,
      );

      // NFC / NFD and surrounding whitespace normalization in purgeScope & purgeOnContextChange
      cache.set({ ...BASE_SCOPE, tenantId: 't-caf\u00e9', companyId: 'c-caf\u00e9' }, 'k1', 'v1');
      expect(cache.purgeScope({ tenantId: '  t-cafe\u0301  ' })).toBe(1);

      cache.set({ ...BASE_SCOPE, companyId: 'c-caf\u00e9' }, 'k2', 'v2');
      cache.set({ ...BASE_SCOPE, companyId: 'c-other' }, 'k3', 'v3');
      expect(cache.purgeOnContextChange({ companyId: '  c-cafe\u0301  ' })).toBe(1);
      expect(cache.get({ ...BASE_SCOPE, companyId: 'c-caf\u00e9' }, 'k2')).toBe('v2');
      nowMs += 10;
    });
  });

  describe('headless synchronous purge (zero React components mounted)', () => {
    it('purges cached tenant/user data synchronously on headless sessionManager.logout()', async () => {
      const access = makeFakeJwt({ sid: 'sid-purge-logout' });
      mockFetch.mockResolvedValueOnce(
        jsonResponse(200, {
          access,
          refresh: 'ref-purge-logout',
          token_type: 'Bearer',
          expires_in: 300,
        }),
      );
      await sessionManager.login('clerk', 'secret');

      sessionScopedCache.set(BASE_SCOPE, 'dashboard', { revenue: 1234 });
      expect(sessionScopedCache.size()).toBe(1);

      mockFetch.mockResolvedValueOnce(jsonResponse(204, ''));
      const logoutPromise = sessionManager.logout();
      // Must be purged synchronously before network logout resolves!
      expect(sessionScopedCache.size()).toBe(0);
      expect(sessionScopedCache.get(BASE_SCOPE, 'dashboard')).toBeNull();
      await logoutPromise;
    });

    it('CR-05: clears the previous user diagnostics ring buffer when the session ends', async () => {
      const access = makeFakeJwt({ sid: 'sid-cr05' });
      mockFetch.mockResolvedValueOnce(
        jsonResponse(200, {
          access,
          refresh: 'ref-cr05',
          token_type: 'Bearer',
          expires_in: 300,
        }),
      );
      await sessionManager.login('clerk', 'secret');
      clientLogger.info('cr05.prior_user_event', { requestId: 'cr05-prior-user' });
      expect(clientLogger.getEvents().some((e) => e.requestId === 'cr05-prior-user')).toBe(true);

      mockFetch.mockResolvedValueOnce(jsonResponse(204, ''));
      const logoutPromise = sessionManager.logout();
      expect(clientLogger.getEvents().some((e) => e.requestId === 'cr05-prior-user')).toBe(false);
      await logoutPromise;
    });

    it('purges cached data synchronously on 401 session termination and 15-min idle expiry (AUTH_SESSION_EXPIRED)', async () => {
      const access = makeFakeJwt({ sid: 'sid-purge-idle' });
      mockFetch.mockResolvedValueOnce(
        jsonResponse(200, {
          access,
          refresh: 'ref-purge-idle',
          token_type: 'Bearer',
          expires_in: 300,
        }),
      );
      await sessionManager.login('clerk', 'secret');

      sessionScopedCache.set(BASE_SCOPE, 'receivables', { total: 55_000 });
      expect(sessionScopedCache.size()).toBe(1);

      // Simulate 15-minute server idle expiry on refresh
      mockFetch.mockResolvedValueOnce(
        jsonResponse(401, { code: 'AUTH_SESSION_EXPIRED', status: 401, request_id: 'req-idle-1' }),
      );
      await expect(sessionManager.refreshOnce(access)).rejects.toMatchObject({
        code: 'AUTH_SESSION_EXPIRED',
      });
      expect(sessionScopedCache.size()).toBe(0);

      // Re-login and verify 401 on authorizedFetch (non-recoverable) purges synchronously
      const access2 = makeFakeJwt({ sid: 'sid-purge-401' });
      mockFetch.mockResolvedValueOnce(
        jsonResponse(200, {
          access: access2,
          refresh: 'ref-purge-401',
          token_type: 'Bearer',
          expires_in: 300,
        }),
      );
      await sessionManager.login('clerk', 'secret');
      sessionScopedCache.set(BASE_SCOPE, 'stock', { meters: 900 });
      expect(sessionScopedCache.size()).toBe(1);

      mockFetch.mockResolvedValueOnce(
        jsonResponse(401, { code: 'AUTH_SESSION_EXPIRED', status: 401, request_id: 'req-401-end' }),
      );
      const res = await sessionManager.authorizedFetch('/api/v1/me');
      expect(res.status).toBe(401);
      expect(sessionScopedCache.size()).toBe(0);
    });

    it('purges cached data synchronously on headless CONTEXT_REVOKED and context switch/reset', async () => {
      const access = makeFakeJwt({ sid: 'sid-ctx-purge' });
      mockFetch.mockResolvedValueOnce(
        jsonResponse(200, {
          access,
          refresh: 'ref-ctx-purge',
          token_type: 'Bearer',
          expires_in: 300,
        }),
      );
      await sessionManager.login('clerk', 'secret');

      // Load initial selected context
      mockFetch.mockResolvedValueOnce(
        jsonResponse(200, {
          state: 'selected',
          company: BASE_SCOPE.companyId,
          branch: BASE_SCOPE.branchId,
          outlet: BASE_SCOPE.outletId,
          financial_year: BASE_SCOPE.fyId,
        }),
      );
      await contextManager.loadInitialContext('sid-ctx-purge');
      expect(contextManager.getSnapshot().status).toBe('selected');

      sessionScopedCache.set(BASE_SCOPE, 'report-page-1', { rows: [1, 2, 3] });
      expect(sessionScopedCache.size()).toBe(1);

      // Simulate 403 CONTEXT_REVOKED during contextAwareFetch
      mockFetch
        .mockResolvedValueOnce(
          jsonResponse(403, { code: 'CONTEXT_REVOKED', status: 403, request_id: 'req-revoked-1' }),
        )
        .mockResolvedValueOnce(
          jsonResponse(200, {
            state: 'ok',
            level: 'company',
            selected: { company: null, branch: null, outlet: null, financial_year: null },
            auto_selected: [],
            skipped: [],
            options: [{ id: 'c-other', code: 'C02', name: 'Other Mills' }],
          }),
        );

      await contextManager.contextAwareFetch('/api/v1/me');
      expect(sessionScopedCache.size()).toBe(0);
      expect(contextManager.getSnapshot().revokedNotice).toBe(true);
    });
  });

  describe('OrgContextProvider context-switch/revocation/reset cache purge + diagnostics', () => {
    it('purges cache and logs redacted diagnostic events on context switch and reset in OrgContextProvider', async () => {
      const access = makeFakeJwt({ sid: 'sid-provider-purge' });
      mockSecureStoreBacking.set(
        SESSION_STORAGE_KEY,
        JSON.stringify({
          access,
          refresh: 'ref-provider-purge',
          sid: 'sid-provider-purge',
          expiresAt: Date.now() + 300_000,
          rotationPending: false,
        }),
      );

      mockFetch.mockResolvedValueOnce(
        jsonResponse(200, {
          state: 'selected',
          company: BASE_SCOPE.companyId,
          branch: BASE_SCOPE.branchId,
          outlet: BASE_SCOPE.outletId,
          financial_year: BASE_SCOPE.fyId,
        }),
      );

      let latestCtx!: ReturnType<typeof useOrgContext>;
      function Probe() {
        latestCtx = useOrgContext();
        return React.createElement(View, null, React.createElement(Text, null, latestCtx.status));
      }

      await render(
        React.createElement(
          AuthProvider,
          null,
          React.createElement(OrgContextProvider, null, React.createElement(Probe)),
        ),
      );

      await waitFor(() => {
        expect(latestCtx.status).toBe('selected');
      });

      sessionScopedCache.set(BASE_SCOPE, 'k-report', { ok: true });
      expect(sessionScopedCache.size()).toBe(1);

      mockFetch.mockResolvedValueOnce(jsonResponse(200, { state: 'none' })).mockResolvedValueOnce(
        jsonResponse(200, {
          state: 'ok',
          level: 'company',
          selected: { company: null, branch: null, outlet: null, financial_year: null },
          auto_selected: [],
          skipped: [],
          options: [{ id: 'c-new', code: 'C02', name: 'New Mills' }],
        }),
      );

      await act(async () => {
        await latestCtx.switchContext();
      });

      expect(sessionScopedCache.size()).toBe(0);
      const events = clientLogger.getEvents();
      expect(events.some((e) => e.event === 'context.switch_initiated')).toBe(true);
      expect(JSON.stringify(events)).not.toContain(access);
      expect(JSON.stringify(events)).not.toContain('ref-provider-purge');

      // Re-populate and test resetContextState
      sessionScopedCache.set(BASE_SCOPE, 'k-reset', { ok: true });
      await act(async () => {
        latestCtx.resetContextState();
      });
      expect(sessionScopedCache.size()).toBe(0);
      expect(clientLogger.getEvents().some((e) => e.event === 'context.reset_cache_purge')).toBe(
        true,
      );
    });
  });
});
