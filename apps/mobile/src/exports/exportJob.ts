/**
 * K2 — Export job states and poll schedule (MOB-C1)
 *
 * Pure function: no network calls, no storage, no OS APIs, no React.
 * Models every state an export job can be in and the delay before
 * the next status poll.
 *
 * Returns a discriminated union:
 *   { ok: true;  job: ExportJobStatus }
 *   { ok: false; error: string }
 *
 * All bad inputs return ok:false — this function never throws.
 */

// ---------------------------------------------------------------------------
// State type
// ---------------------------------------------------------------------------

/**
 * Every state an export job can be in.
 * States are one-directional: a job moves forward only.
 * It cannot go from DONE back to RUNNING, or from FAILED back to QUEUED.
 *
 * SHORTCUT: state names not yet confirmed by owner (pending D-decision).
 */
export type ExportJobState =
  | 'QUEUED' // Job accepted, waiting for a worker
  | 'RUNNING' // Worker is processing the report
  | 'DONE' // File is ready for download
  | 'FAILED' // Job failed — user should retry
  | 'CANCELLED' // Owner or system cancelled the job
  | 'UNKNOWN'; // Server returned a state this client does not recognise

// ---------------------------------------------------------------------------
// Job status type
// ---------------------------------------------------------------------------

export interface ExportJobStatus {
  /** The job's unique identifier. */
  jobId: string;
  /** The current state of the job. */
  state: ExportJobState;
  /** Milliseconds to wait before the next status poll. */
  pollDelayMs: number;
  /**
   * True when the job has reached a terminal state and polling should stop.
   * Terminal states: DONE, FAILED, CANCELLED.
   */
  isTerminal: boolean;
  /**
   * Download URL for the exported file. Only present when state is DONE.
   * Null for all other states.
   */
  downloadUrl: string | null;
}

// ---------------------------------------------------------------------------
// Result type
// ---------------------------------------------------------------------------

export type ExportJobResult = { ok: true; job: ExportJobStatus } | { ok: false; error: string };

// ---------------------------------------------------------------------------
// Named constants
// SHORTCUT: poll delays not yet confirmed by owner. Update when confirmed.
// ---------------------------------------------------------------------------

/** Poll delay when job is freshly queued (ms). */
export const POLL_DELAY_QUEUED_MS = 2_000;

/** Poll delay while job is actively running (ms). */
export const POLL_DELAY_RUNNING_MS = 3_000;

/**
 * Poll delay when job is in an unknown state (ms).
 * Longer than normal to avoid hammering the server on unexpected responses.
 */
export const POLL_DELAY_UNKNOWN_MS = 10_000;

/** Maximum allowed length for a jobId string (UTF-16 units). */
export const MAX_JOB_ID_LENGTH = 128;

/** Maximum allowed length for a downloadUrl string (UTF-16 units). */
export const MAX_DOWNLOAD_URL_LENGTH = 2048;

// ---------------------------------------------------------------------------
// Main function
// ---------------------------------------------------------------------------

/**
 * Builds an ExportJobStatus from the raw job ID, state string, and optional
 * download URL received from the API response.
 *
 * @param jobId       The job's unique identifier from the server.
 * @param rawState    The state string from the server response.
 * @param downloadUrl The download URL, present only when state is DONE.
 * @returns           ExportJobResult — check ok before reading job.
 *
 * Note: any state string the server returns that is not in ExportJobState
 * is normalised to 'UNKNOWN' rather than rejected, so the UI can show
 * a recoverable error instead of crashing.
 */
export function buildExportJobStatus(
  jobId: unknown,
  rawState: unknown,
  downloadUrl: unknown,
): ExportJobResult {
  // --- Validate jobId ---
  if (jobId === null || jobId === undefined) {
    return { ok: false, error: 'jobId is required' };
  }
  if (typeof jobId !== 'string') {
    return { ok: false, error: 'jobId must be a string' };
  }
  if (jobId.trim() === '') {
    return { ok: false, error: 'jobId is required' };
  }
  if (jobId.length > MAX_JOB_ID_LENGTH) {
    return { ok: false, error: 'jobId exceeds maximum length' };
  }

  // --- Validate rawState ---
  if (rawState === null || rawState === undefined) {
    return { ok: false, error: 'state is required' };
  }
  if (typeof rawState !== 'string') {
    return { ok: false, error: 'state must be a string' };
  }
  if (rawState.trim() === '') {
    return { ok: false, error: 'state is required' };
  }

  // --- Validate downloadUrl ---
  if (downloadUrl !== null && downloadUrl !== undefined) {
    if (typeof downloadUrl !== 'string') {
      return { ok: false, error: 'downloadUrl must be a string or null' };
    }
    if (downloadUrl.trim() !== '') {
      // Reject non-https schemes
      if (!downloadUrl.startsWith('https://')) {
        return { ok: false, error: 'downloadUrl must use https' };
      }
      // Reject control characters (\r, \n, etc.) — same guard as K1
      if (/[\u0000-\u001F\u007F-\u009F]/.test(downloadUrl)) {
        return { ok: false, error: 'downloadUrl contains invalid characters' };
      }
      // Reject triple-slash and no-host URLs using the same approach as K1
      const afterScheme = downloadUrl.slice('https://'.length);
      if (afterScheme.startsWith('/')) {
        return { ok: false, error: 'downloadUrl must have a valid host' };
      }
      try {
        const parsed = new URL(downloadUrl);
        if (parsed.hostname.trim() === '') {
          return { ok: false, error: 'downloadUrl must have a valid host' };
        }
      } catch {
        return { ok: false, error: 'downloadUrl must have a valid host' };
      }
    }
    if (downloadUrl.length > MAX_DOWNLOAD_URL_LENGTH) {
      return { ok: false, error: 'downloadUrl exceeds maximum length' };
    }
  }

  // --- Normalise state ---
  const knownStates: ExportJobState[] = [
    'QUEUED',
    'RUNNING',
    'DONE',
    'FAILED',
    'CANCELLED',
    'UNKNOWN',
  ];
  const state: ExportJobState = knownStates.includes(rawState as ExportJobState)
    ? (rawState as ExportJobState)
    : 'UNKNOWN';

  // --- Determine terminal status ---
  const isTerminal = state === 'DONE' || state === 'FAILED' || state === 'CANCELLED';

  // --- Determine poll delay ---
  let pollDelayMs: number;
  switch (state) {
    case 'QUEUED':
      pollDelayMs = POLL_DELAY_QUEUED_MS;
      break;
    case 'RUNNING':
      pollDelayMs = POLL_DELAY_RUNNING_MS;
      break;
    case 'DONE':
    case 'FAILED':
    case 'CANCELLED':
      pollDelayMs = 0; // Terminal — no further polling
      break;
    case 'UNKNOWN':
    default:
      pollDelayMs = POLL_DELAY_UNKNOWN_MS;
      break;
  }

  // --- Determine downloadUrl ---
  // Only DONE state may have a downloadUrl.
  // All other states get null regardless of what was passed.
  const resolvedDownloadUrl: string | null =
    state === 'DONE' && typeof downloadUrl === 'string' && downloadUrl.trim() !== ''
      ? downloadUrl
      : null;

  return {
    ok: true,
    job: {
      jobId,
      state,
      pollDelayMs,
      isTerminal,
      downloadUrl: resolvedDownloadUrl,
    },
  };
}
