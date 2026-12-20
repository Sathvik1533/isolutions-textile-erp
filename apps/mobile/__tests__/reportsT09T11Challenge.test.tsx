import fs from 'node:fs';
import path from 'node:path';
import React from 'react';
import { AccessibilityInfo, Appearance } from 'react-native';
import { act, cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react-native';

import ReportsTabScreen from '../app/(tabs)/reports';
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
  makeLargeGroupFixtureRows,
} from '../src/reports/fixtures';
import { mockReportsTransport, resetMockReportsState } from '../src/reports/mockReportsTransport';
import { reportsApi, setReportsTransportMode } from '../src/reports/reportsApi';
import { resetReportSearchSeqStore } from '../src/reports/searchState';
import { buildWorkspaceContextKey, reportTabsStore, resetReportTabsStore } from '../src/reports';
import type {
  ReportGridPreferencesResponse,
  ReportManifest,
  ReportResultRow,
  ReportSearchResponse,
  SnapshotDrillResponse,
  SnapshotGroupResponse,
  SnapshotPageResponse,
} from '../src/reports/types';
import { ThemeProvider } from '../src/theme/ThemeContext';
import {
  mockRouter,
  mockSecureStore,
  mockSecureStoreBacking,
  mockUseLocalSearchParams,
} from '../jest.setup';

const UUID_COMPANY_A = '11111111-1111-4111-8111-111111111111';
const UUID_COMPANY_B = '11111111-1111-4111-8111-222222222222';
const UUID_BRANCH_A = '22222222-2222-4222-8222-111111111111';
const UUID_FY_A = '44444444-4444-4444-8444-111111111111';

function toBase64Url(input: string): string {
  return Buffer.from(input, 'utf8')
    .toString('base64')
    .replace(/\+/g, '-')
    .replace(/\//g, '_')
    .replace(/=+$/g, '');
}

function makeFakeJwt(payload: Record<string, unknown>): string {
  const header = toBase64Url(JSON.stringify({ alg: 'HS256', typ: 'JWT' }));
  const body = toBase64Url(JSON.stringify(payload));
  return `${header}.${body}.sig`;
}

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

function noContentResponse(headers: Record<string, string> = {}): Response {
  const responseHeaders = new Headers({
    'Cache-Control': 'no-store',
    'X-Permission-Epoch': '1',
    ...headers,
  });
  return {
    ok: true,
    status: 204,
    headers: responseHeaders,
    json: async () => {
      throw new Error('204 No Content has no JSON body');
    },
    text: async () => '',
    clone() {
      return noContentResponse(headers);
    },
  } as unknown as Response;
}

function problemResponse(
  status: number,
  code: string,
  detail = 'Error detail',
  requestId = 'req-chal-t09',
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

function seedStoredSession(sid = 'sid-chal-t09') {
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

function makeDefaultPreferences(manifest: ReportManifest): ReportGridPreferencesResponse {
  const features = manifest.grid.features ?? {
    resize: true,
    reorder: true,
    hide_show: true,
    freeze: true,
    page_size: true,
  };
  return {
    saved: {},
    effective: {
      order: manifest.columns.map((c) => c.id),
      widths: Object.fromEntries(manifest.columns.map((c) => [c.id, c.width])),
      visibility: Object.fromEntries(manifest.columns.map((c) => [c.id, c.visible])),
      frozen: 0,
      page_size: manifest.grid.page_size,
    },
    features,
  };
}

function makeSearchPayload(overrides: Partial<ReportSearchResponse> = {}): ReportSearchResponse {
  return {
    snapshot_id: 'snap-chal-1',
    summary: [
      { id: 'pieces', label: 'Pieces', op: 'count', value: 5 },
      { id: 'total_m', label: 'Total meters', op: 'sum', column: 'meters', value: '534.25' },
      { id: 'avg_m', label: 'Average meters', op: 'avg', column: 'meters', value: '106.85' },
      { id: 'max_m', label: 'Longest', op: 'max', column: 'meters', value: '120.25' },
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

// These render full report screens and walk multi-step flows; shared CI runners need more than Jest's 5 s default.
jest.setTimeout(30000);

describe('Gate 2 Empirical Challenge: T09, T10, T11 boundaries, races & contract parity', () => {
  const mockFetch = jest.fn();
  let originalFetch: typeof fetch;
  let pendingResolvers: (() => void)[] = [];

  beforeEach(async () => {
    pendingResolvers = [];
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
    resetReportTabsStore();
    contextManager.resetContextState();
    await sessionManager.logout();
    mockFetch.mockReset();
    mockSecureStoreBacking.clear();
    jest.clearAllMocks();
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
    for (const resolve of pendingResolvers) {
      resolve();
    }
    pendingResolvers = [];
    await cleanup();
    setReportsTransportMode(null);
    resetMockReportsState();
    resetReportSearchSeqStore();
    resetReportTabsStore();
    contextManager.resetContextState();
    globalThis.fetch = originalFetch;
    jest.restoreAllMocks();
  });

  describe('1. T09 Mock Contract & UI Boundary Probes', () => {
    it('around fallback (next live -> prev live -> null) and page_size flip false -> true preserves saved page_size', async () => {
      setReportsTransportMode('mock');
      const rows6: ReportResultRow[] = Array.from({ length: 6 }, (_, i) => ({
        ...FIVE_PIECE_ROWS[i % FIVE_PIECE_ROWS.length],
        id: `P${String(i + 1).padStart(3, '0')}`,
        piece_no: `P${String(i + 1).padStart(3, '0')}`,
      }));
      mockReportsTransport.setRowsOverride(rows6);
      mockReportsTransport.setManifestOverride('stock_pieces', {
        ...STOCK_PIECES_MANIFEST,
        grid: {
          page_size: 25,
          page_sizes: [10, 25],
          default_sort: [{ column: 'piece_no', direction: 'asc' }],
          features: {
            resize: true,
            reorder: true,
            hide_show: true,
            freeze: true,
            page_size: true,
          },
        },
      });

      const savedPref = await reportsApi.patchPreferences('stock_pieces', { page_size: 10 });
      expect(savedPref.data.saved.page_size).toBe(10);
      expect(savedPref.data.effective.page_size).toBe(10);

      // Flip grid.features.page_size -> false: saved stays 10, effective becomes default 25, PATCH rejected with 400
      mockReportsTransport.setManifestOverride('stock_pieces', {
        ...STOCK_PIECES_MANIFEST,
        grid: {
          page_size: 25,
          page_sizes: [10, 25],
          default_sort: [{ column: 'piece_no', direction: 'asc' }],
          features: {
            resize: true,
            reorder: true,
            hide_show: true,
            freeze: true,
            page_size: false,
          },
        },
      });

      const whileOff = await reportsApi.getPreferences('stock_pieces');
      expect(whileOff.data.saved.page_size).toBe(10);
      expect(whileOff.data.effective.page_size).toBe(25);
      await expect(
        reportsApi.patchPreferences('stock_pieces', { page_size: null }),
      ).rejects.toMatchObject({ status: 400, code: 'VALIDATION_ERROR' });
      expect((await reportsApi.getPreferences('stock_pieces')).data.saved.page_size).toBe(10);

      const snap = await reportsApi.search('stock_pieces', {
        search_seq: 1,
        filters: { received: 'this_financial_year', quality: 'all' },
      });

      // Flip grid.features.page_size back false -> true: saved 10 becomes effective again
      mockReportsTransport.setManifestOverride('stock_pieces', {
        ...STOCK_PIECES_MANIFEST,
        grid: {
          page_size: 25,
          page_sizes: [10, 25],
          default_sort: [{ column: 'piece_no', direction: 'asc' }],
          features: {
            resize: true,
            reorder: true,
            hide_show: true,
            freeze: true,
            page_size: true,
          },
        },
      });
      const whileBackOn = await reportsApi.getPreferences('stock_pieces');
      expect(whileBackOn.data.effective.page_size).toBe(10);

      // Delete P005 & P006; around P005 falls back backward to P004 when no next live row exists
      mockReportsTransport.setRowsOverride(rows6.slice(0, 4));
      const fallbackPrev = await reportsApi.page(snap.data.snapshot_id, {
        page_size: 10,
        around: 'P005',
      });
      expect(fallbackPrev.data.current_id).toBe('P004');
      expect(fallbackPrev.data.page).toBe(1);

      // Delete P002..P004 too; around P003 falls back to P001
      mockReportsTransport.setRowsOverride([rows6[0]]);
      const fallbackFirst = await reportsApi.page(snap.data.snapshot_id, {
        page_size: 10,
        around: 'P003',
      });
      expect(fallbackFirst.data.current_id).toBe('P001');

      // Delete all live rows -> current_id: null, rows: []
      mockReportsTransport.setRowsOverride([]);
      const fallbackNone = await reportsApi.page(snap.data.snapshot_id, {
        page_size: 10,
        around: 'P003',
      });
      expect(fallbackNone.data.current_id).toBeNull();
      expect(fallbackNone.data.rows).toEqual([]);
      expect(fallbackNone.data.page).toBe(1);
    });

    it('clamps widths at 40 and 600 in UI & mock, disables pref-frozen-3 when order < 3 columns, and preserves saved on 400 atomic failure', async () => {
      setReportsTransportMode('mock');
      await reportsApi.patchPreferences('stock_pieces', { frozen: 2, widths: { piece_no: 40 } });
      await expect(
        reportsApi.patchPreferences('stock_pieces', { frozen: 1, widths: { piece_no: 39 } }),
      ).rejects.toMatchObject({ status: 400, code: 'VALIDATION_ERROR' });
      await expect(
        reportsApi.patchPreferences('stock_pieces', { frozen: 1, widths: { piece_no: 601 } }),
      ).rejects.toMatchObject({ status: 400, code: 'VALIDATION_ERROR' });
      const checkSaved = await reportsApi.getPreferences('stock_pieces');
      expect(checkSaved.data.saved.frozen).toBe(2);
      expect(checkSaved.data.saved.widths).toEqual({ piece_no: 40 });

      const maxRes = await reportsApi.patchPreferences('stock_pieces', {
        widths: { piece_no: 600, quality: 40 },
      });
      expect(maxRes.data.effective.widths.piece_no).toBe(600);
      expect(maxRes.data.effective.widths.quality).toBe(40);

      setReportsTransportMode('live');
      seedStoredOrg();
      seedStoredSession('sid-chal-clamp');

      const twoColManifest: ReportManifest = {
        ...STOCK_PIECES_MANIFEST,
        columns: [
          { id: 'piece_no', label: 'Piece', type: 'text', unit: null, visible: true, width: 50 },
          { id: 'meters', label: 'Meters', type: 'decimal', unit: 'm', visible: true, width: 590 },
        ],
      };
      const patchBodies: Record<string, unknown>[] = [];
      let prefs: ReportGridPreferencesResponse = {
        saved: { frozen: 3 },
        effective: {
          order: ['piece_no', 'meters'],
          widths: { piece_no: 50, meters: 590 },
          visibility: { piece_no: true, meters: true },
          frozen: 2,
          page_size: 25,
        },
        features: STOCK_PIECES_MANIFEST.grid.features!,
      };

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
          return jsonResponse(200, twoColManifest);
        }
        if (url.endsWith('/preferences')) {
          if (init?.method === 'PATCH') {
            const body = JSON.parse(String(init.body)) as Record<string, unknown>;
            patchBodies.push(body);
            if (body.widths) {
              prefs = {
                ...prefs,
                saved: { ...prefs.saved, widths: body.widths as Record<string, number> },
                effective: {
                  ...prefs.effective,
                  widths: body.widths as Record<string, number>,
                },
              };
            }
          }
          return jsonResponse(200, prefs);
        }
        if (url.endsWith('/options')) {
          return jsonResponse(200, { values: ['Cotton 60'], truncated: false });
        }
        return problemResponse(404, 'NOT_FOUND');
      });

      await renderWithAllProviders(<ReportDetailScreen />);
      await waitFor(() => {
        expect(screen.getByTestId('report-grid-prefs-toggle')).toBeTruthy();
      });
      await fireEvent.press(screen.getByTestId('report-grid-prefs-toggle'));
      await waitFor(() => {
        expect(screen.getByTestId('report-grid-prefs-panel')).toBeTruthy();
      });

      expect(screen.getByTestId('pref-frozen-3').props.accessibilityState?.disabled).toBe(true);
      expect(screen.getByTestId('pref-frozen-2').props.accessibilityState?.selected).toBe(true);

      await fireEvent.press(screen.getByTestId('pref-col-width-dec-piece_no'));
      await waitFor(() => {
        expect(patchBodies.some((p) => (p.widths as Record<string, number>)?.piece_no === 40)).toBe(
          true,
        );
      });
      expect(
        screen.getByTestId('pref-col-width-dec-piece_no').props.accessibilityState?.disabled,
      ).toBe(true);

      await fireEvent.press(screen.getByTestId('pref-col-width-inc-meters'));
      await waitFor(() => {
        expect(patchBodies.some((p) => (p.widths as Record<string, number>)?.meters === 600)).toBe(
          true,
        );
      });
      expect(
        screen.getByTestId('pref-col-width-inc-meters').props.accessibilityState?.disabled,
      ).toBe(true);
    });

    it('409 STALE_SNAPSHOT on /drill preserves saved preferences and clears stale rows', async () => {
      seedStoredOrg();
      seedStoredSession('sid-chal-stale');

      const largeRows = makeLargeGroupFixtureRows(25);
      const savedPrefs: ReportGridPreferencesResponse = {
        saved: { frozen: 1, widths: { piece_no: 180 } },
        effective: {
          order: STOCK_PIECES_MANIFEST.columns.map((c) => c.id),
          widths: {
            ...Object.fromEntries(STOCK_PIECES_MANIFEST.columns.map((c) => [c.id, c.width])),
            piece_no: 180,
          },
          visibility: Object.fromEntries(
            STOCK_PIECES_MANIFEST.columns.map((c) => [c.id, c.visible]),
          ),
          frozen: 1,
          page_size: 10,
        },
        features: STOCK_PIECES_MANIFEST.grid.features!,
      };

      let drillReturns409 = false;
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
        if (url.endsWith('/preferences')) {
          return jsonResponse(200, savedPrefs);
        }
        if (url.endsWith('/options')) {
          return jsonResponse(200, { values: ['Cotton 60'], truncated: false });
        }
        if (url.endsWith('/search')) {
          return jsonResponse(
            200,
            makeSearchPayload({
              total_rows: 25,
              page_size: 10,
              rows: largeRows.slice(0, 10),
            }),
          );
        }
        if (url.endsWith('/group')) {
          return jsonResponse(200, {
            snapshot_id: 'snap-chal-1',
            dimensions: ['lot'],
            page: 1,
            pages: 1,
            page_size: 10,
            total_groups: 1,
            summary: [{ id: 'pieces', label: 'Pieces', op: 'count', value: 25 }],
            groups: [
              {
                key: 'k-big',
                values: { lot: '007' },
                count: 25,
                summary: [{ id: 'pieces', label: 'Pieces', op: 'count', value: 25 }],
                pieces: null,
                drill: true,
              },
            ],
          } satisfies SnapshotGroupResponse);
        }
        if (url.endsWith('/drill')) {
          if (drillReturns409) {
            return problemResponse(
              409,
              'STALE_SNAPSHOT',
              'Expired on drill',
              'req-409-drill',
              false,
            );
          }
          return jsonResponse(200, {
            snapshot_id: 'snap-chal-1',
            group: { key: 'k-big', values: { lot: '007' }, count: 25 },
            page: 1,
            pages: 3,
            page_size: 10,
            rows: largeRows.slice(0, 10),
          } satisfies SnapshotDrillResponse);
        }
        return problemResponse(404, 'NOT_FOUND');
      });

      await renderWithAllProviders(<ReportDetailScreen />);
      await waitFor(() => {
        expect(screen.getByTestId('report-search-button')).toBeTruthy();
      });
      await fireEvent.press(screen.getByTestId('report-search-button'));
      await waitFor(() => {
        expect(screen.getByTestId('report-view-mode-group')).toBeTruthy();
      });
      await fireEvent.press(screen.getByTestId('report-view-mode-group'));
      await fireEvent.press(screen.getByTestId('group-dim-chip-lot'));
      await fireEvent.press(screen.getByTestId('group-apply-button'));
      await waitFor(() => {
        expect(screen.getByTestId('group-node-k-big')).toBeTruthy();
      });

      await fireEvent.press(screen.getByTestId('group-node-k-big'));
      await waitFor(() => {
        expect(screen.getByTestId('group-drill-next-k-big')).toBeTruthy();
      });

      drillReturns409 = true;
      await fireEvent.press(screen.getByTestId('group-drill-next-k-big'));
      await waitFor(() => {
        expect(screen.getByTestId('report-stale-snapshot-banner')).toBeTruthy();
      });
      expect(screen.queryByTestId('group-piece-row-k-big-P001')).toBeNull();
      expect(screen.queryByTestId('report-grid-view')).toBeNull();

      await fireEvent.press(screen.getByTestId('report-grid-prefs-toggle'));
      expect(screen.getByTestId('pref-frozen-1').props.accessibilityState?.selected).toBe(true);
      expect(screen.getByText('180')).toBeTruthy();
    });
  });

  describe('2. T10 Math, Identity, Empty Drill & Special-Char Base64url Probes', () => {
    it('computes exact centi-unit half-up rounding (including negatives, 0.00, leading zeros) and NEVER averages group averages', async () => {
      setReportsTransportMode('mock');
      const halfUpRows: ReportResultRow[] = [
        {
          id: 'R1',
          piece_no: 'R1',
          quality: 'Cotton 60',
          design: 'D1',
          colour: 'Red',
          lot: '001',
          meters: '0.01',
          received_on: '2025-06-01',
        },
        {
          id: 'R2',
          piece_no: 'R2',
          quality: 'Cotton 60',
          design: 'D1',
          colour: 'Red',
          lot: '001',
          meters: '0.02',
          received_on: '2025-06-01',
        },
        {
          id: 'R3',
          piece_no: 'R3',
          quality: 'Cotton 60',
          design: 'D1',
          colour: 'Red',
          lot: '002',
          meters: '0.01',
          received_on: '2025-06-01',
        },
      ];
      mockReportsTransport.setRowsOverride(halfUpRows);
      const s1 = await reportsApi.search('stock_pieces', {
        search_seq: 1,
        filters: { received: 'this_financial_year', quality: 'all' },
      });
      const g1 = await reportsApi.group(s1.data.snapshot_id, {
        dimensions: ['lot'],
        page_size: 25,
        page: 1,
      });
      const overallMap = Object.fromEntries(g1.data.summary.map((c) => [c.id, c.value]));
      expect(overallMap.total_m).toBe('0.04');
      expect(overallMap.avg_m).toBe('0.01');
      expect(Object.fromEntries(g1.data.groups[0].summary.map((c) => [c.id, c.value])).avg_m).toBe(
        '0.02',
      );
      expect(Object.fromEntries(g1.data.groups[1].summary.map((c) => [c.id, c.value])).avg_m).toBe(
        '0.01',
      );

      const negZeroRows: ReportResultRow[] = [
        {
          id: 'N1',
          piece_no: 'N1',
          quality: 'Cotton 60',
          design: 'D1',
          colour: 'Red',
          lot: '007',
          meters: '-0.01',
          received_on: '2025-06-01',
        },
        {
          id: 'N2',
          piece_no: 'N2',
          quality: 'Cotton 60',
          design: 'D1',
          colour: 'Red',
          lot: '007',
          meters: '-0.02',
          received_on: '2025-06-01',
        },
        {
          id: 'Z1',
          piece_no: 'Z1',
          quality: 'Cotton 60',
          design: 'D1',
          colour: 'Red',
          lot: '000',
          meters: '0.03',
          received_on: '2025-06-01',
        },
      ];
      mockReportsTransport.setRowsOverride(negZeroRows);
      const s2 = await reportsApi.search('stock_pieces', {
        search_seq: 2,
        filters: { received: 'this_financial_year', quality: 'all' },
      });
      const g2 = await reportsApi.group(s2.data.snapshot_id, {
        dimensions: ['lot'],
        page_size: 25,
        page: 1,
      });
      const overall2 = Object.fromEntries(g2.data.summary.map((c) => [c.id, c.value]));
      expect(overall2.total_m).toBe('0.00');
      expect(overall2.avg_m).toBe('0.00');
      expect(overall2.max_m).toBe('0.03');

      const lot007 = g2.data.groups.find((g) => g.values.lot === '007')!;
      const lot007Sum = Object.fromEntries(lot007.summary.map((c) => [c.id, c.value]));
      expect(lot007Sum.total_m).toBe('-0.03');
      expect(lot007Sum.avg_m).toBe('-0.02');
      expect(lot007Sum.max_m).toBe('-0.01');
      expect(lot007.pieces?.[0].lot).toBe('007');
    });

    it('round-trips non-ASCII & special characters in base64url group keys and handles 0-row drill gracefully', async () => {
      setReportsTransportMode('mock');
      const specialValues = ['कपड़ा', 'Ångström', 'A/B+C=D?&#"\\', '🧵'];
      const rows22: ReportResultRow[] = [
        ...Array.from({ length: 21 }, (_, idx) => ({
          id: `SP-${idx + 1}`,
          piece_no: `SP-${idx + 1}`,
          quality: 'कपड़ा',
          design: 'A/B+C=D?&#"\\',
          colour: '🧵',
          lot: 'Ångström',
          meters: '10.00',
          received_on: '2025-06-01',
        })),
        {
          id: 'SP-22',
          piece_no: 'SP-22',
          quality: specialValues[1],
          design: specialValues[2],
          colour: specialValues[3],
          lot: '007',
          meters: '12.50',
          received_on: '2025-06-01',
        },
      ];
      mockReportsTransport.setRowsOverride(rows22);

      const searchRes = await reportsApi.search('stock_pieces', {
        search_seq: 1,
        filters: { received: 'this_financial_year' },
      });
      const grouped = await reportsApi.group(searchRes.data.snapshot_id, {
        dimensions: ['quality', 'design', 'colour'],
        page_size: 25,
        page: 1,
      });

      const bigGroup = grouped.data.groups.find((g) => g.values.quality === 'कपड़ा')!;
      expect(bigGroup).toBeDefined();
      expect(bigGroup.drill).toBe(true);
      expect(bigGroup.key).toMatch(/^[A-Za-z0-9_-]+$/);
      expect(bigGroup.key).not.toContain('=');

      const drilled = await reportsApi.drill(searchRes.data.snapshot_id, {
        group_key: bigGroup.key,
        page_size: 10,
        page: 1,
      });
      expect(drilled.data.group.values).toEqual({
        quality: 'कपड़ा',
        design: 'A/B+C=D?&#"\\',
        colour: '🧵',
      });
      expect(drilled.data.group.count).toBe(21);
      expect(drilled.data.rows).toHaveLength(10);

      const g = globalThis as { TextEncoder?: unknown; TextDecoder?: unknown };
      const origEnc = g.TextEncoder;
      const origDec = g.TextDecoder;
      try {
        g.TextEncoder = undefined;
        g.TextDecoder = undefined;
        const drilledFallback = await reportsApi.drill(searchRes.data.snapshot_id, {
          group_key: bigGroup.key,
          page_size: 10,
          page: 2,
        });
        expect(drilledFallback.data.group.values.colour).toBe('🧵');
        expect(drilledFallback.data.rows).toHaveLength(10);
      } finally {
        g.TextEncoder = origEnc;
        g.TextDecoder = origDec;
      }

      mockReportsTransport.setRowsOverride([]);
      const zeroDrill = await reportsApi.drill(searchRes.data.snapshot_id, {
        group_key: bigGroup.key,
        page_size: 10,
        page: 1,
      });
      expect(zeroDrill.data.group.count).toBe(0);
      expect(zeroDrill.data.pages).toBe(1);
      expect(zeroDrill.data.rows).toEqual([]);
    });

    it('disables 4th group dimension chip in UI and renders 0-row POST /drill response without crashing', async () => {
      seedStoredOrg();
      seedStoredSession('sid-chal-drill-zero-ui');

      const largeRows = makeLargeGroupFixtureRows(25);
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
        if (url.endsWith('/preferences')) {
          return jsonResponse(200, makeDefaultPreferences(STOCK_PIECES_MANIFEST));
        }
        if (url.endsWith('/options')) {
          return jsonResponse(200, { values: ['Cotton 60'], truncated: false });
        }
        if (url.endsWith('/search')) {
          return jsonResponse(
            200,
            makeSearchPayload({ total_rows: 25, page_size: 10, rows: largeRows.slice(0, 10) }),
          );
        }
        if (url.endsWith('/group')) {
          return jsonResponse(200, {
            snapshot_id: 'snap-chal-1',
            dimensions: ['quality', 'design', 'colour'],
            page: 1,
            pages: 1,
            page_size: 10,
            total_groups: 1,
            summary: [{ id: 'pieces', label: 'Pieces', op: 'count', value: 25 }],
            groups: [
              {
                key: 'k-zero-live',
                values: { quality: 'Cotton 60', design: 'D101', colour: 'Red' },
                count: 25,
                summary: [{ id: 'pieces', label: 'Pieces', op: 'count', value: 25 }],
                pieces: null,
                drill: true,
              },
            ],
          } satisfies SnapshotGroupResponse);
        }
        if (url.endsWith('/drill')) {
          return jsonResponse(200, {
            snapshot_id: 'snap-chal-1',
            group: {
              key: 'k-zero-live',
              values: { quality: 'Cotton 60', design: 'D101', colour: 'Red' },
              count: 0,
            },
            page: 1,
            pages: 1,
            page_size: 10,
            rows: [],
          } satisfies SnapshotDrillResponse);
        }
        return problemResponse(404, 'NOT_FOUND');
      });

      await renderWithAllProviders(<ReportDetailScreen />);
      await waitFor(() => {
        expect(screen.getByTestId('report-search-button')).toBeTruthy();
      });
      await fireEvent.press(screen.getByTestId('report-search-button'));
      await waitFor(() => {
        expect(screen.getByTestId('report-view-mode-group')).toBeTruthy();
      });
      await fireEvent.press(screen.getByTestId('report-view-mode-group'));

      // Select 3 dimensions -> 4th dimension chip ('lot') must be disabled
      await fireEvent.press(screen.getByTestId('group-dim-chip-quality'));
      await fireEvent.press(screen.getByTestId('group-dim-chip-design'));
      await fireEvent.press(screen.getByTestId('group-dim-chip-colour'));
      expect(screen.getByTestId('group-dim-chip-lot').props.accessibilityState?.disabled).toBe(
        true,
      );

      await fireEvent.press(screen.getByTestId('group-apply-button'));
      await waitFor(() => {
        expect(screen.getByTestId('group-node-k-zero-live')).toBeTruthy();
      });
      await fireEvent.press(screen.getByTestId('group-node-k-zero-live'));
      await waitFor(() => {
        expect(screen.getByTestId('group-drill-page-k-zero-live')).toBeTruthy();
      });
      expect(screen.getByText(/Page 1 of 1/)).toBeTruthy();
      expect(
        screen.getByTestId('group-drill-prev-k-zero-live').props.accessibilityState?.disabled,
      ).toBe(true);
      expect(
        screen.getByTestId('group-drill-next-k-zero-live').props.accessibilityState?.disabled,
      ).toBe(true);
    });
  });

  describe('3. T11 Per-Context Restoration, 404 Isolation & POST /opened 404 Probes', () => {
    it('restores Context A tab & search state after switching to Context B, opening another tab, and switching back; logout wipes all', async () => {
      seedStoredOrg();
      seedStoredSession('sid-chal-ctx');

      let activeCompany = UUID_COMPANY_A;
      const ctxKeyA = buildWorkspaceContextKey('sid-chal-ctx', {
        company: UUID_COMPANY_A,
        branch: UUID_BRANCH_A,
        outlet: null,
        financial_year: UUID_FY_A,
      });
      const ctxKeyB = buildWorkspaceContextKey('sid-chal-ctx', {
        company: UUID_COMPANY_B,
        branch: UUID_BRANCH_A,
        outlet: null,
        financial_year: UUID_FY_A,
      });

      reportTabsStore.openTab(ctxKeyA, {
        id: 'stock_pieces',
        name: 'Stock pieces',
        group_id: 'stock',
      });

      mockFetch.mockImplementation(async (url: string) => {
        if (url.endsWith('/api/v1/context')) {
          return jsonResponse(200, {
            state: 'selected',
            company: activeCompany,
            branch: UUID_BRANCH_A,
            outlet: null,
            financial_year: UUID_FY_A,
          });
        }
        if (url.endsWith('/stock_pieces/manifest')) {
          return jsonResponse(200, STOCK_PIECES_MANIFEST);
        }
        if (url.endsWith('/dispatch_register/manifest')) {
          return jsonResponse(200, DISPATCH_REGISTER_MANIFEST);
        }
        if (url.endsWith('/preferences')) {
          return jsonResponse(200, makeDefaultPreferences(STOCK_PIECES_MANIFEST));
        }
        if (url.endsWith('/options')) {
          return jsonResponse(200, { values: ['Cotton 60'], truncated: false });
        }
        if (url.endsWith('/search')) {
          return jsonResponse(
            200,
            makeSearchPayload({
              rows: [{ ...FIVE_PIECE_ROWS[0], piece_no: 'CTX_A_PIECE_001' }],
              total_rows: 1,
            }),
          );
        }
        return problemResponse(404, 'NOT_FOUND');
      });

      await renderWithAllProviders(<ReportDetailScreen />);
      await waitFor(() => {
        expect(screen.getByTestId('report-search-button')).toBeTruthy();
      });
      await fireEvent.press(screen.getByTestId('report-search-button'));
      await waitFor(() => {
        expect(screen.getByText('CTX_A_PIECE_001')).toBeTruthy();
      });

      activeCompany = UUID_COMPANY_B;
      await act(async () => {
        await contextManager.loadInitialContext('sid-chal-ctx');
      });
      await waitFor(() => {
        expect(screen.getByTestId('report-initial-state')).toBeTruthy();
      });
      await act(async () => {
        reportTabsStore.openTab(ctxKeyB, {
          id: 'dispatch_register',
          name: 'Dispatch register',
          group_id: 'sales',
        });
      });
      expect(screen.getByTestId('open-tab-chip-dispatch_register')).toBeTruthy();
      expect(screen.queryByTestId('open-tab-chip-stock_pieces')).toBeNull();

      activeCompany = UUID_COMPANY_A;
      await act(async () => {
        await contextManager.loadInitialContext('sid-chal-ctx');
      });
      await waitFor(() => {
        expect(screen.getByText('CTX_A_PIECE_001')).toBeTruthy();
      });
      expect(screen.getByTestId('open-tab-chip-stock_pieces')).toBeTruthy();
      expect(screen.queryByTestId('open-tab-chip-dispatch_register')).toBeNull();

      await act(async () => {
        await sessionManager.logout();
      });
      expect(reportTabsStore.getWorkspace(ctxKeyA).tabs).toEqual([]);
      expect(reportTabsStore.getWorkspace(ctxKeyB).tabs).toEqual([]);
    });

    it('404 on /page, /group, /drill, and PATCH /preferences closes affected tab & clears its data without leaking into adjacent tabs', async () => {
      seedStoredOrg();
      seedStoredSession('sid-chal-404');

      const ctxKey = buildWorkspaceContextKey('sid-chal-404', {
        company: UUID_COMPANY_A,
        branch: UUID_BRANCH_A,
        outlet: null,
        financial_year: UUID_FY_A,
      });

      const endpointsTo404 = ['page', 'group', 'drill', 'preferences-patch'] as const;
      for (const failTarget of endpointsTo404) {
        await cleanup();
        resetReportTabsStore();
        reportTabsStore.openTab(ctxKey, {
          id: 'dispatch_register',
          name: 'Dispatch register',
          group_id: 'sales',
        });
        reportTabsStore.openTab(ctxKey, {
          id: 'stock_pieces',
          name: 'Stock pieces',
          group_id: 'stock',
        });

        const largeRows = makeLargeGroupFixtureRows(25);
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
          if (url.endsWith('/preferences')) {
            if (init?.method === 'PATCH' && failTarget === 'preferences-patch') {
              return problemResponse(404, 'NOT_FOUND', 'Revoked', 'req-404-pref', false);
            }
            return jsonResponse(200, makeDefaultPreferences(STOCK_PIECES_MANIFEST));
          }
          if (url.endsWith('/options')) {
            return jsonResponse(200, { values: ['Cotton 60'], truncated: false });
          }
          if (url.endsWith('/search')) {
            return jsonResponse(
              200,
              makeSearchPayload({
                total_rows: 25,
                page_size: 10,
                rows: largeRows.slice(0, 10),
              }),
            );
          }
          if (url.endsWith('/page')) {
            if (failTarget === 'page') {
              return problemResponse(404, 'NOT_FOUND', 'Deleted', 'req-404-page', false);
            }
            return problemResponse(404, 'NOT_FOUND');
          }
          if (url.endsWith('/group')) {
            if (failTarget === 'group') {
              return problemResponse(404, 'NOT_FOUND', 'Deleted', 'req-404-grp', false);
            }
            return jsonResponse(200, {
              snapshot_id: 'snap-chal-1',
              dimensions: ['lot'],
              page: 1,
              pages: 1,
              page_size: 10,
              total_groups: 1,
              summary: [{ id: 'pieces', label: 'Pieces', op: 'count', value: 25 }],
              groups: [
                {
                  key: 'k-big',
                  values: { lot: '007' },
                  count: 25,
                  summary: [{ id: 'pieces', label: 'Pieces', op: 'count', value: 25 }],
                  pieces: null,
                  drill: true,
                },
              ],
            } satisfies SnapshotGroupResponse);
          }
          if (url.endsWith('/drill')) {
            if (failTarget === 'drill') {
              return problemResponse(404, 'NOT_FOUND', 'Deleted', 'req-404-drill', false);
            }
          }
          return problemResponse(404, 'NOT_FOUND');
        });

        await renderWithAllProviders(<ReportDetailScreen />);
        await waitFor(() => {
          expect(screen.getByTestId('report-search-button')).toBeTruthy();
        });
        await fireEvent.press(screen.getByTestId('report-search-button'));
        await waitFor(() => {
          expect(screen.getByTestId('report-grid-view')).toBeTruthy();
        });

        if (failTarget === 'page') {
          await fireEvent.press(screen.getByTestId('report-page-next'));
        } else if (failTarget === 'preferences-patch') {
          await fireEvent.press(screen.getByTestId('report-grid-prefs-toggle'));
          await fireEvent.press(screen.getByTestId('pref-frozen-1'));
        } else {
          await fireEvent.press(screen.getByTestId('report-view-mode-group'));
          await fireEvent.press(screen.getByTestId('group-dim-chip-lot'));
          await fireEvent.press(screen.getByTestId('group-apply-button'));
          if (failTarget === 'drill') {
            await waitFor(() => {
              expect(screen.getByTestId('group-node-k-big')).toBeTruthy();
            });
            await fireEvent.press(screen.getByTestId('group-node-k-big'));
          }
        }

        await waitFor(() => {
          expect(reportTabsStore.getTab(ctxKey, 'stock_pieces')).toBeUndefined();
        });
        expect(screen.getByTestId('report-manifest-error')).toBeTruthy();
        const ws = reportTabsStore.getWorkspace(ctxKey);
        expect(ws.tabs.map((t) => t.reportId)).toEqual(['dispatch_register']);
        expect(ws.activeReportId).toBe('dispatch_register');
      }
    });

    it('POST /opened 404 on ReportsTabScreen closes the opened tab and refreshes catalogue', async () => {
      seedStoredOrg();
      seedStoredSession('sid-chal-opened-404');

      let catalogueCalls = 0;
      const ctxKey = buildWorkspaceContextKey('sid-chal-opened-404', {
        company: UUID_COMPANY_A,
        branch: UUID_BRANCH_A,
        outlet: null,
        financial_year: UUID_FY_A,
      });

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
        if (url.endsWith('/api/v1/reports')) {
          catalogueCalls += 1;
          return jsonResponse(200, {
            groups: [
              {
                id: 'stock',
                name: 'Stock',
                reports:
                  catalogueCalls === 1
                    ? [{ id: 'stock_pieces', name: 'Stock pieces', version: 1 }]
                    : [],
              },
              {
                id: 'sales',
                name: 'Sales',
                reports: [{ id: 'dispatch_register', name: 'Dispatch register', version: 1 }],
              },
            ],
            favourites: [],
            recents: [],
          });
        }
        if (url.endsWith('/stock_pieces/opened')) {
          return problemResponse(404, 'NOT_FOUND', 'Report retired', 'req-404-open', false);
        }
        return problemResponse(404, 'NOT_FOUND');
      });

      await renderWithAllProviders(<ReportsTabScreen />);
      await waitFor(() => {
        expect(screen.getByTestId('report-item-stock_pieces')).toBeTruthy();
      });

      await fireEvent.press(screen.getByTestId('report-item-stock_pieces'));
      await waitFor(() => {
        expect(catalogueCalls).toBe(2);
      });
      expect(reportTabsStore.getTab(ctxKey, 'stock_pieces')).toBeUndefined();
      expect(screen.queryByTestId('report-item-stock_pieces')).toBeNull();
    });
  });

  describe('4. Safety Coverage Verification for New Components', () => {
    it('verifies safety.test.ts scans src/components including ReportGridView, ReportGroupTreeView, and ReportOpenTabsBar', () => {
      const mobileRoot = path.resolve(__dirname, '..');
      const safetyTestSource = fs.readFileSync(
        path.join(mobileRoot, '__tests__', 'safety.test.ts'),
        'utf8',
      );
      expect(safetyTestSource).toContain("path.join(mobileRoot, 'src', 'components')");
      for (const rel of [
        'src/components/ReportGridView.tsx',
        'src/components/ReportGroupTreeView.tsx',
        'src/components/ReportOpenTabsBar.tsx',
      ]) {
        expect(fs.existsSync(path.join(mobileRoot, rel))).toBe(true);
      }
    });
  });

  describe('5. Reproducible Bugs Uncovered by Gate 2 Challenge', () => {
    it('BUG-T09-1: late /page response overwrites newer page_size /page response when two /page requests overlap', async () => {
      seedStoredOrg();
      seedStoredSession('sid-bug-page-race');

      const manifest: ReportManifest = {
        ...STOCK_PIECES_MANIFEST,
        grid: {
          page_size: 5,
          page_sizes: [5, 10, 25],
          default_sort: [{ column: 'piece_no', direction: 'asc' }],
          features: { resize: true, reorder: true, hide_show: true, freeze: true, page_size: true },
        },
      };
      const rows12: ReportResultRow[] = Array.from({ length: 12 }, (_, idx) => ({
        ...FIVE_PIECE_ROWS[idx % FIVE_PIECE_ROWS.length],
        id: `P${String(idx + 1).padStart(3, '0')}`,
        piece_no: `P${String(idx + 1).padStart(3, '0')}`,
      }));

      let prefs = makeDefaultPreferences(manifest);
      let resolveSlowPage!: (res: Response) => void;
      let pageCallNum = 0;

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
          return jsonResponse(200, manifest);
        }
        if (url.endsWith('/preferences')) {
          if (init?.method === 'PATCH') {
            const patch = JSON.parse(String(init.body)) as { page_size: number };
            prefs = {
              ...prefs,
              saved: { ...prefs.saved, page_size: patch.page_size },
              effective: { ...prefs.effective, page_size: patch.page_size },
            };
          }
          return jsonResponse(200, prefs);
        }
        if (url.endsWith('/options')) {
          return jsonResponse(200, { values: ['Cotton 60'], truncated: false });
        }
        if (url.endsWith('/search')) {
          return jsonResponse(
            200,
            makeSearchPayload({
              total_rows: 12,
              page_size: 5,
              rows: rows12.slice(0, 5),
            }),
          );
        }
        if (url.endsWith('/page')) {
          pageCallNum += 1;
          const body = JSON.parse(String(init?.body)) as { page_size: number; page?: number };
          if (pageCallNum === 1) {
            return new Promise<Response>((resolve) => {
              resolveSlowPage = resolve;
              pendingResolvers.push(() => resolve(problemResponse(404, 'NOT_FOUND')));
            });
          }
          return jsonResponse(200, {
            snapshot_id: 'snap-chal-1',
            page: 1,
            pages: 1,
            page_size: body.page_size,
            total_rows: 12,
            current_id: null,
            summary: makeSearchPayload().summary,
            rows: rows12,
          } satisfies SnapshotPageResponse);
        }
        return problemResponse(404, 'NOT_FOUND');
      });

      await renderWithAllProviders(<ReportDetailScreen />);
      await waitFor(() => {
        expect(screen.getByTestId('report-search-button')).toBeTruthy();
      });
      await fireEvent.press(screen.getByTestId('report-search-button'));
      await waitFor(() => {
        expect(screen.getByTestId('report-grid-view')).toBeTruthy();
      });

      await fireEvent.press(screen.getByTestId('report-grid-prefs-toggle'));
      // Trigger page_size 10 (PATCH resolves, prefsBusy returns to false while /page #1 stays in-flight)
      await fireEvent.press(screen.getByTestId('pref-page-size-10'));
      await waitFor(() => {
        expect(pageCallNum).toBe(1);
        expect(screen.getByTestId('pref-page-size-25').props.accessibilityState?.disabled).toBe(
          false,
        );
      });

      // Trigger page_size 25 (/page #2 resolves immediately with 12 rows, Page 1 of 1)
      await fireEvent.press(screen.getByTestId('pref-page-size-25'));
      await waitFor(() => {
        expect(screen.getByText(/Showing 12 of 12/)).toBeTruthy();
      });

      // Late resolution of /page #1 (page_size 10, Showing 10 of 12) MUST NOT overwrite newer Showing 12 of 12
      await act(async () => {
        resolveSlowPage(
          jsonResponse(200, {
            snapshot_id: 'snap-chal-1',
            page: 1,
            pages: 2,
            page_size: 10,
            total_rows: 12,
            current_id: null,
            summary: makeSearchPayload().summary,
            rows: rows12.slice(0, 10),
          } satisfies SnapshotPageResponse),
        );
        await Promise.resolve();
        await Promise.resolve();
      });

      expect(screen.getByText(/Showing 12 of 12/)).toBeTruthy();
      expect(screen.getByText(/Page 1 of 1/)).toBeTruthy();
    });

    it('BUG-T10-1: late /group response overwrites newer dimension selection when dimension changes while /group is in-flight', async () => {
      seedStoredOrg();
      seedStoredSession('sid-bug-group-race');

      let resolveSlowGroup!: (res: Response) => void;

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
        if (url.endsWith('/preferences')) {
          return jsonResponse(200, makeDefaultPreferences(STOCK_PIECES_MANIFEST));
        }
        if (url.endsWith('/options')) {
          return jsonResponse(200, { values: ['Cotton 60'], truncated: false });
        }
        if (url.endsWith('/search')) {
          return jsonResponse(200, makeSearchPayload());
        }
        if (url.endsWith('/group')) {
          return new Promise<Response>((resolve) => {
            resolveSlowGroup = resolve;
            pendingResolvers.push(() => resolve(problemResponse(404, 'NOT_FOUND')));
          });
        }
        return problemResponse(404, 'NOT_FOUND');
      });

      await renderWithAllProviders(<ReportDetailScreen />);
      await waitFor(() => {
        expect(screen.getByTestId('report-search-button')).toBeTruthy();
      });
      await fireEvent.press(screen.getByTestId('report-search-button'));
      await waitFor(() => {
        expect(screen.getByTestId('report-view-mode-group')).toBeTruthy();
      });
      await fireEvent.press(screen.getByTestId('report-view-mode-group'));

      await fireEvent.press(screen.getByTestId('group-dim-chip-lot'));
      await fireEvent.press(screen.getByTestId('group-apply-button'));

      await fireEvent.press(screen.getByTestId('group-dim-chip-quality'));

      await act(async () => {
        resolveSlowGroup(
          jsonResponse(200, {
            snapshot_id: 'snap-chal-1',
            dimensions: ['lot'],
            page: 1,
            pages: 1,
            page_size: 25,
            total_groups: 1,
            summary: makeSearchPayload().summary,
            groups: [
              {
                key: 'k-stale-lot',
                values: { lot: '007' },
                count: 2,
                summary: makeSearchPayload().summary,
                pieces: FIVE_PIECE_ROWS.slice(0, 2),
                drill: false,
              },
            ],
          } satisfies SnapshotGroupResponse),
        );
        await Promise.resolve();
        await Promise.resolve();
      });

      expect(screen.queryByTestId('group-node-k-stale-lot')).toBeNull();
    });

    it('BUG-T10-2: late /drill response populates drillByGroupKey after dimension change cleared groups', async () => {
      seedStoredOrg();
      seedStoredSession('sid-bug-drill-race');

      const largeRows = makeLargeGroupFixtureRows(25);
      const ctxKey = buildWorkspaceContextKey('sid-bug-drill-race', {
        company: UUID_COMPANY_A,
        branch: UUID_BRANCH_A,
        outlet: null,
        financial_year: UUID_FY_A,
      });
      reportTabsStore.openTab(ctxKey, {
        id: 'stock_pieces',
        name: 'Stock pieces',
        group_id: 'stock',
      });

      let resolveSlowDrill!: (res: Response) => void;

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
        if (url.endsWith('/preferences')) {
          return jsonResponse(200, makeDefaultPreferences(STOCK_PIECES_MANIFEST));
        }
        if (url.endsWith('/options')) {
          return jsonResponse(200, { values: ['Cotton 60'], truncated: false });
        }
        if (url.endsWith('/search')) {
          return jsonResponse(
            200,
            makeSearchPayload({
              total_rows: 25,
              page_size: 10,
              rows: largeRows.slice(0, 10),
            }),
          );
        }
        if (url.endsWith('/group')) {
          return jsonResponse(200, {
            snapshot_id: 'snap-chal-1',
            dimensions: ['lot'],
            page: 1,
            pages: 1,
            page_size: 10,
            total_groups: 1,
            summary: [{ id: 'pieces', label: 'Pieces', op: 'count', value: 25 }],
            groups: [
              {
                key: 'k-big',
                values: { lot: '007' },
                count: 25,
                summary: [{ id: 'pieces', label: 'Pieces', op: 'count', value: 25 }],
                pieces: null,
                drill: true,
              },
            ],
          } satisfies SnapshotGroupResponse);
        }
        if (url.endsWith('/drill')) {
          return new Promise<Response>((resolve) => {
            resolveSlowDrill = resolve;
            pendingResolvers.push(() => resolve(problemResponse(404, 'NOT_FOUND')));
          });
        }
        return problemResponse(404, 'NOT_FOUND');
      });

      await renderWithAllProviders(<ReportDetailScreen />);
      await waitFor(() => {
        expect(screen.getByTestId('report-search-button')).toBeTruthy();
      });
      await fireEvent.press(screen.getByTestId('report-search-button'));
      await waitFor(() => {
        expect(screen.getByTestId('report-view-mode-group')).toBeTruthy();
      });
      await fireEvent.press(screen.getByTestId('report-view-mode-group'));
      await fireEvent.press(screen.getByTestId('group-dim-chip-lot'));
      await fireEvent.press(screen.getByTestId('group-apply-button'));
      await waitFor(() => {
        expect(screen.getByTestId('group-node-k-big')).toBeTruthy();
      });

      await fireEvent.press(screen.getByTestId('group-node-k-big'));
      await fireEvent.press(screen.getByTestId('group-dim-chip-quality'));

      await act(async () => {
        resolveSlowDrill(
          jsonResponse(200, {
            snapshot_id: 'snap-chal-1',
            group: { key: 'k-big', values: { lot: '007' }, count: 25 },
            page: 1,
            pages: 3,
            page_size: 10,
            rows: largeRows.slice(0, 10),
          } satisfies SnapshotDrillResponse),
        );
        await Promise.resolve();
        await Promise.resolve();
      });

      expect(reportTabsStore.getTab(ctxKey, 'stock_pieces')?.drillByGroupKey).toBeUndefined();
    });

    it('BUG-T11-1: ReportsTabScreen pendingStarId single-string race unlocks report A star while PUT A is still in-flight when report B is tapped', async () => {
      seedStoredOrg();
      seedStoredSession('sid-bug-star-race');

      let starACount = 0;
      let resolveStarA!: (res: Response) => void;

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
        if (url.endsWith('/api/v1/reports')) {
          return jsonResponse(200, {
            groups: [
              {
                id: 'stock',
                name: 'Stock',
                reports: [{ id: 'stock_pieces', name: 'Stock pieces', version: 1 }],
              },
              {
                id: 'sales',
                name: 'Sales',
                reports: [{ id: 'dispatch_register', name: 'Dispatch register', version: 1 }],
              },
            ],
            favourites: [],
            recents: [],
          });
        }
        if (url.endsWith('/stock_pieces/favourite')) {
          starACount += 1;
          if (starACount === 1) {
            return new Promise<Response>((resolve) => {
              resolveStarA = resolve;
              pendingResolvers.push(() => resolve(noContentResponse()));
            });
          }
          return noContentResponse();
        }
        if (url.endsWith('/dispatch_register/favourite')) {
          return new Promise<Response>((resolve) => {
            pendingResolvers.push(() => resolve(noContentResponse()));
          });
        }
        return problemResponse(404, 'NOT_FOUND');
      });

      await renderWithAllProviders(<ReportsTabScreen />);
      await waitFor(() => {
        expect(screen.getByTestId('report-star-stock_pieces')).toBeTruthy();
      });

      await fireEvent.press(screen.getByTestId('report-star-stock_pieces'));
      await fireEvent.press(screen.getByTestId('report-star-dispatch_register'));

      expect(
        screen.getByTestId('report-star-stock_pieces').props.accessibilityState?.disabled,
      ).toBe(true);
      await fireEvent.press(screen.getByTestId('report-star-stock_pieces'));
      expect(starACount).toBe(1);

      await act(async () => {
        resolveStarA(noContentResponse());
        await Promise.resolve();
        await Promise.resolve();
      });
    });

    it('BUG-T11-2: 404 NOT_FOUND on POST /options closes tab in store without rendering report-manifest-error', async () => {
      seedStoredOrg();
      seedStoredSession('sid-bug-options-404');

      const ctxKey = buildWorkspaceContextKey('sid-bug-options-404', {
        company: UUID_COMPANY_A,
        branch: UUID_BRANCH_A,
        outlet: null,
        financial_year: UUID_FY_A,
      });
      reportTabsStore.openTab(ctxKey, {
        id: 'stock_pieces',
        name: 'Stock pieces',
        group_id: 'stock',
      });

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
        if (url.endsWith('/preferences')) {
          return jsonResponse(200, makeDefaultPreferences(STOCK_PIECES_MANIFEST));
        }
        if (url.endsWith('/options')) {
          return problemResponse(404, 'NOT_FOUND', 'Report deleted', 'req-404-opt', false);
        }
        return problemResponse(404, 'NOT_FOUND');
      });

      await renderWithAllProviders(<ReportDetailScreen />);
      await waitFor(() => {
        expect(reportTabsStore.getTab(ctxKey, 'stock_pieces')).toBeUndefined();
      });
      expect(screen.getByTestId('report-manifest-error')).toBeTruthy();
    });

    it('BUG-T09-2: 409 STALE_SNAPSHOT leaves export output buttons enabled instead of disabling them', async () => {
      seedStoredOrg();
      seedStoredSession('sid-bug-stale-outputs');

      const rows12: ReportResultRow[] = Array.from({ length: 12 }, (_, idx) => ({
        ...FIVE_PIECE_ROWS[idx % FIVE_PIECE_ROWS.length],
        id: `P${String(idx + 1).padStart(3, '0')}`,
        piece_no: `P${String(idx + 1).padStart(3, '0')}`,
      }));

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
          return jsonResponse(200, {
            ...STOCK_PIECES_MANIFEST,
            grid: { ...STOCK_PIECES_MANIFEST.grid, page_size: 5, page_sizes: [5, 10, 25] },
          });
        }
        if (url.endsWith('/preferences')) {
          return jsonResponse(
            200,
            makeDefaultPreferences({
              ...STOCK_PIECES_MANIFEST,
              grid: { ...STOCK_PIECES_MANIFEST.grid, page_size: 5, page_sizes: [5, 10, 25] },
            }),
          );
        }
        if (url.endsWith('/options')) {
          return jsonResponse(200, { values: ['Cotton 60'], truncated: false });
        }
        if (url.endsWith('/search')) {
          return jsonResponse(
            200,
            makeSearchPayload({
              total_rows: 12,
              page_size: 5,
              rows: rows12.slice(0, 5),
            }),
          );
        }
        if (url.endsWith('/page')) {
          return problemResponse(409, 'STALE_SNAPSHOT', 'Expired', 'req-409-out', false);
        }
        return problemResponse(404, 'NOT_FOUND');
      });

      await renderWithAllProviders(<ReportDetailScreen />);
      await waitFor(() => {
        expect(screen.getByTestId('report-search-button')).toBeTruthy();
      });
      await fireEvent.press(screen.getByTestId('report-search-button'));
      await waitFor(() => {
        expect(screen.getByTestId('report-page-next')).toBeTruthy();
      });

      await fireEvent.press(screen.getByTestId('report-page-next'));
      await waitFor(() => {
        expect(screen.getByTestId('report-stale-snapshot-banner')).toBeTruthy();
      });
      expect(screen.getByTestId('report-output-excel').props.accessibilityState?.disabled).toBe(
        true,
      );
    });
  });
});
