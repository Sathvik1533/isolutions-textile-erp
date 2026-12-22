/* Real-world scenarios for T04 mobile authentication and session guard. Each test names the situation it models. */
import React from 'react';
import { AccessibilityInfo, Appearance } from 'react-native';
import { act, fireEvent, render, screen, waitFor } from '@testing-library/react-native';

import LoginScreen from '../app/index';
import TabsLayout from '../app/(tabs)/_layout';
import { AuthProvider } from '../src/auth/AuthContext';
import { sessionManager, SESSION_STORAGE_KEY } from '../src/auth/sessionManager';
import { ThemeProvider } from '../src/theme/ThemeContext';
import { mockRouter, mockSecureStore, mockSecureStoreBacking } from '../jest.setup';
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

async function renderWithProviders(ui: React.ReactElement) {
  return render(
    <ThemeProvider initialMode="light">
      <AuthProvider>{ui}</AuthProvider>
    </ThemeProvider>,
  );
}

describe('T04 real-world scenarios', () => {
  const globals = globalThis as { __DEV__?: boolean };
  const mockFetch = jest.fn();
  let originalDev: boolean | undefined;
  let originalFetch: typeof fetch;

  beforeEach(async () => {
    jest.clearAllMocks();
    mockFetch.mockReset();
    mockSecureStoreBacking.clear();
    originalDev = globals.__DEV__;
    originalFetch = globalThis.fetch;
    globalThis.fetch = mockFetch as unknown as typeof fetch;
    await sessionManager.logout();
    mockSecureStoreBacking.clear();
    mockFetch.mockReset();
    jest.clearAllMocks();
    mockRouter.canGoBack.mockReturnValue(false);
    jest.spyOn(AccessibilityInfo, 'announceForAccessibility').mockImplementation(jest.fn());
    jest.spyOn(AccessibilityInfo, 'isReduceMotionEnabled').mockResolvedValue(false);
    jest.spyOn(AccessibilityInfo, 'addEventListener').mockReturnValue({
      remove: jest.fn(),
    } as never);
    jest.spyOn(Appearance, 'getColorScheme').mockReturnValue('light');
  });

  afterEach(() => {
    globals.__DEV__ = originalDev;
    globalThis.fetch = originalFetch;
    jest.restoreAllMocks();
  });

  describe('session guard on /(tabs)', () => {
    it('shows loading guard without flashing tabs or redirecting while session restoration is pending', async () => {
      let resolveStore!: (val: string | null) => void;
      mockSecureStore.getItemAsync.mockImplementationOnce(
        () =>
          new Promise<string | null>((resolve) => {
            resolveStore = resolve;
          }),
      );

      await renderWithProviders(<TabsLayout />);

      expect(screen.getByTestId('auth-loading-guard')).toBeTruthy();
      expect(screen.queryByTestId('expo-tabs')).toBeNull();
      expect(screen.queryByTestId('redirect')).toBeNull();

      await act(async () => {
        resolveStore(null);
      });
      await waitFor(() => {
        expect(screen.getByTestId('redirect').props.accessibilityLabel).toBe('/');
      });
    });

    it('negative: unauthenticated deep link to /(tabs) redirects to / and shows no tabs or sample figures', async () => {
      await renderWithProviders(<TabsLayout />);

      await waitFor(() => {
        expect(screen.getByTestId('redirect').props.accessibilityLabel).toBe('/');
      });
      expect(screen.queryByTestId('expo-tabs')).toBeNull();
      expect(screen.queryByText(/534\.25/)).toBeNull();
      expect(screen.queryByText(/12,34,567\.89/)).toBeNull();
    });

    it('control: authenticated session renders /(tabs) even when __DEV__ is false', async () => {
      globals.__DEV__ = false;
      const access = makeFakeJwt({ sid: 'sid-guard-ok' });
      mockSecureStoreBacking.set(
        SESSION_STORAGE_KEY,
        JSON.stringify({
          access,
          refresh: 'ref-guard-ok',
          sid: 'sid-guard-ok',
          expiresAt: Date.now() + 300_000,
          rotationPending: false,
        }),
      );

      await renderWithProviders(<TabsLayout />);

      await waitFor(() => {
        expect(screen.getByTestId('expo-tabs')).toBeTruthy();
      });
      expect(screen.queryByTestId('redirect')).toBeNull();
    });
  });

  describe('a clerk using the login screen with real-world inputs', () => {
    it('enforces ERP verifier limits (150 username, 256 password) instead of TEMP 64/128', async () => {
      await renderWithProviders(<LoginScreen />);

      expect(screen.getByTestId('username-input').props.maxLength).toBe(150);
      expect(screen.getByTestId('password-input').props.maxLength).toBe(256);
    });

    it('signs in with Gujarati, Devanagari, and Arabic-Indic usernames pasted with spaces and newlines', async () => {
      const access = makeFakeJwt({ sid: 'sid-unicode-1' });
      mockFetch
        .mockResolvedValueOnce(
          jsonResponse(200, {
            access,
            refresh: 'ref-u-1',
            token_type: 'Bearer',
            expires_in: 300,
          }),
        )
        .mockResolvedValueOnce(
          jsonResponse(200, {
            access,
            refresh: 'ref-u-2',
            token_type: 'Bearer',
            expires_in: 300,
          }),
        )
        .mockResolvedValueOnce(
          jsonResponse(200, {
            access,
            refresh: 'ref-u-3',
            token_type: 'Bearer',
            expires_in: 300,
          }),
        );

      await renderWithProviders(<LoginScreen />);

      const inputs = [
        {
          raw: '  \u0a95\u0acd\u0ab2\u0ab0\u0acd\u0a99\u0aeb\n ',
          trimmed: '\u0a95\u0acd\u0ab2\u0ab0\u0acd\u0a99\u0aeb',
        },
        {
          raw: '\t\u0930\u092e\u0947\u0936\u0967\u0968\r\n',
          trimmed: '\u0930\u092e\u0947\u0936\u0967\u0968',
        },
        {
          raw: ' \u0645\u062d\u0645\u062f\u0661\u0662\u0663 ',
          trimmed: '\u0645\u062d\u0645\u062f\u0661\u0662\u0663',
        },
      ];

      for (const sample of inputs) {
        await fireEvent.changeText(screen.getByTestId('username-input'), sample.raw);
        await fireEvent.changeText(screen.getByTestId('password-input'), 'pa55 with spaces');
        await fireEvent.press(screen.getByTestId('sign-in-button'));

        await waitFor(() => {
          expect(mockRouter.replace).toHaveBeenCalledWith('/(tabs)');
        });
        const lastCall = mockFetch.mock.calls.at(-1) as [string, RequestInit];
        expect(JSON.parse(lastCall[1].body as string)).toEqual({
          username: sample.trimmed,
          password: 'pa55 with spaces',
          device_label: expect.any(String),
        });
        mockRouter.replace.mockClear();
      }
    });

    it('rejects whitespace-only username before making any network call', async () => {
      await renderWithProviders(<LoginScreen />);

      await fireEvent.changeText(screen.getByTestId('username-input'), '   \n\t  ');
      await fireEvent.changeText(screen.getByTestId('password-input'), 'secret');
      await fireEvent.press(screen.getByTestId('sign-in-button'));

      expect(screen.getByText('Username is required.')).toBeTruthy();
      expect(mockFetch).not.toHaveBeenCalled();
      expect(mockRouter.replace).not.toHaveBeenCalled();
    });

    it('keeps typed password out of every label, hint, banner, storage, and log even after failed sign-in', async () => {
      const password = 'Zx9!-never-show-this';
      const logs = [
        jest.spyOn(console, 'log'),
        jest.spyOn(console, 'warn'),
        jest.spyOn(console, 'error'),
      ];
      mockFetch.mockResolvedValueOnce(
        jsonResponse(
          401,
          { code: 'AUTH_INVALID_CREDENTIALS', status: 401, request_id: 'req-pw-leak-test' },
          { 'X-Request-ID': 'req-pw-leak-test' },
        ),
      );

      await renderWithProviders(<LoginScreen />);

      await fireEvent.changeText(screen.getByTestId('username-input'), 'invalid');
      await fireEvent.changeText(screen.getByTestId('password-input'), password);
      await fireEvent.press(screen.getByTestId('password-visibility-toggle'));
      await fireEvent.press(screen.getByTestId('sign-in-button'));

      await waitFor(() => {
        expect(screen.getByText('Username or password is incorrect.')).toBeTruthy();
      });

      const tree = JSON.stringify(screen.toJSON());
      const occurrences = tree.split(password).length - 1;
      expect(occurrences).toBeLessThanOrEqual(1);
      expect(tree).not.toMatch(new RegExp(`accessibility[A-Za-z]*":"[^"]*${password}`));
      expect(mockSecureStoreBacking.get(SESSION_STORAGE_KEY) ?? '').not.toContain(password);
      for (const spy of logs) {
        expect(JSON.stringify(spy.mock.calls)).not.toContain(password);
      }
    });
  });
});
