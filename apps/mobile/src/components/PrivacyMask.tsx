import React, { useEffect, useState } from 'react';
import { AppState, StyleSheet, Text, View } from 'react-native';
import { brand } from '@isolutions/design-tokens';
import { Lock } from 'lucide-react-native';

import { getPlatformAdapter } from '@/theme/platform';
import { useTheme } from '@/theme/ThemeContext';

export interface PrivacyMaskProps {
  readonly forceVisible?: boolean;
}

function isMaskedAppState(state: string | null | undefined): boolean {
  return state === 'inactive' || state === 'background';
}

export function PrivacyMask({ forceVisible = false }: PrivacyMaskProps) {
  const { palette, tokens } = useTheme();
  const [appState, setAppState] = useState<string>(() => AppState.currentState ?? 'active');
  const maskEnabled = getPlatformAdapter().maskOnBackground;

  useEffect(() => {
    const subscription = AppState.addEventListener('change', (nextState) => {
      setAppState(nextState);
    });
    return () => {
      subscription.remove();
    };
  }, []);

  if (!maskEnabled) {
    return null;
  }

  const visible = forceVisible || isMaskedAppState(appState);
  if (!visible) {
    return null;
  }

  return (
    <View
      testID="privacy-mask"
      accessibilityViewIsModal={true}
      importantForAccessibility="yes"
      accessibilityLabel={`${brand.name} privacy screen active`}
      style={[
        StyleSheet.absoluteFill,
        styles.overlay,
        {
          backgroundColor: palette.bg,
          padding: tokens.spacing.lg,
        },
      ]}
    >
      <View
        style={[
          styles.card,
          {
            backgroundColor: palette.surface,
            borderColor: palette.border,
            borderWidth: tokens.layout.borderWidth,
            borderRadius: tokens.radius.lg,
            padding: tokens.spacing.xl,
            gap: tokens.spacing.md,
            maxWidth: tokens.layout.maxFormWidth,
          },
        ]}
      >
        <Lock size={tokens.layout.iconSizeLg} color={palette.primary} />
        <Text
          style={{
            color: palette.text,
            fontSize: tokens.typography.heading.fontSize,
            lineHeight: tokens.typography.heading.lineHeight,
            fontWeight: tokens.typography.heading.fontWeight,
          }}
        >
          {brand.name}
        </Text>
        <Text
          style={{
            color: palette.textMuted,
            fontSize: tokens.typography.body.fontSize,
            lineHeight: tokens.typography.body.lineHeight,
            fontWeight: tokens.typography.body.fontWeight,
            textAlign: 'center',
          }}
        >
          Session protected while app is in background.
        </Text>
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  overlay: {
    alignItems: 'center',
    justifyContent: 'center',
  },
  card: {
    width: '100%',
    alignItems: 'center',
  },
});
