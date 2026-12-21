import React, { useEffect, useRef, useState } from 'react';
import {
  AccessibilityInfo,
  Keyboard,
  KeyboardAvoidingView,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  type TextInputProps,
  useWindowDimensions,
  View,
} from 'react-native';
import { Redirect, useRouter } from 'expo-router';
import { ArrowLeft, Lock, User } from 'lucide-react-native';
import Animated, {
  cancelAnimation,
  Easing,
  useAnimatedStyle,
  useSharedValue,
  withDelay,
  withSequence,
  withTiming,
} from 'react-native-reanimated';
import { SafeAreaView } from 'react-native-safe-area-context';
import { brand, type ThemeMode } from '@isolutions/design-tokens';

import { useAuth } from '@/auth/AuthContext';
import { useOrgSetup } from '@/auth/orgSetup';
import { mapAuthError } from '@/auth/sessionManager';
import { Button } from '@/components/Button';
import { StateBanner } from '@/components/StateBanner';
import { TextField, type TextFieldRef } from '@/components/TextField';
import { triggerLightHaptic } from '@/theme/haptics';
import { getPlatformAdapter } from '@/theme/platform';
import { useTheme } from '@/theme/ThemeContext';

const USERNAME_MAX_LENGTH = 150;
const PASSWORD_MAX_LENGTH = 256;
const DEFAULT_COOLDOWN_SECONDS = 60;
const SHAKE_STEPS = 4;
const FULL_WIDTH_PERCENT = '100%';
const SKELETON_WORDMARK_WIDTH_PERCENT = '40%';
const SKELETON_HEADING_WIDTH_PERCENT = '65%';
const SKELETON_SUBTITLE_WIDTH_PERCENT = '80%';

type LoginBannerState =
  | { readonly kind: 'none' }
  | {
      readonly kind: 'error';
      readonly title: string;
      readonly message: string;
      readonly supportCode: string;
      readonly canRetry: boolean;
      readonly isRateLimited: boolean;
    };

const THEME_OPTIONS: readonly { readonly mode: ThemeMode; readonly label: string }[] = [
  { mode: 'system', label: 'System' },
  { mode: 'light', label: 'Light' },
  { mode: 'dark', label: 'Dark' },
];

function LoginSkeletonGate() {
  const { palette, tokens } = useTheme();
  const [visible, setVisible] = useState(false);

  useEffect(() => {
    const timer = setTimeout(() => {
      setVisible(true);
    }, tokens.layout.skeletonDelayMs);
    return () => {
      clearTimeout(timer);
    };
  }, [tokens.layout.skeletonDelayMs]);

  return (
    <SafeAreaView style={[styles.safeArea, { backgroundColor: palette.bg }]}>
      {visible ? (
        <View
          testID="login-skeleton"
          style={[
            styles.scrollContent,
            {
              paddingHorizontal: tokens.spacing.lg,
              paddingTop: tokens.spacing.base,
              paddingBottom: tokens.spacing.xl,
            },
          ]}
        >
          <View style={[styles.column, { maxWidth: tokens.layout.maxFormWidth }]}>
            <View
              style={{
                width: FULL_WIDTH_PERCENT,
                maxWidth: tokens.layout.logoSlotMaxWidth,
                height: tokens.layout.logoSlotHeight,
                borderRadius: tokens.radius.md,
                backgroundColor: palette.surfaceRaised,
                marginBottom: tokens.spacing.lg,
              }}
            />
            <View style={{ gap: tokens.spacing.sm, marginBottom: tokens.spacing.xl }}>
              <View
                style={{
                  width: SKELETON_WORDMARK_WIDTH_PERCENT,
                  height: tokens.typography.bodyStrong.lineHeight,
                  borderRadius: tokens.radius.sm,
                  backgroundColor: palette.border,
                }}
              />
              <View
                style={{
                  width: SKELETON_HEADING_WIDTH_PERCENT,
                  height: tokens.typography.display.lineHeight,
                  borderRadius: tokens.radius.sm,
                  backgroundColor: palette.border,
                }}
              />
              <View
                style={{
                  width: SKELETON_SUBTITLE_WIDTH_PERCENT,
                  height: tokens.typography.body.lineHeight,
                  borderRadius: tokens.radius.sm,
                  backgroundColor: palette.surfaceRaised,
                }}
              />
            </View>
            <View style={{ gap: tokens.spacing.base }}>
              <View
                style={{
                  width: FULL_WIDTH_PERCENT,
                  height: tokens.layout.inputHeight,
                  borderRadius: tokens.radius.pill,
                  backgroundColor: palette.surfaceRaised,
                  borderWidth: tokens.layout.borderWidth,
                  borderColor: palette.border,
                }}
              />
              <View
                style={{
                  width: FULL_WIDTH_PERCENT,
                  height: tokens.layout.inputHeight,
                  borderRadius: tokens.radius.pill,
                  backgroundColor: palette.surfaceRaised,
                  borderWidth: tokens.layout.borderWidth,
                  borderColor: palette.border,
                }}
              />
              <View
                style={{
                  width: FULL_WIDTH_PERCENT,
                  height: tokens.layout.buttonHeight,
                  borderRadius: tokens.radius.pill,
                  backgroundColor: palette.border,
                  marginTop: tokens.spacing.sm,
                }}
              />
            </View>
          </View>
        </View>
      ) : null}
    </SafeAreaView>
  );
}

function KeyboardVisibilityObserver({
  os,
  onVisibilityChange,
}: {
  readonly os: 'ios' | 'android';
  readonly onVisibilityChange: (open: boolean) => void;
}) {
  useEffect(() => {
    const showEvent = os === 'ios' ? 'keyboardWillShow' : 'keyboardDidShow';
    const hideEvent = os === 'ios' ? 'keyboardWillHide' : 'keyboardDidHide';
    const showSub = Keyboard.addListener(showEvent, () => onVisibilityChange(true));
    const hideSub = Keyboard.addListener(hideEvent, () => onVisibilityChange(false));
    return () => {
      showSub.remove();
      hideSub.remove();
    };
  }, [os, onVisibilityChange]);

  return null;
}

export default function LoginScreen() {
  const router = useRouter();
  const { status, login } = useAuth();
  const orgSetup = useOrgSetup();
  const { mode, setMode, palette, tokens, minTouchTarget, reduceMotion } = useTheme();
  const { height: windowHeight } = useWindowDimensions();
  const platformAdapter = getPlatformAdapter();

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
  const entrancePlayedRef = useRef(false);

  const headerOpacity = useSharedValue(0);
  const headerTranslateY = useSharedValue(reduceMotion ? 0 : tokens.layout.entranceRiseDistance);
  const fieldsOpacity = useSharedValue(0);
  const fieldsTranslateY = useSharedValue(reduceMotion ? 0 : tokens.layout.entranceRiseDistance);
  const actionOpacity = useSharedValue(0);
  const actionTranslateY = useSharedValue(reduceMotion ? 0 : tokens.layout.entranceRiseDistance);
  const shakeX = useSharedValue(0);

  useEffect(() => {
    mountedRef.current = true;
    return () => {
      mountedRef.current = false;
      cancelAnimation(headerOpacity);
      cancelAnimation(headerTranslateY);
      cancelAnimation(fieldsOpacity);
      cancelAnimation(fieldsTranslateY);
      cancelAnimation(actionOpacity);
      cancelAnimation(actionTranslateY);
      cancelAnimation(shakeX);
      setPassword('');
    };
  }, [
    headerOpacity,
    headerTranslateY,
    fieldsOpacity,
    fieldsTranslateY,
    actionOpacity,
    actionTranslateY,
    shakeX,
  ]);

  useEffect(() => {
    if (
      status === 'loading' ||
      (orgSetup.managed && (orgSetup.isLoading || !orgSetup.organization)) ||
      entrancePlayedRef.current
    ) {
      return;
    }
    entrancePlayedRef.current = true;

    const duration = reduceMotion ? tokens.motion.fast : tokens.motion.base;
    const stagger = reduceMotion ? 0 : tokens.layout.entranceStaggerMs;
    const easing = Easing.out(Easing.cubic);

    headerOpacity.set(withTiming(1, { duration, easing }));
    fieldsOpacity.set(withDelay(stagger, withTiming(1, { duration, easing })));
    actionOpacity.set(withDelay(stagger * 2, withTiming(1, { duration, easing })));

    if (reduceMotion) {
      headerTranslateY.set(0);
      fieldsTranslateY.set(0);
      actionTranslateY.set(0);
    } else {
      headerTranslateY.set(withTiming(0, { duration, easing }));
      fieldsTranslateY.set(withDelay(stagger, withTiming(0, { duration, easing })));
      actionTranslateY.set(withDelay(stagger * 2, withTiming(0, { duration, easing })));
    }
  }, [
    status,
    orgSetup.managed,
    orgSetup.isLoading,
    orgSetup.organization,
    reduceMotion,
    tokens.motion.fast,
    tokens.motion.base,
    tokens.layout.entranceStaggerMs,
    headerOpacity,
    headerTranslateY,
    fieldsOpacity,
    fieldsTranslateY,
    actionOpacity,
    actionTranslateY,
  ]);

  const headerAnimatedStyle = useAnimatedStyle(() => ({
    opacity: headerOpacity.get(),
    transform: [{ translateY: headerTranslateY.get() }],
  }));

  const fieldsAnimatedStyle = useAnimatedStyle(() => ({
    opacity: fieldsOpacity.get(),
    transform: [{ translateY: fieldsTranslateY.get() }, { translateX: shakeX.get() }],
  }));

  const actionAnimatedStyle = useAnimatedStyle(() => ({
    opacity: actionOpacity.get(),
    transform: [{ translateY: actionTranslateY.get() }],
  }));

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

  const triggerShake = () => {
    if (reduceMotion) {
      return;
    }
    const offset = tokens.layout.shakeOffset;
    const stepDuration = tokens.layout.shakeDurationMs / SHAKE_STEPS;
    shakeX.set(
      withSequence(
        withTiming(-offset, { duration: stepDuration }),
        withTiming(offset, { duration: stepDuration }),
        withTiming(-offset, { duration: stepDuration }),
        withTiming(0, { duration: stepDuration }),
      ),
    );
  };

  const canGoBack = router.canGoBack();
  const submitDisabled = isSubmitting || isCoolingDown;

  const handleSignIn = async () => {
    if (submitLockRef.current || isSubmitting || cooldownSeconds > 0) {
      return;
    }

    void triggerLightHaptic();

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
      const deviceLabel = platformAdapter.formatDeviceLabel();
      await login(trimmedUsername, password, deviceLabel);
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
      void triggerLightHaptic();

      let bannerMessage = mapped.message;
      let canRetry = mapped.retryable;
      let isRateLimited = false;

      if (mapped.code === 'AUTH_INVALID_CREDENTIALS') {
        bannerMessage = 'Username or password is incorrect.';
        canRetry = false;
        setPassword('');
        passwordRef.current?.focus();
        triggerShake();
      } else if (mapped.code === 'AUTH_RATE_LIMITED') {
        const waitSeconds = mapped.retryAfterSeconds ?? DEFAULT_COOLDOWN_SECONDS;
        setCooldownSeconds(waitSeconds);
        bannerMessage = `Too many attempts. Try again in ${waitSeconds} seconds.`;
        canRetry = false;
        isRateLimited = true;
      } else if (
        mapped.code === 'AUTH_VERIFIER_UNAVAILABLE' ||
        mapped.code === 'AUTH_UNAVAILABLE' ||
        mapped.code === 'NETWORK_ERROR' ||
        mapped.code === 'REQUEST_TIMEOUT'
      ) {
        bannerMessage = "Can't reach the service. Check your connection and try again.";
        canRetry = true;
      } else if (
        mapped.code === 'AUTH_REQUIRED' ||
        mapped.code === 'AUTH_TOKEN_INVALID' ||
        mapped.code === 'AUTH_SESSION_ENDED' ||
        mapped.code === 'AUTH_SESSION_EXPIRED'
      ) {
        bannerMessage = 'Your session ended. Sign in again.';
        canRetry = false;
      }

      setBanner({
        kind: 'error',
        title: mapped.title,
        message: bannerMessage,
        supportCode: mapped.requestId,
        canRetry,
        isRateLimited,
      });
      AccessibilityInfo.announceForAccessibility(bannerMessage);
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

  if (status === 'loading' || (orgSetup.managed && orgSetup.isLoading)) {
    return <LoginSkeletonGate />;
  }

  if (orgSetup.managed && !orgSetup.organization) {
    return <Redirect href="/org-setup" />;
  }

  const logoCollapsed = keyboardOpen || windowHeight < tokens.layout.smallHeightCollapseThreshold;
  const showThemeChooser =
    (typeof __DEV__ === 'boolean' && __DEV__) || process.env.EXPO_PUBLIC_APP_VARIANT === 'preview';
  const buttonLabel = isSubmitting ? 'Signing in...' : 'Sign in';

  return (
    <SafeAreaView style={[styles.safeArea, { backgroundColor: palette.bg }]}>
      <KeyboardAvoidingView
        style={styles.flex}
        behavior={platformAdapter.os === 'ios' ? 'padding' : undefined}
      >
        <ScrollView
          testID="login-scroll"
          contentContainerStyle={[
            styles.scrollContent,
            {
              paddingHorizontal: tokens.spacing.lg,
              paddingTop: tokens.spacing.base,
              paddingBottom: tokens.spacing.xl,
            },
          ]}
          keyboardShouldPersistTaps="handled"
          keyboardDismissMode={platformAdapter.keyboardDismissMode}
        >
          <View
            testID="login-column"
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
                    elevation: tokens.elevation[0].elevation,
                  }}
                >
                  <ArrowLeft size={tokens.layout.iconSizeMd} color={palette.text} />
                </Pressable>
              </View>
            ) : null}

            <Animated.View style={headerAnimatedStyle}>
              <View
                testID="logo-slot"
                accessibilityElementsHidden={true}
                importantForAccessibility="no-hide-descendants"
                style={{
                  width: FULL_WIDTH_PERCENT,
                  maxWidth: tokens.layout.logoSlotMaxWidth,
                  height: logoCollapsed ? 0 : tokens.layout.logoSlotHeight,
                  borderRadius: tokens.radius.md,
                  borderWidth: logoCollapsed ? 0 : tokens.layout.borderWidth,
                  borderColor: palette.border,
                  backgroundColor: palette.surface,
                  marginBottom: logoCollapsed ? 0 : tokens.spacing.lg,
                  overflow: 'hidden',
                }}
              />

              <View style={{ gap: tokens.spacing.sm, marginBottom: tokens.spacing.xl }}>
                <Text
                  testID="login-wordmark"
                  accessibilityRole="header"
                  style={{
                    color: palette.info,
                    fontSize: tokens.typography.bodyStrong.fontSize,
                    lineHeight: tokens.typography.bodyStrong.lineHeight,
                    fontWeight: tokens.typography.bodyStrong.fontWeight,
                  }}
                >
                  {brand.name}
                </Text>
                <Text
                  testID="login-heading"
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
            </Animated.View>

            <Animated.View style={[{ gap: tokens.spacing.sm }, fieldsAnimatedStyle]}>
              <TextField
                ref={usernameRef}
                testID="username-input"
                fieldTestID="username-field"
                helperTestID="username-helper"
                clearable
                clearTestID="username-clear"
                label="Username"
                value={username}
                onChangeText={(next) => {
                  setUsername(next);
                  if (usernameError) {
                    setUsernameError(undefined);
                  }
                }}
                onBlur={() => {
                  if (!username.trim()) {
                    setUsernameError('Username is required.');
                  }
                }}
                error={usernameError}
                leadingIcon={(color) => <User size={tokens.layout.iconSizeMd} color={color} />}
                placeholder="Enter your username"
                autoCapitalize="none"
                autoCorrect={false}
                autoComplete="username"
                textContentType={
                  platformAdapter.textContentType.username as TextInputProps['textContentType']
                }
                maxLength={USERNAME_MAX_LENGTH}
                returnKeyType="next"
                editable={!isSubmitting}
                onSubmitEditing={() => passwordRef.current?.focus()}
              />

              <TextField
                ref={passwordRef}
                testID="password-input"
                fieldTestID="password-field"
                helperTestID="password-helper"
                label="Password"
                value={password}
                onChangeText={(next) => {
                  setPassword(next);
                  if (passwordError) {
                    setPasswordError(undefined);
                  }
                }}
                onBlur={() => {
                  if (password.length === 0) {
                    setPasswordError('Password is required.');
                  }
                }}
                error={passwordError}
                leadingIcon={(color) => <Lock size={tokens.layout.iconSizeMd} color={color} />}
                isPassword
                placeholder="Enter your password"
                autoCapitalize="none"
                autoCorrect={false}
                autoComplete="current-password"
                textContentType={
                  platformAdapter.textContentType.password as TextInputProps['textContentType']
                }
                maxLength={PASSWORD_MAX_LENGTH}
                returnKeyType="go"
                editable={!isSubmitting}
                onSubmitEditing={() => {
                  void handleSignIn();
                }}
              />
            </Animated.View>

            <Animated.View
              style={[
                { gap: tokens.spacing.base, marginTop: tokens.spacing.sm },
                actionAnimatedStyle,
              ]}
            >
              {banner.kind === 'error' ? (
                <StateBanner
                  testID="login-error-banner"
                  tone="error"
                  title={banner.title}
                  message={
                    banner.isRateLimited
                      ? `Too many attempts. Try again in ${cooldownSeconds} seconds.`
                      : banner.message
                  }
                  supportCode={banner.supportCode}
                  actionLabel={banner.canRetry && !isCoolingDown ? 'Retry' : undefined}
                  onAction={banner.canRetry && !isCoolingDown ? handleRetry : undefined}
                />
              ) : null}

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

              <View
                testID="help-line"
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
                  Need help signing in? Contact your company administrator.
                </Text>
              </View>
            </Animated.View>

            {showThemeChooser ? (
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
            ) : null}
          </View>
        </ScrollView>
      </KeyboardAvoidingView>
      <KeyboardVisibilityObserver os={platformAdapter.os} onVisibilityChange={setKeyboardOpen} />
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
