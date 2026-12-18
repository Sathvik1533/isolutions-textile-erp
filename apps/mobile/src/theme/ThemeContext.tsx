import React, { createContext, useContext, useEffect, useMemo, useState } from 'react';
import { AccessibilityInfo, Platform, useColorScheme } from 'react-native';
import {
  tokens,
  type ColorPalette,
  type DesignTokens,
  type ResolvedThemeMode,
  type ThemeMode,
} from '@isolutions/design-tokens';

export interface ThemeContextValue {
  readonly mode: ThemeMode;
  readonly resolvedMode: ResolvedThemeMode;
  readonly setMode: (nextMode: ThemeMode) => void;
  readonly palette: ColorPalette;
  readonly tokens: DesignTokens;
  readonly reduceMotion: boolean;
  readonly minTouchTarget: number;
}

const ThemeContext = createContext<ThemeContextValue | null>(null);

export interface ThemeProviderProps {
  readonly children: React.ReactNode;
  readonly initialMode?: ThemeMode;
}

export function ThemeProvider({ children, initialMode = 'system' }: ThemeProviderProps) {
  const systemScheme = useColorScheme();
  const [mode, setMode] = useState<ThemeMode>(initialMode);
  const [reduceMotion, setReduceMotion] = useState<boolean>(false);

  useEffect(() => {
    let active = true;
    AccessibilityInfo.isReduceMotionEnabled()
      .then((enabled) => {
        if (active) {
          setReduceMotion(Boolean(enabled));
        }
      })
      .catch(() => {
        // Default to false when accessibility query is unavailable.
      });

    const subscription = AccessibilityInfo.addEventListener('reduceMotionChanged', (enabled) => {
      setReduceMotion(Boolean(enabled));
    });

    return () => {
      active = false;
      subscription.remove();
    };
  }, []);

  const resolvedMode: ResolvedThemeMode = useMemo(() => {
    if (mode === 'light' || mode === 'dark') {
      return mode;
    }
    return systemScheme === 'dark' ? 'dark' : 'light';
  }, [mode, systemScheme]);

  const minTouchTarget =
    Platform.OS === 'android' ? tokens.touch.minTargetAndroid : tokens.touch.minTargetIos;

  const value = useMemo<ThemeContextValue>(
    () => ({
      mode,
      resolvedMode,
      setMode,
      palette: tokens.colors[resolvedMode],
      tokens,
      reduceMotion,
      minTouchTarget,
    }),
    [mode, resolvedMode, reduceMotion, minTouchTarget],
  );

  return <ThemeContext.Provider value={value}>{children}</ThemeContext.Provider>;
}

export function useTheme(): ThemeContextValue {
  const ctx = useContext(ThemeContext);
  if (!ctx) {
    throw new Error('useTheme must be used inside ThemeProvider');
  }
  return ctx;
}
