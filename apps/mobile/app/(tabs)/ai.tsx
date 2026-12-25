import React, { useState } from 'react';
import { ActivityIndicator, Pressable, ScrollView, StyleSheet, Text, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';

import { CreditBalanceCard } from '@/components/CreditBalanceCard';
import { StateBanner } from '@/components/StateBanner';
import { useTheme } from '@/theme/ThemeContext';

type AiViewState = 'empty' | 'loading' | 'error';

const STATES: readonly { readonly id: AiViewState; readonly label: string }[] = [
  { id: 'empty', label: 'Empty' },
  { id: 'loading', label: 'Loading' },
  { id: 'error', label: 'Error' },
];

export default function AiStudioTabScreen() {
  const { palette, tokens, minTouchTarget } = useTheme();
  const [viewState, setViewState] = useState<AiViewState>('empty');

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
            AI Studio
          </Text>
          <Text
            style={{
              color: palette.textMuted,
              fontSize: tokens.typography.body.fontSize,
              lineHeight: tokens.typography.body.lineHeight,
            }}
          >
            Speak to ERP and Verified Business Intelligence arrive in a later release. This app only
            views your business data. It does not change your records.
          </Text>
        </View>

        <CreditBalanceCard />

        <View style={{ flexDirection: 'row', gap: tokens.spacing.sm }}>
          {STATES.map((item) => {
            const selected = viewState === item.id;
            return (
              <Pressable
                key={item.id}
                testID={`ai-state-${item.id}`}
                accessibilityRole="button"
                accessibilityLabel={`AI Studio ${item.label} state`}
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
            testID="ai-loading-state"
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
              Checking AI workspace capability...
            </Text>
          </View>
        ) : null}

        {viewState === 'empty' ? (
          <StateBanner
            testID="ai-empty-state"
            tone="info"
            title="AI experiences not enabled in T03"
            message="AI features remain disabled until M6 consent, credit wallet, and server orchestration are connected."
          />
        ) : null}

        {viewState === 'error' ? (
          <StateBanner
            testID="ai-error-state"
            tone="error"
            title="AI assistant unavailable"
            message="Temporarily unavailable. Deterministic reports remain usable."
            supportCode="T03-AI-503"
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
