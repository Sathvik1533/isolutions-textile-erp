import React from 'react';
import { AccessibilityInfo, Appearance, BackHandler, Platform } from 'react-native';
import { fireEvent, render, screen, waitFor } from '@testing-library/react-native';

import LoginScreen from '../app/index';
import RootLayout from '../app/_layout';
import { AuthProvider } from '../src/auth/AuthContext';
import { sessionManager } from '../src/auth/sessionManager';
import {
  formatDeviceLabel,
  getBottomClearance,
  getPlatformAdapter,
  registerHardwareBackHandler,
} from '../src/theme/platform';
import { ThemeProvider } from '../src/theme/ThemeContext';
import { mockSecureStoreBacking } from '../jest.setup';
import { makeFakeJwt } from './auth.test';

const mockCapturedStackScreenOptions: Record<string, unknown>[] = [];
const mockLocalRouter = {
  push: jest.fn(),
  replace: jest.fn(),
  back: jest.fn(),
  canGoBack: jest.fn(() => false),
};

jest.mock('expo-router', () => {
  // eslint-disable-next-line @typescript-eslint/no-require-imports
  const mockReact = require('react') as typeof import('react');
  // eslint-disable-next-line @typescript-eslint/no-require-imports
  const mockRn = require('react-native') as typeof import('react-native');

  return {
    useRouter: () => mockLocalRouter,
    usePathname: () => '/',
    useLocalSearchParams: () => ({}),
    useFocusEffect: jest.fn((cb: () => void | (() => void)) => {
      mockReact.useEffect(cb, [cb]);
    }),
    Redirect: ({ href }: { href: string }) =>
      mockReact.createElement(mockRn.View, { testID: 'redirect', accessibilityLabel: href }),
    Stack: Object.assign(
      ({
        children,
        screenOptions,
      }: {
        children?: React.ReactNode;
        screenOptions?: Record<string, unknown>;
      }) => {
        if (screenOptions) {
          mockCapturedStackScreenOptions.push(screenOptions);
        }
        return mockReact.createElement(mockRn.View, { testID: 'expo-stack' }, children);
      },
      {
        Screen: () => null,
      },
    ),
    Tabs: Object.assign(
      ({ children }: { children?: React.ReactNode }) =>
        mockReact.createElement(mockRn.View, { testID: 'expo-tabs' }, children),
      {
        Screen: () => null,
      },
    ),
  };
});

function jsonResponse(status: number, body: unknown): Response {
  return {
    ok: status >= 200 && status < 300,
    status,
    headers: new Headers({ 'content-type': 'application/json' }),
    json: async () => body,
    text: async () => JSON.stringify(body),
    clone() {
      return jsonResponse(status, body);
    },
  } as unknown as Response;
}

describe('formatDeviceLabel, safe-area/back helpers & iOS/Android parity', () => {
  const mockFetch = jest.fn();
  let originalFetch: typeof fetch;

  beforeEach(async () => {
    mockCapturedStackScreenOptions.length = 0;
    jest.clearAllMocks();
    mockFetch.mockReset();
    mockSecureStoreBacking.clear();
    originalFetch = globalThis.fetch;
    globalThis.fetch = mockFetch as unknown as typeof fetch;
    await sessionManager.logout();
    mockSecureStoreBacking.clear();
    jest.spyOn(AccessibilityInfo, 'announceForAccessibility').mockImplementation(jest.fn());
    jest.spyOn(AccessibilityInfo, 'isReduceMotionEnabled').mockResolvedValue(false);
    jest.spyOn(AccessibilityInfo, 'addEventListener').mockReturnValue({
      remove: jest.fn(),
    } as never);
    jest.spyOn(Appearance, 'getColorScheme').mockReturnValue('light');
  });

  afterEach(() => {
    globalThis.fetch = originalFetch;
    jest.restoreAllMocks();
  });

  it('formats clean, bounded, PII-free device labels for iOS and Android', () => {
    expect(formatDeviceLabel('ios', { isSimulator: true })).toBe('iOS Simulator');
    expect(formatDeviceLabel('ios', { interfaceIdiom: 'pad' })).toBe('iOS iPad');
    expect(formatDeviceLabel('ios', {})).toBe('iOS Device');

    expect(formatDeviceLabel('android', { Brand: 'google', Model: 'sdk_gphone64_arm64' })).toBe(
      'Android Emulator',
    );
    expect(formatDeviceLabel('android', { Model: 'Pixel 8' })).toBe('Android Pixel 8');

    // Strips PII/possessives/emails/serials
    expect(formatDeviceLabel('android', { Model: "Ramesh's Phone" })).toBe('Android Device');
    expect(formatDeviceLabel('android', { Model: 'user@example.com' })).toBe('Android Device');
    expect(formatDeviceLabel('android', { Model: 'IMEI1234567890' })).toBe('Android Device');

    const longLabel = formatDeviceLabel('android', {
      Model: 'SuperLongManufacturerModelIdentifierExceedingNormalBounds12345',
    });
    expect(longLabel.length).toBeLessThanOrEqual(48);
  });

  it('computes safe-area bottom clearance and hardware-back handler parity per OS', () => {
    const androidPlatform = jest.replaceProperty(Platform, 'OS', 'android');
    expect(getBottomClearance(24)).toBe(24);
    expect(getBottomClearance(-10)).toBe(0);

    const removeMock = jest.fn();
    const backSpy = jest.spyOn(BackHandler, 'addEventListener').mockReturnValue({
      remove: removeMock,
    } as never);

    const cleanupAndroid = registerHardwareBackHandler(() => true);
    expect(backSpy).toHaveBeenCalledWith('hardwareBackPress', expect.any(Function));
    cleanupAndroid();
    expect(removeMock).toHaveBeenCalledTimes(1);
    androidPlatform.restore();

    backSpy.mockClear();
    const iosPlatform = jest.replaceProperty(Platform, 'OS', 'ios');
    expect(getBottomClearance(34)).toBe(50);
    expect(getPlatformAdapter().getBottomClearance(0)).toBe(16);

    const cleanupIos = registerHardwareBackHandler(() => true);
    expect(backSpy).not.toHaveBeenCalled();
    cleanupIos();
    iosPlatform.restore();
  });

  it('wires platformAdapter.formatDeviceLabel() into LoginScreen login payload', async () => {
    const iosPlatform = jest.replaceProperty(Platform, 'OS', 'ios');
    const access = makeFakeJwt({ sid: 'sid-device-label' });
    mockFetch.mockResolvedValueOnce(
      jsonResponse(200, {
        access,
        refresh: 'ref-dl-1',
        token_type: 'Bearer',
        expires_in: 300,
      }),
    );

    await render(
      <ThemeProvider initialMode="light">
        <AuthProvider>
          <LoginScreen />
        </AuthProvider>
      </ThemeProvider>,
    );

    await fireEvent.changeText(screen.getByTestId('username-input'), 'operator1');
    await fireEvent.changeText(screen.getByTestId('password-input'), 'secret123');
    await fireEvent.press(screen.getByTestId('sign-in-button'));

    await waitFor(() => {
      expect(mockFetch).toHaveBeenCalledTimes(1);
    });
    const [, init] = mockFetch.mock.calls[0] as [string, RequestInit];
    const body = JSON.parse(String(init.body)) as Record<string, unknown>;
    expect(body.device_label).toBe('iOS Device');
    iosPlatform.restore();
  });

  it('wires platformAdapter.edgeSwipeBack -> Stack screenOptions.gestureEnabled per OS', async () => {
    const iosPlatform = jest.replaceProperty(Platform, 'OS', 'ios');
    await render(<RootLayout />);
    expect(mockCapturedStackScreenOptions.at(-1)?.gestureEnabled).toBe(true);
    iosPlatform.restore();

    mockCapturedStackScreenOptions.length = 0;
    const androidPlatform = jest.replaceProperty(Platform, 'OS', 'android');
    await render(<RootLayout />);
    expect(mockCapturedStackScreenOptions.at(-1)?.gestureEnabled).toBe(false);
    androidPlatform.restore();
  });
});
