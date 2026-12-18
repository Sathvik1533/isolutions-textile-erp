import React, { useState } from 'react';
import { ActivityIndicator, Pressable, ScrollView, StyleSheet, Text, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';

import { StateBanner } from '@/components/StateBanner';
import { useTheme } from '@/theme/ThemeContext';

type ShellViewState = 'ready' | 'loading' | 'empty' | 'error';

const VIEW_STATES: readonly { readonly id: ShellViewState; readonly label: string }[] = [
  { id: 'ready', label: 'Ready' },
  { id: 'loading', label: 'Loading' },
  { id: 'empty', label: 'Empty' },
  { id: 'error', label: 'Error' },
];

export default function HomeTabScreen() {
  const { palette, tokens, minTouchTarget } = useTheme();
  const [viewState, setViewState] = useState<ShellViewState>('ready');

  return (
    <SafeAreaView edges={['bottom']} style={[styles.safeArea, { backgroundColor: palette.bg }]}>
      <ScrollView
        contentContainerStyle={{
          padding: tokens.spacing.lg,
          gap: tokens.spacing.base,
        }}
      >
        <View style={{ gap: tokens.spacing.xs }}>
          <Text
            style={{
              color: palette.info,
              fontSize: tokens.typography.caption.fontSize,
              lineHeight: tokens.typography.caption.lineHeight,
              fontWeight: tokens.typography.bodyStrong.fontWeight,
            }}
          >
            I solutions.Aiii · T03 UI Shell
          </Text>
          <Text
            accessibilityRole="header"
            style={{
              color: palette.text,
              fontSize: tokens.typography.title.fontSize,
              lineHeight: tokens.typography.title.lineHeight,
              fontWeight: tokens.typography.title.fontWeight,
            }}
          >
            Home
          </Text>
          <Text
            style={{
              color: palette.textMuted,
              fontSize: tokens.typography.body.fontSize,
              lineHeight: tokens.typography.body.lineHeight,
            }}
          >
            Workspace context selection (Company, Branch, Outlet, FY) arrives in T05.
          </Text>
        </View>

        <View
          style={{
            flexDirection: 'row',
            flexWrap: 'wrap',
            gap: tokens.spacing.sm,
          }}
        >
          {VIEW_STATES.map((item) => {
            const selected = viewState === item.id;
            return (
              <Pressable
                key={item.id}
                testID={`home-state-${item.id}`}
                accessibilityRole="button"
                accessibilityLabel={`Preview ${item.label} state`}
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
            testID="home-loading-state"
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
              Preparing workspace shell...
            </Text>
          </View>
        ) : null}

        {viewState === 'empty' ? (
          <StateBanner
            testID="home-empty-state"
            tone="info"
            title="No workspace data connected"
            message="Authorized KPIs and quick actions appear after identity and company selection are wired in T04/T05."
          />
        ) : null}

        {viewState === 'error' ? (
          <StateBanner
            testID="home-error-state"
            tone="error"
            title="Temporarily unavailable"
            message="Unable to refresh workspace status in this offline T03 shell."
            supportCode="T03-SHELL-503"
            actionLabel="Retry"
            onAction={() => setViewState('ready')}
          />
        ) : null}

        {viewState === 'ready' ? (
          <View
            testID="home-ready-state"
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
                fontSize: tokens.typography.heading.fontSize,
                lineHeight: tokens.typography.heading.lineHeight,
                fontWeight: tokens.typography.heading.fontWeight,
              }}
            >
              Numeric formatting preview (TEMP)
            </Text>
            <Text
              style={{
                color: palette.textMuted,
                fontSize: tokens.typography.caption.fontSize,
                lineHeight: tokens.typography.caption.lineHeight,
              }}
            >
              Typography check only (tabular figures, Indian grouping, explicit units; not live ERP
              data):
            </Text>
            <View style={{ gap: tokens.spacing.xs }}>
              <Text
                style={{
                  color: palette.text,
                  fontSize: tokens.typography.numeric.fontSize,
                  lineHeight: tokens.typography.numeric.lineHeight,
                  fontWeight: tokens.typography.numeric.fontWeight,
                  fontVariant: [...tokens.typography.numeric.fontVariant],
                }}
              >
                Sample length: 534.25 m
              </Text>
              <Text
                style={{
                  color: palette.text,
                  fontSize: tokens.typography.numeric.fontSize,
                  lineHeight: tokens.typography.numeric.lineHeight,
                  fontWeight: tokens.typography.numeric.fontWeight,
                  fontVariant: [...tokens.typography.numeric.fontVariant],
                }}
              >
                Sample amount: 12,34,567.89 INR
              </Text>
            </View>
          </View>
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
