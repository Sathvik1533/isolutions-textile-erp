import React from 'react';
import { AccessibilityInfo, Appearance } from 'react-native';
import { act, fireEvent, render, screen } from '@testing-library/react-native';
import { colors, tokens } from '@isolutions/design-tokens';

import LoginScreen from '../app/index';
import TabsLayout from '../app/(tabs)/_layout';
import HomeTabScreen from '../app/(tabs)/index';
import ReportsTabScreen from '../app/(tabs)/reports';
import AiStudioTabScreen from '../app/(tabs)/ai';
import MoreTabScreen from '../app/(tabs)/more';
import { ThemeProvider } from '../src/theme/ThemeContext';
import { mockRouter } from '../jest.setup';

async function renderWithTheme(
  ui: React.ReactElement,
  initialMode: 'system' | 'light' | 'dark' = 'light',
) {
  return render(<ThemeProvider initialMode={initialMode}>{ui}</ThemeProvider>);
}

describe('LoginScreen (T03 static UI + local states)', () => {
  beforeEach(() => {
    jest.useFakeTimers();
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
    jest.runOnlyPendingTimers();
    jest.useRealTimers();
    jest.restoreAllMocks();
  });

  it('renders ERP login hierarchy without back button when router cannot go back', async () => {
    await renderWithTheme(<LoginScreen />);

    expect(screen.getByText('I solutions.Aiii')).toBeTruthy();
    expect(screen.getByText('Welcome back')).toBeTruthy();
    expect(screen.getByText('Sign in with your ERP credentials.')).toBeTruthy();
    expect(screen.getByText('Username')).toBeTruthy();
    expect(screen.getByText('Password')).toBeTruthy();
    expect(screen.getByTestId('username-input')).toBeTruthy();
    expect(screen.getByTestId('password-input')).toBeTruthy();
    expect(screen.getByTestId('password-reset-placeholder')).toBeTruthy();
    expect(screen.getByTestId('sign-in-button')).toBeTruthy();
    expect(screen.queryByTestId('back-button')).toBeNull();
  });

  it('renders conditional back button only when router.canGoBack() is true', async () => {
    mockRouter.canGoBack.mockReturnValue(true);
    await renderWithTheme(<LoginScreen />);

    const backButton = screen.getByTestId('back-button');
    expect(backButton).toBeTruthy();
    await fireEvent.press(backButton);
    expect(mockRouter.back).toHaveBeenCalledTimes(1);
  });

  it('toggles password visibility with accessible label and minimum touch target', async () => {
    await renderWithTheme(<LoginScreen />);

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
    await renderWithTheme(<LoginScreen />);

    await fireEvent.press(screen.getByTestId('sign-in-button'));

    expect(screen.getByText('Username is required.')).toBeTruthy();
    expect(screen.getByText('Password is required.')).toBeTruthy();
    expect(AccessibilityInfo.announceForAccessibility).toHaveBeenCalledWith(
      'Please enter your username and password.',
    );
    expect(mockRouter.replace).not.toHaveBeenCalled();
  });

  it('prevents double-tap while loading and navigates to (tabs) on mock success', async () => {
    await renderWithTheme(<LoginScreen />);

    await fireEvent.changeText(screen.getByTestId('username-input'), 'textile_operator');
    await fireEvent.changeText(screen.getByTestId('password-input'), 'demo-secret-123');

    const signInButton = screen.getByTestId('sign-in-button');
    await fireEvent.press(signInButton);

    expect(screen.getByText('Signing in...')).toBeTruthy();
    expect(screen.getByTestId('button-loading-indicator')).toBeTruthy();
    expect(screen.getByTestId('sign-in-button').props.accessibilityState).toEqual({
      disabled: true,
      busy: true,
    });

    // Second tap while loading must not schedule a duplicate navigation.
    await fireEvent.press(screen.getByTestId('sign-in-button'));

    await act(async () => {
      jest.advanceTimersByTime(tokens.motion.slow);
    });

    expect(mockRouter.replace).toHaveBeenCalledTimes(1);
    expect(mockRouter.replace).toHaveBeenCalledWith('/(tabs)');
  });

  it('shows mock invalid credentials error state and supports manual retry', async () => {
    await renderWithTheme(<LoginScreen />);

    await fireEvent.changeText(screen.getByTestId('username-input'), 'invalid');
    await fireEvent.changeText(screen.getByTestId('password-input'), 'wrong');
    await fireEvent.press(screen.getByTestId('sign-in-button'));

    await act(async () => {
      jest.advanceTimersByTime(tokens.motion.slow);
    });

    expect(screen.getByTestId('login-error-banner')).toBeTruthy();
    expect(screen.getByText('Username or password is incorrect.')).toBeTruthy();
    expect(screen.getByText('Support code: T03-MOCK-401')).toBeTruthy();
    expect(mockRouter.replace).not.toHaveBeenCalled();

    // Update username and retry via banner action.
    await fireEvent.changeText(screen.getByTestId('username-input'), 'valid_user');
    await fireEvent.press(screen.getByLabelText('Try again'));

    await act(async () => {
      jest.advanceTimersByTime(tokens.motion.slow);
    });

    expect(mockRouter.replace).toHaveBeenCalledWith('/(tabs)');
  });

  it('shows mock unavailable error state for service outage preview', async () => {
    await renderWithTheme(<LoginScreen />);

    await fireEvent.changeText(screen.getByTestId('username-input'), 'unavailable');
    await fireEvent.changeText(screen.getByTestId('password-input'), 'any');
    await fireEvent.press(screen.getByTestId('sign-in-button'));

    await act(async () => {
      jest.advanceTimersByTime(tokens.motion.slow);
    });

    expect(screen.getByText('Temporarily unavailable. Try again shortly.')).toBeTruthy();
    expect(screen.getByText('Support code: T03-MOCK-503')).toBeTruthy();
  });

  it('switches themes cleanly between System, Light, and Dark', async () => {
    await renderWithTheme(<LoginScreen />, 'light');

    const lightBtn = screen.getByTestId('theme-option-light');
    expect(lightBtn.props.accessibilityState).toEqual({ selected: true });
    expect(screen.getByTestId('sign-in-button')).toBeTruthy();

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
});

describe('4-tab shell placeholders (T03)', () => {
  beforeEach(() => {
    jest.clearAllMocks();
    jest.spyOn(AccessibilityInfo, 'isReduceMotionEnabled').mockResolvedValue(false);
    jest.spyOn(AccessibilityInfo, 'addEventListener').mockReturnValue({
      remove: jest.fn(),
    } as never);
  });

  afterEach(() => {
    jest.restoreAllMocks();
  });

  it('renders TabsLayout and Home ready/loading/empty/error states with tabular-nums sample', async () => {
    await renderWithTheme(<TabsLayout />);
    expect(screen.getByTestId('expo-tabs')).toBeTruthy();

    await renderWithTheme(<HomeTabScreen />);
    expect(screen.getByTestId('home-ready-state')).toBeTruthy();
    expect(screen.getByText('Sample length: 534.25 m')).toBeTruthy();
    expect(screen.getByText('Sample amount: 12,34,567.89 INR')).toBeTruthy();

    await fireEvent.press(screen.getByTestId('home-state-loading'));
    expect(screen.getByTestId('home-loading-state')).toBeTruthy();

    await fireEvent.press(screen.getByTestId('home-state-empty'));
    expect(screen.getByTestId('home-empty-state')).toBeTruthy();

    await fireEvent.press(screen.getByTestId('home-state-error'));
    expect(screen.getByTestId('home-error-state')).toBeTruthy();
  });

  it('renders Reports and AI Studio placeholder states and More sign-out return', async () => {
    await renderWithTheme(<ReportsTabScreen />);
    expect(screen.getByTestId('reports-empty-state')).toBeTruthy();
    await fireEvent.press(screen.getByTestId('reports-state-loading'));
    expect(screen.getByTestId('reports-loading-state')).toBeTruthy();
    await fireEvent.press(screen.getByTestId('reports-state-error'));
    expect(screen.getByTestId('reports-error-state')).toBeTruthy();

    await renderWithTheme(<AiStudioTabScreen />);
    expect(screen.getByTestId('ai-empty-state')).toBeTruthy();
    await fireEvent.press(screen.getByTestId('ai-state-loading'));
    expect(screen.getByTestId('ai-loading-state')).toBeTruthy();
    await fireEvent.press(screen.getByTestId('ai-state-error'));
    expect(screen.getByTestId('ai-error-state')).toBeTruthy();

    await renderWithTheme(<MoreTabScreen />);
    expect(screen.getByText('Candidate palette pending O06')).toBeTruthy();
    await fireEvent.press(screen.getByTestId('more-theme-dark'));
    expect(screen.getByText('Appearance (active: dark)')).toBeTruthy();
    await fireEvent.press(screen.getByTestId('more-sign-out-button'));
    expect(mockRouter.replace).toHaveBeenCalledWith('/');
  });
});
