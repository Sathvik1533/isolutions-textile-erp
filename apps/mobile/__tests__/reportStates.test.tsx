/**
 * MOB-A2: the Reports tab tells the user the truth about its data.
 * Saved copy (stale), offline with nothing saved, authorization failure, and recovery.
 * Real request path: reportsApi -> fetch -> resilience layer -> session cache -> screen.
 */
import React from 'react';
import { act, cleanup, fireEvent, render, screen } from '@testing-library/react-native';

import { ReportGridView } from '../src/components/ReportGridView';
import ReportDetailScreen from '../app/reports/[id]';
import { ReportResultsHeaderSection } from '../src/components/ReportResultsView';
import { ReportGroupTreeView } from '../src/components/ReportGroupTreeView';
import { isReportText, isReportPayload } from '../src/reports/reportInput';
import { createInitialSearchState } from '../src/reports/searchState';
import ReportsTabScreen from '../app/(tabs)/reports';
import { AuthProvider } from '../src/auth/AuthContext';
import { ORG_SETUP_STORAGE_KEY, OrgSetupProvider } from '../src/auth/orgSetup';
import { SESSION_STORAGE_KEY, sessionManager } from '../src/auth/sessionManager';
import { sessionScopedCache } from '../src/cache/sessionScopedCache';
import { contextManager, OrgContextProvider } from '../src/context';
import { networkStatusMonitor } from '../src/network/resilientFetch';
import {
  DEFAULT_REPORT_CATALOGUE,
  STOCK_PIECES_MANIFEST,
  DEFAULT_GRID_FEATURES,
} from '../src/reports/fixtures';
import { setReportsTransportMode, reportsApi } from '../src/reports/reportsApi';
import { ThemeProvider } from '../src/theme/ThemeContext';
import { mockSecureStore, mockSecureStoreBacking, mockUseLocalSearchParams } from '../jest.setup';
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

async function renderTab(ui: React.ReactElement = <ReportsTabScreen />) {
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

/**
 * SCENARIO: A report reader opens a missing report or waits for a search/group result.
 * SYSTEM: Show pending, empty or recoverable error feedback, never a misleading blank.
 * PROVES: State feedback remains explicit at request boundaries, including invalid text.
 * WITHOUT: Readers could wait indefinitely or mistake a pending request for no results.
 */
describe('C3a report states', () => {
  it('C3a missing report ID shows an error and back action without requesting a report', async () => {
    mockUseLocalSearchParams.mockReturnValue({});
    serve(catalogueOk);
    await renderTab(<ReportDetailScreen />);
    expect(await screen.findByTestId('report-invalid-id', {}, SLOW)).toBeTruthy();
    expect(screen.getByRole('button', { name: 'Back to reports' })).toBeTruthy();
    expect(screen.queryByTestId('report-detail-skeleton')).toBeNull();
    expect(mockFetch.mock.calls.some(([url]) => String(url).includes('/manifest'))).toBe(false);
  });

  it('C3a pending search announces loading instead of search-required', async () => {
    await render(
      <ThemeProvider initialMode="light">
        <ReportResultsHeaderSection
          manifest={STOCK_PIECES_MANIFEST}
          searchState={{ ...createInitialSearchState(), isSearching: true }}
          outputNotice={null}
          onPressOutput={jest.fn()}
        />
      </ThemeProvider>,
    );
    expect(screen.getByTestId('report-search-loading')).toBeTruthy();
    expect(screen.queryByTestId('report-initial-state')).toBeNull();
  });

  it('C3a expanded empty group displays no records after loading completes', async () => {
    await render(
      <ThemeProvider initialMode="light">
        <ReportGroupTreeView
          manifest={STOCK_PIECES_MANIFEST}
          dimensions={['quality']}
          effectiveOrder={[]}
          effectiveVisibility={{}}
          groupResponse={{
            snapshot_id: 'synthetic-snapshot',
            dimensions: ['quality'],
            page: 1,
            pages: 1,
            page_size: 25,
            total_groups: 1,
            summary: [],
            groups: [
              {
                key: 'empty',
                values: { quality: 'Sample' },
                count: 0,
                summary: [],
                pieces: [],
                drill: false,
              },
            ],
          }}
          drillByGroupKey={{}}
          loadingGroup={false}
          loadingDrillKey={null}
          groupError={null}
          onToggleDimension={jest.fn()}
          onApplyGroup={jest.fn()}
          onDrillGroupPage={jest.fn()}
        />
      </ThemeProvider>,
    );
    await act(async () => {
      fireEvent.press(screen.getByTestId('group-node-empty'));
    });
    expect(screen.getByTestId('report-group-records-empty-empty')).toBeTruthy();
  });

  it('C3a catalogue loading resolves to empty and Retry recovers', async () => {
    let finish!: (response: Response) => void;
    serve(
      () =>
        new Promise<Response>((resolve) => {
          finish = resolve;
        }),
    );
    await renderTab();
    expect(await screen.findByTestId('reports-list-skeleton', {}, SLOW)).toBeTruthy();
    await act(async () => {
      finish(jsonResponse(200, { groups: [], favourites: [], recents: [] }));
    });
    expect(await screen.findByTestId('reports-empty-state', {}, SLOW)).toBeTruthy();
    serve(catalogueOk);
    await act(async () => {
      fireEvent.press(screen.getByText('Retry'));
    });
    expect(await screen.findByText(FIRST_GROUP, {}, SLOW)).toBeTruthy();
  });

  it.each([
    'Bad\nname',
    'Bad\rname',
    'Bad\tname',
    'Bad\u0000name',
    'Bad\u007fname',
    'Bad\u0085name',
    'Bad\u2028name',
    'https://',
    'https:///missing-host',
    'https://?query',
  ])('C3a rejects unsafe server report text %j', async (name) => {
    serve(() =>
      Promise.resolve(
        jsonResponse(200, {
          ...DEFAULT_REPORT_CATALOGUE,
          groups: [{ ...DEFAULT_REPORT_CATALOGUE.groups[0], name }],
        }),
      ),
    );
    await renderTab();
    expect(await screen.findByTestId('reports-error-state', {}, SLOW)).toBeTruthy();
    expect(screen.queryByText(name)).toBeNull();
  });

  it.each(['bad\nfilter', 'https://', 'https:///missing-host'])(
    'C3a rejects unsafe user filter %j before network',
    async (value) => {
      mockFetch.mockClear();
      await expect(
        reportsApi.search('stock_pieces', { filters: { quality: value }, search_seq: 1 }),
      ).rejects.toMatchObject({ code: 'INVALID_REPORT_INPUT' });
      expect(mockFetch).not.toHaveBeenCalled();
    },
  );
});

describe('C3a detail manifest lifecycle', () => {
  it('shows loading, safe error, then Retry recovers to search-required', async () => {
    mockUseLocalSearchParams.mockReturnValue({ id: STOCK_PIECES_MANIFEST.id });
    let finish!: (response: Response) => void;
    let manifest = () =>
      new Promise<Response>((resolve) => {
        finish = resolve;
      });
    mockFetch.mockImplementation(async (url: string) => {
      if (String(url).endsWith('/api/v1/context')) return jsonResponse(200, CONTEXT);
      if (String(url).endsWith('/manifest')) return manifest();
      if (String(url).endsWith('/options'))
        return jsonResponse(200, { values: [], truncated: false });
      return problem(404, 'NOT_FOUND');
    });
    await renderTab(<ReportDetailScreen />);
    expect(await screen.findByTestId('report-detail-skeleton', {}, SLOW)).toBeTruthy();
    await act(async () => {
      finish(problem(404, 'NOT_FOUND'));
    });
    expect(await screen.findByTestId('report-manifest-error', {}, SLOW)).toBeTruthy();
    expect(screen.queryByText('Error detail')).toBeNull();
    manifest = () => Promise.resolve(jsonResponse(200, STOCK_PIECES_MANIFEST));
    await act(async () => {
      fireEvent.press(screen.getByText('Retry'));
    });
    expect(await screen.findByTestId('report-initial-state', {}, SLOW)).toBeTruthy();
    expect(screen.queryByTestId('report-manifest-error')).toBeNull();
  });
});

describe('C3a input unit and edge cases', () => {
  it.each([
    null,
    undefined,
    1,
    {},
    [],
    'bad\u001btext',
    'bad\u2029text',
    'http:',
    'https:///',
    'https://.',
    'https://-/',
    'https://a..b/',
    'https://?x',
    'https://user:password@example.test',
  ])('rejects unsafe text or host %j', (value) => {
    expect(isReportText(value)).toBe(false);
  });
  it.each([
    '',
    ' ',
    'Synthetic label',
    'https://example.test/report?q=sample',
    'http://localhost:8080',
    'ગુજરાતી',
  ])('accepts valid text %j', (value) => {
    expect(isReportText(value)).toBe(true);
  });
  it('rejects nested control characters and cyclic payloads without throwing', () => {
    expect(isReportPayload({ nested: [{ label: 'bad\nlabel' }] })).toBe(false);
    const cycle: Record<string, unknown> = {};
    cycle.self = cycle;
    expect(isReportPayload(cycle)).toBe(false);
    expect(isReportPayload({ count: Number.NaN })).toBe(false);
    expect(isReportPayload({ count: 0, optional: null, rows: [] })).toBe(true);
  });
});

describe('C3a error text boundary', () => {
  it('C3a rejects a control character in a server support code', async () => {
    serve(() =>
      Promise.resolve(
        jsonResponse(403, {
          code: 'PERMISSION_DENIED',
          request_id: 'bad\ncode',
          retryable: false,
        }),
      ),
    );
    await renderTab();
    expect(await screen.findByTestId('reports-error-state', {}, SLOW)).toBeTruthy();
    expect(screen.queryByText('Support code: bad\ncode')).toBeNull();
  });
});

describe('C3a grid paging state', () => {
  it('C3a pending page announces loading and prevents duplicate pagination', async () => {
    const onPageChange = jest.fn();
    await render(
      <ThemeProvider initialMode="light">
        <ReportGridView
          manifest={STOCK_PIECES_MANIFEST}
          rows={[]}
          preferences={{
            saved: {},
            features: DEFAULT_GRID_FEATURES,
            effective: { order: [], widths: {}, visibility: {}, frozen: 0, page_size: 25 },
          }}
          currentId={null}
          page={1}
          pages={2}
          totalRows={26}
          paging={true}
          onSelectRow={jest.fn()}
          onPageChange={onPageChange}
        />
      </ThemeProvider>,
    );
    expect(screen.getByTestId('report-page-loading')).toBeTruthy();
    await act(async () => {
      fireEvent.press(screen.getByTestId('report-page-next'));
    });
    expect(onPageChange).not.toHaveBeenCalled();
  });
});
