import * as SecureStore from 'expo-secure-store';

export const SESSION_STORAGE_KEY = 'isolutions.auth.session.v1';

export interface StoredSession {
  readonly access: string | null;
  readonly refresh: string | null;
  readonly sid: string;
  readonly expiresAt: number;
  readonly rotationPending: boolean;
}

const BASE64_ALPHABET = 'ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789+/';
const BASE64_LOOKUP: Record<string, number> = Object.fromEntries(
  Array.from(BASE64_ALPHABET).map((ch, idx) => [ch, idx]),
);

function decodeBase64UrlToBytes(input: string): Uint8Array {
  if (!input || !/^[A-Za-z0-9\-_]+={0,2}$/.test(input)) {
    throw new Error('Malformed base64url segment');
  }
  const stripped = input.replace(/=+$/, '');
  if (stripped.length % 4 === 1) {
    throw new Error('Invalid base64url length');
  }

  const paddingNeeded = (4 - (stripped.length % 4)) % 4;
  const padded = stripped.replace(/-/g, '+').replace(/_/g, '/') + '='.repeat(paddingNeeded);

  const bytes: number[] = [];
  for (let i = 0; i < padded.length; i += 4) {
    const c0 = padded[i];
    const c1 = padded[i + 1];
    const c2 = padded[i + 2];
    const c3 = padded[i + 3];

    const v0 = BASE64_LOOKUP[c0];
    const v1 = BASE64_LOOKUP[c1];
    const v2 = c2 === '=' ? 0 : BASE64_LOOKUP[c2];
    const v3 = c3 === '=' ? 0 : BASE64_LOOKUP[c3];

    if (v0 === undefined || v1 === undefined || v2 === undefined || v3 === undefined) {
      throw new Error('Invalid base64 character');
    }

    const triple = (v0 << 18) | (v1 << 12) | (v2 << 6) | v3;
    bytes.push((triple >> 16) & 0xff);
    if (c2 !== '=') {
      bytes.push((triple >> 8) & 0xff);
    }
    if (c3 !== '=') {
      bytes.push(triple & 0xff);
    }
  }

  return new Uint8Array(bytes);
}

function decodeUtf8(bytes: Uint8Array): string {
  let result = '';
  let i = 0;
  while (i < bytes.length) {
    const b0 = bytes[i++];
    if (b0 < 0x80) {
      result += String.fromCharCode(b0);
    } else if ((b0 & 0xe0) === 0xc0) {
      if (i >= bytes.length) {
        throw new Error('Truncated UTF-8 sequence');
      }
      const b1 = bytes[i++];
      if ((b1 & 0xc0) !== 0x80) {
        throw new Error('Invalid UTF-8 continuation byte');
      }
      result += String.fromCharCode(((b0 & 0x1f) << 6) | (b1 & 0x3f));
    } else if ((b0 & 0xf0) === 0xe0) {
      if (i + 1 >= bytes.length) {
        throw new Error('Truncated UTF-8 sequence');
      }
      const b1 = bytes[i++];
      const b2 = bytes[i++];
      if ((b1 & 0xc0) !== 0x80 || (b2 & 0xc0) !== 0x80) {
        throw new Error('Invalid UTF-8 continuation byte');
      }
      result += String.fromCharCode(((b0 & 0x0f) << 12) | ((b1 & 0x3f) << 6) | (b2 & 0x3f));
    } else if ((b0 & 0xf8) === 0xf0) {
      if (i + 2 >= bytes.length) {
        throw new Error('Truncated UTF-8 sequence');
      }
      const b1 = bytes[i++];
      const b2 = bytes[i++];
      const b3 = bytes[i++];
      if ((b1 & 0xc0) !== 0x80 || (b2 & 0xc0) !== 0x80 || (b3 & 0xc0) !== 0x80) {
        throw new Error('Invalid UTF-8 continuation byte');
      }
      const codePoint =
        (((b0 & 0x07) << 18) | ((b1 & 0x3f) << 12) | ((b2 & 0x3f) << 6) | (b3 & 0x3f)) - 0x10000;
      result += String.fromCharCode(0xd800 + (codePoint >> 10), 0xdc00 + (codePoint & 0x3ff));
    } else {
      throw new Error('Invalid UTF-8 lead byte');
    }
  }
  return result;
}

export function decodeJwtPayload(token: string): Record<string, unknown> {
  if (typeof token !== 'string') {
    throw new Error('JWT must be a string');
  }
  const parts = token.split('.');
  if (parts.length !== 3 || !parts[0] || !parts[1] || !parts[2]) {
    throw new Error('JWT must have three non-empty segments');
  }
  const payloadText = decodeUtf8(decodeBase64UrlToBytes(parts[1]));
  const parsed: unknown = JSON.parse(payloadText);
  if (typeof parsed !== 'object' || parsed === null || Array.isArray(parsed)) {
    throw new Error('JWT payload must be a JSON object');
  }
  return parsed as Record<string, unknown>;
}

export function decodeSidFromJwt(token: string): string {
  const payload = decodeJwtPayload(token);
  const sid = payload.sid;
  if (typeof sid !== 'string' || sid.trim().length === 0) {
    throw new Error('JWT payload missing non-empty sid claim');
  }
  return sid;
}

function isValidStoredSession(value: unknown): value is StoredSession {
  if (typeof value !== 'object' || value === null || Array.isArray(value)) {
    return false;
  }
  const candidate = value as Record<string, unknown>;
  const accessValid =
    candidate.access === null ||
    (typeof candidate.access === 'string' && candidate.access.length > 0);
  const refreshValid =
    candidate.refresh === null ||
    (typeof candidate.refresh === 'string' && candidate.refresh.length > 0);
  const sidValid = typeof candidate.sid === 'string' && candidate.sid.trim().length > 0;
  const expiresAtValid =
    typeof candidate.expiresAt === 'number' && Number.isFinite(candidate.expiresAt);
  const pendingValid = typeof candidate.rotationPending === 'boolean';

  return accessValid && refreshValid && sidValid && expiresAtValid && pendingValid;
}

export async function readSession(): Promise<StoredSession | null> {
  const raw = await SecureStore.getItemAsync(SESSION_STORAGE_KEY);
  if (!raw) {
    return null;
  }
  try {
    const parsed: unknown = JSON.parse(raw);
    if (!isValidStoredSession(parsed)) {
      return null;
    }
    return {
      access: parsed.access,
      refresh: parsed.refresh,
      sid: parsed.sid,
      expiresAt: parsed.expiresAt,
      rotationPending: parsed.rotationPending,
    };
  } catch {
    return null;
  }
}

export async function writeSession(session: StoredSession): Promise<void> {
  const envelope: StoredSession = {
    access: session.access,
    refresh: session.refresh,
    sid: session.sid,
    expiresAt: session.expiresAt,
    rotationPending: Boolean(session.rotationPending),
  };
  await SecureStore.setItemAsync(SESSION_STORAGE_KEY, JSON.stringify(envelope), {
    keychainAccessible: SecureStore.WHEN_UNLOCKED_THIS_DEVICE_ONLY,
  });
}

export async function clearSession(): Promise<void> {
  await SecureStore.deleteItemAsync(SESSION_STORAGE_KEY);
}
