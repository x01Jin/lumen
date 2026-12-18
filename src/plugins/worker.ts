/// <reference lib="webworker" />

import { createRequireShim, SourceBlockedError } from './require-shim';
import {
  isNetworkErrorDetails,
  NetworkRequestError,
  type NetworkErrorDetails,
} from '../lib/network-errors';
import type { PluginFilters, PluginSettingDef } from '../types';

interface WorkerRequest {
  id?: number;
  type: 'init' | 'call' | 'host-fetch-response';
  payload?: Record<string, unknown>;
  reqId?: number;
  ok?: boolean;
  result?: unknown;
  error?: string;
  errorDetails?: unknown;
}

interface PendingHostCall {
  resolve: (value: unknown) => void;
  reject: (err: Error) => void;
}

class HostFetchError extends Error {
  readonly details: NetworkErrorDetails;

  constructor(details: NetworkErrorDetails) {
    super(details.message);
    this.name = 'HostFetchError';
    this.details = details;
  }
}

interface RawPluginInstance {
  id?: string;
  name?: string;
  icon?: string;
  site?: string;
  version?: string;
  filters?: PluginFilters;
  pluginSettings?: Record<string, PluginSettingDef>;
  imageRequestInit?: { headers?: Record<string, string> };
  webStorageUtilized?: boolean;
  resolveUrl?: (path: string, isNovel?: boolean) => string;
  popularNovels?: (
    pageNo: number,
    options: { showLatestNovels?: boolean; filters?: PluginFilters }
  ) => Promise<unknown>;
  searchNovels?: (term: string, pageNo: number) => Promise<unknown>;
  parseNovel?: (novelPath: string) => Promise<unknown>;
  parsePage?: (novelPath: string, page: string) => Promise<unknown>;
  parseChapter?: (chapterPath: string) => Promise<string>;
}

function createInMemoryWebStorage(): Storage {
  const map = new Map<string, string>();
  return {
    get length() {
      return map.size;
    },
    clear() {
      map.clear();
    },
    getItem(key: string) {
      return map.has(key) ? (map.get(key) as string) : null;
    },
    key(index: number) {
      return Array.from(map.keys())[index] ?? null;
    },
    removeItem(key: string) {
      map.delete(key);
    },
    setItem(key: string, value: string) {
      map.set(key, String(value));
    },
  };
}

// Install safe in-memory web storage shims in Worker scope for plugins with webStorageUtilized
const g = globalThis as unknown as {
  localStorage?: Storage;
  sessionStorage?: Storage;
};
if (!g.localStorage) g.localStorage = createInMemoryWebStorage();
if (!g.sessionStorage) g.sessionStorage = createInMemoryWebStorage();

let pluginInstance: RawPluginInstance | null = null;
const storageMap = new Map<string, string>();
let nextHostReqId = 1;
const pendingHostCalls = new Map<number, PendingHostCall>();

function callHost<T>(type: 'host-fetch' | 'host-webview-fetch', payload: unknown): Promise<T> {
  return new Promise<T>((resolve, reject) => {
    const reqId = nextHostReqId++;
    pendingHostCalls.set(reqId, {
      resolve: (val) => resolve(val as T),
      reject,
    });
    self.postMessage({ type, reqId, payload });
  });
}

self.onmessage = async (event: MessageEvent<WorkerRequest>) => {
  const msg = event.data;

  if (msg.type === 'host-fetch-response') {
    const reqId = Number(msg.reqId);
    const pending = pendingHostCalls.get(reqId);
    if (!pending) return;
    pendingHostCalls.delete(reqId);
    if (msg.ok) {
      pending.resolve(msg.result);
    } else if (isNetworkErrorDetails(msg.errorDetails)) {
      pending.reject(new HostFetchError(msg.errorDetails));
    } else {
      pending.reject(new Error(msg.error || 'Desktop network request failed'));
    }
    return;
  }

  const id = Number(msg.id);
  const type = msg.type;
  const payload = msg.payload || {};

  try {
    if (type === 'init') {
      const pluginId = String(payload.pluginId || 'unknown');
      const code = String(payload.code || '');
      const proxyBaseUrl = String(payload.proxyBaseUrl || '');
      const timeoutMs = Number(payload.timeoutMs || 30000);
      const defaultUserAgent = String(payload.defaultUserAgent || '');
      const customCookie = payload.customCookie ? String(payload.customCookie) : undefined;
      const customUserAgent = payload.customUserAgent ? String(payload.customUserAgent) : undefined;
      const useHostFetch = Boolean(payload.useHostFetch);
      const initialStorage = (payload.storage as Record<string, string>) || {};

      storageMap.clear();
      for (const [k, v] of Object.entries(initialStorage)) {
        storageMap.set(k, v);
      }

      const requireFn = createRequireShim({
        pluginId,
        proxyBaseUrl,
        timeoutMs,
        defaultUserAgent,
        customCookie,
        customUserAgent,
        storageMap,
        onStorageSet: (k, v) => {
          self.postMessage({ type: 'storage-set', pluginId, key: k, value: v });
        },
        onStorageDelete: (k) => {
          self.postMessage({ type: 'storage-delete', pluginId, key: k });
        },
        hostFetch: useHostFetch ? (req) => callHost('host-fetch', req) : undefined,
        hostWebviewFetch: useHostFetch
          ? (url, options) => callHost('host-webview-fetch', { url, options })
          : undefined,
      });

      const exportsObj: Record<string, unknown> = {};
      const moduleObj: { exports: unknown } = { exports: exportsObj };

      let runner: (req: unknown, exp: unknown, mod: unknown) => void;
      try {
        // Explicit LNReader CommonJS evaluation inside isolated Worker
        runner = new Function('require', 'exports', 'module', code) as (
          req: unknown,
          exp: unknown,
          mod: unknown
        ) => void;
      } catch (err) {
        const msg = err instanceof Error ? err.message : String(err);
        if (/unsafe-eval|Content Security Policy|CSP/i.test(msg)) {
          throw new Error(
            'Unable to execute plugin because Content Security Policy (CSP) blocked dynamic code evaluation (unsafe-eval).'
          );
        }
        throw err;
      }

      runner(requireFn, exportsObj, moduleObj);

      const modExp = moduleObj.exports as Record<string, unknown> | undefined;
      const resolved =
        (modExp && typeof modExp === 'object' && 'default' in modExp ? modExp.default : modExp) ??
        exportsObj.default;

      if (!resolved || typeof resolved !== 'object') {
        throw new Error(`Plugin "${pluginId}" did not export a valid default plugin instance.`);
      }

      pluginInstance = resolved as RawPluginInstance;

      self.postMessage({
        id,
        ok: true,
        result: {
          id: pluginInstance.id || pluginId,
          name: pluginInstance.name || pluginId,
          site: pluginInstance.site || '',
          version: pluginInstance.version || '',
          icon: pluginInstance.icon || '',
          filters: pluginInstance.filters || null,
          pluginSettings: pluginInstance.pluginSettings || null,
          imageRequestInit: pluginInstance.imageRequestInit || null,
          webStorageUtilized: Boolean(pluginInstance.webStorageUtilized),
          hasParsePage: typeof pluginInstance.parsePage === 'function',
          hasResolveUrl: typeof pluginInstance.resolveUrl === 'function',
        },
      });
      return;
    }

    if (type === 'call') {
      if (!pluginInstance) {
        throw new Error('Plugin worker not initialized');
      }
      const method = String(payload.method);
      const args = Array.isArray(payload.args) ? payload.args : [];

      if (method === 'resolveUrl') {
        const path = String(args[0] || '');
        const isNovel = Boolean(args[1]);
        if (typeof pluginInstance.resolveUrl === 'function') {
          self.postMessage({ id, ok: true, result: pluginInstance.resolveUrl(path, isNovel) });
        } else {
          const site = (pluginInstance.site || '').replace(/\/+$/, '');
          const clean = path.replace(/^\/+/, '');
          self.postMessage({ id, ok: true, result: site ? `${site}/${clean}` : path });
        }
        return;
      }

      const fn = (pluginInstance as Record<string, unknown>)[method];
      if (typeof fn !== 'function') {
        throw new Error(`Plugin does not implement method "${method}"`);
      }

      const callArgs = [...args];
      if (method === 'popularNovels') {
        const rawOpts =
          callArgs[1] && typeof callArgs[1] === 'object'
            ? (callArgs[1] as Record<string, unknown>)
            : {};
        callArgs[1] = {
          showLatestNovels: Boolean(rawOpts.showLatestNovels),
          filters: rawOpts.filters ?? pluginInstance.filters ?? {},
        };
      }

      const result = await (fn as (...a: unknown[]) => Promise<unknown>).apply(
        pluginInstance,
        callArgs
      );
      self.postMessage({ id, ok: true, result });
      return;
    }
  } catch (err) {
    const errObj = err && typeof err === 'object' ? (err as Record<string, unknown>) : null;
    const blocked =
      err instanceof SourceBlockedError || Boolean(errObj && errObj.isBlocked);

    let errorDetails: NetworkErrorDetails | undefined;
    if (err instanceof HostFetchError) {
      errorDetails = err.details;
    } else if (!blocked && errObj && typeof errObj.status === 'number') {
      // LNReader's PluginError carries the upstream HTTP status. Preserve it
      // through the worker boundary instead of forcing the UI to parse text.
      const status = errObj.status;
      errorDetails = new NetworkRequestError({
        kind: 'upstream-http',
        status,
        url: typeof errObj.url === 'string' ? errObj.url : undefined,
        // Origin outages get a stable, actionable message. Other plugin
        // messages (for example, a 404 explanation) are already useful.
        message:
          status >= 500 || status === 429
            ? undefined
            : err instanceof Error
              ? err.message
              : undefined,
      }).toDetails();
    }

    self.postMessage({
      id,
      ok: false,
      error: err instanceof Error ? err.message : String(err),
      isBlocked: Boolean(blocked),
      blockedStatus:
        blocked && errObj && typeof errObj.status === 'number' ? errObj.status : undefined,
      blockedUrl:
        blocked && errObj && typeof errObj.url === 'string' ? errObj.url : undefined,
      errorDetails,
    });
  }
};
