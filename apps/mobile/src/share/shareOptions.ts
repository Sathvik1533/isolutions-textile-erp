/**
 * K1 — Share options logic (MOB-A3)
 *
 * Pure function: no network calls, no storage, no OS APIs, no React.
 * Builds the text payload for a WhatsApp or email share action.
 * The caller (K5 share panel) is responsible for passing the URL only after
 * confirming it contains no auth tokens or personal identifiers.
 *
 * Returns a discriminated union:
 *   { ok: true;  payload: SharePayload }
 *   { ok: false; error: string }
 *
 * All bad inputs return ok:false — this function never throws.
 */

// ---------------------------------------------------------------------------
// Channel type
// ---------------------------------------------------------------------------

/** The share channels supported in V1. Extend only after owner approval. */
export type ShareChannel = 'whatsapp' | 'email';

// ---------------------------------------------------------------------------
// Payload type
// ---------------------------------------------------------------------------

export interface SharePayload {
  /** The full text to pass to the OS share sheet or a deep-link. */
  message: string;
  /**
   * The subject line for email. Empty string for channels that do not use
   * a subject (e.g. whatsapp).
   */
  subject: string;
}

// ---------------------------------------------------------------------------
// Result type
// ---------------------------------------------------------------------------

export type ShareOptionsResult =
  | { ok: true; payload: SharePayload }
  | { ok: false; error: string };

// ---------------------------------------------------------------------------
// Named constants
// SHORTCUT: MAX_TITLE_LENGTH and MAX_URL_LENGTH are provisional limits.
// They are not yet approved by the owner (pending D-decision).
// Update when the owner confirms the real limits.
// ---------------------------------------------------------------------------

/** Maximum number of characters allowed in a report title. */
export const MAX_TITLE_LENGTH = 256;

/** Maximum number of characters allowed in a report URL. */
export const MAX_URL_LENGTH = 2048;

/** Prefix for the email subject line. */
export const EMAIL_SUBJECT_PREFIX = 'Report: ';

/** Separator between the title and URL in the message body. */
const MESSAGE_SEPARATOR = '\n';

// ---------------------------------------------------------------------------
// Main function
// ---------------------------------------------------------------------------

/**
 * Builds a share payload (message + subject) for the given report and channel.
 *
 * @param title   The report title. Must be a non-empty string, ≤ MAX_TITLE_LENGTH chars.
 * @param url     The report URL. Must start with https://, ≤ MAX_URL_LENGTH chars.
 * @param channel The share channel: 'whatsapp' or 'email'.
 * @returns       ShareOptionsResult — check ok before reading payload.
 */
export function buildShareOptions(
  title: unknown,
  url: unknown,
  channel: unknown,
): ShareOptionsResult {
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

  // --- Validate url ---
  if (url === null || url === undefined) {
    return { ok: false, error: 'url is required' };
  }
  if (typeof url !== 'string') {
    return { ok: false, error: 'url must be a string' };
  }
  if (url.trim() === '') {
    return { ok: false, error: 'url is required' };
  }
  // Reject any scheme that is not https://. This blocks javascript:, data:,
  // http:// (non-TLS), file://, and other injection vectors.
  if (!url.startsWith('https://')) {
    return { ok: false, error: 'url must use https' };
  }
  if (url.length > MAX_URL_LENGTH) {
    return { ok: false, error: 'url exceeds maximum length' };
  }

  // --- Validate channel ---
  if (channel === null || channel === undefined) {
    return { ok: false, error: 'channel is required' };
  }
  if (typeof channel !== 'string' || channel.trim() === '') {
    return { ok: false, error: 'channel is required' };
  }
  if (channel !== 'whatsapp' && channel !== 'email') {
    return { ok: false, error: 'unsupported channel' };
  }

  // --- Build payload ---
  const message = title + MESSAGE_SEPARATOR + url;

  if (channel === 'whatsapp') {
    return {
      ok: true,
      payload: { message, subject: '' },
    };
  }

  // channel === 'email'
  return {
    ok: true,
    payload: {
      message,
      subject: EMAIL_SUBJECT_PREFIX + title,
    },
  };
}
