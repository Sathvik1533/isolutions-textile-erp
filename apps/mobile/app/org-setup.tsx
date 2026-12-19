import React, { useEffect, useRef, useState } from 'react';
import {
  AccessibilityInfo,
  KeyboardAvoidingView,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  View,
} from 'react-native';
import { useRouter } from 'expo-router';
import { ArrowLeft, Building2 } from 'lucide-react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { brand } from '@isolutions/design-tokens';

import { useAuth } from '@/auth/AuthContext';
import { OrgSetupError, useOrgSetup } from '@/auth/orgSetup';
import { Button } from '@/components/Button';
import { SkeletonGate } from '@/components/SkeletonGate';
import { StateBanner } from '@/components/StateBanner';
import { TextField } from '@/components/TextField';
import { useOrgContext } from '@/context';
import { triggerHaptic } from '@/theme/haptics';
import { getPlatformAdapter } from '@/theme/platform';
import { useTheme } from '@/theme/ThemeContext';

const WORKSPACE_CODE_MAX_LENGTH = 64;

interface OrgSetupBannerState {
  readonly title: string;
  readonly message: string;
  readonly retryable: boolean;
}

function mapOrgSetupError(err: unknown): OrgSetupBannerState {
  if (err instanceof OrgSetupError) {
    if (err.code === 'ORG_SETUP_UNAVAILABLE') {
      return {
        title: 'Service unavailable',
        message: err.message,
        retryable: true,
      };
    }
    return {
      title: 'Workspace not recognized',
      message: err.message,
      retryable: false,
    };
  }

  return {
    title: 'Unable to verify workspace',
    message: 'Organization setup is temporarily unavailable. Please try again.',
    retryable: true,
  };
}

export default function OrgSetupScreen() {
  const router = useRouter();
  const auth = useAuth();
  const orgSetup = useOrgSetup();
  const orgContext = useOrgContext();
  const { palette, tokens } = useTheme();
  const platformAdapter = getPlatformAdapter();

  const [workspaceCode, setWorkspaceCode] = useState('');
  const [fieldError, setFieldError] = useState<string | undefined>(undefined);
  const [bannerError, setBannerError] = useState<OrgSetupBannerState | null>(null);
  const [isSubmitting, setIsSubmitting] = useState(false);

  const initializedRef = useRef(false);
  const submitLockRef = useRef(false);
  const mountedRef = useRef(true);

  useEffect(() => {
    mountedRef.current = true;
    return () => {
      mountedRef.current = false;
    };
  }, []);

  useEffect(() => {
    if (!orgSetup.isLoading && !initializedRef.current) {
      initializedRef.current = true;
      setWorkspaceCode(orgSetup.organization?.workspaceCode ?? '');
    }
  }, [orgSetup.isLoading, orgSetup.organization?.workspaceCode]);

  if (orgSetup.isLoading) {
    return <SkeletonGate loading={true} testID="org-setup-skeleton" variant="form" />;
  }

  const showBack = router.canGoBack() || auth.status === 'authenticated';

  const handleBack = () => {
    void triggerHaptic('selectionTick');
    if (router.canGoBack()) {
      router.back();
      return;
    }
    router.replace(auth.status === 'authenticated' ? '/(tabs)/more' : '/');
  };

  const handleContinue = async () => {
    if (submitLockRef.current || isSubmitting) {
      return;
    }

    void triggerHaptic('primaryTap');
    setFieldError(undefined);
    setBannerError(null);

    const previousCode = orgSetup.organization?.workspaceCode ?? null;
    submitLockRef.current = true;
    setIsSubmitting(true);

    try {
      const saved = await orgSetup.saveOrganization(workspaceCode);
      if (!mountedRef.current) {
        return;
      }

      void triggerHaptic('success');

      if (auth.status === 'authenticated') {
        if (previousCode !== saved.workspaceCode) {
          orgContext.resetContextState();
          await auth.logout();
          if (!mountedRef.current) {
            return;
          }
          router.replace('/');
          return;
        }

        if (router.canGoBack()) {
          router.back();
        } else {
          router.replace('/(tabs)/more');
        }
        return;
      }

      router.replace('/');
    } catch (err) {
      if (!mountedRef.current) {
        return;
      }
      void triggerHaptic('error');
      const mapped = mapOrgSetupError(err);
      if (err instanceof OrgSetupError && err.code === 'INVALID_WORKSPACE_CODE') {
        setFieldError(mapped.message);
      }
      setBannerError(mapped);
      AccessibilityInfo.announceForAccessibility(mapped.message);
    } finally {
      submitLockRef.current = false;
      if (mountedRef.current) {
        setIsSubmitting(false);
      }
    }
  };

  return (
    <SafeAreaView style={[styles.safeArea, { backgroundColor: palette.bg }]}>
      <KeyboardAvoidingView
        style={styles.flex}
        behavior={platformAdapter.os === 'ios' ? 'padding' : undefined}
      >
        <ScrollView
          testID="org-setup-scroll"
          contentContainerStyle={[
            styles.scrollContent,
            {
              paddingHorizontal: tokens.spacing.lg,
              paddingTop: tokens.spacing.base,
              paddingBottom: tokens.spacing.xl + platformAdapter.safeAreaBottomClearance,
            },
          ]}
          keyboardShouldPersistTaps="handled"
          keyboardDismissMode={platformAdapter.keyboardDismissMode}
        >
          <View
            style={[
              styles.column,
              { maxWidth: tokens.layout.maxFormWidth, gap: tokens.spacing.base },
            ]}
          >
            {showBack ? (
              <View>
                <Pressable
                  testID="org-setup-back-button"
                  accessibilityRole="button"
                  accessibilityLabel="Go back"
                  onPress={handleBack}
                  style={{
                    width: platformAdapter.minTouchTarget,
                    height: platformAdapter.minTouchTarget,
                    borderRadius: tokens.radius.pill,
                    backgroundColor: palette.surface,
                    borderWidth: tokens.layout.borderWidth,
                    borderColor: palette.border,
                    alignItems: 'center',
                    justifyContent: 'center',
                    elevation: Math.min(
                      tokens.elevation[0].elevation,
                      platformAdapter.maxElevation,
                    ),
                  }}
                >
                  <ArrowLeft size={tokens.layout.iconSizeMd} color={palette.text} />
                </Pressable>
              </View>
            ) : null}

            <View style={{ gap: tokens.spacing.sm }}>
              <Text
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
                accessibilityRole="header"
                style={{
                  color: palette.text,
                  fontSize: tokens.typography.display.fontSize,
                  lineHeight: tokens.typography.display.lineHeight,
                  fontWeight: tokens.typography.display.fontWeight,
                  letterSpacing: tokens.typography.display.letterSpacing,
                }}
              >
                Organization setup
              </Text>
              <Text
                style={{
                  color: palette.textMuted,
                  fontSize: tokens.typography.body.fontSize,
                  lineHeight: tokens.typography.body.lineHeight,
                }}
              >
                Enter the workspace code provided by your company administrator.
              </Text>
            </View>

            {!orgSetup.organization && !bannerError ? (
              <StateBanner
                testID="org-setup-empty-state"
                tone="info"
                title="No organization configured"
                message="Set up your organization once on this device. You can change it later in Settings."
              />
            ) : null}

            {auth.status === 'authenticated' && orgSetup.organization ? (
              <StateBanner
                testID="org-setup-current-banner"
                tone="info"
                title={`Current organization: ${orgSetup.organization.displayName}`}
                message="Switching to a different workspace will sign out your current session."
              />
            ) : null}

            <TextField
              testID="org-workspace-input"
              fieldTestID="org-workspace-field"
              helperTestID="org-workspace-helper"
              clearable
              clearTestID="org-workspace-clear"
              label="Workspace code"
              value={workspaceCode}
              onChangeText={(next) => {
                setWorkspaceCode(next);
                if (fieldError) {
                  setFieldError(undefined);
                }
                if (bannerError) {
                  setBannerError(null);
                }
              }}
              error={fieldError}
              leadingIcon={(color) => <Building2 size={tokens.layout.iconSizeMd} color={color} />}
              placeholder="Enter workspace code"
              autoCapitalize="none"
              autoCorrect={false}
              maxLength={WORKSPACE_CODE_MAX_LENGTH}
              returnKeyType="go"
              editable={!isSubmitting}
              onSubmitEditing={() => {
                void handleContinue();
              }}
            />

            {bannerError ? (
              <StateBanner
                testID="org-setup-error-banner"
                tone="error"
                title={bannerError.title}
                message={bannerError.message}
                actionLabel={bannerError.retryable ? 'Retry' : undefined}
                onAction={bannerError.retryable ? () => void handleContinue() : undefined}
              />
            ) : null}

            <Button
              testID="org-continue-button"
              label={isSubmitting ? 'Verifying...' : 'Continue'}
              loading={isSubmitting}
              disabled={isSubmitting}
              onPress={() => {
                void handleContinue();
              }}
              accessibilityHint="Verifies and saves your organization workspace code"
            />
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
});
