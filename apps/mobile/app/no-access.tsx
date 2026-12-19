import React, { useState } from 'react';
import { ScrollView, StyleSheet, Text, View } from 'react-native';
import { Redirect, useRouter } from 'expo-router';
import { ShieldAlert } from 'lucide-react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { brand } from '@isolutions/design-tokens';

import { useAuth } from '@/auth/AuthContext';
import { Button } from '@/components/Button';
import { SkeletonGate } from '@/components/SkeletonGate';
import { StateBanner } from '@/components/StateBanner';
import { useOrgContext } from '@/context';
import { triggerHaptic } from '@/theme/haptics';
import { getPlatformAdapter } from '@/theme/platform';
import { useTheme } from '@/theme/ThemeContext';

export default function NoAccessScreen() {
  const router = useRouter();
  const auth = useAuth();
  const orgContext = useOrgContext();
  const { palette, tokens } = useTheme();
  const platformAdapter = getPlatformAdapter();
  const [signingOut, setSigningOut] = useState(false);

  if (auth.status === 'unauthenticated') {
    return <Redirect href="/" />;
  }

  if (
    auth.status === 'loading' ||
    orgContext.status === 'loading' ||
    orgContext.status === 'idle'
  ) {
    return <SkeletonGate loading={true} testID="no-access-skeleton" variant="notice" />;
  }

  if (orgContext.status === 'selected') {
    return <Redirect href="/(tabs)" />;
  }

  if (orgContext.status === 'needs_selection') {
    return <Redirect href="/context" />;
  }

  const handleLogout = async () => {
    if (signingOut) {
      return;
    }
    void triggerHaptic('primaryTap');
    setSigningOut(true);
    try {
      orgContext.resetContextState();
      await auth.logout();
      router.replace('/');
    } finally {
      setSigningOut(false);
    }
  };

  return (
    <SafeAreaView style={[styles.safeArea, { backgroundColor: palette.bg }]}>
      <ScrollView
        contentContainerStyle={[
          styles.scrollContent,
          {
            paddingHorizontal: tokens.spacing.lg,
            paddingTop: tokens.spacing.lg,
            paddingBottom: tokens.spacing.xl + platformAdapter.safeAreaBottomClearance,
          },
        ]}
      >
        <View
          style={[
            styles.column,
            { maxWidth: tokens.layout.maxFormWidth, gap: tokens.spacing.base },
          ]}
        >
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

          {orgContext.status === 'error' ? (
            <StateBanner
              testID="no-access-error-banner"
              tone="error"
              title={orgContext.error?.title ?? 'Service unavailable'}
              message={
                orgContext.error?.message ?? 'Unable to verify your company access right now.'
              }
              supportCode={orgContext.error?.requestId}
              actionLabel={orgContext.error?.retryable === false ? undefined : 'Retry'}
              onAction={
                orgContext.error?.retryable === false
                  ? undefined
                  : () => {
                      void triggerHaptic('primaryTap');
                      void orgContext.retry();
                    }
              }
            />
          ) : (
            <View
              testID="no-access-empty-state"
              style={{
                backgroundColor: palette.surface,
                borderColor: palette.border,
                borderWidth: tokens.layout.borderWidth,
                borderRadius: tokens.radius.lg,
                padding: tokens.spacing.lg,
                gap: tokens.spacing.md,
                elevation: Math.min(tokens.elevation[1].elevation, platformAdapter.maxElevation),
              }}
            >
              <View
                style={{
                  width: platformAdapter.minTouchTarget,
                  height: platformAdapter.minTouchTarget,
                  borderRadius: tokens.radius.md,
                  backgroundColor: palette.surfaceRaised,
                  borderColor: palette.border,
                  borderWidth: tokens.layout.borderWidth,
                  alignItems: 'center',
                  justifyContent: 'center',
                }}
              >
                <ShieldAlert size={tokens.layout.iconSizeLg} color={palette.warning} />
              </View>
              <Text
                accessibilityRole="header"
                style={{
                  color: palette.text,
                  fontSize: tokens.typography.title.fontSize,
                  lineHeight: tokens.typography.title.lineHeight,
                  fontWeight: tokens.typography.title.fontWeight,
                }}
              >
                No company access
              </Text>
              <Text
                style={{
                  color: palette.textMuted,
                  fontSize: tokens.typography.body.fontSize,
                  lineHeight: tokens.typography.body.lineHeight,
                }}
              >
                Your account does not currently have access to any company in this workspace.
                Contact your company administrator, retry after access is granted, or sign out to
                switch accounts.
              </Text>
              <Button
                testID="no-access-retry-button"
                variant="secondary"
                label="Retry"
                disabled={signingOut}
                accessibilityHint="Checks again whether your account has company access"
                onPress={() => {
                  void triggerHaptic('primaryTap');
                  void orgContext.retry();
                }}
              />
            </View>
          )}

          <Button
            testID="no-access-logout-button"
            variant="destructive"
            label={signingOut ? 'Signing out...' : 'Log out'}
            loading={signingOut}
            disabled={signingOut}
            onPress={() => {
              void handleLogout();
            }}
          />
        </View>
      </ScrollView>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  safeArea: {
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
