import {
  db,
  deletePluginStorageValue,
  getAllPluginStorage,
  setPluginStorageValue,
} from '../db';
import { useAppStore } from '../app/store';
import {
  isNetworkErrorDetails,
  networkErrorFromDetails,
  serializeNetworkFailure,
  type NetworkErrorDetails,
} from '../lib/network-errors';
import {
  fetchWithChallengeRecovery,
  OriginVerificationCooldown,
} from '../lib/source-recovery';
import { platform } from '../platform';
import type { ProxyRequestOptions, ProxyResponse } from '../platform';
import { demoPlugin, DEMO_PLUGIN_ID } from './demo';
import type {
  InstalledPlugin,
  NovelItem,
  PluginFilters,
  PluginSettingDef,
  SourceChapterItem,
  SourceNovel,
} from '../types';

export interface PluginRuntimeInfo {
  id: string;
  name: string;
  site: string;
  version: string;
  icon: string;
  filters: PluginFilters | null;
  pluginSettings: Record<string, PluginSettingDef> | null;
  imageRequestInit: { headers?: Record<string, string> } | null;
  webStorageUtilized: boolean;
  hasParsePage: boolean;
  hasResolveUrl: boolean;
}

export class PluginBlockedError extends Error {
  readonly isBlocked = true;
  readonly pluginId: string;
  readonly status?: number;
  readonly url?: string;
  constructor(pluginId: string, message: string, status?: number, url?: string) {
    super(message);
    this.name = 'PluginBlockedError';
    this.pluginId = pluginId;
    this.status = status;
    this.url = url;
  }
}

interface PendingRpc {
  resolve: (value: unknown) => void;
  reject: (err: Error) => void;
  timer: ReturnType<typeof setTimeout>;
}

interface WorkerSlot {
  worker: Worker;
  info: PluginRuntimeInfo;
  pending: Map<number, PendingRpc>;
  idleTimer: ReturnType<typeof setTimeout> | null;
  nextId: number;
  configFingerprint: string;
}

const IDLE_TTL_MS = 90_000;
// In-app verification can remain interactive for up to two minutes. The RPC
// safety timer must outlive that work when automatic recovery is available.
const AUTO_VERIFICATION_RPC_ALLOWANCE_MS = 130_000;

class PluginLoader {
  private slots = new Map<string, WorkerSlot>();
  private initPromises = new Map<string, Promise<WorkerSlot>>();
  private metaCache = new Map<string, PluginRuntimeInfo>();
  private verificationCooldown = new OriginVerificationCooldown();

  private rpcTimeout(extraMs: number): number {
    const configured = useAppStore.getState().settings.advanced.requestTimeoutMs;
    const verificationAllowance = platform.capabilities.inAppVerification
      ? AUTO_VERIFICATION_RPC_ALLOWANCE_MS
      : 0;
    return configured + extraMs + verificationAllowance;
  }

  private async fetchPluginResource(
    pluginId: string,
    req: ProxyRequestOptions,
    proxyBaseUrl: string
  ): Promise<ProxyResponse> {
    return fetchWithChallengeRecovery({
      request: () => platform.proxyFetch(req, proxyBaseUrl),
      verify: (url) => platform.verifySource(url, { silentFirst: true }),
      cooldown: this.verificationCooldown,
      canAutoVerify:
        platform.name === 'electron' && platform.capabilities.inAppVerification,
      onVerificationError: (err) => {
        useAppStore
          .getState()
          .logDiagnostic(
            'warn',
            `verify:${pluginId}`,
            'Automatic source verification failed',
            err instanceof Error ? err.message : String(err)
          );
      },
    });
  }

  private postHostFailure(
    slot: WorkerSlot,
    reqId: number,
    type: 'host-fetch-response',
    error: unknown,
    url: string
  ): void {
    const details: NetworkErrorDetails = serializeNetworkFailure(error, { url });
    slot.worker.postMessage({
      type,
      reqId,
      ok: false,
      error: details.message,
      errorDetails: details,
    });
  }

  private fingerprint(plugin: InstalledPlugin): string {
    const adv = useAppStore.getState().settings.advanced;
    return JSON.stringify({
      updatedAt: plugin.updatedAt,
      cookie: plugin.customCookie || '',
      ua: plugin.customUserAgent || '',
      proxy: adv.proxyBaseUrl,
      timeout: adv.requestTimeoutMs,
      defaultUa: adv.defaultUserAgent,
    });
  }

  terminate(pluginId: string, reason?: string): void {
    this.initPromises.delete(pluginId);
    const slot = this.slots.get(pluginId);
    if (!slot) return;
    if (slot.idleTimer) clearTimeout(slot.idleTimer);
    for (const p of slot.pending.values()) {
      clearTimeout(p.timer);
      p.reject(new Error(reason || `Plugin "${pluginId}" worker was terminated`));
    }
    slot.pending.clear();
    slot.worker.terminate();
    this.slots.delete(pluginId);
  }

  terminateAll(): void {
    for (const id of Array.from(this.slots.keys())) {
      this.terminate(id);
    }
  }

  private bumpIdle(pluginId: string, slot: WorkerSlot): void {
    if (slot.idleTimer) clearTimeout(slot.idleTimer);
    slot.idleTimer = setTimeout(() => {
      if (slot.pending.size === 0) {
        this.terminate(pluginId);
      }
    }, IDLE_TTL_MS);
  }

  private async ensureSlot(pluginId: string): Promise<WorkerSlot> {
    const plugin = await db.plugins.get(pluginId);
    if (!plugin) {
      throw new Error(`Plugin "${pluginId}" is not installed`);
    }

    const fp = this.fingerprint(plugin);
    const existing = this.slots.get(pluginId);
    if (existing && existing.configFingerprint === fp && !this.initPromises.has(pluginId)) {
      this.bumpIdle(pluginId, existing);
      return existing;
    }

    const inflight = this.initPromises.get(pluginId);
    if (inflight && existing?.configFingerprint === fp) {
      return inflight;
    }

    if (existing) {
      this.terminate(pluginId);
    }

    const initPromise = this.createAndInitSlot(plugin, fp);
    this.initPromises.set(pluginId, initPromise);
    try {
      const slot = await initPromise;
      return slot;
    } finally {
      if (this.initPromises.get(pluginId) === initPromise) {
        this.initPromises.delete(pluginId);
      }
    }
  }

  private async createAndInitSlot(plugin: InstalledPlugin, fp: string): Promise<WorkerSlot> {
    const pluginId = plugin.id;
    const worker = new Worker(new URL('./worker.ts', import.meta.url), {
      type: 'module',
    });

    const slot: WorkerSlot = {
      worker,
      info: {
        id: plugin.id,
        name: plugin.meta.name,
        site: plugin.meta.site,
        version: plugin.meta.version,
        icon: plugin.meta.iconUrl || '',
        filters: null,
        pluginSettings: null,
        imageRequestInit: null,
        webStorageUtilized: false,
        hasParsePage: false,
        hasResolveUrl: false,
      },
      pending: new Map(),
      idleTimer: null,
      nextId: 1,
      configFingerprint: fp,
    };

    worker.onmessage = (event: MessageEvent) => {
      const msg = event.data as Record<string, unknown>;
      if (msg.type === 'storage-set') {
        void setPluginStorageValue(String(msg.pluginId), String(msg.key), String(msg.value));
        return;
      }
      if (msg.type === 'storage-delete') {
        void deletePluginStorageValue(String(msg.pluginId), String(msg.key));
        return;
      }
      if (msg.type === 'host-fetch') {
        const reqId = Number(msg.reqId);
        const req = msg.payload as ProxyRequestOptions;
        const proxyBaseUrl = useAppStore.getState().settings.advanced.proxyBaseUrl;
        void this.fetchPluginResource(pluginId, req, proxyBaseUrl)
          .then((result) => {
            if (this.slots.get(pluginId) === slot) {
              slot.worker.postMessage({ type: 'host-fetch-response', reqId, ok: true, result });
            }
          })
          .catch((err) => {
            if (this.slots.get(pluginId) === slot) {
              this.postHostFailure(slot, reqId, 'host-fetch-response', err, req.url);
            }
          });
        return;
      }
      if (msg.type === 'host-webview-fetch') {
        const reqId = Number(msg.reqId);
        const payload = msg.payload as {
          url?: string;
          options?: Parameters<typeof platform.webviewFetch>[1];
        };
        const targetUrl = String(payload?.url || '');
        void platform
          .webviewFetch(targetUrl, payload?.options)
          .then((result) => {
            if (this.slots.get(pluginId) === slot) {
              slot.worker.postMessage({ type: 'host-fetch-response', reqId, ok: true, result });
            }
          })
          .catch((err) => {
            if (this.slots.get(pluginId) === slot) {
              this.postHostFailure(slot, reqId, 'host-fetch-response', err, targetUrl);
            }
          });
        return;
      }
      const id = Number(msg.id);
      const pending = slot.pending.get(id);
      if (!pending) return;
      slot.pending.delete(id);
      clearTimeout(pending.timer);
      this.bumpIdle(pluginId, slot);

      if (msg.ok) {
        pending.resolve(msg.result);
      } else if (msg.isBlocked) {
        pending.reject(
          new PluginBlockedError(
            pluginId,
            String(msg.error || 'This source blocked the request'),
            typeof msg.blockedStatus === 'number' ? msg.blockedStatus : undefined,
            typeof msg.blockedUrl === 'string' ? msg.blockedUrl : undefined
          )
        );
      } else if (isNetworkErrorDetails(msg.errorDetails)) {
        pending.reject(networkErrorFromDetails(msg.errorDetails));
      } else {
        pending.reject(new Error(String(msg.error || 'Plugin error')));
      }
    };

    worker.onerror = (err) => {
      const msg = err.message || 'Plugin worker runtime error';
      useAppStore.getState().logDiagnostic('error', `plugin:${pluginId}`, msg);
      this.terminate(pluginId, msg);
    };

    this.slots.set(pluginId, slot);

    const adv = useAppStore.getState().settings.advanced;
    const storageObj = await getAllPluginStorage(pluginId);

    // Sync plugin.settings into storage if not already present
    if (plugin.settings) {
      for (const [k, v] of Object.entries(plugin.settings)) {
        if (!(k in storageObj)) {
          storageObj[k] = typeof v === 'string' ? v : JSON.stringify(v);
        }
      }
    }

    const info = (await this.sendRpc(
      pluginId,
      slot,
      'init',
      {
        pluginId,
        code: plugin.code,
        proxyBaseUrl: adv.proxyBaseUrl,
        timeoutMs: adv.requestTimeoutMs,
        defaultUserAgent: adv.defaultUserAgent,
        customCookie: plugin.customCookie,
        customUserAgent: plugin.customUserAgent,
        useHostFetch: platform.name === 'electron',
        storage: storageObj,
      },
      12_000
    )) as PluginRuntimeInfo;

    slot.info = info;
    this.metaCache.set(pluginId, info);
    this.bumpIdle(pluginId, slot);
    return slot;
  }

  private sendRpc(
    pluginId: string,
    slot: WorkerSlot,
    type: 'init' | 'call',
    payload: Record<string, unknown>,
    timeoutMs: number,
    signal?: AbortSignal
  ): Promise<unknown> {
    return new Promise((resolve, reject) => {
      if (signal?.aborted) {
        reject(new Error('Request cancelled'));
        return;
      }
      const id = slot.nextId++;

      const onAbort = () => {
        const entry = slot.pending.get(id);
        if (entry) {
          clearTimeout(entry.timer);
          slot.pending.delete(id);
        }
        this.terminate(pluginId);
        reject(new Error('Request cancelled'));
      };
      signal?.addEventListener('abort', onAbort, { once: true });

      const timer = setTimeout(() => {
        signal?.removeEventListener('abort', onAbort);
        slot.pending.delete(id);
        // Terminate stuck worker so next request starts clean
        this.terminate(pluginId);
        reject(new Error(`Plugin "${pluginId}" timed out after ${Math.round(timeoutMs / 1000)}s`));
      }, timeoutMs);

      slot.pending.set(id, {
        resolve: (val) => {
          signal?.removeEventListener('abort', onAbort);
          resolve(val);
        },
        reject: (err) => {
          signal?.removeEventListener('abort', onAbort);
          reject(err);
        },
        timer,
      });

      slot.worker.postMessage({ id, type, payload });
    });
  }

  async getRuntimeInfo(pluginId: string): Promise<PluginRuntimeInfo> {
    if (pluginId === DEMO_PLUGIN_ID) {
      return {
        id: demoPlugin.id,
        name: demoPlugin.name,
        site: demoPlugin.site,
        version: demoPlugin.version,
        icon: demoPlugin.icon,
        filters: demoPlugin.filters,
        pluginSettings: demoPlugin.pluginSettings,
        imageRequestInit: demoPlugin.imageRequestInit,
        webStorageUtilized: false,
        hasParsePage: false,
        hasResolveUrl: true,
      };
    }
    const slot = await this.ensureSlot(pluginId);
    return slot.info;
  }

  getCachedImageHeaders(pluginId: string): Record<string, string> | undefined {
    const info = this.metaCache.get(pluginId);
    return info?.imageRequestInit?.headers;
  }

  private normalizeCover(cover: string | undefined, site: string): string | undefined {
    if (!cover) return cover;
    const trimmed = cover.trim();
    if (!trimmed || trimmed.startsWith('data:') || /^https?:\/\//i.test(trimmed)) {
      return trimmed;
    }
    if (trimmed.startsWith('//')) return `https:${trimmed}`;
    if (!site) return trimmed;
    try {
      return new URL(trimmed, site).toString();
    } catch {
      return trimmed;
    }
  }

  async popularNovels(
    pluginId: string,
    pageNo: number,
    options: { showLatestNovels?: boolean; filters?: PluginFilters } = {},
    signal?: AbortSignal
  ): Promise<NovelItem[]> {
    if (pluginId === DEMO_PLUGIN_ID) {
      return demoPlugin.popularNovels(pageNo, options);
    }
    const timeout = this.rpcTimeout(5000);
    const slot = await this.ensureSlot(pluginId);
    const res = await this.sendRpc(
      pluginId,
      slot,
      'call',
      { method: 'popularNovels', args: [pageNo, options] },
      timeout,
      signal
    );
    return Array.isArray(res)
      ? (res as NovelItem[]).map((item) => ({
          ...item,
          cover: this.normalizeCover(item.cover, slot.info.site),
        }))
      : [];
  }

  async searchNovels(
    pluginId: string,
    term: string,
    pageNo: number,
    signal?: AbortSignal
  ): Promise<NovelItem[]> {
    if (pluginId === DEMO_PLUGIN_ID) {
      return demoPlugin.searchNovels(term, pageNo);
    }
    const timeout = this.rpcTimeout(5000);
    const slot = await this.ensureSlot(pluginId);
    const res = await this.sendRpc(
      pluginId,
      slot,
      'call',
      { method: 'searchNovels', args: [term, pageNo] },
      timeout,
      signal
    );
    return Array.isArray(res)
      ? (res as NovelItem[]).map((item) => ({
          ...item,
          cover: this.normalizeCover(item.cover, slot.info.site),
        }))
      : [];
  }

  async parseNovel(pluginId: string, novelPath: string, signal?: AbortSignal): Promise<SourceNovel> {
    if (pluginId === DEMO_PLUGIN_ID) {
      return demoPlugin.parseNovel(novelPath);
    }
    const timeout = this.rpcTimeout(10000);
    const slot = await this.ensureSlot(pluginId);
    const novel = (await this.sendRpc(
      pluginId,
      slot,
      'call',
      { method: 'parseNovel', args: [novelPath] },
      timeout,
      signal
    )) as SourceNovel;

    if (novel.cover) {
      novel.cover = this.normalizeCover(novel.cover, slot.info.site);
    }

    // If the plugin uses paged chapter lists (totalPages + parsePage), merge in numeric order
    if (
      slot.info.hasParsePage &&
      typeof novel.totalPages === 'number' &&
      novel.totalPages >= 1 &&
      (!novel.chapters || novel.chapters.length === 0)
    ) {
      const merged: SourceChapterItem[] = [];
      const maxPages = Math.min(novel.totalPages, 250);
      for (let page = 1; page <= maxPages; page++) {
        if (signal?.aborted) throw new Error('Request cancelled');
        const pageResult = (await this.sendRpc(
          pluginId,
          slot,
          'call',
          { method: 'parsePage', args: [novelPath, String(page)] },
          timeout,
          signal
        )) as { chapters?: SourceChapterItem[] };
        if (Array.isArray(pageResult?.chapters)) {
          merged.push(...pageResult.chapters);
        }
      }
      novel.chapters = merged;
    }

    return novel;
  }

  async parseChapter(
    pluginId: string,
    chapterPath: string,
    signal?: AbortSignal
  ): Promise<string> {
    if (pluginId === DEMO_PLUGIN_ID) {
      return demoPlugin.parseChapter(chapterPath);
    }
    const timeout = this.rpcTimeout(5000);
    const slot = await this.ensureSlot(pluginId);
    const html = await this.sendRpc(
      pluginId,
      slot,
      'call',
      { method: 'parseChapter', args: [chapterPath] },
      timeout,
      signal
    );
    return typeof html === 'string' ? html : '';
  }

  async resolveUrl(pluginId: string, path: string, isNovel = true): Promise<string> {
    if (pluginId === DEMO_PLUGIN_ID) {
      return demoPlugin.resolveUrl(path, isNovel);
    }
    const plugin = await db.plugins.get(pluginId);
    const fallback = plugin?.meta.site
      ? `${plugin.meta.site.replace(/\/+$/, '')}/${path.replace(/^\/+/, '')}`
      : path;
    try {
      const slot = await this.ensureSlot(pluginId);
      const url = await this.sendRpc(
        pluginId,
        slot,
        'call',
        { method: 'resolveUrl', args: [path, isNovel] },
        5000
      );
      return typeof url === 'string' && url ? url : fallback;
    } catch {
      return fallback;
    }
  }
}

export const pluginLoader = new PluginLoader();
