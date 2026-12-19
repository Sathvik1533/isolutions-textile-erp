import React, { useEffect, useRef, useState } from 'react';
import { FlatList, Pressable, StyleSheet, Text, View } from 'react-native';
import { Redirect, useRouter } from 'expo-router';
import { Building2, Calendar, ChevronRight, GitBranch, Store } from 'lucide-react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { brand } from '@isolutions/design-tokens';

import { useAuth } from '@/auth/AuthContext';
import { Button } from '@/components/Button';
import { SkeletonGate } from '@/components/SkeletonGate';
import { StateBanner } from '@/components/StateBanner';
import {
  useOrgContext,
  type ContextEntityOption,
  type ContextOptionItem,
  type ContextOptionsResponse,
  type FinancialYearOption,
  type SelectableContextLevel,
} from '@/context';
import { triggerHaptic } from '@/theme/haptics';
import { getPlatformAdapter } from '@/theme/platform';
import { useTheme } from '@/theme/ThemeContext';

const LEVEL_HEADINGS: Readonly<Record<SelectableContextLevel, string>> = {
  company: 'Select company',
  branch: 'Select branch',
  outlet: 'Select outlet',
  financial_year: 'Select financial year',
};

const LEVEL_LABELS: Readonly<Record<SelectableContextLevel, string>> = {
  company: 'Company',
  branch: 'Branch',
  outlet: 'Outlet',
  financial_year: 'Financial year',
};

const LEVEL_ORDER: readonly SelectableContextLevel[] = [
  'company',
  'branch',
  'outlet',
  'financial_year',
];

function renderLevelIcon(level: SelectableContextLevel, size: number, color: string) {
  switch (level) {
    case 'company':
      return <Building2 size={size} color={color} />;
    case 'branch':
      return <GitBranch size={size} color={color} />;
    case 'outlet':
      return <Store size={size} color={color} />;
    case 'financial_year':
      return <Calendar size={size} color={color} />;
  }
}

function isFinancialYearOption(item: ContextOptionItem): item is FinancialYearOption {
  return 'label' in item;
}

function isEntityOption(item: ContextOptionItem): item is ContextEntityOption {
  return 'name' in item;
}

function describeLevelStatus(
  level: SelectableContextLevel,
  step: ContextOptionsResponse,
  labelValue: string | undefined,
): string | null {
  if (level === 'outlet' && step.skipped.includes('outlet')) {
    return 'Not applicable';
  }
  if (labelValue && labelValue.trim().length > 0) {
    return labelValue;
  }
  if (step.auto_selected.includes(level)) {
    return 'Auto-selected';
  }
  if (step.selected[level] !== null) {
    return 'Selected';
  }
  return null;
}

export default function ContextSelectionScreen() {
  const router = useRouter();
  const auth = useAuth();
  const orgContext = useOrgContext();
  const { palette, tokens } = useTheme();
  const platformAdapter = getPlatformAdapter();
  const navigatedRef = useRef(false);
  const [signingOut, setSigningOut] = useState(false);

  useEffect(() => {
    if (orgContext.status === 'selected' && !navigatedRef.current) {
      navigatedRef.current = true;
      void triggerHaptic('success');
      router.replace('/(tabs)');
      return;
    }

    if (orgContext.status !== 'selected') {
      navigatedRef.current = false;
    }
  }, [orgContext.status, router]);

  if (auth.status === 'unauthenticated') {
    return <Redirect href="/" />;
  }

  if (orgContext.status === 'no_access') {
    return <Redirect href="/no-access" />;
  }

  if (
    auth.status === 'loading' ||
    orgContext.status === 'loading' ||
    orgContext.status === 'idle' ||
    orgContext.status === 'selected'
  ) {
    return <SkeletonGate loading={true} testID="context-skeleton" variant="list" />;
  }

  const handleSignOut = async () => {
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

  if (orgContext.status === 'error') {
    const canRetry = orgContext.error?.retryable !== false;
    return (
      <SafeAreaView style={[styles.safeArea, { backgroundColor: palette.bg }]}>
        <View
          style={[
            styles.errorContainer,
            {
              paddingHorizontal: tokens.spacing.lg,
              paddingTop: tokens.spacing.lg,
              paddingBottom: tokens.spacing.xl + platformAdapter.safeAreaBottomClearance,
              gap: tokens.spacing.base,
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
            <Text
              accessibilityRole="header"
              style={{
                color: palette.text,
                fontSize: tokens.typography.title.fontSize,
                lineHeight: tokens.typography.title.lineHeight,
                fontWeight: tokens.typography.title.fontWeight,
              }}
            >
              Company context
            </Text>

            <StateBanner
              testID="context-error-banner"
              tone="error"
              title={orgContext.error?.title ?? 'Unable to load context'}
              message={orgContext.error?.message ?? 'Unable to load your workspace options.'}
              supportCode={orgContext.error?.requestId}
              actionLabel={canRetry ? 'Retry' : undefined}
              onAction={
                canRetry
                  ? () => {
                      void triggerHaptic('primaryTap');
                      void orgContext.retry();
                    }
                  : undefined
              }
            />

            <Button
              testID="context-sign-out-button"
              variant="secondary"
              label={signingOut ? 'Signing out...' : 'Sign out'}
              loading={signingOut}
              disabled={signingOut}
              onPress={() => {
                void handleSignOut();
              }}
            />
          </View>
        </View>
      </SafeAreaView>
    );
  }

  const step = orgContext.currentStep;
  if (!step || step.level === 'complete') {
    return <SkeletonGate loading={true} testID="context-skeleton" variant="list" />;
  }

  const currentLevel = step.level;
  const isEmptyOptions = step.state === 'ok' && step.options.length === 0;

  const summaryItems = (['company', 'branch', 'outlet', 'financial_year'] as const)
    .map((lvl) => {
      const labelValue =
        lvl === 'company'
          ? orgContext.labels.company
          : lvl === 'branch'
            ? orgContext.labels.branch
            : lvl === 'outlet'
              ? orgContext.labels.outlet
              : orgContext.labels.financial_year;
      const statusText = describeLevelStatus(lvl, step, labelValue);
      return statusText ? { level: lvl, label: LEVEL_LABELS[lvl], value: statusText } : null;
    })
    .filter(
      (
        entry,
      ): entry is {
        readonly level: SelectableContextLevel;
        readonly label: string;
        readonly value: string;
      } => entry !== null,
    );

  return (
    <SafeAreaView style={[styles.safeArea, { backgroundColor: palette.bg }]}>
      <View
        style={[
          styles.page,
          {
            paddingHorizontal: tokens.spacing.lg,
            paddingTop: tokens.spacing.lg,
            paddingBottom: tokens.spacing.base + platformAdapter.safeAreaBottomClearance,
          },
        ]}
      >
        <View
          style={[
            styles.column,
            styles.flex,
            { maxWidth: tokens.layout.maxFormWidth, gap: tokens.spacing.base },
          ]}
        >
          <View style={{ gap: tokens.spacing.xs }}>
            <Text
              accessibilityRole="header"
              style={{
                color: palette.info,
                fontSize: tokens.typography.caption.fontSize,
                lineHeight: tokens.typography.caption.lineHeight,
                fontWeight: tokens.typography.bodyStrong.fontWeight,
              }}
            >
              {brand.name}
            </Text>
            <Text
              accessibilityRole="header"
              style={{
                color: palette.text,
                fontSize: tokens.typography.title.fontSize,
                lineHeight: tokens.typography.title.lineHeight,
                fontWeight: tokens.typography.title.fontWeight,
              }}
            >
              {LEVEL_HEADINGS[currentLevel]}
            </Text>
            <Text
              style={{
                color: palette.textMuted,
                fontSize: tokens.typography.body.fontSize,
                lineHeight: tokens.typography.body.lineHeight,
              }}
            >
              Choose your active working context to continue.
            </Text>
          </View>

          {orgContext.revokedNotice ? (
            <StateBanner
              testID="context-revoked-notice"
              tone="warning"
              title="Previous context cleared"
              message="Your previous selection is no longer active. Please choose a valid company context."
            />
          ) : null}

          {orgContext.levelRestartNotice ? (
            <StateBanner
              testID="context-restart-notice"
              tone="info"
              title="Selection updated"
              message="That option is no longer available. Please pick again from this step."
            />
          ) : null}

          <View
            testID="context-summary"
            style={{
              backgroundColor: palette.surface,
              borderColor: palette.border,
              borderWidth: tokens.layout.borderWidth,
              borderRadius: tokens.radius.lg,
              padding: tokens.spacing.base,
              gap: tokens.spacing.sm,
            }}
          >
            <View
              accessibilityRole="progressbar"
              style={{
                flexDirection: 'row',
                alignItems: 'center',
                gap: tokens.spacing.xs,
              }}
            >
              {LEVEL_ORDER.map((lvl) => {
                const isCurrent = lvl === currentLevel;
                const isDone =
                  step.selected[lvl] !== null ||
                  (lvl === 'outlet' && step.skipped.includes('outlet'));
                return (
                  <View
                    key={lvl}
                    style={{
                      flex: 1,
                      height: tokens.spacing.xs,
                      borderRadius: tokens.radius.pill,
                      backgroundColor: isCurrent
                        ? palette.accent
                        : isDone
                          ? palette.info
                          : palette.border,
                    }}
                  />
                );
              })}
            </View>
            <View style={{ flexDirection: 'row', alignItems: 'center', gap: tokens.spacing.xs }}>
              {renderLevelIcon(currentLevel, tokens.layout.iconSizeSm, palette.accent)}
              <Text
                style={{
                  color: palette.textMuted,
                  fontSize: tokens.typography.caption.fontSize,
                  lineHeight: tokens.typography.caption.lineHeight,
                  fontWeight: tokens.typography.bodyStrong.fontWeight,
                }}
              >
                Current step: {LEVEL_LABELS[currentLevel]}
              </Text>
            </View>
            {summaryItems.length > 0 ? (
              summaryItems.map((entry) => (
                <Text
                  key={entry.level}
                  style={{
                    color: palette.text,
                    fontSize: tokens.typography.caption.fontSize,
                    lineHeight: tokens.typography.caption.lineHeight,
                  }}
                >
                  {entry.label}: {entry.value}
                </Text>
              ))
            ) : (
              <Text
                style={{
                  color: palette.textMuted,
                  fontSize: tokens.typography.caption.fontSize,
                  lineHeight: tokens.typography.caption.lineHeight,
                }}
              >
                Start by selecting your {LEVEL_LABELS[currentLevel].toLowerCase()}.
              </Text>
            )}
          </View>

          {isEmptyOptions ? (
            <View testID="context-empty-state" style={{ gap: tokens.spacing.base }}>
              <StateBanner
                tone="info"
                title={`No ${LEVEL_LABELS[currentLevel].toLowerCase()} options available`}
                message="No active entries were returned for this step. Retry or sign out to switch accounts."
                actionLabel="Retry"
                onAction={() => {
                  void triggerHaptic('primaryTap');
                  void orgContext.retry();
                }}
              />
              <Button
                testID="context-sign-out-button"
                variant="secondary"
                label={signingOut ? 'Signing out...' : 'Sign out'}
                loading={signingOut}
                disabled={signingOut}
                onPress={() => {
                  void handleSignOut();
                }}
              />
            </View>
          ) : (
            <FlatList
              testID="context-options-list"
              data={step.options}
              keyExtractor={(item) => item.id}
              keyboardDismissMode={platformAdapter.keyboardDismissMode}
              keyboardShouldPersistTaps="handled"
              contentContainerStyle={{
                gap: tokens.spacing.sm,
                paddingBottom: tokens.spacing.xl,
              }}
              renderItem={({ item }) => {
                const optionDisabled = orgContext.status === 'loading' || signingOut;
                return (
                  <Pressable
                    testID={`context-option-${item.id}`}
                    accessibilityRole="button"
                    accessibilityState={{ disabled: optionDisabled }}
                    disabled={optionDisabled}
                    accessibilityLabel={
                      isFinancialYearOption(item)
                        ? item.label
                        : isEntityOption(item)
                          ? `${item.name} (${item.code})`
                          : ''
                    }
                    onPress={() => {
                      if (optionDisabled) {
                        return;
                      }
                      void triggerHaptic('selectionTick');
                      void orgContext.selectOption(currentLevel, item.id);
                    }}
                    style={({ pressed }) => ({
                      minHeight: platformAdapter.minTouchTarget,
                      backgroundColor: pressed ? palette.surfaceRaised : palette.surface,
                      borderColor: pressed ? palette.accent : palette.border,
                      borderWidth: tokens.layout.borderWidth,
                      borderRadius: tokens.radius.lg,
                      paddingHorizontal: tokens.spacing.base,
                      paddingVertical: tokens.spacing.md,
                      flexDirection: 'row',
                      alignItems: 'center',
                      gap: tokens.spacing.md,
                      elevation: Math.min(
                        tokens.elevation[1].elevation,
                        platformAdapter.maxElevation,
                      ),
                    })}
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
                      {renderLevelIcon(currentLevel, tokens.layout.iconSizeMd, palette.info)}
                    </View>
                    <View style={[styles.flex, { gap: tokens.spacing.xs }]}>
                      {isFinancialYearOption(item) ? (
                        <>
                          <Text
                            style={{
                              color: palette.text,
                              fontSize: tokens.typography.bodyStrong.fontSize,
                              lineHeight: tokens.typography.bodyStrong.lineHeight,
                              fontWeight: tokens.typography.bodyStrong.fontWeight,
                            }}
                          >
                            {item.label}
                          </Text>
                          <Text
                            style={{
                              color: palette.textMuted,
                              fontSize: tokens.typography.caption.fontSize,
                              lineHeight: tokens.typography.caption.lineHeight,
                              fontVariant: [...tokens.typography.numeric.fontVariant],
                            }}
                          >
                            {item.start_date} – {item.end_date}
                          </Text>
                        </>
                      ) : isEntityOption(item) ? (
                        <>
                          <Text
                            style={{
                              color: palette.text,
                              fontSize: tokens.typography.bodyStrong.fontSize,
                              lineHeight: tokens.typography.bodyStrong.lineHeight,
                              fontWeight: tokens.typography.bodyStrong.fontWeight,
                            }}
                          >
                            {item.name}
                          </Text>
                          <Text
                            style={{
                              color: palette.textMuted,
                              fontSize: tokens.typography.caption.fontSize,
                              lineHeight: tokens.typography.caption.lineHeight,
                            }}
                          >
                            {item.code}
                          </Text>
                        </>
                      ) : null}
                    </View>
                    <ChevronRight size={tokens.layout.iconSizeMd} color={palette.textMuted} />
                  </Pressable>
                );
              }}
              ListFooterComponent={
                <View style={{ marginTop: tokens.spacing.base }}>
                  <Button
                    testID="context-sign-out-button"
                    variant="secondary"
                    label={signingOut ? 'Signing out...' : 'Sign out'}
                    loading={signingOut}
                    disabled={signingOut}
                    onPress={() => {
                      void handleSignOut();
                    }}
                  />
                </View>
              }
            />
          )}
        </View>
      </View>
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
  page: {
    flex: 1,
  },
  errorContainer: {
    flex: 1,
    justifyContent: 'center',
  },
  column: {
    width: '100%',
    alignSelf: 'center',
  },
});
