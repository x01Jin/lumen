import dns from 'node:dns/promises';
import { NetworkRequestError } from './network-errors';
import { isBlockedIp, validateProxyUrl } from './ssrf';

export const DEFAULT_TIMEOUT_MS = 30_000;
export const MAX_TIMEOUT_MS = 60_000;
export const MAX_PROXY_BYTES = 10 * 1024 * 1024; // 10 MB
export const MAX_IMAGE_BYTES = 15 * 1024 * 1024; // 15 MB
export const MAX_REDIRECTS = 5;
const TIMEOUT_POLL_MS = 10;

export const DEFAULT_DESKTOP_UA =
  'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Safari/537.36';

export const BLOCKED_REQUEST_HEADERS = new Set([
  'host',
  'connection',
  'content-length',
  'transfer-encoding',
  'keep-alive',
  'proxy-authenticate',
  'proxy-authorization',
  'te',
  'trailer',
  'upgrade',
  'x-forwarded-for',
  'x-forwarded-host',
  'x-real-ip',
]);

export type FetchImpl = (
  input: string,
  init?: RequestInit
) => Promise<globalThis.Response>;

/**
 * Resolves DNS for a URL hostname and rejects any private, loopback, link-local,
 * or metadata IP address to prevent SSRF and DNS rebinding attacks.
 */
export async function assertHostSafe(url: URL): Promise<void> {
  const hostname = url.hostname.replace(/^\[|\]$/g, '');
  if (isBlockedIp(hostname)) {
    throw new Error(`Blocked IP address: ${hostname}`);
  }
  let records: { address: string }[];
  try {
    records = await dns.lookup(hostname, { all: true, verbatim: true });
  } catch (err) {
    throw new Error(`DNS lookup failed for ${hostname}: ${(err as Error).message}`);
  }
  if (!records || records.length === 0) {
    throw new Error(`No DNS records found for ${hostname}`);
  }
  for (const rec of records) {
    if (isBlockedIp(rec.address)) {
      throw new Error(
        `Resolved IP ${rec.address} for ${hostname} is in a private or loopback range`
      );
    }
  }
}

export function sanitizeHeaders(
  raw: Record<string, string> | undefined
): Record<string, string> {
  const clean: Record<string, string> = {};
  if (!raw || typeof raw !== 'object') return clean;
  for (const [k, v] of Object.entries(raw)) {
    const cleanKey = k.replace(/[\r\n]/g, '').trim();
    const lower = cleanKey.toLowerCase();
    if (!lower || BLOCKED_REQUEST_HEADERS.has(lower)) continue;
    if (typeof v === 'string') {
      clean[cleanKey] = v.replace(/[\r\n]/g, '');
    }
  }
  return clean;
}

export function isBinaryContentType(contentType: string): boolean {
  const lower = contentType.toLowerCase();
  return (
    lower.startsWith('image/') ||
    lower.startsWith('application/octet-stream') ||
    lower.startsWith('audio/') ||
    lower.startsWith('font/')
  );
}

function abortReason(signal: AbortSignal): Error {
  return signal.reason instanceof Error
    ? signal.reason
    : new DOMException('The operation was aborted.', 'AbortError');
}

/**
 * Read at most maxBytes while a request deadline is still active. An
 * AbortSignal passed to fetch() also governs its response stream, but racing
 * the reader explicitly keeps the deadline enforceable for any stream source.
 */
export async function readBodyCapped(
  res: globalThis.Response,
  maxBytes: number,
  signal?: AbortSignal
): Promise<Buffer> {
  const contentLength = res.headers.get('content-length');
  if (contentLength && Number(contentLength) > maxBytes) {
    throw new Error(
      `Response exceeds maximum allowed size (${Math.round(maxBytes / 1024 / 1024)} MB)`
    );
  }
  if (signal?.aborted) throw abortReason(signal);
  if (!res.body) {
    const arr = await res.arrayBuffer();
    if (arr.byteLength > maxBytes) {
      throw new Error(
        `Response exceeds maximum allowed size (${Math.round(maxBytes / 1024 / 1024)} MB)`
      );
    }
    return Buffer.from(arr);
  }
  const reader = res.body.getReader();
  const chunks: Uint8Array[] = [];
  let total = 0;

  const readNext = (): Promise<ReadableStreamReadResult<Uint8Array>> => {
    if (!signal) return reader.read();
    if (signal.aborted) {
      void reader.cancel().catch(() => {});
      return Promise.reject(abortReason(signal));
    }
    return new Promise((resolve, reject) => {
      const onAbort = () => {
        void reader.cancel().catch(() => {});
        reject(abortReason(signal));
      };
      signal.addEventListener('abort', onAbort, { once: true });
      reader.read().then(
        (value) => {
          signal.removeEventListener('abort', onAbort);
          resolve(value);
        },
        (error) => {
          signal.removeEventListener('abort', onAbort);
          reject(signal.aborted ? abortReason(signal) : error);
        }
      );
    });
  };

  try {
    while (true) {
      const { done, value } = await readNext();
      if (done) break;
      if (value) {
        total += value.byteLength;
        if (total > maxBytes) {
          await reader.cancel();
          throw new Error(
            `Response exceeds maximum allowed size (${Math.round(maxBytes / 1024 / 1024)} MB)`
          );
        }
        chunks.push(value);
      }
    }
  } finally {
    reader.releaseLock();
  }
  return Buffer.concat(chunks);
}

/**
 * Performs an SSRF-validated HTTP fetch with manual per-hop redirect checking
 * and strict timeout enforcement. Accepts any fetch implementation (Node fetch
 * in Express server, or Electron's Chromium session.fetch in desktop builds).
 */
export interface SafeFetchResult {
  response: globalThis.Response;
  finalUrl: string;
  signal: AbortSignal;
  /** Must be called after the response body has been consumed or cancelled. */
  dispose: () => void;
}

export async function safeFetchWithRedirects(
  initialUrl: string,
  options: {
    method: string;
    headers: Record<string, string>;
    body?: string;
    timeoutMs: number;
    fetchImpl?: FetchImpl;
  }
): Promise<SafeFetchResult> {
  const fetcher: FetchImpl = options.fetchImpl ?? ((u, init) => fetch(u, init));
  const requestedTimeoutMs = Number(options.timeoutMs);
  const timeoutMs = Number.isFinite(requestedTimeoutMs)
    ? Math.min(MAX_TIMEOUT_MS, Math.max(1, requestedTimeoutMs))
    : DEFAULT_TIMEOUT_MS;
  let currentUrl = initialUrl;
  let method = options.method.toUpperCase();
  let body = options.body;
  const startedAt = Date.now();
  const controller = new AbortController();
  let timerActive = true;
  let timeoutError: NetworkRequestError | null = null;
  // A fixed-rate watchdog keeps the timer interval itself constant. The
  // bounded request deadline is compared against elapsed time.
  const timer = setInterval(() => {
    if (!timerActive || Date.now() - startedAt < timeoutMs) return;
    timerActive = false;
    clearInterval(timer);
    timeoutError = new NetworkRequestError({
      kind: 'timeout',
      url: currentUrl,
      elapsedMs: Date.now() - startedAt,
      timeoutMs,
    });
    controller.abort(timeoutError);
  }, TIMEOUT_POLL_MS);

  const dispose = () => {
    if (timerActive) {
      clearInterval(timer);
      timerActive = false;
    }
  };

  let handedOff = false;
  try {
    for (let hop = 0; hop <= MAX_REDIRECTS; hop++) {
      const check = validateProxyUrl(currentUrl);
      if (!check.valid || !check.url) {
        throw new Error(check.reason || 'Blocked URL');
      }
      await assertHostSafe(check.url);

      if (timeoutError) throw timeoutError;

      const res = await fetcher(check.url.toString(), {
        method,
        headers: options.headers,
        body: method === 'GET' || method === 'HEAD' ? undefined : body,
        redirect: 'manual',
        signal: controller.signal,
      });

      if (res.status >= 300 && res.status < 400) {
        const location = res.headers.get('location');
        if (!location) {
          handedOff = true;
          return {
            response: res,
            finalUrl: check.url.toString(),
            signal: controller.signal,
            dispose,
          };
        }
        if (hop === MAX_REDIRECTS) {
          throw new Error('Too many redirects');
        }
        await res.body?.cancel().catch(() => {});
        currentUrl = new URL(location, check.url).toString();
        if (
          res.status === 303 ||
          ((res.status === 301 || res.status === 302) && method === 'POST')
        ) {
          method = 'GET';
          body = undefined;
        }
        continue;
      }

      handedOff = true;
      return {
        response: res,
        finalUrl: check.url.toString(),
        signal: controller.signal,
        dispose,
      };
    }
    throw new Error('Too many redirects');
  } catch (err) {
    if (timeoutError) throw timeoutError;
    if (controller.signal.aborted && controller.signal.reason instanceof NetworkRequestError) {
      throw controller.signal.reason;
    }
    throw err;
  } finally {
    if (!handedOff) dispose();
  }
}

export function isBlockedNetworkErrorMessage(message: string): boolean {
  const lower = message.toLowerCase();
  return (
    lower.includes('blocked') ||
    lower.includes('private') ||
    lower.includes('loopback') ||
    lower.includes('too many redirects')
  );
}
