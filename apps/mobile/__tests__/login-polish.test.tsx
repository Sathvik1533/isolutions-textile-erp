/**
 * Login polish acceptance tests (T03P). Source of truth: docs/DESIGN-SYSTEM.md, "Login screen spec".
 *
 * Written by Claude BEFORE the build. Many of these FAIL on purpose until the builder implements the
 * spec; the rest are CONTROLS that must keep passing (they show the failing tests fail for the right reason).
 *
 * Test contract (testIDs the builder must add): logo-slot, login-wordmark, login-heading, login-skeleton,
 * login-scroll, login-column, username-helper, password-helper, help-line.
 * Existing testIDs kept: username-input, password-input, password-visibility-toggle, sign-in-button,
 * login-error-banner, theme-option-<mode>.
 * Approved copy comes from the spec; the older strings in login.test.tsx and scenarios.test.tsx
 * (rate limit, unreachable service, forgot-password guidance) must be updated by the builder to match it.
 */
import React from 'react';
import { AccessibilityInfo, Appearance, Keyboard, StyleSheet } from 'react-native';
import { act, fireEvent, render, screen, waitFor, within } from '@testing-library/react-native';

import LoginScreen from '../app/index';
import { AuthProvider } from '../src/auth/AuthContext';
import { sessionManager } from '../src/auth/sessionManager';
import { ThemeProvider } from '../src/theme/ThemeContext';
import { mockRouter, mockSecureStore, mockSecureStoreBacking } from '../jest.setup';

jest.mock(
  'expo-haptics',
  () => ({
    ImpactFeedbackStyle: { Light: 'light', Medium: 'medium', Heavy: 'heavy' },
    NotificationFeedbackType: { Success: 'success', Warning: 'warning', Error: 'error' },
    impactAsync: jest.fn(async () => undefined),
    notificationAsync: jest.fn(async () => undefined),
  }),
  { virtual: true },
);

const haptics = jest.requireMock('expo-haptics') as {
  impactAsync: jest.Mock;
  ImpactFeedbackStyle: { Light: string };
};

interface JsonNode {
  readonly props?: Record<string, unknown>;
  readonly children?: readonly (JsonNode | string)[] | null;
}

function testIdsInOrder(node: JsonNode | readonly JsonNode[] | null, out: string[] = []): string[] {
  if (!node) {
    return out;
  }
  if (Array.isArray(node)) {
    node.forEach((child) => testIdsInOrder(child, out));
    return out;
  }
  const single = node as JsonNode;
  const id = single.props?.testID;
  if (typeof id === 'string') {
    out.push(id);
  }
  (single.children ?? []).forEach((child) => {
    if (typeof child !== 'string') {
      testIdsInOrder(child, out);
    }
  });
  return out;
}

function renderedIds(): string[] {
  return testIdsInOrder(screen.toJSON() as JsonNode | readonly JsonNode[] | null);
}

function styleOf(testID: string): Record<string, unknown> {
  return StyleSheet.flatten(screen.getByTestId(testID).props.style) as Record<string, unknown>;
}

function problem(status: number, code: string, headers: Record<string, string> = {}): Response {
  const responseHeaders = new Headers({ 'content-type': 'application/problem+json', ...headers });
  const body = { code, status, request_id: 'req-polish-1' };
  return {
    ok: false,
    status,
    headers: responseHeaders,
    json: async () => body,
    text: async () => JSON.stringify(body),
    clone() {
      return problem(status, code, headers);
    },
  } as unknown as Response;
}

async function renderLogin(mode: 'system' | 'light' | 'dark' = 'light') {
  const result = await render(
    <ThemeProvider initialMode={mode}>
      <AuthProvider>
        <LoginScreen />
      </AuthProvider>
    </ThemeProvider>,
  );
  await act(async () => {
    await Promise.resolve();
    await Promise.resolve();
    await Promise.resolve();
  });
  return result;
}

async function fillAndSubmit(username: string, password: string) {
  await fireEvent.changeText(screen.getByTestId('username-input'), username);
  await fireEvent.changeText(screen.getByTestId('password-input'), password);
  await fireEvent.press(screen.getByTestId('sign-in-button'));
}

describe('Login polish spec (T03P)', () => {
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
    jest
      .spyOn(AccessibilityInfo, 'addEventListener')
      .mockReturnValue({ remove: jest.fn() } as never);
    jest.spyOn(Appearance, 'getColorScheme').mockReturnValue('light');
  });

  afterEach(() => {
    globalThis.fetch = originalFetch;
    jest.runOnlyPendingTimers();
    jest.useRealTimers();
    jest.restoreAllMocks();
  });

  describe('brand and logo slot', () => {
    it('shows the wordmark iSolutions.aiii and never an older spelling', async () => {
      await renderLogin();
      expect(screen.getByText('iSolutions.aiii')).toBeTruthy();
      expect(screen.queryByText('I solutions.Aiii')).toBeNull();
    });

    it('has a fixed 56 dp logo slot above the wordmark that is hidden from screen readers while it is a placeholder', async () => {
      await renderLogin();
      const slot = screen.getByTestId('logo-slot');
      const style = styleOf('logo-slot');
      expect(style.height).toBe(56);
      expect(Number(style.maxWidth)).toBeLessThanOrEqual(200);
      expect(
        slot.props.accessibilityElementsHidden === true ||
          slot.props.importantForAccessibility === 'no-hide-descendants',
      ).toBe(true);
      const ids = renderedIds();
      expect(ids.indexOf('logo-slot')).toBeGreaterThanOrEqual(0);
      expect(ids.indexOf('logo-slot')).toBeLessThan(ids.indexOf('login-wordmark'));
    });

    it('collapses the logo slot while the keyboard is open and restores it after', async () => {
      const handlers: Record<string, () => void> = {};
      jest.spyOn(Keyboard, 'addListener').mockImplementation(((
        event: string,
        handler: () => void,
      ) => {
        handlers[event] = handler;
        return { remove: jest.fn() };
      }) as never);
      await renderLogin();
      const slotHeight = () => {
        const slot = screen.queryByTestId('logo-slot');
        return slot ? (StyleSheet.flatten(slot.props.style) as { height?: number }).height : 0;
      };
      expect(slotHeight()).toBe(56);

      const show = Object.keys(handlers).find((name) => name.includes('Show'));
      const hide = Object.keys(handlers).find((name) => name.includes('Hide'));
      expect(show).toBeDefined();
      await act(async () => handlers[show as string]());
      expect(slotHeight()).toBe(0);
      await act(async () => handlers[hide as string]());
      expect(slotHeight()).toBe(56);
    });
  });

  describe('layout and reading order', () => {
    it('reads in the specified order: wordmark, heading, username, password, show/hide, sign in', async () => {
      await renderLogin();
      const ids = renderedIds();
      const order = [
        'login-wordmark',
        'login-heading',
        'username-input',
        'password-input',
        'password-visibility-toggle',
        'sign-in-button',
      ].map((id) => ids.indexOf(id));
      expect(order.every((position) => position >= 0)).toBe(true);
      expect([...order].sort((a, b) => a - b)).toEqual(order);
    });

    it('is scrollable with taps allowed while the keyboard is open and keeps the column width-limited', async () => {
      await renderLogin();
      expect(screen.getByTestId('login-scroll').props.keyboardShouldPersistTaps).toBe('handled');
      const column = styleOf('login-column');
      expect(Number(column.maxWidth)).toBeLessThanOrEqual(480);
      expect(column.width).toBe('100%');
    });

    it('CONTROL: light and dark themes render the same layout', async () => {
      const light = await renderLogin('light');
      const lightIds = renderedIds();
      await light.unmount();
      await renderLogin('dark');
      expect(renderedIds()).toEqual(lightIds);
    });
  });

  describe('field helper line (zero layout shift)', () => {
    it('reserves a fixed 20 dp helper line under each field, with or without an error', async () => {
      await renderLogin();
      const height = (id: string) => {
        const flat = styleOf(id);
        return flat.height ?? flat.minHeight;
      };
      expect(height('username-helper')).toBe(20);
      expect(height('password-helper')).toBe(20);

      await fireEvent.press(screen.getByTestId('sign-in-button'));
      expect(
        within(screen.getByTestId('username-helper')).getByText('Username is required.'),
      ).toBeTruthy();
      expect(
        within(screen.getByTestId('password-helper')).getByText('Password is required.'),
      ).toBeTruthy();
      expect(height('username-helper')).toBe(20);
      expect(height('password-helper')).toBe(20);
    });
  });

  describe('errors and states', () => {
    it('places the form error banner directly above the Sign in button', async () => {
      mockFetch.mockResolvedValueOnce(problem(401, 'AUTH_INVALID_CREDENTIALS'));
      await renderLogin();
      await fillAndSubmit('clerk', 'wrong');
      await waitFor(() => expect(screen.getByTestId('login-error-banner')).toBeTruthy());
      const ids = renderedIds();
      expect(ids.indexOf('password-input')).toBeLessThan(ids.indexOf('login-error-banner'));
      expect(ids.indexOf('login-error-banner')).toBeLessThan(ids.indexOf('sign-in-button'));
    });

    it('invalid credentials: generic message, username kept, password cleared', async () => {
      mockFetch.mockResolvedValueOnce(problem(401, 'AUTH_INVALID_CREDENTIALS'));
      await renderLogin();
      await fillAndSubmit('clerk', 'wrong');
      await waitFor(() =>
        expect(screen.getByText('Username or password is incorrect.')).toBeTruthy(),
      );
      expect(screen.getByTestId('username-input').props.value).toBe('clerk');
      expect(screen.getByTestId('password-input').props.value).toBe('');
    });

    it('rate limited: banner counts down in seconds and Sign in stays disabled until it ends', async () => {
      mockFetch.mockResolvedValueOnce(problem(429, 'AUTH_RATE_LIMITED', { 'Retry-After': '3' }));
      await renderLogin();
      await fillAndSubmit('clerk', 'secret');
      await waitFor(() =>
        expect(screen.getByText('Too many attempts. Try again in 3 seconds.')).toBeTruthy(),
      );
      expect(screen.getByTestId('sign-in-button').props.accessibilityState.disabled).toBe(true);
      await act(async () => {
        jest.advanceTimersByTime(1000);
      });
      expect(screen.getByText('Too many attempts. Try again in 2 seconds.')).toBeTruthy();
      await act(async () => {
        jest.advanceTimersByTime(2000);
      });
      expect(screen.getByTestId('sign-in-button').props.accessibilityState.disabled).toBe(false);
    });

    it('service unreachable: approved copy, a Retry action, typed values kept', async () => {
      mockFetch.mockRejectedValueOnce(new TypeError('Network request failed'));
      await renderLogin();
      await fillAndSubmit('clerk', 'secret');
      await waitFor(() =>
        expect(
          screen.getByText("Can't reach the service. Check your connection and try again."),
        ).toBeTruthy(),
      );
      expect(screen.getByLabelText('Retry')).toBeTruthy();
      expect(screen.getByTestId('username-input').props.value).toBe('clerk');
    });

    it('restoring a session shows a form-shaped skeleton, not the form', async () => {
      mockSecureStore.getItemAsync.mockImplementationOnce(
        () => new Promise<string | null>(() => undefined),
      );
      await renderLogin();
      // 200 ms rule: a fast check never flashes a skeleton.
      expect(screen.queryByTestId('login-skeleton')).toBeNull();
      expect(screen.queryByTestId('sign-in-button')).toBeNull();
      await act(async () => {
        jest.advanceTimersByTime(250);
      });
      expect(screen.getByTestId('login-skeleton')).toBeTruthy();
      expect(screen.queryByTestId('sign-in-button')).toBeNull();
    });

    it('CONTROL: once the session check finishes the form replaces the skeleton', async () => {
      await renderLogin();
      expect(screen.queryByTestId('login-skeleton')).toBeNull();
      expect(screen.getByTestId('sign-in-button')).toBeTruthy();
    });

    it('CONTROL: fields are read-only while signing in', async () => {
      mockFetch.mockImplementationOnce(() => new Promise<Response>(() => undefined));
      await renderLogin();
      await fillAndSubmit('clerk', 'secret');
      expect(screen.getByTestId('username-input').props.editable).toBe(false);
      expect(screen.getByTestId('password-input').props.editable).toBe(false);
    });
  });

  describe('copy and excluded features', () => {
    it('shows the approved help line and no forgot-password text', async () => {
      await renderLogin();
      expect(screen.getByTestId('help-line')).toBeTruthy();
      expect(
        screen.getByText('Need help signing in? Contact your company administrator.'),
      ).toBeTruthy();
      expect(screen.queryByText(/forgot/i)).toBeNull();
    });

    it('has no create account, sign up, remember me, Apple or Google button (Google arrives with T04G)', async () => {
      await renderLogin();
      expect(screen.queryByText(/create account|sign up|remember me|apple/i)).toBeNull();
      expect(screen.queryByText(/continue with google/i)).toBeNull();
    });
  });

  describe('theme chooser (dev and preview only)', () => {
    it('CONTROL: shows the chooser in a development build', async () => {
      await renderLogin();
      expect(screen.getByTestId('theme-option-system')).toBeTruthy();
    });

    it('hides the chooser in a release build', async () => {
      const scope = globalThis as { __DEV__?: boolean };
      const previous = scope.__DEV__;
      scope.__DEV__ = false;
      try {
        await renderLogin();
        expect(screen.queryByTestId('theme-option-system')).toBeNull();
        expect(screen.queryByTestId('theme-option-dark')).toBeNull();
      } finally {
        scope.__DEV__ = previous;
      }
    });
  });

  describe('haptics (light tick on press and on errors, never blocking)', () => {
    it('ticks lightly on the Sign in press and again on a failed sign in', async () => {
      mockFetch.mockResolvedValueOnce(problem(401, 'AUTH_INVALID_CREDENTIALS'));
      await renderLogin();
      await fillAndSubmit('clerk', 'wrong');
      await waitFor(() => expect(screen.getByTestId('login-error-banner')).toBeTruthy());
      expect(haptics.impactAsync).toHaveBeenCalledWith(haptics.ImpactFeedbackStyle.Light);
      expect(haptics.impactAsync.mock.calls.length).toBeGreaterThanOrEqual(2);
    });

    it('a haptics failure never blocks sign in or hides the error', async () => {
      haptics.impactAsync.mockRejectedValue(new Error('haptics unavailable'));
      mockFetch.mockResolvedValueOnce(problem(401, 'AUTH_INVALID_CREDENTIALS'));
      await renderLogin();
      await fillAndSubmit('clerk', 'wrong');
      await waitFor(() =>
        expect(screen.getByText('Username or password is incorrect.')).toBeTruthy(),
      );
      expect(haptics.impactAsync).toHaveBeenCalled();
    });
  });

  describe('field behaviour (final sign-off)', () => {
    it('CONTROL: Username key is Next and Password key is Go (submits directly)', async () => {
      await renderLogin();
      expect(screen.getByTestId('username-input').props.returnKeyType).toBe('next');
      expect(screen.getByTestId('password-input').props.returnKeyType).toBe('go');
    });

    it('autofills as a username, not an email address', async () => {
      await renderLogin();
      expect(screen.getByTestId('username-input').props.textContentType).toBe('username');
      expect(screen.getByTestId('username-input').props.autoComplete).toBe('username');
    });

    it('shows a clear button only while the username has text, then clears it', async () => {
      await renderLogin();
      expect(screen.queryByTestId('username-clear')).toBeNull();
      await fireEvent.changeText(screen.getByTestId('username-input'), 'clerk');
      const clear = screen.getByTestId('username-clear');
      expect(clear.props.accessibilityLabel).toBe('Clear username');
      const style = StyleSheet.flatten(clear.props.style) as Record<string, number>;
      expect(
        Math.min(style.minWidth ?? style.width, style.minHeight ?? style.height),
      ).toBeGreaterThanOrEqual(44);
      await fireEvent.press(clear);
      expect(screen.getByTestId('username-input').props.value).toBe('');
      expect(screen.queryByTestId('username-clear')).toBeNull();
    });

    it('validates on blur, not while typing', async () => {
      await renderLogin();
      const username = screen.getByTestId('username-input');
      await fireEvent(username, 'focus');
      await fireEvent.changeText(username, 'a');
      await fireEvent.changeText(username, '');
      expect(screen.queryByText('Username is required.')).toBeNull();
      await fireEvent(username, 'blur');
      expect(
        within(screen.getByTestId('username-helper')).getByText('Username is required.'),
      ).toBeTruthy();
      await fireEvent.changeText(username, 'clerk');
      expect(screen.queryByText('Username is required.')).toBeNull();
    });

    it('does not apply an email-format check to the username (ERP usernames are not emails)', async () => {
      await renderLogin();
      const username = screen.getByTestId('username-input');
      await fireEvent(username, 'focus');
      await fireEvent.changeText(username, 'textile_operator');
      await fireEvent(username, 'blur');
      expect(screen.queryByText(/email/i)).toBeNull();
      expect(screen.queryByText('Username is required.')).toBeNull();
    });

    it('focus gives the field a 1.5 dp border', async () => {
      await renderLogin();
      await fireEvent(screen.getByTestId('username-input'), 'focus');
      const style = StyleSheet.flatten(screen.getByTestId('username-field').props.style) as {
        borderWidth?: number;
      };
      expect(style.borderWidth).toBe(1.5);
    });

    it('the Sign in button keeps its height while it morphs to a disabled Signing in state', async () => {
      mockFetch.mockImplementationOnce(() => new Promise<Response>(() => undefined));
      await renderLogin();
      const heightBefore = (styleOf('sign-in-button').minHeight ??
        styleOf('sign-in-button').height) as number;
      await fillAndSubmit('clerk', 'secret');
      expect(screen.getByText('Signing in...')).toBeTruthy();
      expect(screen.getByTestId('sign-in-button').props.accessibilityState.disabled).toBe(true);
      const heightAfter = (styleOf('sign-in-button').minHeight ??
        styleOf('sign-in-button').height) as number;
      expect(heightAfter).toBe(heightBefore);
      expect(heightBefore).toBeGreaterThanOrEqual(56);
    });

    it('iOS: dragging dismisses the keyboard interactively', async () => {
      await renderLogin();
      expect(screen.getByTestId('login-scroll').props.keyboardDismissMode).toBe('interactive');
    });

    it('ticks lightly when the password visibility toggle is pressed', async () => {
      await renderLogin();
      haptics.impactAsync.mockClear();
      await fireEvent.press(screen.getByTestId('password-visibility-toggle'));
      expect(haptics.impactAsync).toHaveBeenCalledWith(haptics.ImpactFeedbackStyle.Light);
    });
  });

  describe('real-world input', () => {
    it('CONTROL: trims pasted whitespace and newlines from the username and never alters regional digits', async () => {
      mockFetch.mockResolvedValueOnce(problem(401, 'AUTH_INVALID_CREDENTIALS'));
      await renderLogin();
      await fillAndSubmit('  clerk\u0AE7\u0AE8\u0AE9 \n', 'secret');
      await waitFor(() => expect(mockFetch).toHaveBeenCalledTimes(1));
      const body = String((mockFetch.mock.calls[0][1] as { body: string }).body);
      expect(body).toContain('"username":"clerk\u0AE7\u0AE8\u0AE9"');
    });

    it('CONTROL: caps pasted input length on both fields', async () => {
      await renderLogin();
      expect(screen.getByTestId('username-input').props.maxLength).toBe(150);
      expect(screen.getByTestId('password-input').props.maxLength).toBe(256);
    });
  });
});
