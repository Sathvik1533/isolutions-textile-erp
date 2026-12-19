import React from 'react';
import { ArrowLeftRight } from 'lucide-react-native';
import { Pressable, StyleSheet, Text, View } from 'react-native';

import type { ContextLabels, ContextSelection } from '@/context';
import { triggerHaptic } from '@/theme/haptics';
import { getPlatformAdapter } from '@/theme/platform';
import { useTheme } from '@/theme/ThemeContext';

export interface ContextHeaderBarProps {
  readonly organizationName?: string | null;
  readonly labels: ContextLabels;
  readonly selection: ContextSelection | null;
  readonly onSwitch: () => void;
  readonly switching?: boolean;
}

function buildContextSummaryText(
  labels: ContextLabels,
  selection: ContextSelection | null,
): string {
  const parts = [labels.company, labels.branch, labels.outlet, labels.financial_year].filter(
    (part): part is string => typeof part === 'string' && part.trim().length > 0,
  );

  if (parts.length > 0) {
    return parts.join(' · ');
  }

  if (selection) {
    return 'Context active';
  }

  return 'No context selected';
}

export function ContextHeaderBar({
  organizationName,
  labels,
  selection,
  onSwitch,
  switching = false,
}: ContextHeaderBarProps) {
  const { palette, tokens } = useTheme();
  const platformAdapter = getPlatformAdapter();
  const summaryText = buildContextSummaryText(labels, selection);
  const titleText =
    organizationName && organizationName.trim().length > 0 ? organizationName : 'Active workspace';

  return (
    <View
      testID="context-header-bar"
      style={[
        styles.container,
        {
          backgroundColor: palette.surface,
          borderBottomColor: palette.border,
          borderBottomWidth: tokens.layout.borderWidth,
          paddingHorizontal: tokens.spacing.base,
          paddingVertical: tokens.spacing.sm,
          gap: tokens.spacing.md,
          elevation: Math.min(tokens.elevation[1].elevation, platformAdapter.maxElevation),
        },
      ]}
    >
      <View style={styles.textColumn}>
        <Text
          numberOfLines={1}
          style={{
            color: palette.textMuted,
            fontSize: tokens.typography.caption.fontSize,
            lineHeight: tokens.typography.caption.lineHeight,
            fontWeight: tokens.typography.bodyStrong.fontWeight,
          }}
        >
          {titleText}
        </Text>
        <Text
          testID="context-header-summary"
          numberOfLines={1}
          style={{
            color: palette.text,
            fontSize: tokens.typography.bodyStrong.fontSize,
            lineHeight: tokens.typography.bodyStrong.lineHeight,
            fontWeight: tokens.typography.bodyStrong.fontWeight,
          }}
        >
          {summaryText}
        </Text>
      </View>

      <Pressable
        testID="context-switch-button"
        accessibilityRole="button"
        accessibilityLabel="Switch company context"
        accessibilityState={{ disabled: switching, busy: switching }}
        disabled={switching}
        onPress={() => {
          void triggerHaptic('selectionTick');
          onSwitch();
        }}
        style={{
          minHeight: platformAdapter.minTouchTarget,
          minWidth: platformAdapter.minTouchTarget,
          paddingHorizontal: tokens.spacing.md,
          borderRadius: tokens.radius.pill,
          backgroundColor: palette.surfaceRaised,
          borderWidth: tokens.layout.borderWidth,
          borderColor: palette.border,
          flexDirection: 'row',
          gap: tokens.spacing.xs,
          alignItems: 'center',
          justifyContent: 'center',
        }}
      >
        <ArrowLeftRight size={tokens.layout.iconSizeSm} color={palette.accent} />
        <Text
          maxFontSizeMultiplier={platformAdapter.maxFontMultiplier}
          style={{
            color: palette.accent,
            fontSize: tokens.typography.caption.fontSize,
            lineHeight: tokens.typography.caption.lineHeight,
            fontWeight: tokens.typography.bodyStrong.fontWeight,
          }}
        >
          Switch
        </Text>
      </Pressable>
    </View>
  );
}

const styles = StyleSheet.create({
  container: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
  },
  textColumn: {
    flex: 1,
  },
});
