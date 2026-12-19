import React, { useState } from 'react';
import { Pressable, ScrollView, StyleSheet, Text, View } from 'react-native';
import { useRouter } from 'expo-router';
import { SafeAreaView } from 'react-native-safe-area-context';
import type { ThemeMode } from '@isolutions/design-tokens';

import { useAuth } from '@/auth/AuthContext';
import { useOrgSetup } from '@/auth/orgSetup';
import { Button } from '@/components/Button';
import { StateBanner } from '@/components/StateBanner';
import { useOrgContext, type ContextLabels, type ContextSelection } from '@/context';
import { triggerHaptic } from '@/theme/haptics';
import { useTheme } from '@/theme/ThemeContext';

const THEME_OPTIONS: readonly { readonly mode: ThemeMode; readonly label: string }[] = [
  { mode: 'system', label: 'System' },
  { mode: 'light', label: 'Light' },
  { mode: 'dark', label: 'Dark' },
];

function formatContextLine(labels: ContextLabels, selection: ContextSelection | null): string {
  const parts = [labels.company, labels.branch, labels.outlet, labels.financial_year].filter(
    (part): part is string => typeof part === 'string' && part.trim().length > 0,
  );
  if (parts.length > 0) {
    return parts.join(' · ');
  }
  return selection ? 'Context active' : 'No context selected';
}

export default function MoreTabScreen() {
  const router = useRouter();
  const { logout, logoutAll } = useAuth();
  const orgSetup = useOrgSetup();
  const orgContext = useOrgContext();
  const { mode, resolvedMode, setMode, palette, tokens, minTouchTarget } = useTheme();
  const [signingOut, setSigningOut] = useState<'none' | 'device' | 'all'>('none');

  const handleSignOut = async () => {
    if (signingOut !== 'none') {
      return;
    }
    setSigningOut('device');
    try {
      orgContext.resetContextState();
      await logout();
      router.replace('/');
    } finally {
      setSigningOut('none');
    }
  };

  const handleSignOutAll = async () => {
    if (signingOut !== 'none') {
      return;
    }
    setSigningOut('all');
    try {
      orgContext.resetContextState();
      await logoutAll();
      router.replace('/');
    } finally {
      setSigningOut('none');
    }
  };

  return (
    <SafeAreaView edges={['bottom']} style={[styles.safeArea, { backgroundColor: palette.bg }]}>
      <ScrollView contentContainerStyle={{ padding: tokens.spacing.lg, gap: tokens.spacing.base }}>
        <View style={{ gap: tokens.spacing.xs }}>
          <Text
            accessibilityRole="header"
            style={{
              color: palette.text,
              fontSize: tokens.typography.title.fontSize,
              lineHeight: tokens.typography.title.lineHeight,
              fontWeight: tokens.typography.title.fontWeight,
            }}
          >
            More
          </Text>
          <Text
            style={{
              color: palette.textMuted,
              fontSize: tokens.typography.body.fontSize,
              lineHeight: tokens.typography.body.lineHeight,
            }}
          >
            Settings, appearance, admin monitoring, and session controls.
          </Text>
        </View>

        <View
          style={{
            backgroundColor: palette.surface,
            borderColor: palette.border,
            borderWidth: tokens.layout.borderWidth,
            borderRadius: tokens.radius.md,
            padding: tokens.spacing.base,
            gap: tokens.spacing.md,
          }}
        >
          <Text
            style={{
              color: palette.text,
              fontSize: tokens.typography.bodyStrong.fontSize,
              lineHeight: tokens.typography.bodyStrong.lineHeight,
              fontWeight: tokens.typography.bodyStrong.fontWeight,
            }}
          >
            Appearance (active: {resolvedMode})
          </Text>
          <View style={{ flexDirection: 'row', gap: tokens.spacing.sm }}>
            {THEME_OPTIONS.map((option) => {
              const selected = mode === option.mode;
              return (
                <Pressable
                  key={option.mode}
                  testID={`more-theme-${option.mode}`}
                  accessibilityRole="button"
                  accessibilityLabel={`Switch theme to ${option.label}`}
                  accessibilityState={{ selected }}
                  onPress={() => setMode(option.mode)}
                  style={{
                    flex: 1,
                    minHeight: minTouchTarget,
                    borderRadius: tokens.radius.pill,
                    backgroundColor: selected ? palette.primary : palette.bg,
                    borderWidth: tokens.layout.borderWidth,
                    borderColor: selected ? palette.primary : palette.border,
                    alignItems: 'center',
                    justifyContent: 'center',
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

        {orgSetup.managed || orgContext.managed ? (
          <View
            testID="more-org-context-card"
            style={{
              backgroundColor: palette.surface,
              borderColor: palette.border,
              borderWidth: tokens.layout.borderWidth,
              borderRadius: tokens.radius.md,
              padding: tokens.spacing.base,
              gap: tokens.spacing.md,
            }}
          >
            <Text
              style={{
                color: palette.text,
                fontSize: tokens.typography.bodyStrong.fontSize,
                lineHeight: tokens.typography.bodyStrong.lineHeight,
                fontWeight: tokens.typography.bodyStrong.fontWeight,
              }}
            >
              Organization & Context
            </Text>
            <View style={{ gap: tokens.spacing.xs }}>
              <Text
                style={{
                  color: palette.textMuted,
                  fontSize: tokens.typography.caption.fontSize,
                  lineHeight: tokens.typography.caption.lineHeight,
                }}
              >
                Organization:{' '}
                {orgSetup.organization
                  ? `${orgSetup.organization.displayName} (${orgSetup.organization.workspaceCode})`
                  : 'Not configured'}
              </Text>
              <Text
                style={{
                  color: palette.textMuted,
                  fontSize: tokens.typography.caption.fontSize,
                  lineHeight: tokens.typography.caption.lineHeight,
                }}
              >
                Active context: {formatContextLine(orgContext.labels, orgContext.selection)}
              </Text>
            </View>
            <View style={{ gap: tokens.spacing.sm }}>
              <Button
                testID="more-change-org-button"
                variant="secondary"
                label="Change organization"
                onPress={() => {
                  void triggerHaptic('selectionTick');
                  router.push('/org-setup');
                }}
              />
              {orgContext.managed ? (
                <Button
                  testID="more-switch-context-button"
                  variant="secondary"
                  label="Switch company context"
                  disabled={signingOut !== 'none' || orgContext.status === 'loading'}
                  onPress={() => {
                    void triggerHaptic('selectionTick');
                    void orgContext.switchContext();
                  }}
                />
              ) : null}
            </View>
          </View>
        ) : null}

        <StateBanner
          tone="info"
          title="Candidate palette pending O06"
          message={`Token status: ${tokens.status}. Admin and billing tools are deferred to later milestones.`}
        />

        <View style={{ gap: tokens.spacing.sm }}>
          <Button
            testID="more-sign-out-button"
            variant="secondary"
            label={signingOut === 'device' ? 'Signing out...' : 'Sign out'}
            loading={signingOut === 'device'}
            disabled={signingOut !== 'none'}
            onPress={() => {
              void handleSignOut();
            }}
          />
          <Button
            testID="more-sign-out-all-button"
            variant="destructive"
            label={signingOut === 'all' ? 'Signing out all devices...' : 'Sign out all devices'}
            loading={signingOut === 'all'}
            disabled={signingOut !== 'none'}
            onPress={() => {
              void handleSignOutAll();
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
});
