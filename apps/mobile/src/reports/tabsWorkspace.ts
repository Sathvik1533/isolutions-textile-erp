import { sessionManager } from '../auth/sessionManager';
import type { ContextSelection } from '../context/types';
import type { ReportSearchState } from './searchState';
import type {
  ReportFiltersMap,
  ReportGridPreferencesResponse,
  ReportManifest,
  ReportResultRow,
  SnapshotGroupResponse,
} from './types';

export interface ReportTabPageState {
  readonly page: number;
  readonly pages: number;
  readonly pageSize: number;
  readonly currentId: string | null;
  readonly rows: readonly ReportResultRow[];
  readonly staleSnapshot: boolean;
}

export interface ReportTabDrillState {
  readonly snapshotId: string;
  readonly page: number;
  readonly pages: number;
  readonly rows: readonly ReportResultRow[];
}

export interface ReportTabEntry {
  readonly reportId: string;
  readonly name: string;
  readonly groupId: string;
  readonly openedAt: number;
  readonly manifest?: ReportManifest;
  readonly filters?: ReportFiltersMap;
  readonly searchState?: ReportSearchState;
  readonly pageState?: ReportTabPageState;
  readonly preferences?: ReportGridPreferencesResponse;
  readonly viewMode?: 'grid' | 'group';
  readonly groupDimensions?: readonly string[];
  readonly groupResponse?: SnapshotGroupResponse;
  readonly drillByGroupKey?: Readonly<Record<string, ReportTabDrillState>>;
}

export interface ReportWorkspaceSnapshot {
  readonly tabs: readonly ReportTabEntry[];
  readonly activeReportId: string | null;
}

export type ReportTabOpenInput = {
  readonly id: string;
  readonly name: string;
  readonly group_id: string;
};

export type ReportTabStatePatch = Partial<Omit<ReportTabEntry, 'reportId' | 'openedAt'>>;

const EMPTY_WORKSPACE: ReportWorkspaceSnapshot = {
  tabs: [],
  activeReportId: null,
};

const workspacesByContextKey = new Map<string, ReportWorkspaceSnapshot>();
const listeners = new Set<() => void>();
let lastObservedSid: string | null = sessionManager.getSession()?.sid ?? null;

function notifyListeners(): void {
  for (const listener of listeners) {
    listener();
  }
}

export function buildWorkspaceContextKey(
  sessionSid: string | null | undefined,
  selection: ContextSelection | null | undefined,
): string {
  if (!sessionSid || !selection) {
    return 'anonymous::none';
  }
  return `${sessionSid}::${selection.company}|${selection.branch}|${selection.outlet ?? ''}|${selection.financial_year}`;
}

export function resetReportTabsStore(): void {
  workspacesByContextKey.clear();
  lastObservedSid = sessionManager.getSession()?.sid ?? null;
}

sessionManager.subscribe((session) => {
  const nextSid = session?.sid ?? null;
  if (nextSid === null || (lastObservedSid !== null && nextSid !== lastObservedSid)) {
    workspacesByContextKey.clear();
    lastObservedSid = nextSid;
    notifyListeners();
    return;
  }
  lastObservedSid = nextSid;
});

function writeWorkspace(contextKey: string, next: ReportWorkspaceSnapshot): void {
  if (next.tabs.length === 0) {
    workspacesByContextKey.delete(contextKey);
  } else {
    workspacesByContextKey.set(contextKey, next);
  }
  notifyListeners();
}

export const reportTabsStore = {
  subscribe(listener: () => void): () => void {
    listeners.add(listener);
    return () => {
      listeners.delete(listener);
    };
  },

  getWorkspace(contextKey: string): ReportWorkspaceSnapshot {
    return workspacesByContextKey.get(contextKey) ?? EMPTY_WORKSPACE;
  },

  getTab(contextKey: string, reportId: string): ReportTabEntry | undefined {
    const ws = workspacesByContextKey.get(contextKey);
    return ws?.tabs.find((t) => t.reportId === reportId);
  },

  openTab(contextKey: string, item: ReportTabOpenInput): void {
    const current = workspacesByContextKey.get(contextKey) ?? EMPTY_WORKSPACE;
    const existing = current.tabs.find((t) => t.reportId === item.id);
    if (existing) {
      const updatedTabs =
        existing.name !== item.name || existing.groupId !== item.group_id
          ? current.tabs.map((t) =>
              t.reportId === item.id ? { ...t, name: item.name, groupId: item.group_id } : t,
            )
          : current.tabs;
      if (updatedTabs === current.tabs && current.activeReportId === item.id) {
        return;
      }
      writeWorkspace(contextKey, {
        tabs: updatedTabs,
        activeReportId: item.id,
      });
      return;
    }

    const nextEntry: ReportTabEntry = {
      reportId: item.id,
      name: item.name,
      groupId: item.group_id,
      openedAt: Date.now(),
    };
    writeWorkspace(contextKey, {
      tabs: [...current.tabs, nextEntry],
      activeReportId: item.id,
    });
  },

  setActiveTab(contextKey: string, reportId: string): void {
    const current = workspacesByContextKey.get(contextKey);
    if (!current || current.activeReportId === reportId) {
      return;
    }
    if (!current.tabs.some((t) => t.reportId === reportId)) {
      return;
    }
    writeWorkspace(contextKey, {
      ...current,
      activeReportId: reportId,
    });
  },

  updateTabState(contextKey: string, reportId: string, patch: ReportTabStatePatch): void {
    const current = workspacesByContextKey.get(contextKey);
    if (!current) {
      return;
    }
    const idx = current.tabs.findIndex((t) => t.reportId === reportId);
    if (idx === -1) {
      return;
    }
    const existing = current.tabs[idx];
    const nextEntry: ReportTabEntry = {
      ...existing,
      ...patch,
      reportId: existing.reportId,
      openedAt: existing.openedAt,
    };
    const nextTabs = [...current.tabs];
    nextTabs[idx] = nextEntry;
    writeWorkspace(contextKey, {
      ...current,
      tabs: nextTabs,
    });
  },

  closeTabAndClearData(contextKey: string, reportId: string): void {
    const current = workspacesByContextKey.get(contextKey);
    if (!current) {
      return;
    }
    const idx = current.tabs.findIndex((t) => t.reportId === reportId);
    if (idx === -1) {
      return;
    }
    const nextTabs = current.tabs.filter((t) => t.reportId !== reportId);
    let nextActive = current.activeReportId;
    if (current.activeReportId === reportId) {
      if (nextTabs.length === 0) {
        nextActive = null;
      } else {
        nextActive = nextTabs[Math.min(idx, nextTabs.length - 1)].reportId;
      }
    }
    writeWorkspace(contextKey, {
      tabs: nextTabs,
      activeReportId: nextActive,
    });
  },

  closeReport(contextKey: string, reportId: string): void {
    this.closeTabAndClearData(contextKey, reportId);
  },

  reconcileWithVisibleReportIds(contextKey: string, visibleIds: readonly string[]): void {
    const current = workspacesByContextKey.get(contextKey);
    if (!current || current.tabs.length === 0) {
      return;
    }
    const visibleSet = new Set(visibleIds);
    const nextTabs = current.tabs.filter((t) => visibleSet.has(t.reportId));
    if (nextTabs.length === current.tabs.length) {
      return;
    }
    let nextActive = current.activeReportId;
    if (nextActive !== null && !visibleSet.has(nextActive)) {
      if (nextTabs.length === 0) {
        nextActive = null;
      } else {
        const prevIdx = current.tabs.findIndex((t) => t.reportId === nextActive);
        nextActive = nextTabs[Math.min(Math.max(prevIdx, 0), nextTabs.length - 1)].reportId;
      }
    }
    writeWorkspace(contextKey, {
      tabs: nextTabs,
      activeReportId: nextActive,
    });
  },
};
