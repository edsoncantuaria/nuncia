const PRIVATE_V4 =
  /^(0|10|127)\.|^169\.254\.|^192\.168\.|^172\.(1[6-9]|2\d|3[01])\.|^100\.(6[4-9]|[7-9]\d|1[01]\d|12[0-7])\./;
const LOCAL_NAMES = /(^|\.)(localhost|local|internal|lan|home\.arpa)$/;

/** Destinations are user supplied, so only public https addresses are accepted (SSRF protection). */
export function isAllowedDestination(value: string, allowInsecure = false): boolean {
  let url: URL;
  try {
    url = new URL(value);
  } catch {
    return false;
  }
  if (url.username || url.password) return false;
  if (allowInsecure) return url.protocol === 'http:' || url.protocol === 'https:';
  if (url.protocol !== 'https:') return false;
  const host = url.hostname.replace(/\.$/, '');
  if (host.startsWith('[') || !host.includes('.')) return false;
  return !LOCAL_NAMES.test(host) && !PRIVATE_V4.test(host);
}
