/**
 * K3 — AI question check tests (MOB-D1)
 *
 * Tests for apps/mobile/src/ai/aiPrompt.ts.
 * Pure function — no network, no credits, no storage.
 *
 * Test categories:
 *   1. Unit tests       — every input/output path
 *   2. Integration      — N/A: single pure module
 *   3. Automated        — deterministic, all run in CI
 *   4. Edge cases       — null, undefined, empty, wrong type,
 *                         whitespace, boundary, offline
 *   5. Real-world       — SCENARIO/SYSTEM/PROVES/WITHOUT format
 *   6. NFR tests        — no network/storage, source-safety scan
 */

import fs from 'node:fs';
import path from 'node:path';

import { checkAiPrompt, MAX_PROMPT_LENGTH, MIN_PROMPT_CONTENT_LENGTH } from '../src/ai/aiPrompt';

// ---------------------------------------------------------------------------
// 1. UNIT TESTS — happy paths
// ---------------------------------------------------------------------------

describe('checkAiPrompt — happy path', () => {
  it('returns ok:true for valid prompt and online status', () => {
    const r = checkAiPrompt('What is the total fabric stock?', true);
    expect(r.ok).toBe(true);
  });

  it('returns trimmed prompt', () => {
    const r = checkAiPrompt('  What is the total fabric stock?  ', true);
    if (!r.ok) throw new Error('expected ok:true');
    expect(r.prompt).toBe('What is the total fabric stock?');
  });

  it('returns exact prompt when already trimmed', () => {
    const r = checkAiPrompt('Show monthly sales', true);
    if (!r.ok) throw new Error('expected ok:true');
    expect(r.prompt).toBe('Show monthly sales');
  });

  it('accepts prompt of exactly MIN_PROMPT_CONTENT_LENGTH non-whitespace chars', () => {
    const r = checkAiPrompt('abc', true);
    expect(r.ok).toBe(true);
  });

  it('accepts prompt of exactly MAX_PROMPT_LENGTH characters', () => {
    const r = checkAiPrompt('a'.repeat(MAX_PROMPT_LENGTH), true);
    expect(r.ok).toBe(true);
  });
});

// ---------------------------------------------------------------------------
// 4. EDGE CASE TESTS — offline
// ---------------------------------------------------------------------------

describe('checkAiPrompt — offline', () => {
  it('returns ok:false when isOnline is false', () => {
    const r = checkAiPrompt('Valid question here', false);
    expect(r.ok).toBe(false);
    if (r.ok) throw new Error('expected ok:false');
    expect(r.error).toBe('device is offline');
  });

  it('returns ok:false when isOnline is null', () => {
    const r = checkAiPrompt('Valid question here', null);
    expect(r.ok).toBe(false);
    if (r.ok) throw new Error('expected ok:false');
    expect(r.error).toBe('network status is required');
  });

  it('returns ok:false when isOnline is undefined', () => {
    const r = checkAiPrompt('Valid question here', undefined);
    expect(r.ok).toBe(false);
    if (r.ok) throw new Error('expected ok:false');
    expect(r.error).toBe('network status is required');
  });

  it('returns ok:false when isOnline is a string', () => {
    const r = checkAiPrompt('Valid question here', 'true');
    expect(r.ok).toBe(false);
    if (r.ok) throw new Error('expected ok:false');
    expect(r.error).toBe('network status must be a boolean');
  });

  it('returns ok:false when isOnline is 1 (number, not boolean)', () => {
    const r = checkAiPrompt('Valid question here', 1);
    expect(r.ok).toBe(false);
    if (r.ok) throw new Error('expected ok:false');
    expect(r.error).toBe('network status must be a boolean');
  });

  it('checks offline before validating prompt — offline error takes precedence', () => {
    // Even with a completely invalid prompt, offline error fires first.
    const r = checkAiPrompt(null, false);
    expect(r.ok).toBe(false);
    if (r.ok) throw new Error('expected ok:false');
    expect(r.error).toBe('device is offline');
  });
});

// ---------------------------------------------------------------------------
// 4. EDGE CASE TESTS — bad prompt inputs
// ---------------------------------------------------------------------------

describe('checkAiPrompt — bad prompt', () => {
  it('returns ok:false when prompt is null', () => {
    const r = checkAiPrompt(null, true);
    expect(r.ok).toBe(false);
    if (r.ok) throw new Error('expected ok:false');
    expect(r.error).toBe('prompt is required');
  });

  it('returns ok:false when prompt is undefined', () => {
    const r = checkAiPrompt(undefined, true);
    expect(r.ok).toBe(false);
    if (r.ok) throw new Error('expected ok:false');
    expect(r.error).toBe('prompt is required');
  });

  it('returns ok:false when prompt is empty string', () => {
    const r = checkAiPrompt('', true);
    expect(r.ok).toBe(false);
    if (r.ok) throw new Error('expected ok:false');
    expect(r.error).toBe('prompt is required');
  });

  it('returns ok:false when prompt is only whitespace', () => {
    const r = checkAiPrompt('     ', true);
    expect(r.ok).toBe(false);
    if (r.ok) throw new Error('expected ok:false');
    expect(r.error).toBe('prompt is required');
  });

  it('returns ok:false when prompt is a number', () => {
    const r = checkAiPrompt(42, true);
    expect(r.ok).toBe(false);
    if (r.ok) throw new Error('expected ok:false');
    expect(r.error).toBe('prompt must be a string');
  });

  it('returns ok:false when prompt is an object', () => {
    const r = checkAiPrompt({ question: 'test' }, true);
    expect(r.ok).toBe(false);
    if (r.ok) throw new Error('expected ok:false');
    expect(r.error).toBe('prompt must be a string');
  });

  it('returns ok:false when prompt is an array', () => {
    const r = checkAiPrompt(['question'], true);
    expect(r.ok).toBe(false);
    if (r.ok) throw new Error('expected ok:false');
    expect(r.error).toBe('prompt must be a string');
  });

  it('returns ok:false when prompt contains a newline character', () => {
    const r = checkAiPrompt('Valid question\nInjected line', true);
    expect(r.ok).toBe(false);
    if (r.ok) throw new Error('expected ok:false');
    expect(r.error).toBe('prompt contains invalid characters');
  });

  it('returns ok:false when prompt contains a carriage return', () => {
    const r = checkAiPrompt('Valid question\rInjected', true);
    expect(r.ok).toBe(false);
    if (r.ok) throw new Error('expected ok:false');
    expect(r.error).toBe('prompt contains invalid characters');
  });

  it('returns ok:false when prompt contains a null byte', () => {
    const r = checkAiPrompt('Valid question\u0000', true);
    expect(r.ok).toBe(false);
    if (r.ok) throw new Error('expected ok:false');
    expect(r.error).toBe('prompt contains invalid characters');
  });

  it('returns ok:false when prompt is too short after trim', () => {
    // 2 chars — below MIN_PROMPT_CONTENT_LENGTH
    const r = checkAiPrompt('ab', true);
    expect(r.ok).toBe(false);
    if (r.ok) throw new Error('expected ok:false');
    expect(r.error).toBe('prompt is too short');
  });

  it('returns ok:false when prompt is only whitespace padding around short content', () => {
    // "  a  " trims to "a" — 1 char, too short
    const r = checkAiPrompt('  a  ', true);
    expect(r.ok).toBe(false);
    if (r.ok) throw new Error('expected ok:false');
    expect(r.error).toBe('prompt is too short');
  });

  it('returns ok:false when prompt exceeds MAX_PROMPT_LENGTH', () => {
    const r = checkAiPrompt('a'.repeat(MAX_PROMPT_LENGTH + 1), true);
    expect(r.ok).toBe(false);
    if (r.ok) throw new Error('expected ok:false');
    expect(r.error).toBe('prompt exceeds maximum length');
  });

  it('returns ok:false when prompt at MAX_PROMPT_LENGTH + 1', () => {
    const r = checkAiPrompt('a'.repeat(MAX_PROMPT_LENGTH + 1), true);
    expect(r.ok).toBe(false);
  });

  it('accepts prompt at exactly MAX_PROMPT_LENGTH', () => {
    const r = checkAiPrompt('a'.repeat(MAX_PROMPT_LENGTH), true);
    expect(r.ok).toBe(true);
  });

  it('accepts prompt with emoji — counts UTF-16 units', () => {
    // Short emoji prompt — well under limit
    const r = checkAiPrompt('Show 🧵 stock', true);
    expect(r.ok).toBe(true);
  });
});

// ---------------------------------------------------------------------------
// 5. REAL-WORLD SCENARIO TESTS
// ---------------------------------------------------------------------------

describe('checkAiPrompt — real-world scenarios', () => {
  it('scenario: manager asks a valid AI question about fabric stock', () => {
    // SCENARIO: A warehouse manager opens the AI assistant and types
    //           "What is the current stock level for grey fabric?"
    //           while connected to wifi.
    // SYSTEM:   checkAiPrompt returns ok:true with the trimmed prompt.
    // PROVES:   A well-formed question from an online device is accepted
    //           and the trimmed version is what gets sent to the gateway.
    // WITHOUT:  Without this test, whitespace handling could silently
    //           send a padded prompt costing extra tokens.
    const r = checkAiPrompt('  What is the current stock level for grey fabric?  ', true);
    expect(r.ok).toBe(true);
    if (!r.ok) throw new Error('expected ok:true');
    expect(r.prompt).toBe('What is the current stock level for grey fabric?');
  });

  it('scenario: manager tries to submit AI question with no network', () => {
    // SCENARIO: A manager is in a warehouse with no signal and taps
    //           "Ask AI" with a fully typed question.
    // SYSTEM:   checkAiPrompt returns ok:false with 'device is offline'.
    // PROVES:   No AI credit is consumed and no network call is made
    //           when the device is offline — the rejection happens on-device.
    // WITHOUT:  Without this test, the app could attempt a network call
    //           that hangs, wastes a credit reservation, or crashes.
    const r = checkAiPrompt('What is the best-selling fabric this quarter?', false);
    expect(r.ok).toBe(false);
    if (r.ok) throw new Error('expected ok:false');
    expect(r.error).toBe('device is offline');
  });

  it('scenario: manager accidentally taps submit with empty text field', () => {
    // SCENARIO: A manager taps the AI submit button before typing anything.
    //           The text field is empty.
    // SYSTEM:   checkAiPrompt returns ok:false with 'prompt is required'.
    // PROVES:   An empty submission never reaches the AI gateway —
    //           no credit is deducted for a blank question.
    // WITHOUT:  Without this test, an empty prompt could reach the gateway
    //           and consume a credit for a meaningless API call.
    const r = checkAiPrompt('', true);
    expect(r.ok).toBe(false);
    if (r.ok) throw new Error('expected ok:false');
    expect(r.error).toBe('prompt is required');
  });

  it('scenario: manager pastes 3000-character text as an AI prompt', () => {
    // SCENARIO: A manager accidentally pastes an entire report summary
    //           (3000 characters) into the AI question field.
    // SYSTEM:   checkAiPrompt returns ok:false with 'prompt exceeds maximum length'.
    // PROVES:   Oversized prompts are caught on-device before they reach
    //           the gateway, preventing unexpectedly high credit costs.
    // WITHOUT:  Without this test, a very long prompt could consume multiple
    //           credits or cause the AI gateway to return a 400 error.
    const r = checkAiPrompt('a'.repeat(3000), true);
    expect(r.ok).toBe(false);
    if (r.ok) throw new Error('expected ok:false');
    expect(r.error).toBe('prompt exceeds maximum length');
  });

  it('scenario: developer passes non-boolean network status from JS bridge', () => {
    // SCENARIO: A React Native JS bridge call returns network status as
    //           the string "true" instead of boolean true.
    // SYSTEM:   checkAiPrompt returns ok:false with
    //           'network status must be a boolean'.
    // PROVES:   Runtime type checking catches JS bridge type coercion —
    //           TypeScript types disappear at runtime.
    // WITHOUT:  Without this test, 'true' (string) would pass a truthy
    //           check and allow offline submissions to reach the gateway.
    const r = checkAiPrompt('Valid question', 'true');
    expect(r.ok).toBe(false);
    if (r.ok) throw new Error('expected ok:false');
    expect(r.error).toBe('network status must be a boolean');
  });
});

// ---------------------------------------------------------------------------
// 6. NFR TESTS — source file safety (structural)
// ---------------------------------------------------------------------------

describe('aiPrompt — NFR: source file safety (structural, not behavioural)', () => {
  const sourceFile = path.resolve(__dirname, '../src/ai/aiPrompt.ts');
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
    { name: 'setTimeout', pattern: /\bsetTimeout\b/ },
  ];

  for (const { name, pattern } of FORBIDDEN) {
    it(`source does not import or call "${name}"`, () => {
      expect(source).not.toMatch(pattern);
    });
  }

  it('source exports exactly the documented public API', () => {
    expect(source).toMatch(/export type AiPromptResult/);
    expect(source).toMatch(/export function checkAiPrompt/);
    expect(source).toMatch(/export const MAX_PROMPT_LENGTH/);
    expect(source).toMatch(/export const MIN_PROMPT_CONTENT_LENGTH/);
  });
});
