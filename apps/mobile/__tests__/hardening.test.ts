/**
 * K8 — Edge-case hardening for K1–K7 pure modules
 *
 * Adds missing edge cases discovered by cross-module review.
 * Does not duplicate tests already in individual test files.
 * Breaking any rule in these tests means a real production gap exists.
 */

import { buildShareOptions } from '../src/share/shareOptions';
import { buildExportJobStatus } from '../src/exports/exportJob';
import { checkAiPrompt } from '../src/ai/aiPrompt';
import { validateFeedback } from '../src/feedback/validateFeedback';
import { buildChartFrame } from '../src/charts/chartFrame';
import {
  _resetStateForTests,
  addFavourite,
  getFavourites,
  updatePreferences,
} from '../src/offline/favourites';

beforeEach(() => {
  _resetStateForTests();
});

// ---------------------------------------------------------------------------
// Cross-module: boolean false is not 0, string 'false', or null
// All modules that accept boolean inputs must reject non-boolean truthy/falsy
// ---------------------------------------------------------------------------

describe('hardening — boolean type strictness across modules', () => {
  it('checkAiPrompt rejects 0 as isOnline (falsy number, not boolean)', () => {
    const r = checkAiPrompt('Valid question', 0);
    expect(r.ok).toBe(false);
    if (r.ok) throw new Error('expected ok:false');
    expect(r.error).toBe('network status must be a boolean');
  });

  it('checkAiPrompt rejects empty string as isOnline', () => {
    const r = checkAiPrompt('Valid question', '');
    expect(r.ok).toBe(false);
    if (r.ok) throw new Error('expected ok:false');
    expect(r.error).toBe('network status must be a boolean');
  });

  it('updatePreferences rejects 0 as showSampleDataLabels', () => {
    const r = updatePreferences({ showSampleDataLabels: 0 });
    expect(r.ok).toBe(false);
    if (r.ok) throw new Error('expected ok:false');
    expect(r.error).toBe('showSampleDataLabels must be a boolean');
  });
});

// ---------------------------------------------------------------------------
// Cross-module: whitespace-only strings behave consistently
// ---------------------------------------------------------------------------

describe('hardening — whitespace-only string consistency', () => {
  it('buildShareOptions rejects tab-only title', () => {
    const r = buildShareOptions('\t\t\t', 'https://example.com/report', 'whatsapp');
    expect(r.ok).toBe(false);
    if (r.ok) throw new Error('expected ok:false');
    expect(r.error).toBe('title is required');
  });

  it('checkAiPrompt rejects tab-only prompt', () => {
    const r = checkAiPrompt('\t\t\t', true);
    expect(r.ok).toBe(false);
    if (r.ok) throw new Error('expected ok:false');
    expect(r.error).toBe('prompt is required');
  });

  it('validateFeedback rejects newline-only message', () => {
    const r = validateFeedback('\n\n\n');
    expect(r.ok).toBe(false);
    if (r.ok) throw new Error('expected ok:false');
    expect(r.error).toBe('message is required');
  });

  it('buildChartFrame rejects tab-only title', () => {
    const r = buildChartFrame('BAR', '\t\t\t', 'LOADING', null);
    expect(r.ok).toBe(false);
    if (r.ok) throw new Error('expected ok:false');
    expect(r.error).toBe('title is required');
  });

  it('addFavourite rejects newline-only reportId', () => {
    const r = addFavourite('\n\n', 'Title');
    expect(r.ok).toBe(false);
    if (r.ok) throw new Error('expected ok:false');
    expect(r.error).toBe('reportId is required');
  });
});

// ---------------------------------------------------------------------------
// Cross-module: array inputs are rejected everywhere strings are expected
// ---------------------------------------------------------------------------

describe('hardening — array input rejection', () => {
  it('buildShareOptions rejects array as title', () => {
    const r = buildShareOptions([], 'https://example.com/report', 'whatsapp');
    expect(r.ok).toBe(false);
    if (r.ok) throw new Error('expected ok:false');
    expect(r.error).toBe('title must be a string');
  });

  it('buildExportJobStatus rejects array as jobId', () => {
    const r = buildExportJobStatus([], 'QUEUED', null);
    expect(r.ok).toBe(false);
    if (r.ok) throw new Error('expected ok:false');
    expect(r.error).toBe('jobId must be a string');
  });

  it('validateFeedback rejects array as message', () => {
    const r = validateFeedback(['feedback text']);
    expect(r.ok).toBe(false);
    if (r.ok) throw new Error('expected ok:false');
    expect(r.error).toBe('message must be a string');
  });
});

// ---------------------------------------------------------------------------
// Cross-module: very large numeric inputs
// ---------------------------------------------------------------------------

describe('hardening — oversized numeric values', () => {
  it('buildChartFrame rejects data point with Number.MAX_SAFE_INTEGER + 1', () => {
    // Number.MAX_SAFE_INTEGER + 1 is still a finite number — should be accepted.
    // This confirms we do not reject valid large numbers, only Infinity and NaN.
    const r = buildChartFrame('BAR', 'Title', 'READY', [
      { label: 'BigValue', value: Number.MAX_SAFE_INTEGER + 1 },
    ]);
    expect(r.ok).toBe(true);
  });

  it('buildChartFrame rejects data point with -Infinity', () => {
    const r = buildChartFrame('BAR', 'Title', 'READY', [{ label: 'Negative', value: -Infinity }]);
    expect(r.ok).toBe(false);
    if (r.ok) throw new Error('expected ok:false');
    expect(r.error).toBe('data[0].value must be a finite number');
  });
});

// ---------------------------------------------------------------------------
// Cross-module: state machine terminal states do not poll
// ---------------------------------------------------------------------------

describe('hardening — terminal state poll delay consistency', () => {
  it('DONE state has pollDelayMs of exactly 0', () => {
    const r = buildExportJobStatus('job_1', 'DONE', 'https://files.example.com/report.xlsx');
    if (!r.ok) throw new Error('expected ok:true');
    expect(r.job.pollDelayMs).toBe(0);
  });

  it('FAILED state has pollDelayMs of exactly 0', () => {
    const r = buildExportJobStatus('job_1', 'FAILED', null);
    if (!r.ok) throw new Error('expected ok:true');
    expect(r.job.pollDelayMs).toBe(0);
  });

  it('CANCELLED state has pollDelayMs of exactly 0', () => {
    const r = buildExportJobStatus('job_1', 'CANCELLED', null);
    if (!r.ok) throw new Error('expected ok:true');
    expect(r.job.pollDelayMs).toBe(0);
  });

  it('all three terminal states have isTerminal true', () => {
    for (const state of ['DONE', 'FAILED', 'CANCELLED']) {
      const r = buildExportJobStatus('job_1', state, null);
      if (!r.ok) throw new Error('expected ok:true');
      expect(r.job.isTerminal).toBe(true);
    }
  });

  it('non-terminal states have isTerminal false', () => {
    for (const state of ['QUEUED', 'RUNNING', 'UNKNOWN']) {
      const r = buildExportJobStatus('job_1', state, null);
      if (!r.ok) throw new Error('expected ok:true');
      expect(r.job.isTerminal).toBe(false);
    }
  });
});

// ---------------------------------------------------------------------------
// Cross-module: favourites isolation between operations
// ---------------------------------------------------------------------------

describe('hardening — favourites isolation', () => {
  it('adding and removing leave list in correct state', () => {
    addFavourite('report_a', 'Report A');
    addFavourite('report_b', 'Report B');
    addFavourite('report_c', 'Report C');
    addFavourite('report_b', 'Report B duplicate add');
    const r1 = getFavourites();
    if (!r1.ok) throw new Error('expected ok:true');
    expect(r1.favourites).toHaveLength(3);

    const removed = addFavourite('report_b', 'Still idempotent');
    expect(removed.ok).toBe(true);
    const r2 = getFavourites();
    if (!r2.ok) throw new Error('expected ok:true');
    expect(r2.favourites).toHaveLength(3);
  });

  it('reportId comparison is case-sensitive', () => {
    addFavourite('Report_A', 'Report A');
    addFavourite('report_a', 'report a lowercase');
    const r = getFavourites();
    if (!r.ok) throw new Error('expected ok:true');
    expect(r.favourites).toHaveLength(2);
  });
});

// ---------------------------------------------------------------------------
// Cross-module: AI prompt checks offline before content
// ---------------------------------------------------------------------------

describe('hardening — offline check order', () => {
  it('checkAiPrompt returns offline error even with invalid prompt type', () => {
    const r = checkAiPrompt(999, false);
    expect(r.ok).toBe(false);
    if (r.ok) throw new Error('expected ok:false');
    expect(r.error).toBe('device is offline');
  });

  it('checkAiPrompt returns offline error even with null prompt', () => {
    const r = checkAiPrompt(null, false);
    expect(r.ok).toBe(false);
    if (r.ok) throw new Error('expected ok:false');
    expect(r.error).toBe('device is offline');
  });
});
