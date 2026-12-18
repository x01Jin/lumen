import { createInitialUpdateState } from '../lib/updater-state';
import type {
  AppUpdateState,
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

const WEB_APP_VERSION = '1.0.0-web';

export class WebPlatform implements Platform {
  readonly name = 'web' as const;
  readonly capabilities: PlatformCapabilities = {
    inAppVerification: false,
    autoUpdate: false,
    nativeWakeLock: false,
  };
  private wakeLockSentinel: WakeLockSentinel | null = null;
  private updateChannel: UpdateChannel = 'stable';

  readonly updater: PlatformUpdater = {
    getState: async (): Promise<AppUpdateState> =>
      createInitialUpdateState(WEB_APP_VERSION, false, this.updateChannel),
    checkForUpdates: async (): Promise<AppUpdateState> =>
      createInitialUpdateState(WEB_APP_VERSION, false, this.updateChannel),
    downloadUpdate: async (): Promise<void> => {},
    quitAndInstall: async (): Promise<void> => {},
    setChannel: async (channel: UpdateChannel): Promise<AppUpdateState> => {
      this.updateChannel = channel;
      return createInitialUpdateState(WEB_APP_VERSION, false, channel);
    },
    subscribe: () => () => {},
  };

  async proxyFetch(options: ProxyRequestOptions, proxyBaseUrl = ''): Promise<ProxyResponse> {
    const base = proxyBaseUrl.replace(/\/+$/, '');
    const endpoint = `${base}/api/proxy`;
    const res = await fetch(endpoint, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(options),
    });

    if (!res.ok) {
      let errMsg = `Proxy request failed (${res.status})`;
      try {
        const errJson = (await res.json()) as { error?: string };
        if (errJson.error) errMsg = errJson.error;
      } catch {
        // Fallback to status message
      }
      throw new Error(errMsg);
    }

    return (await res.json()) as ProxyResponse;
  }

  getProxyImageUrl(url: string, headers?: Record<string, string>, proxyBaseUrl = ''): string {
    if (!url) return '';
    if (url.startsWith('data:') || url.startsWith('blob:') || url.startsWith('/')) {
      return url;
    }
    const base = proxyBaseUrl.replace(/\/+$/, '');
    const params = new URLSearchParams({ url });
    if (headers && Object.keys(headers).length > 0) {
      params.set('h', encodeHeadersBase64(headers));
    }
    return `${base}/api/image?${params.toString()}`;
  }

  async verifySource(url: string, _options?: VerifySourceOptions): Promise<VerifySourceResult> {
    return {
      cleared: false,
      url,
      reason: 'In-app browser verification is available in the Lumen desktop app.',
    };
  }

  async webviewFetch(
    url: string,
    _options?: WebviewFetchOptions
  ): Promise<WebviewFetchResult> {
    const res = await this.proxyFetch({ url, method: 'GET' });
    const title = res.body.match(/<title[^>]*>([^<]*)<\/title>/i)?.[1]?.trim() || '';
    return {
      ok: res.ok,
      title,
      html: res.body,
      url: res.url || url,
      cookies: '',
    };
  }

  async clearSourceSession(): Promise<void> {
    // No persistent Electron session partition in web preview mode.
  }

  async getAppVersion(): Promise<string> {
    return WEB_APP_VERSION;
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
      if ('wakeLock' in navigator && navigator.wakeLock) {
        this.wakeLockSentinel = await navigator.wakeLock.request('screen');
        return true;
      }
    } catch {
      // Wake Lock not supported or blocked by visibility state
    }
    return false;
  }

  async releaseWakeLock(): Promise<void> {
    try {
      if (this.wakeLockSentinel) {
        await this.wakeLockSentinel.release();
        this.wakeLockSentinel = null;
      }
    } catch {
      this.wakeLockSentinel = null;
    }
  }

  notify(title: string, body: string): void {
    if (typeof Notification !== 'undefined' && Notification.permission === 'granted') {
      try {
        new Notification(title, { body });
      } catch {
        // Ignore notification errors in restricted iframes
      }
    }
  }

  openExternal(url: string): void {
    // Only allow safe http/https URLs; use an anchor click to avoid window.open restrictions
    try {
      const parsed = new URL(url);
      if (parsed.protocol !== 'http:' && parsed.protocol !== 'https:') return;
      const a = document.createElement('a');
      a.href = parsed.toString();
      a.target = '_blank';
      a.rel = 'noopener noreferrer';
      document.body.appendChild(a);
      a.click();
      a.remove();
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
