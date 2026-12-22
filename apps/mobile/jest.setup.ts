/* eslint-disable @typescript-eslint/no-require-imports */
import type { ReactNode } from 'react';
import { configure } from '@testing-library/react-native';

configure({ defaultIncludeHiddenElements: true });

export const mockRouter = {
  push: jest.fn(),
  replace: jest.fn(),
  back: jest.fn(),
  canGoBack: jest.fn(() => false),
};

export const mockUseLocalSearchParams = jest.fn<Record<string, string | string[] | undefined>, []>(
  () => ({}),
);

export const mockSecureStoreBacking = new Map<string, string>();

export const mockSecureStore = {
  WHEN_UNLOCKED: 1,
  WHEN_UNLOCKED_THIS_DEVICE_ONLY: 2,
  AFTER_FIRST_UNLOCK: 3,
  AFTER_FIRST_UNLOCK_THIS_DEVICE_ONLY: 4,
  getItemAsync: jest.fn(async (key: string) => mockSecureStoreBacking.get(key) ?? null),
  setItemAsync: jest.fn(async (key: string, value: string) => {
    mockSecureStoreBacking.set(key, value);
  }),
  deleteItemAsync: jest.fn(async (key: string) => {
    mockSecureStoreBacking.delete(key);
  }),
  isAvailableAsync: jest.fn(async () => true),
};

jest.mock('expo-secure-store', () => mockSecureStore);

jest.mock('expo-router', () => {
  const mockReact = require('react') as typeof import('react');
  const mockRn = require('react-native') as typeof import('react-native');

  return {
    useRouter: () => mockRouter,
    usePathname: () => '/',
    useLocalSearchParams: mockUseLocalSearchParams,
    useFocusEffect: jest.fn((cb: () => void | (() => void)) => {
      mockReact.useEffect(cb, [cb]);
    }),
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

jest.mock('expo-haptics', () => ({
  ImpactFeedbackStyle: { Light: 'light', Medium: 'medium', Heavy: 'heavy' },
  NotificationFeedbackType: { Success: 'success', Warning: 'warning', Error: 'error' },
  impactAsync: jest.fn(async () => undefined),
  notificationAsync: jest.fn(async () => undefined),
  selectionAsync: jest.fn(async () => undefined),
}));

jest.mock('react-native-reanimated', () => {
  const mockReact = require('react') as typeof import('react');
  const mockRn = require('react-native') as typeof import('react-native');
  return {
    __esModule: true,
    default: {
      View: mockRn.View,
    },
    useSharedValue: (initial: unknown) => {
      const ref = mockReact.useRef<{
        value: unknown;
        get: () => unknown;
        set: (next: unknown) => void;
      } | null>(null);
      if (!ref.current) {
        const sv = {
          value: initial,
          get: () => sv.value,
          set: (next: unknown) => {
            sv.value = next;
          },
        };
        ref.current = sv;
      }
      return ref.current;
    },
    useAnimatedStyle: (fn: () => Record<string, unknown>) => fn(),
    withTiming: (value: unknown) => value,
    withDelay: (_delayMs: number, value: unknown) => value,
    withSequence: (...values: unknown[]) => values.at(-1),
    withRepeat: (value: unknown) => value,
    cancelAnimation: jest.fn(),
    Easing: {
      out: (fn: unknown) => fn,
      inOut: (fn: unknown) => fn,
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
    ArrowLeftRight: createIcon('ArrowLeftRight'),
    ArrowRight: createIcon('ArrowRight'),
    Bot: createIcon('Bot'),
    Building2: createIcon('Building2'),
    Calendar: createIcon('Calendar'),
    Check: createIcon('Check'),
    ChevronDown: createIcon('ChevronDown'),
    ChevronLeft: createIcon('ChevronLeft'),
    ChevronRight: createIcon('ChevronRight'),
    ChevronUp: createIcon('ChevronUp'),
    Clock: createIcon('Clock'),
    Columns3: createIcon('Columns3'),
    Eye: createIcon('Eye'),
    EyeOff: createIcon('EyeOff'),
    FileBarChart2: createIcon('FileBarChart2'),
    FileSpreadsheet: createIcon('FileSpreadsheet'),
    FileText: createIcon('FileText'),
    FolderTree: createIcon('FolderTree'),
    GitBranch: createIcon('GitBranch'),
    Home: createIcon('Home'),
    Layers: createIcon('Layers'),
    Lock: createIcon('Lock'),
    Menu: createIcon('Menu'),
    Pin: createIcon('Pin'),
    Printer: createIcon('Printer'),
    RefreshCw: createIcon('RefreshCw'),
    RotateCcw: createIcon('RotateCcw'),
    Search: createIcon('Search'),
    ShieldAlert: createIcon('ShieldAlert'),
    SlidersHorizontal: createIcon('SlidersHorizontal'),
    Star: createIcon('Star'),
    Store: createIcon('Store'),
    Table: createIcon('Table'),
    User: createIcon('User'),
    UserCheck: createIcon('UserCheck'),
    X: createIcon('X'),
    AlertCircle: createIcon('AlertCircle'),
    CheckCircle2: createIcon('CheckCircle2'),
    Info: createIcon('Info'),
  };
});

// CR-02: react-native exposes components through lazy getters, so the first test that renders
// them pays the one-time (cold-cache) transform inside its 5 s budget. Touch them here instead.
{
  const rn = require('react-native') as Record<string, unknown>;
  for (const name of [
    'AccessibilityInfo',
    'ActivityIndicator',
    'AppState',
    'BackHandler',
    'FlatList',
    'Platform',
    'Pressable',
    'ScrollView',
    'SectionList',
    'StyleSheet',
    'Text',
    'TextInput',
    'View',
    'useColorScheme',
  ]) {
    void rn[name];
  }
}

// CR-01: shared in-flight reads are module-global; never let one test's request feed the next.
afterEach(() => {
  (
    require('./src/network/resilientFetch') as typeof import('./src/network/resilientFetch')
  ).clearInFlightRequests();
});
