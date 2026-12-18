import React, { useState } from 'react';
import { ActivityIndicator, Pressable, ScrollView, StyleSheet, Text, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';

import { StateBanner } from '@/components/StateBanner';
import { useTheme } from '@/theme/ThemeContext';

type ReportsViewState = 'empty' | 'loading' | 'error';

const STATES: readonly { readonly id: ReportsViewState; readonly label: string }[] = [
  { id: 'empty', label: 'Empty' },
  { id: 'loading', label: 'Loading' },
  { id: 'error', label: 'Error' },
];

export default function ReportsTabScreen() {
  const { palette, tokens, minTouchTarget } = useTheme();
  const [viewState, setViewState] = useState<ReportsViewState>('empty');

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
            Reports
          </Text>
          <Text
            style={{
              color: palette.textMuted,
              fontSize: tokens.typography.body.fontSize,
              lineHeight: tokens.typography.body.lineHeight,
            }}
          >
            Dynamic report catalogue, manual Search, and manifest-driven grids arrive in M3 (T12).
          </Text>
        </View>

        <View style={{ flexDirection: 'row', gap: tokens.spacing.sm }}>
          {STATES.map((item) => {
            const selected = viewState === item.id;
            return (
              <Pressable
                key={item.id}
                testID={`reports-state-${item.id}`}
                accessibilityRole="button"
                accessibilityLabel={`Reports ${item.label} state`}
                accessibilityState={{ selected }}
                onPress={() => setViewState(item.id)}
                style={{
                  minHeight: minTouchTarget,
                  paddingHorizontal: tokens.spacing.base,
                  borderRadius: tokens.radius.pill,
                  backgroundColor: selected ? palette.primary : palette.surface,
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
                  {item.label}
                </Text>
              </Pressable>
            );
          })}
        </View>

        {viewState === 'loading' ? (
          <View
            testID="reports-loading-state"
            style={{
              backgroundColor: palette.surface,
              borderColor: palette.border,
              borderWidth: tokens.layout.borderWidth,
              borderRadius: tokens.radius.md,
              padding: tokens.spacing.xl,
              alignItems: 'center',
              gap: tokens.spacing.md,
            }}
          >
            <ActivityIndicator size="small" color={palette.primary} />
            <Text
              style={{
                color: palette.textMuted,
                fontSize: tokens.typography.body.fontSize,
                lineHeight: tokens.typography.body.lineHeight,
              }}
            >
              Loading report manifests...
            </Text>
          </View>
        ) : null}

        {viewState === 'empty' ? (
          <StateBanner
            testID="reports-empty-state"
            tone="info"
            title="No reports loaded"
            message="Reports load only after explicit manual Search against an authorized company context."
          />
        ) : null}

        {viewState === 'error' ? (
          <StateBanner
            testID="reports-error-state"
            tone="error"
            title="Report service unavailable"
            message="Temporarily unavailable. Try again shortly."
            supportCode="T03-REP-503"
            actionLabel="Retry"
            onAction={() => setViewState('empty')}
          />
        ) : null}
      </ScrollView>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  safeArea: {
    flex: 1,
  },
});
