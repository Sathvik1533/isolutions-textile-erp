import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { AppState, FlatList, Pressable, StyleSheet, Text, View } from 'react-native';
import { Redirect, useLocalSearchParams, useRouter } from 'expo-router';
import { ArrowLeft } from 'lucide-react-native';
import { SafeAreaView } from 'react-native-safe-area-context';

import { useAuth } from '@/auth/AuthContext';
import { ApiClientError, createRequestId } from '@/auth/apiClient';
import { mapAuthError } from '@/auth/sessionManager';
import { Button } from '@/components/Button';
import { ReportFilterRows, type FilterOptionLoadState } from '@/components/ReportFilterRows';
import { ReportResultRowCard, ReportResultsHeaderSection } from '@/components/ReportResultsView';
import { SkeletonGate } from '@/components/SkeletonGate';
import { StateBanner } from '@/components/StateBanner';
import { useOrgContext, type ContextLabels, type ContextSelection } from '@/context';
import {
  applyNonSearchPermissionEpoch,
  applySearchFailure,
  applySearchSuccess,
  applySearchSuperseded,
  beginSearch,
  createInitialSearchState,
  expireSearchSnapshot,
  getReportsTransportMode,
  getTransitiveDependents,
  initFilterValues,
  invalidateOutputsOnFilterChange,
  isSnapshotExpired,
  normalizeSearchFilters,
  REPORT_COPY,
  reportSearchSeqStore,
  reportsApi,
  validateCustomDateRange,
  type CustomDateRangeValue,
  type ReportFilterValue,
  type ReportFiltersMap,
  type ReportManifest,
  type ReportOutputType,
  type ReportParameter,
  type ReportResultRow,
  type ReportSearchState,
} from '@/reports';
import { triggerHaptic } from '@/theme/haptics';
import { getPlatformAdapter } from '@/theme/platform';
import { useTheme } from '@/theme/ThemeContext';

const MAX_EXPIRY_TIMER_MS = 2_147_483_647;

type ManifestLoadState =
  | { readonly kind: 'loading' }
  | {
      readonly kind: 'error';
      readonly title: string;
      readonly message: string;
      readonly supportCode: string;
    }
  | { readonly kind: 'ready'; readonly manifest: ReportManifest };

function decodeReportId(rawParam: string | string[] | undefined): string {
  const raw = Array.isArray(rawParam) ? rawParam[0] : rawParam;
  if (!raw) {
    return '';
  }
  try {
    return decodeURIComponent(raw);
  } catch {
    return raw;
  }
}

function formatContextSummary(labels: ContextLabels, selection: ContextSelection | null): string {
  const parts = [labels.company, labels.branch, labels.outlet, labels.financial_year].filter(
    (part): part is string => typeof part === 'string' && part.trim().length > 0,
  );
  if (parts.length > 0) {
    return parts.join(' · ');
  }
  return selection ? 'Context active' : '';
}

function isCustomDateValue(value: ReportFilterValue | undefined): value is CustomDateRangeValue {
  return (
    typeof value === 'object' &&
    value !== null &&
    !Array.isArray(value) &&
    'from' in value &&
    'to' in value
  );
}

function mapManifestError(err: unknown): Extract<ManifestLoadState, { kind: 'error' }> {
  if (err instanceof ApiClientError && err.code === 'NOT_FOUND') {
    return {
      kind: 'error',
      title: 'Report not found',
      message: 'This report is unavailable or you do not have access.',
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

export default function ReportDetailScreen() {
  const router = useRouter();
  const params = useLocalSearchParams<{ id?: string | string[] }>();
  const reportId = decodeReportId(params.id);

  const auth = useAuth();
  const orgContext = useOrgContext();
  const { palette, tokens, reduceMotion } = useTheme();
  const platformAdapter = getPlatformAdapter();
  const isMockMode = getReportsTransportMode() === 'mock';

  const sessionSid = auth.session?.sid ?? 'anonymous';
  const resultsListRef = useRef<FlatList<ReportResultRow> | null>(null);
  const mountedRef = useRef(true);
  const activeReportIdRef = useRef(reportId);
  const manifestLoadSeqRef = useRef(0);
  const optionsReqSeqRef = useRef<Record<string, number>>({});
  const isSearchingRef = useRef(false);
  const activeSearchSeqRef = useRef(0);
  const filterRevisionRef = useRef(0);

  const [manifestState, setManifestState] = useState<ManifestLoadState>({ kind: 'loading' });
  const [manifestReloadTick, setManifestReloadTick] = useState(0);
  const [filters, setFilters] = useState<ReportFiltersMap>({});
  const filtersRef = useRef<ReportFiltersMap>({});
  const [optionsByParam, setOptionsByParam] = useState<
    Readonly<Record<string, FilterOptionLoadState>>
  >({});
  const [showDateErrors, setShowDateErrors] = useState(false);
  const [outputNotice, setOutputNotice] = useState<string | null>(null);

  const [searchState, setSearchState] = useState<ReportSearchState>(() =>
    createInitialSearchState(reportSearchSeqStore.getLatestSearchSeq(sessionSid, reportId)),
  );
  const searchStateRef = useRef<ReportSearchState>(searchState);

  const updateSearchState = useCallback(
    (updater: (prev: ReportSearchState) => ReportSearchState) => {
      const next = updater(searchStateRef.current);
      searchStateRef.current = next;
      setSearchState(next);
    },
    [],
  );

  useEffect(() => {
    mountedRef.current = true;
    return () => {
      mountedRef.current = false;
    };
  }, []);

  useEffect(() => {
    activeReportIdRef.current = reportId;
  }, [reportId]);

  const handleBack = useCallback(() => {
    void triggerHaptic('selectionTick');
    if (router.canGoBack()) {
      router.back();
      return;
    }
    router.replace('/(tabs)/reports');
  }, [router]);

  const loadOptionsForParam = useCallback(
    (manifest: ReportManifest, param: ReportParameter, currentFilters: ReportFiltersMap) => {
      if (param.type !== 'select' && param.type !== 'multi_select') {
        return;
      }
      const loadSeq = manifestLoadSeqRef.current;
      const nextSeq = (optionsReqSeqRef.current[param.id] ?? 0) + 1;
      optionsReqSeqRef.current[param.id] = nextSeq;

      setOptionsByParam((prev) => ({
        ...prev,
        [param.id]: {
          values: [],
          loading: true,
          error: null,
          truncated: false,
        },
      }));

      const normalizedAll = normalizeSearchFilters(manifest.parameters, currentFilters);
      const parentFilters: Record<string, ReportFilterValue> = {};
      for (const depId of param.depends_on) {
        const depValue = normalizedAll[depId];
        if (depValue !== null && depValue !== undefined) {
          parentFilters[depId] = depValue;
        }
      }

      void reportsApi
        .getOptions(manifest.id, {
          parameter: param.id,
          filters: parentFilters,
        })
        .then((res) => {
          if (
            !mountedRef.current ||
            loadSeq !== manifestLoadSeqRef.current ||
            activeReportIdRef.current !== manifest.id ||
            optionsReqSeqRef.current[param.id] !== nextSeq
          ) {
            return;
          }

          const latestEpoch = searchStateRef.current.latestPermissionEpoch;
          if (
            res.permissionEpoch !== null &&
            latestEpoch !== null &&
            res.permissionEpoch < latestEpoch
          ) {
            return;
          }

          updateSearchState((prev) => applyNonSearchPermissionEpoch(prev, res.permissionEpoch));
          setOptionsByParam((prev) => ({
            ...prev,
            [param.id]: {
              values: res.data.values,
              loading: false,
              error: null,
              truncated: res.data.truncated,
            },
          }));
        })
        .catch(() => {
          if (
            !mountedRef.current ||
            loadSeq !== manifestLoadSeqRef.current ||
            activeReportIdRef.current !== manifest.id ||
            optionsReqSeqRef.current[param.id] !== nextSeq
          ) {
            return;
          }

          setOptionsByParam((prev) => ({
            ...prev,
            [param.id]: {
              values: [],
              loading: false,
              error: 'Unable to load options.',
              truncated: false,
            },
          }));
        });
    },
    [updateSearchState],
  );

  const selectionKey = orgContext.selection
    ? [
        orgContext.selection.company,
        orgContext.selection.branch,
        orgContext.selection.outlet ?? '',
        orgContext.selection.financial_year,
      ].join('|')
    : 'none';

  const canLoadReport =
    auth.status === 'authenticated' &&
    (!orgContext.managed || orgContext.status === 'selected') &&
    reportId.length > 0;

  const manifestFetchKey = `${canLoadReport}:${reportId}:${sessionSid}:${selectionKey}:${manifestReloadTick}`;
  const [prevManifestFetchKey, setPrevManifestFetchKey] = useState(manifestFetchKey);
  if (manifestFetchKey !== prevManifestFetchKey) {
    setPrevManifestFetchKey(manifestFetchKey);
    if (canLoadReport) {
      setManifestState({ kind: 'loading' });
      setOptionsByParam({});
      setShowDateErrors(false);
      setOutputNotice(null);
      setSearchState(
        createInitialSearchState(reportSearchSeqStore.getLatestSearchSeq(sessionSid, reportId)),
      );
    }
  }

  useEffect(() => {
    if (!canLoadReport) {
      return;
    }

    const loadSeq = ++manifestLoadSeqRef.current;
    isSearchingRef.current = false;
    activeSearchSeqRef.current = 0;
    filterRevisionRef.current = 0;

    const initialSeq = reportSearchSeqStore.getLatestSearchSeq(sessionSid, reportId);
    const resetState = createInitialSearchState(initialSeq);
    searchStateRef.current = resetState;

    void reportsApi
      .getManifest(reportId)
      .then((res) => {
        if (!mountedRef.current || loadSeq !== manifestLoadSeqRef.current) {
          return;
        }

        const manifest = res.data;
        const initialFilters = initFilterValues(manifest.parameters);
        filtersRef.current = initialFilters;
        setFilters(initialFilters);
        setManifestState({ kind: 'ready', manifest });
        updateSearchState((prev) => applyNonSearchPermissionEpoch(prev, res.permissionEpoch));

        for (const param of manifest.parameters) {
          if (param.type === 'select' || param.type === 'multi_select') {
            loadOptionsForParam(manifest, param, initialFilters);
          }
        }
      })
      .catch((err) => {
        if (!mountedRef.current || loadSeq !== manifestLoadSeqRef.current) {
          return;
        }
        setManifestState(mapManifestError(err));
      });

    return () => {
      manifestLoadSeqRef.current += 1;
      isSearchingRef.current = false;
    };
  }, [
    canLoadReport,
    reportId,
    sessionSid,
    selectionKey,
    manifestReloadTick,
    loadOptionsForParam,
    updateSearchState,
  ]);

  const handleFilterChange = useCallback(
    (paramId: string, value: ReportFilterValue) => {
      if (manifestState.kind !== 'ready') {
        return;
      }
      const manifest = manifestState.manifest;

      setOutputNotice(null);
      filterRevisionRef.current += 1;
      const changedParam = manifest.parameters.find((p) => p.id === paramId);
      if (changedParam?.type === 'date_range') {
        setShowDateErrors(false);
      }
      updateSearchState((prev) => invalidateOutputsOnFilterChange(prev));

      const nextFilters: Record<string, ReportFilterValue> = {
        ...filtersRef.current,
        [paramId]: value,
      };

      const dependents = getTransitiveDependents(manifest.parameters, paramId);
      const paramsToReload: ReportParameter[] = [];

      for (const depId of dependents) {
        const depParam = manifest.parameters.find((p) => p.id === depId);
        if (!depParam) {
          continue;
        }
        nextFilters[depId] = depParam.default === 'all' ? 'all' : null;
        if (depParam.type === 'select' || depParam.type === 'multi_select') {
          paramsToReload.push(depParam);
        }
      }

      filtersRef.current = nextFilters;
      setFilters(nextFilters);

      for (const depParam of paramsToReload) {
        loadOptionsForParam(manifest, depParam, nextFilters);
      }
    },
    [manifestState, loadOptionsForParam, updateSearchState],
  );

  const handleRetryOptions = useCallback(
    (paramId: string) => {
      if (manifestState.kind !== 'ready') {
        return;
      }
      const param = manifestState.manifest.parameters.find((p) => p.id === paramId);
      if (!param) {
        return;
      }
      loadOptionsForParam(manifestState.manifest, param, filtersRef.current);
    },
    [manifestState, loadOptionsForParam],
  );

  const handleSearch = useCallback(() => {
    if (manifestState.kind !== 'ready') {
      return;
    }
    const manifest = manifestState.manifest;

    for (const param of manifest.parameters) {
      if (param.type === 'date_range') {
        const raw = filtersRef.current[param.id];
        if (isCustomDateValue(raw) && validateCustomDateRange(raw) !== null) {
          setShowDateErrors(true);
          void triggerHaptic('error');
          return;
        }
      }
    }

    if (isSearchingRef.current || searchStateRef.current.isSearching) {
      return;
    }

    void triggerHaptic('primaryTap');
    setShowDateErrors(false);
    setOutputNotice(null);

    const loadSeq = manifestLoadSeqRef.current;
    const seq = reportSearchSeqStore.nextSearchSeq(sessionSid, manifest.id);
    const submittedFilterRevision = filterRevisionRef.current;
    const began = beginSearch(searchStateRef.current, seq);
    if (!began.started) {
      return;
    }

    isSearchingRef.current = true;
    activeSearchSeqRef.current = seq;
    searchStateRef.current = began.state;
    setSearchState(began.state);

    const normalizedFilters = normalizeSearchFilters(manifest.parameters, filtersRef.current);

    void reportsApi
      .search(manifest.id, {
        search_seq: seq,
        filters: normalizedFilters,
        page_size: manifest.grid.page_size,
      })
      .then((res) => {
        if (
          !mountedRef.current ||
          loadSeq !== manifestLoadSeqRef.current ||
          activeReportIdRef.current !== manifest.id
        ) {
          return;
        }
        if (seq === activeSearchSeqRef.current) {
          isSearchingRef.current = false;
        }

        const prevState = searchStateRef.current;
        const filtersUnchanged = submittedFilterRevision === filterRevisionRef.current;
        const nextState = applySearchSuccess(
          prevState,
          seq,
          res.data,
          res.permissionEpoch,
          filtersUnchanged,
        );
        const finalState = isSnapshotExpired(nextState.result)
          ? expireSearchSnapshot(nextState)
          : nextState;
        searchStateRef.current = finalState;
        setSearchState(finalState);

        if (finalState !== prevState && finalState.result === res.data) {
          void triggerHaptic('success');
          resultsListRef.current?.scrollToOffset({
            offset: 0,
            animated: !reduceMotion,
          });
        }
      })
      .catch((err) => {
        if (
          !mountedRef.current ||
          loadSeq !== manifestLoadSeqRef.current ||
          activeReportIdRef.current !== manifest.id
        ) {
          return;
        }
        if (seq === activeSearchSeqRef.current) {
          isSearchingRef.current = false;
        }

        if (
          err instanceof ApiClientError &&
          (err.code === 'SEARCH_SUPERSEDED' || err.status === 409)
        ) {
          updateSearchState((prev) => applySearchSuperseded(prev, seq));
          return;
        }

        const status = err instanceof ApiClientError ? err.status : undefined;
        const code = err instanceof ApiClientError ? err.code : 'INTERNAL_ERROR';
        const requestId = err instanceof ApiClientError ? err.requestId : undefined;
        const retryable = err instanceof ApiClientError ? err.retryable : false;

        void triggerHaptic('error');
        updateSearchState((prev) =>
          applySearchFailure(prev, seq, { status, code, requestId, retryable }),
        );
      });
  }, [manifestState, sessionSid, reduceMotion, updateSearchState]);

  useEffect(() => {
    const result = searchState.result;
    if (!result) {
      return;
    }
    const expiresAtMs = Date.parse(result.expires_at);
    if (!Number.isFinite(expiresAtMs)) {
      return;
    }

    let timerId: ReturnType<typeof setTimeout> | null = null;
    let cancelled = false;

    const scheduleCheck = () => {
      if (cancelled) {
        return;
      }
      const remainingMs = expiresAtMs - Date.now();
      if (remainingMs <= 0) {
        updateSearchState((prev) => (prev.result === result ? expireSearchSnapshot(prev) : prev));
        return;
      }
      timerId = setTimeout(
        () => {
          scheduleCheck();
        },
        Math.min(remainingMs, MAX_EXPIRY_TIMER_MS),
      );
    };

    scheduleCheck();

    return () => {
      cancelled = true;
      if (timerId !== null) {
        clearTimeout(timerId);
      }
    };
  }, [searchState.result, updateSearchState]);

  useEffect(() => {
    const subscription = AppState.addEventListener('change', (nextState) => {
      if (nextState === 'active' && isSnapshotExpired(searchStateRef.current.result)) {
        updateSearchState((prev) =>
          isSnapshotExpired(prev.result) ? expireSearchSnapshot(prev) : prev,
        );
      }
    });
    return () => {
      subscription?.remove();
    };
  }, [updateSearchState]);

  const handlePressOutput = useCallback((_output: ReportOutputType) => {
    setOutputNotice(REPORT_COPY.OUTPUT_PENDING_NOTICE);
  }, []);

  const visibleColumns = useMemo(() => {
    if (manifestState.kind !== 'ready') {
      return [];
    }
    return manifestState.manifest.columns.filter((col) => col.visible !== false);
  }, [manifestState]);

  if (auth.status === 'loading') {
    return <SkeletonGate loading={true} variant="form" testID="report-detail-skeleton" />;
  }

  if (auth.status === 'unauthenticated') {
    return <Redirect href="/" />;
  }

  if (orgContext.managed) {
    if (orgContext.status === 'loading' || orgContext.status === 'idle') {
      return <SkeletonGate loading={true} variant="form" testID="report-detail-skeleton" />;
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
        <SafeAreaView style={[styles.safeArea, { backgroundColor: palette.bg }]}>
          <View
            style={{
              flex: 1,
              justifyContent: 'center',
              padding: tokens.spacing.lg,
              gap: tokens.spacing.base,
            }}
          >
            <StateBanner
              testID="report-context-error-banner"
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
          </View>
        </SafeAreaView>
      );
    }
  }

  const contextSummary = orgContext.managed
    ? formatContextSummary(orgContext.labels, orgContext.selection)
    : '';

  const headerTitle = manifestState.kind === 'ready' ? manifestState.manifest.name : 'Report';

  const topHeader = (
    <View
      style={[
        styles.headerBar,
        {
          backgroundColor: palette.surface,
          borderBottomColor: palette.border,
          borderBottomWidth: tokens.layout.borderWidth,
          paddingHorizontal: tokens.spacing.base,
          paddingVertical: tokens.spacing.sm,
          gap: tokens.spacing.sm,
        },
      ]}
    >
      <Pressable
        testID="report-back-button"
        accessibilityRole="button"
        accessibilityLabel="Back to reports"
        onPress={handleBack}
        style={{
          minWidth: platformAdapter.minTouchTarget,
          minHeight: platformAdapter.minTouchTarget,
          borderRadius: tokens.radius.pill,
          backgroundColor: palette.surfaceRaised,
          borderWidth: tokens.layout.borderWidth,
          borderColor: palette.border,
          alignItems: 'center',
          justifyContent: 'center',
        }}
      >
        <ArrowLeft size={tokens.layout.iconSizeMd} color={palette.text} />
      </Pressable>

      <View style={styles.flex}>
        <Text
          numberOfLines={1}
          accessibilityRole="header"
          style={{
            color: palette.text,
            fontSize: tokens.typography.heading.fontSize,
            lineHeight: tokens.typography.heading.lineHeight,
            fontWeight: tokens.typography.heading.fontWeight,
          }}
        >
          {headerTitle}
        </Text>
        {contextSummary ? (
          <Text
            numberOfLines={1}
            style={{
              color: palette.textMuted,
              fontSize: tokens.typography.caption.fontSize,
              lineHeight: tokens.typography.caption.lineHeight,
            }}
          >
            {contextSummary}
          </Text>
        ) : null}
      </View>
    </View>
  );

  if (manifestState.kind === 'loading') {
    return (
      <SafeAreaView
        edges={['top', 'bottom']}
        style={[styles.safeArea, { backgroundColor: palette.bg }]}
      >
        {topHeader}
        <SkeletonGate loading={true} variant="form" testID="report-detail-skeleton" />
      </SafeAreaView>
    );
  }

  if (manifestState.kind === 'error') {
    return (
      <SafeAreaView
        edges={['top', 'bottom']}
        style={[styles.safeArea, { backgroundColor: palette.bg }]}
      >
        {topHeader}
        <View style={{ padding: tokens.spacing.lg, gap: tokens.spacing.base }}>
          <StateBanner
            testID="report-manifest-error"
            tone="error"
            title={manifestState.title}
            message={manifestState.message}
            supportCode={manifestState.supportCode}
            actionLabel="Retry"
            onAction={() => setManifestReloadTick((prev) => prev + 1)}
          />
        </View>
      </SafeAreaView>
    );
  }

  const manifest = manifestState.manifest;
  const displaySearchState = isSnapshotExpired(searchState.result)
    ? expireSearchSnapshot(searchState)
    : searchState;
  const rows: readonly ReportResultRow[] =
    displaySearchState.result && displaySearchState.result.total_rows > 0
      ? displaySearchState.result.rows
      : [];

  const listHeader = (
    <View style={{ gap: tokens.spacing.base, marginBottom: tokens.spacing.sm }}>
      {isMockMode ? (
        <StateBanner
          testID="reports-mock-banner"
          tone="info"
          title="Sample report data"
          message="Mock reports mode is active. Showing local sample data."
        />
      ) : null}

      <ReportFilterRows
        parameters={manifest.parameters}
        filters={filters}
        optionsByParam={optionsByParam}
        showDateErrors={showDateErrors}
        onChangeFilter={handleFilterChange}
        onRetryOptions={handleRetryOptions}
      />

      <Button
        testID="report-search-button"
        variant="primary"
        label={displaySearchState.isSearching ? REPORT_COPY.SEARCHING : 'Search'}
        loading={displaySearchState.isSearching}
        disabled={displaySearchState.isSearching}
        onPress={handleSearch}
      />

      <ReportResultsHeaderSection
        manifest={manifest}
        searchState={displaySearchState}
        outputNotice={outputNotice}
        onPressOutput={handlePressOutput}
      />
    </View>
  );

  return (
    <SafeAreaView
      edges={['top', 'bottom']}
      style={[styles.safeArea, { backgroundColor: palette.bg }]}
    >
      {topHeader}
      <FlatList
        ref={resultsListRef}
        testID="report-results-list"
        data={rows}
        keyExtractor={(item, index) => item.id || String(index)}
        keyboardDismissMode={platformAdapter.keyboardDismissMode}
        keyboardShouldPersistTaps="handled"
        contentContainerStyle={{
          padding: tokens.spacing.base,
          paddingBottom: tokens.spacing.xl + platformAdapter.safeAreaBottomClearance,
          gap: tokens.spacing.sm,
        }}
        ListHeaderComponent={listHeader}
        renderItem={({ item }) => (
          <ReportResultRowCard row={item} visibleColumns={visibleColumns} />
        )}
      />
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  safeArea: {
    flex: 1,
  },
  headerBar: {
    flexDirection: 'row',
    alignItems: 'center',
  },
  flex: {
    flex: 1,
  },
});
