import React, {
  useCallback,
  useEffect,
  useMemo,
  useRef,
  useState,
  useSyncExternalStore,
} from 'react';
import { AppState, FlatList, Pressable, StyleSheet, Text, View } from 'react-native';
import { Redirect, useLocalSearchParams, useRouter } from 'expo-router';
import { ArrowLeft, FolderTree, Table } from 'lucide-react-native';
import { SafeAreaView } from 'react-native-safe-area-context';

import { useAuth } from '@/auth/AuthContext';
import { ApiClientError, createRequestId } from '@/auth/apiClient';
import { mapAuthError } from '@/auth/sessionManager';
import { Button } from '@/components/Button';
import { ReportFilterRows, type FilterOptionLoadState } from '@/components/ReportFilterRows';
import { ReportGridPreferencesPanel, ReportGridView } from '@/components/ReportGridView';
import { ReportGroupTreeView } from '@/components/ReportGroupTreeView';
import { ReportOpenTabsBar } from '@/components/ReportOpenTabsBar';
import { ReportResultsHeaderSection } from '@/components/ReportResultsView';
import { SkeletonGate } from '@/components/SkeletonGate';
import { StateBanner } from '@/components/StateBanner';
import { useOrgContext, type ContextLabels, type ContextSelection } from '@/context';
import {
  applyNonSearchPermissionEpoch,
  applySearchFailure,
  applySearchSuccess,
  applySearchSuperseded,
  beginSearch,
  buildWorkspaceContextKey,
  createInitialSearchState,
  expireSearchSnapshot,
  getReportsTransportMode,
  getTransitiveDependents,
  initFilterValues,
  invalidateOutputsOnFilterChange,
  isSnapshotExpired,
  MAX_GROUP_DIMENSIONS,
  normalizeSearchFilters,
  REPORT_COPY,
  reportSearchSeqStore,
  reportsApi,
  reportTabsStore,
  resolveGridFeatures,
  validateCustomDateRange,
  type CustomDateRangeValue,
  type ReportFilterValue,
  type ReportFiltersMap,
  type ReportGridPreferencesPatchRequest,
  type ReportGridPreferencesResponse,
  type ReportManifest,
  type ReportOutputType,
  type ReportParameter,
  type ReportResultRow,
  type ReportSearchState,
  type ReportTabDrillState,
  type ReportTabPageState,
  type SnapshotGroupResponse,
} from '@/reports';
import { isReportText } from '@/reports/reportInput';
import { triggerHaptic } from '@/theme/haptics';
import { getPlatformAdapter } from '@/theme/platform';
import { useTheme } from '@/theme/ThemeContext';

const MAX_EXPIRY_TIMER_MS = 2_147_483_647;
const DISABLED_OPACITY = 0.45;

type ManifestLoadState =
  | { readonly kind: 'loading' }
  | {
      readonly kind: 'error';
      readonly title: string;
      readonly message: string;
      readonly supportCode: string;
    }
  | { readonly kind: 'ready'; readonly manifest: ReportManifest };

interface GroupErrorState {
  readonly code: string;
  readonly message: string;
  readonly requestId?: string;
}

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

function buildDefaultPreferences(manifest: ReportManifest): ReportGridPreferencesResponse {
  const features = resolveGridFeatures(manifest.grid);
  const widths: Record<string, number | null> = {};
  const visibility: Record<string, boolean> = {};
  for (const col of manifest.columns) {
    widths[col.id] = col.width;
    visibility[col.id] = col.visible;
  }
  return {
    saved: {},
    effective: {
      order: manifest.columns.map((c) => c.id),
      widths,
      visibility,
      frozen: 0,
      page_size: manifest.grid.page_size,
    },
    features,
  };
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

function advanceEpochMonotonic(
  state: ReportSearchState,
  responseEpoch: number | null,
): ReportSearchState {
  if (responseEpoch === null) {
    return state;
  }
  const nextLatest = Math.max(state.latestPermissionEpoch ?? 0, responseEpoch);
  if (nextLatest === state.latestPermissionEpoch) {
    return state;
  }
  return {
    ...state,
    latestPermissionEpoch: nextLatest,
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

  const resultsListRef = useRef<FlatList<ReportResultRow> | null>(null);
  const mountedRef = useRef(true);
  const activeContextKeyRef = useRef(contextKey);
  const manifestLoadSeqRef = useRef(0);
  const optionsReqSeqRef = useRef<Record<string, number>>({});
  const pageReqSeqRef = useRef(0);
  const groupReqSeqRef = useRef(0);
  const drillReqSeqRef = useRef(0);
  const isSearchingRef = useRef(false);
  const activeSearchSeqRef = useRef(0);
  // M3 search cancellation: the in-flight search is aborted when the screen closes or the report changes.
  const searchAbortRef = useRef<AbortController | null>(null);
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

  const [preferences, setPreferences] = useState<ReportGridPreferencesResponse | null>(null);
  const [prefsPanelOpen, setPrefsPanelOpen] = useState(false);
  const [prefsBusy, setPrefsBusy] = useState(false);
  const [prefsError, setPrefsError] = useState<string | null>(null);

  const [pageState, setPageState] = useState<ReportTabPageState | null>(null);
  const [paging, setPaging] = useState(false);

  const [viewMode, setViewMode] = useState<'grid' | 'group'>('grid');
  const [groupDimensions, setGroupDimensions] = useState<readonly string[]>([]);
  const [groupResponse, setGroupResponse] = useState<SnapshotGroupResponse | null>(null);
  const [drillByGroupKey, setDrillByGroupKey] = useState<
    Readonly<Record<string, ReportTabDrillState>>
  >({});
  const drillByGroupKeyRef = useRef<Readonly<Record<string, ReportTabDrillState>>>({});
  const [loadingGroup, setLoadingGroup] = useState(false);
  const [loadingDrillKey, setLoadingDrillKey] = useState<string | null>(null);
  const [groupError, setGroupError] = useState<GroupErrorState | null>(null);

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
    activeContextKeyRef.current = contextKey;
  }, [contextKey]);

  const handleBack = useCallback(() => {
    void triggerHaptic('selectionTick');
    if (router.canGoBack()) {
      router.back();
      return;
    }
    router.replace('/(tabs)/reports');
  }, [router]);

  const handleSelectOpenTab = useCallback(
    (nextReportId: string) => {
      reportTabsStore.setActiveTab(contextKey, nextReportId);
      if (nextReportId !== reportId) {
        router.replace(`/reports/${encodeURIComponent(nextReportId)}`);
      }
    },
    [contextKey, reportId, router],
  );

  const handleCloseOpenTab = useCallback(
    (closedReportId: string) => {
      reportTabsStore.closeTabAndClearData(contextKey, closedReportId);
      if (closedReportId === reportId) {
        const nextActive = reportTabsStore.getWorkspace(contextKey).activeReportId;
        if (nextActive) {
          router.replace(`/reports/${encodeURIComponent(nextActive)}`);
        } else {
          handleBack();
        }
      }
    },
    [contextKey, reportId, router, handleBack],
  );

  const handleNotFoundTermination = useCallback((err: unknown, targetReportId: string) => {
    if (err instanceof ApiClientError && (err.status === 404 || err.code === 'NOT_FOUND')) {
      reportTabsStore.closeReport(activeContextKeyRef.current, targetReportId);
      return true;
    }
    return false;
  }, []);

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
        .catch((err) => {
          if (
            !mountedRef.current ||
            loadSeq !== manifestLoadSeqRef.current ||
            optionsReqSeqRef.current[param.id] !== nextSeq
          ) {
            return;
          }

          if (handleNotFoundTermination(err, manifest.id)) {
            setManifestState(mapManifestError(err));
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
    [updateSearchState, handleNotFoundTermination],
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
    reportId.trim().length > 0 &&
    isReportText(reportId);

  const manifestFetchKey = `${canLoadReport}:${reportId}:${sessionSid}:${selectionKey}:${manifestReloadTick}`;
  const [prevManifestFetchKey, setPrevManifestFetchKey] = useState(manifestFetchKey);
  if (manifestFetchKey !== prevManifestFetchKey) {
    setPrevManifestFetchKey(manifestFetchKey);
    if (canLoadReport) {
      setManifestState({ kind: 'loading' });
      setOptionsByParam({});
      setShowDateErrors(false);
      setOutputNotice(null);
      setPreferences(null);
      setPrefsError(null);
      setPageState(null);
      setPaging(false);
      setViewMode('grid');
      setGroupDimensions([]);
      setGroupResponse(null);
      setDrillByGroupKey({});
      setLoadingGroup(false);
      setLoadingDrillKey(null);
      setGroupError(null);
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
    pageReqSeqRef.current += 1;
    groupReqSeqRef.current += 1;
    drillReqSeqRef.current += 1;
    drillByGroupKeyRef.current = {};
    isSearchingRef.current = false;
    activeSearchSeqRef.current = 0;
    filterRevisionRef.current = 0;

    const initialSeq = reportSearchSeqStore.getLatestSearchSeq(sessionSid, reportId);
    const resetState = createInitialSearchState(initialSeq);
    searchStateRef.current = resetState;

    const prefsPromise = reportsApi.getPreferences(reportId).catch(() => null);

    void Promise.all([reportsApi.getManifest(reportId), prefsPromise])
      .then(([res, prefsRes]) => {
        if (!mountedRef.current || loadSeq !== manifestLoadSeqRef.current) {
          return;
        }

        const manifest = res.data;
        const cachedTab = reportTabsStore.getTab(contextKey, reportId);
        const versionBumped =
          cachedTab !== undefined &&
          ((cachedTab.manifest !== undefined && cachedTab.manifest.version !== manifest.version) ||
            (cachedTab.searchState?.result !== undefined &&
              cachedTab.searchState.result !== null &&
              cachedTab.searchState.result.manifest_version !== manifest.version));
        const epochBumped =
          res.permissionEpoch !== null &&
          cachedTab?.searchState?.snapshotEpoch !== null &&
          cachedTab?.searchState?.snapshotEpoch !== undefined &&
          res.permissionEpoch > cachedTab.searchState.snapshotEpoch;
        const expired = isSnapshotExpired(cachedTab?.searchState?.result ?? null);

        const initialFilters =
          cachedTab?.filters && !versionBumped
            ? cachedTab.filters
            : initFilterValues(manifest.parameters);
        filtersRef.current = initialFilters;
        setFilters(initialFilters);

        const resolvedPrefs =
          prefsRes?.data ??
          (!versionBumped ? cachedTab?.preferences : undefined) ??
          buildDefaultPreferences(manifest);
        setPreferences(resolvedPrefs);

        const cachedSearchState = cachedTab?.searchState;
        let nextSearchState: ReportSearchState;
        let nextPageState: ReportTabPageState | null = null;
        let nextViewMode: 'grid' | 'group' = 'grid';
        let nextGroupDims: readonly string[] = [];
        let nextGroupResp: SnapshotGroupResponse | null = null;
        let nextDrillMap: Readonly<Record<string, ReportTabDrillState>> = {};

        if (cachedSearchState && !versionBumped && !epochBumped && !expired) {
          nextSearchState = applyNonSearchPermissionEpoch(
            { ...cachedSearchState, isSearching: false },
            res.permissionEpoch,
          );
          if (nextSearchState.result !== null) {
            nextPageState = cachedTab?.pageState ?? {
              page: 1,
              pages: Math.max(
                1,
                Math.ceil(
                  nextSearchState.result.total_rows /
                    (nextSearchState.result.page_size || resolvedPrefs.effective.page_size),
                ),
              ),
              pageSize: nextSearchState.result.page_size || resolvedPrefs.effective.page_size,
              currentId: null,
              rows: nextSearchState.result.rows,
              staleSnapshot: false,
            };
            nextViewMode = cachedTab?.viewMode ?? 'grid';
            nextGroupDims = cachedTab?.groupDimensions ?? [];
            nextGroupResp = cachedTab?.groupResponse ?? null;
            nextDrillMap = cachedTab?.drillByGroupKey ?? {};
          }
        } else {
          nextSearchState = applyNonSearchPermissionEpoch(resetState, res.permissionEpoch);
        }

        searchStateRef.current = nextSearchState;
        setSearchState(nextSearchState);
        setPageState(nextPageState);
        setViewMode(nextViewMode);
        setGroupDimensions(nextGroupDims);
        setGroupResponse(nextGroupResp);
        drillByGroupKeyRef.current = nextDrillMap;
        setDrillByGroupKey(nextDrillMap);
        setManifestState({ kind: 'ready', manifest });

        if (cachedTab) {
          reportTabsStore.updateTabState(contextKey, reportId, {
            manifest,
            filters: initialFilters,
            preferences: resolvedPrefs,
            searchState: nextSearchState,
            pageState: nextPageState ?? undefined,
            viewMode: nextViewMode,
            groupDimensions: nextGroupDims,
            groupResponse: nextGroupResp ?? undefined,
            drillByGroupKey: nextDrillMap,
          });
        }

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
        handleNotFoundTermination(err, reportId);
        setManifestState(mapManifestError(err));
      });

    return () => {
      manifestLoadSeqRef.current += 1;
      isSearchingRef.current = false;
      searchAbortRef.current?.abort();
      searchAbortRef.current = null;
    };
  }, [
    canLoadReport,
    reportId,
    sessionSid,
    selectionKey,
    contextKey,
    manifestReloadTick,
    loadOptionsForParam,
    handleNotFoundTermination,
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
      reportTabsStore.updateTabState(contextKey, manifest.id, {
        filters: nextFilters,
        searchState: searchStateRef.current,
      });

      for (const depParam of paramsToReload) {
        loadOptionsForParam(manifest, depParam, nextFilters);
      }
    },
    [manifestState, contextKey, loadOptionsForParam, updateSearchState],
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

  const activePreferences: ReportGridPreferencesResponse | null = useMemo(() => {
    if (preferences) {
      return preferences;
    }
    if (manifestState.kind === 'ready') {
      return buildDefaultPreferences(manifestState.manifest);
    }
    return null;
  }, [preferences, manifestState]);

  const effectivePageSize = useMemo(() => {
    if (manifestState.kind !== 'ready') {
      return 25;
    }
    const manifest = manifestState.manifest;
    if (!activePreferences) {
      return manifest.grid.page_size;
    }
    return activePreferences.features.page_size
      ? activePreferences.effective.page_size
      : manifest.grid.page_size;
  }, [manifestState, activePreferences]);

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
    const searchAbort = new AbortController();
    searchAbortRef.current = searchAbort;

    void reportsApi
      .search(
        manifest.id,
        {
          search_seq: seq,
          filters: normalizedFilters,
          page_size: effectivePageSize,
        },
        searchAbort.signal,
      )
      .then((res) => {
        if (!mountedRef.current || loadSeq !== manifestLoadSeqRef.current) {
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
        const expiredOnArrival = isSnapshotExpired(nextState.result);
        const finalState = expiredOnArrival ? expireSearchSnapshot(nextState) : nextState;
        searchStateRef.current = finalState;
        setSearchState(finalState);

        if (finalState !== prevState && finalState.result === res.data) {
          pageReqSeqRef.current += 1;
          groupReqSeqRef.current += 1;
          drillReqSeqRef.current += 1;
          const usedPageSize = res.data.page_size || effectivePageSize;
          const nextPageState: ReportTabPageState = {
            page: 1,
            pages: Math.max(1, Math.ceil(res.data.total_rows / usedPageSize)),
            pageSize: usedPageSize,
            currentId: null,
            rows: res.data.rows,
            staleSnapshot: false,
          };
          setPageState(nextPageState);
          setPaging(false);
          setViewMode('grid');
          setGroupResponse(null);
          setLoadingGroup(false);
          drillByGroupKeyRef.current = {};
          setDrillByGroupKey({});
          setLoadingDrillKey(null);
          setGroupError(null);
          reportTabsStore.updateTabState(contextKey, manifest.id, {
            manifest,
            filters: filtersRef.current,
            searchState: finalState,
            pageState: nextPageState,
            viewMode: 'grid',
            groupResponse: undefined,
            drillByGroupKey: undefined,
          });
          void triggerHaptic('success');
          resultsListRef.current?.scrollToOffset({
            offset: 0,
            animated: !reduceMotion,
          });
        } else if (expiredOnArrival) {
          pageReqSeqRef.current += 1;
          groupReqSeqRef.current += 1;
          drillReqSeqRef.current += 1;
          setPageState(null);
          setGroupResponse(null);
          drillByGroupKeyRef.current = {};
          setDrillByGroupKey({});
        }
      })
      .catch((err) => {
        if (!mountedRef.current || loadSeq !== manifestLoadSeqRef.current) {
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

        if (handleNotFoundTermination(err, manifest.id)) {
          setManifestState(mapManifestError(err));
          return;
        }

        const status = err instanceof ApiClientError ? err.status : undefined;
        const code = err instanceof ApiClientError ? err.code : 'INTERNAL_ERROR';
        const requestId = err instanceof ApiClientError ? err.requestId : undefined;
        const retryable = err instanceof ApiClientError ? err.retryable : false;

        void triggerHaptic('error');
        const next = applySearchFailure(searchStateRef.current, seq, {
          status,
          code,
          requestId,
          retryable,
        });
        searchStateRef.current = next;
        setSearchState(next);
        if (next.result === null) {
          pageReqSeqRef.current += 1;
          groupReqSeqRef.current += 1;
          drillReqSeqRef.current += 1;
          setPageState(null);
          setGroupResponse(null);
          drillByGroupKeyRef.current = {};
          setDrillByGroupKey({});
          reportTabsStore.updateTabState(contextKey, manifest.id, {
            searchState: next,
            pageState: undefined,
            groupResponse: undefined,
            drillByGroupKey: undefined,
          });
        } else {
          reportTabsStore.updateTabState(contextKey, manifest.id, {
            searchState: next,
            pageState: pageState ?? undefined,
          });
        }
      });
  }, [
    manifestState,
    sessionSid,
    contextKey,
    effectivePageSize,
    pageState,
    reduceMotion,
    updateSearchState,
    handleNotFoundTermination,
  ]);

  const markSnapshotStale = useCallback(
    (manifestId: string, pageSize: number) => {
      pageReqSeqRef.current += 1;
      groupReqSeqRef.current += 1;
      drillReqSeqRef.current += 1;
      const stalePageState: ReportTabPageState = {
        page: 1,
        pages: 1,
        pageSize,
        currentId: null,
        rows: [],
        staleSnapshot: true,
      };
      const nextSearchState: ReportSearchState = searchStateRef.current.outputsEnabled
        ? { ...searchStateRef.current, outputsEnabled: false }
        : searchStateRef.current;
      searchStateRef.current = nextSearchState;
      setSearchState(nextSearchState);
      setPageState(stalePageState);
      setGroupResponse(null);
      drillByGroupKeyRef.current = {};
      setDrillByGroupKey({});
      setLoadingGroup(false);
      setLoadingDrillKey(null);
      reportTabsStore.updateTabState(contextKey, manifestId, {
        searchState: nextSearchState,
        pageState: stalePageState,
        groupResponse: undefined,
        drillByGroupKey: undefined,
      });
    },
    [contextKey],
  );

  const executePageRequest = useCallback(
    (
      manifest: ReportManifest,
      snapshotId: string,
      req: { readonly page_size: number; readonly page?: number; readonly around?: string },
    ) => {
      const loadSeq = manifestLoadSeqRef.current;
      const reqSeq = ++pageReqSeqRef.current;
      const expectedSnapshotId = snapshotId;
      setPaging(true);

      const body =
        req.around !== undefined
          ? { page_size: req.page_size, around: req.around }
          : { page_size: req.page_size, page: req.page ?? 1 };

      void reportsApi
        .page(snapshotId, body)
        .then((res) => {
          if (
            !mountedRef.current ||
            loadSeq !== manifestLoadSeqRef.current ||
            pageReqSeqRef.current !== reqSeq ||
            searchStateRef.current.result?.snapshot_id !== expectedSnapshotId
          ) {
            return;
          }
          updateSearchState((prev) => advanceEpochMonotonic(prev, res.permissionEpoch));
          const nextPageState: ReportTabPageState = {
            page: res.data.page,
            pages: res.data.pages,
            pageSize: res.data.page_size,
            currentId: res.data.current_id,
            rows: res.data.rows,
            staleSnapshot: false,
          };
          setPageState(nextPageState);
          reportTabsStore.updateTabState(contextKey, manifest.id, {
            pageState: nextPageState,
            searchState: searchStateRef.current,
          });
        })
        .catch((err) => {
          if (
            !mountedRef.current ||
            loadSeq !== manifestLoadSeqRef.current ||
            pageReqSeqRef.current !== reqSeq ||
            searchStateRef.current.result?.snapshot_id !== expectedSnapshotId
          ) {
            return;
          }
          if (handleNotFoundTermination(err, manifest.id)) {
            setManifestState(mapManifestError(err));
            return;
          }
          if (
            err instanceof ApiClientError &&
            (err.status === 409 || err.code === 'STALE_SNAPSHOT')
          ) {
            markSnapshotStale(manifest.id, req.page_size);
          }
        })
        .finally(() => {
          if (
            mountedRef.current &&
            loadSeq === manifestLoadSeqRef.current &&
            pageReqSeqRef.current === reqSeq
          ) {
            setPaging(false);
          }
        });
    },
    [contextKey, updateSearchState, handleNotFoundTermination, markSnapshotStale],
  );

  const handleSelectGridRow = useCallback(
    (rowId: string) => {
      if (manifestState.kind !== 'ready' || !pageState) {
        return;
      }
      const nextPageState: ReportTabPageState = {
        ...pageState,
        currentId: rowId,
      };
      setPageState(nextPageState);
      reportTabsStore.updateTabState(contextKey, manifestState.manifest.id, {
        pageState: nextPageState,
      });
    },
    [manifestState, pageState, contextKey],
  );

  const handlePageChange = useCallback(
    (nextPage: number) => {
      if (manifestState.kind !== 'ready' || paging) {
        return;
      }
      const result = searchStateRef.current.result;
      if (!result || isSnapshotExpired(result) || pageState?.staleSnapshot) {
        return;
      }
      executePageRequest(manifestState.manifest, result.snapshot_id, {
        page_size: effectivePageSize,
        page: nextPage,
      });
    },
    [manifestState, paging, pageState?.staleSnapshot, effectivePageSize, executePageRequest],
  );

  const handlePatchPreferences = useCallback(
    (patch: ReportGridPreferencesPatchRequest) => {
      if (manifestState.kind !== 'ready' || prefsBusy) {
        return;
      }
      const manifest = manifestState.manifest;
      const loadSeq = manifestLoadSeqRef.current;
      setPrefsBusy(true);
      setPrefsError(null);

      void reportsApi
        .patchPreferences(manifest.id, patch)
        .then((res) => {
          if (!mountedRef.current || loadSeq !== manifestLoadSeqRef.current) {
            return;
          }
          updateSearchState((prev) => advanceEpochMonotonic(prev, res.permissionEpoch));
          setPreferences(res.data);
          reportTabsStore.updateTabState(contextKey, manifest.id, {
            preferences: res.data,
          });

          const result = searchStateRef.current.result;
          if (
            'page_size' in patch &&
            result &&
            result.total_rows > 0 &&
            !isSnapshotExpired(result) &&
            !pageState?.staleSnapshot
          ) {
            const nextPageSize = res.data.features.page_size
              ? res.data.effective.page_size
              : manifest.grid.page_size;
            if (pageState?.currentId) {
              executePageRequest(manifest, result.snapshot_id, {
                page_size: nextPageSize,
                around: pageState.currentId,
              });
            } else {
              executePageRequest(manifest, result.snapshot_id, {
                page_size: nextPageSize,
                page: 1,
              });
            }
          }
        })
        .catch((err) => {
          if (!mountedRef.current || loadSeq !== manifestLoadSeqRef.current) {
            return;
          }
          if (handleNotFoundTermination(err, manifest.id)) {
            setManifestState(mapManifestError(err));
            return;
          }
          const mapped = mapAuthError(err);
          setPrefsError(mapped.message);
        })
        .finally(() => {
          if (mountedRef.current && loadSeq === manifestLoadSeqRef.current) {
            setPrefsBusy(false);
          }
        });
    },
    [
      manifestState,
      prefsBusy,
      contextKey,
      pageState,
      updateSearchState,
      executePageRequest,
      handleNotFoundTermination,
    ],
  );

  const handleToggleDimension = useCallback(
    (dim: string) => {
      if (manifestState.kind !== 'ready') {
        return;
      }
      groupReqSeqRef.current += 1;
      drillReqSeqRef.current += 1;
      const nextDims = groupDimensions.includes(dim)
        ? groupDimensions.filter((d) => d !== dim)
        : groupDimensions.length < MAX_GROUP_DIMENSIONS
          ? [...groupDimensions, dim]
          : groupDimensions;

      setGroupDimensions(nextDims);
      setGroupResponse(null);
      drillByGroupKeyRef.current = {};
      setDrillByGroupKey({});
      setLoadingGroup(false);
      setLoadingDrillKey(null);
      setGroupError(null);
      reportTabsStore.updateTabState(contextKey, manifestState.manifest.id, {
        groupDimensions: nextDims,
        groupResponse: undefined,
        drillByGroupKey: undefined,
      });
    },
    [manifestState, groupDimensions, contextKey],
  );

  const handleApplyGroup = useCallback(
    (page = 1) => {
      if (manifestState.kind !== 'ready' || loadingGroup || groupDimensions.length === 0) {
        return;
      }
      const manifest = manifestState.manifest;
      const result = searchStateRef.current.result;
      if (!result || isSnapshotExpired(result) || pageState?.staleSnapshot) {
        return;
      }

      const loadSeq = manifestLoadSeqRef.current;
      const reqSeq = ++groupReqSeqRef.current;
      drillReqSeqRef.current += 1;
      const expectedSnapshotId = result.snapshot_id;
      const submittedDimensions = groupDimensions;
      setLoadingGroup(true);
      setLoadingDrillKey(null);
      setGroupError(null);

      void reportsApi
        .group(result.snapshot_id, {
          dimensions: submittedDimensions,
          page_size: effectivePageSize,
          page,
        })
        .then((res) => {
          if (
            !mountedRef.current ||
            loadSeq !== manifestLoadSeqRef.current ||
            groupReqSeqRef.current !== reqSeq ||
            searchStateRef.current.result?.snapshot_id !== expectedSnapshotId
          ) {
            return;
          }
          updateSearchState((prev) => advanceEpochMonotonic(prev, res.permissionEpoch));
          setGroupResponse(res.data);
          drillByGroupKeyRef.current = {};
          setDrillByGroupKey({});
          reportTabsStore.updateTabState(contextKey, manifest.id, {
            groupResponse: res.data,
            drillByGroupKey: undefined,
            searchState: searchStateRef.current,
          });
        })
        .catch((err) => {
          if (
            !mountedRef.current ||
            loadSeq !== manifestLoadSeqRef.current ||
            groupReqSeqRef.current !== reqSeq ||
            searchStateRef.current.result?.snapshot_id !== expectedSnapshotId
          ) {
            return;
          }
          if (handleNotFoundTermination(err, manifest.id)) {
            setManifestState(mapManifestError(err));
            return;
          }
          if (
            err instanceof ApiClientError &&
            (err.status === 409 || err.code === 'STALE_SNAPSHOT')
          ) {
            markSnapshotStale(manifest.id, effectivePageSize);
            return;
          }
          const code = err instanceof ApiClientError ? err.code : 'INTERNAL_ERROR';
          const requestId = err instanceof ApiClientError ? err.requestId : undefined;
          setGroupError({
            code,
            message: REPORT_COPY.FAILURE,
            requestId,
          });
        })
        .finally(() => {
          if (
            mountedRef.current &&
            loadSeq === manifestLoadSeqRef.current &&
            groupReqSeqRef.current === reqSeq
          ) {
            setLoadingGroup(false);
          }
        });
    },
    [
      manifestState,
      loadingGroup,
      groupDimensions,
      pageState?.staleSnapshot,
      effectivePageSize,
      contextKey,
      updateSearchState,
      handleNotFoundTermination,
      markSnapshotStale,
    ],
  );

  const handleDrillGroupPage = useCallback(
    (groupKey: string, page: number) => {
      if (manifestState.kind !== 'ready' || loadingDrillKey !== null) {
        return;
      }
      const manifest = manifestState.manifest;
      const result = searchStateRef.current.result;
      if (!result || isSnapshotExpired(result) || pageState?.staleSnapshot) {
        return;
      }

      const loadSeq = manifestLoadSeqRef.current;
      const reqSeq = ++drillReqSeqRef.current;
      const expectedSnapshotId = result.snapshot_id;
      setLoadingDrillKey(groupKey);
      setGroupError(null);

      void reportsApi
        .drill(result.snapshot_id, {
          group_key: groupKey,
          page_size: effectivePageSize,
          page,
        })
        .then((res) => {
          if (
            !mountedRef.current ||
            loadSeq !== manifestLoadSeqRef.current ||
            drillReqSeqRef.current !== reqSeq ||
            searchStateRef.current.result?.snapshot_id !== expectedSnapshotId
          ) {
            return;
          }
          updateSearchState((prev) => advanceEpochMonotonic(prev, res.permissionEpoch));
          const nextEntry: ReportTabDrillState = {
            snapshotId: res.data.snapshot_id,
            page: res.data.page,
            pages: res.data.pages,
            rows: res.data.rows,
          };
          const nextMap = { ...drillByGroupKeyRef.current, [groupKey]: nextEntry };
          drillByGroupKeyRef.current = nextMap;
          setDrillByGroupKey(nextMap);
          reportTabsStore.updateTabState(contextKey, manifest.id, {
            drillByGroupKey: nextMap,
            searchState: searchStateRef.current,
          });
        })
        .catch((err) => {
          if (
            !mountedRef.current ||
            loadSeq !== manifestLoadSeqRef.current ||
            drillReqSeqRef.current !== reqSeq ||
            searchStateRef.current.result?.snapshot_id !== expectedSnapshotId
          ) {
            return;
          }
          if (handleNotFoundTermination(err, manifest.id)) {
            setManifestState(mapManifestError(err));
            return;
          }
          if (
            err instanceof ApiClientError &&
            (err.status === 409 || err.code === 'STALE_SNAPSHOT')
          ) {
            markSnapshotStale(manifest.id, effectivePageSize);
            return;
          }
          const code = err instanceof ApiClientError ? err.code : 'INTERNAL_ERROR';
          const requestId = err instanceof ApiClientError ? err.requestId : undefined;
          setGroupError({
            code,
            message: REPORT_COPY.FAILURE,
            requestId,
          });
        })
        .finally(() => {
          if (
            mountedRef.current &&
            loadSeq === manifestLoadSeqRef.current &&
            drillReqSeqRef.current === reqSeq
          ) {
            setLoadingDrillKey(null);
          }
        });
    },
    [
      manifestState,
      loadingDrillKey,
      pageState?.staleSnapshot,
      effectivePageSize,
      contextKey,
      updateSearchState,
      handleNotFoundTermination,
      markSnapshotStale,
    ],
  );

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
        pageReqSeqRef.current += 1;
        groupReqSeqRef.current += 1;
        drillReqSeqRef.current += 1;
        setPageState(null);
        setGroupResponse(null);
        drillByGroupKeyRef.current = {};
        setDrillByGroupKey({});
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
        pageReqSeqRef.current += 1;
        groupReqSeqRef.current += 1;
        drillReqSeqRef.current += 1;
        setPageState(null);
        setGroupResponse(null);
        drillByGroupKeyRef.current = {};
        setDrillByGroupKey({});
      }
    });
    return () => {
      subscription?.remove();
    };
  }, [updateSearchState]);

  const handlePressOutput = useCallback((_output: ReportOutputType) => {
    setOutputNotice(REPORT_COPY.OUTPUT_PENDING_NOTICE);
  }, []);

  const handleSwitchViewMode = useCallback(
    (nextMode: 'grid' | 'group') => {
      if (manifestState.kind !== 'ready') {
        return;
      }
      if (nextMode === 'group' && manifestState.manifest.group_by.length === 0) {
        return;
      }
      void triggerHaptic('selectionTick');
      setViewMode(nextMode);
      reportTabsStore.updateTabState(contextKey, manifestState.manifest.id, {
        viewMode: nextMode,
      });
    },
    [manifestState, contextKey],
  );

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

  if (!reportId.trim() || !isReportText(reportId)) {
    return (
      <SafeAreaView
        edges={['top', 'bottom']}
        style={[styles.safeArea, { backgroundColor: palette.bg }]}
      >
        <StateBanner
          testID="report-invalid-id"
          tone="error"
          title="Report unavailable"
          message="Choose a report from the reports list."
          actionLabel="Back to reports"
          onAction={handleBack}
        />
      </SafeAreaView>
    );
  }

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
  const resolvedPrefs = activePreferences ?? buildDefaultPreferences(manifest);
  const isStaleSnapshot = Boolean(pageState?.staleSnapshot);
  const baseDisplaySearchState = isSnapshotExpired(searchState.result)
    ? expireSearchSnapshot(searchState)
    : searchState;
  const displaySearchState =
    isStaleSnapshot && baseDisplaySearchState.outputsEnabled
      ? { ...baseDisplaySearchState, outputsEnabled: false }
      : baseDisplaySearchState;
  const hasRowsResult =
    displaySearchState.result !== null &&
    displaySearchState.result.total_rows > 0 &&
    !isStaleSnapshot;

  const activeRows: readonly ReportResultRow[] = hasRowsResult
    ? (pageState?.rows ?? displaySearchState.result?.rows ?? [])
    : [];
  const activePage = pageState?.page ?? 1;
  const activePages =
    pageState?.pages ??
    Math.max(
      1,
      Math.ceil(
        (displaySearchState.result?.total_rows ?? 0) /
          (displaySearchState.result?.page_size || effectivePageSize),
      ),
    );
  const groupDisabled = manifest.group_by.length === 0;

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

      <ReportOpenTabsBar
        tabs={workspace.tabs}
        activeReportId={reportId}
        onSelectTab={handleSelectOpenTab}
        onCloseTab={handleCloseOpenTab}
      />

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

      <ReportGridPreferencesPanel
        manifest={manifest}
        preferences={resolvedPrefs}
        open={prefsPanelOpen}
        busy={prefsBusy}
        error={prefsError}
        onToggleOpen={() => setPrefsPanelOpen((prev) => !prev)}
        onPatchPreferences={handlePatchPreferences}
      />

      <ReportResultsHeaderSection
        manifest={manifest}
        searchState={displaySearchState}
        outputNotice={outputNotice}
        staleSnapshot={isStaleSnapshot}
        hideSummaryCards={viewMode === 'group' && groupResponse !== null}
        onRefreshSearch={handleSearch}
        onPressOutput={handlePressOutput}
      />

      {hasRowsResult ? (
        <View style={[styles.viewSwitchRow, { gap: tokens.spacing.sm }]}>
          <Pressable
            testID="report-view-mode-grid"
            accessibilityRole="button"
            accessibilityLabel="Grid view"
            accessibilityState={{ selected: viewMode === 'grid' }}
            onPress={() => handleSwitchViewMode('grid')}
            style={{
              flex: 1,
              minHeight: platformAdapter.minTouchTarget,
              borderRadius: tokens.radius.pill,
              borderWidth: tokens.layout.borderWidth,
              borderColor: viewMode === 'grid' ? palette.accent : palette.border,
              backgroundColor: viewMode === 'grid' ? palette.surfaceRaised : palette.surface,
              flexDirection: 'row',
              alignItems: 'center',
              justifyContent: 'center',
              gap: tokens.spacing.xs,
            }}
          >
            <Table
              size={tokens.layout.iconSizeSm}
              color={viewMode === 'grid' ? palette.accent : palette.textMuted}
            />
            <Text
              style={{
                color: viewMode === 'grid' ? palette.accent : palette.text,
                fontSize: tokens.typography.caption.fontSize,
                lineHeight: tokens.typography.caption.lineHeight,
                fontWeight: tokens.typography.bodyStrong.fontWeight,
              }}
            >
              Grid
            </Text>
          </Pressable>

          <Pressable
            testID="report-view-mode-group"
            accessibilityRole="button"
            accessibilityLabel={
              groupDisabled ? 'Group view unavailable for this report' : 'Group view'
            }
            accessibilityState={{ selected: viewMode === 'group', disabled: groupDisabled }}
            disabled={groupDisabled}
            onPress={() => handleSwitchViewMode('group')}
            style={{
              flex: 1,
              minHeight: platformAdapter.minTouchTarget,
              borderRadius: tokens.radius.pill,
              borderWidth: tokens.layout.borderWidth,
              borderColor: viewMode === 'group' ? palette.accent : palette.border,
              backgroundColor: viewMode === 'group' ? palette.surfaceRaised : palette.surface,
              flexDirection: 'row',
              alignItems: 'center',
              justifyContent: 'center',
              gap: tokens.spacing.xs,
              opacity: groupDisabled ? DISABLED_OPACITY : 1,
            }}
          >
            <FolderTree
              size={tokens.layout.iconSizeSm}
              color={viewMode === 'group' ? palette.accent : palette.textMuted}
            />
            <Text
              style={{
                color: viewMode === 'group' ? palette.accent : palette.text,
                fontSize: tokens.typography.caption.fontSize,
                lineHeight: tokens.typography.caption.lineHeight,
                fontWeight: tokens.typography.bodyStrong.fontWeight,
              }}
            >
              Group
            </Text>
          </Pressable>
        </View>
      ) : null}
    </View>
  );

  const listFooter = hasRowsResult ? (
    viewMode === 'group' ? (
      <ReportGroupTreeView
        manifest={manifest}
        dimensions={groupDimensions}
        effectiveOrder={resolvedPrefs.effective.order}
        effectiveVisibility={resolvedPrefs.effective.visibility}
        groupResponse={groupResponse}
        drillByGroupKey={drillByGroupKey}
        loadingGroup={loadingGroup}
        loadingDrillKey={loadingDrillKey}
        groupError={groupError}
        onToggleDimension={handleToggleDimension}
        onApplyGroup={handleApplyGroup}
        onDrillGroupPage={handleDrillGroupPage}
      />
    ) : (
      <ReportGridView
        manifest={manifest}
        rows={activeRows}
        preferences={resolvedPrefs}
        currentId={pageState?.currentId ?? null}
        page={activePage}
        pages={activePages}
        totalRows={displaySearchState.result?.total_rows ?? activeRows.length}
        paging={paging}
        onSelectRow={handleSelectGridRow}
        onPageChange={handlePageChange}
      />
    )
  ) : undefined;

  return (
    <SafeAreaView
      edges={['top', 'bottom']}
      style={[styles.safeArea, { backgroundColor: palette.bg }]}
    >
      {topHeader}
      <FlatList
        ref={resultsListRef}
        testID="report-results-list"
        data={[] as readonly ReportResultRow[]}
        keyExtractor={(item, index) => item.id || String(index)}
        keyboardDismissMode={platformAdapter.keyboardDismissMode}
        keyboardShouldPersistTaps="handled"
        contentContainerStyle={{
          padding: tokens.spacing.base,
          paddingBottom: tokens.spacing.xl + platformAdapter.safeAreaBottomClearance,
          gap: tokens.spacing.sm,
        }}
        ListHeaderComponent={listHeader}
        ListFooterComponent={listFooter}
        renderItem={() => null}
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
  viewSwitchRow: {
    flexDirection: 'row',
    alignItems: 'center',
  },
  flex: {
    flex: 1,
  },
});
