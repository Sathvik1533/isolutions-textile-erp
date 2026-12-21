/**
 * MOB-A2: the Reports tab tells the user the truth about its data.
 * Saved copy (stale), offline with nothing saved, authorization failure, and recovery.
 * Real request path: reportsApi -> fetch -> resilience layer -> session cache -> screen.
 */
import React from 'react';
import { act, cleanup, fireEvent, render, screen } from '@testing-library/react-native';

import ReportsTabScreen from '../app/(tabs)/reports';
import { AuthProvider } from '../src/auth/AuthContext';
import { ORG_SETUP_STORAGE_KEY, OrgSetupProvider } from '../src/auth/orgSetup';
import { SESSION_STORAGE_KEY, sessionManager } from '../src/auth/sessionManager';
import { sessionScopedCache } from '../src/cache/sessionScopedCache';
import { contextManager, OrgContextProvider } from '../src/context';
import { networkStatusMonitor } from '../src/network/resilientFetch';
import { DEFAULT_REPORT_CATALOGUE } from '../src/reports/fixtures';
import { setReportsTransportMode } from '../src/reports/reportsApi';
import { ThemeProvider } from '../src/theme/ThemeContext';
import { mockSecureStore, mockSecureStoreBacking } from '../jest.setup';
import { makeFakeJwt } from './auth.test';

jest.setTimeout(30_000);

const USER = '11111111-1111-4111-8111-111111111111';
const TENANT = '33333333-3333-4333-8333-333333333333';
const CONTEXT = {
  state: 'selected',
  company: '44444444-4444-4444-8444-444444444444',
  branch: '55555555-5555-4555-8555-555555555555',
  outlet: null,
  financial_year: '66666666-6666-4666-8666-666666666666',
};

function jsonResponse(status: number, body: unknown): Response {
  const headers = new Headers({
    'content-type': status >= 400 ? 'application/problem+json' : 'application/json',
    'Cache-Control': 'no-store',
    'X-Permission-Epoch': '7',
  });
  return {
    ok: status >= 200 && status < 300,
    status,
    headers,
    json: async () => body,
    text: async () => JSON.stringify(body),
    clone() {
      return jsonResponse(status, body);
    },
  } as unknown as Response;
}

const problem = (status: number, code: string) =>
  jsonResponse(status, {
    type: `https://api.isolutions.example/problems/${code.toLowerCase()}`,
    title: code,
    status,
    code,
    detail: 'Error detail',
    request_id: 'req-states-1',
    retryable: false,
  });

const mockFetch = jest.fn();
let originalFetch: typeof fetch;

/** Live server: the context call always works; the catalogue call is whatever `reports` returns. */
function serve(reports: () => Promise<Response>) {
  mockFetch.mockImplementation(async (url: string) => {
    if (String(url).endsWith('/api/v1/context')) return jsonResponse(200, CONTEXT);
    if (String(url).endsWith('/api/v1/reports')) return reports();
    return problem(404, 'NOT_FOUND');
  });
}

const catalogueOk = () => Promise.resolve(jsonResponse(200, DEFAULT_REPORT_CATALOGUE));
const networkDown = () => Promise.reject(new TypeError('Network request failed'));

function seedSignedInUser() {
  mockSecureStoreBacking.set(
    ORG_SETUP_STORAGE_KEY,
    JSON.stringify({ workspaceCode: 'site-a', displayName: 'Demo Org', source: 'mock' }),
  );
  mockSecureStoreBacking.set(
    SESSION_STORAGE_KEY,
    JSON.stringify({
      access: makeFakeJwt({ sid: 'sid-states', seq: 1, sub: USER, tid: TENANT, pep: 7 }),
      refresh: 'ref-states',
      sid: 'sid-states',
      expiresAt: Date.now() + 300_000,
      rotationPending: false,
    }),
  );
}

async function renderTab() {
  const result = await render(
    <ThemeProvider initialMode="light">
      <AuthProvider>
        <OrgSetupProvider>
          <OrgContextProvider>
            <ReportsTabScreen />
          </OrgContextProvider>
        </OrgSetupProvider>
      </AuthProvider>
    </ThemeProvider>,
  );
  await act(async () => {
    for (let i = 0; i < 4; i += 1) await Promise.resolve();
  });
  return result;
}

const SLOW = { timeout: 20_000 };
const FIRST_GROUP = DEFAULT_REPORT_CATALOGUE.groups[0].name;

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
  originalFetch = globalThis.fetch;
  globalThis.fetch = mockFetch as unknown as typeof fetch;
  setReportsTransportMode('live');
  contextManager.resetContextState();
  await sessionManager.logout();
  sessionScopedCache.purgeAll('session_ended');
  networkStatusMonitor.reset();
  seedSignedInUser();
});

afterEach(async () => {
  await cleanup();
  setReportsTransportMode(null);
  globalThis.fetch = originalFetch;
});

describe('MOB-A2 Reports tab: saved copy, offline, authorization, recovery', () => {
  it('fresh data shows the list and no saved-copy banner', async () => {
    serve(catalogueOk);
    await renderTab();
    expect(await screen.findByTestId('reports-list', {}, SLOW)).toBeTruthy();
    expect(screen.queryByTestId('reports-stale-banner')).toBeNull();
  });

  it('when the network is lost, the saved list is shown WITH a visible saved-copy warning', async () => {
    serve(catalogueOk);
    await renderTab();
    await screen.findByTestId('reports-list', {}, SLOW); // first load saves the catalogue
    await cleanup();

    serve(networkDown);
    await renderTab();
    expect(await screen.findByTestId('reports-stale-banner', {}, SLOW)).toBeTruthy();
    expect(screen.getByText(/You are offline/)).toBeTruthy();
    expect(screen.getByText(FIRST_GROUP)).toBeTruthy(); // the saved list itself is shown
    expect(networkStatusMonitor.getSnapshot().state).toBe('offline');
  });

  it('after an authorization failure (403) the saved list is never shown', async () => {
    serve(catalogueOk);
    await renderTab();
    await screen.findByTestId('reports-list', {}, SLOW);
    await cleanup();

    serve(() => Promise.resolve(problem(403, 'PERMISSION_DENIED')));
    await renderTab();
    expect(await screen.findByTestId('reports-error-state', {}, SLOW)).toBeTruthy();
    expect(screen.queryByText(FIRST_GROUP)).toBeNull(); // the saved list is NOT shown
    expect(screen.queryByTestId('reports-stale-banner')).toBeNull();
  });

  it('offline with nothing saved shows the error state, and Retry recovers to fresh data', async () => {
    serve(networkDown);
    await renderTab();
    expect(await screen.findByTestId('reports-error-state', {}, SLOW)).toBeTruthy();
    expect(screen.queryByTestId('reports-stale-banner')).toBeNull();

    serve(catalogueOk);
    await act(async () => {
      fireEvent.press(screen.getByText('Retry'));
    });
    expect(await screen.findByTestId('reports-list', {}, SLOW)).toBeTruthy();
    expect(screen.queryByTestId('reports-stale-banner')).toBeNull();
    expect(screen.queryByTestId('reports-error-state')).toBeNull();
  });
});
