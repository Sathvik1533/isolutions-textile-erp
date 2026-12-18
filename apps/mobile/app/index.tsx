import React, { useEffect, useRef, useState } from 'react';
import {
  AccessibilityInfo,
  Keyboard,
  KeyboardAvoidingView,
  Platform,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  View,
} from 'react-native';
import { useRouter } from 'expo-router';
import { ArrowLeft, Lock, User } from 'lucide-react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import type { ThemeMode } from '@isolutions/design-tokens';

import { useAuth } from '@/auth/AuthContext';
import { mapAuthError } from '@/auth/sessionManager';
import { Button } from '@/components/Button';
import { StateBanner } from '@/components/StateBanner';
import { TextField, type TextFieldRef } from '@/components/TextField';
import { useTheme } from '@/theme/ThemeContext';

const USERNAME_MAX_LENGTH = 150;
const PASSWORD_MAX_LENGTH = 256;

type LoginBannerState =
  | { readonly kind: 'none' }
  | {
      readonly kind: 'error';
      readonly title: string;
      readonly message: string;
      readonly supportCode: string;
      readonly canRetry: boolean;
    };

const THEME_OPTIONS: readonly { readonly mode: ThemeMode; readonly label: string }[] = [
  { mode: 'system', label: 'System' },
  { mode: 'light', label: 'Light' },
  { mode: 'dark', label: 'Dark' },
];

export default function LoginScreen() {
  const router = useRouter();
  const { login } = useAuth();
  const { mode, setMode, palette, tokens, minTouchTarget } = useTheme();

  const [username, setUsername] = useState('');
  const [password, setPassword] = useState('');
  const [usernameError, setUsernameError] = useState<string | undefined>(undefined);
  const [passwordError, setPasswordError] = useState<string | undefined>(undefined);
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [cooldownSeconds, setCooldownSeconds] = useState(0);
  const [banner, setBanner] = useState<LoginBannerState>({ kind: 'none' });
  const [keyboardOpen, setKeyboardOpen] = useState(false);

  const usernameRef = useRef<TextFieldRef>(null);
  const passwordRef = useRef<TextFieldRef>(null);
  const submitLockRef = useRef(false);
  const mountedRef = useRef(true);

  useEffect(() => {
    mountedRef.current = true;
    const showEvent = Platform.OS === 'ios' ? 'keyboardWillShow' : 'keyboardDidShow';
    const hideEvent = Platform.OS === 'ios' ? 'keyboardWillHide' : 'keyboardDidHide';
    const showSub = Keyboard.addListener(showEvent, () => setKeyboardOpen(true));
    const hideSub = Keyboard.addListener(hideEvent, () => setKeyboardOpen(false));
    return () => {
      mountedRef.current = false;
      showSub.remove();
      hideSub.remove();
      setPassword('');
    };
  }, []);

  const isCoolingDown = cooldownSeconds > 0;

  useEffect(() => {
    if (!isCoolingDown) {
      return;
    }
    const interval = setInterval(() => {
      setCooldownSeconds((prev) => (prev <= 1 ? 0 : prev - 1));
    }, 1000);
    return () => {
      clearInterval(interval);
    };
  }, [isCoolingDown]);

  const canGoBack = router.canGoBack();
  const submitDisabled = isSubmitting || isCoolingDown;

  const handleSignIn = async () => {
    if (submitLockRef.current || isSubmitting || cooldownSeconds > 0) {
      return;
    }

    const trimmedUsername = username.trim();
    const hasPassword = password.length > 0;

    const nextUsernameError = trimmedUsername ? undefined : 'Username is required.';
    const nextPasswordError = hasPassword ? undefined : 'Password is required.';

    setUsernameError(nextUsernameError);
    setPasswordError(nextPasswordError);
    setBanner({ kind: 'none' });

    if (nextUsernameError || nextPasswordError) {
      const missingParts = [
        nextUsernameError ? 'username' : null,
        nextPasswordError ? 'password' : null,
      ].filter(Boolean);
      AccessibilityInfo.announceForAccessibility(
        `Please enter your ${missingParts.join(' and ')}.`,
      );
      if (nextUsernameError) {
        usernameRef.current?.focus();
      } else {
        passwordRef.current?.focus();
      }
      return;
    }

    submitLockRef.current = true;
    setIsSubmitting(true);

    try {
      await login(trimmedUsername, password);
      if (!mountedRef.current) {
        return;
      }
      setPassword('');
      router.replace('/(tabs)');
    } catch (err) {
      if (!mountedRef.current) {
        return;
      }
      const mapped = mapAuthError(err);
      if (mapped.code === 'AUTH_RATE_LIMITED') {
        const waitSeconds = mapped.retryAfterSeconds ?? 60;
        setCooldownSeconds(waitSeconds);
      }
      setBanner({
        kind: 'error',
        title: mapped.title,
        message: mapped.message,
        supportCode: mapped.requestId,
        canRetry: mapped.code !== 'AUTH_RATE_LIMITED',
      });
      AccessibilityInfo.announceForAccessibility(mapped.message);
    } finally {
      submitLockRef.current = false;
      if (mountedRef.current) {
        setIsSubmitting(false);
      }
    }
  };

  const handleRetry = () => {
    if (isCoolingDown || isSubmitting) {
      return;
    }
    setBanner({ kind: 'none' });
    void handleSignIn();
  };

  const buttonLabel = isSubmitting
    ? 'Signing in...'
    : isCoolingDown
      ? `Wait ${cooldownSeconds}s`
      : 'Sign in';

  return (
    <SafeAreaView style={[styles.safeArea, { backgroundColor: palette.bg }]}>
      <KeyboardAvoidingView
        style={styles.flex}
        behavior={Platform.OS === 'ios' ? 'padding' : 'height'}
      >
        <ScrollView
          contentContainerStyle={[
            styles.scrollContent,
            {
              paddingHorizontal: tokens.spacing.lg,
              paddingTop: tokens.spacing.base,
              paddingBottom: tokens.spacing.xl,
            },
          ]}
          keyboardShouldPersistTaps="handled"
        >
          <View
            style={[
              styles.column,
              {
                maxWidth: tokens.layout.maxFormWidth,
              },
            ]}
          >
            {canGoBack ? (
              <View style={{ marginBottom: tokens.spacing.base }}>
                <Pressable
                  testID="back-button"
                  accessibilityRole="button"
                  accessibilityLabel="Go back"
                  onPress={() => router.back()}
                  style={{
                    width: minTouchTarget,
                    height: minTouchTarget,
                    borderRadius: tokens.radius.pill,
                    backgroundColor: palette.surface,
                    borderWidth: tokens.layout.borderWidth,
                    borderColor: palette.border,
                    alignItems: 'center',
                    justifyContent: 'center',
                    shadowColor: palette.text,
                    shadowOpacity: tokens.elevation[1].shadowOpacity,
                    shadowRadius: tokens.elevation[1].shadowRadius,
                    shadowOffset: { width: 0, height: tokens.elevation[1].shadowOffsetY },
                    elevation: tokens.elevation[1].elevation,
                  }}
                >
                  <ArrowLeft size={tokens.layout.iconSizeMd} color={palette.text} />
                </Pressable>
              </View>
            ) : null}

            {/* Top breathing room collapses when the software keyboard opens */}
            <View
              testID="login-top-spacer"
              style={{
                height: keyboardOpen ? tokens.spacing.sm : tokens.spacing.xxl,
              }}
            />

            <View style={{ gap: tokens.spacing.sm, marginBottom: tokens.spacing.xl }}>
              <Text
                accessibilityRole="header"
                style={{
                  color: palette.info,
                  fontSize: tokens.typography.bodyStrong.fontSize,
                  lineHeight: tokens.typography.bodyStrong.lineHeight,
                  fontWeight: tokens.typography.bodyStrong.fontWeight,
                }}
              >
                I solutions.Aiii
              </Text>
              <Text
                accessibilityRole="header"
                style={{
                  color: palette.text,
                  fontSize: tokens.typography.display.fontSize,
                  lineHeight: tokens.typography.display.lineHeight,
                  fontWeight: tokens.typography.display.fontWeight,
                  letterSpacing: tokens.typography.display.letterSpacing,
                }}
              >
                Welcome back
              </Text>
              <Text
                style={{
                  color: palette.textMuted,
                  fontSize: tokens.typography.body.fontSize,
                  lineHeight: tokens.typography.body.lineHeight,
                  fontWeight: tokens.typography.body.fontWeight,
                }}
              >
                Sign in with your ERP credentials.
              </Text>
            </View>

            <View style={{ gap: tokens.spacing.base }}>
              {banner.kind === 'error' ? (
                <StateBanner
                  testID="login-error-banner"
                  tone="error"
                  title={banner.title}
                  message={banner.message}
                  supportCode={banner.supportCode}
                  actionLabel={banner.canRetry && !isCoolingDown ? 'Try again' : undefined}
                  onAction={banner.canRetry && !isCoolingDown ? handleRetry : undefined}
                />
              ) : null}

              <TextField
                ref={usernameRef}
                testID="username-input"
                label="Username"
                value={username}
                onChangeText={(next) => {
                  setUsername(next);
                  if (usernameError) {
                    setUsernameError(undefined);
                  }
                }}
                error={usernameError}
                leadingIcon={<User size={tokens.layout.iconSizeMd} color={palette.textMuted} />}
                placeholder="Enter your username"
                autoCapitalize="none"
                autoCorrect={false}
                autoComplete="username"
                textContentType="username"
                maxLength={USERNAME_MAX_LENGTH}
                returnKeyType="next"
                editable={!isSubmitting}
                onSubmitEditing={() => passwordRef.current?.focus()}
              />

              <TextField
                ref={passwordRef}
                testID="password-input"
                label="Password"
                value={password}
                onChangeText={(next) => {
                  setPassword(next);
                  if (passwordError) {
                    setPasswordError(undefined);
                  }
                }}
                error={passwordError}
                leadingIcon={<Lock size={tokens.layout.iconSizeMd} color={palette.textMuted} />}
                isPassword
                placeholder="Enter your password"
                autoCapitalize="none"
                autoCorrect={false}
                autoComplete="current-password"
                textContentType="password"
                maxLength={PASSWORD_MAX_LENGTH}
                returnKeyType="done"
                editable={!isSubmitting}
                onSubmitEditing={() => {
                  void handleSignIn();
                }}
              />

              <View
                testID="password-reset-guidance"
                style={{
                  paddingHorizontal: tokens.spacing.xs,
                  paddingVertical: tokens.spacing.xs,
                }}
              >
                <Text
                  style={{
                    color: palette.textMuted,
                    fontSize: tokens.typography.caption.fontSize,
                    lineHeight: tokens.typography.caption.lineHeight,
                    fontWeight: tokens.typography.caption.fontWeight,
                  }}
                >
                  Forgot your password? Contact your ERP administrator. Password changes are managed
                  in the Desktop ERP.
                </Text>
              </View>

              <View style={{ marginTop: tokens.spacing.sm }}>
                <Button
                  testID="sign-in-button"
                  label={buttonLabel}
                  onPress={() => {
                    void handleSignIn();
                  }}
                  loading={isSubmitting}
                  disabled={submitDisabled}
                  accessibilityHint="Submits your username and password"
                />
              </View>
            </View>

            <View
              style={[
                styles.footer,
                {
                  marginTop: tokens.spacing.xl,
                  paddingTop: tokens.spacing.base,
                  borderTopWidth: tokens.layout.borderWidth,
                  borderTopColor: palette.border,
                  gap: tokens.spacing.sm,
                },
              ]}
            >
              <Text
                style={{
                  color: palette.textMuted,
                  fontSize: tokens.typography.caption.fontSize,
                  lineHeight: tokens.typography.caption.lineHeight,
                  fontWeight: tokens.typography.bodyStrong.fontWeight,
                }}
              >
                Appearance
              </Text>
              <View style={[styles.themeRow, { gap: tokens.spacing.sm }]}>
                {THEME_OPTIONS.map((option) => {
                  const selected = mode === option.mode;
                  return (
                    <Pressable
                      key={option.mode}
                      testID={`theme-option-${option.mode}`}
                      accessibilityRole="button"
                      accessibilityLabel={`Theme ${option.label}`}
                      accessibilityState={{ selected }}
                      onPress={() => setMode(option.mode)}
                      style={{
                        flex: 1,
                        minHeight: minTouchTarget,
                        borderRadius: tokens.radius.pill,
                        backgroundColor: selected ? palette.primary : palette.surface,
                        borderWidth: tokens.layout.borderWidth,
                        borderColor: selected ? palette.primary : palette.border,
                        alignItems: 'center',
                        justifyContent: 'center',
                        paddingHorizontal: tokens.spacing.sm,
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
                        {option.label}
                      </Text>
                    </Pressable>
                  );
                })}
              </View>
            </View>
          </View>
        </ScrollView>
      </KeyboardAvoidingView>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  safeArea: {
    flex: 1,
  },
  flex: {
    flex: 1,
  },
  scrollContent: {
    flexGrow: 1,
    justifyContent: 'center',
  },
  column: {
    width: '100%',
    alignSelf: 'center',
  },
  footer: {
    width: '100%',
  },
  themeRow: {
    flexDirection: 'row',
    alignItems: 'center',
  },
});
