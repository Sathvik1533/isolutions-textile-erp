/* Real-world scenarios for the T03 preview (review, 18 Dec 2026). Each test names the situation it models. */
import React from 'react';
import { AccessibilityInfo, Appearance } from 'react-native';
import { act, fireEvent, render, screen } from '@testing-library/react-native';
import { tokens } from '@isolutions/design-tokens';

import LoginScreen from '../app/index';
import TabsLayout from '../app/(tabs)/_layout';
import { ThemeProvider } from '../src/theme/ThemeContext';
import { mockRouter } from '../jest.setup';

const globals = globalThis as { __DEV__?: boolean };
let originalDev: boolean | undefined;

async function renderWithTheme(ui: React.ReactElement) {
  return render(<ThemeProvider initialMode="light">{ui}</ThemeProvider>);
}

beforeEach(() => {
  jest.useFakeTimers();
  jest.clearAllMocks();
  originalDev = globals.__DEV__;
  mockRouter.canGoBack.mockReturnValue(false);
  jest.spyOn(AccessibilityInfo, 'announceForAccessibility').mockImplementation(jest.fn());
  jest.spyOn(AccessibilityInfo, 'isReduceMotionEnabled').mockResolvedValue(false);
  jest.spyOn(AccessibilityInfo, 'addEventListener').mockReturnValue({ remove: jest.fn() } as never);
  jest.spyOn(Appearance, 'getColorScheme').mockReturnValue('light');
});

afterEach(() => {
  globals.__DEV__ = originalDev;
  jest.runOnlyPendingTimers();
  jest.useRealTimers();
  jest.restoreAllMocks();
});

describe('a release build before the real login exists (T04)', () => {
  it('sends anyone who opens the tabs by deep link back to the login, and shows no sample figures', async () => {
    globals.__DEV__ = false;
    await renderWithTheme(<TabsLayout />);

    expect(screen.getByTestId('redirect').props.accessibilityLabel).toBe('/');
    expect(screen.queryByTestId('expo-tabs')).toBeNull();
    expect(screen.queryByText(/534\.25/)).toBeNull();
    expect(screen.queryByText(/12,34,567\.89/)).toBeNull();
  });

  it('control: a preview build still shows the tabs, so the guard above can really fail', async () => {
    globals.__DEV__ = true;
    await renderWithTheme(<TabsLayout />);

    expect(screen.getByTestId('expo-tabs')).toBeTruthy();
    expect(screen.queryByTestId('redirect')).toBeNull();
  });
});

describe('a clerk using the login screen', () => {
  it('cannot paste a huge value into the fields: they declare a size limit', async () => {
    await renderWithTheme(<LoginScreen />);

    expect(screen.getByTestId('username-input').props.maxLength).toBe(64);
    expect(screen.getByTestId('password-input').props.maxLength).toBe(128);
  });

  it('signs in with a Gujarati username that was pasted with spaces around it', async () => {
    globals.__DEV__ = true;
    await renderWithTheme(<LoginScreen />);

    await fireEvent.changeText(
      screen.getByTestId('username-input'),
      '  \u0a95\u0acd\u0ab2\u0ab0\u0acd\u0a995  ',
    );
    await fireEvent.changeText(screen.getByTestId('password-input'), 'pa55 with spaces');
    await fireEvent.press(screen.getByTestId('sign-in-button'));
    await act(async () => {
      jest.advanceTimersByTime(tokens.motion.slow);
    });

    expect(mockRouter.replace).toHaveBeenCalledWith('/(tabs)');
  });

  it('is told the username is required when only spaces were typed', async () => {
    await renderWithTheme(<LoginScreen />);

    await fireEvent.changeText(screen.getByTestId('username-input'), '     ');
    await fireEvent.changeText(screen.getByTestId('password-input'), 'secret');
    await fireEvent.press(screen.getByTestId('sign-in-button'));

    expect(screen.getByText('Username is required.')).toBeTruthy();
    expect(mockRouter.replace).not.toHaveBeenCalled();
  });

  it('keeps the typed password out of every label, hint, banner and log, even after a failed sign-in', async () => {
    globals.__DEV__ = true;
    const password = 'Zx9!-never-show-this';
    const logs = [
      jest.spyOn(console, 'log'),
      jest.spyOn(console, 'warn'),
      jest.spyOn(console, 'error'),
    ];
    await renderWithTheme(<LoginScreen />);

    await fireEvent.changeText(screen.getByTestId('username-input'), 'invalid');
    await fireEvent.changeText(screen.getByTestId('password-input'), password);
    await fireEvent.press(screen.getByTestId('password-visibility-toggle'));
    await fireEvent.press(screen.getByTestId('sign-in-button'));
    await act(async () => {
      jest.advanceTimersByTime(tokens.motion.slow);
    });

    expect(screen.getByText('Username or password is incorrect.')).toBeTruthy(); // the failure really happened
    const tree = JSON.stringify(screen.toJSON());
    const occurrences = tree.split(password).length - 1;
    expect(occurrences).toBeLessThanOrEqual(1); // only the input's own value; never a label, hint or banner
    expect(tree).not.toMatch(new RegExp(`accessibility[A-Za-z]*":"[^"]*${password}`));
    for (const spy of logs) {
      expect(JSON.stringify(spy.mock.calls)).not.toContain(password);
    }
  });
});
