/**
 * K1 — Share options tests (MOB-A3)
 *
 * Tests for apps/mobile/src/share/shareOptions.ts.
 * This module is a pure function: no network, no storage, no OS APIs.
 * Every combination of bad input must return ok:false (fail closed).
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
// Helpers
// ---------------------------------------------------------------------------

const VALID_TITLE = 'Monthly Sales Report';
const VALID_URL = 'https://app.isolutions.example/reports/monthly-sales';

// ---------------------------------------------------------------------------
// Happy path — WhatsApp
// ---------------------------------------------------------------------------

describe('buildShareOptions — WhatsApp happy path', () => {
  it('returns ok:true for valid title, url and whatsapp channel', () => {
    const result = buildShareOptions(VALID_TITLE, VALID_URL, 'whatsapp');
    expect(result.ok).toBe(true);
  });

  it('returns a message containing the title on the first line', () => {
    const result = buildShareOptions(VALID_TITLE, VALID_URL, 'whatsapp');
    if (!result.ok) throw new Error('Expected ok:true');
    const lines = result.payload.message.split('\n');
    expect(lines[0]).toBe(VALID_TITLE);
  });

  it('returns a message containing the url on the second line', () => {
    const result = buildShareOptions(VALID_TITLE, VALID_URL, 'whatsapp');
    if (!result.ok) throw new Error('Expected ok:true');
    const lines = result.payload.message.split('\n');
    expect(lines[1]).toBe(VALID_URL);
  });

  it('returns an empty subject for whatsapp', () => {
    const result = buildShareOptions(VALID_TITLE, VALID_URL, 'whatsapp');
    if (!result.ok) throw new Error('Expected ok:true');
    expect(result.payload.subject).toBe('');
  });

  it('returns the full payload shape for whatsapp', () => {
    const result = buildShareOptions(VALID_TITLE, VALID_URL, 'whatsapp');
    expect(result).toEqual({
      ok: true,
      payload: {
        message: `${VALID_TITLE}\n${VALID_URL}`,
        subject: '',
      },
    });
  });
});

// ---------------------------------------------------------------------------
// Happy path — email
// ---------------------------------------------------------------------------

describe('buildShareOptions — email happy path', () => {
  it('returns ok:true for valid title, url and email channel', () => {
    const result = buildShareOptions(VALID_TITLE, VALID_URL, 'email');
    expect(result.ok).toBe(true);
  });

  it('returns a message containing the title on the first line for email', () => {
    const result = buildShareOptions(VALID_TITLE, VALID_URL, 'email');
    if (!result.ok) throw new Error('Expected ok:true');
    const lines = result.payload.message.split('\n');
    expect(lines[0]).toBe(VALID_TITLE);
  });

  it('returns a message containing the url on the second line for email', () => {
    const result = buildShareOptions(VALID_TITLE, VALID_URL, 'email');
    if (!result.ok) throw new Error('Expected ok:true');
    const lines = result.payload.message.split('\n');
    expect(lines[1]).toBe(VALID_URL);
  });

  it('returns a subject using the EMAIL_SUBJECT_PREFIX constant plus the title', () => {
    const result = buildShareOptions(VALID_TITLE, VALID_URL, 'email');
    if (!result.ok) throw new Error('Expected ok:true');
    expect(result.payload.subject).toBe(EMAIL_SUBJECT_PREFIX + VALID_TITLE);
  });

  it('returns the full payload shape for email', () => {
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
// Bad title inputs
// ---------------------------------------------------------------------------

describe('buildShareOptions — bad title', () => {
  it('returns ok:false when title is null', () => {
    const result = buildShareOptions(null, VALID_URL, 'whatsapp');
    expect(result.ok).toBe(false);
    if (result.ok) throw new Error('Expected ok:false');
    expect(result.error).toBe('title is required');
  });

  it('returns ok:false when title is undefined', () => {
    const result = buildShareOptions(undefined, VALID_URL, 'whatsapp');
    expect(result.ok).toBe(false);
    if (result.ok) throw new Error('Expected ok:false');
    expect(result.error).toBe('title is required');
  });

  it('returns ok:false when title is an empty string', () => {
    const result = buildShareOptions('', VALID_URL, 'whatsapp');
    expect(result.ok).toBe(false);
    if (result.ok) throw new Error('Expected ok:false');
    expect(result.error).toBe('title is required');
  });

  it('returns ok:false when title is only whitespace', () => {
    const result = buildShareOptions('   ', VALID_URL, 'whatsapp');
    expect(result.ok).toBe(false);
    if (result.ok) throw new Error('Expected ok:false');
    expect(result.error).toBe('title is required');
  });

  it('returns ok:false when title is a number', () => {
    const result = buildShareOptions(42, VALID_URL, 'whatsapp');
    expect(result.ok).toBe(false);
    if (result.ok) throw new Error('Expected ok:false');
    expect(result.error).toBe('title must be a string');
  });

  it('returns ok:false when title is an object', () => {
    const result = buildShareOptions({ name: 'report' }, VALID_URL, 'whatsapp');
    expect(result.ok).toBe(false);
    if (result.ok) throw new Error('Expected ok:false');
    expect(result.error).toBe('title must be a string');
  });

  it('returns ok:false when title is an array', () => {
    const result = buildShareOptions(['report'], VALID_URL, 'whatsapp');
    expect(result.ok).toBe(false);
    if (result.ok) throw new Error('Expected ok:false');
    expect(result.error).toBe('title must be a string');
  });

  it('returns ok:false when title exceeds MAX_TITLE_LENGTH', () => {
    const longTitle = 'a'.repeat(MAX_TITLE_LENGTH + 1);
    const result = buildShareOptions(longTitle, VALID_URL, 'whatsapp');
    expect(result.ok).toBe(false);
    if (result.ok) throw new Error('Expected ok:false');
    expect(result.error).toBe('title exceeds maximum length');
  });

  it('accepts a title of exactly MAX_TITLE_LENGTH characters', () => {
    const exactTitle = 'a'.repeat(MAX_TITLE_LENGTH);
    const result = buildShareOptions(exactTitle, VALID_URL, 'whatsapp');
    expect(result.ok).toBe(true);
  });
});

// ---------------------------------------------------------------------------
// Bad url inputs
// ---------------------------------------------------------------------------

describe('buildShareOptions — bad url', () => {
  it('returns ok:false when url is null', () => {
    const result = buildShareOptions(VALID_TITLE, null, 'whatsapp');
    expect(result.ok).toBe(false);
    if (result.ok) throw new Error('Expected ok:false');
    expect(result.error).toBe('url is required');
  });

  it('returns ok:false when url is undefined', () => {
    const result = buildShareOptions(VALID_TITLE, undefined, 'whatsapp');
    expect(result.ok).toBe(false);
    if (result.ok) throw new Error('Expected ok:false');
    expect(result.error).toBe('url is required');
  });

  it('returns ok:false when url is an empty string', () => {
    const result = buildShareOptions(VALID_TITLE, '', 'whatsapp');
    expect(result.ok).toBe(false);
    if (result.ok) throw new Error('Expected ok:false');
    expect(result.error).toBe('url is required');
  });

  it('returns ok:false when url uses http:// instead of https://', () => {
    const result = buildShareOptions(VALID_TITLE, 'http://example.com/report', 'whatsapp');
    expect(result.ok).toBe(false);
    if (result.ok) throw new Error('Expected ok:false');
    expect(result.error).toBe('url must use https');
  });

  it('returns ok:false when url uses javascript: scheme', () => {
    const result = buildShareOptions(VALID_TITLE, 'javascript:alert(1)', 'whatsapp');
    expect(result.ok).toBe(false);
    if (result.ok) throw new Error('Expected ok:false');
    expect(result.error).toBe('url must use https');
  });

  it('returns ok:false when url uses data: scheme', () => {
    const result = buildShareOptions(VALID_TITLE, 'data:text/html,<h1>hi</h1>', 'whatsapp');
    expect(result.ok).toBe(false);
    if (result.ok) throw new Error('Expected ok:false');
    expect(result.error).toBe('url must use https');
  });

  it('returns ok:false when url uses file:// scheme', () => {
    const result = buildShareOptions(VALID_TITLE, 'file:///etc/passwd', 'whatsapp');
    expect(result.ok).toBe(false);
    if (result.ok) throw new Error('Expected ok:false');
    expect(result.error).toBe('url must use https');
  });

  it('returns ok:false when url is a number', () => {
    const result = buildShareOptions(VALID_TITLE, 123, 'whatsapp');
    expect(result.ok).toBe(false);
    if (result.ok) throw new Error('Expected ok:false');
    expect(result.error).toBe('url must be a string');
  });

  it('returns ok:false when url exceeds MAX_URL_LENGTH', () => {
    const longUrl = 'https://example.com/' + 'a'.repeat(MAX_URL_LENGTH);
    const result = buildShareOptions(VALID_TITLE, longUrl, 'whatsapp');
    expect(result.ok).toBe(false);
    if (result.ok) throw new Error('Expected ok:false');
    expect(result.error).toBe('url exceeds maximum length');
  });

  it('accepts a url of exactly MAX_URL_LENGTH characters', () => {
    // Build a valid https URL that is exactly MAX_URL_LENGTH chars
    const prefix = 'https://example.com/';
    const exactUrl = prefix + 'a'.repeat(MAX_URL_LENGTH - prefix.length);
    expect(exactUrl.length).toBe(MAX_URL_LENGTH);
    const result = buildShareOptions(VALID_TITLE, exactUrl, 'whatsapp');
    expect(result.ok).toBe(true);
  });
});

// ---------------------------------------------------------------------------
// Bad channel inputs
// ---------------------------------------------------------------------------

describe('buildShareOptions — bad channel', () => {
  it('returns ok:false when channel is null', () => {
    const result = buildShareOptions(VALID_TITLE, VALID_URL, null);
    expect(result.ok).toBe(false);
    if (result.ok) throw new Error('Expected ok:false');
    expect(result.error).toBe('channel is required');
  });

  it('returns ok:false when channel is undefined', () => {
    const result = buildShareOptions(VALID_TITLE, VALID_URL, undefined);
    expect(result.ok).toBe(false);
    if (result.ok) throw new Error('Expected ok:false');
    expect(result.error).toBe('channel is required');
  });

  it('returns ok:false when channel is an empty string', () => {
    const result = buildShareOptions(VALID_TITLE, VALID_URL, '');
    expect(result.ok).toBe(false);
    if (result.ok) throw new Error('Expected ok:false');
    expect(result.error).toBe('channel is required');
  });

  it('returns ok:false when channel is an unsupported string', () => {
    const result = buildShareOptions(VALID_TITLE, VALID_URL, 'sms');
    expect(result.ok).toBe(false);
    if (result.ok) throw new Error('Expected ok:false');
    expect(result.error).toBe('unsupported channel');
  });

  it('returns ok:false when channel is "slack"', () => {
    const result = buildShareOptions(VALID_TITLE, VALID_URL, 'slack');
    expect(result.ok).toBe(false);
    if (result.ok) throw new Error('Expected ok:false');
    expect(result.error).toBe('unsupported channel');
  });

  it('returns ok:false when channel is a number', () => {
    const result = buildShareOptions(VALID_TITLE, VALID_URL, 1);
    expect(result.ok).toBe(false);
    if (result.ok) throw new Error('Expected ok:false');
    expect(result.error).toBe('channel is required');
  });
});

// ---------------------------------------------------------------------------
// Source-file safety scan (GAP-10)
// Proves this module never calls network or storage APIs.
// ---------------------------------------------------------------------------

describe('shareOptions source file safety', () => {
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
    it(`source does not contain "${name}"`, () => {
      expect(source).not.toMatch(pattern);
    });
  }
});
