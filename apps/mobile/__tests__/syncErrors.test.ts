import { SyncError, SyncFetchError, parsePage } from '../src/sync';
import { rawPage, rawRecord } from './syncFixtures';

const SECRET = 'SECRET-VALUE-XYZ';

function errorFor(page: unknown): SyncError {
  try {
    parsePage(page, null);
  } catch (error) {
    return error as SyncError;
  }
  throw new Error('expected parsePage to refuse this page');
}

describe('G19: errors are safe to show and stable to test', () => {
  it('a refused value never appears in the message or the path', () => {
    const badValue = rawPage([rawRecord({ fields: { code: `${SECRET}\n` } })]);
    const badName = rawPage([rawRecord({ fields: { [`${SECRET} name`]: 'x' } })]);
    const badTenant = rawPage([rawRecord({ tenant_id: `${SECRET} tenant` })]);
    for (const page of [badValue, badName, badTenant]) {
      const error = errorFor(page);
      expect(error).toBeInstanceOf(SyncError);
      expect(error).toBeInstanceOf(Error);
      expect(error.code).toBe('INVALID_RECORD');
      expect(error.message).not.toContain(SECRET);
      expect(error.path ?? '').not.toContain(SECRET);
    }
  });

  it('the path names only schema fields and positions', () => {
    const error = errorFor(rawPage([rawRecord({ version: 'x' })]));
    expect(error.path).toMatch(/^[a-z_[\]\d.]+$/);
  });

  it('messages are plain sentences with no stack text, code names or SQL', () => {
    const codes = [
      'INVALID_OPTIONS',
      'INVALID_PAGE',
      'INVALID_RECORD',
      'INVALID_CURSOR',
      'SCHEMA_MISMATCH',
      'PAGE_TOO_LARGE',
      'TENANT_MISMATCH',
      'CURSOR_REGRESSION',
      'STORE_FULL',
      'CONFLICT',
      'NO_PROGRESS',
      'TOO_MANY_PAGES',
      'FETCH_FAILED',
      'ABORTED',
      'INTERNAL',
    ] as const;
    for (const code of codes) {
      const { message } = new SyncError(code);
      expect(message.length).toBeGreaterThan(10);
      expect(message).toMatch(/\.$/);
      expect(message).not.toMatch(/undefined|null|\bat .*\(|[A-Z]+_[A-Z_]+|SELECT|Error:/);
    }
  });

  it('no message claims that nothing at all was changed (earlier pages of a pull are kept)', () => {
    const codes = [
      'INVALID_PAGE',
      'INVALID_RECORD',
      'INVALID_CURSOR',
      'SCHEMA_MISMATCH',
      'PAGE_TOO_LARGE',
      'TENANT_MISMATCH',
      'CURSOR_REGRESSION',
      'STORE_FULL',
      'CONFLICT',
    ] as const;
    for (const code of codes) {
      expect(new SyncError(code).message).not.toMatch(/nothing was changed/i);
      expect(new SyncError(code).message).toMatch(/this page was not applied/i);
    }
  });

  it('SyncFetchError carries only its kind and the retry hint', () => {
    const error = new SyncFetchError('rate_limited', 1500);
    expect(error.kind).toBe('rate_limited');
    expect(error.retryAfterMs).toBe(1500);
  });
});
