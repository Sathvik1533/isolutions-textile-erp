/** Report-boundary text checks. These do not replace response schema validation. */
const CONTROL_CHARACTERS = /[\u0000-\u001f\u007f-\u009f\u2028\u2029]/u;
const MAX_PAYLOAD_DEPTH = 32;

export function isReportText(value: unknown): value is string {
  if (typeof value !== 'string' || CONTROL_CHARACTERS.test(value)) return false;
  if (/^https?:/i.test(value)) {
    // Reject repaired URLs such as https:///path; URL() alone accepts them.
    if (!/^https?:\/\/[^/\s?#]+(?:[/?#]|$)/i.test(value)) return false;
    try {
      const url = new URL(value);
      const host = url.hostname.replace(/\.$/, '');
      const validHost =
        host.startsWith('[') ||
        host.split('.').every((label) => /^[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?$/i.test(label));
      return Boolean(host) && validHost && !url.username && !url.password;
    } catch {
      return false;
    }
  }
  return true;
}

export function isReportPayload(value: unknown, depth = 0): boolean {
  if (depth > MAX_PAYLOAD_DEPTH) return false;
  if (typeof value === 'string') return isReportText(value);
  if (Array.isArray(value)) return value.every((item) => isReportPayload(item, depth + 1));
  if (value !== null && typeof value === 'object') {
    return Object.entries(value).every(
      ([key, item]) => isReportText(key) && isReportPayload(item, depth + 1),
    );
  }
  return (
    value === null ||
    value === undefined ||
    typeof value === 'boolean' ||
    (typeof value === 'number' && Number.isFinite(value))
  );
}
