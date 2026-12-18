/* eslint-disable @typescript-eslint/no-require-imports */
import type { ReactNode } from 'react';

export const mockRouter = {
  push: jest.fn(),
  replace: jest.fn(),
  back: jest.fn(),
  canGoBack: jest.fn(() => false),
};

jest.mock('expo-router', () => {
  const mockReact = require('react') as typeof import('react');
  const mockRn = require('react-native') as typeof import('react-native');

  return {
    useRouter: () => mockRouter,
    usePathname: () => '/',
    Redirect: ({ href }: { href: string }) =>
      mockReact.createElement(mockRn.View, { testID: 'redirect', accessibilityLabel: href }),
    Stack: Object.assign(
      ({ children }: { children?: ReactNode }) =>
        mockReact.createElement(mockRn.View, { testID: 'expo-stack' }, children),
      {
        Screen: () => null,
      },
    ),
    Tabs: Object.assign(
      ({ children }: { children?: ReactNode }) =>
        mockReact.createElement(mockRn.View, { testID: 'expo-tabs' }, children),
      {
        Screen: () => null,
      },
    ),
  };
});

jest.mock('expo-status-bar', () => ({
  StatusBar: () => null,
}));

jest.mock('react-native-reanimated', () => {
  const mockRn = require('react-native') as typeof import('react-native');
  return {
    __esModule: true,
    default: {
      View: mockRn.View,
    },
    useSharedValue: (initial: unknown) => ({ value: initial }),
    useAnimatedStyle: (fn: () => Record<string, unknown>) => fn(),
    withTiming: (value: unknown) => value,
    Easing: {
      out: (fn: unknown) => fn,
      cubic: (t: number) => t,
    },
  };
});

jest.mock('lucide-react-native', () => {
  const mockReact = require('react') as typeof import('react');
  const mockRn = require('react-native') as typeof import('react-native');

  const createIcon = (name: string) => {
    const MockIcon = (props: Record<string, unknown>) =>
      mockReact.createElement(mockRn.View, {
        testID: `icon-${name}`,
        accessibilityElementsHidden: true,
        ...props,
      });
    MockIcon.displayName = name;
    return MockIcon;
  };

  return {
    ArrowLeft: createIcon('ArrowLeft'),
    Bot: createIcon('Bot'),
    Eye: createIcon('Eye'),
    EyeOff: createIcon('EyeOff'),
    FileBarChart2: createIcon('FileBarChart2'),
    Home: createIcon('Home'),
    Lock: createIcon('Lock'),
    Menu: createIcon('Menu'),
    User: createIcon('User'),
    AlertCircle: createIcon('AlertCircle'),
    CheckCircle2: createIcon('CheckCircle2'),
    Info: createIcon('Info'),
  };
});
