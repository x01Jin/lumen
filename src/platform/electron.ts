import { NetworkRequestError } from '../lib/network-errors';
import { createInitialUpdateState } from '../lib/updater-state';
import type {
  AppUpdateState,
  LumenDesktopBridge,
  Platform,
  PlatformCapabilities,
  PlatformUpdater,
  ProxyRequestOptions,
  ProxyResponse,
  UpdateChannel,
  VerifySourceOptions,
  VerifySourceResult,
  WebviewFetchOptions,
  WebviewFetchResult,
} from './types';

function encodeHeadersBase64(headers: Record<string, string>): string {
  const json = JSON.stringify(headers);
  const bytes = new TextEncoder().encode(json);
  let binary = '';
  for (let i = 0; i < bytes.length; i++) {
    binary += String.fromCharCode(bytes[i]);
  }
  return btoa(binary);
}

export class ElectronPlatform implements Platform {
  readonly name = 'electron' as const;
  readonly capabilities: PlatformCapabilities = {
    inAppVerification: true,
    autoUpdate: true,
    nativeWakeLock: true,
  };
  readonly updater: PlatformUpdater;

  constructor(private readonly bridge: LumenDesktopBridge) {
    this.updater = {
      getState: () => this.bridge.updater.getState(),
      checkForUpdates: () => this.bridge.updater.checkForUpdates(),
      downloadUpdate: () => this.bridge.updater.downloadUpdate(),
      quitAndInstall: () => this.bridge.updater.quitAndInstall(),
      setChannel: (channel: UpdateChannel) => this.bridge.updater.setChannel(channel),
      subscribe: (listener: (state: AppUpdateState) => void) =>
        this.bridge.updater.onStateChange(listener),
    };
  }

  async proxyFetch(options: ProxyRequestOptions): Promise<ProxyResponse> {
    const result = await this.bridge.proxyFetch(options);
    if (!result.ok) throw new NetworkRequestError(result.error);
    return result.response;
  }

  getProxyImageUrl(url: string, headers?: Record<string, string>): string {
    if (!url) return '';
    if (
      url.startsWith('data:') ||
      url.startsWith('blob:') ||
      url.startsWith('/') ||
      url.startsWith('lumen-media://')
    ) {
      return url;
    }
    const params = new URLSearchParams({ url });
    if (headers && Object.keys(headers).length > 0) {
      params.set('h', encodeHeadersBase64(headers));
    }
    return `lumen-media://proxy?${params.toString()}`;
  }

  async verifySource(url: string, options?: VerifySourceOptions): Promise<VerifySourceResult> {
    return this.bridge.verifySource(url, options);
  }

  async webviewFetch(url: string, options?: WebviewFetchOptions): Promise<WebviewFetchResult> {
    const response = await this.bridge.webviewFetch(url, options);
    if (!response.ok) throw new NetworkRequestError(response.error);
    return response.result;
  }

  async clearSourceSession(origin?: string): Promise<void> {
    await this.bridge.clearSourceSession(origin);
  }

  async getAppVersion(): Promise<string> {
    try {
      return await this.bridge.getAppVersion();
    } catch {
      return createInitialUpdateState('1.0.1', true).currentVersion;
    }
  }

  async saveFile(
    filename: string,
    data: Blob | string,
    mimeType = 'application/octet-stream'
  ): Promise<void> {
    const blob = typeof data === 'string' ? new Blob([data], { type: mimeType }) : data;
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = filename;
    document.body.appendChild(a);
    a.click();
    a.remove();
    setTimeout(() => URL.revokeObjectURL(url), 5000);
  }

  openFile(accept: string, multiple = false): Promise<File[]> {
    return new Promise((resolve) => {
      const input = document.createElement('input');
      input.type = 'file';
      input.accept = accept;
      input.multiple = multiple;
      input.onchange = () => {
        const files = input.files ? Array.from(input.files) : [];
        resolve(files);
      };
      input.click();
    });
  }

  async acquireWakeLock(): Promise<boolean> {
    try {
      return await this.bridge.setWakeLock(true);
    } catch {
      return false;
    }
  }

  async releaseWakeLock(): Promise<void> {
    try {
      await this.bridge.setWakeLock(false);
    } catch {
      // Ignore release failures during shutdown
    }
  }

  notify(title: string, body: string): void {
    if (typeof Notification !== 'undefined' && Notification.permission === 'granted') {
      try {
        new Notification(title, { body });
      } catch {
        // Ignore notification errors
      }
    }
  }

  openExternal(url: string): void {
    try {
      const parsed = new URL(url);
      if (parsed.protocol !== 'http:' && parsed.protocol !== 'https:') return;
      void this.bridge.openExternal(parsed.toString());
    } catch {
      // Invalid URL ignored
    }
  }

  async copyText(text: string): Promise<boolean> {
    try {
      if (navigator.clipboard && navigator.clipboard.writeText) {
        await navigator.clipboard.writeText(text);
        return true;
      }
    } catch {
      // Fallback below
    }
    try {
      const ta = document.createElement('textarea');
      ta.value = text;
      ta.style.position = 'fixed';
      ta.style.opacity = '0';
      document.body.appendChild(ta);
      ta.select();
      const ok = document.execCommand('copy');
      ta.remove();
      return ok;
    } catch {
      return false;
    }
  }
}
