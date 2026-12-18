import React, { forwardRef, useCallback, useRef, useState } from 'react';
import { Pressable, StyleSheet, Text, TextInput, View, type TextInputProps } from 'react-native';
import { AlertCircle, Eye, EyeOff, X } from 'lucide-react-native';

import { triggerLightHaptic } from '@/theme/haptics';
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
  readonly leadingIcon?: React.ReactNode | ((color: string) => React.ReactNode);
  readonly isPassword?: boolean;
  readonly clearable?: boolean;
  readonly clearTestID?: string;
  readonly testID?: string;
  readonly fieldTestID?: string;
  readonly helperTestID?: string;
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
    clearable = false,
    clearTestID,
    editable = true,
    testID,
    fieldTestID,
    helperTestID,
    toggleTestID,
    ...rest
  },
  forwardedRef,
) {
  const { palette, tokens, minTouchTarget } = useTheme();
  const [focused, setFocused] = useState(false);
  const [passwordVisible, setPasswordVisible] = useState(false);
  const localInputRef = useRef<TextFieldRef | null>(null);

  const setInputRef = useCallback(
    (node: TextFieldRef | null) => {
      localInputRef.current = node;
      if (typeof forwardedRef === 'function') {
        forwardedRef(node);
      } else if (forwardedRef) {
        (forwardedRef as React.MutableRefObject<TextFieldRef | null>).current = node;
      }
    },
    [forwardedRef],
  );

  const hasError = Boolean(error);
  const activeBorderColor = hasError ? palette.danger : focused ? palette.accent : palette.border;
  const activeIconColor = hasError ? palette.danger : focused ? palette.accent : palette.textMuted;

  const borderWidth =
    focused || hasError ? tokens.layout.focusBorderWidth : tokens.layout.borderWidth;

  const showClear = clearable && value.length > 0 && editable;
  const hasTrailingControl = isPassword || showClear;

  const resolvedLeadingIcon =
    typeof leadingIcon === 'function' ? leadingIcon(activeIconColor) : leadingIcon;

  return (
    <View>
      <Text
        style={{
          color: palette.text,
          fontSize: tokens.typography.bodyStrong.fontSize,
          lineHeight: tokens.typography.bodyStrong.lineHeight,
          fontWeight: tokens.typography.bodyStrong.fontWeight,
          marginLeft: tokens.spacing.xs,
          marginBottom: tokens.spacing.xs,
        }}
      >
        {label}
      </Text>
      <View
        testID={fieldTestID}
        style={[
          styles.fieldContainer,
          {
            minHeight: Math.max(minTouchTarget, tokens.layout.inputHeight),
            borderRadius: tokens.radius.pill,
            backgroundColor: palette.surface,
            borderColor: activeBorderColor,
            borderWidth,
            paddingLeft: tokens.spacing.base,
            paddingRight: hasTrailingControl ? tokens.spacing.xs : tokens.spacing.base,
            elevation: tokens.elevation[0].elevation,
          },
        ]}
      >
        {resolvedLeadingIcon ? (
          <View style={{ marginRight: tokens.spacing.md }}>{resolvedLeadingIcon}</View>
        ) : null}
        <TextInput
          ref={setInputRef}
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
        {showClear ? (
          <Pressable
            testID={clearTestID}
            accessibilityRole="button"
            accessibilityLabel="Clear username"
            hitSlop={tokens.spacing.xs}
            onPress={() => {
              onChangeText('');
              localInputRef.current?.focus();
            }}
            style={{
              minWidth: minTouchTarget,
              minHeight: minTouchTarget,
              alignItems: 'center',
              justifyContent: 'center',
              borderRadius: tokens.radius.pill,
            }}
          >
            <X size={tokens.layout.iconSizeSm} color={palette.textMuted} />
          </Pressable>
        ) : null}
        {isPassword ? (
          <Pressable
            testID={toggleTestID ?? 'password-visibility-toggle'}
            accessibilityRole="button"
            accessibilityLabel={passwordVisible ? 'Hide password' : 'Show password'}
            accessibilityHint="Toggles password text visibility"
            hitSlop={tokens.spacing.xs}
            onPress={() => {
              void triggerLightHaptic();
              setPasswordVisible((prev) => !prev);
            }}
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
      <View
        testID={helperTestID}
        style={[
          styles.helperRow,
          {
            height: tokens.layout.helperLineHeight,
            marginTop: tokens.spacing.sm,
            marginLeft: tokens.spacing.xs,
            gap: tokens.spacing.xs,
          },
        ]}
      >
        {hasError ? (
          <>
            <AlertCircle size={tokens.layout.iconSizeSm} color={palette.danger} />
            <Text
              accessibilityRole="alert"
              accessibilityLiveRegion="polite"
              numberOfLines={1}
              style={{
                flex: 1,
                color: palette.danger,
                fontSize: tokens.typography.caption.fontSize,
                lineHeight: tokens.typography.caption.lineHeight,
                fontWeight: tokens.typography.bodyStrong.fontWeight,
              }}
            >
              {error}
            </Text>
          </>
        ) : null}
      </View>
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
  helperRow: {
    flexDirection: 'row',
    alignItems: 'center',
  },
});
