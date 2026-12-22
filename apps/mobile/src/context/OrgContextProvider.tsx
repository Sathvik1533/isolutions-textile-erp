import React, {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useRef,
  useSyncExternalStore,
} from 'react';
import { AppState } from 'react-native';

import { useAuth } from '../auth/AuthContext';
import { sessionManager } from '../auth/sessionManager';
import { sessionScopedCache } from '../cache/sessionScopedCache';
import { clientLogger } from '../diagnostics/clientLogger';
import { contextManager } from './contextManager';
import type { OrgContextValue, SelectableContextLevel } from './types';

const OrgContext = createContext<OrgContextValue | null>(null);

const UNMANAGED_CONTEXT: OrgContextValue = {
  managed: false,
  status: 'idle',
  selection: null,
  labels: {},
  currentStep: null,
  revokedNotice: false,
  levelRestartNotice: false,
  error: null,
  loadInitialContext: async () => {},
  selectOption: async () => {},
  switchContext: async () => {},
  retry: async () => {},
  resetContextState: () => {},
  contextAwareFetch: (path, options) => sessionManager.authorizedFetch(path, options),
};

export interface OrgContextProviderProps {
  readonly children: React.ReactNode;
}

export function OrgContextProvider({ children }: OrgContextProviderProps) {
  const auth = useAuth();
  const snapshot = useSyncExternalStore(
    contextManager.subscribe,
    contextManager.getSnapshot,
    contextManager.getSnapshot,
  );

  const appStateRef = useRef<string>(AppState.currentState ?? 'active');
  const prevSelectionRef = useRef<string | null>(null);
  const prevRevokedRef = useRef<boolean>(false);

  useEffect(() => {
    if (auth.status === 'unauthenticated') {
      const purgedCount = sessionScopedCache.purgeAll('auth_unauthenticated');
      if (purgedCount > 0) {
        clientLogger.info('context.cache_purged', {
          operation: 'OrgContextProvider.unauthenticated',
          details: { reason: 'auth_unauthenticated', purgedCount },
        });
      }
      contextManager.resetContextState();
      return;
    }

    if (auth.status === 'authenticated' && auth.session?.sid) {
      void contextManager.loadInitialContext(auth.session.sid);
    }
  }, [auth.status, auth.session?.sid]);

  useEffect(() => {
    const selectionKey = snapshot.selection
      ? `${snapshot.selection.company}|${snapshot.selection.branch}|${snapshot.selection.outlet ?? ''}|${snapshot.selection.financial_year}`
      : null;

    if (snapshot.revokedNotice && !prevRevokedRef.current) {
      const purgedCount = sessionScopedCache.purgeAll('context_revoked');
      clientLogger.warn('context.revoked_cache_purge', {
        code: 'CONTEXT_REVOKED',
        operation: 'OrgContextProvider.revoked',
        details: { purgedCount },
      });
    } else if (prevSelectionRef.current !== null && selectionKey !== prevSelectionRef.current) {
      const purgedCount = sessionScopedCache.purgeOnContextChange(
        snapshot.selection
          ? {
              companyId: snapshot.selection.company,
              branchId: snapshot.selection.branch,
              outletId: snapshot.selection.outlet,
              fyId: snapshot.selection.financial_year,
            }
          : 'context_cleared',
      );
      clientLogger.info('context.changed_cache_purge', {
        operation: 'OrgContextProvider.contextChange',
        details: { purgedCount },
      });
    }

    prevRevokedRef.current = snapshot.revokedNotice;
    prevSelectionRef.current = selectionKey;
  }, [snapshot.revokedNotice, snapshot.selection]);

  useEffect(() => {
    const subscription = AppState.addEventListener('change', (nextState) => {
      const prevState = appStateRef.current;
      appStateRef.current = nextState;
      const returnedToForeground =
        (prevState === 'background' || prevState === 'inactive') && nextState === 'active';
      if (
        returnedToForeground &&
        auth.status === 'authenticated' &&
        auth.session?.sid &&
        contextManager.getSnapshot().status === 'selected'
      ) {
        void contextManager.loadInitialContext(auth.session.sid);
      }
    });
    return () => {
      subscription?.remove();
    };
  }, [auth.status, auth.session?.sid]);

  const loadInitialContext = useCallback(
    (sid?: string) => contextManager.loadInitialContext(sid ?? auth.session?.sid),
    [auth.session?.sid],
  );

  const selectOption = useCallback(
    (level: SelectableContextLevel, id: string) => contextManager.selectOption(level, id),
    [],
  );

  const switchContext = useCallback(() => {
    const purgedCount = sessionScopedCache.purgeOnContextChange('switch_initiated');
    clientLogger.info('context.switch_initiated', {
      operation: 'OrgContextProvider.switchContext',
      details: { purgedCount },
    });
    return contextManager.switchContext();
  }, []);

  const retry = useCallback(() => contextManager.retry(), []);

  const resetContextState = useCallback(() => {
    const purgedCount = sessionScopedCache.purgeAll('context_reset');
    if (purgedCount > 0) {
      clientLogger.info('context.reset_cache_purge', {
        operation: 'OrgContextProvider.resetContextState',
        details: { purgedCount },
      });
    }
    contextManager.resetContextState();
  }, []);

  const contextAwareFetch = useCallback(
    (path: string, options?: RequestInit) => contextManager.contextAwareFetch(path, options),
    [],
  );

  const value = useMemo<OrgContextValue>(
    () => ({
      managed: true,
      ...snapshot,
      loadInitialContext,
      selectOption,
      switchContext,
      retry,
      resetContextState,
      contextAwareFetch,
    }),
    [
      snapshot,
      loadInitialContext,
      selectOption,
      switchContext,
      retry,
      resetContextState,
      contextAwareFetch,
    ],
  );

  return <OrgContext.Provider value={value}>{children}</OrgContext.Provider>;
}

export function useOrgContext(): OrgContextValue {
  const ctx = useContext(OrgContext);
  return ctx ?? UNMANAGED_CONTEXT;
}
