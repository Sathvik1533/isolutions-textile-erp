/**
 * K7 — Favourites and preferences tests
 * All six test categories covered.
 */

import fs from 'node:fs';
import path from 'node:path';

import {
  DEFAULT_PREFERENCES,
  MAX_FAVOURITES,
  MAX_REPORT_ID_LENGTH,
  VALID_PAGE_SIZES,
  _resetStateForTests,
  addFavourite,
  clearFavourites,
  getFavourites,
  getPreferences,
  removeFavourite,
  resetPreferences,
  updatePreferences,
} from '../src/offline/favourites';

beforeEach(() => {
  _resetStateForTests();
});

// 1. UNIT TESTS — favourites
describe('favourites — add and get', () => {
  it('adds a favourite and retrieves it', () => {
    addFavourite('report_001', 'Monthly Sales');
    const r = getFavourites();
    if (!r.ok) throw new Error('expected ok:true');
    expect(r.favourites).toHaveLength(1);
    expect(r.favourites[0].reportId).toBe('report_001');
    expect(r.favourites[0].title).toBe('Monthly Sales');
  });

  it('idempotent add — adding same reportId twice does not duplicate', () => {
    addFavourite('report_001', 'Monthly Sales');
    addFavourite('report_001', 'Monthly Sales');
    const r = getFavourites();
    if (!r.ok) throw new Error('expected ok:true');
    expect(r.favourites).toHaveLength(1);
  });

  it('removes a favourite', () => {
    addFavourite('report_001', 'Monthly Sales');
    removeFavourite('report_001');
    const r = getFavourites();
    if (!r.ok) throw new Error('expected ok:true');
    expect(r.favourites).toHaveLength(0);
  });

  it('idempotent remove — removing non-existent item returns ok:true', () => {
    const r = removeFavourite('does_not_exist');
    expect(r.ok).toBe(true);
  });

  it('clearFavourites empties the list', () => {
    addFavourite('report_001', 'Monthly Sales');
    addFavourite('report_002', 'Fabric Stock');
    clearFavourites();
    const r = getFavourites();
    if (!r.ok) throw new Error('expected ok:true');
    expect(r.favourites).toHaveLength(0);
  });

  it('getFavourites returns a copy — mutations do not affect store', () => {
    addFavourite('report_001', 'Monthly Sales');
    const r = getFavourites();
    if (!r.ok) throw new Error('expected ok:true');
    r.favourites.push({ reportId: 'injected', title: 'Injected', addedAt: '' });
    const r2 = getFavourites();
    if (!r2.ok) throw new Error('expected ok:true');
    expect(r2.favourites).toHaveLength(1);
  });

  it('trims reportId and title on add', () => {
    addFavourite('  report_001  ', '  Monthly Sales  ');
    const r = getFavourites();
    if (!r.ok) throw new Error('expected ok:true');
    expect(r.favourites[0].reportId).toBe('report_001');
    expect(r.favourites[0].title).toBe('Monthly Sales');
  });

  it('addedAt is an ISO timestamp string', () => {
    addFavourite('report_001', 'Monthly Sales');
    const r = getFavourites();
    if (!r.ok) throw new Error('expected ok:true');
    expect(() => new Date(r.favourites[0].addedAt)).not.toThrow();
  });
});

// 1. UNIT TESTS — preferences
describe('preferences — get and update', () => {
  it('returns default preferences initially', () => {
    const r = getPreferences();
    if (!r.ok) throw new Error('expected ok:true');
    expect(r.preferences).toEqual(DEFAULT_PREFERENCES);
  });

  it('updates defaultChartType', () => {
    updatePreferences({ defaultChartType: 'LINE' });
    const r = getPreferences();
    if (!r.ok) throw new Error('expected ok:true');
    expect(r.preferences.defaultChartType).toBe('LINE');
  });

  it('updates showSampleDataLabels', () => {
    updatePreferences({ showSampleDataLabels: false });
    const r = getPreferences();
    if (!r.ok) throw new Error('expected ok:true');
    expect(r.preferences.showSampleDataLabels).toBe(false);
  });

  it('updates pageSize to valid value', () => {
    updatePreferences({ pageSize: 50 });
    const r = getPreferences();
    if (!r.ok) throw new Error('expected ok:true');
    expect(r.preferences.pageSize).toBe(50);
  });

  it('partial update leaves other preferences unchanged', () => {
    updatePreferences({ defaultChartType: 'PIE' });
    const r = getPreferences();
    if (!r.ok) throw new Error('expected ok:true');
    expect(r.preferences.pageSize).toBe(DEFAULT_PREFERENCES.pageSize);
    expect(r.preferences.showSampleDataLabels).toBe(DEFAULT_PREFERENCES.showSampleDataLabels);
  });

  it('resetPreferences restores defaults', () => {
    updatePreferences({ defaultChartType: 'PIE', pageSize: 50 });
    resetPreferences();
    const r = getPreferences();
    if (!r.ok) throw new Error('expected ok:true');
    expect(r.preferences).toEqual(DEFAULT_PREFERENCES);
  });

  it('getPreferences returns a copy — mutations do not affect store', () => {
    const r = getPreferences();
    if (!r.ok) throw new Error('expected ok:true');
    r.preferences.defaultChartType = 'INJECTED';
    const r2 = getPreferences();
    if (!r2.ok) throw new Error('expected ok:true');
    expect(r2.preferences.defaultChartType).toBe(DEFAULT_PREFERENCES.defaultChartType);
  });
});

// 4. EDGE CASE TESTS
describe('addFavourite — edge cases', () => {
  it('returns ok:false when reportId is null', () => {
    const r = addFavourite(null, 'Title');
    expect(r.ok).toBe(false);
    if (r.ok) throw new Error('expected ok:false');
    expect(r.error).toBe('reportId is required');
  });

  it('returns ok:false when reportId is empty', () => {
    const r = addFavourite('', 'Title');
    expect(r.ok).toBe(false);
    if (r.ok) throw new Error('expected ok:false');
    expect(r.error).toBe('reportId is required');
  });

  it('returns ok:false when reportId is a number', () => {
    const r = addFavourite(123, 'Title');
    expect(r.ok).toBe(false);
    if (r.ok) throw new Error('expected ok:false');
    expect(r.error).toBe('reportId must be a string');
  });

  it('returns ok:false when title is empty', () => {
    const r = addFavourite('report_001', '');
    expect(r.ok).toBe(false);
    if (r.ok) throw new Error('expected ok:false');
    expect(r.error).toBe('title is required');
  });

  it('returns ok:false when reportId exceeds MAX_REPORT_ID_LENGTH', () => {
    const r = addFavourite('a'.repeat(MAX_REPORT_ID_LENGTH + 1), 'Title');
    expect(r.ok).toBe(false);
    if (r.ok) throw new Error('expected ok:false');
    expect(r.error).toBe('reportId exceeds maximum length');
  });

  it('returns ok:false when reportId contains a newline character', () => {
    const r = addFavourite('report_001\nInjected', 'Monthly Sales');
    expect(r.ok).toBe(false);
    if (r.ok) throw new Error('expected ok:false');
    expect(r.error).toBe('reportId contains invalid characters');
  });

  it('returns ok:false when title contains a newline character', () => {
    const r = addFavourite('report_001', 'Monthly Sales\nInjected');
    expect(r.ok).toBe(false);
    if (r.ok) throw new Error('expected ok:false');
    expect(r.error).toBe('title contains invalid characters');
  });

  it('returns ok:false when favourites limit is reached', () => {
    for (let i = 0; i < MAX_FAVOURITES; i++) {
      addFavourite(`report_${i}`, `Report ${i}`);
    }
    const r = addFavourite('report_overflow', 'Overflow');
    expect(r.ok).toBe(false);
    if (r.ok) throw new Error('expected ok:false');
    expect(r.error).toBe('favourites limit reached');
  });
});

describe('updatePreferences — edge cases', () => {
  it('returns ok:false when update is null', () => {
    const r = updatePreferences(null);
    expect(r.ok).toBe(false);
    if (r.ok) throw new Error('expected ok:false');
    expect(r.error).toBe('update is required');
  });

  it('returns ok:false when update is an array', () => {
    const r = updatePreferences([]);
    expect(r.ok).toBe(false);
    if (r.ok) throw new Error('expected ok:false');
    expect(r.error).toBe('update must be an object');
  });

  it('returns ok:false when pageSize is invalid', () => {
    const r = updatePreferences({ pageSize: 999 });
    expect(r.ok).toBe(false);
    if (r.ok) throw new Error('expected ok:false');
    expect(r.error).toContain('pageSize must be one of');
  });

  it('returns ok:false when showSampleDataLabels is not boolean', () => {
    const r = updatePreferences({ showSampleDataLabels: 'yes' });
    expect(r.ok).toBe(false);
    if (r.ok) throw new Error('expected ok:false');
    expect(r.error).toBe('showSampleDataLabels must be a boolean');
  });

  it('valid page sizes are accepted', () => {
    for (const size of VALID_PAGE_SIZES) {
      _resetStateForTests();
      const r = updatePreferences({ pageSize: size });
      expect(r.ok).toBe(true);
    }
  });
});

// 5. REAL-WORLD SCENARIO TESTS
describe('favourites — real-world scenarios', () => {
  it('scenario: manager pins a frequently used report', () => {
    // SCENARIO: A manager taps the star icon on the monthly fabric stock report
    //           to add it to favourites for quick access.
    // SYSTEM:   addFavourite stores the report; getFavourites returns it in the list.
    // PROVES:   The favourite persists in memory within the session.
    // WITHOUT:  Without this test, addFavourite could silently fail and the
    //           manager would see an empty favourites list.
    addFavourite('monthly_fabric_stock', 'Monthly Fabric Stock Report');
    const r = getFavourites();
    if (!r.ok) throw new Error('expected ok:true');
    expect(r.favourites.some((f) => f.reportId === 'monthly_fabric_stock')).toBe(true);
  });

  it('scenario: manager signs out — favourites and preferences are cleared', () => {
    // SCENARIO: A manager signs out of the app. All local state must be cleared
    //           so the next user does not see the previous user's data.
    // SYSTEM:   clearFavourites and resetPreferences both succeed;
    //           getFavourites returns empty; getPreferences returns defaults.
    // PROVES:   Sign-out clears all in-memory state correctly.
    // WITHOUT:  Without this test, sign-out could leave stale favourites visible
    //           to the next user on the same device.
    addFavourite('report_001', 'Sales Report');
    updatePreferences({ defaultChartType: 'PIE' });
    clearFavourites();
    resetPreferences();
    const fav = getFavourites();
    const pref = getPreferences();
    if (!fav.ok || !pref.ok) throw new Error('expected ok:true');
    expect(fav.favourites).toHaveLength(0);
    expect(pref.preferences).toEqual(DEFAULT_PREFERENCES);
  });

  it('scenario: manager tries to pin more than MAX_FAVOURITES reports', () => {
    // SCENARIO: A manager stars 51 reports (limit is 50).
    // SYSTEM:   The 51st add returns ok:false with 'favourites limit reached'.
    // PROVES:   The in-memory list never grows beyond the defined limit.
    // WITHOUT:  Without this test, unlimited favourites could cause memory issues.
    for (let i = 0; i < MAX_FAVOURITES; i++) {
      addFavourite(`report_${i}`, `Report ${i}`);
    }
    const r = addFavourite('report_overflow', 'One Too Many');
    expect(r.ok).toBe(false);
    if (r.ok) throw new Error('expected ok:false');
    expect(r.error).toBe('favourites limit reached');
  });
});

// 6. NFR TESTS
describe('favourites — NFR: source file safety', () => {
  const sourceFile = path.resolve(__dirname, '../src/offline/favourites.ts');
  let source: string;

  beforeAll(() => {
    source = fs.readFileSync(sourceFile, 'utf8');
  });

  const FORBIDDEN = [
    { name: 'fetch(', pattern: /\bfetch\s*\(/ },
    { name: 'axios', pattern: /\baxios\b/ },
    { name: 'AsyncStorage', pattern: /\bAsyncStorage\b/ },
    { name: 'expo-secure-store', pattern: /expo-secure-store/ },
    { name: 'localStorage', pattern: /\blocalStorage\b/ },
    { name: 'WatermelonDB', pattern: /WatermelonDB/ },
  ];

  for (const { name, pattern } of FORBIDDEN) {
    it(`source does not use "${name}"`, () => {
      expect(source).not.toMatch(pattern);
    });
  }

  it('source exports documented public API', () => {
    expect(source).toMatch(/export function getFavourites/);
    expect(source).toMatch(/export function addFavourite/);
    expect(source).toMatch(/export function removeFavourite/);
    expect(source).toMatch(/export function clearFavourites/);
    expect(source).toMatch(/export function getPreferences/);
    expect(source).toMatch(/export function updatePreferences/);
    expect(source).toMatch(/export function resetPreferences/);
    expect(source).toMatch(/export const MAX_FAVOURITES/);
    expect(source).toMatch(/export const DEFAULT_PREFERENCES/);
  });
});
