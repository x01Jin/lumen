import type { NetworkErrorDetails } from '../lib/network-errors';
import type { AppUpdateState, UpdateChannel } from '../lib/updater-state';

export type { AppUpdateState, NetworkErrorDetails, UpdateChannel };

export interface ProxyRequestOptions {
  url: string;
  method?: string;
  headers?: Record<string, string>;
  body?: string;
  timeout?: number;
}

export interface ProxyResponse {
  status: number;
  ok: boolean;
  url: string;
  headers: Record<string, string>;
  body: string;
  isBase64?: boolean;
}

export interface VerifySourceOptions {
  /** Try loading in a hidden BrowserWindow first before showing the verification window. */
  silentFirst?: boolean;
  /** Maximum time (ms) to wait in the hidden pass before revealing the interactive window. */
  silentTimeoutMs?: number;
  /** Force showing the verification window immediately (e.g. for manual login). */
  interactive?: boolean;
}

export interface VerifySourceResult {
  cleared: boolean;
  url: string;
  userAgent?: string;
  reason?: string;
}

export interface WebviewFetchOptions {
  /** Wait until this selector exists with non-empty text before extracting HTML. */
  waitForSelector?: string;
  /** Maximum time to wait for content, in milliseconds. */
  timeoutMs?: number;
  /** Let a loaded page settle for this long before extracting HTML. */
  settleMs?: number;
  /** Use the same User-Agent that the Source session uses for requests. */
  userAgent?: string;
  /** Hidden grace period before revealing a challenge window, in milliseconds. */
  silentTimeoutMs?: number;
}

export interface WebviewFetchResult {
  ok: boolean;
  title: string;
  html: string;
  url: string;
  cookies: string;
}

export type ProxyFetchResult =
  | { ok: true; response: ProxyResponse }
  | { ok: false; error: NetworkErrorDetails };

export type WebviewFetchIpcResult =
  | { ok: true; result: WebviewFetchResult }
  | { ok: false; error: NetworkErrorDetails };

export interface PlatformCapabilities {
  readonly inAppVerification: boolean;
  readonly autoUpdate: boolean;
  readonly nativeWakeLock: boolean;
}

export interface PlatformUpdater {
  getState(): Promise<AppUpdateState>;
  checkForUpdates(): Promise<AppUpdateState>;
  downloadUpdate(): Promise<void>;
  quitAndInstall(): Promise<void>;
  setChannel(channel: UpdateChannel): Promise<AppUpdateState>;
  subscribe(listener: (state: AppUpdateState) => void): () => void;
}

export interface Platform {
  readonly name: 'web' | 'tauri' | 'electron';
  readonly capabilities: PlatformCapabilities;
  proxyFetch(options: ProxyRequestOptions, proxyBaseUrl?: string): Promise<ProxyResponse>;
  getProxyImageUrl(url: string, headers?: Record<string, string>, proxyBaseUrl?: string): string;
  verifySource(url: string, options?: VerifySourceOptions): Promise<VerifySourceResult>;
  webviewFetch(url: string, options?: WebviewFetchOptions): Promise<WebviewFetchResult>;
  clearSourceSession(origin?: string): Promise<void>;
  getAppVersion(): Promise<string>;
  saveFile(filename: string, data: Blob | string, mimeType?: string): Promise<void>;
  openFile(accept: string, multiple?: boolean): Promise<File[]>;
  acquireWakeLock(): Promise<boolean>;
  releaseWakeLock(): Promise<void>;
  notify(title: string, body: string): void;
  openExternal(url: string): void;
  copyText(text: string): Promise<boolean>;
  readonly updater: PlatformUpdater;
}

export interface LumenDesktopBridge {
  readonly platform: string;
  getAppVersion(): Promise<string>;
  proxyFetch(options: ProxyRequestOptions): Promise<ProxyFetchResult>;
  verifySource(url: string, options?: VerifySourceOptions): Promise<VerifySourceResult>;
  webviewFetch(url: string, options?: WebviewFetchOptions): Promise<WebviewFetchIpcResult>;
  clearSourceSession(origin?: string): Promise<void>;
  setWakeLock(enabled: boolean): Promise<boolean>;
  openExternal(url: string): Promise<void>;
  updater: {
    getState(): Promise<AppUpdateState>;
    checkForUpdates(): Promise<AppUpdateState>;
    downloadUpdate(): Promise<void>;
    quitAndInstall(): Promise<void>;
    setChannel(channel: UpdateChannel): Promise<AppUpdateState>;
    onStateChange(listener: (state: AppUpdateState) => void): () => void;
  };
}

declare global {
  interface Window {
    lumenDesktop?: LumenDesktopBridge;
  }
}
