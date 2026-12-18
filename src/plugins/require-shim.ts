import * as cheerio from 'cheerio';
import * as htmlparser2 from 'htmlparser2';
import dayjs from 'dayjs';
import qs from 'qs';
import * as nobleAes from '@noble/ciphers/aes.js';
import * as nobleChacha from '@noble/ciphers/chacha.js';
import * as nobleUtils from '@noble/ciphers/utils.js';
import * as nobleWebcrypto from '@noble/ciphers/webcrypto.js';
import { isConfirmedChallengeResponse } from '../lib/source-response';
import type { WebviewFetchOptions } from '../platform/types';

function createBrowserUrlencode() {
  const encode = (str: string, _charset?: string): string => {
    return encodeURIComponent(String(str ?? ''));
  };

  const decode = (str: string, charset?: string): string => {
    const input = String(str ?? '').replace(/\+/g, ' ');
    if (!charset || /^utf-?8$/i.test(charset)) {
      try {
        return decodeURIComponent(input);
      } catch {
        return input;
      }
    }
    try {
      const bytes: number[] = [];
      for (let i = 0; i < input.length; i++) {
        if (input[i] === '%' && i + 2 < input.length) {
          const hex = input.slice(i + 1, i + 3);
          if (/^[0-9a-f]{2}$/i.test(hex)) {
            bytes.push(parseInt(hex, 16));
            i += 2;
            continue;
          }
        }
        bytes.push(input.charCodeAt(i) & 0xff);
      }
      return new TextDecoder(charset).decode(new Uint8Array(bytes));
    } catch {
      try {
        return decodeURIComponent(input);
      } catch {
        return input;
      }
    }
  };

  const parse = (query: string, opts?: { charset?: string }): Record<string, string | string[]> => {
    const out: Record<string, string | string[]> = {};
    const clean = String(query ?? '').replace(/^\?/, '');
    if (!clean) return out;
    for (const part of clean.split('&')) {
      if (!part) continue;
      const eq = part.indexOf('=');
      const k = decode(eq >= 0 ? part.slice(0, eq) : part, opts?.charset);
      const v = decode(eq >= 0 ? part.slice(eq + 1) : '', opts?.charset);
      const prev = out[k];
      if (prev === undefined) out[k] = v;
      else if (Array.isArray(prev)) prev.push(v);
      else out[k] = [prev, v];
    }
    return out;
  };

  const stringify = (obj: Record<string, unknown>, opts?: { charset?: string }): string => {
    const pairs: string[] = [];
    for (const [k, v] of Object.entries(obj || {})) {
      if (v === undefined) continue;
      if (Array.isArray(v)) {
        for (const item of v) {
          pairs.push(`${encode(k, opts?.charset)}=${encode(String(item ?? ''), opts?.charset)}`);
        }
      } else {
        pairs.push(`${encode(k, opts?.charset)}=${encode(String(v ?? ''), opts?.charset)}`);
      }
    }
    return pairs.join('&');
  };

  const fn = Object.assign(
    (str: string, charset?: string) => encode(str, charset),
    { encode, decode, parse, stringify }
  );
  return Object.assign(fn, { default: fn });
}

const urlencode = createBrowserUrlencode();

export interface HostFetchRequest {
  url: string;
  method: string;
  headers: Record<string, string>;
  body?: string;
  timeout: number;
}

export interface HostFetchResponse {
  status: number;
  ok: boolean;
  url: string;
  headers: Record<string, string>;
  body: string;
  isBase64?: boolean;
}

export interface HostWebviewFetchResponse {
  ok: boolean;
  title: string;
  html: string;
  url: string;
  cookies: string;
}

export interface ShimContext {
  pluginId: string;
  proxyBaseUrl: string;
  timeoutMs: number;
  defaultUserAgent: string;
  customCookie?: string;
  customUserAgent?: string;
  storageMap: Map<string, string>;
  onStorageSet: (key: string, value: string) => void;
  onStorageDelete: (key: string) => void;
  hostFetch?: (req: HostFetchRequest) => Promise<HostFetchResponse>;
  hostWebviewFetch?: (
    url: string,
    options?: WebviewFetchOptions
  ) => Promise<HostWebviewFetchResponse>;
}

export class SourceBlockedError extends Error {
  readonly isBlocked = true;
  readonly status: number;
  readonly url: string;
  constructor(url: string, status: number) {
    super(`This source blocked the request (HTTP ${status})`);
    this.name = 'SourceBlockedError';
    this.status = status;
    this.url = url;
  }
}

export const FilterTypes = {
  TextInput: 'Text',
  Picker: 'Picker',
  CheckboxGroup: 'Checkbox',
  Switch: 'Switch',
  ExcludableCheckboxGroup: 'XCheckbox',
} as const;

export const NovelStatus = {
  Unknown: 'Unknown',
  Ongoing: 'Ongoing',
  Completed: 'Completed',
  Licensed: 'Licensed',
  PublishingFinished: 'Publishing Finished',
  Cancelled: 'Cancelled',
  OnHiatus: 'On Hiatus',
  STUB: 'STUB',
  Inactive: 'Inactive',
} as const;

export const PluginError = {
  Captcha: 'Captcha error, please open in webview',
  Cloudflare: 'Cloudflare is blocking requests. Try again later.',
  RateLimited: 'Too many requests (429). Please try again later.',
  NotFound: 'Content not found (404), it may have been removed from this source.',
  NovelNotFound: 'Novel not found (404), it may have been removed from this source.',
  ChapterNotFound: 'Chapter not found (404), it may have been removed from this source.',
  AuthRequired: 'Authentication required. Please log in via WebView.',
  EmptyContent: 'No readable content was found.',
  InvalidResponse: 'Invalid response from source.',
  NetworkError: 'Could not reach site, please try to open in webview.',
} as const;

export type PluginErrorCode = (typeof PluginError)[keyof typeof PluginError];

export interface PluginErrorInstance extends Error {
  code: PluginErrorCode;
  status?: number;
  url?: string;
  isBlocked?: boolean;
}

const PLUGIN_ERROR_CODES: readonly string[] = Object.values(PluginError);

const STATUS_TO_CODE: Record<number, PluginErrorCode> = {
  401: PluginError.AuthRequired,
  403: PluginError.Cloudflare,
  404: PluginError.NotFound,
  429: PluginError.RateLimited,
  503: PluginError.Cloudflare,
};

const CHALLENGE_TITLES = [
  'bot verification',
  'you are being redirected...',
  'un instant...',
  'one moment...',
  'just a moment...',
  'redirecting...',
  'attention required! | cloudflare',
];

const APP_STORE_URL_REGEX = /^https?:\/\/(?:play\.google\.com|apps\.apple\.com)(?:[/?#]|$)/i;

function getHostnameBase(url: string): string {
  const match = url.match(/^https?:\/\/([^/?#]+)/i);
  const host = (match ? match[1] : '').toLowerCase().replace(/^www\./, '');
  if (!host) return '';
  const parts = host.split('.');
  if (parts.length > 1) parts.pop();
  return parts.join('.');
}

function createPluginError(
  code: PluginErrorCode,
  options?: { status?: number; message?: string; url?: string }
): PluginErrorInstance {
  const err = new Error(options?.message || code) as PluginErrorInstance;
  err.name = 'PluginError';
  err.code = code;
  if (options?.status !== undefined) err.status = options.status;
  if (options?.url) err.url = options.url;
  if (code === PluginError.Captcha || code === PluginError.AuthRequired) {
    err.isBlocked = true;
  }
  return err;
}

function httpError(status: number, message?: string, url?: string): PluginErrorInstance {
  const code = STATUS_TO_CODE[status] ?? PluginError.NetworkError;
  const fallbackMessage =
    code === PluginError.NetworkError && status
      ? `Could not reach site (${status}), please try to open in webview.`
      : code;
  return createPluginError(code, { status, message: message || fallbackMessage, url });
}

function isChallengeHtml(html: string, requestUrl?: string, responseUrl?: string): boolean {
  if (responseUrl && APP_STORE_URL_REGEX.test(responseUrl)) return false;
  if (requestUrl && responseUrl) {
    const reqHost = getHostnameBase(requestUrl);
    const resHost = getHostnameBase(responseUrl);
    if (reqHost && resHost && reqHost !== resHost) return true;
  }
  const titleMatch = html.match(/<title[^>]*>([^<]*)<\/title>/i);
  const title = titleMatch ? titleMatch[1].trim().toLowerCase() : '';
  if (!title) return false;
  return CHALLENGE_TITLES.includes(title) || /\bcloudflare\b/i.test(title);
}

const pluginErrorLib = {
  PluginError,
  createPluginError,
  httpError,
  checkResponse(
    response: { ok: boolean; status: number; url?: string },
    options?: { search?: boolean; notFoundCode?: PluginErrorCode; message?: string }
  ) {
    if (response.ok || (options?.search && response.status === 404)) {
      return response;
    }
    if (response.status === 404 && options?.notFoundCode) {
      throw createPluginError(options.notFoundCode, {
        status: response.status,
        message: options.message,
        url: response.url || undefined,
      });
    }
    throw httpError(response.status, options?.message, response.url || undefined);
  },
  isChallengeHtml,
  assertNoChallenge(
    html: string,
    requestUrl?: string,
    responseUrl?: string,
    message?: string
  ): void {
    if (responseUrl && APP_STORE_URL_REGEX.test(responseUrl)) {
      throw createPluginError(PluginError.InvalidResponse, {
        message: message || 'Site redirected to an app store; content is unavailable on the web.',
        url: responseUrl,
      });
    }
    if (isChallengeHtml(html, requestUrl, responseUrl)) {
      throw createPluginError(PluginError.Captcha, {
        status: 403,
        message,
        url: responseUrl || requestUrl,
      });
    }
  },
  isPluginError(error: unknown): error is PluginErrorInstance {
    if (!(error instanceof Error)) return false;
    const code = (error as Partial<PluginErrorInstance>).code;
    return typeof code === 'string' && PLUGIN_ERROR_CODES.includes(code);
  },
};

export const defaultCover =
  'data:image/svg+xml;charset=utf-8,' +
  encodeURIComponent(
    '<svg xmlns="http://www.w3.org/2000/svg" width="300" height="420" viewBox="0 0 300 420"><rect width="300" height="420" fill="#1e293b"/><text x="150" y="210" text-anchor="middle" fill="#94a3b8" font-family="sans-serif" font-size="16">No Cover</text></svg>'
  );

function decodeBase64ToBytes(b64: string): Uint8Array {
  const bin = atob(b64);
  const bytes = new Uint8Array(bin.length);
  for (let i = 0; i < bin.length; i++) {
    bytes[i] = bin.charCodeAt(i);
  }
  return bytes;
}

function normalizeInitHeaders(
  headers?: HeadersInit | Record<string, string>
): Record<string, string> {
  const out: Record<string, string> = {};
  if (!headers) return out;
  if (headers instanceof Headers) {
    headers.forEach((v, k) => {
      out[k] = v;
    });
  } else if (Array.isArray(headers)) {
    for (const [k, v] of headers) {
      out[k] = v;
    }
  } else {
    for (const [k, v] of Object.entries(headers)) {
      if (v !== undefined && v !== null) out[k] = String(v);
    }
  }
  return out;
}

function createFetchLib(ctx: ShimContext) {
  const fetchApi = async (
    url: string,
    init?: {
      method?: string;
      headers?: HeadersInit | Record<string, string>;
      body?: unknown;
    }
  ) => {
    const headers = normalizeInitHeaders(init?.headers);
    if (ctx.customUserAgent) {
      headers['User-Agent'] = ctx.customUserAgent;
    } else if (!headers['User-Agent'] && !headers['user-agent'] && ctx.defaultUserAgent) {
      headers['User-Agent'] = ctx.defaultUserAgent;
    }
    if (ctx.customCookie) {
      headers['Cookie'] = headers['Cookie']
        ? `${headers['Cookie']}; ${ctx.customCookie}`
        : ctx.customCookie;
    }

    let bodyStr: string | undefined;
    if (typeof init?.body === 'string') {
      bodyStr = init.body;
    } else if (init?.body instanceof URLSearchParams) {
      bodyStr = init.body.toString();
      if (!headers['Content-Type'] && !headers['content-type']) {
        headers['Content-Type'] = 'application/x-www-form-urlencoded';
      }
    } else if (init?.body instanceof FormData) {
      const pairs: string[] = [];
      init.body.forEach((v, k) => {
        pairs.push(`${encodeURIComponent(k)}=${encodeURIComponent(String(v))}`);
      });
      bodyStr = pairs.join('&');
      if (!headers['Content-Type'] && !headers['content-type']) {
        headers['Content-Type'] = 'application/x-www-form-urlencoded';
      }
    } else if (init?.body != null) {
      bodyStr = JSON.stringify(init.body);
    }

    const reqPayload: HostFetchRequest = {
      url,
      method: init?.method || 'GET',
      headers,
      body: bodyStr,
      timeout: ctx.timeoutMs,
    };

    let data: HostFetchResponse;
    if (ctx.hostFetch) {
      data = await ctx.hostFetch(reqPayload);
    } else {
      const base = ctx.proxyBaseUrl.replace(/\/+$/, '');
      const proxyRes = await fetch(`${base}/api/proxy`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(reqPayload),
      });

      if (!proxyRes.ok) {
        let msg = `Proxy error (${proxyRes.status})`;
        try {
          const j = (await proxyRes.json()) as { error?: string };
          if (j.error) msg = j.error;
        } catch {
          // Ignore parse failure
        }
        throw new Error(msg);
      }

      data = (await proxyRes.json()) as HostFetchResponse;
    }

    // Only confirmed challenge evidence opens the human-verification path.
    // A 403/429/503 status by itself, and a Cloudflare 5xx origin error, are
    // ordinary upstream responses that the plugin should inspect normally.
    if (isConfirmedChallengeResponse(data)) {
      throw new SourceBlockedError(data.url || url, data.status);
    }

    const resHeaders = new Headers(data.headers);
    return {
      ok: data.ok,
      status: data.status,
      url: data.url || url,
      headers: resHeaders,
      async text(): Promise<string> {
        if (data.isBase64) {
          return new TextDecoder().decode(decodeBase64ToBytes(data.body));
        }
        return data.body;
      },
      async json(): Promise<unknown> {
        const txt = await this.text();
        return JSON.parse(txt);
      },
      async arrayBuffer(): Promise<ArrayBuffer> {
        if (data.isBase64) {
          return decodeBase64ToBytes(data.body).slice().buffer;
        }
        return new TextEncoder().encode(data.body).slice().buffer;
      },
    };
  };

  const fetchText = async (
    url: string,
    init?: { method?: string; headers?: Record<string, string>; body?: unknown }
  ): Promise<string> => {
    const res = await fetchApi(url, init);
    return res.text();
  };

  const fetchFile = async (
    url: string,
    init?: { method?: string; headers?: Record<string, string>; body?: unknown }
  ): Promise<string> => {
    const res = await fetchApi(url, init);
    const buf = await res.arrayBuffer();
    const bytes = new Uint8Array(buf);
    let binary = '';
    for (let i = 0; i < bytes.length; i++) binary += String.fromCharCode(bytes[i]);
    return btoa(binary);
  };

  const fetchViaWebview = async (url: string, options?: WebviewFetchOptions) => {
    if (ctx.hostWebviewFetch) {
      // A clearance cookie is bound to the User-Agent that earned it. Reuse a
      // plugin override here; otherwise the host uses the source-session UA.
      const webviewOptions: WebviewFetchOptions = {
        ...options,
        ...(!options?.userAgent && ctx.customUserAgent
          ? { userAgent: ctx.customUserAgent }
          : {}),
      };
      return ctx.hostWebviewFetch(url, webviewOptions);
    }
    const res = await fetchApi(url);
    const html = await res.text();
    const title = html.match(/<title[^>]*>([^<]*)<\/title>/i)?.[1]?.trim() || '';
    return { ok: res.ok, title, html, url: res.url, cookies: '' };
  };

  return { fetchApi, fetchFile, fetchText, fetchProto: fetchApi, fetchViaWebview };
}

function createStorageLib(ctx: ShimContext) {
  const metaMap = new Map<string, { created: Date; expires?: number }>();

  const storage = {
    get(key: string, raw?: boolean): unknown {
      const meta = metaMap.get(key);
      if (meta?.expires && Date.now() > meta.expires) {
        storage.delete(key);
        return undefined;
      }
      const rawStr = ctx.storageMap.get(key);
      if (rawStr === undefined) return undefined;
      let parsed: unknown = rawStr;
      try {
        parsed = JSON.parse(rawStr);
      } catch {
        parsed = rawStr;
      }
      if (raw) {
        return { created: meta?.created ?? new Date(), value: parsed, expires: meta?.expires };
      }
      return parsed;
    },
    set(key: string, value: unknown, expires?: Date | number): void {
      const exp = expires instanceof Date ? expires.getTime() : expires;
      metaMap.set(key, { created: new Date(), expires: exp });
      const serialized = typeof value === 'string' ? value : JSON.stringify(value);
      ctx.storageMap.set(key, serialized);
      ctx.onStorageSet(key, serialized);
    },
    delete(key: string): void {
      metaMap.delete(key);
      ctx.storageMap.delete(key);
      ctx.onStorageDelete(key);
    },
    clearAll(): void {
      metaMap.clear();
      for (const k of Array.from(ctx.storageMap.keys())) {
        ctx.storageMap.delete(k);
        ctx.onStorageDelete(k);
      }
    },
    getAllKeys(): string[] {
      return Array.from(ctx.storageMap.keys());
    },
  };

  const memMap = new Map<string, string>();
  const makeWebShim = (backing: Map<string, string>, persist: boolean) => ({
    get(k?: string) {
      if (k === undefined) {
        const obj: Record<string, string> = {};
        for (const [key, val] of backing.entries()) obj[key] = val;
        return obj;
      }
      return backing.get(k);
    },
    set(k: string, v: unknown) {
      const str = typeof v === 'string' ? v : JSON.stringify(v);
      backing.set(k, str);
      if (persist) ctx.onStorageSet(k, str);
    },
    delete(k: string) {
      backing.delete(k);
      if (persist) ctx.onStorageDelete(k);
    },
    getAllKeys: () => Array.from(backing.keys()),
  });

  return {
    storage,
    localStorage: makeWebShim(ctx.storageMap, true),
    sessionStorage: makeWebShim(memMap, false),
    default: storage,
  };
}

function createMissingModuleStub(moduleName: string, pluginId: string): unknown {
  const throwMissing = (): never => {
    throw new Error(
      `Plugin "${pluginId}" tried to use unsupported module "${moduleName}".`
    );
  };
  return new Proxy(function missingModuleFn() {}, {
    get(_target, prop) {
      if (prop === '__esModule') return true;
      if (prop === 'then') return undefined;
      if (prop === 'default') return createMissingModuleStub(moduleName, pluginId);
      return throwMissing();
    },
    apply() {
      return throwMissing();
    },
    construct() {
      return throwMissing();
    },
  });
}

export function createRequireShim(ctx: ShimContext): (id: string) => unknown {
  const fetchLib = createFetchLib(ctx);
  const storageLib = createStorageLib(ctx);
  const nobleBundle = {
    ...nobleAes,
    ...nobleChacha,
    ...nobleUtils,
    ...nobleWebcrypto,
    aes: nobleAes,
    chacha: nobleChacha,
    utils: nobleUtils,
    webcrypto: nobleWebcrypto,
  };

  const modules: Record<string, unknown> = {
    cheerio,
    htmlparser2,
    dayjs: Object.assign(dayjs, { default: dayjs }),
    urlencode: Object.assign(urlencode, { default: urlencode }),
    qs: Object.assign(qs, { default: qs }),
    '@noble/ciphers': nobleBundle,
    '@noble/ciphers/aes': nobleAes,
    '@noble/ciphers/aes.js': nobleAes,
    '@noble/ciphers/chacha': nobleChacha,
    '@noble/ciphers/chacha.js': nobleChacha,
    '@noble/ciphers/utils': nobleUtils,
    '@noble/ciphers/utils.js': nobleUtils,
    '@noble/ciphers/webcrypto': nobleWebcrypto,
    '@noble/ciphers/webcrypto.js': nobleWebcrypto,
    '@libs/fetch': fetchLib,
    '@libs/filterInputs': { FilterTypes, default: FilterTypes },
    '@libs/novelStatus': { NovelStatus, default: NovelStatus },
    '@libs/defaultCover': { defaultCover, default: defaultCover },
    '@libs/storage': storageLib,
    '@libs/pluginError': pluginErrorLib,
    '@libs/aes': nobleAes,
    '@libs/isAbsoluteUrl': {
      isUrlAbsolute: (u: string) => /^https?:\/\//i.test(u),
      default: (u: string) => /^https?:\/\//i.test(u),
    },
  };

  return (moduleName: string): unknown => {
    if (moduleName in modules) {
      return modules[moduleName];
    }
    return createMissingModuleStub(moduleName, ctx.pluginId);
  };
}
