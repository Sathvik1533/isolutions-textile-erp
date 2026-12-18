import React from 'react';
import { Pressable, StyleSheet, Text, View } from 'react-native';
import { AlertCircle, CheckCircle2, Info } from 'lucide-react-native';

import { useTheme } from '@/theme/ThemeContext';

export type BannerTone = 'error' | 'warning' | 'info' | 'success';

export interface StateBannerProps {
  readonly tone: BannerTone;
  readonly title: string;
  readonly message: string;
  readonly supportCode?: string;
  readonly actionLabel?: string;
  readonly onAction?: () => void;
  readonly testID?: string;
}

export function StateBanner({
  tone,
  title,
  message,
  supportCode,
  actionLabel,
  onAction,
  testID,
}: StateBannerProps) {
  const { palette, tokens, minTouchTarget } = useTheme();

  const accentColor =
    tone === 'error'
      ? palette.danger
      : tone === 'warning'
        ? palette.warning
        : tone === 'success'
          ? palette.success
          : palette.info;

  const Icon = tone === 'success' ? CheckCircle2 : tone === 'info' ? Info : AlertCircle;

  return (
    <View
      testID={testID}
      accessibilityRole={tone === 'error' ? 'alert' : 'text'}
      accessibilityLiveRegion="polite"
      style={[
        styles.container,
        {
          backgroundColor: palette.surface,
          borderColor: accentColor,
          borderWidth: tokens.layout.borderWidth,
          borderRadius: tokens.radius.md,
          padding: tokens.spacing.base,
          gap: tokens.spacing.sm,
        },
      ]}
    >
      <View style={[styles.headerRow, { gap: tokens.spacing.sm }]}>
        <Icon size={tokens.layout.iconSizeMd} color={accentColor} />
        <Text
          style={{
            flex: 1,
            color: accentColor,
            fontSize: tokens.typography.bodyStrong.fontSize,
            lineHeight: tokens.typography.bodyStrong.lineHeight,
            fontWeight: tokens.typography.bodyStrong.fontWeight,
          }}
        >
          {title}
        </Text>
      </View>
      <Text
        style={{
          color: palette.text,
          fontSize: tokens.typography.body.fontSize,
          lineHeight: tokens.typography.body.lineHeight,
          fontWeight: tokens.typography.body.fontWeight,
        }}
      >
        {message}
      </Text>
      {supportCode ? (
        <Text
          selectable
          style={{
            color: palette.textMuted,
            fontSize: tokens.typography.caption.fontSize,
            lineHeight: tokens.typography.caption.lineHeight,
            fontVariant: tokens.typography.numeric.fontVariant,
          }}
        >
          Support code: {supportCode}
        </Text>
      ) : null}
      {actionLabel && onAction ? (
        <Pressable
          accessibilityRole="button"
          accessibilityLabel={actionLabel}
          onPress={onAction}
          style={{
            alignSelf: 'flex-start',
            minHeight: minTouchTarget,
            justifyContent: 'center',
            paddingHorizontal: tokens.spacing.md,
            borderRadius: tokens.radius.pill,
            borderWidth: tokens.layout.borderWidth,
            borderColor: accentColor,
          }}
        >
          <Text
            style={{
              color: accentColor,
              fontSize: tokens.typography.bodyStrong.fontSize,
              lineHeight: tokens.typography.bodyStrong.lineHeight,
              fontWeight: tokens.typography.bodyStrong.fontWeight,
            }}
          >
            {actionLabel}
          </Text>
        </Pressable>
      ) : null}
    </View>
  );
}

const styles = StyleSheet.create({
  container: {
    width: '100%',
  },
  headerRow: {
    flexDirection: 'row',
    alignItems: 'center',
  },
});
