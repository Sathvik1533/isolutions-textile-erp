/**
 * K2 — Export job tests (MOB-C1)
 *
 * Tests for apps/mobile/src/exports/exportJob.ts.
 * Pure function — no network, no storage, no OS APIs.
 *
 * Test categories:
 *   1. Unit tests       — every input/output path in isolation
 *   2. Integration      — N/A: single pure module
 *   3. Automated        — deterministic, all run in CI
 *   4. Edge cases       — null, undefined, empty, wrong type, boundary,
 *                         unknown states, control chars
 *   5. Real-world       — SCENARIO/SYSTEM/PROVES/WITHOUT format
 *   6. NFR tests        — no network/storage, source-safety scan
 */

import fs from 'node:fs';
import path from 'node:path';

import {
  buildExportJobStatus,
  MAX_DOWNLOAD_URL_LENGTH,
  MAX_JOB_ID_LENGTH,
  POLL_DELAY_QUEUED_MS,
  POLL_DELAY_RUNNING_MS,
  POLL_DELAY_UNKNOWN_MS,
} from '../src/exports/exportJob';

// ---------------------------------------------------------------------------
// Fixtures
// ---------------------------------------------------------------------------

const VALID_JOB_ID = 'job_abc123';
const VALID_URL = 'https://files.isolutions.example/exports/report.xlsx';

// ---------------------------------------------------------------------------
// 1. UNIT TESTS — happy paths for all known states
// ---------------------------------------------------------------------------

describe('buildExportJobStatus — QUEUED state', () => {
  it('returns ok:true for valid jobId and QUEUED state', () => {
    const r = buildExportJobStatus(VALID_JOB_ID, 'QUEUED', null);
    expect(r.ok).toBe(true);
  });

  it('returns state QUEUED', () => {
    const r = buildExportJobStatus(VALID_JOB_ID, 'QUEUED', null);
    if (!r.ok) throw new Error('expected ok:true');
    expect(r.job.state).toBe('QUEUED');
  });

  it('returns pollDelayMs equal to POLL_DELAY_QUEUED_MS constant', () => {
    const r = buildExportJobStatus(VALID_JOB_ID, 'QUEUED', null);
    if (!r.ok) throw new Error('expected ok:true');
    expect(r.job.pollDelayMs).toBe(POLL_DELAY_QUEUED_MS);
  });

  it('returns isTerminal false for QUEUED', () => {
    const r = buildExportJobStatus(VALID_JOB_ID, 'QUEUED', null);
    if (!r.ok) throw new Error('expected ok:true');
    expect(r.job.isTerminal).toBe(false);
  });

  it('returns downloadUrl null for QUEUED', () => {
    const r = buildExportJobStatus(VALID_JOB_ID, 'QUEUED', null);
    if (!r.ok) throw new Error('expected ok:true');
    expect(r.job.downloadUrl).toBeNull();
  });
});

describe('buildExportJobStatus — RUNNING state', () => {
  it('returns state RUNNING and correct poll delay', () => {
    const r = buildExportJobStatus(VALID_JOB_ID, 'RUNNING', null);
    if (!r.ok) throw new Error('expected ok:true');
    expect(r.job.state).toBe('RUNNING');
    expect(r.job.pollDelayMs).toBe(POLL_DELAY_RUNNING_MS);
    expect(r.job.isTerminal).toBe(false);
    expect(r.job.downloadUrl).toBeNull();
  });
});

describe('buildExportJobStatus — DONE state', () => {
  it('returns isTerminal true and pollDelayMs 0 for DONE', () => {
    const r = buildExportJobStatus(VALID_JOB_ID, 'DONE', VALID_URL);
    if (!r.ok) throw new Error('expected ok:true');
    expect(r.job.state).toBe('DONE');
    expect(r.job.isTerminal).toBe(true);
    expect(r.job.pollDelayMs).toBe(0);
  });

  it('returns downloadUrl when state is DONE and url is provided', () => {
    const r = buildExportJobStatus(VALID_JOB_ID, 'DONE', VALID_URL);
    if (!r.ok) throw new Error('expected ok:true');
    expect(r.job.downloadUrl).toBe(VALID_URL);
  });

  it('returns downloadUrl null when DONE but no url passed', () => {
    const r = buildExportJobStatus(VALID_JOB_ID, 'DONE', null);
    if (!r.ok) throw new Error('expected ok:true');
    expect(r.job.downloadUrl).toBeNull();
  });
});

describe('buildExportJobStatus — FAILED state', () => {
  it('returns isTerminal true, pollDelayMs 0, downloadUrl null for FAILED', () => {
    const r = buildExportJobStatus(VALID_JOB_ID, 'FAILED', null);
    if (!r.ok) throw new Error('expected ok:true');
    expect(r.job.state).toBe('FAILED');
    expect(r.job.isTerminal).toBe(true);
    expect(r.job.pollDelayMs).toBe(0);
    expect(r.job.downloadUrl).toBeNull();
  });
});

describe('buildExportJobStatus — CANCELLED state', () => {
  it('returns isTerminal true, pollDelayMs 0, downloadUrl null for CANCELLED', () => {
    const r = buildExportJobStatus(VALID_JOB_ID, 'CANCELLED', null);
    if (!r.ok) throw new Error('expected ok:true');
    expect(r.job.state).toBe('CANCELLED');
    expect(r.job.isTerminal).toBe(true);
    expect(r.job.pollDelayMs).toBe(0);
    expect(r.job.downloadUrl).toBeNull();
  });
});

describe('buildExportJobStatus — UNKNOWN state', () => {
  it('normalises unrecognised state string to UNKNOWN', () => {
    const r = buildExportJobStatus(VALID_JOB_ID, 'PENDING_REVIEW', null);
    if (!r.ok) throw new Error('expected ok:true');
    expect(r.job.state).toBe('UNKNOWN');
  });

  it('returns POLL_DELAY_UNKNOWN_MS for UNKNOWN state', () => {
    const r = buildExportJobStatus(VALID_JOB_ID, 'PENDING_REVIEW', null);
    if (!r.ok) throw new Error('expected ok:true');
    expect(r.job.pollDelayMs).toBe(POLL_DELAY_UNKNOWN_MS);
  });

  it('returns isTerminal false for UNKNOWN', () => {
    const r = buildExportJobStatus(VALID_JOB_ID, 'PENDING_REVIEW', null);
    if (!r.ok) throw new Error('expected ok:true');
    expect(r.job.isTerminal).toBe(false);
  });

  it('returns downloadUrl null for UNKNOWN even if url is passed', () => {
    const r = buildExportJobStatus(VALID_JOB_ID, 'PENDING_REVIEW', VALID_URL);
    if (!r.ok) throw new Error('expected ok:true');
    expect(r.job.downloadUrl).toBeNull();
  });

  it('returns downloadUrl null for RUNNING even if url is passed', () => {
    // downloadUrl is only set for DONE — all other states get null.
    const r = buildExportJobStatus(VALID_JOB_ID, 'RUNNING', VALID_URL);
    if (!r.ok) throw new Error('expected ok:true');
    expect(r.job.downloadUrl).toBeNull();
  });
});

// ---------------------------------------------------------------------------
// 4. EDGE CASE TESTS — bad jobId inputs
// ---------------------------------------------------------------------------

describe('buildExportJobStatus — bad jobId', () => {
  it('returns ok:false when jobId is null', () => {
    const r = buildExportJobStatus(null, 'QUEUED', null);
    expect(r.ok).toBe(false);
    if (r.ok) throw new Error('expected ok:false');
    expect(r.error).toBe('jobId is required');
  });

  it('returns ok:false when jobId is undefined', () => {
    const r = buildExportJobStatus(undefined, 'QUEUED', null);
    expect(r.ok).toBe(false);
    if (r.ok) throw new Error('expected ok:false');
    expect(r.error).toBe('jobId is required');
  });

  it('returns ok:false when jobId is empty string', () => {
    const r = buildExportJobStatus('', 'QUEUED', null);
    expect(r.ok).toBe(false);
    if (r.ok) throw new Error('expected ok:false');
    expect(r.error).toBe('jobId is required');
  });

  it('returns ok:false when jobId is only whitespace', () => {
    const r = buildExportJobStatus('   ', 'QUEUED', null);
    expect(r.ok).toBe(false);
    if (r.ok) throw new Error('expected ok:false');
    expect(r.error).toBe('jobId is required');
  });

  it('returns ok:false when jobId is a number', () => {
    const r = buildExportJobStatus(123, 'QUEUED', null);
    expect(r.ok).toBe(false);
    if (r.ok) throw new Error('expected ok:false');
    expect(r.error).toBe('jobId must be a string');
  });

  it('returns ok:false when jobId is an object', () => {
    const r = buildExportJobStatus({ id: 'x' }, 'QUEUED', null);
    expect(r.ok).toBe(false);
    if (r.ok) throw new Error('expected ok:false');
    expect(r.error).toBe('jobId must be a string');
  });

  it('returns ok:false when jobId exceeds MAX_JOB_ID_LENGTH', () => {
    const r = buildExportJobStatus('a'.repeat(MAX_JOB_ID_LENGTH + 1), 'QUEUED', null);
    expect(r.ok).toBe(false);
    if (r.ok) throw new Error('expected ok:false');
    expect(r.error).toBe('jobId exceeds maximum length');
  });

  it('accepts jobId of exactly MAX_JOB_ID_LENGTH', () => {
    const r = buildExportJobStatus('a'.repeat(MAX_JOB_ID_LENGTH), 'QUEUED', null);
    expect(r.ok).toBe(true);
  });
});

// ---------------------------------------------------------------------------
// 4. EDGE CASE TESTS — bad state inputs
// ---------------------------------------------------------------------------

describe('buildExportJobStatus — bad state inputs', () => {
  it('returns ok:false when state is null', () => {
    const r = buildExportJobStatus(VALID_JOB_ID, null, null);
    expect(r.ok).toBe(false);
    if (r.ok) throw new Error('expected ok:false');
    expect(r.error).toBe('state is required');
  });

  it('returns ok:false when state is undefined', () => {
    const r = buildExportJobStatus(VALID_JOB_ID, undefined, null);
    expect(r.ok).toBe(false);
    if (r.ok) throw new Error('expected ok:false');
    expect(r.error).toBe('state is required');
  });

  it('returns ok:false when state is empty string', () => {
    const r = buildExportJobStatus(VALID_JOB_ID, '', null);
    expect(r.ok).toBe(false);
    if (r.ok) throw new Error('expected ok:false');
    expect(r.error).toBe('state is required');
  });

  it('returns ok:false when state is a number', () => {
    const r = buildExportJobStatus(VALID_JOB_ID, 1, null);
    expect(r.ok).toBe(false);
    if (r.ok) throw new Error('expected ok:false');
    expect(r.error).toBe('state must be a string');
  });

  it('normalises lowercase known state to UNKNOWN', () => {
    // States are case-sensitive — "queued" is not "QUEUED"
    const r = buildExportJobStatus(VALID_JOB_ID, 'queued', null);
    if (!r.ok) throw new Error('expected ok:true');
    expect(r.job.state).toBe('UNKNOWN');
  });

  it('normalises completely unknown state string to UNKNOWN', () => {
    const r = buildExportJobStatus(VALID_JOB_ID, 'SOME_FUTURE_STATE', null);
    if (!r.ok) throw new Error('expected ok:true');
    expect(r.job.state).toBe('UNKNOWN');
  });

  it('normalises empty-ish state to error not UNKNOWN', () => {
    const r = buildExportJobStatus(VALID_JOB_ID, '   ', null);
    expect(r.ok).toBe(false);
    if (r.ok) throw new Error('expected ok:false');
    expect(r.error).toBe('state is required');
  });
});

// ---------------------------------------------------------------------------
// 4. EDGE CASE TESTS — bad downloadUrl inputs
// ---------------------------------------------------------------------------

describe('buildExportJobStatus — bad downloadUrl', () => {
  it('returns ok:false when downloadUrl is a number', () => {
    const r = buildExportJobStatus(VALID_JOB_ID, 'DONE', 123);
    expect(r.ok).toBe(false);
    if (r.ok) throw new Error('expected ok:false');
    expect(r.error).toBe('downloadUrl must be a string or null');
  });

  it('returns ok:false when downloadUrl uses http://', () => {
    const r = buildExportJobStatus(VALID_JOB_ID, 'DONE', 'http://files.example.com/report.xlsx');
    expect(r.ok).toBe(false);
    if (r.ok) throw new Error('expected ok:false');
    expect(r.error).toBe('downloadUrl must use https');
  });

  it('returns ok:false when downloadUrl is https:// with no host', () => {
    const r = buildExportJobStatus(VALID_JOB_ID, 'DONE', 'https://');
    expect(r.ok).toBe(false);
    if (r.ok) throw new Error('expected ok:false');
    expect(r.error).toBe('downloadUrl must have a valid host');
  });

  it('returns ok:false when downloadUrl is https:///evil.example/path — triple slash', () => {
    const r = buildExportJobStatus(VALID_JOB_ID, 'DONE', 'https:///evil.example/path');
    expect(r.ok).toBe(false);
    if (r.ok) throw new Error('expected ok:false');
    expect(r.error).toBe('downloadUrl must have a valid host');
  });

  it('returns ok:false when downloadUrl contains a newline character', () => {
    const r = buildExportJobStatus(VALID_JOB_ID, 'DONE', 'https://files.example.com/\nInjected');
    expect(r.ok).toBe(false);
    if (r.ok) throw new Error('expected ok:false');
    expect(r.error).toBe('downloadUrl contains invalid characters');
  });

  it('returns ok:false when downloadUrl contains a carriage return', () => {
    const r = buildExportJobStatus(VALID_JOB_ID, 'DONE', 'https://files.example.com/\rInjected');
    expect(r.ok).toBe(false);
    if (r.ok) throw new Error('expected ok:false');
    expect(r.error).toBe('downloadUrl contains invalid characters');
  });

  it('returns ok:false when downloadUrl exceeds MAX_DOWNLOAD_URL_LENGTH', () => {
    const longUrl = 'https://files.example.com/' + 'a'.repeat(MAX_DOWNLOAD_URL_LENGTH);
    const r = buildExportJobStatus(VALID_JOB_ID, 'DONE', longUrl);
    expect(r.ok).toBe(false);
    if (r.ok) throw new Error('expected ok:false');
    expect(r.error).toBe('downloadUrl exceeds maximum length');
  });

  it('accepts downloadUrl of exactly MAX_DOWNLOAD_URL_LENGTH', () => {
    const prefix = 'https://files.example.com/';
    const url = prefix + 'a'.repeat(MAX_DOWNLOAD_URL_LENGTH - prefix.length);
    expect(url.length).toBe(MAX_DOWNLOAD_URL_LENGTH);
    const r = buildExportJobStatus(VALID_JOB_ID, 'DONE', url);
    expect(r.ok).toBe(true);
  });

  it('accepts null downloadUrl for any state', () => {
    for (const state of ['QUEUED', 'RUNNING', 'DONE', 'FAILED', 'CANCELLED']) {
      const r = buildExportJobStatus(VALID_JOB_ID, state, null);
      expect(r.ok).toBe(true);
    }
  });

  it('accepts undefined downloadUrl — treats same as null', () => {
    const r = buildExportJobStatus(VALID_JOB_ID, 'QUEUED', undefined);
    expect(r.ok).toBe(true);
  });
});

// ---------------------------------------------------------------------------
// 5. REAL-WORLD SCENARIO TESTS
// ---------------------------------------------------------------------------

describe('buildExportJobStatus — real-world scenarios', () => {
  it('scenario: manager requests Excel export — job enters queue', () => {
    // SCENARIO: A fabric warehouse manager taps "Export to Excel" on the
    //           monthly stock report. The backend accepts the job and returns
    //           state "QUEUED".
    // SYSTEM:   buildExportJobStatus returns isTerminal:false and
    //           pollDelayMs equal to POLL_DELAY_QUEUED_MS.
    // PROVES:   The app knows to poll again after the queued delay —
    //           it does not stop polling or show "done" too early.
    // WITHOUT:  Without this test, QUEUED could be treated as terminal and
    //           the manager would see the export stuck forever with no retry.
    const r = buildExportJobStatus('job_stock_june', 'QUEUED', null);
    expect(r.ok).toBe(true);
    if (!r.ok) throw new Error('expected ok:true');
    expect(r.job.isTerminal).toBe(false);
    expect(r.job.pollDelayMs).toBe(POLL_DELAY_QUEUED_MS);
    expect(r.job.downloadUrl).toBeNull();
  });

  it('scenario: export completes — file is ready to download', () => {
    // SCENARIO: The backend finishes generating the Excel file and returns
    //           state "DONE" with a download URL.
    // SYSTEM:   buildExportJobStatus returns isTerminal:true, pollDelayMs:0,
    //           and the download URL.
    // PROVES:   The app stops polling and shows the download link immediately.
    // WITHOUT:  Without this test, the app could keep polling after DONE,
    //           burning battery and confusing the manager.
    const url = 'https://files.isolutions.example/exports/stock-june.xlsx';
    const r = buildExportJobStatus('job_stock_june', 'DONE', url);
    expect(r.ok).toBe(true);
    if (!r.ok) throw new Error('expected ok:true');
    expect(r.job.isTerminal).toBe(true);
    expect(r.job.pollDelayMs).toBe(0);
    expect(r.job.downloadUrl).toBe(url);
  });

  it('scenario: export fails — manager sees failure, not a blank screen', () => {
    // SCENARIO: The backend reports "FAILED" because the report query timed out.
    // SYSTEM:   buildExportJobStatus returns isTerminal:true, pollDelayMs:0,
    //           downloadUrl:null.
    // PROVES:   The app stops polling on failure and can show a retry button
    //           instead of an infinite spinner.
    // WITHOUT:  Without this test, FAILED might be treated as non-terminal
    //           and the app would keep polling a job that will never complete.
    const r = buildExportJobStatus('job_stock_june', 'FAILED', null);
    expect(r.ok).toBe(true);
    if (!r.ok) throw new Error('expected ok:true');
    expect(r.job.isTerminal).toBe(true);
    expect(r.job.pollDelayMs).toBe(0);
    expect(r.job.downloadUrl).toBeNull();
  });

  it('scenario: backend returns new state not known to this app version', () => {
    // SCENARIO: A new backend version adds a "COMPRESSING" state between
    //           RUNNING and DONE. The old mobile app does not know this state.
    // SYSTEM:   buildExportJobStatus normalises "COMPRESSING" to UNKNOWN,
    //           returns isTerminal:false, and uses POLL_DELAY_UNKNOWN_MS.
    // PROVES:   The app degrades gracefully — it keeps polling slowly instead
    //           of crashing or showing a blank screen.
    // WITHOUT:  Without this test, an unknown state could cause a crash or
    //           be treated as terminal, leaving the manager stuck.
    const r = buildExportJobStatus('job_annual', 'COMPRESSING', null);
    expect(r.ok).toBe(true);
    if (!r.ok) throw new Error('expected ok:true');
    expect(r.job.state).toBe('UNKNOWN');
    expect(r.job.isTerminal).toBe(false);
    expect(r.job.pollDelayMs).toBe(POLL_DELAY_UNKNOWN_MS);
  });

  it('scenario: DONE state with URL passed but non-DONE state should not expose URL', () => {
    // SCENARIO: Due to a bug, the API returns a downloadUrl alongside a
    //           RUNNING state. The mobile app must not show the URL prematurely.
    // SYSTEM:   buildExportJobStatus returns downloadUrl:null for RUNNING
    //           regardless of what downloadUrl was passed.
    // PROVES:   The download link is only exposed when state is DONE —
    //           never prematurely during processing.
    // WITHOUT:  Without this test, a buggy API response could cause the app
    //           to show a download link before the file is ready.
    const r = buildExportJobStatus('job_annual', 'RUNNING', VALID_URL);
    expect(r.ok).toBe(true);
    if (!r.ok) throw new Error('expected ok:true');
    expect(r.job.downloadUrl).toBeNull();
  });
});

// ---------------------------------------------------------------------------
// 6. NFR TESTS — source file safety (structural)
// ---------------------------------------------------------------------------

describe('exportJob — NFR: source file safety (structural, not behavioural)', () => {
  const sourceFile = path.resolve(__dirname, '../src/exports/exportJob.ts');
  let source: string;

  beforeAll(() => {
    source = fs.readFileSync(sourceFile, 'utf8');
  });

  const FORBIDDEN = [
    { name: 'fetch(', pattern: /\bfetch\s*\(/ },
    { name: 'axios', pattern: /\baxios\b/ },
    { name: 'XMLHttpRequest', pattern: /\bXMLHttpRequest\b/ },
    { name: 'AsyncStorage', pattern: /\bAsyncStorage\b/ },
    { name: 'expo-secure-store', pattern: /expo-secure-store/ },
    { name: 'expo-sharing', pattern: /expo-sharing/ },
    { name: 'expo-linking', pattern: /expo-linking/ },
    { name: 'setTimeout', pattern: /\bsetTimeout\b/ },
    { name: 'setInterval', pattern: /\bsetInterval\b/ },
  ];

  for (const { name, pattern } of FORBIDDEN) {
    it(`source does not import or call "${name}"`, () => {
      expect(source).not.toMatch(pattern);
    });
  }

  it('source exports exactly the documented public API', () => {
    expect(source).toMatch(/export type ExportJobState/);
    expect(source).toMatch(/export interface ExportJobStatus/);
    expect(source).toMatch(/export type ExportJobResult/);
    expect(source).toMatch(/export function buildExportJobStatus/);
    expect(source).toMatch(/export const POLL_DELAY_QUEUED_MS/);
    expect(source).toMatch(/export const POLL_DELAY_RUNNING_MS/);
    expect(source).toMatch(/export const POLL_DELAY_UNKNOWN_MS/);
    expect(source).toMatch(/export const MAX_JOB_ID_LENGTH/);
  });
});
