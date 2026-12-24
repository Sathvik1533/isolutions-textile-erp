/**
 * K6 — Chart frame tests
 * All six test categories covered.
 */

import fs from 'node:fs';
import path from 'node:path';

import {
  MAX_DATA_POINTS,
  MAX_LABEL_LENGTH,
  MAX_TITLE_LENGTH,
  SAMPLE_DATA_LABEL,
  buildChartFrame,
} from '../src/charts/chartFrame';

const VALID_DATA = [
  { label: 'Cotton', value: 420 },
  { label: 'Polyester', value: 310 },
];

// 1. UNIT TESTS — happy paths per state
describe('buildChartFrame — LOADING state', () => {
  it('returns ok:true with sample data for LOADING', () => {
    const r = buildChartFrame('BAR', 'Fabric Stock', 'LOADING', null);
    expect(r.ok).toBe(true);
    if (!r.ok) throw new Error('expected ok:true');
    expect(r.frame.state).toBe('LOADING');
    expect(r.frame.isSampleData).toBe(true);
    expect(r.frame.data.length).toBeGreaterThan(0);
  });
});

describe('buildChartFrame — EMPTY state', () => {
  it('returns ok:true with sample data and isSampleData true for EMPTY', () => {
    const r = buildChartFrame('LINE', 'Sales Trend', 'EMPTY', null);
    expect(r.ok).toBe(true);
    if (!r.ok) throw new Error('expected ok:true');
    expect(r.frame.state).toBe('EMPTY');
    expect(r.frame.isSampleData).toBe(true);
  });
});

describe('buildChartFrame — ERROR state', () => {
  it('returns ok:true with sample data for ERROR', () => {
    const r = buildChartFrame('PIE', 'Order Status', 'ERROR', null);
    expect(r.ok).toBe(true);
    if (!r.ok) throw new Error('expected ok:true');
    expect(r.frame.state).toBe('ERROR');
    expect(r.frame.isSampleData).toBe(true);
  });
});

describe('buildChartFrame — OFFLINE state', () => {
  it('returns ok:true with sample data for OFFLINE', () => {
    const r = buildChartFrame('AREA', 'Revenue', 'OFFLINE', null);
    expect(r.ok).toBe(true);
    if (!r.ok) throw new Error('expected ok:true');
    expect(r.frame.state).toBe('OFFLINE');
    expect(r.frame.isSampleData).toBe(true);
  });
});

describe('buildChartFrame — READY state', () => {
  it('returns ok:true with real data and isSampleData false', () => {
    const r = buildChartFrame('BAR', 'Fabric Stock', 'READY', VALID_DATA);
    expect(r.ok).toBe(true);
    if (!r.ok) throw new Error('expected ok:true');
    expect(r.frame.isSampleData).toBe(false);
    expect(r.frame.data).toEqual(VALID_DATA);
  });

  it('returns ok:false when data is null for READY', () => {
    const r = buildChartFrame('BAR', 'Fabric Stock', 'READY', null);
    expect(r.ok).toBe(false);
    if (r.ok) throw new Error('expected ok:false');
    expect(r.error).toBe('data is required for READY and STALE states');
  });

  it('returns ok:false when data is empty array for READY', () => {
    const r = buildChartFrame('BAR', 'Fabric Stock', 'READY', []);
    expect(r.ok).toBe(false);
    if (r.ok) throw new Error('expected ok:false');
    expect(r.error).toBe('data must not be empty for READY and STALE states');
  });
});

describe('buildChartFrame — STALE state', () => {
  it('returns ok:true with real data and isSampleData false for STALE', () => {
    const r = buildChartFrame('LINE', 'Sales', 'STALE', VALID_DATA);
    expect(r.ok).toBe(true);
    if (!r.ok) throw new Error('expected ok:true');
    expect(r.frame.isSampleData).toBe(false);
    expect(r.frame.state).toBe('STALE');
  });
});

describe('buildChartFrame — title trimmed', () => {
  it('returns trimmed title', () => {
    const r = buildChartFrame('BAR', '  Stock Chart  ', 'LOADING', null);
    if (!r.ok) throw new Error('expected ok:true');
    expect(r.frame.title).toBe('Stock Chart');
  });
});

// 4. EDGE CASE TESTS
describe('buildChartFrame — bad type', () => {
  it('returns ok:false when type is null', () => {
    const r = buildChartFrame(null, 'Title', 'LOADING', null);
    expect(r.ok).toBe(false);
    if (r.ok) throw new Error('expected ok:false');
    expect(r.error).toBe('chart type is required');
  });

  it('returns ok:false when type is unsupported string', () => {
    const r = buildChartFrame('SCATTER', 'Title', 'LOADING', null);
    expect(r.ok).toBe(false);
    if (r.ok) throw new Error('expected ok:false');
    expect(r.error).toBe('unsupported chart type');
  });

  it('returns ok:false when type is number', () => {
    const r = buildChartFrame(1, 'Title', 'LOADING', null);
    expect(r.ok).toBe(false);
    if (r.ok) throw new Error('expected ok:false');
    expect(r.error).toBe('chart type must be a string');
  });
});

describe('buildChartFrame — bad title', () => {
  it('returns ok:false when title is empty', () => {
    const r = buildChartFrame('BAR', '', 'LOADING', null);
    expect(r.ok).toBe(false);
    if (r.ok) throw new Error('expected ok:false');
    expect(r.error).toBe('title is required');
  });

  it('returns ok:false when title exceeds MAX_TITLE_LENGTH', () => {
    const r = buildChartFrame('BAR', 'a'.repeat(MAX_TITLE_LENGTH + 1), 'LOADING', null);
    expect(r.ok).toBe(false);
    if (r.ok) throw new Error('expected ok:false');
    expect(r.error).toBe('title exceeds maximum length');
  });

  it('accepts title of exactly MAX_TITLE_LENGTH', () => {
    const r = buildChartFrame('BAR', 'a'.repeat(MAX_TITLE_LENGTH), 'LOADING', null);
    expect(r.ok).toBe(true);
  });

  it('returns ok:false when title contains a newline character', () => {
    const r = buildChartFrame('BAR', 'Fabric Stock\nInjected', 'LOADING', null);
    expect(r.ok).toBe(false);
    if (r.ok) throw new Error('expected ok:false');
    expect(r.error).toBe('title contains invalid characters');
  });

  it('returns ok:false when title contains a carriage return', () => {
    const r = buildChartFrame('BAR', 'Fabric Stock\rInjected', 'LOADING', null);
    expect(r.ok).toBe(false);
    if (r.ok) throw new Error('expected ok:false');
    expect(r.error).toBe('title contains invalid characters');
  });
});

describe('buildChartFrame — bad state', () => {
  it('returns ok:false when state is unsupported', () => {
    const r = buildChartFrame('BAR', 'Title', 'PENDING', null);
    expect(r.ok).toBe(false);
    if (r.ok) throw new Error('expected ok:false');
    expect(r.error).toBe('unsupported chart state');
  });

  it('returns ok:false when state is null', () => {
    const r = buildChartFrame('BAR', 'Title', null, null);
    expect(r.ok).toBe(false);
    if (r.ok) throw new Error('expected ok:false');
    expect(r.error).toBe('state is required');
  });
});

describe('buildChartFrame — bad data points', () => {
  it('returns ok:false when data exceeds MAX_DATA_POINTS', () => {
    const bigData = Array.from({ length: MAX_DATA_POINTS + 1 }, (_, i) => ({
      label: `Item ${i}`,
      value: i,
    }));
    const r = buildChartFrame('BAR', 'Title', 'READY', bigData);
    expect(r.ok).toBe(false);
    if (r.ok) throw new Error('expected ok:false');
    expect(r.error).toBe('data exceeds maximum number of points');
  });

  it('returns ok:false when a data point has non-finite value', () => {
    const r = buildChartFrame('BAR', 'Title', 'READY', [{ label: 'A', value: Infinity }]);
    expect(r.ok).toBe(false);
    if (r.ok) throw new Error('expected ok:false');
    expect(r.error).toBe('data[0].value must be a finite number');
  });

  it('returns ok:false when a data point has NaN value', () => {
    const r = buildChartFrame('BAR', 'Title', 'READY', [{ label: 'A', value: NaN }]);
    expect(r.ok).toBe(false);
    if (r.ok) throw new Error('expected ok:false');
    expect(r.error).toBe('data[0].value must be a finite number');
  });

  it('returns ok:false when a data point label is empty', () => {
    const r = buildChartFrame('BAR', 'Title', 'READY', [{ label: '', value: 10 }]);
    expect(r.ok).toBe(false);
    if (r.ok) throw new Error('expected ok:false');
    expect(r.error).toBe('data[0].label must be a non-empty string');
  });

  it('returns ok:false when a data point label exceeds MAX_LABEL_LENGTH', () => {
    const r = buildChartFrame('BAR', 'Title', 'READY', [
      { label: 'a'.repeat(MAX_LABEL_LENGTH + 1), value: 10 },
    ]);
    expect(r.ok).toBe(false);
    if (r.ok) throw new Error('expected ok:false');
    expect(r.error).toBe('data[0].label exceeds maximum length');
  });

  it('returns ok:false when a data point label contains a newline character', () => {
    const r = buildChartFrame('BAR', 'Title', 'READY', [{ label: 'Cotton\nInjected', value: 10 }]);
    expect(r.ok).toBe(false);
    if (r.ok) throw new Error('expected ok:false');
    expect(r.error).toBe('data[0].label contains invalid characters');
  });

  it('returns ok:false when a data point label contains a carriage return', () => {
    const r = buildChartFrame('BAR', 'Title', 'READY', [{ label: 'Cotton\rInjected', value: 10 }]);
    expect(r.ok).toBe(false);
    if (r.ok) throw new Error('expected ok:false');
    expect(r.error).toBe('data[0].label contains invalid characters');
  });

  it('returns ok:false when data is not an array', () => {
    const r = buildChartFrame('BAR', 'Title', 'READY', { label: 'A', value: 1 });
    expect(r.ok).toBe(false);
    if (r.ok) throw new Error('expected ok:false');
    expect(r.error).toBe('data must be an array');
  });
});

// 5. REAL-WORLD SCENARIO TESTS
describe('buildChartFrame — real-world scenarios', () => {
  it('scenario: manager opens chart screen while data is loading', () => {
    // SCENARIO: A manager navigates to the fabric stock chart while the
    //           API call is in flight.
    // SYSTEM:   buildChartFrame returns ok:true with isSampleData:true and
    //           LOADING state, using synthetic numbers.
    // PROVES:   The UI always has data to display — no blank chart on load.
    // WITHOUT:  Without this test, LOADING could return empty data causing
    //           a blank chart that looks broken to the manager.
    const r = buildChartFrame('BAR', 'Fabric Stock by Category', 'LOADING', null);
    expect(r.ok).toBe(true);
    if (!r.ok) throw new Error('expected ok:true');
    expect(r.frame.isSampleData).toBe(true);
    expect(r.frame.state).toBe('LOADING');
    expect(r.frame.data.length).toBeGreaterThan(0);
  });

  it('scenario: manager views chart when device is offline', () => {
    // SCENARIO: A manager opens the sales trend chart with no internet.
    // SYSTEM:   buildChartFrame returns ok:true with OFFLINE state and
    //           sample data so the chart frame is still visible.
    // PROVES:   The app never shows a broken chart when offline —
    //           sample data fills the frame with a clear OFFLINE label.
    // WITHOUT:  Without this test, OFFLINE could pass null data and crash
    //           the chart renderer.
    const r = buildChartFrame('LINE', 'Monthly Sales Trend', 'OFFLINE', null);
    expect(r.ok).toBe(true);
    if (!r.ok) throw new Error('expected ok:true');
    expect(r.frame.isSampleData).toBe(true);
    expect(r.frame.state).toBe('OFFLINE');
  });

  it('scenario: manager views chart with real loaded data', () => {
    // SCENARIO: The API returns real fabric stock data for the bar chart.
    // SYSTEM:   buildChartFrame returns ok:true with isSampleData:false
    //           and the real data points.
    // PROVES:   Real data is never replaced with sample data once loaded.
    // WITHOUT:  Without this test, real data could be silently replaced
    //           with synthetic numbers.
    const realData = [
      { label: 'Cotton', value: 850 },
      { label: 'Polyester', value: 620 },
      { label: 'Silk', value: 290 },
    ];
    const r = buildChartFrame('BAR', 'Live Fabric Stock', 'READY', realData);
    expect(r.ok).toBe(true);
    if (!r.ok) throw new Error('expected ok:true');
    expect(r.frame.isSampleData).toBe(false);
    expect(r.frame.data).toEqual(realData);
  });

  it('scenario: developer passes Infinity from a miscalculated metric', () => {
    // SCENARIO: A data transformation bug produces Infinity for a sales value.
    // SYSTEM:   buildChartFrame returns ok:false — Infinity is not a finite number.
    // PROVES:   Invalid metric values never reach the chart renderer and
    //           cause visual corruption.
    // WITHOUT:  Without this test, Infinity could silently render as a bar
    //           that extends off screen.
    const r = buildChartFrame('BAR', 'Revenue', 'READY', [{ label: 'Q1', value: Infinity }]);
    expect(r.ok).toBe(false);
    if (r.ok) throw new Error('expected ok:false');
    expect(r.error).toBe('data[0].value must be a finite number');
  });
});

// 6. NFR TESTS
describe('chartFrame — NFR: source file safety', () => {
  const sourceFile = path.resolve(__dirname, '../src/charts/chartFrame.ts');
  let source: string;

  beforeAll(() => {
    source = fs.readFileSync(sourceFile, 'utf8');
  });

  const FORBIDDEN = [
    { name: 'fetch(', pattern: /\bfetch\s*\(/ },
    { name: 'axios', pattern: /\baxios\b/ },
    { name: 'AsyncStorage', pattern: /\bAsyncStorage\b/ },
    { name: 'expo-secure-store', pattern: /expo-secure-store/ },
  ];

  for (const { name, pattern } of FORBIDDEN) {
    it(`source does not call "${name}"`, () => {
      expect(source).not.toMatch(pattern);
    });
  }

  it('SAMPLE_DATA_LABEL constant is defined', () => {
    expect(SAMPLE_DATA_LABEL).toBe('Sample data');
  });

  it('source exports documented public API', () => {
    expect(source).toMatch(/export type ChartType/);
    expect(source).toMatch(/export interface ChartFrame/);
    expect(source).toMatch(/export function buildChartFrame/);
    expect(source).toMatch(/export const MAX_DATA_POINTS/);
    expect(source).toMatch(/export const SAMPLE_DATA_LABEL/);
  });
});
