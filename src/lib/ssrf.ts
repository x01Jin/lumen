/**
 * Pure URL and IP validation utilities for SSRF protection on the proxy server.
 * Blocks non-http(s) protocols, localhost/internal hostnames, and all loopback,
 * private, link-local, carrier-grade NAT, unspecified, and multicast IP ranges.
 */

export interface UrlValidationResult {
  valid: boolean;
  url?: URL;
  reason?: string;
}

const BLOCKED_HOSTNAMES = new Set([
  'localhost',
  'localhost.localdomain',
  'ip6-localhost',
  'ip6-loopback',
  'metadata.google.internal',
  'metadata.goog',
  'instance-data',
]);

export function parseIpv4(ip: string): [number, number, number, number] | null {
  const parts = ip.split('.');
  if (parts.length !== 4) return null;
  const nums: number[] = [];
  for (const part of parts) {
    if (!/^\d{1,3}$/.test(part)) return null;
    if (part.length > 1 && part.startsWith('0')) return null;
    const n = Number(part);
    if (n < 0 || n > 255) return null;
    nums.push(n);
  }
  return [nums[0], nums[1], nums[2], nums[3]];
}

export function isBlockedIpv4(ip: string): boolean {
  const octets = parseIpv4(ip);
  if (!octets) return false;
  const [a, b, c] = octets;

  // 0.0.0.0/8 (unspecified / "this" network)
  if (a === 0) return true;
  // 10.0.0.0/8 (RFC1918 private)
  if (a === 10) return true;
  // 100.64.0.0/10 (RFC6598 Carrier-grade NAT)
  if (a === 100 && b >= 64 && b <= 127) return true;
  // 127.0.0.0/8 (Loopback)
  if (a === 127) return true;
  // 169.254.0.0/16 (Link-local & cloud metadata)
  if (a === 169 && b === 254) return true;
  // 172.16.0.0/12 (RFC1918 private)
  if (a === 172 && b >= 16 && b <= 31) return true;
  // 192.0.0.0/24 (IETF protocol assignments)
  if (a === 192 && b === 0 && c === 0) return true;
  // 192.0.2.0/24 (TEST-NET-1)
  if (a === 192 && b === 0 && c === 2) return true;
  // 192.168.0.0/16 (RFC1918 private)
  if (a === 192 && b === 168) return true;
  // 198.18.0.0/15 (Benchmarking)
  if (a === 198 && (b === 18 || b === 19)) return true;
  // 224.0.0.0/4 (Multicast) and 240.0.0.0/4 (Reserved / Broadcast)
  if (a >= 224) return true;

  return false;
}

function expandIpv6(raw: string): number[] | null {
  const cleaned = raw.replace(/^\[|\]$/g, '').split('%')[0].toLowerCase();
  // Handle IPv4-mapped IPv6 like ::ffff:127.0.0.1
  const lastColon = cleaned.lastIndexOf(':');
  let work = cleaned;
  if (lastColon !== -1 && cleaned.slice(lastColon + 1).includes('.')) {
    const v4 = parseIpv4(cleaned.slice(lastColon + 1));
    if (!v4) return null;
    const hi = ((v4[0] << 8) | v4[1]).toString(16);
    const lo = ((v4[2] << 8) | v4[3]).toString(16);
    work = `${cleaned.slice(0, lastColon)}:${hi}:${lo}`;
  }

  const halves = work.split('::');
  if (halves.length > 2) return null;

  const parseGroups = (part: string): number[] | null => {
    if (!part) return [];
    const groups = part.split(':');
    const out: number[] = [];
    for (const g of groups) {
      if (!/^[0-9a-f]{1,4}$/.test(g)) return null;
      out.push(parseInt(g, 16));
    }
    return out;
  };

  const left = parseGroups(halves[0]);
  if (!left) return null;

  if (halves.length === 1) {
    return left.length === 8 ? left : null;
  }

  const right = parseGroups(halves[1]);
  if (!right) return null;

  const missing = 8 - (left.length + right.length);
  if (missing < 1) return null;
  return [...left, ...Array<number>(missing).fill(0), ...right];
}

export function isBlockedIpv6(ip: string): boolean {
  const groups = expandIpv6(ip);
  if (!groups) return false;

  const allZero = groups.every((g) => g === 0);
  if (allZero) return true; // :: unspecified

  // ::1 loopback
  if (groups.slice(0, 7).every((g) => g === 0) && groups[7] === 1) return true;

  // ::ffff:0:0/96 IPv4-mapped IPv6
  if (
    groups.slice(0, 5).every((g) => g === 0) &&
    groups[5] === 0xffff
  ) {
    const v4 = `${groups[6] >> 8}.${groups[6] & 0xff}.${groups[7] >> 8}.${groups[7] & 0xff}`;
    return isBlockedIpv4(v4);
  }

  // 64:ff9b::/96 NAT64 embedded IPv4
  if (
    groups[0] === 0x0064 &&
    groups[1] === 0xff9b &&
    groups.slice(2, 6).every((g) => g === 0)
  ) {
    const v4 = `${groups[6] >> 8}.${groups[6] & 0xff}.${groups[7] >> 8}.${groups[7] & 0xff}`;
    return isBlockedIpv4(v4);
  }

  // fc00::/7 Unique Local Addresses (fc00..fdff)
  if ((groups[0] & 0xfe00) === 0xfc00) return true;

  // fe80::/10 Link-local
  if ((groups[0] & 0xffc0) === 0xfe80) return true;

  // fec0::/10 Deprecated site-local
  if ((groups[0] & 0xffc0) === 0xfec0) return true;

  // ff00::/8 Multicast
  if ((groups[0] & 0xff00) === 0xff00) return true;

  return false;
}

export function isBlockedIp(ip: string): boolean {
  const trimmed = ip.trim().replace(/^\[|\]$/g, '');
  if (parseIpv4(trimmed)) return isBlockedIpv4(trimmed);
  if (trimmed.includes(':')) return isBlockedIpv6(trimmed);
  return false;
}

export function validateProxyUrl(rawUrl: string): UrlValidationResult {
  if (!rawUrl || typeof rawUrl !== 'string') {
    return { valid: false, reason: 'URL is required' };
  }
  let parsed: URL;
  try {
    parsed = new URL(rawUrl);
  } catch {
    return { valid: false, reason: 'Invalid URL format' };
  }

  if (parsed.protocol !== 'http:' && parsed.protocol !== 'https:') {
    return { valid: false, reason: `Protocol "${parsed.protocol}" is not allowed; use http or https` };
  }

  const hostname = parsed.hostname.toLowerCase().replace(/\.$/, '');
  if (!hostname) {
    return { valid: false, reason: 'Missing hostname' };
  }

  if (
    BLOCKED_HOSTNAMES.has(hostname) ||
    hostname.endsWith('.localhost') ||
    hostname.endsWith('.local') ||
    hostname.endsWith('.internal')
  ) {
    return { valid: false, reason: `Host "${hostname}" is blocked` };
  }

  // Block integer/hex/octal IP obfuscation like http://2130706433 or http://0x7f000001
  if (/^\d+$/.test(hostname) || /^0x[0-9a-f]+$/i.test(hostname)) {
    return { valid: false, reason: 'Numeric IP hostnames are blocked' };
  }

  const unwrapped = hostname.replace(/^\[|\]$/g, '');
  if (isBlockedIp(unwrapped)) {
    return { valid: false, reason: `IP address "${unwrapped}" is in a blocked private or loopback range` };
  }

  return { valid: true, url: parsed };
}
