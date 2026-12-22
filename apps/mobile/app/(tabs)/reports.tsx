import React, {
  useCallback,
  useEffect,
  useMemo,
  useRef,
  useState,
  useSyncExternalStore,
} from 'react';
import { Pressable, SectionList, StyleSheet, Text, View } from 'react-native';
import { useFocusEffect, useRouter } from 'expo-router';
import { ChevronRight, FileBarChart2, Star } from 'lucide-react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { brand } from '@isolutions/design-tokens';

import { useAuth } from '@/auth/AuthContext';
import { ApiClientError, createRequestId } from '@/auth/apiClient';
import { mapAuthError } from '@/auth/sessionManager';
import { ReportOpenTabsBar } from '@/components/ReportOpenTabsBar';
import { SkeletonGate } from '@/components/SkeletonGate';
import { formatWatermarkTime } from '@/components/OfflineBanner';
import { StateBanner } from '@/components/StateBanner';
import { useOrgContext } from '@/context';
import {
  buildWorkspaceContextKey,
  getReportsTransportMode,
  reportsApi,
  reportTabsStore,
  type ReportCatalogueGroup,
  type ReportShortcutItem,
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
  | {
      readonly kind: 'ready';
      readonly groups: readonly ReportCatalogueGroup[];
      readonly favourites: readonly ReportShortcutItem[];
      readonly recents: readonly ReportShortcutItem[];
      /** Set only when the network is lost and this is a saved copy (server-UTC time it was saved). */
      readonly staleAsOfUtc: string | null;
    };

type SectionKind = 'favourites' | 'recents' | 'group';

interface SectionRowItem {
  readonly key: string;
  readonly sectionKind: SectionKind;
  readonly id: string;
  readonly name: string;
  readonly version: number;
  readonly group_id: string;
}

interface ReportSection {
  readonly id: string;
  readonly kind: SectionKind;
  readonly title: string;
  readonly data: readonly SectionRowItem[];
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
  const [pendingStarIds, setPendingStarIds] = useState<Readonly<Record<string, boolean>>>({});
  const pendingStarIdsRef = useRef<Set<string>>(new Set());
  const requestSeqRef = useRef(0);
  const mountedRef = useRef(true);
  const hasFocusedWhileReadyRef = useRef(false);

  const selectionKey = orgContext.selection
    ? [
        orgContext.selection.company,
        orgContext.selection.branch,
        orgContext.selection.outlet ?? '',
        orgContext.selection.financial_year,
      ].join('|')
    : 'none';

  const contextKey = buildWorkspaceContextKey(auth.session?.sid, orgContext.selection);
  const getWorkspaceSnapshot = useCallback(
    () => reportTabsStore.getWorkspace(contextKey),
    [contextKey],
  );
  const workspace = useSyncExternalStore(
    reportTabsStore.subscribe,
    getWorkspaceSnapshot,
    getWorkspaceSnapshot,
  );

  const canLoadCatalogue =
    auth.status === 'authenticated' && (!orgContext.managed || orgContext.status === 'selected');

  const contextScopeKey = `${canLoadCatalogue}:${selectionKey}`;
  const [prevScopeKey, setPrevScopeKey] = useState(contextScopeKey);
  if (contextScopeKey !== prevScopeKey) {
    setPrevScopeKey(contextScopeKey);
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
        const favourites = res.data.favourites ?? [];
        const recents = res.data.recents ?? [];
        const visibleIds = nonEmptyGroups.flatMap((g) => g.reports.map((r) => r.id));
        reportTabsStore.reconcileWithVisibleReportIds(contextKey, visibleIds);

        if (nonEmptyGroups.length === 0 && favourites.length === 0 && recents.length === 0) {
          setLoadState({ kind: 'empty' });
          return;
        }
        setLoadState({
          kind: 'ready',
          groups: nonEmptyGroups,
          favourites,
          recents,
          staleAsOfUtc: res.staleAsOfUtc ?? null,
        });
      })
      .catch((err) => {
        if (!mountedRef.current || seq !== requestSeqRef.current) {
          return;
        }
        setLoadState(mapCatalogueError(err));
      });
  }, [canLoadCatalogue, selectionKey, contextKey, reloadTick]);

  useFocusEffect(
    useCallback(() => {
      if (!canLoadCatalogue) {
        hasFocusedWhileReadyRef.current = false;
        return;
      }
      if (!hasFocusedWhileReadyRef.current) {
        hasFocusedWhileReadyRef.current = true;
        return;
      }
      setReloadTick((prev) => prev + 1);
    }, [canLoadCatalogue]),
  );

  const handleReload = useCallback(() => {
    void triggerHaptic('primaryTap');
    if (loadState.kind !== 'ready') {
      setLoadState({ kind: 'loading' });
    }
    setReloadTick((prev) => prev + 1);
  }, [loadState.kind]);

  const handleOpenReport = useCallback(
    (item: SectionRowItem) => {
      void triggerHaptic('selectionTick');
      reportTabsStore.openTab(contextKey, {
        id: item.id,
        name: item.name,
        group_id: item.group_id,
      });
      void reportsApi.recordOpened(item.id).catch((err) => {
        if (err instanceof ApiClientError && err.code === 'NOT_FOUND') {
          reportTabsStore.closeReport(contextKey, item.id);
          if (mountedRef.current) {
            setReloadTick((prev) => prev + 1);
          }
        }
      });
      router.push(`/reports/${encodeURIComponent(item.id)}`);
    },
    [contextKey, router],
  );

  const handleSelectOpenTab = useCallback(
    (reportId: string) => {
      reportTabsStore.setActiveTab(contextKey, reportId);
      router.push(`/reports/${encodeURIComponent(reportId)}`);
    },
    [contextKey, router],
  );

  const handleCloseOpenTab = useCallback(
    (reportId: string) => {
      reportTabsStore.closeTabAndClearData(contextKey, reportId);
    },
    [contextKey],
  );

  const favouriteIdSet = useMemo(() => {
    if (loadState.kind !== 'ready') {
      return new Set<string>();
    }
    return new Set(loadState.favourites.map((f) => f.id));
  }, [loadState]);

  const handleToggleFavourite = useCallback(
    (item: SectionRowItem) => {
      if (pendingStarIdsRef.current.has(item.id)) {
        return;
      }
      const currentlyStarred = favouriteIdSet.has(item.id);
      pendingStarIdsRef.current.add(item.id);
      setPendingStarIds((prev) => ({ ...prev, [item.id]: true }));
      void triggerHaptic('selectionTick');

      const op = currentlyStarred
        ? reportsApi.unstarFavourite(item.id)
        : reportsApi.starFavourite(item.id);

      void op
        .then(() => {
          if (!mountedRef.current) {
            return;
          }
          setLoadState((prev) => {
            if (prev.kind !== 'ready') {
              return prev;
            }
            const nextFavourites = currentlyStarred
              ? prev.favourites.filter((f) => f.id !== item.id)
              : prev.favourites.some((f) => f.id === item.id)
                ? prev.favourites
                : [
                    ...prev.favourites,
                    {
                      id: item.id,
                      name: item.name,
                      version: item.version,
                      group_id: item.group_id,
                    },
                  ];
            return {
              ...prev,
              favourites: nextFavourites,
            };
          });
        })
        .catch((err) => {
          if (!mountedRef.current) {
            return;
          }
          if (err instanceof ApiClientError && err.code === 'NOT_FOUND') {
            reportTabsStore.closeReport(contextKey, item.id);
            setReloadTick((prev) => prev + 1);
          }
        })
        .finally(() => {
          pendingStarIdsRef.current.delete(item.id);
          if (mountedRef.current) {
            setPendingStarIds((prev) => {
              if (!prev[item.id]) {
                return prev;
              }
              const next = { ...prev };
              delete next[item.id];
              return next;
            });
          }
        });
    },
    [favouriteIdSet, contextKey],
  );

  const sections: readonly ReportSection[] = useMemo(() => {
    if (loadState.kind !== 'ready') {
      return [];
    }
    const list: ReportSection[] = [];
    if (loadState.favourites.length > 0) {
      list.push({
        id: '__favourites__',
        kind: 'favourites',
        title: 'Favourites',
        data: loadState.favourites.map((fav) => ({
          key: `fav:${fav.id}`,
          sectionKind: 'favourites',
          id: fav.id,
          name: fav.name,
          version: fav.version,
          group_id: fav.group_id,
        })),
      });
    }
    if (loadState.recents.length > 0) {
      list.push({
        id: '__recents__',
        kind: 'recents',
        title: 'Recents',
        data: loadState.recents.map((rec) => ({
          key: `rec:${rec.id}`,
          sectionKind: 'recents',
          id: rec.id,
          name: rec.name,
          version: rec.version,
          group_id: rec.group_id,
        })),
      });
    }
    for (const group of loadState.groups) {
      list.push({
        id: group.id,
        kind: 'group',
        title: group.name,
        data: group.reports.map((rep) => ({
          key: `grp:${group.id}:${rep.id}`,
          sectionKind: 'group',
          id: rep.id,
          name: rep.name,
          version: rep.version,
          group_id: group.id,
        })),
      });
    }
    return list;
  }, [loadState]);

  if (loadState.kind === 'loading') {
    return <SkeletonGate loading={true} variant="list" testID="reports-list-skeleton" />;
  }

  return (
    <SafeAreaView edges={['bottom']} style={[styles.safeArea, { backgroundColor: palette.bg }]}>
      <SectionList
        testID="reports-list"
        sections={sections}
        keyExtractor={(item) => item.key}
        stickySectionHeadersEnabled={false}
        initialNumToRender={50}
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
            {loadState.kind === 'ready' && loadState.staleAsOfUtc ? (
              <StateBanner
                testID="reports-stale-banner"
                tone="warning"
                title="Saved copy"
                message={`You are offline. This report list was saved ${
                  formatWatermarkTime(loadState.staleAsOfUtc) ?? 'earlier'
                } and may be out of date.`}
              />
            ) : null}
            <ReportOpenTabsBar
              tabs={workspace.tabs}
              activeReportId={workspace.activeReportId}
              onSelectTab={handleSelectOpenTab}
              onCloseTab={handleCloseOpenTab}
            />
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
        renderSectionHeader={({ section }) => {
          const sectionTestId =
            section.kind === 'favourites'
              ? 'reports-favourites-section'
              : section.kind === 'recents'
                ? 'reports-recents-section'
                : undefined;

          return (
            <View
              testID={sectionTestId}
              style={{ marginTop: tokens.spacing.md, marginBottom: tokens.spacing.xs }}
            >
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
          );
        }}
        renderItem={({ item }) => {
          const rowTestId =
            item.sectionKind === 'favourites'
              ? `report-favourite-item-${item.id}`
              : item.sectionKind === 'recents'
                ? `report-recent-item-${item.id}`
                : `report-item-${item.id}`;
          const isStarred = favouriteIdSet.has(item.id);

          return (
            <View
              style={{
                minHeight: platformAdapter.minTouchTarget,
                backgroundColor: palette.surface,
                borderColor: palette.border,
                borderWidth: tokens.layout.borderWidth,
                borderRadius: tokens.radius.lg,
                flexDirection: 'row',
                alignItems: 'center',
                elevation: Math.min(tokens.elevation[1].elevation, platformAdapter.maxElevation),
              }}
            >
              <Pressable
                testID={rowTestId}
                accessibilityRole="button"
                accessibilityLabel={item.name}
                onPress={() => handleOpenReport(item)}
                style={({ pressed }) => ({
                  flex: 1,
                  minHeight: platformAdapter.minTouchTarget,
                  backgroundColor: pressed ? palette.surfaceRaised : palette.surface,
                  borderRadius: tokens.radius.lg,
                  paddingHorizontal: tokens.spacing.base,
                  paddingVertical: tokens.spacing.md,
                  flexDirection: 'row',
                  alignItems: 'center',
                  gap: tokens.spacing.md,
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

              {item.sectionKind === 'group' ? (
                <Pressable
                  testID={`report-star-${item.id}`}
                  accessibilityRole="button"
                  accessibilityLabel={isStarred ? `Unstar ${item.name}` : `Star ${item.name}`}
                  accessibilityState={{
                    selected: isStarred,
                    disabled: Boolean(pendingStarIds[item.id]),
                  }}
                  disabled={Boolean(pendingStarIds[item.id])}
                  onPress={() => handleToggleFavourite(item)}
                  style={{
                    minWidth: platformAdapter.minTouchTarget,
                    minHeight: platformAdapter.minTouchTarget,
                    alignItems: 'center',
                    justifyContent: 'center',
                    paddingRight: tokens.spacing.sm,
                  }}
                >
                  <Star
                    size={tokens.layout.iconSizeMd}
                    color={isStarred ? palette.warning : palette.textMuted}
                  />
                </Pressable>
              ) : null}
            </View>
          );
        }}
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
