import React, { createContext, useCallback, useContext, useEffect, useMemo, useState } from 'react';

import type { MeProfile } from './apiClient';
import { sessionManager, type StoredSession } from './sessionManager';

export type AuthStatus = 'loading' | 'authenticated' | 'unauthenticated';

export interface AuthContextValue {
  readonly status: AuthStatus;
  readonly session: StoredSession | null;
  readonly profile: MeProfile | null;
  readonly setProfile: (profile: MeProfile | null) => void;
  readonly login: (
    username: string,
    password: string,
    deviceLabel?: string,
  ) => Promise<StoredSession>;
  readonly signIn: (
    username: string,
    password: string,
    deviceLabel?: string,
  ) => Promise<StoredSession>;
  readonly logout: () => Promise<void>;
  readonly signOut: () => Promise<void>;
  readonly logoutAll: () => Promise<void>;
  readonly signOutAll: () => Promise<void>;
  readonly authorizedFetch: (path: string, options?: RequestInit) => Promise<Response>;
}

const AuthContext = createContext<AuthContextValue | null>(null);

export interface AuthProviderProps {
  readonly children: React.ReactNode;
}

export function AuthProvider({ children }: AuthProviderProps) {
  const [status, setStatus] = useState<AuthStatus>('loading');
  const [session, setSession] = useState<StoredSession | null>(null);
  const [profile, setProfile] = useState<MeProfile | null>(null);

  useEffect(() => {
    let mounted = true;

    const unsubscribe = sessionManager.subscribe((nextSession) => {
      if (!mounted) {
        return;
      }
      setSession(nextSession);
      if (nextSession === null) {
        setProfile(null);
      }
      setStatus(nextSession ? 'authenticated' : 'unauthenticated');
    });

    sessionManager.restoreSession().then((restored) => {
      if (!mounted) {
        return;
      }
      setSession(restored);
      if (restored === null) {
        setProfile(null);
      }
      setStatus(restored ? 'authenticated' : 'unauthenticated');
    });

    return () => {
      mounted = false;
      unsubscribe();
    };
  }, []);

  const login = useCallback(
    (username: string, password: string, deviceLabel?: string) =>
      sessionManager.login(username, password, deviceLabel),
    [],
  );

  const logout = useCallback(async () => {
    setProfile(null);
    await sessionManager.logout();
  }, []);

  const logoutAll = useCallback(async () => {
    setProfile(null);
    await sessionManager.logoutAll();
  }, []);

  const authorizedFetch = useCallback(
    (path: string, options?: RequestInit) => sessionManager.authorizedFetch(path, options),
    [],
  );

  const value = useMemo<AuthContextValue>(
    () => ({
      status,
      session,
      profile,
      setProfile,
      login,
      signIn: login,
      logout,
      signOut: logout,
      logoutAll,
      signOutAll: logoutAll,
      authorizedFetch,
    }),
    [status, session, profile, login, logout, logoutAll, authorizedFetch],
  );

  return <AuthContext.Provider value={value}>{children}</AuthContext.Provider>;
}

export function useAuth(): AuthContextValue {
  const ctx = useContext(AuthContext);
  if (!ctx) {
    throw new Error('useAuth must be used inside AuthProvider');
  }
  return ctx;
}
