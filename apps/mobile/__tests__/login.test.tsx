import React from 'react';
import { AccessibilityInfo, Appearance } from 'react-native';
import { act, fireEvent, render, screen, waitFor } from '@testing-library/react-native';
import { colors } from '@isolutions/design-tokens';

import LoginScreen from '../app/index';
import TabsLayout from '../app/(tabs)/_layout';
import HomeTabScreen from '../app/(tabs)/index';
import ReportsTabScreen from '../app/(tabs)/reports';
import AiStudioTabScreen from '../app/(tabs)/ai';
import MoreTabScreen from '../app/(tabs)/more';
import { AuthProvider } from '../src/auth/AuthContext';
import { sessionManager, SESSION_STORAGE_KEY } from '../src/auth/sessionManager';
import { ThemeProvider } from '../src/theme/ThemeContext';
import { mockRouter, mockSecureStoreBacking } from '../jest.setup';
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

async function renderWithProviders(
  ui: React.ReactElement,
  initialMode: 'system' | 'light' | 'dark' = 'light',
) {
  let result!: ReturnType<typeof render>;
  await act(async () => {
    result = render(
      <ThemeProvider initialMode={initialMode}>
        <AuthProvider>{ui}</AuthProvider>
      </ThemeProvider>,
    );
    await Promise.resolve();
    await Promise.resolve();
    await Promise.resolve();
  });
  return result;
}

describe('LoginScreen (T04 real authentication + error handling)', () => {
  const mockFetch = jest.fn();
  let originalFetch: typeof fetch;

  beforeEach(async () => {
    jest.useFakeTimers();
    jest.clearAllMocks();
    mockSecureStoreBacking.clear();
    originalFetch = globalThis.fetch;
    globalThis.fetch = mockFetch as unknown as typeof fetch;
    await sessionManager.logout();
    mockSecureStoreBacking.clear();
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
    globalThis.fetch = originalFetch;
    jest.runOnlyPendingTimers();
    jest.useRealTimers();
    jest.restoreAllMocks();
  });

  it('renders ERP login hierarchy without preview/placeholder wording', async () => {
    await renderWithProviders(<LoginScreen />);

    expect(screen.getByText('iSolutions.aiii')).toBeTruthy();
    expect(screen.getByText('Welcome back')).toBeTruthy();
    expect(screen.getByText('Sign in with your ERP credentials.')).toBeTruthy();
    expect(screen.getByText('Username')).toBeTruthy();
    expect(screen.getByText('Password')).toBeTruthy();
    expect(screen.getByTestId('username-input')).toBeTruthy();
    expect(screen.getByTestId('password-input')).toBeTruthy();
    expect(screen.getByTestId('help-line')).toBeTruthy();
    expect(screen.getByTestId('sign-in-button')).toBeTruthy();
    expect(screen.queryByTestId('back-button')).toBeNull();
    expect(screen.queryByText(/T03/)).toBeNull();
    expect(screen.queryByText(/placeholder/i)).toBeNull();
  });

  it('renders conditional back button only when router.canGoBack() is true', async () => {
    mockRouter.canGoBack.mockReturnValue(true);
    await renderWithProviders(<LoginScreen />);

    const backButton = screen.getByTestId('back-button');
    expect(backButton).toBeTruthy();
    await fireEvent.press(backButton);
    expect(mockRouter.back).toHaveBeenCalledTimes(1);
  });

  it('toggles password visibility with accessible label and minimum touch target', async () => {
    await renderWithProviders(<LoginScreen />);

    const passwordInput = screen.getByTestId('password-input');
    const toggle = screen.getByLabelText('Show password');

    expect(passwordInput.props.secureTextEntry).toBe(true);
    expect(toggle.props.accessibilityRole).toBe('button');
    expect(toggle.props.style.minWidth).toBeGreaterThanOrEqual(44);
    expect(toggle.props.style.minHeight).toBeGreaterThanOrEqual(44);

    await fireEvent.press(toggle);

    expect(screen.getByTestId('password-input').props.secureTextEntry).toBe(false);
    expect(screen.getByLabelText('Hide password')).toBeTruthy();
  });

  it('validates empty fields, announces missing inputs, and keeps user on login', async () => {
    await renderWithProviders(<LoginScreen />);

    await fireEvent.press(screen.getByTestId('sign-in-button'));

    expect(screen.getByText('Username is required.')).toBeTruthy();
    expect(screen.getByText('Password is required.')).toBeTruthy();
    expect(AccessibilityInfo.announceForAccessibility).toHaveBeenCalledWith(
      'Please enter your username and password.',
    );
    expect(mockRouter.replace).not.toHaveBeenCalled();
  });

  it('prevents double-tap while loading and navigates to (tabs) on real 200 OK login', async () => {
    const access = makeFakeJwt({ sid: 'sid-ui-1' });
    let resolveLogin!: (res: Response) => void;
    mockFetch.mockImplementationOnce(
      () =>
        new Promise<Response>((resolve) => {
          resolveLogin = resolve;
        }),
    );

    await renderWithProviders(<LoginScreen />);

    await fireEvent.changeText(screen.getByTestId('username-input'), 'textile_operator');
    await fireEvent.changeText(screen.getByTestId('password-input'), 'demo-secret-123');

    await fireEvent.press(screen.getByTestId('sign-in-button'));

    expect(screen.getByText('Signing in...')).toBeTruthy();
    expect(screen.getByTestId('button-loading-indicator')).toBeTruthy();
    expect(screen.getByTestId('sign-in-button').props.accessibilityState).toEqual({
      disabled: true,
      busy: true,
    });

    // Second tap while loading must not fire a second HTTP request.
    await fireEvent.press(screen.getByTestId('sign-in-button'));
    expect(mockFetch).toHaveBeenCalledTimes(1);

    await act(async () => {
      resolveLogin(
        jsonResponse(200, {
          access,
          refresh: 'ref-ui-1',
          token_type: 'Bearer',
          expires_in: 300,
        }),
      );
      await Promise.resolve();
      await Promise.resolve();
    });

    await waitFor(() => {
      expect(mockRouter.replace).toHaveBeenCalledTimes(1);
      expect(mockRouter.replace).toHaveBeenCalledWith('/(tabs)');
    });
    expect(mockSecureStoreBacking.has(SESSION_STORAGE_KEY)).toBe(true);
  });

  it('shows 401 AUTH_INVALID_CREDENTIALS with request_id support code and supports retry', async () => {
    const access = makeFakeJwt({ sid: 'sid-ui-retry' });
    mockFetch
      .mockResolvedValueOnce(
        jsonResponse(
          401,
          { code: 'AUTH_INVALID_CREDENTIALS', status: 401, request_id: 'req-401-xyz' },
          { 'X-Request-ID': 'req-401-xyz' },
        ),
      )
      .mockResolvedValueOnce(
        jsonResponse(200, {
          access,
          refresh: 'ref-ui-retry',
          token_type: 'Bearer',
          expires_in: 300,
        }),
      );

    await renderWithProviders(<LoginScreen />);

    await fireEvent.changeText(screen.getByTestId('username-input'), 'invalid');
    await fireEvent.changeText(screen.getByTestId('password-input'), 'wrong');
    await fireEvent.press(screen.getByTestId('sign-in-button'));

    await waitFor(() => {
      expect(screen.getByTestId('login-error-banner')).toBeTruthy();
    });
    expect(screen.getByText('Username or password is incorrect.')).toBeTruthy();
    expect(screen.getByText('Support code: req-401-xyz')).toBeTruthy();
    expect(mockRouter.replace).not.toHaveBeenCalled();

    await fireEvent.changeText(screen.getByTestId('username-input'), 'valid_user');
    await fireEvent.changeText(screen.getByTestId('password-input'), 'correct-secret');
    await act(async () => {
      await fireEvent.press(screen.getByTestId('sign-in-button'));
      await Promise.resolve();
      await Promise.resolve();
    });

    await waitFor(() => {
      expect(mockRouter.replace).toHaveBeenCalledWith('/(tabs)');
    });
  });

  it('shows 429 AUTH_RATE_LIMITED cooldown countdown and disables Sign in button until Retry-After expires', async () => {
    mockFetch.mockResolvedValueOnce(
      jsonResponse(
        429,
        { code: 'AUTH_RATE_LIMITED', status: 429, request_id: 'req-429-wait' },
        { 'Retry-After': '3', 'X-Request-ID': 'req-429-wait' },
      ),
    );

    await renderWithProviders(<LoginScreen />);

    await fireEvent.changeText(screen.getByTestId('username-input'), 'clerk');
    await fireEvent.changeText(screen.getByTestId('password-input'), 'secret');
    await fireEvent.press(screen.getByTestId('sign-in-button'));

    await waitFor(() => {
      expect(screen.getByText('Too many attempts. Try again in 3 seconds.')).toBeTruthy();
    });
    expect(screen.getByText('Support code: req-429-wait')).toBeTruthy();
    expect(screen.getByTestId('sign-in-button').props.accessibilityState.disabled).toBe(true);

    await act(async () => {
      jest.advanceTimersByTime(1000);
    });
    expect(screen.getByText('Too many attempts. Try again in 2 seconds.')).toBeTruthy();
    expect(screen.getByTestId('sign-in-button').props.accessibilityState.disabled).toBe(true);

    await act(async () => {
      jest.advanceTimersByTime(2000);
    });
    expect(screen.getByTestId('sign-in-button').props.accessibilityState.disabled).toBe(false);
    expect(screen.getByText('Sign in')).toBeTruthy();
  });

  it('shows 503 AUTH_VERIFIER_UNAVAILABLE and 500 INTERNAL_ERROR mapped messages with support code', async () => {
    mockFetch
      .mockResolvedValueOnce(
        jsonResponse(
          503,
          { code: 'AUTH_VERIFIER_UNAVAILABLE', status: 503, request_id: 'req-503-down' },
          { 'X-Request-ID': 'req-503-down' },
        ),
      )
      .mockResolvedValueOnce(
        jsonResponse(
          500,
          { code: 'INTERNAL_ERROR', status: 500, request_id: 'req-500-err' },
          { 'X-Request-ID': 'req-500-err' },
        ),
      );

    await renderWithProviders(<LoginScreen />);

    await fireEvent.changeText(screen.getByTestId('username-input'), 'clerk');
    await fireEvent.changeText(screen.getByTestId('password-input'), 'secret');
    await fireEvent.press(screen.getByTestId('sign-in-button'));

    await waitFor(() => {
      expect(
        screen.getByText("Can't reach the service. Check your connection and try again."),
      ).toBeTruthy();
      expect(screen.getByText('Support code: req-503-down')).toBeTruthy();
    });

    await fireEvent.press(screen.getByLabelText('Retry'));
    await waitFor(() => {
      expect(screen.getByText('Something went wrong on our side.')).toBeTruthy();
      expect(screen.getByText('Support code: req-500-err')).toBeTruthy();
    });
  });

  it('switches themes cleanly between System, Light, and Dark', async () => {
    await renderWithProviders(<LoginScreen />, 'light');

    const lightBtn = screen.getByTestId('theme-option-light');
    expect(lightBtn.props.accessibilityState).toEqual({ selected: true });

    await fireEvent.press(screen.getByTestId('theme-option-dark'));
    expect(screen.getByTestId('theme-option-dark').props.accessibilityState).toEqual({
      selected: true,
    });
    expect(screen.getByText('Welcome back').props.style.color).toBe(colors.dark.text);

    await fireEvent.press(screen.getByTestId('theme-option-system'));
    expect(screen.getByTestId('theme-option-system').props.accessibilityState).toEqual({
      selected: true,
    });
  });

  it('declares fields to password managers and keeps the password masked', async () => {
    await renderWithProviders(<LoginScreen />);

    const username = screen.getByTestId('username-input');
    const password = screen.getByTestId('password-input');
    expect(username.props.autoComplete).toBe('username');
    expect(username.props.textContentType).toBe('username');
    expect(password.props.autoComplete).toBe('current-password');
    expect(password.props.textContentType).toBe('password');
    expect(password.props.secureTextEntry).toBe(true);
    expect(username.props.autoComplete).not.toBe('off');
    expect(password.props.autoComplete).not.toBe('off');
  });
});

describe('Authenticated 4-tab shell (T04 Home /api/v1/me + More sign-out)', () => {
  const mockFetch = jest.fn();
  let originalFetch: typeof fetch;

  beforeEach(async () => {
    jest.clearAllMocks();
    mockSecureStoreBacking.clear();
    originalFetch = globalThis.fetch;
    globalThis.fetch = mockFetch as unknown as typeof fetch;
    await sessionManager.logout();
    mockSecureStoreBacking.clear();
    jest.clearAllMocks();
    jest.spyOn(AccessibilityInfo, 'isReduceMotionEnabled').mockResolvedValue(false);
    jest.spyOn(AccessibilityInfo, 'addEventListener').mockReturnValue({
      remove: jest.fn(),
    } as never);
  });

  afterEach(() => {
    globalThis.fetch = originalFetch;
    jest.restoreAllMocks();
  });

  it('renders TabsLayout when authenticated and loads GET /api/v1/me on HomeTabScreen without sample figures', async () => {
    const access = makeFakeJwt({ sid: 'sid-home-1' });
    mockSecureStoreBacking.set(
      SESSION_STORAGE_KEY,
      JSON.stringify({
        access,
        refresh: 'ref-home-1',
        sid: 'sid-home-1',
        expiresAt: Date.now() + 300_000,
        rotationPending: false,
      }),
    );

    mockFetch.mockResolvedValueOnce(
      jsonResponse(200, {
        user_id: 'u-101',
        tenant_id: 't-202',
        display_name: 'Ramesh Patel',
        permission_epoch: 3,
      }),
    );

    await renderWithProviders(<TabsLayout />);
    await waitFor(() => {
      expect(screen.getByTestId('expo-tabs')).toBeTruthy();
    });

    await renderWithProviders(<HomeTabScreen />);
    await waitFor(() => {
      expect(screen.getByTestId('home-ready-state')).toBeTruthy();
    });
    expect(screen.getByText('Ramesh Patel')).toBeTruthy();
    expect(screen.getByText(/t-202/)).toBeTruthy();
    expect(screen.queryByText(/534\.25/)).toBeNull();
    expect(screen.queryByText(/12,34,567\.89/)).toBeNull();
  });

  it('shows HomeTabScreen error state with request_id and supports Retry', async () => {
    const access = makeFakeJwt({ sid: 'sid-home-err' });
    mockSecureStoreBacking.set(
      SESSION_STORAGE_KEY,
      JSON.stringify({
        access,
        refresh: 'ref-home-err',
        sid: 'sid-home-err',
        expiresAt: Date.now() + 300_000,
        rotationPending: false,
      }),
    );

    mockFetch
      .mockResolvedValueOnce(
        jsonResponse(
          503,
          { code: 'AUTH_UNAVAILABLE', status: 503, request_id: 'req-me-503' },
          { 'X-Request-ID': 'req-me-503' },
        ),
      )
      .mockResolvedValueOnce(
        jsonResponse(200, {
          user_id: 'u-101',
          tenant_id: 't-202',
          display_name: 'Ramesh Patel',
          permission_epoch: 1,
        }),
      );

    await renderWithProviders(<HomeTabScreen />);
    await waitFor(() => {
      expect(screen.getByTestId('home-error-state')).toBeTruthy();
    });
    expect(screen.getByText('Support code: req-me-503')).toBeTruthy();

    await fireEvent.press(screen.getByLabelText('Retry'));
    await waitFor(() => {
      expect(screen.getByTestId('home-ready-state')).toBeTruthy();
    });
    expect(screen.getByText('Ramesh Patel')).toBeTruthy();
  });

  it('shows HomeTabScreen empty and offline states cleanly', async () => {
    const access = makeFakeJwt({ sid: 'sid-home-empty' });
    mockSecureStoreBacking.set(
      SESSION_STORAGE_KEY,
      JSON.stringify({
        access,
        refresh: 'ref-home-empty',
        sid: 'sid-home-empty',
        expiresAt: Date.now() + 300_000,
        rotationPending: false,
      }),
    );

    mockFetch
      .mockResolvedValueOnce(jsonResponse(200, {}))
      .mockRejectedValueOnce(new TypeError('Network request failed'));

    await renderWithProviders(<HomeTabScreen />);
    await waitFor(() => {
      expect(screen.getByTestId('home-empty-state')).toBeTruthy();
    });

    await fireEvent.press(screen.getByLabelText('Retry'));
    await waitFor(() => {
      expect(screen.getByTestId('home-error-state')).toBeTruthy();
    });
    expect(screen.getByText('Connection unavailable')).toBeTruthy();
    expect(screen.getByText('Temporarily unavailable. Try again shortly.')).toBeTruthy();
  });

  it('renders Reports/AI placeholders and More Sign out + Sign out all devices', async () => {
    const access = makeFakeJwt({ sid: 'sid-more-1' });
    mockSecureStoreBacking.set(
      SESSION_STORAGE_KEY,
      JSON.stringify({
        access,
        refresh: 'ref-more-1',
        sid: 'sid-more-1',
        expiresAt: Date.now() + 300_000,
        rotationPending: false,
      }),
    );

    mockFetch
      .mockResolvedValueOnce(jsonResponse(204, ''))
      .mockResolvedValueOnce(jsonResponse(204, ''));

    await renderWithProviders(<ReportsTabScreen />);
    expect(screen.getByTestId('reports-empty-state')).toBeTruthy();

    await renderWithProviders(<AiStudioTabScreen />);
    expect(screen.getByTestId('ai-empty-state')).toBeTruthy();

    await renderWithProviders(<MoreTabScreen />);
    await waitFor(() => {
      expect(screen.getByTestId('more-sign-out-button')).toBeTruthy();
    });
    await fireEvent.press(screen.getByTestId('more-theme-dark'));
    expect(screen.getByText('Appearance (active: dark)')).toBeTruthy();

    await act(async () => {
      await fireEvent.press(screen.getByTestId('more-sign-out-button'));
      await Promise.resolve();
      await Promise.resolve();
    });
    await waitFor(() => {
      expect(mockRouter.replace).toHaveBeenCalledWith('/');
    });
    expect(mockSecureStoreBacking.has(SESSION_STORAGE_KEY)).toBe(false);

    // Re-seed session and test Sign out all devices
    mockSecureStoreBacking.set(
      SESSION_STORAGE_KEY,
      JSON.stringify({
        access,
        refresh: 'ref-more-2',
        sid: 'sid-more-2',
        expiresAt: Date.now() + 300_000,
        rotationPending: false,
      }),
    );
    await act(async () => {
      await sessionManager.restoreSession();
    });

    await act(async () => {
      await fireEvent.press(screen.getByTestId('more-sign-out-all-button'));
      await Promise.resolve();
      await Promise.resolve();
    });
    await waitFor(() => {
      expect(mockFetch).toHaveBeenCalledWith(
        expect.stringMatching(/\/api\/v1\/auth\/logout-all$/),
        expect.objectContaining({ method: 'POST' }),
      );
    });
    expect(mockSecureStoreBacking.has(SESSION_STORAGE_KEY)).toBe(false);
  });
});
