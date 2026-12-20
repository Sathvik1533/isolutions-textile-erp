import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { Pressable, SectionList, StyleSheet, Text, View } from 'react-native';
import { useRouter } from 'expo-router';
import { ChevronRight, FileBarChart2 } from 'lucide-react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { brand } from '@isolutions/design-tokens';

import { useAuth } from '@/auth/AuthContext';
import { ApiClientError, createRequestId } from '@/auth/apiClient';
import { mapAuthError } from '@/auth/sessionManager';
import { SkeletonGate } from '@/components/SkeletonGate';
import { StateBanner } from '@/components/StateBanner';
import { useOrgContext } from '@/context';
import {
  getReportsTransportMode,
  reportsApi,
  type ReportCatalogueGroup,
  type ReportCatalogueItem,
} from '@/reports';
import { triggerHaptic } from '@/theme/haptics';
import { getPlatformAdapter } from '@/theme/platform';
import { useTheme } from '@/theme/ThemeContext';

type CatalogueLoadState =
  | { readonly kind: 'loading' }
  | { readonly kind: 'empty' }
  | {
      readonly kind: 'error';
      readonly title: string;
      readonly message: string;
      readonly supportCode: string;
    }
  | { readonly kind: 'ready'; readonly groups: readonly ReportCatalogueGroup[] };

interface ReportSection {
  readonly id: string;
  readonly title: string;
  readonly data: readonly ReportCatalogueItem[];
}

function mapCatalogueError(err: unknown): Extract<CatalogueLoadState, { kind: 'error' }> {
  if (
    err instanceof ApiClientError &&
    (err.code === 'TENANT_UNAVAILABLE' || err.code === 'TENANT_BUSY')
  ) {
    return {
      kind: 'error',
      title: 'Report service unavailable',
      message: 'Temporarily unavailable. Try again shortly.',
      supportCode: err.requestId,
    };
  }
  const mapped = mapAuthError(err);
  return {
    kind: 'error',
    title: mapped.title,
    message: mapped.message,
    supportCode: mapped.requestId || createRequestId(),
  };
}

export default function ReportsTabScreen() {
  const router = useRouter();
  const auth = useAuth();
  const orgContext = useOrgContext();
  const { palette, tokens } = useTheme();
  const platformAdapter = getPlatformAdapter();
  const isMockMode = getReportsTransportMode() === 'mock';
  const [loadState, setLoadState] = useState<CatalogueLoadState>({ kind: 'loading' });
  const [reloadTick, setReloadTick] = useState(0);
  const requestSeqRef = useRef(0);
  const mountedRef = useRef(true);

  const selectionKey = orgContext.selection
    ? [
        orgContext.selection.company,
        orgContext.selection.branch,
        orgContext.selection.outlet ?? '',
        orgContext.selection.financial_year,
      ].join('|')
    : 'none';

  const canLoadCatalogue =
    auth.status === 'authenticated' && (!orgContext.managed || orgContext.status === 'selected');

  const fetchKey = `${canLoadCatalogue}:${selectionKey}:${reloadTick}`;
  const [prevFetchKey, setPrevFetchKey] = useState(fetchKey);
  if (fetchKey !== prevFetchKey) {
    setPrevFetchKey(fetchKey);
    if (canLoadCatalogue && loadState.kind !== 'loading') {
      setLoadState({ kind: 'loading' });
    }
  }

  useEffect(() => {
    mountedRef.current = true;
    return () => {
      mountedRef.current = false;
    };
  }, []);

  useEffect(() => {
    if (!canLoadCatalogue) {
      return;
    }

    const seq = ++requestSeqRef.current;

    void reportsApi
      .getCatalogue()
      .then((res) => {
        if (!mountedRef.current || seq !== requestSeqRef.current) {
          return;
        }
        const nonEmptyGroups = res.data.groups.filter((g) => g.reports.length > 0);
        if (nonEmptyGroups.length === 0) {
          setLoadState({ kind: 'empty' });
          return;
        }
        setLoadState({ kind: 'ready', groups: nonEmptyGroups });
      })
      .catch((err) => {
        if (!mountedRef.current || seq !== requestSeqRef.current) {
          return;
        }
        setLoadState(mapCatalogueError(err));
      });
  }, [canLoadCatalogue, selectionKey, reloadTick]);

  const handleReload = useCallback(() => {
    void triggerHaptic('primaryTap');
    setReloadTick((prev) => prev + 1);
  }, []);

  const sections: readonly ReportSection[] = useMemo(() => {
    if (loadState.kind !== 'ready') {
      return [];
    }
    return loadState.groups.map((group) => ({
      id: group.id,
      title: group.name,
      data: group.reports,
    }));
  }, [loadState]);

  if (loadState.kind === 'loading') {
    return <SkeletonGate loading={true} variant="list" testID="reports-list-skeleton" />;
  }

  return (
    <SafeAreaView edges={['bottom']} style={[styles.safeArea, { backgroundColor: palette.bg }]}>
      <SectionList
        testID="reports-list"
        sections={sections}
        keyExtractor={(item) => item.id}
        stickySectionHeadersEnabled={false}
        keyboardDismissMode={platformAdapter.keyboardDismissMode}
        contentContainerStyle={{
          padding: tokens.spacing.lg,
          paddingBottom: tokens.spacing.xl + platformAdapter.safeAreaBottomClearance,
          gap: tokens.spacing.sm,
        }}
        ListHeaderComponent={
          <View style={{ gap: tokens.spacing.xs, marginBottom: tokens.spacing.sm }}>
            <Text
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
              Reports
            </Text>
            <Text
              style={{
                color: palette.textMuted,
                fontSize: tokens.typography.body.fontSize,
                lineHeight: tokens.typography.body.lineHeight,
              }}
            >
              Select a report to configure filters and search.
            </Text>
            {isMockMode ? (
              <StateBanner
                testID="reports-mock-banner"
                tone="info"
                title="Sample report data"
                message="Mock reports mode is active. Showing local sample data."
              />
            ) : null}
          </View>
        }
        ListEmptyComponent={
          loadState.kind === 'error' ? (
            <StateBanner
              testID="reports-error-state"
              tone="error"
              title={loadState.title}
              message={loadState.message}
              supportCode={loadState.supportCode}
              actionLabel="Retry"
              onAction={handleReload}
            />
          ) : (
            <StateBanner
              testID="reports-empty-state"
              tone="info"
              title="No reports available"
              message="No reports are enabled for the selected company context."
              actionLabel="Retry"
              onAction={handleReload}
            />
          )
        }
        renderSectionHeader={({ section }) => (
          <View style={{ marginTop: tokens.spacing.md, marginBottom: tokens.spacing.xs }}>
            <Text
              accessibilityRole="header"
              style={{
                color: palette.textMuted,
                fontSize: tokens.typography.caption.fontSize,
                lineHeight: tokens.typography.caption.lineHeight,
                fontWeight: tokens.typography.bodyStrong.fontWeight,
              }}
            >
              {section.title}
            </Text>
          </View>
        )}
        renderItem={({ item }) => (
          <Pressable
            testID={`report-item-${item.id}`}
            accessibilityRole="button"
            accessibilityLabel={item.name}
            onPress={() => {
              void triggerHaptic('selectionTick');
              router.push(`/reports/${encodeURIComponent(item.id)}`);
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
              elevation: Math.min(tokens.elevation[1].elevation, platformAdapter.maxElevation),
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
              <FileBarChart2 size={tokens.layout.iconSizeMd} color={palette.accent} />
            </View>
            <View style={styles.flex}>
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
            </View>
            <ChevronRight size={tokens.layout.iconSizeMd} color={palette.textMuted} />
          </Pressable>
        )}
      />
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
});
