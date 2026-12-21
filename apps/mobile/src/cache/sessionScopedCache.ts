import { sessionManager } from '../auth/sessionManager';
import { contextManager } from '../context/contextManager';
import type { ContextSnapshot } from '../context/types';
import { clientLogger } from '../diagnostics/clientLogger';

export const DEFAULT_CACHE_MAX_ENTRIES = 100;
export const DEFAULT_CACHE_TTL_MS = 5 * 60 * 1000;

const FORBIDDEN_KEY_SEGMENTS = new Set(['__proto__', 'constructor', 'prototype']);
const CONTROL_CHAR_PATTERN = /[\u0000-\u001f\u007f]/;

export interface CacheScope {
  readonly tenantId: string;
  readonly userId: string;
  readonly companyId: string;
  readonly branchId: string;
  readonly outletId: string | null;
  readonly fyId: string;
  readonly permissionEpoch: number;
}

export interface CacheSetOptions {
  readonly ttlMs?: number;
  readonly asOfUtc?: string;
}

export interface CacheStaleOptions {
  readonly allowExpired?: boolean;
}

export interface CacheStaleResult<T> {
  readonly hit: boolean;
  readonly value: T | null;
  readonly isStale: boolean;
  readonly isExpired: boolean;
  readonly asOfUtc: string | null;
  readonly cachedAtMs: number | null;
}

export type CachePurgeReason =
  | 'session_ended'
  | 'session_changed'
  | 'auth_unauthenticated'
  | 'context_revoked'
  | 'context_reset'
  | 'context_switched'
  | 'context_changed'
  | 'scope_purged'
  | 'manual';

interface CacheEntry<T> {
  readonly scope: CacheScope;
  readonly key: string;
  readonly value: T;
  readonly asOfUtc: string;
  readonly asOfMs: number;
  readonly cachedAtMs: number;
  readonly expiresAtMs: number;
}

export interface SessionScopedCacheOptions {
  readonly maxEntries?: number;
  readonly defaultTtlMs?: number;
  readonly now?: () => number;
}

function assertSafeKeySegment(raw: string, fieldName: string): string {
  if (typeof raw !== 'string') {
    throw new Error(`Cache ${fieldName} must be a string`);
  }
  const normalized = raw.normalize('NFC').trim();
  if (normalized.length === 0) {
    throw new Error(`Cache ${fieldName} must be non-empty`);
  }
  if (CONTROL_CHAR_PATTERN.test(normalized)) {
    throw new Error(`Cache ${fieldName} contains invalid control characters`);
  }
  if (FORBIDDEN_KEY_SEGMENTS.has(normalized)) {
    throw new Error(`Cache ${fieldName} contains forbidden key segment "${normalized}"`);
  }
  const subSegments = normalized.split(/[/:.|\\]/);
  for (const seg of subSegments) {
    if (FORBIDDEN_KEY_SEGMENTS.has(seg)) {
      throw new Error(`Cache ${fieldName} contains forbidden key segment "${seg}"`);
    }
  }
  return normalized;
}

function normalizeScope(scope: CacheScope): CacheScope {
  const tenantId = assertSafeKeySegment(scope.tenantId, 'tenantId');
  const userId = assertSafeKeySegment(scope.userId, 'userId');
  const companyId = assertSafeKeySegment(scope.companyId, 'companyId');
  const branchId = assertSafeKeySegment(scope.branchId, 'branchId');
  const outletId =
    scope.outletId === null ? null : assertSafeKeySegment(scope.outletId, 'outletId');
  const fyId = assertSafeKeySegment(scope.fyId, 'fyId');

  if (
    typeof scope.permissionEpoch !== 'number' ||
    !Number.isFinite(scope.permissionEpoch) ||
    !Number.isInteger(scope.permissionEpoch) ||
    scope.permissionEpoch < 0
  ) {
    throw new Error('Cache permissionEpoch must be a non-negative integer');
  }

  return {
    tenantId,
    userId,
    companyId,
    branchId,
    outletId,
    fyId,
    permissionEpoch: scope.permissionEpoch,
  };
}

function buildCompositeKey(scope: CacheScope, key: string): string {
  return JSON.stringify([
    scope.tenantId,
    scope.userId,
    scope.companyId,
    scope.branchId,
    scope.outletId,
    scope.fyId,
    scope.permissionEpoch,
    key,
  ]);
}

function normalizeAsOfUtc(
  asOfUtc: string | undefined,
  fallbackNowMs: number,
): {
  readonly iso: string;
  readonly ms: number;
} {
  if (asOfUtc === undefined) {
    return {
      iso: new Date(fallbackNowMs).toISOString(),
      ms: fallbackNowMs,
    };
  }
  if (typeof asOfUtc !== 'string' || asOfUtc.trim().length === 0) {
    throw new Error('Cache asOfUtc must be a non-empty ISO UTC timestamp');
  }
  const parsedMs = Date.parse(asOfUtc);
  if (!Number.isFinite(parsedMs)) {
    throw new Error('Cache asOfUtc must be a valid timestamp');
  }
  return {
    iso: new Date(parsedMs).toISOString(),
    ms: parsedMs,
  };
}

function selectionSignature(snapshot: ContextSnapshot): string | null {
  if (!snapshot.selection) {
    return null;
  }
  return `${snapshot.selection.company}|${snapshot.selection.branch}|${snapshot.selection.outlet ?? ''}|${snapshot.selection.financial_year}`;
}

export class SessionScopedCache {
  private readonly entries = new Map<string, CacheEntry<unknown>>();
  private readonly listeners = new Set<() => void>();
  private readonly maxEntries: number;
  private readonly defaultTtlMs: number;
  private readonly now: () => number;

  constructor(options: SessionScopedCacheOptions = {}) {
    this.maxEntries = Math.max(1, options.maxEntries ?? DEFAULT_CACHE_MAX_ENTRIES);
    this.defaultTtlMs = Math.max(1, options.defaultTtlMs ?? DEFAULT_CACHE_TTL_MS);
    this.now = options.now ?? (() => Date.now());
  }

  set<T>(scope: CacheScope, key: string, value: T, options: CacheSetOptions = {}): void {
    const cleanScope = normalizeScope(scope);
    const cleanKey = assertSafeKeySegment(key, 'key');
    const compositeKey = buildCompositeKey(cleanScope, cleanKey);
    const nowMs = this.now();
    const ttlMs =
      typeof options.ttlMs === 'number' && Number.isFinite(options.ttlMs) && options.ttlMs > 0
        ? options.ttlMs
        : this.defaultTtlMs;
    const watermark = normalizeAsOfUtc(options.asOfUtc, nowMs);

    if (this.entries.has(compositeKey)) {
      this.entries.delete(compositeKey);
    }

    const entry: CacheEntry<T> = {
      scope: cleanScope,
      key: cleanKey,
      value,
      asOfUtc: watermark.iso,
      asOfMs: watermark.ms,
      cachedAtMs: nowMs,
      expiresAtMs: nowMs + ttlMs,
    };

    this.entries.set(compositeKey, entry);

    while (this.entries.size > this.maxEntries) {
      const oldestKey = this.entries.keys().next().value;
      if (oldestKey === undefined) {
        break;
      }
      this.entries.delete(oldestKey);
    }

    this.notify();
  }

  get<T>(scope: CacheScope, key: string): T | null {
    const result = this.getWithStaleStatus<T>(scope, key, { allowExpired: false });
    return result.hit ? result.value : null;
  }

  getWithStaleStatus<T>(
    scope: CacheScope,
    key: string,
    options: CacheStaleOptions = {},
  ): CacheStaleResult<T> {
    const cleanScope = normalizeScope(scope);
    const cleanKey = assertSafeKeySegment(key, 'key');
    const compositeKey = buildCompositeKey(cleanScope, cleanKey);
    const entry = this.entries.get(compositeKey);

    if (!entry) {
      return {
        hit: false,
        value: null,
        isStale: false,
        isExpired: false,
        asOfUtc: null,
        cachedAtMs: null,
      };
    }

    const nowMs = this.now();
    const isExpired = nowMs > entry.expiresAtMs;
    const allowExpired = options.allowExpired ?? true;

    if (isExpired && !allowExpired) {
      this.entries.delete(compositeKey);
      this.notify();
      return {
        hit: false,
        value: null,
        isStale: false,
        isExpired: true,
        asOfUtc: null,
        cachedAtMs: null,
      };
    }

    // Refresh LRU order on read.
    this.entries.delete(compositeKey);
    this.entries.set(compositeKey, entry);

    return {
      hit: true,
      value: entry.value as T,
      isStale: isExpired,
      isExpired,
      asOfUtc: entry.asOfUtc,
      cachedAtMs: entry.cachedAtMs,
    };
  }

  getLatestWatermark(scopeFilter?: Partial<CacheScope>): string | null {
    let latestMs = -Infinity;
    let latestIso: string | null = null;

    for (const entry of this.entries.values()) {
      if (scopeFilter && !this.matchesFilter(entry.scope, scopeFilter)) {
        continue;
      }
      if (entry.asOfMs >= latestMs) {
        latestMs = entry.asOfMs;
        latestIso = entry.asOfUtc;
      }
    }

    return latestIso;
  }

  purgeAll(reason: CachePurgeReason = 'manual'): number {
    const count = this.entries.size;
    if (count > 0) {
      this.entries.clear();
      this.notify();
    }
    if (count > 0 || reason === 'context_revoked' || reason === 'session_ended') {
      clientLogger.info('cache.purged', {
        operation: 'sessionScopedCache.purgeAll',
        details: {
          reason,
          purgedCount: count,
        },
      });
    }
    return count;
  }

  purgeOnContextChange(
    nextContext?:
      Partial<Pick<CacheScope, 'companyId' | 'branchId' | 'outletId' | 'fyId'>> | string,
  ): number {
    if (typeof nextContext === 'string' || nextContext === undefined) {
      return this.purgeAll('context_changed');
    }

    let purged = 0;
    for (const [compositeKey, entry] of this.entries.entries()) {
      const matchesTarget =
        (nextContext.companyId === undefined || entry.scope.companyId === nextContext.companyId) &&
        (nextContext.branchId === undefined || entry.scope.branchId === nextContext.branchId) &&
        (nextContext.outletId === undefined || entry.scope.outletId === nextContext.outletId) &&
        (nextContext.fyId === undefined || entry.scope.fyId === nextContext.fyId);

      if (!matchesTarget) {
        this.entries.delete(compositeKey);
        purged += 1;
      }
    }

    if (purged > 0) {
      this.notify();
      clientLogger.info('cache.purged', {
        operation: 'sessionScopedCache.purgeOnContextChange',
        details: {
          reason: 'context_changed',
          purgedCount: purged,
        },
      });
    }
    return purged;
  }

  purgeScope(scopeFilter: Partial<CacheScope>): number {
    let purged = 0;
    for (const [compositeKey, entry] of this.entries.entries()) {
      if (this.matchesFilter(entry.scope, scopeFilter)) {
        this.entries.delete(compositeKey);
        purged += 1;
      }
    }
    if (purged > 0) {
      this.notify();
      clientLogger.info('cache.purged', {
        operation: 'sessionScopedCache.purgeScope',
        details: {
          reason: 'scope_purged',
          purgedCount: purged,
        },
      });
    }
    return purged;
  }

  size(): number {
    return this.entries.size;
  }

  subscribe(listener: () => void): () => void {
    this.listeners.add(listener);
    return () => {
      this.listeners.delete(listener);
    };
  }

  private matchesFilter(entryScope: CacheScope, filter: Partial<CacheScope>): boolean {
    if (filter.tenantId !== undefined && entryScope.tenantId !== filter.tenantId) {
      return false;
    }
    if (filter.userId !== undefined && entryScope.userId !== filter.userId) {
      return false;
    }
    if (filter.companyId !== undefined && entryScope.companyId !== filter.companyId) {
      return false;
    }
    if (filter.branchId !== undefined && entryScope.branchId !== filter.branchId) {
      return false;
    }
    if (filter.outletId !== undefined && entryScope.outletId !== filter.outletId) {
      return false;
    }
    if (filter.fyId !== undefined && entryScope.fyId !== filter.fyId) {
      return false;
    }
    if (
      filter.permissionEpoch !== undefined &&
      entryScope.permissionEpoch !== filter.permissionEpoch
    ) {
      return false;
    }
    return true;
  }

  private notify(): void {
    for (const listener of this.listeners) {
      try {
        listener();
      } catch {
        // Subscriber errors must never block synchronous cache purge.
      }
    }
  }
}

export function bindCacheToLifecycle(cache: SessionScopedCache): () => void {
  let lastSid: string | null = sessionManager.getSession()?.sid ?? null;
  let lastSelectionKey: string | null = selectionSignature(contextManager.getSnapshot());

  const unsubSession = sessionManager.subscribe((nextSession) => {
    if (nextSession === null) {
      lastSid = null;
      lastSelectionKey = null;
      cache.purgeAll('session_ended');
      return;
    }
    if (lastSid !== null && nextSession.sid !== lastSid) {
      lastSelectionKey = null;
      cache.purgeAll('session_changed');
    }
    lastSid = nextSession.sid;
  });

  const unsubContext = contextManager.subscribe((nextSnapshot) => {
    const nextSelectionKey = selectionSignature(nextSnapshot);

    if (nextSnapshot.revokedNotice) {
      lastSelectionKey = null;
      cache.purgeAll('context_revoked');
      return;
    }

    if (
      nextSnapshot.status === 'idle' ||
      nextSnapshot.status === 'no_access' ||
      nextSnapshot.status === 'needs_selection'
    ) {
      const hadEntriesOrSelection = cache.size() > 0 || lastSelectionKey !== null;
      lastSelectionKey = null;
      if (hadEntriesOrSelection) {
        cache.purgeAll('context_reset');
      }
      return;
    }

    if (lastSelectionKey !== null && nextSelectionKey === null) {
      lastSelectionKey = null;
      cache.purgeAll('context_switched');
      return;
    }

    if (
      lastSelectionKey !== null &&
      nextSelectionKey !== null &&
      nextSelectionKey !== lastSelectionKey
    ) {
      lastSelectionKey = nextSelectionKey;
      cache.purgeAll('context_changed');
      return;
    }

    if (nextSelectionKey !== null) {
      lastSelectionKey = nextSelectionKey;
    }
  });

  return () => {
    unsubSession();
    unsubContext();
  };
}

export const sessionScopedCache = new SessionScopedCache();
bindCacheToLifecycle(sessionScopedCache);
