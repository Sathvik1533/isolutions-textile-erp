/**
 * K1 — Share options tests (MOB-A3)
 *
 * Tests for apps/mobile/src/share/shareOptions.ts.
 * This module is a pure function: no network, no storage, no OS APIs.
 *
 * Test categories covered:
 *   1. Unit tests — every input/output path in isolation
 *   2. Integration tests — N/A: single pure module, no integration boundary
 *   3. Automated tests — all deterministic, run in CI
 *   4. Edge case tests — null, undefined, empty, whitespace, control chars,
 *      boundary values, wrong types, injection schemes, case sensitivity
 *   5. Real-world scenario tests — SCENARIO/SYSTEM/PROVES/WITHOUT format
 *   6. NFR tests — no network/storage calls proven by source scan
 *
 * Note on source-safety tests: these prove structural absence of banned
 * APIs. They are NFR tests, not functional behaviour tests, and are
 * labelled accordingly.
 */

import fs from 'node:fs';
import path from 'node:path';

import {
  buildShareOptions,
  EMAIL_SUBJECT_PREFIX,
  MAX_TITLE_LENGTH,
  MAX_URL_LENGTH,
} from '../src/share/shareOptions';

// ---------------------------------------------------------------------------
// Test fixtures
// ---------------------------------------------------------------------------

const VALID_TITLE = 'Monthly Fabric Sales Report';
const VALID_URL = 'https://app.isolutions.example/reports/monthly-sales';

// ---------------------------------------------------------------------------
// 1. UNIT TESTS — WhatsApp happy path
// ---------------------------------------------------------------------------

describe('buildShareOptions — WhatsApp happy path', () => {
  it('returns ok:true for valid title, url and whatsapp channel', () => {
    const result = buildShareOptions(VALID_TITLE, VALID_URL, 'whatsapp');
    expect(result.ok).toBe(true);
  });

  it('returns message with title on first line', () => {
    const result = buildShareOptions(VALID_TITLE, VALID_URL, 'whatsapp');
    if (!result.ok) throw new Error('expected ok:true');
    expect(result.payload.message.split('\n')[0]).toBe(VALID_TITLE);
  });

  it('returns message with url on second line', () => {
    const result = buildShareOptions(VALID_TITLE, VALID_URL, 'whatsapp');
    if (!result.ok) throw new Error('expected ok:true');
    expect(result.payload.message.split('\n')[1]).toBe(VALID_URL);
  });

  it('returns empty subject for whatsapp', () => {
    const result = buildShareOptions(VALID_TITLE, VALID_URL, 'whatsapp');
    if (!result.ok) throw new Error('expected ok:true');
    expect(result.payload.subject).toBe('');
  });

  it('returns exact full payload shape for whatsapp', () => {
    const result = buildShareOptions(VALID_TITLE, VALID_URL, 'whatsapp');
    expect(result).toEqual({
      ok: true,
      payload: { message: `${VALID_TITLE}\n${VALID_URL}`, subject: '' },
    });
  });
});

// ---------------------------------------------------------------------------
// 1. UNIT TESTS — Email happy path
// ---------------------------------------------------------------------------

describe('buildShareOptions — email happy path', () => {
  it('returns ok:true for valid title, url and email channel', () => {
    const result = buildShareOptions(VALID_TITLE, VALID_URL, 'email');
    expect(result.ok).toBe(true);
  });

  it('returns message with title on first line for email', () => {
    const result = buildShareOptions(VALID_TITLE, VALID_URL, 'email');
    if (!result.ok) throw new Error('expected ok:true');
    expect(result.payload.message.split('\n')[0]).toBe(VALID_TITLE);
  });

  it('returns message with url on second line for email', () => {
    const result = buildShareOptions(VALID_TITLE, VALID_URL, 'email');
    if (!result.ok) throw new Error('expected ok:true');
    expect(result.payload.message.split('\n')[1]).toBe(VALID_URL);
  });

  it('returns subject using EMAIL_SUBJECT_PREFIX constant plus title', () => {
    const result = buildShareOptions(VALID_TITLE, VALID_URL, 'email');
    if (!result.ok) throw new Error('expected ok:true');
    expect(result.payload.subject).toBe(EMAIL_SUBJECT_PREFIX + VALID_TITLE);
  });

  it('returns exact full payload shape for email', () => {
    const result = buildShareOptions(VALID_TITLE, VALID_URL, 'email');
    expect(result).toEqual({
      ok: true,
      payload: {
        message: `${VALID_TITLE}\n${VALID_URL}`,
        subject: `${EMAIL_SUBJECT_PREFIX}${VALID_TITLE}`,
      },
    });
  });
});

// ---------------------------------------------------------------------------
// 4. EDGE CASE TESTS — bad title inputs
// ---------------------------------------------------------------------------

describe('buildShareOptions — bad title', () => {
  it('returns ok:false when title is null', () => {
    const r = buildShareOptions(null, VALID_URL, 'whatsapp');
    expect(r.ok).toBe(false);
    if (r.ok) throw new Error('expected ok:false');
    expect(r.error).toBe('title is required');
  });

  it('returns ok:false when title is undefined', () => {
    const r = buildShareOptions(undefined, VALID_URL, 'whatsapp');
    expect(r.ok).toBe(false);
    if (r.ok) throw new Error('expected ok:false');
    expect(r.error).toBe('title is required');
  });

  it('returns ok:false when title is empty string', () => {
    const r = buildShareOptions('', VALID_URL, 'whatsapp');
    expect(r.ok).toBe(false);
    if (r.ok) throw new Error('expected ok:false');
    expect(r.error).toBe('title is required');
  });

  it('returns ok:false when title is only whitespace', () => {
    const r = buildShareOptions('   ', VALID_URL, 'whatsapp');
    expect(r.ok).toBe(false);
    if (r.ok) throw new Error('expected ok:false');
    expect(r.error).toBe('title is required');
  });

  it('returns ok:false when title is a number', () => {
    const r = buildShareOptions(42, VALID_URL, 'whatsapp');
    expect(r.ok).toBe(false);
    if (r.ok) throw new Error('expected ok:false');
    expect(r.error).toBe('title must be a string');
  });

  it('returns ok:false when title is an object', () => {
    const r = buildShareOptions({ name: 'report' }, VALID_URL, 'whatsapp');
    expect(r.ok).toBe(false);
    if (r.ok) throw new Error('expected ok:false');
    expect(r.error).toBe('title must be a string');
  });

  it('returns ok:false when title is an array', () => {
    const r = buildShareOptions(['report'], VALID_URL, 'whatsapp');
    expect(r.ok).toBe(false);
    if (r.ok) throw new Error('expected ok:false');
    expect(r.error).toBe('title must be a string');
  });

  it('returns ok:false when title contains a newline character', () => {
    // \n in a title would inject a second line into the email subject,
    // enabling mail header injection when K5 builds the email.
    const r = buildShareOptions('Report\nBcc: attacker@evil.com', VALID_URL, 'email');
    expect(r.ok).toBe(false);
    if (r.ok) throw new Error('expected ok:false');
    expect(r.error).toBe('title contains invalid characters');
  });

  it('returns ok:false when title contains a carriage return', () => {
    const r = buildShareOptions('Report\rInjected', VALID_URL, 'email');
    expect(r.ok).toBe(false);
    if (r.ok) throw new Error('expected ok:false');
    expect(r.error).toBe('title contains invalid characters');
  });

  it('returns ok:false when title contains a null byte', () => {
    const r = buildShareOptions('Report\u0000', VALID_URL, 'whatsapp');
    expect(r.ok).toBe(false);
    if (r.ok) throw new Error('expected ok:false');
    expect(r.error).toBe('title contains invalid characters');
  });

  it('returns ok:false when title contains other C0 control characters', () => {
    const r = buildShareOptions('Report\u0001\u001F', VALID_URL, 'whatsapp');
    expect(r.ok).toBe(false);
    if (r.ok) throw new Error('expected ok:false');
    expect(r.error).toBe('title contains invalid characters');
  });

  it('returns ok:false when title exceeds MAX_TITLE_LENGTH', () => {
    const r = buildShareOptions('a'.repeat(MAX_TITLE_LENGTH + 1), VALID_URL, 'whatsapp');
    expect(r.ok).toBe(false);
    if (r.ok) throw new Error('expected ok:false');
    expect(r.error).toBe('title exceeds maximum length');
  });

  it('accepts title of exactly MAX_TITLE_LENGTH characters', () => {
    const r = buildShareOptions('a'.repeat(MAX_TITLE_LENGTH), VALID_URL, 'whatsapp');
    expect(r.ok).toBe(true);
  });

  it('returns ok:false when title at MAX_TITLE_LENGTH + 1', () => {
    const r = buildShareOptions('a'.repeat(MAX_TITLE_LENGTH + 1), VALID_URL, 'whatsapp');
    expect(r.ok).toBe(false);
  });

  it('accepts title with emoji — emoji count as 2 UTF-16 units each', () => {
    // Each emoji is 2 UTF-16 units. 10 emoji = 20 UTF-16 units, well under limit.
    const r = buildShareOptions('Report 🧵🧵🧵🧵🧵', VALID_URL, 'whatsapp');
    expect(r.ok).toBe(true);
  });

  it('rejects title where emoji push length over MAX_TITLE_LENGTH in UTF-16 units', () => {
    // Fill to MAX_TITLE_LENGTH - 1 with 'a', then add one emoji (2 units) = MAX + 1
    const base = 'a'.repeat(MAX_TITLE_LENGTH - 1);
    const r = buildShareOptions(base + '🧵', VALID_URL, 'whatsapp');
    expect(r.ok).toBe(false);
    if (r.ok) throw new Error('expected ok:false');
    expect(r.error).toBe('title exceeds maximum length');
  });
});

// ---------------------------------------------------------------------------
// 4. EDGE CASE TESTS — bad URL inputs
// ---------------------------------------------------------------------------

describe('buildShareOptions — bad url', () => {
  it('returns ok:false when url is null', () => {
    const r = buildShareOptions(VALID_TITLE, null, 'whatsapp');
    expect(r.ok).toBe(false);
    if (r.ok) throw new Error('expected ok:false');
    expect(r.error).toBe('url is required');
  });

  it('returns ok:false when url is undefined', () => {
    const r = buildShareOptions(VALID_TITLE, undefined, 'whatsapp');
    expect(r.ok).toBe(false);
    if (r.ok) throw new Error('expected ok:false');
    expect(r.error).toBe('url is required');
  });

  it('returns ok:false when url is empty string', () => {
    const r = buildShareOptions(VALID_TITLE, '', 'whatsapp');
    expect(r.ok).toBe(false);
    if (r.ok) throw new Error('expected ok:false');
    expect(r.error).toBe('url is required');
  });

  it('returns ok:false when url uses http:// instead of https://', () => {
    const r = buildShareOptions(VALID_TITLE, 'http://example.com/report', 'whatsapp');
    expect(r.ok).toBe(false);
    if (r.ok) throw new Error('expected ok:false');
    expect(r.error).toBe('url must use https');
  });

  it('returns ok:false when url uses javascript: scheme', () => {
    const r = buildShareOptions(VALID_TITLE, 'javascript:alert(1)', 'whatsapp');
    expect(r.ok).toBe(false);
    if (r.ok) throw new Error('expected ok:false');
    expect(r.error).toBe('url must use https');
  });

  it('returns ok:false when url uses data: scheme', () => {
    const r = buildShareOptions(VALID_TITLE, 'data:text/html,<h1>hi</h1>', 'whatsapp');
    expect(r.ok).toBe(false);
    if (r.ok) throw new Error('expected ok:false');
    expect(r.error).toBe('url must use https');
  });

  it('returns ok:false when url uses file:// scheme', () => {
    const r = buildShareOptions(VALID_TITLE, 'file:///etc/passwd', 'whatsapp');
    expect(r.ok).toBe(false);
    if (r.ok) throw new Error('expected ok:false');
    expect(r.error).toBe('url must use https');
  });

  it('returns ok:false when url is https:// with no host', () => {
    // "https://" alone — URL constructor gives hostname = ""
    const r = buildShareOptions(VALID_TITLE, 'https://', 'whatsapp');
    expect(r.ok).toBe(false);
    if (r.ok) throw new Error('expected ok:false');
    expect(r.error).toBe('url must have a valid host');
  });

  it('returns ok:false when url is https:// with only whitespace after scheme', () => {
    const r = buildShareOptions(VALID_TITLE, 'https://   ', 'whatsapp');
    expect(r.ok).toBe(false);
    if (r.ok) throw new Error('expected ok:false');
    expect(r.error).toBe('url must have a valid host');
  });

  it('returns ok:false when url is https:///evil.example/path — empty host with path', () => {
    // Three slashes: https:// + /evil.example/path — the third slash is a path.
    // URL constructor parses hostname="evil.example" here (spec behaviour),
    // but we reject this because the authority (host) component is empty.
    // Claude review: this input must be rejected.
    const r = buildShareOptions(VALID_TITLE, 'https:///evil.example/path', 'whatsapp');
    expect(r.ok).toBe(false);
    if (r.ok) throw new Error('expected ok:false');
    expect(r.error).toBe('url must have a valid host');
  });

  it('returns ok:false when url is https://   /x — spaces-only host', () => {
    const r = buildShareOptions(VALID_TITLE, 'https://   /x', 'whatsapp');
    expect(r.ok).toBe(false);
    if (r.ok) throw new Error('expected ok:false');
    expect(r.error).toBe('url must have a valid host');
  });

  it('returns ok:false when url is https://?x=1 — query string with no host', () => {
    const r = buildShareOptions(VALID_TITLE, 'https://?x=1', 'whatsapp');
    expect(r.ok).toBe(false);
    if (r.ok) throw new Error('expected ok:false');
    expect(r.error).toBe('url must have a valid host');
  });

  it('returns ok:false when url contains a space inside the host', () => {
    // A space inside a URL host causes URL constructor to throw
    const r = buildShareOptions(VALID_TITLE, 'https://app .isolutions.example/report', 'whatsapp');
    expect(r.ok).toBe(false);
    if (r.ok) throw new Error('expected ok:false');
    expect(r.error).toBe('url must have a valid host');
  });

  it('returns ok:false when url contains a newline character', () => {
    const r = buildShareOptions(VALID_TITLE, 'https://example.com/\nInjected', 'whatsapp');
    expect(r.ok).toBe(false);
    if (r.ok) throw new Error('expected ok:false');
    expect(r.error).toBe('url contains invalid characters');
  });

  it('returns ok:false when url contains a carriage return', () => {
    const r = buildShareOptions(VALID_TITLE, 'https://example.com/\rInjected', 'whatsapp');
    expect(r.ok).toBe(false);
    if (r.ok) throw new Error('expected ok:false');
    expect(r.error).toBe('url contains invalid characters');
  });

  it('returns ok:false when url is a number', () => {
    const r = buildShareOptions(VALID_TITLE, 123, 'whatsapp');
    expect(r.ok).toBe(false);
    if (r.ok) throw new Error('expected ok:false');
    expect(r.error).toBe('url must be a string');
  });

  it('returns ok:false when url exceeds MAX_URL_LENGTH', () => {
    const longUrl = 'https://example.com/' + 'a'.repeat(MAX_URL_LENGTH);
    const r = buildShareOptions(VALID_TITLE, longUrl, 'whatsapp');
    expect(r.ok).toBe(false);
    if (r.ok) throw new Error('expected ok:false');
    expect(r.error).toBe('url exceeds maximum length');
  });

  it('accepts url of exactly MAX_URL_LENGTH characters', () => {
    const prefix = 'https://example.com/';
    const exactUrl = prefix + 'a'.repeat(MAX_URL_LENGTH - prefix.length);
    expect(exactUrl.length).toBe(MAX_URL_LENGTH);
    const r = buildShareOptions(VALID_TITLE, exactUrl, 'whatsapp');
    expect(r.ok).toBe(true);
  });

  it('accepts url with a query string — caller is responsible for stripping tokens', () => {
    // This test documents the contract: the function accepts URLs with query
    // strings. The caller (K5) must ensure no auth tokens are present.
    // See JSDoc on buildShareOptions for the full contract.
    const urlWithQuery = 'https://app.isolutions.example/reports/1?format=xlsx';
    const r = buildShareOptions(VALID_TITLE, urlWithQuery, 'whatsapp');
    expect(r.ok).toBe(true);
  });
});

// ---------------------------------------------------------------------------
// 4. EDGE CASE TESTS — bad channel inputs
// ---------------------------------------------------------------------------

describe('buildShareOptions — bad channel', () => {
  it('returns ok:false when channel is null', () => {
    const r = buildShareOptions(VALID_TITLE, VALID_URL, null);
    expect(r.ok).toBe(false);
    if (r.ok) throw new Error('expected ok:false');
    expect(r.error).toBe('channel is required');
  });

  it('returns ok:false when channel is undefined', () => {
    const r = buildShareOptions(VALID_TITLE, VALID_URL, undefined);
    expect(r.ok).toBe(false);
    if (r.ok) throw new Error('expected ok:false');
    expect(r.error).toBe('channel is required');
  });

  it('returns ok:false when channel is empty string', () => {
    const r = buildShareOptions(VALID_TITLE, VALID_URL, '');
    expect(r.ok).toBe(false);
    if (r.ok) throw new Error('expected ok:false');
    expect(r.error).toBe('channel is required');
  });

  it('returns ok:false when channel is "sms"', () => {
    const r = buildShareOptions(VALID_TITLE, VALID_URL, 'sms');
    expect(r.ok).toBe(false);
    if (r.ok) throw new Error('expected ok:false');
    expect(r.error).toBe('unsupported channel');
  });

  it('returns ok:false when channel is "slack"', () => {
    const r = buildShareOptions(VALID_TITLE, VALID_URL, 'slack');
    expect(r.ok).toBe(false);
    if (r.ok) throw new Error('expected ok:false');
    expect(r.error).toBe('unsupported channel');
  });

  it('returns ok:false when channel is "WhatsApp" — channel is case-sensitive', () => {
    // 'WhatsApp' with a capital W is not the same as 'whatsapp'.
    // Callers must pass exactly 'whatsapp' or 'email'.
    const r = buildShareOptions(VALID_TITLE, VALID_URL, 'WhatsApp');
    expect(r.ok).toBe(false);
    if (r.ok) throw new Error('expected ok:false');
    expect(r.error).toBe('unsupported channel');
  });

  it('returns ok:false when channel is "WHATSAPP"', () => {
    const r = buildShareOptions(VALID_TITLE, VALID_URL, 'WHATSAPP');
    expect(r.ok).toBe(false);
    if (r.ok) throw new Error('expected ok:false');
    expect(r.error).toBe('unsupported channel');
  });

  it('returns ok:false when channel is "Email" with capital E', () => {
    const r = buildShareOptions(VALID_TITLE, VALID_URL, 'Email');
    expect(r.ok).toBe(false);
    if (r.ok) throw new Error('expected ok:false');
    expect(r.error).toBe('unsupported channel');
  });

  it('returns ok:false when channel is a number', () => {
    const r = buildShareOptions(VALID_TITLE, VALID_URL, 1);
    expect(r.ok).toBe(false);
    if (r.ok) throw new Error('expected ok:false');
    expect(r.error).toBe('channel is required');
  });
});

// ---------------------------------------------------------------------------
// 5. REAL-WORLD SCENARIO TESTS
// ---------------------------------------------------------------------------

describe('buildShareOptions — real-world scenarios', () => {
  it('scenario: manager shares a fabric stock report via WhatsApp', () => {
    // SCENARIO: A fabric warehouse manager views the monthly stock report
    //           and taps "Share via WhatsApp" to send it to the supplier.
    // SYSTEM:   buildShareOptions returns a payload with the report title
    //           on the first line, the URL on the second, and an empty subject.
    // PROVES:   The WhatsApp payload is correctly structured for the OS share
    //           sheet even when the title contains spaces and special characters.
    // WITHOUT:  Without this test, a title with spaces could produce a broken
    //           message if the separator logic was wrong.
    const result = buildShareOptions(
      'Monthly Fabric Stock — June 2026',
      'https://app.isolutions.example/reports/stock-june-2026',
      'whatsapp',
    );
    expect(result.ok).toBe(true);
    if (!result.ok) throw new Error('expected ok:true');
    expect(result.payload.message).toBe(
      'Monthly Fabric Stock — June 2026\nhttps://app.isolutions.example/reports/stock-june-2026',
    );
    expect(result.payload.subject).toBe('');
  });

  it('scenario: owner emails a sales report to an auditor', () => {
    // SCENARIO: The business owner selects a quarterly sales report and
    //           chooses "Share via Email" to send it to an external auditor.
    // SYSTEM:   buildShareOptions returns a payload with a subject line
    //           prefixed with EMAIL_SUBJECT_PREFIX and the report title.
    // PROVES:   The email subject is correctly formed and uses the named
    //           constant, so changing the prefix updates all email shares.
    // WITHOUT:  Without this test, a hard-coded subject prefix could diverge
    //           from the constant and produce inconsistent email subjects.
    const result = buildShareOptions(
      'Q2 2026 Textile Sales Summary',
      'https://app.isolutions.example/reports/q2-sales-2026',
      'email',
    );
    expect(result.ok).toBe(true);
    if (!result.ok) throw new Error('expected ok:true');
    expect(result.payload.subject).toBe('Report: Q2 2026 Textile Sales Summary');
    expect(result.payload.message).toContain('Q2 2026 Textile Sales Summary');
  });

  it('scenario: attacker tries to inject an email header via title', () => {
    // SCENARIO: A malicious user submits a report title containing a newline
    //           followed by "Bcc: attacker@evil.com", attempting to inject
    //           an extra header into the email that K5 will generate.
    // SYSTEM:   buildShareOptions rejects the title and returns ok:false
    //           with error "title contains invalid characters".
    // PROVES:   Email header injection via the title is impossible — the
    //           function rejects control characters before K5 ever sees them.
    // WITHOUT:  Without this test, the injection would reach K5 silently and
    //           the email client would treat the injected line as a real header.
    const result = buildShareOptions('Monthly Sales\nBcc: attacker@evil.com', VALID_URL, 'email');
    expect(result.ok).toBe(false);
    if (result.ok) throw new Error('expected ok:false');
    expect(result.error).toBe('title contains invalid characters');
  });

  it('scenario: manager shares report from a device with no channel configured', () => {
    // SCENARIO: A developer calls buildShareOptions with a channel value from
    //           a future config that added 'sms' — not yet supported in V1.
    // SYSTEM:   buildShareOptions returns ok:false with 'unsupported channel'.
    // PROVES:   Adding a new channel to a config without updating shareOptions.ts
    //           fails closed — it does not silently produce a broken payload.
    // WITHOUT:  Without this test, an unsupported channel would fall through
    //           to the email branch and produce a WhatsApp-intended message
    //           with an unexpected subject line.
    const result = buildShareOptions(VALID_TITLE, VALID_URL, 'sms');
    expect(result.ok).toBe(false);
    if (result.ok) throw new Error('expected ok:false');
    expect(result.error).toBe('unsupported channel');
  });

  it('scenario: developer passes channel from a JSON response without normalising case', () => {
    // SCENARIO: A future API returns channel: "WhatsApp" (capital W) and a
    //           developer passes it directly to buildShareOptions without
    //           lowercasing it first.
    // SYSTEM:   buildShareOptions rejects it with 'unsupported channel'.
    // PROVES:   Case sensitivity is enforced — callers must normalise the
    //           channel value before passing it.
    // WITHOUT:  Without this test, 'WhatsApp' might silently fall into the
    //           email branch if the check used case-insensitive comparison,
    //           producing an email payload for a WhatsApp share action.
    const result = buildShareOptions(VALID_TITLE, VALID_URL, 'WhatsApp');
    expect(result.ok).toBe(false);
    if (result.ok) throw new Error('expected ok:false');
    expect(result.error).toBe('unsupported channel');
  });
});

// ---------------------------------------------------------------------------
// 6. NFR TESTS — source file must contain no network or storage API calls
// ---------------------------------------------------------------------------

describe('shareOptions — NFR: source file safety (structural, not behavioural)', () => {
  const sourceFile = path.resolve(__dirname, '../src/share/shareOptions.ts');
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
    { name: 'Linking.openURL', pattern: /Linking\.openURL/ },
    { name: 'Share.share', pattern: /Share\.share/ },
  ];

  for (const { name, pattern } of FORBIDDEN) {
    it(`source does not import or call "${name}"`, () => {
      expect(source).not.toMatch(pattern);
    });
  }

  it('source file exports exactly the documented public API', () => {
    // Structural check: confirm the four named exports exist.
    // This fails if someone accidentally removes an export that K5 depends on.
    expect(source).toMatch(/export type ShareChannel/);
    expect(source).toMatch(/export interface SharePayload/);
    expect(source).toMatch(/export type ShareOptionsResult/);
    expect(source).toMatch(/export function buildShareOptions/);
    expect(source).toMatch(/export const MAX_TITLE_LENGTH/);
    expect(source).toMatch(/export const MAX_URL_LENGTH/);
    expect(source).toMatch(/export const EMAIL_SUBJECT_PREFIX/);
  });
});
