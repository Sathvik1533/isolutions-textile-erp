/**
 * K3 — AI question check (MOB-D1)
 *
 * Pure function: no network calls, no storage, no credits consumed, no React.
 * Validates an AI prompt before it leaves the device.
 * Prevents empty, oversized, non-text, and offline-invalid prompts from
 * reaching the AI gateway and wasting credits.
 *
 * Returns a discriminated union:
 *   { ok: true;  prompt: string }
 *   { ok: false; error: string }
 *
 * All bad inputs return ok:false — this function never throws.
 */

// ---------------------------------------------------------------------------
// Named constants
// SHORTCUT: limits not yet confirmed by owner (pending D-decision).
// ---------------------------------------------------------------------------

/**
 * Maximum number of characters allowed in an AI prompt (UTF-16 units).
 * SHORTCUT: not yet approved by owner. Update when confirmed.
 */
export const MAX_PROMPT_LENGTH = 2000;

/**
 * Minimum number of non-whitespace characters required in a prompt.
 * SHORTCUT: not yet approved by owner.
 */
export const MIN_PROMPT_CONTENT_LENGTH = 3;

// ---------------------------------------------------------------------------
// Result type
// ---------------------------------------------------------------------------

export type AiPromptResult = { ok: true; prompt: string } | { ok: false; error: string };

// ---------------------------------------------------------------------------
// Main function
// ---------------------------------------------------------------------------

/**
 * Validates an AI prompt before submission to the gateway.
 *
 * @param rawPrompt The raw user input from the text field.
 * @param isOnline  Whether the device has network connectivity.
 * @returns         AiPromptResult — check ok before reading prompt.
 *
 * Note on length: .length counts UTF-16 units. Emoji count as 2.
 * SHORTCUT: owner has not confirmed whether limit should be in code points.
 */
export function checkAiPrompt(rawPrompt: unknown, isOnline: unknown): AiPromptResult {
  // --- Validate isOnline ---
  if (isOnline === null || isOnline === undefined) {
    return { ok: false, error: 'network status is required' };
  }
  if (typeof isOnline !== 'boolean') {
    return { ok: false, error: 'network status must be a boolean' };
  }
  if (!isOnline) {
    return { ok: false, error: 'device is offline' };
  }

  // --- Validate rawPrompt ---
  if (rawPrompt === null || rawPrompt === undefined) {
    return { ok: false, error: 'prompt is required' };
  }
  if (typeof rawPrompt !== 'string') {
    return { ok: false, error: 'prompt must be a string' };
  }
  if (rawPrompt.trim() === '') {
    return { ok: false, error: 'prompt is required' };
  }
  // Reject control characters — prevents injection into AI gateway requests
  if (/[\u0000-\u001F\u007F-\u009F]/.test(rawPrompt)) {
    return { ok: false, error: 'prompt contains invalid characters' };
  }
  if (rawPrompt.trim().length < MIN_PROMPT_CONTENT_LENGTH) {
    return { ok: false, error: 'prompt is too short' };
  }
  if (rawPrompt.length > MAX_PROMPT_LENGTH) {
    return { ok: false, error: 'prompt exceeds maximum length' };
  }

  // --- Return trimmed prompt ---
  return { ok: true, prompt: rawPrompt.trim() };
}
