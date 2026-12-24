/**
 * K4 — Feedback message validation (MOB-B1)
 *
 * Pure function: no network calls, no storage, no sending, no React.
 * Validates a user feedback message before it is submitted.
 *
 * Returns a discriminated union:
 *   { ok: true;  message: string }
 *   { ok: false; error: string }
 *
 * All bad inputs return ok:false — this function never throws.
 */

// ---------------------------------------------------------------------------
// Named constants
// SHORTCUT: limits not yet approved by owner (pending D-decision).
// ---------------------------------------------------------------------------

/**
 * Maximum number of characters allowed in a feedback message (UTF-16 units).
 * SHORTCUT: not yet approved by owner. Update when confirmed.
 */
export const MAX_FEEDBACK_LENGTH = 1000;

/**
 * Minimum number of non-whitespace characters required.
 * SHORTCUT: not yet approved by owner.
 */
export const MIN_FEEDBACK_LENGTH = 10;

// ---------------------------------------------------------------------------
// Result type
// ---------------------------------------------------------------------------

export type FeedbackResult = { ok: true; message: string } | { ok: false; error: string };

// ---------------------------------------------------------------------------
// Main function
// ---------------------------------------------------------------------------

/**
 * Validates a feedback message before submission.
 *
 * @param rawMessage The raw user input from the feedback text field.
 * @returns          FeedbackResult — check ok before reading message.
 *
 * Note: .length counts UTF-16 units. Emoji count as 2.
 * SHORTCUT: owner has not confirmed whether limit should be in code points.
 */
export function validateFeedback(rawMessage: unknown): FeedbackResult {
  if (rawMessage === null || rawMessage === undefined) {
    return { ok: false, error: 'message is required' };
  }
  if (typeof rawMessage !== 'string') {
    return { ok: false, error: 'message must be a string' };
  }
  if (rawMessage.trim() === '') {
    return { ok: false, error: 'message is required' };
  }
  // Reject control characters to prevent injection issues
  if (/[\u0000-\u001F\u007F-\u009F]/.test(rawMessage)) {
    return { ok: false, error: 'message contains invalid characters' };
  }
  if (rawMessage.trim().length < MIN_FEEDBACK_LENGTH) {
    return { ok: false, error: 'message is too short' };
  }
  if (rawMessage.length > MAX_FEEDBACK_LENGTH) {
    return { ok: false, error: 'message exceeds maximum length' };
  }
  return { ok: true, message: rawMessage.trim() };
}
