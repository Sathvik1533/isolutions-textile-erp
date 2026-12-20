import React from 'react';
import { Pressable, ScrollView, StyleSheet, Text, View } from 'react-native';
import { X } from 'lucide-react-native';

import type { ReportTabEntry } from '@/reports';
import { triggerHaptic } from '@/theme/haptics';
import { getPlatformAdapter } from '@/theme/platform';
import { useTheme } from '@/theme/ThemeContext';

export interface ReportOpenTabsBarProps {
  readonly tabs: readonly ReportTabEntry[];
  readonly activeReportId: string | null;
  readonly onSelectTab: (reportId: string) => void;
  readonly onCloseTab: (reportId: string) => void;
}

export function ReportOpenTabsBar({
  tabs,
  activeReportId,
  onSelectTab,
  onCloseTab,
}: ReportOpenTabsBarProps) {
  const { palette, tokens } = useTheme();
  const platformAdapter = getPlatformAdapter();

  if (tabs.length === 0) {
    return null;
  }

  return (
    <ScrollView
      horizontal
      showsHorizontalScrollIndicator={false}
      testID="report-open-tabs-bar"
      contentContainerStyle={[
        styles.row,
        {
          gap: tokens.spacing.xs,
          paddingVertical: tokens.spacing.xs,
        },
      ]}
    >
      {tabs.map((tab) => {
        const isActive = tab.reportId === activeReportId;
        return (
          <View
            key={tab.reportId}
            style={[
              styles.tabContainer,
              {
                minHeight: platformAdapter.minTouchTarget,
                borderRadius: tokens.radius.pill,
                borderWidth: tokens.layout.borderWidth,
                borderColor: isActive ? palette.accent : palette.border,
                backgroundColor: isActive ? palette.surfaceRaised : palette.surface,
              },
            ]}
          >
            <Pressable
              testID={`open-tab-chip-${tab.reportId}`}
              accessibilityRole="button"
              accessibilityLabel={`Open ${tab.name}`}
              accessibilityState={{ selected: isActive }}
              onPress={() => {
                void triggerHaptic('selectionTick');
                onSelectTab(tab.reportId);
              }}
              style={{
                minHeight: platformAdapter.minTouchTarget,
                justifyContent: 'center',
                paddingLeft: tokens.spacing.md,
                paddingRight: tokens.spacing.xs,
              }}
            >
              <Text
                numberOfLines={1}
                maxFontSizeMultiplier={platformAdapter.maxFontMultiplier}
                style={{
                  color: isActive ? palette.accent : palette.text,
                  fontSize: tokens.typography.caption.fontSize,
                  lineHeight: tokens.typography.caption.lineHeight,
                  fontWeight: isActive
                    ? tokens.typography.bodyStrong.fontWeight
                    : tokens.typography.body.fontWeight,
                }}
              >
                {tab.name}
              </Text>
            </Pressable>

            <Pressable
              testID={`open-tab-close-${tab.reportId}`}
              accessibilityRole="button"
              accessibilityLabel={`Close ${tab.name}`}
              onPress={() => {
                void triggerHaptic('selectionTick');
                onCloseTab(tab.reportId);
              }}
              style={{
                minWidth: platformAdapter.minTouchTarget,
                minHeight: platformAdapter.minTouchTarget,
                alignItems: 'center',
                justifyContent: 'center',
                paddingRight: tokens.spacing.xs,
              }}
            >
              <X
                size={tokens.layout.iconSizeSm}
                color={isActive ? palette.accent : palette.textMuted}
              />
            </Pressable>
          </View>
        );
      })}
    </ScrollView>
  );
}

const styles = StyleSheet.create({
  row: {
    flexDirection: 'row',
    alignItems: 'center',
  },
  tabContainer: {
    flexDirection: 'row',
    alignItems: 'center',
  },
});
