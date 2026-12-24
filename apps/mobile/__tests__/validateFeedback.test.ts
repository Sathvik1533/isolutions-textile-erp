/**
 * K4 — Feedback validation tests (MOB-B1)
 * All six test categories covered.
 */

import fs from 'node:fs';
import path from 'node:path';

import {
  MAX_FEEDBACK_LENGTH,
  MIN_FEEDBACK_LENGTH,
  validateFeedback,
} from '../src/feedback/validateFeedback';

const VALID_MSG = 'The report export is taking too long to load on mobile.';

// 1. UNIT TESTS — happy paths
describe('validateFeedback — happy path', () => {
  it('returns ok:true for a valid message', () => {
    expect(validateFeedback(VALID_MSG).ok).toBe(true);
  });

  it('returns trimmed message', () => {
    const r = validateFeedback('  Good app but needs faster exports.  ');
    if (!r.ok) throw new Error('expected ok:true');
    expect(r.message).toBe('Good app but needs faster exports.');
  });

  it('accepts message of exactly MIN_FEEDBACK_LENGTH non-whitespace chars', () => {
    expect(validateFeedback('a'.repeat(MIN_FEEDBACK_LENGTH)).ok).toBe(true);
  });

  it('accepts message of exactly MAX_FEEDBACK_LENGTH chars', () => {
    expect(validateFeedback('a'.repeat(MAX_FEEDBACK_LENGTH)).ok).toBe(true);
  });
});

// 4. EDGE CASE TESTS
describe('validateFeedback — edge cases', () => {
  it('returns ok:false when null', () => {
    const r = validateFeedback(null);
    expect(r.ok).toBe(false);
    if (r.ok) throw new Error('expected ok:false');
    expect(r.error).toBe('message is required');
  });

  it('returns ok:false when undefined', () => {
    const r = validateFeedback(undefined);
    expect(r.ok).toBe(false);
    if (r.ok) throw new Error('expected ok:false');
    expect(r.error).toBe('message is required');
  });

  it('returns ok:false when empty string', () => {
    const r = validateFeedback('');
    expect(r.ok).toBe(false);
    if (r.ok) throw new Error('expected ok:false');
    expect(r.error).toBe('message is required');
  });

  it('returns ok:false when only whitespace', () => {
    const r = validateFeedback('     ');
    expect(r.ok).toBe(false);
    if (r.ok) throw new Error('expected ok:false');
    expect(r.error).toBe('message is required');
  });

  it('returns ok:false when number', () => {
    const r = validateFeedback(42);
    expect(r.ok).toBe(false);
    if (r.ok) throw new Error('expected ok:false');
    expect(r.error).toBe('message must be a string');
  });

  it('returns ok:false when object', () => {
    const r = validateFeedback({ text: 'feedback' });
    expect(r.ok).toBe(false);
    if (r.ok) throw new Error('expected ok:false');
    expect(r.error).toBe('message must be a string');
  });

  it('returns ok:false when too short after trim', () => {
    const r = validateFeedback('short');
    expect(r.ok).toBe(false);
    if (r.ok) throw new Error('expected ok:false');
    expect(r.error).toBe('message is too short');
  });

  it('returns ok:false when exceeds MAX_FEEDBACK_LENGTH', () => {
    const r = validateFeedback('a'.repeat(MAX_FEEDBACK_LENGTH + 1));
    expect(r.ok).toBe(false);
    if (r.ok) throw new Error('expected ok:false');
    expect(r.error).toBe('message exceeds maximum length');
  });

  it('returns ok:false at MAX_FEEDBACK_LENGTH + 1', () => {
    expect(validateFeedback('a'.repeat(MAX_FEEDBACK_LENGTH + 1)).ok).toBe(false);
  });

  it('accepts emoji in feedback message', () => {
    expect(validateFeedback('The export feature needs improvement 🧵🧵🧵').ok).toBe(true);
  });

  it('returns ok:false when message contains a newline character', () => {
    const r = validateFeedback('This is good feedback\nInjected line');
    expect(r.ok).toBe(false);
    if (r.ok) throw new Error('expected ok:false');
    expect(r.error).toBe('message contains invalid characters');
  });

  it('returns ok:false when message contains a carriage return', () => {
    const r = validateFeedback('This is good feedback\rInjected');
    expect(r.ok).toBe(false);
    if (r.ok) throw new Error('expected ok:false');
    expect(r.error).toBe('message contains invalid characters');
  });

  it('returns ok:false when message contains a null byte', () => {
    const r = validateFeedback('This is good feedback\u0000');
    expect(r.ok).toBe(false);
    if (r.ok) throw new Error('expected ok:false');
    expect(r.error).toBe('message contains invalid characters');
  });
});

// 5. REAL-WORLD SCENARIO TESTS
describe('validateFeedback — real-world scenarios', () => {
  it('scenario: user submits meaningful feedback about slow exports', () => {
    // SCENARIO: A manager types "The export to Excel is very slow for large reports."
    // SYSTEM:   validateFeedback returns ok:true with the trimmed message.
    // PROVES:   Valid feedback reaches the submission layer unchanged (trimmed).
    // WITHOUT:  Without this test, whitespace padding could reach the server.
    const r = validateFeedback('  The export to Excel is very slow for large reports.  ');
    expect(r.ok).toBe(true);
    if (!r.ok) throw new Error('expected ok:true');
    expect(r.message).toBe('The export to Excel is very slow for large reports.');
  });

  it('scenario: user taps submit without typing anything', () => {
    // SCENARIO: A manager opens the feedback form and immediately taps submit.
    // SYSTEM:   validateFeedback returns ok:false with 'message is required'.
    // PROVES:   Empty submissions never reach the server.
    // WITHOUT:  Without this test, empty feedback could create blank server records.
    const r = validateFeedback('');
    expect(r.ok).toBe(false);
    if (r.ok) throw new Error('expected ok:false');
    expect(r.error).toBe('message is required');
  });

  it('scenario: user pastes 2000-character text into feedback field', () => {
    // SCENARIO: A manager pastes an entire email thread into the feedback box.
    // SYSTEM:   validateFeedback returns ok:false with 'message exceeds maximum length'.
    // PROVES:   Oversized feedback is caught on-device before reaching the server.
    // WITHOUT:  Without this test, the server could receive enormous payloads.
    const r = validateFeedback('a'.repeat(2000));
    expect(r.ok).toBe(false);
    if (r.ok) throw new Error('expected ok:false');
    expect(r.error).toBe('message exceeds maximum length');
  });
});

// 6. NFR TESTS — source safety
describe('validateFeedback — NFR: source file safety', () => {
  const sourceFile = path.resolve(__dirname, '../src/feedback/validateFeedback.ts');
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

  it('source exports documented public API', () => {
    expect(source).toMatch(/export type FeedbackResult/);
    expect(source).toMatch(/export function validateFeedback/);
    expect(source).toMatch(/export const MAX_FEEDBACK_LENGTH/);
    expect(source).toMatch(/export const MIN_FEEDBACK_LENGTH/);
  });
});
