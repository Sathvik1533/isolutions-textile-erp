/**
 * Read-only rule for the phone (decisions M2 and M9):
 * "The phone is read-only for business records. No create, edit or change action may exist on
 * any screen or in any request."
 *
 * Every signed-in request goes through apiClient.rawAuthorizedRequest, which asks this module
 * first. Reads (GET, HEAD) are allowed. Anything else must be one of the named requests below,
 * so a new write path fails closed until someone adds it here on purpose, with a reason.
 *
 * Owner decision (T1, 26 Dec 2026): the user's own settings are not business records, so the
 * active company, favourites, history and grid layout stay. None of them touches an ERP record.
 *
 * Sign-in, refresh and sign-out do not use this funnel. They are fixed requests to the auth
 * service and never carry business data.
 */

export const READ_ONLY_VIOLATION_CODE = 'READ_ONLY_VIOLATION';
export const READ_ONLY_VIOLATION_MESSAGE = 'This app can only view business data.';

const MAX_REQUEST_PATH_LENGTH_CHARS = 512;
const MAX_ID_LENGTH_CHARS = 128;
const API_PREFIX = '/api/v1/';
const SAFE_METHODS: ReadonlySet<string> = new Set(['GET', 'HEAD']);
/** C0 controls, DEL, C1 controls, and the Unicode line and paragraph separators. */
const CONTROL_CHARS_PATTERN = /[\u0000-\u001f\u007f-\u009f\u2028\u2029]/;
/** An id as the server writes it: letters, digits, dot, underscore, tilde, hyphen. */
const ID = `[A-Za-z0-9_.~-]{1,${MAX_ID_LENGTH_CHARS}}`;

export type AllowedRequestKind = 'active_company' | 'user_setting' | 'read_query';

export interface AllowedNonGetRequest {
  readonly method: string;
  readonly pattern: RegExp;
  readonly kind: AllowedRequestKind;
  readonly reason: string;
}

const route = (path: string): RegExp => new RegExp(`^${API_PREFIX}${path}$`);

export const ALLOWED_NON_GET_REQUESTS: readonly AllowedNonGetRequest[] = [
  {
    method: 'PUT',
    pattern: route('context'),
    kind: 'active_company',
    reason: 'M3: choose the one company shown at a time. Changes the view, not a record.',
  },
  {
    method: 'DELETE',
    pattern: route('context'),
    kind: 'active_company',
    reason: 'M3, M11: clear the chosen company. Changes the view, not a record.',
  },
  {
    method: 'PUT',
    pattern: route(`reports/${ID}/favourite`),
    kind: 'user_setting',
    reason: "The user's own star on a report. Not a business record.",
  },
  {
    method: 'DELETE',
    pattern: route(`reports/${ID}/favourite`),
    kind: 'user_setting',
    reason: "The user's own star removed from a report. Not a business record.",
  },
  {
    method: 'POST',
    pattern: route(`reports/${ID}/opened`),
    kind: 'user_setting',
    reason: "The user's own recently-opened list. Not a business record.",
  },
  {
    method: 'PATCH',
    pattern: route(`reports/${ID}/preferences`),
    kind: 'user_setting',
    reason: "The user's own grid layout for a report. Not a business record.",
  },
  {
    method: 'POST',
    pattern: route(`reports/${ID}/options`),
    kind: 'read_query',
    reason: 'A read: filter choices. POST only carries the query. Server side to be confirmed.',
  },
  {
    method: 'POST',
    pattern: route(`reports/${ID}/search`),
    kind: 'read_query',
    reason: 'A read: run a report. POST only carries the filters. Server side to be confirmed.',
  },
  {
    method: 'POST',
    pattern: route(`snapshots/${ID}/page`),
    kind: 'read_query',
    reason: 'A read: another page of a loaded report. Server side to be confirmed.',
  },
  {
    method: 'POST',
    pattern: route(`snapshots/${ID}/group`),
    kind: 'read_query',
    reason: 'A read: group a loaded report. Server side to be confirmed.',
  },
  {
    method: 'POST',
    pattern: route(`snapshots/${ID}/drill`),
    kind: 'read_query',
    reason: 'A read: drill into a loaded report. Server side to be confirmed.',
  },
];

/**
 * True if the phone may send this request. Anything unclear is refused.
 * `method` undefined means GET, as in fetch.
 */
export function isRequestAllowedByReadOnlyPolicy(method: unknown, path: unknown): boolean {
  if (typeof path !== 'string') return false;
  let verb: string;
  if (method === undefined) {
    verb = 'GET';
  } else if (typeof method === 'string') {
    verb = method.toUpperCase();
  } else {
    return false;
  }
  if (SAFE_METHODS.has(verb)) return true;

  if (path.length > MAX_REQUEST_PATH_LENGTH_CHARS || CONTROL_CHARS_PATTERN.test(path)) {
    return false;
  }
  const clean = path.split(/[?#]/)[0] ?? '';
  if (!clean.startsWith(API_PREFIX)) return false;
  // No empty, dot or dot-dot segments, so a path cannot climb out of the named routes.
  const segments = clean.slice(1).split('/');
  if (segments.some((s) => s === '' || s === '.' || s === '..')) return false;
  return ALLOWED_NON_GET_REQUESTS.some(
    (entry) => entry.method === verb && entry.pattern.test(clean),
  );
}
