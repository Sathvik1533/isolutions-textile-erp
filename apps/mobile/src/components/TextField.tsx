import React, { forwardRef, useState } from 'react';
import { Pressable, StyleSheet, Text, TextInput, View, type TextInputProps } from 'react-native';
import { Eye, EyeOff } from 'lucide-react-native';

import { useTheme } from '@/theme/ThemeContext';

export type TextFieldRef = React.ComponentRef<typeof TextInput>;

export interface TextFieldProps extends Omit<
  TextInputProps,
  'style' | 'secureTextEntry' | 'placeholderTextColor'
> {
  readonly label: string;
  readonly value: string;
  readonly onChangeText: (text: string) => void;
  readonly error?: string;
  readonly leadingIcon?: React.ReactNode;
  readonly isPassword?: boolean;
  readonly testID?: string;
  readonly toggleTestID?: string;
}

export const TextField = forwardRef<TextFieldRef, TextFieldProps>(function TextField(
  {
    label,
    value,
    onChangeText,
    error,
    leadingIcon,
    isPassword = false,
    editable = true,
    testID,
    toggleTestID,
    ...rest
  },
  ref,
) {
  const { palette, tokens, minTouchTarget } = useTheme();
  const [focused, setFocused] = useState(false);
  const [passwordVisible, setPasswordVisible] = useState(false);

  const hasError = Boolean(error);
  const activeBorderColor = hasError
    ? palette.danger
    : focused
      ? palette.borderFocus
      : palette.border;

  const borderWidth =
    focused || hasError ? tokens.layout.focusBorderWidth : tokens.layout.borderWidth;

  return (
    <View style={{ gap: tokens.spacing.xs }}>
      <Text
        style={{
          color: palette.text,
          fontSize: tokens.typography.bodyStrong.fontSize,
          lineHeight: tokens.typography.bodyStrong.lineHeight,
          fontWeight: tokens.typography.bodyStrong.fontWeight,
          marginLeft: tokens.spacing.xs,
        }}
      >
        {label}
      </Text>
      <View
        style={[
          styles.fieldContainer,
          {
            minHeight: Math.max(minTouchTarget, tokens.layout.inputHeight),
            borderRadius: tokens.radius.pill,
            backgroundColor: palette.surface,
            borderColor: activeBorderColor,
            borderWidth,
            paddingLeft: tokens.spacing.base,
            paddingRight: isPassword ? tokens.spacing.xs : tokens.spacing.base,
            shadowColor: palette.text,
            shadowOpacity: tokens.elevation[1].shadowOpacity,
            shadowRadius: tokens.elevation[1].shadowRadius,
            shadowOffset: { width: 0, height: tokens.elevation[1].shadowOffsetY },
            elevation: tokens.elevation[1].elevation,
          },
        ]}
      >
        {leadingIcon ? <View style={{ marginRight: tokens.spacing.md }}>{leadingIcon}</View> : null}
        <TextInput
          ref={ref}
          testID={testID}
          value={value}
          onChangeText={onChangeText}
          editable={editable}
          secureTextEntry={isPassword && !passwordVisible}
          placeholderTextColor={palette.textMuted}
          accessibilityLabel={rest.accessibilityLabel ?? label}
          accessibilityState={{ disabled: !editable }}
          onFocus={(event) => {
            setFocused(true);
            rest.onFocus?.(event);
          }}
          onBlur={(event) => {
            setFocused(false);
            rest.onBlur?.(event);
          }}
          style={[
            styles.input,
            {
              color: palette.text,
              fontSize: tokens.typography.body.fontSize,
              lineHeight: tokens.typography.body.lineHeight,
              fontWeight: tokens.typography.body.fontWeight,
            },
          ]}
          {...rest}
        />
        {isPassword ? (
          <Pressable
            testID={toggleTestID ?? 'password-visibility-toggle'}
            accessibilityRole="button"
            accessibilityLabel={passwordVisible ? 'Hide password' : 'Show password'}
            accessibilityHint="Toggles password text visibility"
            hitSlop={tokens.spacing.xs}
            onPress={() => setPasswordVisible((prev) => !prev)}
            style={{
              minWidth: minTouchTarget,
              minHeight: minTouchTarget,
              alignItems: 'center',
              justifyContent: 'center',
              borderRadius: tokens.radius.pill,
            }}
          >
            {passwordVisible ? (
              <Eye size={tokens.layout.iconSizeMd} color={palette.textMuted} />
            ) : (
              <EyeOff size={tokens.layout.iconSizeMd} color={palette.textMuted} />
            )}
          </Pressable>
        ) : null}
      </View>
      {hasError ? (
        <Text
          accessibilityRole="alert"
          accessibilityLiveRegion="polite"
          style={{
            color: palette.danger,
            fontSize: tokens.typography.caption.fontSize,
            lineHeight: tokens.typography.caption.lineHeight,
            fontWeight: tokens.typography.bodyStrong.fontWeight,
            marginLeft: tokens.spacing.xs,
          }}
        >
          {error}
        </Text>
      ) : null}
    </View>
  );
});

const styles = StyleSheet.create({
  fieldContainer: {
    flexDirection: 'row',
    alignItems: 'center',
  },
  input: {
    flex: 1,
    paddingVertical: 0,
  },
});
