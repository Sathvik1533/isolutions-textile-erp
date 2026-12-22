import { Platform } from 'react-native';

export type DiagnosticLogLevel = 'debug' | 'info' | 'warn' | 'error';

export interface DiagnosticLogFields {
  readonly requestId?: string;
  readonly code?: string;
  readonly status?: number;
  readonly screen?: string;
  readonly component?: string;
  readonly operation?: string;
  readonly platform?: string;
  readonly details?: Readonly<Record<string, unknown>>;
}

export interface DiagnosticLogInput extends DiagnosticLogFields {
  readonly level?: DiagnosticLogLevel;
  readonly event: string;
}

export interface DiagnosticEvent {
  readonly timestamp: string;
  readonly level: DiagnosticLogLevel;
  readonly event: string;
  readonly requestId?: string;
  readonly code?: string;
  readonly status?: number;
  readonly screen?: string;
  readonly component?: string;
  readonly operation?: string;
  readonly platform: string;
  readonly details?: Readonly<Record<string, unknown>>;
}

export type DiagnosticListener = (entry: DiagnosticEvent) => void;

const MAX_BUFFER_SIZE = 200;
const MAX_STRING_LENGTH = 200;
const MAX_DEPTH = 3;
const MAX_ARRAY_ITEMS = 10;
const MAX_OBJECT_KEYS = 20;
const REDACTED_VALUE = '[REDACTED]';

const SENSITIVE_KEY_PATTERN =
  /(authorization|auth|token|access|refresh|password|passwd|pwd|secret|api[-_]?key|private[-_]?key|cookie|set[-_]?cookie|session|credential|jwt|bearer|phone|mobile|email|pan|gstin|aadhaar|account[-_]?number|ifsc|rows|row|payload|body|financial|amount|balance|salary)/i;

const BEARER_OR_BASIC_PATTERN = /\b(Bearer|Basic)\s+[A-Za-z0-9._~+/=-]+/gi;
const JWT_PATTERN = /\beyJ[A-Za-z0-9_-]+\.[A-Za-z0-9_-]+\.[A-Za-z0-9_-]*/g;
const URL_CREDENTIALS_PATTERN = /([a-z][a-z0-9+.-]*:\/\/)([^:/\s@]+):([^@\s]+)@/gi;
const URL_QUERY_PATTERN = /([a-z][a-z0-9+.-]*:\/\/[^\s?#]+)\?[^\s#]*/gi;
const RELATIVE_URL_QUERY_PATTERN = /(^|[\s"'`(,=])(\/(?!\/)[^\s?#"'`)]+)\?[^\s#"'`)]*/g;
const INLINE_KV_SECRET_PATTERN =
  /\b(password|passwd|pwd|token|access_token|refresh_token|accessToken|refreshToken|secret|clientSecret|client_secret|api_key|api-key|x-api-key|apiKey|authorization|jwt|code)\s*[:=]\s*([^\s,;]+)/gi;

function currentPlatformName(): string {
  try {
    return typeof Platform?.OS === 'string' && Platform.OS.length > 0 ? Platform.OS : 'unknown';
  } catch {
    return 'unknown';
  }
}

export function sanitizeDiagnosticString(input: string, maxLength = MAX_STRING_LENGTH): string {
  const redacted = input
    .replace(BEARER_OR_BASIC_PATTERN, '$1 [REDACTED]')
    .replace(JWT_PATTERN, '[REDACTED_JWT]')
    .replace(URL_CREDENTIALS_PATTERN, '$1[REDACTED]@')
    .replace(URL_QUERY_PATTERN, '$1?[REDACTED]')
    .replace(RELATIVE_URL_QUERY_PATTERN, '$1$2?[REDACTED]')
    .replace(INLINE_KV_SECRET_PATTERN, '$1=[REDACTED]')
    .replace(/[\r\n\t]+/g, ' ')
    .trim();

  if (redacted.length <= maxLength) {
    return redacted;
  }
  return `${redacted.slice(0, Math.max(0, maxLength - 3))}...`;
}

function sanitizeValue(value: unknown, depth = 0): unknown {
  if (value === null || value === undefined) {
    return value;
  }
  if (typeof value === 'string') {
    return sanitizeDiagnosticString(value);
  }
  if (typeof value === 'number') {
    return Number.isFinite(value) ? value : String(value);
  }
  if (typeof value === 'boolean') {
    return value;
  }
  if (depth >= MAX_DEPTH) {
    return '[TRUNCATED]';
  }
  if (value instanceof Error) {
    return {
      name: sanitizeDiagnosticString(value.name || 'Error', 60),
      message: sanitizeDiagnosticString(value.message || 'Unknown error'),
    };
  }
  if (Array.isArray(value)) {
    return value.slice(0, MAX_ARRAY_ITEMS).map((item) => sanitizeValue(item, depth + 1));
  }
  if (typeof value === 'object') {
    const out = Object.create(null) as Record<string, unknown>;
    const entries = Object.entries(value as Record<string, unknown>).slice(0, MAX_OBJECT_KEYS);
    for (const [key, rawVal] of entries) {
      if (key === '__proto__' || key === 'constructor' || key === 'prototype') {
        continue;
      }
      if (SENSITIVE_KEY_PATTERN.test(key)) {
        out[key] = REDACTED_VALUE;
      } else {
        out[key] = sanitizeValue(rawVal, depth + 1);
      }
    }
    return out;
  }
  return sanitizeDiagnosticString(String(value));
}

function sanitizeDetails(
  details?: Readonly<Record<string, unknown>>,
): Readonly<Record<string, unknown>> | undefined {
  if (!details) {
    return undefined;
  }
  const sanitized = sanitizeValue(details, 0);
  if (typeof sanitized === 'object' && sanitized !== null && !Array.isArray(sanitized)) {
    return sanitized as Readonly<Record<string, unknown>>;
  }
  return undefined;
}

const ringBuffer: DiagnosticEvent[] = [];
const listeners = new Set<DiagnosticListener>();

function appendToBuffer(entry: DiagnosticEvent): void {
  ringBuffer.push(entry);
  if (ringBuffer.length > MAX_BUFFER_SIZE) {
    ringBuffer.splice(0, ringBuffer.length - MAX_BUFFER_SIZE);
  }
}

function emitToDevConsole(entry: DiagnosticEvent): void {
  const isDev = typeof __DEV__ === 'boolean' && __DEV__;
  if (!isDev || process.env.NODE_ENV === 'test') {
    return;
  }
  const payload = JSON.stringify(entry);
  if (entry.level === 'error') {
    console.error('[clientLogger]', payload);
  } else if (entry.level === 'warn') {
    console.warn('[clientLogger]', payload);
  } else {
    console.info('[clientLogger]', payload);
  }
}

function buildDiagnosticEvent(input: DiagnosticLogInput): DiagnosticEvent {
  const level: DiagnosticLogLevel = input.level ?? 'info';
  const entry: DiagnosticEvent = {
    timestamp: new Date().toISOString(),
    level,
    event: sanitizeDiagnosticString(input.event, 100),
    platform: input.platform ? sanitizeDiagnosticString(input.platform, 32) : currentPlatformName(),
    ...(input.requestId ? { requestId: sanitizeDiagnosticString(input.requestId, 64) } : {}),
    ...(input.code ? { code: sanitizeDiagnosticString(input.code, 64) } : {}),
    ...(typeof input.status === 'number' && Number.isFinite(input.status)
      ? { status: input.status }
      : {}),
    ...(input.screen ? { screen: sanitizeDiagnosticString(input.screen, 80) } : {}),
    ...(input.component ? { component: sanitizeDiagnosticString(input.component, 80) } : {}),
    ...(input.operation ? { operation: sanitizeDiagnosticString(input.operation, 120) } : {}),
    ...(input.details ? { details: sanitizeDetails(input.details) } : {}),
  };
  return entry;
}

export const clientLogger = {
  log(input: DiagnosticLogInput): DiagnosticEvent {
    const entry = buildDiagnosticEvent(input);
    appendToBuffer(entry);
    emitToDevConsole(entry);
    for (const listener of listeners) {
      try {
        listener(entry);
      } catch {
        // Listener failures must never cascade into business flows.
      }
    }
    return entry;
  },

  debug(event: string, fields: DiagnosticLogFields = {}): DiagnosticEvent {
    return this.log({ ...fields, level: 'debug', event });
  },

  info(event: string, fields: DiagnosticLogFields = {}): DiagnosticEvent {
    return this.log({ ...fields, level: 'info', event });
  },

  warn(event: string, fields: DiagnosticLogFields = {}): DiagnosticEvent {
    return this.log({ ...fields, level: 'warn', event });
  },

  error(event: string, fields: DiagnosticLogFields = {}): DiagnosticEvent {
    return this.log({ ...fields, level: 'error', event });
  },

  getEvents(): readonly DiagnosticEvent[] {
    return [...ringBuffer];
  },

  clear(): void {
    ringBuffer.length = 0;
  },

  subscribe(listener: DiagnosticListener): () => void {
    listeners.add(listener);
    return () => {
      listeners.delete(listener);
    };
  },
};
