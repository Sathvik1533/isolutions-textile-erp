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

  useEffect(() => {
    if (auth.status === 'unauthenticated') {
      contextManager.resetContextState();
      return;
    }

    if (auth.status === 'authenticated' && auth.session?.sid) {
      void contextManager.loadInitialContext(auth.session.sid);
    }
  }, [auth.status, auth.session?.sid]);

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

  const switchContext = useCallback(() => contextManager.switchContext(), []);

  const retry = useCallback(() => contextManager.retry(), []);

  const resetContextState = useCallback(() => contextManager.resetContextState(), []);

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
