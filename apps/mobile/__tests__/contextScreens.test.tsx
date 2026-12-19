import fs from 'node:fs';
import path from 'node:path';
import React from 'react';
import { AccessibilityInfo, Appearance, AppState, type AppStateStatus } from 'react-native';
import { act, cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react-native';

import LoginScreen from '../app/index';
import OrgSetupScreen from '../app/org-setup';
import ContextSelectionScreen from '../app/context';
import NoAccessScreen from '../app/no-access';
import TabsLayout from '../app/(tabs)/_layout';
import HomeTabScreen from '../app/(tabs)/index';
import MoreTabScreen from '../app/(tabs)/more';
import { AuthProvider } from '../src/auth/AuthContext';
import {
  ORG_SETUP_STORAGE_KEY,
  OrgSetupProvider,
  type OrganizationInfo,
} from '../src/auth/orgSetup';
import { SESSION_STORAGE_KEY, sessionManager } from '../src/auth/sessionManager';
import { contextManager, OrgContextProvider } from '../src/context';
import { ThemeProvider } from '../src/theme/ThemeContext';
import { mockRouter, mockSecureStore, mockSecureStoreBacking } from '../jest.setup';
import { scanSourceForSafetyViolations } from './safety.test';

const UUID_COMPANY_A = '11111111-1111-4111-8111-111111111111';
const UUID_BRANCH_A = '22222222-2222-4222-8222-111111111111';
const UUID_OUTLET_A = '33333333-3333-4333-8333-111111111111';
const UUID_FY_A = '44444444-4444-4444-8444-111111111111';

function makeFakeJwt(payload: Record<string, unknown>): string {
  const encode = (obj: Record<string, unknown>) =>
    Buffer.from(JSON.stringify(obj), 'utf8').toString('base64url');
  return `${encode({ alg: 'EdDSA', typ: 'at+jwt', kid: 'k1' })}.${encode(payload)}.fakesig`;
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

function problemResponse(status: number, code: string, requestId = 'req-screen-1'): Response {
  return jsonResponse(
    status,
    { code, status, request_id: requestId, retryable: status === 503 },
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

function seedStoredSession(sid = 'sid-screen-1') {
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

describe('T05.4 screens & integrations', () => {
  const mockFetch = jest.fn();
  let originalFetch: typeof fetch;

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
    jest.clearAllMocks();
    originalFetch = globalThis.fetch;
    globalThis.fetch = mockFetch as unknown as typeof fetch;
    contextManager.resetContextState();
    await sessionManager.logout();
    mockFetch.mockReset();
    mockSecureStoreBacking.clear();
    jest.clearAllMocks();
    jest.useFakeTimers();
    mockRouter.canGoBack.mockReturnValue(false);
    jest.spyOn(AccessibilityInfo, 'announceForAccessibility').mockImplementation(jest.fn());
    jest.spyOn(AccessibilityInfo, 'isReduceMotionEnabled').mockResolvedValue(false);
    jest
      .spyOn(AccessibilityInfo, 'addEventListener')
      .mockReturnValue({ remove: jest.fn() } as never);
    jest.spyOn(Appearance, 'getColorScheme').mockReturnValue('light');
  });

  afterEach(async () => {
    await cleanup();
    contextManager.resetContextState();
    globalThis.fetch = originalFetch;
    jest.runOnlyPendingTimers();
    jest.useRealTimers();
    jest.restoreAllMocks();
  });

  describe('OrgSetupScreen (app/org-setup.tsx)', () => {
    it('shows 200 ms delayed skeleton while loading stored organization', async () => {
      let resolveOrgRead!: (val: string | null) => void;
      mockSecureStore.getItemAsync.mockImplementation((key: string) => {
        if (key === ORG_SETUP_STORAGE_KEY) {
          return new Promise<string | null>((resolve) => {
            resolveOrgRead = resolve;
          });
        }
        return Promise.resolve(mockSecureStoreBacking.get(key) ?? null);
      });

      await renderWithAllProviders(<OrgSetupScreen />);
      expect(screen.queryByTestId('org-setup-skeleton')).toBeNull();

      await act(async () => {
        jest.advanceTimersByTime(250);
      });
      expect(screen.getByTestId('org-setup-skeleton')).toBeTruthy();

      await act(async () => {
        resolveOrgRead(null);
        await Promise.resolve();
        await Promise.resolve();
      });
      expect(screen.getByTestId('org-workspace-input')).toBeTruthy();
    });

    it('renders empty/initial form, shows generic error StateBanner on unknown code, and persists valid code', async () => {
      await renderWithAllProviders(<OrgSetupScreen />);

      expect(screen.getByTestId('org-workspace-input')).toBeTruthy();
      expect(screen.getByTestId('org-continue-button')).toBeTruthy();

      await fireEvent.changeText(screen.getByTestId('org-workspace-input'), 'wrong-mill');
      await act(async () => {
        await fireEvent.press(screen.getByTestId('org-continue-button'));
        await Promise.resolve();
      });

      expect(screen.getByTestId('org-setup-error-banner')).toBeTruthy();
      expect(mockRouter.replace).not.toHaveBeenCalled();

      await fireEvent.changeText(screen.getByTestId('org-workspace-input'), 'site-a');
      await act(async () => {
        await fireEvent.press(screen.getByTestId('org-continue-button'));
        await Promise.resolve();
        await Promise.resolve();
      });

      expect(mockSecureStoreBacking.has(ORG_SETUP_STORAGE_KEY)).toBe(true);
      expect(mockRouter.replace).toHaveBeenCalledWith('/');
    });

    it('authenticated org-change session cleanup: changing to a different workspace logs out and resets context', async () => {
      seedStoredOrg({
        workspaceCode: 'site-a',
        displayName: 'Surat & Textile Demo Org',
        source: 'mock',
      });
      seedStoredSession('sid-org-switch');

      mockFetch.mockImplementation(async (url: string) => {
        if (url.endsWith('/api/v1/context')) {
          return jsonResponse(200, {
            state: 'selected',
            company: UUID_COMPANY_A,
            branch: UUID_BRANCH_A,
            outlet: UUID_OUTLET_A,
            financial_year: UUID_FY_A,
          });
        }
        return jsonResponse(204, '');
      });

      await renderWithAllProviders(<OrgSetupScreen />);
      await waitFor(() => {
        expect(contextManager.getSnapshot().status).toBe('selected');
      });

      await fireEvent.changeText(screen.getByTestId('org-workspace-input'), 'site-b');
      await act(async () => {
        await fireEvent.press(screen.getByTestId('org-continue-button'));
        await Promise.resolve();
        await Promise.resolve();
        await Promise.resolve();
      });

      await waitFor(() => {
        expect(mockRouter.replace).toHaveBeenCalledWith('/');
      });
      expect(mockSecureStoreBacking.has(SESSION_STORAGE_KEY)).toBe(false);
      expect(contextManager.getSnapshot().selection).toBeNull();
      expect(contextManager.getSnapshot().status).toBe('idle');
      expect(mockSecureStoreBacking.get(ORG_SETUP_STORAGE_KEY)).toContain('site-b');
    });
  });

  describe('app/index.tsx gating & zero-tenant-UI invariant', () => {
    it('redirects unconfigured device to /org-setup', async () => {
      await renderWithAllProviders(<LoginScreen />);
      await waitFor(() => {
        expect(screen.getByTestId('redirect').props.accessibilityLabel).toBe('/org-setup');
      });
    });

    it('renders pure username+password Login when device is configured, with ZERO tenant UI', async () => {
      seedStoredOrg();
      await renderWithAllProviders(<LoginScreen />);

      await waitFor(() => {
        expect(screen.getByTestId('sign-in-button')).toBeTruthy();
      });
      expect(screen.queryByTestId('redirect')).toBeNull();
      expect(screen.queryByText(/site-a/i)).toBeNull();
      expect(screen.queryByText(/Surat & Textile Demo Org/i)).toBeNull();
      expect(screen.queryByText(/change organization|switch workspace|workspace code/i)).toBeNull();
    });
  });

  describe('ContextSelectionScreen (app/context.tsx)', () => {
    it('redirects unauthenticated users to /', async () => {
      seedStoredOrg();
      await renderWithAllProviders(<ContextSelectionScreen />);
      await waitFor(() => {
        expect(screen.getByTestId('redirect').props.accessibilityLabel).toBe('/');
      });
    });

    it('shows 200 ms delayed skeleton while context check is loading', async () => {
      seedStoredOrg();
      seedStoredSession('sid-ctx-skel');
      mockFetch.mockImplementationOnce(() => new Promise<Response>(() => undefined));

      await renderWithAllProviders(<ContextSelectionScreen />);
      expect(screen.queryByTestId('context-skeleton')).toBeNull();

      await act(async () => {
        jest.advanceTimersByTime(250);
      });
      expect(screen.getByTestId('context-skeleton')).toBeTruthy();
    });

    it('shows explicit empty state when state=ok and options=[] with level !== complete', async () => {
      seedStoredOrg();
      seedStoredSession('sid-ctx-empty');
      mockFetch.mockResolvedValueOnce(jsonResponse(200, { state: 'none' })).mockResolvedValueOnce(
        jsonResponse(200, {
          state: 'ok',
          level: 'company',
          selected: { company: null, branch: null, outlet: null, financial_year: null },
          auto_selected: [],
          skipped: [],
          options: [],
        }),
      );

      await renderWithAllProviders(<ContextSelectionScreen />);
      await waitFor(() => {
        expect(screen.getByTestId('context-empty-state')).toBeTruthy();
      });
    });

    it('renders 503 error StateBanner with Retry, 403 revoked notice, and 404 restart notice', async () => {
      seedStoredOrg();
      seedStoredSession('sid-ctx-errors');
      mockFetch
        .mockResolvedValueOnce(problemResponse(503, 'AUTH_UNAVAILABLE', 'req-503-screen'))
        .mockResolvedValueOnce(problemResponse(403, 'CONTEXT_REVOKED', 'req-403-screen'))
        .mockResolvedValueOnce(
          jsonResponse(200, {
            state: 'ok',
            level: 'branch',
            selected: { company: UUID_COMPANY_A, branch: null, outlet: null, financial_year: null },
            auto_selected: ['company'],
            skipped: [],
            options: [{ id: UUID_BRANCH_A, code: 'B01', name: 'Main Plant' }],
          }),
        )
        .mockResolvedValueOnce(problemResponse(404, 'NOT_FOUND', 'req-404-screen'))
        .mockResolvedValueOnce(
          jsonResponse(200, {
            state: 'ok',
            level: 'branch',
            selected: { company: UUID_COMPANY_A, branch: null, outlet: null, financial_year: null },
            auto_selected: ['company'],
            skipped: [],
            options: [{ id: UUID_BRANCH_A, code: 'B01', name: 'Main Plant' }],
          }),
        );

      await renderWithAllProviders(<ContextSelectionScreen />);
      await waitFor(() => {
        expect(screen.getByTestId('context-error-banner')).toBeTruthy();
      });

      await act(async () => {
        await fireEvent.press(screen.getByLabelText('Retry'));
        await Promise.resolve();
        await Promise.resolve();
      });

      await waitFor(() => {
        expect(screen.getByTestId('context-revoked-notice')).toBeTruthy();
        expect(screen.getByTestId('context-options-list')).toBeTruthy();
      });

      await act(async () => {
        await fireEvent.press(screen.getByTestId(`context-option-${UUID_BRANCH_A}`));
        await Promise.resolve();
        await Promise.resolve();
      });

      await waitFor(() => {
        expect(screen.getByTestId('context-restart-notice')).toBeTruthy();
      });
    });

    it('walks FlatList options, displays auto_selected/skipped summary, PUTs /api/v1/context, and navigates to /(tabs)', async () => {
      seedStoredOrg();
      seedStoredSession('sid-ctx-complete');
      mockFetch
        .mockResolvedValueOnce(jsonResponse(200, { state: 'none' }))
        .mockResolvedValueOnce(
          jsonResponse(200, {
            state: 'ok',
            level: 'financial_year',
            selected: {
              company: UUID_COMPANY_A,
              branch: UUID_BRANCH_A,
              outlet: null,
              financial_year: null,
            },
            auto_selected: ['company', 'branch'],
            skipped: ['outlet'],
            options: [
              { id: UUID_FY_A, label: '2025-26', start_date: '2025-04-01', end_date: '2026-03-31' },
            ],
          }),
        )
        .mockResolvedValueOnce(
          jsonResponse(200, {
            state: 'ok',
            level: 'complete',
            selected: {
              company: UUID_COMPANY_A,
              branch: UUID_BRANCH_A,
              outlet: null,
              financial_year: UUID_FY_A,
            },
            auto_selected: ['company', 'branch'],
            skipped: ['outlet'],
            options: [],
          }),
        )
        .mockResolvedValueOnce(
          jsonResponse(200, {
            state: 'selected',
            company: UUID_COMPANY_A,
            branch: UUID_BRANCH_A,
            outlet: null,
            financial_year: UUID_FY_A,
          }),
        );

      await renderWithAllProviders(<ContextSelectionScreen />);
      await waitFor(() => {
        expect(screen.getByTestId('context-options-list')).toBeTruthy();
      });
      expect(screen.getByText('2025-26')).toBeTruthy();
      expect(screen.getByTestId('context-summary')).toBeTruthy();

      await act(async () => {
        await fireEvent.press(screen.getByTestId(`context-option-${UUID_FY_A}`));
        await Promise.resolve();
        await Promise.resolve();
      });

      await waitFor(() => {
        expect(mockRouter.replace).toHaveBeenCalledWith('/(tabs)');
      });
    });
  });

  describe('NoAccessScreen (app/no-access.tsx)', () => {
    it('redirects unauthenticated users to /', async () => {
      seedStoredOrg();
      await renderWithAllProviders(<NoAccessScreen />);
      await waitFor(() => {
        expect(screen.getByTestId('redirect').props.accessibilityLabel).toBe('/');
      });
    });

    it('shows 200 ms skeleton while loading, empty "No company access" state with Logout, and error StateBanner with Retry', async () => {
      seedStoredOrg();
      seedStoredSession('sid-no-access-screen');

      let resolveCtx!: (res: Response) => void;
      mockFetch.mockImplementationOnce(
        () =>
          new Promise<Response>((resolve) => {
            resolveCtx = resolve;
          }),
      );

      await renderWithAllProviders(<NoAccessScreen />);
      expect(screen.queryByTestId('no-access-skeleton')).toBeNull();

      await act(async () => {
        jest.advanceTimersByTime(250);
      });
      expect(screen.getByTestId('no-access-skeleton')).toBeTruthy();

      await act(async () => {
        resolveCtx(problemResponse(503, 'AUTH_UNAVAILABLE', 'req-na-503'));
        await Promise.resolve();
        await Promise.resolve();
      });
      expect(screen.getByTestId('no-access-error-banner')).toBeTruthy();
      expect(screen.getByTestId('no-access-logout-button')).toBeTruthy();

      mockFetch.mockResolvedValueOnce(jsonResponse(200, { state: 'none' })).mockResolvedValueOnce(
        jsonResponse(200, {
          state: 'no_access',
          level: 'company',
          selected: { company: null, branch: null, outlet: null, financial_year: null },
          auto_selected: [],
          skipped: [],
          options: [],
        }),
      );

      await act(async () => {
        await fireEvent.press(screen.getByLabelText('Retry'));
        await Promise.resolve();
        await Promise.resolve();
      });

      await waitFor(() => {
        expect(screen.getByTestId('no-access-empty-state')).toBeTruthy();
      });
      expect(screen.getByText('No company access')).toBeTruthy();

      mockFetch.mockResolvedValueOnce(jsonResponse(204, ''));
      await act(async () => {
        await fireEvent.press(screen.getByTestId('no-access-logout-button'));
        await Promise.resolve();
        await Promise.resolve();
      });

      await waitFor(() => {
        expect(mockRouter.replace).toHaveBeenCalledWith('/');
      });
      expect(mockSecureStoreBacking.has(SESSION_STORAGE_KEY)).toBe(false);
    });

    it('D5: no-access empty state provides Retry that re-fetches context, shows 200 ms skeleton, and shows error banner on failure', async () => {
      seedStoredOrg();
      seedStoredSession('sid-no-access-d5-retry');

      mockFetch.mockResolvedValueOnce(jsonResponse(200, { state: 'none' })).mockResolvedValueOnce(
        jsonResponse(200, {
          state: 'no_access',
          level: 'company',
          selected: { company: null, branch: null, outlet: null, financial_year: null },
          auto_selected: [],
          skipped: [],
          options: [],
        }),
      );

      await renderWithAllProviders(<NoAccessScreen />);
      await waitFor(() => {
        expect(screen.getByTestId('no-access-empty-state')).toBeTruthy();
      });

      // Must expose a dedicated Retry button even in the no_access empty state.
      const retryButton = screen.getByTestId('no-access-retry-button');
      expect(retryButton).toBeTruthy();

      let resolveRetryCtx!: (res: Response) => void;
      mockFetch.mockImplementationOnce(
        () =>
          new Promise<Response>((resolve) => {
            resolveRetryCtx = resolve;
          }),
      );

      await act(async () => {
        await fireEvent.press(retryButton);
      });

      // Skeleton must wait 200 ms before appearing.
      expect(screen.queryByTestId('no-access-skeleton')).toBeNull();
      await act(async () => {
        jest.advanceTimersByTime(250);
      });
      expect(screen.getByTestId('no-access-skeleton')).toBeTruthy();

      // Failing retry shows the error banner.
      await act(async () => {
        resolveRetryCtx(problemResponse(503, 'AUTH_UNAVAILABLE', 'req-d5-retry-503'));
        await Promise.resolve();
        await Promise.resolve();
      });
      await waitFor(() => {
        expect(screen.getByTestId('no-access-error-banner')).toBeTruthy();
      });

      // Subsequent retry once access is granted navigates to /context.
      mockFetch.mockResolvedValueOnce(jsonResponse(200, { state: 'none' })).mockResolvedValueOnce(
        jsonResponse(200, {
          state: 'ok',
          level: 'company',
          selected: { company: null, branch: null, outlet: null, financial_year: null },
          auto_selected: [],
          skipped: [],
          options: [{ id: UUID_COMPANY_A, code: 'C01', name: 'Surat Mills' }],
        }),
      );

      await act(async () => {
        await fireEvent.press(screen.getByLabelText('Retry'));
        await Promise.resolve();
        await Promise.resolve();
      });
      await waitFor(() => {
        expect(screen.getByTestId('redirect').props.accessibilityLabel).toBe('/context');
      });
    });
  });

  describe('TabsLayout, ContextHeaderBar, HomeTabScreen, and MoreTabScreen', () => {
    it('TabsLayout routes needs_selection -> /context, no_access -> /no-access, error -> Retry banner', async () => {
      seedStoredOrg();
      seedStoredSession('sid-tabs-routing');

      mockFetch
        .mockResolvedValueOnce(problemResponse(503, 'AUTH_UNAVAILABLE', 'req-tabs-503'))
        .mockResolvedValueOnce(jsonResponse(200, { state: 'none' }))
        .mockResolvedValueOnce(
          jsonResponse(200, {
            state: 'ok',
            level: 'company',
            selected: { company: null, branch: null, outlet: null, financial_year: null },
            auto_selected: [],
            skipped: [],
            options: [{ id: UUID_COMPANY_A, code: 'C01', name: 'Surat Mills' }],
          }),
        );

      const first = await renderWithAllProviders(<TabsLayout />);
      await waitFor(() => {
        expect(screen.getByTestId('tabs-context-error-banner')).toBeTruthy();
      });

      await act(async () => {
        await fireEvent.press(screen.getByLabelText('Retry'));
        await Promise.resolve();
        await Promise.resolve();
      });
      await waitFor(() => {
        expect(screen.getByTestId('redirect').props.accessibilityLabel).toBe('/context');
      });
      await first.unmount();

      contextManager.resetContextState();
      mockFetch.mockResolvedValueOnce(jsonResponse(200, { state: 'none' })).mockResolvedValueOnce(
        jsonResponse(200, {
          state: 'no_access',
          level: 'company',
          selected: { company: null, branch: null, outlet: null, financial_year: null },
          auto_selected: [],
          skipped: [],
          options: [],
        }),
      );

      await renderWithAllProviders(<TabsLayout />);
      await waitFor(() => {
        expect(screen.getByTestId('redirect').props.accessibilityLabel).toBe('/no-access');
      });
    });

    it('TabsLayout renders ContextHeaderBar with non-UUID fallback on cold start and working Switch button', async () => {
      seedStoredOrg();
      seedStoredSession('sid-tabs-selected');

      mockFetch.mockImplementation(async (url: string, init?: RequestInit) => {
        if (url.endsWith('/api/v1/context') && init?.method === 'DELETE') {
          return jsonResponse(200, { state: 'none' });
        }
        if (url.endsWith('/api/v1/context')) {
          return jsonResponse(200, {
            state: 'selected',
            company: UUID_COMPANY_A,
            branch: UUID_BRANCH_A,
            outlet: UUID_OUTLET_A,
            financial_year: UUID_FY_A,
          });
        }
        if (url.includes('/api/v1/context/options')) {
          return jsonResponse(200, {
            state: 'ok',
            level: 'company',
            selected: { company: null, branch: null, outlet: null, financial_year: null },
            auto_selected: [],
            skipped: [],
            options: [{ id: UUID_COMPANY_A, code: 'C01', name: 'Surat Mills' }],
          });
        }
        return jsonResponse(404, { code: 'NOT_FOUND' });
      });

      await renderWithAllProviders(<TabsLayout />);
      await waitFor(() => {
        expect(screen.getByTestId('expo-tabs')).toBeTruthy();
        expect(screen.getByTestId('context-header-bar')).toBeTruthy();
      });

      const tree = JSON.stringify(screen.toJSON());
      expect(tree).not.toContain(UUID_COMPANY_A);
      expect(tree).not.toContain(UUID_BRANCH_A);
      expect(screen.getByTestId('context-switch-button')).toBeTruthy();

      await act(async () => {
        await fireEvent.press(screen.getByTestId('context-switch-button'));
        await Promise.resolve();
        await Promise.resolve();
      });

      await waitFor(() => {
        expect(screen.getByTestId('redirect').props.accessibilityLabel).toBe('/context');
      });
    });

    it('HomeTabScreen routes /api/v1/me via contextAwareFetch and resets context on 403 CONTEXT_REVOKED without flashing error banner', async () => {
      seedStoredOrg();
      seedStoredSession('sid-home-revoked');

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
        if (url.endsWith('/api/v1/me')) {
          return problemResponse(403, 'CONTEXT_REVOKED', 'req-me-revoked');
        }
        if (url.includes('/api/v1/context/options')) {
          return jsonResponse(200, {
            state: 'ok',
            level: 'company',
            selected: { company: null, branch: null, outlet: null, financial_year: null },
            auto_selected: [],
            skipped: [],
            options: [{ id: UUID_COMPANY_A, code: 'C01', name: 'Surat Mills' }],
          });
        }
        return jsonResponse(404, { code: 'NOT_FOUND' });
      });

      await renderWithAllProviders(<HomeTabScreen />);
      await waitFor(() => {
        expect(contextManager.getSnapshot().status).toBe('needs_selection');
        expect(contextManager.getSnapshot().revokedNotice).toBe(true);
      });
      expect(screen.queryByTestId('home-error-state')).toBeNull();
    });

    it('MoreTabScreen shows Organization & Context card with Change organization and Switch company context actions', async () => {
      seedStoredOrg();
      seedStoredSession('sid-more-ctx');

      mockFetch.mockImplementation(async (url: string, init?: RequestInit) => {
        if (url.endsWith('/api/v1/context') && init?.method === 'DELETE') {
          return jsonResponse(200, { state: 'none' });
        }
        if (url.endsWith('/api/v1/context')) {
          return jsonResponse(200, {
            state: 'selected',
            company: UUID_COMPANY_A,
            branch: UUID_BRANCH_A,
            outlet: null,
            financial_year: UUID_FY_A,
          });
        }
        if (url.includes('/api/v1/context/options')) {
          return jsonResponse(200, {
            state: 'ok',
            level: 'company',
            selected: { company: null, branch: null, outlet: null, financial_year: null },
            auto_selected: [],
            skipped: [],
            options: [{ id: UUID_COMPANY_A, code: 'C01', name: 'Surat Mills' }],
          });
        }
        return jsonResponse(404, { code: 'NOT_FOUND' });
      });

      await renderWithAllProviders(<MoreTabScreen />);
      await waitFor(() => {
        expect(screen.getByTestId('more-org-context-card')).toBeTruthy();
      });

      expect(screen.getByText(/Surat & Textile Demo Org/)).toBeTruthy();
      await fireEvent.press(screen.getByTestId('more-change-org-button'));
      expect(mockRouter.push).toHaveBeenCalledWith('/org-setup');

      await act(async () => {
        await fireEvent.press(screen.getByTestId('more-switch-context-button'));
        await Promise.resolve();
        await Promise.resolve();
      });
      expect(contextManager.getSnapshot().status).toBe('needs_selection');
    });
  });

  describe('T05.4 static hygiene, platform.ts, and Reanimated constraints', () => {
    const mobileRoot = path.resolve(__dirname, '..');
    const platformRequiredFiles = [
      'app/org-setup.tsx',
      'app/context.tsx',
      'app/no-access.tsx',
      'src/components/ContextHeaderBar.tsx',
    ];
    const newUiFiles = [...platformRequiredFiles, 'src/components/SkeletonGate.tsx'];

    it('enforces platform.ts usage, zero hardcoded styles/network calls/AsyncStorage, and Reanimated transform/opacity + reduceMotion', () => {
      for (const relPath of newUiFiles) {
        const fullPath = path.join(mobileRoot, relPath);
        expect(fs.existsSync(fullPath)).toBe(true);
        const source = fs.readFileSync(fullPath, 'utf8');

        expect(scanSourceForSafetyViolations(source, relPath)).toEqual([]);
        expect(source).not.toMatch(/\bAsyncStorage\b/);
        if (platformRequiredFiles.includes(relPath)) {
          expect(source).toMatch(/\bgetPlatformAdapter\b/);
        }

        if (source.includes('react-native-reanimated')) {
          expect(source).toMatch(/\breduceMotion\b/);
          expect(source).not.toMatch(
            /useAnimatedStyle\s*\([\s\S]*?\b(width|height|top|left|right|bottom|backgroundColor|padding|margin)\s*:/,
          );
        }
      }

      const pkg = JSON.parse(fs.readFileSync(path.join(mobileRoot, 'package.json'), 'utf8')) as {
        dependencies: Record<string, string>;
      };
      expect(Object.keys(pkg.dependencies).sort()).toEqual([
        '@isolutions/design-tokens',
        'expo',
        'expo-constants',
        'expo-haptics',
        'expo-linking',
        'expo-router',
        'expo-secure-store',
        'expo-status-bar',
        'lucide-react-native',
        'react',
        'react-native',
        'react-native-reanimated',
        'react-native-safe-area-context',
        'react-native-screens',
        'react-native-svg',
        'react-native-worklets',
      ]);
    });
  });

  describe('D6: Home Refresh and foreground AppState re-check GET /api/v1/context', () => {
    it('revoked on Home Refresh: calls GET /api/v1/context, clears selection, sets revokedNotice, and restarts options({})', async () => {
      seedStoredOrg();
      seedStoredSession('sid-d6-refresh-revoked');

      let contextCalls = 0;
      mockFetch.mockImplementation(async (url: string) => {
        if (url.endsWith('/api/v1/context')) {
          contextCalls += 1;
          if (contextCalls === 1) {
            return jsonResponse(200, {
              state: 'selected',
              company: UUID_COMPANY_A,
              branch: UUID_BRANCH_A,
              outlet: UUID_OUTLET_A,
              financial_year: UUID_FY_A,
            });
          }
          return problemResponse(403, 'CONTEXT_REVOKED', 'req-d6-refresh-revoked');
        }
        if (url.includes('/api/v1/context/options')) {
          return jsonResponse(200, {
            state: 'ok',
            level: 'company',
            selected: { company: null, branch: null, outlet: null, financial_year: null },
            auto_selected: [],
            skipped: [],
            options: [{ id: UUID_COMPANY_A, code: 'C01', name: 'Surat Mills' }],
          });
        }
        if (url.endsWith('/api/v1/me')) {
          return jsonResponse(200, {
            user_id: 'u1',
            tenant_id: 't1',
            display_name: 'Synthetic Admin',
            permission_epoch: 1,
          });
        }
        return jsonResponse(404, { code: 'NOT_FOUND' });
      });

      await renderWithAllProviders(<HomeTabScreen />);
      await waitFor(() => {
        expect(screen.getByTestId('home-refresh-button')).toBeTruthy();
      });
      expect(contextCalls).toBe(1);

      await act(async () => {
        await fireEvent.press(screen.getByTestId('home-refresh-button'));
        await Promise.resolve();
        await Promise.resolve();
      });

      await waitFor(() => {
        expect(contextCalls).toBe(2);
        expect(contextManager.getSnapshot().revokedNotice).toBe(true);
        expect(contextManager.getSnapshot().selection).toBeNull();
        expect(contextManager.getSnapshot().status).toBe('needs_selection');
      });
    });

    it('revoked on foreground: AppState background -> active re-checks GET /api/v1/context and restarts with revokedNotice', async () => {
      seedStoredOrg();
      seedStoredSession('sid-d6-fg-revoked');

      let appStateListener: ((state: AppStateStatus) => void) | null = null;
      const addSpy = jest
        .spyOn(AppState, 'addEventListener')
        .mockImplementation((type, listener) => {
          if (type === 'change') {
            appStateListener = listener as (state: AppStateStatus) => void;
          }
          return { remove: jest.fn() };
        });

      let contextCalls = 0;
      mockFetch.mockImplementation(async (url: string) => {
        if (url.endsWith('/api/v1/context')) {
          contextCalls += 1;
          if (contextCalls === 1) {
            return jsonResponse(200, {
              state: 'selected',
              company: UUID_COMPANY_A,
              branch: UUID_BRANCH_A,
              outlet: UUID_OUTLET_A,
              financial_year: UUID_FY_A,
            });
          }
          return problemResponse(403, 'CONTEXT_REVOKED', 'req-d6-fg-revoked');
        }
        if (url.includes('/api/v1/context/options')) {
          return jsonResponse(200, {
            state: 'ok',
            level: 'company',
            selected: { company: null, branch: null, outlet: null, financial_year: null },
            auto_selected: [],
            skipped: [],
            options: [{ id: UUID_COMPANY_A, code: 'C01', name: 'Surat Mills' }],
          });
        }
        if (url.endsWith('/api/v1/me')) {
          return jsonResponse(200, {
            user_id: 'u1',
            tenant_id: 't1',
            display_name: 'Synthetic Admin',
            permission_epoch: 1,
          });
        }
        return jsonResponse(404, { code: 'NOT_FOUND' });
      });

      try {
        await renderWithAllProviders(<HomeTabScreen />);
        await waitFor(() => {
          expect(contextManager.getSnapshot().status).toBe('selected');
        });
        expect(contextCalls).toBe(1);
        expect(appStateListener).not.toBeNull();

        await act(async () => {
          appStateListener?.('background');
          appStateListener?.('active');
          await Promise.resolve();
          await Promise.resolve();
        });

        await waitFor(() => {
          expect(contextCalls).toBe(2);
          expect(contextManager.getSnapshot().revokedNotice).toBe(true);
          expect(contextManager.getSnapshot().selection).toBeNull();
          expect(contextManager.getSnapshot().status).toBe('needs_selection');
        });
      } finally {
        addSpy.mockRestore();
      }
    });

    it('503 on Home Refresh context re-check surfaces the retry banner', async () => {
      seedStoredOrg();
      seedStoredSession('sid-d6-refresh-503');

      let contextCalls = 0;
      mockFetch.mockImplementation(async (url: string) => {
        if (url.endsWith('/api/v1/context')) {
          contextCalls += 1;
          if (contextCalls === 1) {
            return jsonResponse(200, {
              state: 'selected',
              company: UUID_COMPANY_A,
              branch: UUID_BRANCH_A,
              outlet: UUID_OUTLET_A,
              financial_year: UUID_FY_A,
            });
          }
          return problemResponse(503, 'AUTH_UNAVAILABLE', 'req-d6-503');
        }
        if (url.endsWith('/api/v1/me')) {
          return jsonResponse(200, {
            user_id: 'u1',
            tenant_id: 't1',
            display_name: 'Synthetic Admin',
            permission_epoch: 1,
          });
        }
        return jsonResponse(404, { code: 'NOT_FOUND' });
      });

      await renderWithAllProviders(<HomeTabScreen />);
      await waitFor(() => {
        expect(screen.getByTestId('home-refresh-button')).toBeTruthy();
      });

      await act(async () => {
        await fireEvent.press(screen.getByTestId('home-refresh-button'));
        await Promise.resolve();
        await Promise.resolve();
      });

      await waitFor(() => {
        expect(contextCalls).toBe(2);
        expect(contextManager.getSnapshot().status).toBe('error');
        expect(contextManager.getSnapshot().error?.retryable).toBe(true);
      });
    });

    it('401 on Home Refresh context re-check ends the session and resets context', async () => {
      seedStoredOrg();
      seedStoredSession('sid-d6-refresh-401');

      let contextCalls = 0;
      mockFetch.mockImplementation(async (url: string) => {
        if (url.endsWith('/api/v1/context')) {
          contextCalls += 1;
          if (contextCalls === 1) {
            return jsonResponse(200, {
              state: 'selected',
              company: UUID_COMPANY_A,
              branch: UUID_BRANCH_A,
              outlet: UUID_OUTLET_A,
              financial_year: UUID_FY_A,
            });
          }
          return problemResponse(401, 'AUTH_SESSION_ENDED', 'req-d6-401');
        }
        if (url.endsWith('/api/v1/me')) {
          return jsonResponse(200, {
            user_id: 'u1',
            tenant_id: 't1',
            display_name: 'Synthetic Admin',
            permission_epoch: 1,
          });
        }
        return jsonResponse(404, { code: 'NOT_FOUND' });
      });

      await renderWithAllProviders(<HomeTabScreen />);
      await waitFor(() => {
        expect(screen.getByTestId('home-refresh-button')).toBeTruthy();
      });

      await act(async () => {
        await fireEvent.press(screen.getByTestId('home-refresh-button'));
        await Promise.resolve();
        await Promise.resolve();
      });

      await waitFor(() => {
        expect(contextCalls).toBe(2);
        expect(contextManager.getSnapshot().selection).toBeNull();
        expect(mockSecureStoreBacking.has(SESSION_STORAGE_KEY)).toBe(false);
      });
    });
  });

  describe('T05.4 empirical regression edge cases', () => {
    it('rapid double-tap on org-continue-button submits once while in flight', async () => {
      let resolveWrite!: () => void;
      mockSecureStore.setItemAsync.mockImplementation(
        () =>
          new Promise<void>((resolve) => {
            resolveWrite = resolve;
          }),
      );

      await renderWithAllProviders(<OrgSetupScreen />);
      await fireEvent.changeText(screen.getByTestId('org-workspace-input'), 'site-a');

      const btn = screen.getByTestId('org-continue-button');
      await fireEvent.press(btn);
      await fireEvent.press(btn);
      await fireEvent(screen.getByTestId('org-workspace-input'), 'submitEditing');
      await act(async () => {
        await Promise.resolve();
        await Promise.resolve();
      });

      expect(mockSecureStore.setItemAsync).toHaveBeenCalledTimes(1);

      await act(async () => {
        resolveWrite();
        await Promise.resolve();
        await Promise.resolve();
      });
      expect(mockRouter.replace).toHaveBeenCalledWith('/');
    });

    it('changing workspace code in /org-setup to the same code while authenticated preserves session', async () => {
      seedStoredOrg({
        workspaceCode: 'site-a',
        displayName: 'Surat & Textile Demo Org',
        source: 'mock',
      });
      seedStoredSession('sid-same-org');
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
        return jsonResponse(404, { code: 'NOT_FOUND' });
      });
      mockRouter.canGoBack.mockReturnValue(true);

      await renderWithAllProviders(<OrgSetupScreen />);
      await waitFor(() => {
        expect(contextManager.getSnapshot().status).toBe('selected');
      });

      await fireEvent.changeText(screen.getByTestId('org-workspace-input'), '  site-a  ');
      await fireEvent.press(screen.getByTestId('org-continue-button'));
      await act(async () => {
        await Promise.resolve();
        await Promise.resolve();
      });

      expect(mockRouter.back).toHaveBeenCalledTimes(1);
      expect(mockRouter.replace).not.toHaveBeenCalled();
      expect(mockSecureStoreBacking.has(SESSION_STORAGE_KEY)).toBe(true);
      expect(contextManager.getSnapshot().status).toBe('selected');
    });

    it('direct navigation to /context or /no-access shows skeleton while auth is loading and redirects once unauthenticated', async () => {
      let resolveSession!: (val: string | null) => void;
      mockSecureStore.getItemAsync.mockImplementation((key: string) => {
        if (key === SESSION_STORAGE_KEY) {
          return new Promise<string | null>((resolve) => {
            resolveSession = resolve;
          });
        }
        return Promise.resolve(mockSecureStoreBacking.get(key) ?? null);
      });

      const ctxTree = await renderWithAllProviders(<ContextSelectionScreen />);
      expect(screen.queryByTestId('redirect')).toBeNull();
      await act(async () => {
        jest.advanceTimersByTime(250);
      });
      expect(screen.getByTestId('context-skeleton')).toBeTruthy();

      await act(async () => {
        resolveSession(null);
        await Promise.resolve();
        await Promise.resolve();
      });
      await waitFor(() => {
        expect(screen.getByTestId('redirect').props.accessibilityLabel).toBe('/');
      });
      await ctxTree.unmount();

      mockSecureStore.getItemAsync.mockImplementation((key: string) => {
        if (key === SESSION_STORAGE_KEY) {
          return new Promise<string | null>((resolve) => {
            resolveSession = resolve;
          });
        }
        return Promise.resolve(mockSecureStoreBacking.get(key) ?? null);
      });

      await renderWithAllProviders(<NoAccessScreen />);
      expect(screen.queryByTestId('redirect')).toBeNull();
      await act(async () => {
        jest.advanceTimersByTime(250);
      });
      expect(screen.getByTestId('no-access-skeleton')).toBeTruthy();

      await act(async () => {
        resolveSession(null);
        await Promise.resolve();
        await Promise.resolve();
      });
      await waitFor(() => {
        expect(screen.getByTestId('redirect').props.accessibilityLabel).toBe('/');
      });
    });

    it('rapid double-taps on context-option-*, ContextHeaderBar switch, and MoreTabScreen switch fire only 1 HTTP request', async () => {
      seedStoredOrg();
      seedStoredSession('sid-ui-double-tap');

      let resolveSelect!: (res: Response) => void;
      let optionGetCount = 0;
      mockFetch.mockImplementation(async (url: string) => {
        if (url.endsWith('/api/v1/context')) {
          return jsonResponse(200, { state: 'none' });
        }
        if (url.includes('company=')) {
          optionGetCount += 1;
          return new Promise<Response>((resolve) => {
            resolveSelect = resolve;
          });
        }
        return jsonResponse(200, {
          state: 'ok',
          level: 'company',
          selected: { company: null, branch: null, outlet: null, financial_year: null },
          auto_selected: [],
          skipped: [],
          options: [{ id: UUID_COMPANY_A, code: 'C01', name: 'Surat Mills' }],
        });
      });

      const ctxTree = await renderWithAllProviders(<ContextSelectionScreen />);
      await waitFor(() => {
        expect(screen.getByTestId(`context-option-${UUID_COMPANY_A}`)).toBeTruthy();
      });

      const optBtn = screen.getByTestId(`context-option-${UUID_COMPANY_A}`);
      await fireEvent.press(optBtn);
      await fireEvent.press(optBtn);
      expect(optionGetCount).toBe(1);

      await act(async () => {
        resolveSelect(
          jsonResponse(200, {
            state: 'ok',
            level: 'branch',
            selected: { company: UUID_COMPANY_A, branch: null, outlet: null, financial_year: null },
            auto_selected: [],
            skipped: [],
            options: [{ id: UUID_BRANCH_A, code: 'B01', name: 'Main Plant' }],
          }),
        );
        await Promise.resolve();
        await Promise.resolve();
      });
      await ctxTree.unmount();

      // ContextHeaderBar Switch double-tap in TabsLayout
      contextManager.resetContextState();
      let deleteCount = 0;
      let resolveDel!: (res: Response) => void;
      mockFetch.mockImplementation(async (url: string, init?: RequestInit) => {
        if (url.endsWith('/api/v1/context') && init?.method === 'DELETE') {
          deleteCount += 1;
          return new Promise<Response>((resolve) => {
            resolveDel = resolve;
          });
        }
        if (url.endsWith('/api/v1/context')) {
          return jsonResponse(200, {
            state: 'selected',
            company: UUID_COMPANY_A,
            branch: UUID_BRANCH_A,
            outlet: null,
            financial_year: UUID_FY_A,
          });
        }
        return jsonResponse(200, {
          state: 'ok',
          level: 'company',
          selected: { company: null, branch: null, outlet: null, financial_year: null },
          auto_selected: [],
          skipped: [],
          options: [{ id: UUID_COMPANY_A, code: 'C01', name: 'Surat Mills' }],
        });
      });

      const tabsTree = await renderWithAllProviders(<TabsLayout />);
      await waitFor(() => {
        expect(screen.getByTestId('context-switch-button')).toBeTruthy();
      });

      const switchBtn = screen.getByTestId('context-switch-button');
      await fireEvent.press(switchBtn);
      await fireEvent.press(switchBtn);
      expect(deleteCount).toBe(1);

      await act(async () => {
        resolveDel(jsonResponse(200, { state: 'none' }));
        await Promise.resolve();
        await Promise.resolve();
      });
      await tabsTree.unmount();

      // MoreTabScreen Switch double-tap
      contextManager.resetContextState();
      deleteCount = 0;
      await renderWithAllProviders(<MoreTabScreen />);
      await waitFor(() => {
        expect(screen.getByTestId('more-switch-context-button')).toBeTruthy();
      });

      const moreSwitchBtn = screen.getByTestId('more-switch-context-button');
      await fireEvent.press(moreSwitchBtn);
      await fireEvent.press(moreSwitchBtn);
      expect(deleteCount).toBe(1);

      await act(async () => {
        resolveDel(jsonResponse(200, { state: 'none' }));
        await Promise.resolve();
        await Promise.resolve();
      });
    });

    it('non-retryable 400 VALIDATION_ERROR hides Retry button on ContextSelectionScreen, NoAccessScreen, and TabsLayout', async () => {
      seedStoredOrg();
      seedStoredSession('sid-400-no-retry');
      mockFetch.mockResolvedValue(problemResponse(400, 'VALIDATION_ERROR', 'req-400-ui'));

      const ctxTree = await renderWithAllProviders(<ContextSelectionScreen />);
      await waitFor(() => {
        expect(screen.getByTestId('context-error-banner')).toBeTruthy();
      });
      expect(screen.queryByLabelText('Retry')).toBeNull();
      await ctxTree.unmount();

      contextManager.resetContextState();
      const naTree = await renderWithAllProviders(<NoAccessScreen />);
      await waitFor(() => {
        expect(screen.getByTestId('no-access-error-banner')).toBeTruthy();
      });
      expect(screen.queryByLabelText('Retry')).toBeNull();
      await naTree.unmount();

      contextManager.resetContextState();
      await renderWithAllProviders(<TabsLayout />);
      await waitFor(() => {
        expect(screen.getByTestId('tabs-context-error-banner')).toBeTruthy();
      });
      expect(screen.queryByLabelText('Retry')).toBeNull();
    });
  });
});
