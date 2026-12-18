import React from 'react';
import { Pressable, ScrollView, StyleSheet, Text, View } from 'react-native';
import { useRouter } from 'expo-router';
import { SafeAreaView } from 'react-native-safe-area-context';
import type { ThemeMode } from '@isolutions/design-tokens';

import { Button } from '@/components/Button';
import { StateBanner } from '@/components/StateBanner';
import { useTheme } from '@/theme/ThemeContext';

const THEME_OPTIONS: readonly { readonly mode: ThemeMode; readonly label: string }[] = [
  { mode: 'system', label: 'System' },
  { mode: 'light', label: 'Light' },
  { mode: 'dark', label: 'Dark' },
];

export default function MoreTabScreen() {
  const router = useRouter();
  const { mode, resolvedMode, setMode, palette, tokens, minTouchTarget } = useTheme();

  return (
    <SafeAreaView edges={['bottom']} style={[styles.safeArea, { backgroundColor: palette.bg }]}>
      <ScrollView contentContainerStyle={{ padding: tokens.spacing.lg, gap: tokens.spacing.base }}>
        <View style={{ gap: tokens.spacing.xs }}>
          <Text
            accessibilityRole="header"
            style={{
              color: palette.text,
              fontSize: tokens.typography.title.fontSize,
              lineHeight: tokens.typography.title.lineHeight,
              fontWeight: tokens.typography.title.fontWeight,
            }}
          >
            More
          </Text>
          <Text
            style={{
              color: palette.textMuted,
              fontSize: tokens.typography.body.fontSize,
              lineHeight: tokens.typography.body.lineHeight,
            }}
          >
            Settings, appearance, admin monitoring, and session controls.
          </Text>
        </View>

        <View
          style={{
            backgroundColor: palette.surface,
            borderColor: palette.border,
            borderWidth: tokens.layout.borderWidth,
            borderRadius: tokens.radius.md,
            padding: tokens.spacing.base,
            gap: tokens.spacing.md,
          }}
        >
          <Text
            style={{
              color: palette.text,
              fontSize: tokens.typography.bodyStrong.fontSize,
              lineHeight: tokens.typography.bodyStrong.lineHeight,
              fontWeight: tokens.typography.bodyStrong.fontWeight,
            }}
          >
            Appearance (active: {resolvedMode})
          </Text>
          <View style={{ flexDirection: 'row', gap: tokens.spacing.sm }}>
            {THEME_OPTIONS.map((option) => {
              const selected = mode === option.mode;
              return (
                <Pressable
                  key={option.mode}
                  testID={`more-theme-${option.mode}`}
                  accessibilityRole="button"
                  accessibilityLabel={`Switch theme to ${option.label}`}
                  accessibilityState={{ selected }}
                  onPress={() => setMode(option.mode)}
                  style={{
                    flex: 1,
                    minHeight: minTouchTarget,
                    borderRadius: tokens.radius.pill,
                    backgroundColor: selected ? palette.primary : palette.bg,
                    borderWidth: tokens.layout.borderWidth,
                    borderColor: selected ? palette.primary : palette.border,
                    alignItems: 'center',
                    justifyContent: 'center',
                  }}
                >
                  <Text
                    style={{
                      color: selected ? palette.onPrimary : palette.text,
                      fontSize: tokens.typography.caption.fontSize,
                      lineHeight: tokens.typography.caption.lineHeight,
                      fontWeight: tokens.typography.bodyStrong.fontWeight,
                    }}
                  >
                    {option.label}
                  </Text>
                </Pressable>
              );
            })}
          </View>
        </View>

        <StateBanner
          tone="info"
          title="Candidate palette pending O06"
          message={`Token status: ${tokens.status}. Admin and billing tools are deferred to later milestones.`}
        />

        <Button
          testID="more-sign-out-button"
          variant="secondary"
          label="Return to sign-in"
          onPress={() => router.replace('/')}
        />
      </ScrollView>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  safeArea: {
    flex: 1,
  },
});
