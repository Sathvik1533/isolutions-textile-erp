/**
 * CR-01 integration: the M2 resilience layer is exercised through real app request paths
 * (reportsApi -> contextAwareFetch / rawAuthorizedRequest -> fetch), not through the helpers alone.
 */
import React from 'react';
import { render, screen } from '@testing-library/react-native';

import { sessionManager } from '../src/auth/sessionManager';
import { OfflineBanner } from '../src/components/OfflineBanner';
import { contextManager } from '../src/context';
import { networkStatusMonitor } from '../src/network/resilientFetch';
import { reportsApi, setReportsTransportMode } from '../src/reports/reportsApi';
import { ThemeProvider } from '../src/theme/ThemeContext';
import { mockSecureStoreBacking } from '../jest.setup';
import { makeFakeJwt } from './auth.test';

jest.setTimeout(20_000);

const CATALOGUE = { groups: [{ id: 'stock', name: 'Stock', reports: [] }] };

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

const mockFetch = jest.fn();
let originalFetch: typeof fetch;

function callsTo(suffix: string): number {
  return mockFetch.mock.calls.filter(([url]) => String(url).endsWith(suffix)).length;
}

beforeEach(async () => {
  originalFetch = globalThis.fetch;
  globalThis.fetch = mockFetch as unknown as typeof fetch;
  mockFetch.mockReset();
  mockSecureStoreBacking.clear();
  contextManager.resetContextState();
  await sessionManager.logout();
  networkStatusMonitor.reset();
  setReportsTransportMode('live');

  mockFetch.mockResolvedValueOnce(
    jsonResponse(200, {
      access: makeFakeJwt({ sid: 'sid-cr01', seq: 1 }),
      refresh: 'ref-cr01',
      token_type: 'Bearer',
      expires_in: 300,
    }),
  );
  await sessionManager.login('reporter', 'pw');
  mockFetch.mockReset();
});

afterEach(() => {
  setReportsTransportMode(null);
  globalThis.fetch = originalFetch;
});

describe('CR-01 M2 resilience wired into real report requests', () => {
  it('a real read that loses the network is retried 3 times, then marks the app offline and shows the banner', async () => {
    mockFetch.mockRejectedValue(new TypeError('Network request failed'));

    await expect(reportsApi.getCatalogue()).rejects.toMatchObject({ code: 'NETWORK_ERROR' });

    expect(callsTo('/api/v1/reports')).toBe(4);
    expect(networkStatusMonitor.getSnapshot().state).toBe('offline');

    await render(
      <ThemeProvider>
        <OfflineBanner />
      </ThemeProvider>,
    );
    expect(screen.getByTestId('offline-banner')).toBeTruthy();
  });

  it('the next successful real read clears the offline state (recovery)', async () => {
    networkStatusMonitor.reportFailure({ isNetworkError: true, code: 'NETWORK_ERROR' });
    expect(networkStatusMonitor.getSnapshot().state).toBe('offline');

    mockFetch.mockResolvedValue(jsonResponse(200, CATALOGUE));
    await reportsApi.getCatalogue();

    expect(networkStatusMonitor.getSnapshot().state).toBe('online');
  });

  it('a write that loses the network is sent exactly once (no duplicate action) and still marks offline', async () => {
    mockFetch.mockRejectedValue(new TypeError('Network request failed'));

    await expect(reportsApi.starFavourite('stock_pieces')).rejects.toMatchObject({
      code: 'NETWORK_ERROR',
    });

    expect(callsTo('/api/v1/reports/stock_pieces/favourite')).toBe(1);
    expect(networkStatusMonitor.getSnapshot().state).toBe('offline');
  });

  it('two identical concurrent reads in the same session and context share one request', async () => {
    mockFetch.mockResolvedValue(jsonResponse(200, CATALOGUE));

    const [a, b] = await Promise.all([reportsApi.getCatalogue(), reportsApi.getCatalogue()]);

    expect(callsTo('/api/v1/reports')).toBe(1);
    expect(a.data).toEqual(CATALOGUE);
    expect(b.data).toEqual(CATALOGUE);
  });

  it('a user cancel stays a cancel: not retried and never reported as offline', async () => {
    const controller = new AbortController();
    mockFetch.mockImplementation(
      (_url: string, init?: RequestInit) =>
        new Promise((_resolve, reject) => {
          init?.signal?.addEventListener('abort', () => {
            const err = new Error('Aborted');
            err.name = 'AbortError';
            reject(err);
          });
        }),
    );

    const pending = reportsApi.getCatalogue(controller.signal);
    controller.abort();

    await expect(pending).rejects.toMatchObject({ code: 'REQUEST_ABORTED' });
    expect(callsTo('/api/v1/reports')).toBeLessThanOrEqual(1);
    expect(networkStatusMonitor.getSnapshot().state).toBe('online');
  });

  it('logout aborts the previous user in-flight read so its late answer cannot land', async () => {
    let seenSignal: AbortSignal | undefined;
    mockFetch.mockImplementation((url: string, init?: RequestInit) => {
      if (String(url).endsWith('/api/v1/reports')) {
        seenSignal = init?.signal ?? undefined;
        return new Promise(() => {});
      }
      return Promise.resolve(jsonResponse(204, ''));
    });

    void reportsApi.getCatalogue().catch(() => undefined);
    await new Promise((r) => setTimeout(r, 0));
    expect(seenSignal?.aborted).toBe(false);

    await sessionManager.logout();

    expect(seenSignal?.aborted).toBe(true);
  });
});
