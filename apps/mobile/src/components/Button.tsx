import React from 'react';
import { ActivityIndicator, Pressable, StyleSheet, Text, View, type ViewStyle } from 'react-native';
import Animated, { useAnimatedStyle, useSharedValue, withTiming } from 'react-native-reanimated';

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

const PRESSED_SCALE = 0.98;
const RESTING_SCALE = 1;
const DISABLED_OPACITY = 0.6;
const REDUCE_MOTION_PRESSED_OPACITY = 0.85;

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
  const { palette, tokens, minTouchTarget, reduceMotion } = useTheme();
  const isDisabled = disabled || loading;
  const scale = useSharedValue(RESTING_SCALE);

  const animatedStyle = useAnimatedStyle(() => ({
    transform: [{ scale: scale.get() }],
  }));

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
    <Animated.View style={[{ width: fullWidth ? '100%' : undefined }, animatedStyle]}>
      <Pressable
        testID={testID}
        accessibilityRole="button"
        accessibilityLabel={accessibilityLabel ?? label}
        accessibilityHint={accessibilityHint}
        accessibilityState={{ disabled: isDisabled, busy: loading }}
        disabled={isDisabled}
        onPress={onPress}
        onPressIn={() => {
          if (!isDisabled && !reduceMotion) {
            scale.set(withTiming(PRESSED_SCALE, { duration: tokens.motion.fast }));
          }
        }}
        onPressOut={() => {
          if (!reduceMotion) {
            scale.set(withTiming(RESTING_SCALE, { duration: tokens.motion.fast }));
          }
        }}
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
            opacity: isDisabled
              ? DISABLED_OPACITY
              : pressed && reduceMotion
                ? REDUCE_MOTION_PRESSED_OPACITY
                : 1,
            elevation: tokens.elevation[0].elevation,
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
    </Animated.View>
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
