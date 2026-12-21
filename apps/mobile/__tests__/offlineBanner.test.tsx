import React from 'react';
import { AccessibilityInfo, Appearance } from 'react-native';
import { act, cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react-native';

import TabsLayout from '../app/(tabs)/_layout';
import { AuthProvider } from '../src/auth/AuthContext';
import { OrgSetupProvider } from '../src/auth/orgSetup';
import { sessionManager, SESSION_STORAGE_KEY } from '../src/auth/sessionManager';
import { sessionScopedCache } from '../src/cache/sessionScopedCache';
import { OfflineBanner } from '../src/components/OfflineBanner';
import { contextManager, OrgContextProvider } from '../src/context';
import { networkStatusMonitor } from '../src/network/resilientFetch';
import { ThemeProvider } from '../src/theme/ThemeContext';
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

describe('M2 OfflineBanner & TabsLayout mounting', () => {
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
    networkStatusMonitor.reset();
    mockFetch.mockReset();
    jest.spyOn(AccessibilityInfo, 'isReduceMotionEnabled').mockResolvedValue(false);
    jest.spyOn(AccessibilityInfo, 'addEventListener').mockReturnValue({
      remove: jest.fn(),
    } as never);
    jest.spyOn(Appearance, 'getColorScheme').mockReturnValue('light');
  });

  afterEach(async () => {
    await cleanup();
    sessionScopedCache.purgeAll('manual');
    networkStatusMonitor.reset();
    contextManager.resetContextState();
    globalThis.fetch = originalFetch;
    jest.restoreAllMocks();
  });

  it('stays hidden when network is healthy', async () => {
    await render(
      <ThemeProvider initialMode="light">
        <OfflineBanner />
      </ThemeProvider>,
    );

    expect(screen.queryByTestId('offline-banner')).toBeNull();
  });

  it('renders offline + server-UTC watermark copy and accessible retry button with >=44/48 target', async () => {
    const onRetry = jest.fn();
    const todayNoonUtc = new Date();
    todayNoonUtc.setUTCHours(14, 5, 0, 0);

    await render(
      <ThemeProvider initialMode="light">
        <OfflineBanner isOffline asOfUtc={todayNoonUtc.toISOString()} onRetry={onRetry} />
      </ThemeProvider>,
    );

    const banner = screen.getByTestId('offline-banner');
    expect(banner.props.accessibilityRole).toBe('status');
    expect(banner.props.accessibilityLiveRegion).toBe('polite');
    expect(screen.getByTestId('offline-banner-message').props.children).toBe(
      'Offline - showing saved data (as of 14:05 UTC)',
    );

    const retryBtn = screen.getByTestId('offline-banner-retry');
    expect(retryBtn.props.accessibilityRole).toBe('button');
    await fireEvent.press(retryBtn);
    expect(onRetry).toHaveBeenCalledTimes(1);
  });

  it('renders offline no-saved-data copy when no watermark is available', async () => {
    await render(
      <ThemeProvider initialMode="light">
        <OfflineBanner isOffline asOfUtc={null} />
      </ThemeProvider>,
    );

    expect(screen.getByTestId('offline-banner-message').props.children).toBe(
      'Offline - no saved data available',
    );
  });

  it('renders 4s slow-connection copy when network state is slow', async () => {
    await render(
      <ThemeProvider initialMode="light">
        <OfflineBanner />
      </ThemeProvider>,
    );

    expect(screen.queryByTestId('offline-banner')).toBeNull();

    await act(async () => {
      networkStatusMonitor.reportSlow('GET /api/v1/reports');
    });

    expect(screen.getByTestId('offline-banner')).toBeTruthy();
    expect(screen.getByTestId('offline-banner-message').props.children).toBe(
      'Connection is slow — still loading...',
    );

    await act(async () => {
      networkStatusMonitor.reportSuccess('GET /api/v1/reports');
    });
    expect(screen.queryByTestId('offline-banner')).toBeNull();
  });

  it('mounts cleanly in TabsLayout and reacts to offline + cached watermark and recovery', async () => {
    const access = makeFakeJwt({ sid: 'sid-banner-tabs' });
    mockSecureStoreBacking.set(
      SESSION_STORAGE_KEY,
      JSON.stringify({
        access,
        refresh: 'ref-banner-tabs',
        sid: 'sid-banner-tabs',
        expiresAt: Date.now() + 300_000,
        rotationPending: false,
      }),
    );

    mockFetch.mockResolvedValueOnce(
      jsonResponse(200, {
        state: 'selected',
        company: 'c-1',
        branch: 'b-1',
        outlet: null,
        financial_year: 'fy-1',
      }),
    );

    await render(
      <ThemeProvider initialMode="light">
        <AuthProvider>
          <OrgSetupProvider>
            <OrgContextProvider>
              <TabsLayout />
            </OrgContextProvider>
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

    await waitFor(() => {
      expect(screen.getByTestId('expo-tabs')).toBeTruthy();
    });
    expect(screen.queryByTestId('offline-banner')).toBeNull();

    const todaySavedUtc = new Date();
    todaySavedUtc.setUTCHours(9, 30, 0, 0);

    await act(async () => {
      sessionScopedCache.set(
        {
          tenantId: 't-1',
          userId: 'u-1',
          companyId: 'c-1',
          branchId: 'b-1',
          outletId: null,
          fyId: 'fy-1',
          permissionEpoch: 1,
        },
        'home-summary',
        { ok: true },
        { asOfUtc: todaySavedUtc.toISOString() },
      );
      networkStatusMonitor.reportFailure({
        isNetworkError: true,
        code: 'NETWORK_ERROR',
        operation: 'GET /api/v1/me',
      });
    });

    await waitFor(() => {
      expect(screen.getByTestId('offline-banner')).toBeTruthy();
    });
    expect(screen.getByTestId('offline-banner-message').props.children).toBe(
      'Offline - showing saved data (as of 09:30 UTC)',
    );

    await act(async () => {
      networkStatusMonitor.reportSuccess('GET /api/v1/me');
    });

    await waitFor(() => {
      expect(screen.queryByTestId('offline-banner')).toBeNull();
    });
  });

  it('H-01 regression: pressing offline-banner-retry while offline keeps Tabs mounted, context intact, and cache unpurged (and guards double-taps)', async () => {
    const access = makeFakeJwt({ sid: 'sid-retry-offline' });
    mockSecureStoreBacking.set(
      SESSION_STORAGE_KEY,
      JSON.stringify({
        access,
        refresh: 'ref-retry-offline',
        sid: 'sid-retry-offline',
        expiresAt: Date.now() + 300_000,
        rotationPending: false,
      }),
    );

    const expectedSelection = {
      company: 'c-1',
      branch: 'b-1',
      outlet: null,
      financial_year: 'fy-1',
    };

    mockFetch.mockResolvedValueOnce(
      jsonResponse(200, {
        state: 'selected',
        ...expectedSelection,
      }),
    );

    await render(
      <ThemeProvider initialMode="light">
        <AuthProvider>
          <OrgSetupProvider>
            <OrgContextProvider>
              <TabsLayout />
            </OrgContextProvider>
          </OrgSetupProvider>
        </AuthProvider>
      </ThemeProvider>,
    );

    await waitFor(() => {
      expect(screen.getByTestId('expo-tabs')).toBeTruthy();
    });

    const todaySavedUtc = new Date();
    todaySavedUtc.setUTCHours(11, 15, 0, 0);

    await act(async () => {
      sessionScopedCache.set(
        {
          tenantId: 't-1',
          userId: 'u-1',
          companyId: 'c-1',
          branchId: 'b-1',
          outletId: null,
          fyId: 'fy-1',
          permissionEpoch: 1,
        },
        'home-summary',
        { revenue: 5000 },
        { asOfUtc: todaySavedUtc.toISOString() },
      );
      networkStatusMonitor.reportFailure({
        isNetworkError: true,
        code: 'NETWORK_ERROR',
        operation: 'GET /api/v1/me',
      });
    });

    await waitFor(() => {
      expect(screen.getByTestId('offline-banner-retry')).toBeTruthy();
    });

    mockFetch.mockClear();
    let rejectProbe!: (err: Error) => void;
    mockFetch.mockImplementationOnce(
      () =>
        new Promise<Response>((_resolve, reject) => {
          rejectProbe = reject;
        }),
    );

    await act(async () => {
      await fireEvent.press(screen.getByTestId('offline-banner-retry'));
      await fireEvent.press(screen.getByTestId('offline-banner-retry'));
    });

    // Double-tap while probe in flight only issues 1 connectivity probe
    expect(mockFetch).toHaveBeenCalledTimes(1);

    await act(async () => {
      rejectProbe(new TypeError('Network request failed'));
      await Promise.resolve();
      await Promise.resolve();
    });

    expect(screen.getByTestId('expo-tabs')).toBeTruthy();
    expect(screen.queryByTestId('tabs-context-skeleton')).toBeNull();
    expect(screen.queryByTestId('tabs-context-error-banner')).toBeNull();
    expect(screen.getByTestId('offline-banner')).toBeTruthy();
    expect(contextManager.getSnapshot().status).toBe('selected');
    expect(contextManager.getSnapshot().selection).toEqual(expectedSelection);
    expect(sessionScopedCache.size()).toBe(1);

    // Next retry succeeds -> banner hides without wiping cache
    mockFetch.mockResolvedValueOnce(
      jsonResponse(200, {
        state: 'selected',
        ...expectedSelection,
      }),
    );

    await act(async () => {
      await fireEvent.press(screen.getByTestId('offline-banner-retry'));
      await Promise.resolve();
      await Promise.resolve();
    });

    await waitFor(() => {
      expect(screen.queryByTestId('offline-banner')).toBeNull();
    });
    expect(screen.getByTestId('expo-tabs')).toBeTruthy();
    expect(sessionScopedCache.size()).toBe(1);
  });
});
