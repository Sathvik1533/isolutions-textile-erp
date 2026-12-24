/**
 * K7 — Favourites and preferences: local state logic (MOB-G1)
 *
 * Pure functions: no network, no database, no sync, no React.
 * In-memory state only. Data is lost on app restart — that is intentional
 * at this stage. Sync to the backend is S1 (Claude task, gated).
 *
 * All bad inputs return ok:false — functions never throw.
 */

// ---------------------------------------------------------------------------
// Types
// ---------------------------------------------------------------------------

export interface FavouriteItem {
  /** Unique report identifier. */
  reportId: string;
  /** Display title of the report. */
  title: string;
  /** ISO timestamp when this was added to favourites. */
  addedAt: string;
}

export interface UserPreferences {
  /** Default chart type for the dashboard. */
  defaultChartType: string;
  /** Whether to show sample data labels on charts. */
  showSampleDataLabels: boolean;
  /** Number of items to show per page in report lists. */
  pageSize: number;
}

// ---------------------------------------------------------------------------
// Result types
// ---------------------------------------------------------------------------

export type FavouritesResult =
  { ok: true; favourites: FavouriteItem[] } | { ok: false; error: string };

export type PreferencesResult =
  { ok: true; preferences: UserPreferences } | { ok: false; error: string };

export type MutationResult = { ok: true } | { ok: false; error: string };

// ---------------------------------------------------------------------------
// Named constants
// SHORTCUT: limits not yet confirmed by owner.
// ---------------------------------------------------------------------------

/** Maximum number of favourites a user can have. */
export const MAX_FAVOURITES = 50;

/** Maximum length of a reportId (UTF-16 units). */
export const MAX_REPORT_ID_LENGTH = 128;

/** Maximum length of a report title in favourites (UTF-16 units). */
export const MAX_TITLE_LENGTH = 200;

/** Default preferences applied when none are set. */
export const DEFAULT_PREFERENCES: UserPreferences = {
  defaultChartType: 'BAR',
  showSampleDataLabels: true,
  pageSize: 20,
};

/** Valid page sizes. SHORTCUT: not yet confirmed by owner. */
export const VALID_PAGE_SIZES = [10, 20, 50] as const;

// ---------------------------------------------------------------------------
// In-memory store (module-level, reset on app restart)
// ---------------------------------------------------------------------------

let _favourites: FavouriteItem[] = [];
let _preferences: UserPreferences = { ...DEFAULT_PREFERENCES };

// ---------------------------------------------------------------------------
// Favourites functions
// ---------------------------------------------------------------------------

/** Returns the current list of favourites. Never throws. */
export function getFavourites(): FavouritesResult {
  return { ok: true, favourites: [..._favourites] };
}

/**
 * Adds a report to favourites.
 * Idempotent: adding an already-favourited report returns ok:true without duplicating.
 */
export function addFavourite(reportId: unknown, title: unknown): MutationResult {
  if (reportId === null || reportId === undefined) {
    return { ok: false, error: 'reportId is required' };
  }
  if (typeof reportId !== 'string') {
    return { ok: false, error: 'reportId must be a string' };
  }
  if (reportId.trim() === '') {
    return { ok: false, error: 'reportId is required' };
  }
  if (reportId.length > MAX_REPORT_ID_LENGTH) {
    return { ok: false, error: 'reportId exceeds maximum length' };
  }
  // Reject control characters in reportId
  if (/[\u0000-\u001F\u007F-\u009F]/.test(reportId)) {
    return { ok: false, error: 'reportId contains invalid characters' };
  }
  if (title === null || title === undefined) {
    return { ok: false, error: 'title is required' };
  }
  if (typeof title !== 'string') {
    return { ok: false, error: 'title must be a string' };
  }
  if (title.trim() === '') {
    return { ok: false, error: 'title is required' };
  }
  if (title.length > MAX_TITLE_LENGTH) {
    return { ok: false, error: 'title exceeds maximum length' };
  }
  // Reject control characters in title
  if (/[\u0000-\u001F\u007F-\u009F]/.test(title)) {
    return { ok: false, error: 'title contains invalid characters' };
  }

  // Idempotent — already exists
  const exists = _favourites.some((f) => f.reportId === reportId.trim());
  if (exists) {
    return { ok: true };
  }

  // Check capacity
  if (_favourites.length >= MAX_FAVOURITES) {
    return { ok: false, error: 'favourites limit reached' };
  }

  _favourites.push({
    reportId: reportId.trim(),
    title: title.trim(),
    addedAt: new Date().toISOString(),
  });

  return { ok: true };
}

/** Removes a report from favourites. Idempotent: removing a non-existent item returns ok:true. */
export function removeFavourite(reportId: unknown): MutationResult {
  if (reportId === null || reportId === undefined) {
    return { ok: false, error: 'reportId is required' };
  }
  if (typeof reportId !== 'string') {
    return { ok: false, error: 'reportId must be a string' };
  }
  if (reportId.trim() === '') {
    return { ok: false, error: 'reportId is required' };
  }

  _favourites = _favourites.filter((f) => f.reportId !== reportId.trim());
  return { ok: true };
}

/** Clears all favourites. Used on sign-out. */
export function clearFavourites(): MutationResult {
  _favourites = [];
  return { ok: true };
}

// ---------------------------------------------------------------------------
// Preferences functions
// ---------------------------------------------------------------------------

/** Returns current user preferences. Never throws. */
export function getPreferences(): PreferencesResult {
  return { ok: true, preferences: { ..._preferences } };
}

/** Updates user preferences. Partial update — unset keys keep current values. */
export function updatePreferences(update: unknown): PreferencesResult {
  if (update === null || update === undefined) {
    return { ok: false, error: 'update is required' };
  }
  if (typeof update !== 'object' || Array.isArray(update)) {
    return { ok: false, error: 'update must be an object' };
  }

  const u = update as Record<string, unknown>;

  if ('defaultChartType' in u) {
    if (
      typeof u['defaultChartType'] !== 'string' ||
      (u['defaultChartType'] as string).trim() === ''
    ) {
      return { ok: false, error: 'defaultChartType must be a non-empty string' };
    }
  }

  if ('showSampleDataLabels' in u) {
    if (typeof u['showSampleDataLabels'] !== 'boolean') {
      return { ok: false, error: 'showSampleDataLabels must be a boolean' };
    }
  }

  if ('pageSize' in u) {
    if (!VALID_PAGE_SIZES.includes(u['pageSize'] as (typeof VALID_PAGE_SIZES)[number])) {
      return { ok: false, error: `pageSize must be one of ${VALID_PAGE_SIZES.join(', ')}` };
    }
  }

  _preferences = {
    ..._preferences,
    ...(typeof u['defaultChartType'] === 'string' && u['defaultChartType'].trim() !== ''
      ? { defaultChartType: (u['defaultChartType'] as string).trim() }
      : {}),
    ...(typeof u['showSampleDataLabels'] === 'boolean'
      ? { showSampleDataLabels: u['showSampleDataLabels'] as boolean }
      : {}),
    ...(VALID_PAGE_SIZES.includes(u['pageSize'] as (typeof VALID_PAGE_SIZES)[number])
      ? { pageSize: u['pageSize'] as number }
      : {}),
  };

  return { ok: true, preferences: { ..._preferences } };
}

/** Resets preferences to defaults. Used on sign-out. */
export function resetPreferences(): PreferencesResult {
  _preferences = { ...DEFAULT_PREFERENCES };
  return { ok: true, preferences: { ..._preferences } };
}

// ---------------------------------------------------------------------------
// Test helper — resets all in-memory state between tests
// ---------------------------------------------------------------------------

/** Resets all state. Use in beforeEach in tests only. */
export function _resetStateForTests(): void {
  _favourites = [];
  _preferences = { ...DEFAULT_PREFERENCES };
}
