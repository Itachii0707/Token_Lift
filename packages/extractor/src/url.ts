import dns from 'node:dns';
import dnsPromises from 'node:dns/promises';
import net from 'node:net';
import { Agent, fetch as undiciFetch } from 'undici';

const BLOCKED_HOSTNAMES = new Set([
  'localhost',
  'localhost.localdomain',
  'metadata.google.internal',
  'metadata.goog',
  '169.254.169.254',
]);

function ipv4ToInt(ip: string): number {
  const parts = ip.split('.').map(Number);
  return ((parts[0] << 24) >>> 0) + (parts[1] << 16) + (parts[2] << 8) + parts[3];
}

function inCidr4(ipInt: number, base: string, prefixLen: number): boolean {
  const baseInt = ipv4ToInt(base);
  const mask = prefixLen === 0 ? 0 : (~0 << (32 - prefixLen)) >>> 0;
  return (ipInt & mask) === (baseInt & mask);
}

/**
 * Checks whether an IPv4 or IPv6 address belongs to a private, loopback, link-local,
 * CGNAT, or reserved network range that must never be reached by the scraper.
 */
export function isBlockedIp(rawIp: string): boolean {
  const ip = rawIp.trim().toLowerCase().replace(/^\[|\]$/g, '').split('%')[0];
  if (!ip) return true;

  const ipType = net.isIP(ip);
  if (ipType === 4) {
    const num = ipv4ToInt(ip);
    return (
      inCidr4(num, '0.0.0.0', 8) || // Current network
      inCidr4(num, '10.0.0.0', 8) || // RFC1918
      inCidr4(num, '100.64.0.0', 10) || // CGNAT
      inCidr4(num, '127.0.0.0', 8) || // Loopback
      inCidr4(num, '169.254.0.0', 16) || // Link-local / Cloud metadata
      inCidr4(num, '172.16.0.0', 12) || // RFC1918
      inCidr4(num, '192.0.0.0', 24) || // IETF protocol assignments
      inCidr4(num, '192.0.2.0', 24) || // TEST-NET-1
      inCidr4(num, '192.168.0.0', 16) || // RFC1918
      inCidr4(num, '198.18.0.0', 15) || // Benchmark
      inCidr4(num, '198.51.100.0', 24) || // TEST-NET-2
      inCidr4(num, '203.0.113.0', 24) || // TEST-NET-3
      inCidr4(num, '224.0.0.0', 4) || // Multicast
      inCidr4(num, '240.0.0.0', 4) // Reserved
    );
  }

  if (ipType === 6) {
    if (ip === '::' || ip === '::1') return true;
    // IPv4-mapped IPv6 e.g. ::ffff:127.0.0.1 or ::ffff:7f00:1
    if (ip.startsWith('::ffff:')) {
      const tail = ip.slice(7);
      if (net.isIP(tail) === 4) return isBlockedIp(tail);
      const hexGroups = tail.split(':');
      if (hexGroups.length === 2) {
        const hi = parseInt(hexGroups[0], 16);
        const lo = parseInt(hexGroups[1], 16);
        if (!Number.isNaN(hi) && !Number.isNaN(lo)) {
          const v4 = `${(hi >> 8) & 255}.${hi & 255}.${(lo >> 8) & 255}.${lo & 255}`;
          return isBlockedIp(v4);
        }
      }
      return true;
    }
    // Unique local (fc00::/7) and link-local (fe80::/10) and multicast (ff00::/8)
    const firstWord = parseInt(ip.split(':')[0] || '0', 16);
    if ((firstWord & 0xfe00) === 0xfc00) return true;
    if ((firstWord & 0xffc0) === 0xfe80) return true;
    if ((firstWord & 0xff00) === 0xff00) return true;
    return false;
  }

  return true;
}

/**
 * Validates syntax and hostname rules for a user-supplied URL before any DNS or HTTP activity.
 */
export function validatePublicUrl(rawInput: string): URL {
  const trimmed = rawInput.trim();
  if (!trimmed) {
    throw new Error('Please enter a website URL.');
  }

  const withScheme = /^[a-zA-Z][a-zA-Z0-9+.-]*:\/\//.test(trimmed)
    ? trimmed
    : `https://${trimmed}`;

  let parsed: URL;
  try {
    parsed = new URL(withScheme);
  } catch {
    throw new Error('Invalid URL format. Please enter a valid public web address.');
  }

  if (parsed.protocol !== 'http:' && parsed.protocol !== 'https:') {
    throw new Error('Only public http:// and https:// URLs are supported.');
  }

  if (parsed.port && parsed.port !== '80' && parsed.port !== '443') {
    throw new Error('Only standard HTTP (80) and HTTPS (443) ports are allowed.');
  }

  if (parsed.username || parsed.password) {
    throw new Error('URLs with embedded credentials are not allowed.');
  }

  const host = parsed.hostname.toLowerCase();
  if (!host || BLOCKED_HOSTNAMES.has(host)) {
    throw new Error('Local or internal hostnames cannot be scanned.');
  }

  if (
    host.endsWith('.local') ||
    host.endsWith('.internal') ||
    host.endsWith('.localhost') ||
    host.endsWith('.arpa')
  ) {
    throw new Error('Private network domains cannot be scanned.');
  }

  const bareHost = host.replace(/^\[|\]$/g, '');
  if (net.isIP(bareHost) !== 0 && isBlockedIp(bareHost)) {
    throw new Error('Private, loopback, or metadata IP addresses cannot be scanned.');
  }

  // Reject single-label non-public hosts (e.g. http://redis or http://intranet)
  if (!host.includes('.') && net.isIP(bareHost) === 0) {
    throw new Error('Please provide a public domain name (for example, stripe.com).');
  }

  return parsed;
}

export type DnsLookupFn = (
  hostname: string,
  options: { all: true }
) => Promise<Array<{ address: string; family: number }>>;

const defaultLookup: DnsLookupFn = (hostname, options) => dnsPromises.lookup(hostname, options);

/**
 * Resolves DNS and guarantees that every returned IP address is public.
 */
export async function assertSafePublicDestination(
  rawInput: string,
  lookupFn: DnsLookupFn = defaultLookup
): Promise<{ url: URL; addresses: string[] }> {
  const url = validatePublicUrl(rawInput);
  const host = url.hostname.replace(/^\[|\]$/g, '');

  if (net.isIP(host) !== 0) {
    if (isBlockedIp(host)) {
      throw new Error('Target IP address is in a blocked private or reserved range.');
    }
    return { url, addresses: [host] };
  }

  let records: Array<{ address: string; family: number }>;
  try {
    records = await lookupFn(host, { all: true });
  } catch {
    throw new Error(`Could not resolve domain "${host}". Check the URL and try again.`);
  }

  if (!records.length) {
    throw new Error(`No DNS records found for "${host}".`);
  }

  for (const record of records) {
    if (isBlockedIp(record.address)) {
      throw new Error(`Blocked target "${host}" because it resolves to a private network address.`);
    }
  }

  return {
    url,
    addresses: records.map((r) => r.address),
  };
}

export interface PinnedFetchInit {
  method?: string;
  headers?: Record<string, string>;
  body?: string;
  signal?: AbortSignal;
  redirect?: 'follow' | 'manual' | 'error';
}

/**
 * Fetches a public URL with the connection pinned to the exact IP addresses that
 * `assertSafePublicDestination` just validated. This closes the DNS-rebinding
 * TOCTOU window where a second resolution (inside fetch) could point at a
 * private/metadata address. TLS still uses the URL hostname for SNI/verification.
 * Callers handling redirects must call this per hop (each hop re-validates).
 */
export async function fetchPublicPinned(
  rawUrl: string,
  init: PinnedFetchInit = {}
): Promise<Response> {
  const { url, addresses } = await assertSafePublicDestination(rawUrl);
  const allowed = new Set(addresses);
  const agent = new Agent({
    connect: {
      lookup: (hostname, options, callback) => {
        // IP-literal hosts skip DNS entirely and were already validated above.
        if (net.isIP(hostname) !== 0) {
          if (allowed.has(hostname)) {
            const family = net.isIP(hostname);
            if (typeof options === 'object' && options !== null && 'all' in options && (options as { all?: boolean }).all) {
              (callback as (err: null, addresses: Array<{ address: string; family: number }>) => void)(null, [
                { address: hostname, family },
              ]);
            } else {
              (callback as (err: null, address: string, family: number) => void)(null, hostname, family);
            }
          } else {
            (callback as (err: Error) => void)(new Error(`Blocked pinned fetch to unvalidated IP ${hostname}`));
          }
          return;
        }
        dns.lookup(hostname, { all: true, verbatim: true }, (err, records) => {
          if (err) {
            (callback as (err: Error) => void)(err);
            return;
          }
          const list = (records as Array<{ address: string; family: number }>).filter((record) =>
            allowed.has(record.address)
          );
          if (list.length === 0) {
            (callback as (err: Error) => void)(
              new Error(`Blocked fetch to "${hostname}": no validated public addresses remain.`)
            );
            return;
          }
          if (typeof options === 'object' && options !== null && 'all' in options && (options as { all?: boolean }).all) {
            (callback as (err: null, addresses: Array<{ address: string; family: number }>) => void)(null, list);
          } else {
            (callback as (err: null, address: string, family: number) => void)(
              null,
              list[0].address,
              list[0].family
            );
          }
        });
      },
    },
  });
  try {
    return (await undiciFetch(url, {
      method: init.method,
      headers: init.headers,
      body: init.body,
      signal: init.signal,
      redirect: init.redirect ?? 'follow',
      dispatcher: agent,
    })) as unknown as Response;
  } finally {
    // Graceful, non-blocking: Agent.close() waits for in-flight requests (body
    // streaming by the caller) to finish, then releases the pinned connections.
    void agent.close().catch(() => {});
  }
}

const TRACKING_PARAM_RE = /^(utm_[a-z0-9_]+|fbclid|gclid|msclkid|mc_cid|mc_eid)$/i;

/**
 * Normalizes a public URL for deduplication and reuse lookups by lowercasing host,
 * stripping hash fragments and tracking parameters, and trimming trailing slashes.
 */
export function normalizeExtractionUrl(rawInput: string): string {
  const parsed = validatePublicUrl(rawInput);
  parsed.hash = '';
  for (const key of Array.from(parsed.searchParams.keys())) {
    if (TRACKING_PARAM_RE.test(key)) {
      parsed.searchParams.delete(key);
    }
  }
  parsed.searchParams.sort();
  if (parsed.pathname.length > 1 && parsed.pathname.endsWith('/')) {
    parsed.pathname = parsed.pathname.replace(/\/+$/, '');
  }
  return parsed.toString();
}
