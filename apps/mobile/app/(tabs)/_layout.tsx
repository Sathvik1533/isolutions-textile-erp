import React, { useState } from 'react';
import { ActivityIndicator, StyleSheet, Text, View } from 'react-native';
import { Redirect, Tabs, useRouter } from 'expo-router';
import { Bot, FileBarChart2, Home, Menu } from 'lucide-react-native';
import { SafeAreaView } from 'react-native-safe-area-context';

import { useAuth } from '@/auth/AuthContext';
import { useOrgSetup } from '@/auth/orgSetup';
import { Button } from '@/components/Button';
import { ContextHeaderBar } from '@/components/ContextHeaderBar';
import { OfflineBanner } from '@/components/OfflineBanner';
import { SkeletonGate } from '@/components/SkeletonGate';
import { StateBanner } from '@/components/StateBanner';
import { useOrgContext } from '@/context';
import { useTheme } from '@/theme/ThemeContext';

export default function TabsLayout() {
  const router = useRouter();
  const { status, logout } = useAuth();
  const orgSetup = useOrgSetup();
  const orgContext = useOrgContext();
  const { palette, tokens } = useTheme();
  const [signingOut, setSigningOut] = useState(false);

  const handleSignOut = async () => {
    if (signingOut) {
      return;
    }
    setSigningOut(true);
    try {
      orgContext.resetContextState();
      await logout();
      router.replace('/');
    } finally {
      setSigningOut(false);
    }
  };

  if (status === 'loading') {
    return (
      <View
        testID="auth-loading-guard"
        accessibilityRole="progressbar"
        accessibilityLabel="Checking session"
        style={[
          styles.loadingContainer,
          {
            backgroundColor: palette.bg,
            padding: tokens.spacing.lg,
            gap: tokens.spacing.md,
          },
        ]}
      >
        <ActivityIndicator size="large" color={palette.primary} />
        <Text
          style={{
            color: palette.textMuted,
            fontSize: tokens.typography.body.fontSize,
            lineHeight: tokens.typography.body.lineHeight,
          }}
        >
          Checking session...
        </Text>
      </View>
    );
  }

  if (status === 'unauthenticated') {
    return <Redirect href="/" />;
  }

  if (orgContext.managed) {
    if (orgContext.status === 'loading' || orgContext.status === 'idle') {
      return <SkeletonGate loading={true} testID="tabs-context-skeleton" variant="screen" />;
    }

    if (orgContext.status === 'no_access') {
      return <Redirect href="/no-access" />;
    }

    if (orgContext.status === 'needs_selection') {
      return <Redirect href="/context" />;
    }

    if (orgContext.status === 'error') {
      const canRetry = orgContext.error?.retryable !== false;
      return (
        <SafeAreaView style={[styles.shell, { backgroundColor: palette.bg }]}>
          <View
            style={[
              styles.errorContainer,
              {
                padding: tokens.spacing.lg,
                gap: tokens.spacing.base,
              },
            ]}
          >
            <StateBanner
              testID="tabs-context-error-banner"
              tone="error"
              title={orgContext.error?.title ?? 'Unable to load context'}
              message={orgContext.error?.message ?? 'Unable to verify your company context.'}
              supportCode={orgContext.error?.requestId}
              actionLabel={canRetry ? 'Retry' : undefined}
              onAction={
                canRetry
                  ? () => {
                      void orgContext.retry();
                    }
                  : undefined
              }
            />
            <Button
              testID="tabs-context-sign-out-button"
              variant="secondary"
              label={signingOut ? 'Signing out...' : 'Sign out'}
              loading={signingOut}
              disabled={signingOut}
              onPress={() => {
                void handleSignOut();
              }}
            />
          </View>
        </SafeAreaView>
      );
    }
  }

  const tabsNode = (
    <Tabs
      screenOptions={{
        headerStyle: {
          backgroundColor: palette.bg,
        },
        headerTintColor: palette.text,
        headerTitleStyle: {
          fontSize: tokens.typography.heading.fontSize,
          fontWeight: tokens.typography.heading.fontWeight,
        },
        tabBarActiveTintColor: palette.primary,
        tabBarInactiveTintColor: palette.textMuted,
        tabBarStyle: {
          backgroundColor: palette.surface,
          borderTopColor: palette.border,
          borderTopWidth: tokens.layout.borderWidth,
        },
        tabBarLabelStyle: {
          fontSize: tokens.typography.caption.fontSize,
          fontWeight: tokens.typography.bodyStrong.fontWeight,
        },
      }}
    >
      <Tabs.Screen
        name="index"
        options={{
          title: 'Home',
          tabBarAccessibilityLabel: 'Home tab',
          tabBarIcon: ({ color }) => <Home size={tokens.layout.iconSizeMd} color={color} />,
        }}
      />
      <Tabs.Screen
        name="reports"
        options={{
          title: 'Reports',
          tabBarAccessibilityLabel: 'Reports tab',
          tabBarIcon: ({ color }) => (
            <FileBarChart2 size={tokens.layout.iconSizeMd} color={color} />
          ),
        }}
      />
      <Tabs.Screen
        name="ai"
        options={{
          title: 'AI Studio',
          tabBarAccessibilityLabel: 'AI Studio tab',
          tabBarIcon: ({ color }) => <Bot size={tokens.layout.iconSizeMd} color={color} />,
        }}
      />
      <Tabs.Screen
        name="more"
        options={{
          title: 'More',
          tabBarAccessibilityLabel: 'More tab',
          tabBarIcon: ({ color }) => <Menu size={tokens.layout.iconSizeMd} color={color} />,
        }}
      />
    </Tabs>
  );

  if (!orgContext.managed) {
    return (
      <View style={[styles.shell, { backgroundColor: palette.bg }]}>
        <OfflineBanner />
        <View style={styles.shell}>{tabsNode}</View>
      </View>
    );
  }

  return (
    <View style={[styles.shell, { backgroundColor: palette.bg }]}>
      <SafeAreaView edges={['top']} style={{ backgroundColor: palette.surface }}>
        <ContextHeaderBar
          organizationName={orgSetup.organization?.displayName}
          labels={orgContext.labels}
          selection={orgContext.selection}
          switching={orgContext.status === 'loading'}
          onSwitch={() => {
            void orgContext.switchContext();
          }}
        />
      </SafeAreaView>
      <OfflineBanner
        onRetry={() => {
          void orgContext.loadInitialContext();
        }}
      />
      <View style={styles.shell}>{tabsNode}</View>
    </View>
  );
}

const styles = StyleSheet.create({
  shell: {
    flex: 1,
  },
  loadingContainer: {
    flex: 1,
    alignItems: 'center',
    justifyContent: 'center',
  },
  errorContainer: {
    flex: 1,
    justifyContent: 'center',
  },
});
