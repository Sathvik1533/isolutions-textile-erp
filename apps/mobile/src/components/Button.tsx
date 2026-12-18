import React from 'react';
import { ActivityIndicator, Pressable, StyleSheet, Text, View, type ViewStyle } from 'react-native';

import { useTheme } from '@/theme/ThemeContext';

export type ButtonVariant = 'primary' | 'secondary' | 'ghost' | 'destructive';

export interface ButtonProps {
  readonly label: string;
  readonly onPress: () => void;
  readonly variant?: ButtonVariant;
  readonly loading?: boolean;
  readonly disabled?: boolean;
  readonly fullWidth?: boolean;
  readonly accessibilityLabel?: string;
  readonly accessibilityHint?: string;
  readonly testID?: string;
  readonly style?: ViewStyle;
}

export function Button({
  label,
  onPress,
  variant = 'primary',
  loading = false,
  disabled = false,
  fullWidth = true,
  accessibilityLabel,
  accessibilityHint,
  testID,
  style,
}: ButtonProps) {
  const { palette, tokens, minTouchTarget } = useTheme();
  const isDisabled = disabled || loading;

  const backgroundColor =
    variant === 'primary'
      ? palette.primary
      : variant === 'destructive'
        ? palette.danger
        : variant === 'secondary'
          ? palette.surface
          : 'transparent';

  const textColor =
    variant === 'primary' || variant === 'destructive' ? palette.onPrimary : palette.text;

  const borderColor = variant === 'secondary' ? palette.border : 'transparent';

  return (
    <Pressable
      testID={testID}
      accessibilityRole="button"
      accessibilityLabel={accessibilityLabel ?? label}
      accessibilityHint={accessibilityHint}
      accessibilityState={{ disabled: isDisabled, busy: loading }}
      disabled={isDisabled}
      onPress={onPress}
      style={({ pressed }) => [
        styles.base,
        {
          minHeight: Math.max(minTouchTarget, tokens.layout.buttonHeight),
          borderRadius: tokens.radius.pill,
          paddingHorizontal: tokens.spacing.lg,
          backgroundColor,
          borderColor,
          borderWidth: variant === 'secondary' ? tokens.layout.borderWidth : undefined,
          width: fullWidth ? '100%' : undefined,
          opacity: isDisabled ? 0.6 : pressed ? 0.88 : 1,
          shadowColor: palette.text,
          shadowOpacity: variant === 'primary' ? tokens.elevation[1].shadowOpacity : 0,
          shadowRadius: variant === 'primary' ? tokens.elevation[1].shadowRadius : 0,
          shadowOffset: {
            width: 0,
            height: variant === 'primary' ? tokens.elevation[1].shadowOffsetY : 0,
          },
          elevation: variant === 'primary' ? tokens.elevation[1].elevation : 0,
        },
        style,
      ]}
    >
      <View style={[styles.content, { gap: tokens.spacing.sm }]}>
        {loading ? (
          <ActivityIndicator testID="button-loading-indicator" size="small" color={textColor} />
        ) : null}
        <Text
          style={{
            color: textColor,
            fontSize: tokens.typography.bodyStrong.fontSize,
            lineHeight: tokens.typography.bodyStrong.lineHeight,
            fontWeight: tokens.typography.bodyStrong.fontWeight,
          }}
        >
          {label}
        </Text>
      </View>
    </Pressable>
  );
}

const styles = StyleSheet.create({
  base: {
    alignItems: 'center',
    justifyContent: 'center',
  },
  content: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
  },
});
