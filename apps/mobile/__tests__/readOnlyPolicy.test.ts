/**
 * T1 (M2, M9): the phone is read-only for business records.
 * M2/M9: "No create, edit or change action may exist on any screen or in any request."
 * Owner decision (T1, 26 Dec 2026): the user's own settings (active company, favourites,
 * history, grid layout) are not business records and stay, named one by one below.
 * All paths and ids here are made up.
 */
import {
  ALLOWED_NON_GET_REQUESTS,
  READ_ONLY_VIOLATION_CODE,
  isRequestAllowedByReadOnlyPolicy,
} from '../src/auth/readOnlyPolicy';

const ALLOWED_NON_GET_COUNT = 11;

describe('read-only policy: reads', () => {
  it.each(['GET', 'get', 'HEAD', undefined])('allows %p on any path', (method) => {
    expect(isRequestAllowedByReadOnlyPolicy(method, '/api/v1/reports')).toBe(true);
    expect(isRequestAllowedByReadOnlyPolicy(method, '/api/v1/anything/at/all?x=1')).toBe(true);
  });
});

describe('read-only policy: the named non-read requests', () => {
  it.each([
    ['PUT', '/api/v1/context'],
    ['DELETE', '/api/v1/context'],
    ['PUT', '/api/v1/reports/rep-1/favourite'],
    ['DELETE', '/api/v1/reports/rep-1/favourite'],
    ['POST', '/api/v1/reports/rep-1/opened'],
    ['PATCH', '/api/v1/reports/rep-1/preferences'],
    ['POST', '/api/v1/reports/rep-1/options'],
    ['POST', '/api/v1/reports/rep-1/search'],
    ['POST', '/api/v1/snapshots/snap-1/page'],
    ['POST', '/api/v1/snapshots/snap-1/group'],
    ['POST', '/api/v1/snapshots/snap-1/drill'],
    ['put', '/api/v1/context'],
    ['PUT', '/api/v1/reports/stock_pieces/favourite?source=list'],
    ['PATCH', '/api/v1/reports/rep.1~x/preferences'],
  ])('allows %s %s', (method, path) => {
    expect(isRequestAllowedByReadOnlyPolicy(method, path)).toBe(true);
  });

  it('lists exactly the named requests, each with a reason and none about business records', () => {
    expect(ALLOWED_NON_GET_REQUESTS).toHaveLength(ALLOWED_NON_GET_COUNT);
    for (const entry of ALLOWED_NON_GET_REQUESTS) {
      expect(entry.reason.length).toBeGreaterThan(10);
      expect(entry.pattern.source).not.toMatch(
        /sales|purchase|invoice|stock|ledger|payment|order|voucher|party|customer|supplier/i,
      );
    }
  });
});

describe('read-only policy: everything else is refused', () => {
  it.each([
    ['PUT', '/api/v1/sales/123'],
    ['POST', '/api/v1/invoices'],
    ['PATCH', '/api/v1/stock/rep-1'],
    ['DELETE', '/api/v1/purchases/9'],
    ['POST', '/api/v1/ai/drafts/confirm'],
    ['POST', '/api/v1/context'],
    ['PATCH', '/api/v1/context'],
    ['DELETE', '/api/v1/reports/rep-1'],
    ['POST', '/api/v1/reports/rep-1/favourite'],
    ['PATCH', '/api/v1/reports/rep-1/favourite'],
    ['PUT', '/api/v1/reports/rep-1/preferences'],
    ['PUT', '/api/v1/reports/rep-1/opened'],
    ['PUT', '/api/v1/reports/rep-1/favourite/extra'],
    ['PUT', '/api/v1/reports//favourite'],
    ['PUT', '/api/v1/reports/favourite'],
    ['POST', '/api/v1/snapshots/snap-1/delete'],
    ['PUT', '/api/v2/context'],
    ['PUT', 'api/v1/context'],
    ['PUT', 'https://other.example/api/v1/context'],
    ['TRACE', '/api/v1/reports'],
    ['CONNECT', '/api/v1/reports'],
  ])('refuses %s %s', (method, path) => {
    expect(isRequestAllowedByReadOnlyPolicy(method, path)).toBe(false);
  });

  it.each([
    ['dot-dot segment', '/api/v1/reports/../sales/rep-1/favourite'],
    ['single dot id', '/api/v1/reports/./favourite'],
    ['dot-dot id', '/api/v1/reports/../favourite'],
    ['encoded dot-dot', '/api/v1/reports/%2e%2e/favourite'],
    ['encoded dot-dot upper case', '/api/v1/reports/%2E%2E/favourite'],
    ['encoded slash in id', '/api/v1/reports/a%2Fb/favourite'],
    ['encoded backslash in id', '/api/v1/reports/a%5Cb/favourite'],
    ['backslash', '/api/v1/reports/a\\b/favourite'],
    ['line feed', '/api/v1/reports/rep-1/favourite\n'],
    ['line feed in the query part', '/api/v1/context?x=a\nb'],
    ['carriage return in the fragment part', '/api/v1/context#a\rb'],
    ['carriage return', '/api/v1/reports/rep-1\r/favourite'],
    ['tab', '/api/v1/reports/rep\t1/favourite'],
    ['null character', '/api/v1/reports/rep-1/fav\u0000ourite'],
    ['delete character', '/api/v1/reports/rep-1/favourite\u007f'],
    ['next-line character', '/api/v1/reports/rep-1/favourite\u0085'],
    ['space in id', '/api/v1/reports/rep 1/favourite'],
    ['id of 200 characters', `/api/v1/reports/${'a'.repeat(200)}/favourite`],
    ['path of 5000 characters', `/api/v1/reports/${'a'.repeat(5000)}/favourite`],
  ])('refuses a write with %s', (_name, path) => {
    expect(isRequestAllowedByReadOnlyPolicy('PUT', path)).toBe(false);
  });

  it.each([
    ['null method', null, '/api/v1/context'],
    ['number method', 5, '/api/v1/context'],
    ['object method', {}, '/api/v1/context'],
    ['empty method', '', '/api/v1/context'],
    ['null path', 'PUT', null],
    ['number path', 'PUT', 5],
    ['undefined path', 'PUT', undefined],
    ['null path on a read', 'GET', null],
    ['undefined path on a read', undefined, undefined],
  ])('refuses %s', (_name, method, path) => {
    expect(isRequestAllowedByReadOnlyPolicy(method, path)).toBe(false);
  });

  it('exports a stable error code', () => {
    expect(READ_ONLY_VIOLATION_CODE).toBe('READ_ONLY_VIOLATION');
  });
});
