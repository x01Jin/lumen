import { protocol, session, type Session } from 'electron';
import { NetworkRequestError, serializeNetworkFailure } from '../src/lib/network-errors';
import {
  DEFAULT_DESKTOP_UA,
  DEFAULT_TIMEOUT_MS,
  MAX_IMAGE_BYTES,
  MAX_PROXY_BYTES,
  MAX_TIMEOUT_MS,
  assertHostSafe,
  isBinaryContentType,
  isBlockedNetworkErrorMessage,
  readBodyCapped,
  safeFetchWithRedirects,
  sanitizeHeaders,
} from '../src/lib/http-safety';
import { validateProxyUrl } from '../src/lib/ssrf';
import type { ProxyFetchResult, ProxyRequestOptions, ProxyResponse } from '../src/platform/types';
import { MEDIA_SCHEME, SOURCES_PARTITION } from './ipc-channels';

let cachedSourcesSession: Session | null = null;
let cachedCleanUa = DEFAULT_DESKTOP_UA;

function stripElectronTokens(ua: string): string {
  const cleaned = ua
    .replace(/\s+Electron\/[^\s]+/gi, '')
    .replace(/\s+lumen-reader\/[^\s]+/gi, '')
    .replace(/\s{2,}/g, ' ')
    .trim();
  return cleaned || DEFAULT_DESKTOP_UA;
}

export function getSourcesSession(): Session {
  if (cachedSourcesSession) return cachedSourcesSession;
  const ses = session.fromPartition(SOURCES_PARTITION);
  cachedCleanUa = stripElectronTokens(ses.getUserAgent());
  ses.setUserAgent(cachedCleanUa);
  cachedSourcesSession = ses;
  return ses;
}

export function getSourcesUserAgent(): string {
  getSourcesSession();
  return cachedCleanUa;
}

export async function clearSourceSession(origin?: string): Promise<void> {
  const ses = getSourcesSession();
  if (origin) {
    const check = validateProxyUrl(origin);
    if (!check.valid || !check.url) throw new Error(check.reason || 'Invalid origin URL');
    await ses.clearStorageData({ origin: check.url.origin });
    return;
  }
  await ses.clearStorageData();
  await ses.clearCache();
}

export async function proxyFetchViaSession(options: ProxyRequestOptions): Promise<ProxyResponse> {
  const startedAt = Date.now();
  const rawUrl = typeof options?.url === 'string' ? options.url : '';
  const check = validateProxyUrl(rawUrl);
  if (!check.valid || !check.url) {
    throw new Error(
      check.reason || 'Blocked or invalid URL (only public http/https URLs are allowed).'
    );
  }
  await assertHostSafe(check.url);

  const method =
    typeof options?.method === 'string' ? options.method.toUpperCase().slice(0, 12) : 'GET';
  const reqHeaders = sanitizeHeaders(options?.headers);

  // Align User-Agent with Electron's Chromium BrowserWindow session unless the user explicitly
  // set a custom per-source override (different from the default fallback UA).
  const existingUaKey = Object.keys(reqHeaders).find((k) => k.toLowerCase() === 'user-agent');
  const sessionUa = getSourcesUserAgent();
  if (!existingUaKey) {
    reqHeaders['User-Agent'] = sessionUa;
  } else if (reqHeaders[existingUaKey] === DEFAULT_DESKTOP_UA) {
    reqHeaders[existingUaKey] = sessionUa;
  }

  const timeoutMs = Math.min(
    MAX_TIMEOUT_MS,
    Math.max(1000, Number(options?.timeout) || DEFAULT_TIMEOUT_MS)
  );
  const ses = getSourcesSession();
  const body =
    options?.body !== undefined && method !== 'GET' && method !== 'HEAD'
      ? typeof options.body === 'string'
        ? options.body
        : JSON.stringify(options.body)
      : undefined;

  try {
    const fetched = await safeFetchWithRedirects(check.url.toString(), {
      method,
      headers: reqHeaders,
      body,
      timeoutMs,
      fetchImpl: (url, fetchInit) =>
        ses.fetch(url, {
          ...(fetchInit as Parameters<Session['fetch']>[1]),
          credentials: 'include',
        }),
    });

    try {
      const { response, finalUrl, signal } = fetched;
      const contentType = response.headers.get('content-type') || '';
      // Keep the request timer active until the complete body has been read.
      const buf = await readBodyCapped(response, MAX_PROXY_BYTES, signal);
      const outHeaders: Record<string, string> = {};
      response.headers.forEach((v, k) => {
        outHeaders[k] = v;
      });

      const binary = isBinaryContentType(contentType);
      return {
        status: response.status,
        ok: response.ok,
        url: finalUrl,
        headers: outHeaders,
        body: binary ? buf.toString('base64') : buf.toString('utf8'),
        isBase64: binary,
      };
    } finally {
      fetched.dispose();
    }
  } catch (err) {
    if (err instanceof NetworkRequestError) throw err;
    const msg = err instanceof Error ? err.message : 'Network fetch error';
    if (isBlockedNetworkErrorMessage(msg)) {
      throw new NetworkRequestError({
        kind: 'blocked',
        message: msg,
        url: check.url.toString(),
        elapsedMs: Date.now() - startedAt,
      });
    }
    throw new NetworkRequestError({
      kind: 'network',
      message: 'Could not reach the source. Check your connection and try again.',
      url: check.url.toString(),
      elapsedMs: Date.now() - startedAt,
    });
  }
}

/**
 * IPC entry point. Electron rejects invoke() with only an Error's message, so
 * return a serializable discriminated union instead. HTTP responses, including
 * confirmed challenges, remain in the success envelope for the caller to
 * inspect; transport timeouts and blocked addresses become typed errors.
 */
export async function proxyFetchForIpc(options: ProxyRequestOptions): Promise<ProxyFetchResult> {
  const startedAt = Date.now();
  try {
    return { ok: true, response: await proxyFetchViaSession(options) };
  } catch (err) {
    const msg = err instanceof Error ? err.message : String(err || '');
    if (isBlockedNetworkErrorMessage(msg) && !(err instanceof NetworkRequestError)) {
      return {
        ok: false,
        error: new NetworkRequestError({
          kind: 'blocked',
          message: msg,
          url: typeof options?.url === 'string' ? options.url : undefined,
          elapsedMs: Date.now() - startedAt,
        }).toDetails(),
      };
    }
    return {
      ok: false,
      error: serializeNetworkFailure(err, {
        url: typeof options?.url === 'string' ? options.url : undefined,
        elapsedMs: Date.now() - startedAt,
      }),
    };
  }
}

export function registerMediaProtocol(): void {
  const ses = getSourcesSession();

  protocol.handle(MEDIA_SCHEME, async (request) => {
    try {
      const reqUrl = new URL(request.url);
      const targetUrl = reqUrl.searchParams.get('url') || '';
      const check = validateProxyUrl(targetUrl);
      if (!check.valid || !check.url) {
        return new Response('Invalid or blocked image URL', { status: 400 });
      }
      await assertHostSafe(check.url);

      let extraHeaders: Record<string, string> = {};
      const hParam = reqUrl.searchParams.get('h');
      if (hParam) {
        try {
          const decoded = Buffer.from(hParam, 'base64').toString('utf8');
          const parsedHeaders = JSON.parse(decoded) as unknown;
          if (parsedHeaders && typeof parsedHeaders === 'object') {
            extraHeaders = sanitizeHeaders(parsedHeaders as Record<string, string>);
          }
        } catch {
          // Ignore malformed header overrides
        }
      }

      if (!Object.keys(extraHeaders).some((k) => k.toLowerCase() === 'user-agent')) {
        extraHeaders['User-Agent'] = getSourcesUserAgent();
      }
      if (!Object.keys(extraHeaders).some((k) => k.toLowerCase() === 'referer')) {
        extraHeaders['Referer'] = check.url.origin + '/';
      }

      const fetched = await safeFetchWithRedirects(check.url.toString(), {
        method: 'GET',
        headers: extraHeaders,
        timeoutMs: DEFAULT_TIMEOUT_MS,
        fetchImpl: (url, fetchInit) =>
          ses.fetch(url, {
            ...(fetchInit as Parameters<Session['fetch']>[1]),
            credentials: 'include',
          }),
      });

      try {
        const { response, signal } = fetched;
        if (!response.ok) {
          return new Response('Image upstream error', { status: response.status });
        }

        const buf = await readBodyCapped(response, MAX_IMAGE_BYTES, signal);
        const contentType = response.headers.get('content-type') || 'application/octet-stream';
        return new Response(new Uint8Array(buf), {
          status: 200,
          headers: {
            'Content-Type': contentType,
            'Cache-Control': 'public, max-age=86400',
            'X-Content-Type-Options': 'nosniff',
          },
        });
      } finally {
        fetched.dispose();
      }
    } catch {
      return new Response('Image fetch failed', { status: 502 });
    }
  });
}
