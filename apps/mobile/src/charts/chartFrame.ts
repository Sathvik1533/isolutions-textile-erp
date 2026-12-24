/**
 * K6 — Chart frame with sample data (MOB-F1)
 *
 * Pure function: no network, no storage, no React.
 * Builds a chart data frame from raw API data or returns
 * a sample data frame when no real data is available.
 * All numbers labelled "Sample data" are synthetic and must
 * never be presented as real business figures.
 *
 * Returns a discriminated union:
 *   { ok: true;  frame: ChartFrame }
 *   { ok: false; error: string }
 *
 * All bad inputs return ok:false — this function never throws.
 */

// ---------------------------------------------------------------------------
// Chart types
// ---------------------------------------------------------------------------

/**
 * The five approved chart types for V1.
 * SHORTCUT: chart types not yet fully confirmed by owner.
 */
export type ChartType =
  | 'BAR' // Fabric stock comparison by category
  | 'LINE' // Sales trend over time
  | 'PIE' // Order status distribution
  | 'AREA' // Revenue over time
  | 'DONUT'; // Product mix breakdown

// ---------------------------------------------------------------------------
// Data point
// ---------------------------------------------------------------------------

export interface ChartDataPoint {
  /** Display label for the x-axis or legend. */
  label: string;
  /** Numeric value. Must be finite. */
  value: number;
}

// ---------------------------------------------------------------------------
// Chart frame
// ---------------------------------------------------------------------------

export interface ChartFrame {
  /** The chart type to render. */
  type: ChartType;
  /** The chart title shown above the visualisation. */
  title: string;
  /** Data points to plot. */
  data: ChartDataPoint[];
  /**
   * True when data is synthetic sample data, not real business figures.
   * The UI must display "Sample data" label prominently when this is true.
   */
  isSampleData: boolean;
  /** Current loading/data state of the chart. */
  state: ChartState;
}

// ---------------------------------------------------------------------------
// Chart state
// ---------------------------------------------------------------------------

export type ChartState =
  | 'LOADING' // Data is being fetched
  | 'READY' // Data is loaded and ready to display
  | 'EMPTY' // No data available for the selected period
  | 'ERROR' // Data fetch failed
  | 'OFFLINE' // Device has no network connection
  | 'STALE'; // Data is loaded but may be outdated

// ---------------------------------------------------------------------------
// Result type
// ---------------------------------------------------------------------------

export type ChartFrameResult = { ok: true; frame: ChartFrame } | { ok: false; error: string };

// ---------------------------------------------------------------------------
// Named constants
// ---------------------------------------------------------------------------

/** Maximum number of data points allowed in a single chart. */
export const MAX_DATA_POINTS = 50;

/** Maximum length of a chart title (UTF-16 units). */
export const MAX_TITLE_LENGTH = 100;

/** Maximum length of a data point label (UTF-16 units). */
export const MAX_LABEL_LENGTH = 50;

/** Label shown on the UI when chart data is synthetic. */
export const SAMPLE_DATA_LABEL = 'Sample data';

// ---------------------------------------------------------------------------
// Sample data sets per chart type
// SHORTCUT: synthetic numbers, clearly labelled, not real business data.
// ---------------------------------------------------------------------------

const SAMPLE_DATA: Record<ChartType, ChartDataPoint[]> = {
  BAR: [
    { label: 'Cotton', value: 420 },
    { label: 'Polyester', value: 310 },
    { label: 'Silk', value: 180 },
    { label: 'Wool', value: 95 },
    { label: 'Linen', value: 140 },
  ],
  LINE: [
    { label: 'Jan', value: 120 },
    { label: 'Feb', value: 145 },
    { label: 'Mar', value: 132 },
    { label: 'Apr', value: 168 },
    { label: 'May', value: 190 },
    { label: 'Jun', value: 175 },
  ],
  PIE: [
    { label: 'Completed', value: 65 },
    { label: 'In Progress', value: 20 },
    { label: 'Pending', value: 10 },
    { label: 'Cancelled', value: 5 },
  ],
  AREA: [
    { label: 'Q1', value: 48000 },
    { label: 'Q2', value: 52000 },
    { label: 'Q3', value: 61000 },
    { label: 'Q4', value: 58000 },
  ],
  DONUT: [
    { label: 'Fabric A', value: 35 },
    { label: 'Fabric B', value: 28 },
    { label: 'Fabric C', value: 22 },
    { label: 'Others', value: 15 },
  ],
};

// ---------------------------------------------------------------------------
// Main function
// ---------------------------------------------------------------------------

/**
 * Builds a ChartFrame for display.
 *
 * @param type    The chart type to render.
 * @param title   The chart title.
 * @param state   The current chart state.
 * @param data    Data points (required for READY and STALE states;
 *                pass null/undefined for other states).
 * @returns       ChartFrameResult — check ok before reading frame.
 */
export function buildChartFrame(
  type: unknown,
  title: unknown,
  state: unknown,
  data: unknown,
): ChartFrameResult {
  // --- Validate type ---
  if (type === null || type === undefined) {
    return { ok: false, error: 'chart type is required' };
  }
  if (typeof type !== 'string') {
    return { ok: false, error: 'chart type must be a string' };
  }
  const validTypes: ChartType[] = ['BAR', 'LINE', 'PIE', 'AREA', 'DONUT'];
  if (!validTypes.includes(type as ChartType)) {
    return { ok: false, error: 'unsupported chart type' };
  }

  // --- Validate title ---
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

  // --- Validate state ---
  if (state === null || state === undefined) {
    return { ok: false, error: 'state is required' };
  }
  if (typeof state !== 'string') {
    return { ok: false, error: 'state must be a string' };
  }
  const validStates: ChartState[] = ['LOADING', 'READY', 'EMPTY', 'ERROR', 'OFFLINE', 'STALE'];
  if (!validStates.includes(state as ChartState)) {
    return { ok: false, error: 'unsupported chart state' };
  }

  const chartState = state as ChartState;
  const chartType = type as ChartType;

  // --- For non-READY/STALE states: return sample data with isSampleData true ---
  if (
    chartState === 'LOADING' ||
    chartState === 'EMPTY' ||
    chartState === 'ERROR' ||
    chartState === 'OFFLINE'
  ) {
    return {
      ok: true,
      frame: {
        type: chartType,
        title: title.trim(),
        data: SAMPLE_DATA[chartType],
        isSampleData: true,
        state: chartState,
      },
    };
  }

  // --- For READY and STALE: validate and use real data ---
  if (data === null || data === undefined) {
    return { ok: false, error: 'data is required for READY and STALE states' };
  }
  if (!Array.isArray(data)) {
    return { ok: false, error: 'data must be an array' };
  }
  if (data.length === 0) {
    return { ok: false, error: 'data must not be empty for READY and STALE states' };
  }
  if (data.length > MAX_DATA_POINTS) {
    return { ok: false, error: 'data exceeds maximum number of points' };
  }

  // Validate each data point
  for (let i = 0; i < data.length; i++) {
    const point = data[i];
    if (typeof point !== 'object' || point === null) {
      return { ok: false, error: `data[${i}] must be an object` };
    }
    const p = point as Record<string, unknown>;
    if (typeof p['label'] !== 'string' || (p['label'] as string).trim() === '') {
      return { ok: false, error: `data[${i}].label must be a non-empty string` };
    }
    if ((p['label'] as string).length > MAX_LABEL_LENGTH) {
      return { ok: false, error: `data[${i}].label exceeds maximum length` };
    }
    // Reject control characters in label
    if (/[\u0000-\u001F\u007F-\u009F]/.test(p['label'] as string)) {
      return { ok: false, error: `data[${i}].label contains invalid characters` };
    }
    if (typeof p['value'] !== 'number' || !isFinite(p['value'])) {
      return { ok: false, error: `data[${i}].value must be a finite number` };
    }
  }

  return {
    ok: true,
    frame: {
      type: chartType,
      title: title.trim(),
      data: data as ChartDataPoint[],
      isSampleData: false,
      state: chartState,
    },
  };
}
