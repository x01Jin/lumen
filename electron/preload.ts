import { contextBridge, ipcRenderer } from 'electron';
import type {
  AppUpdateState,
  LumenDesktopBridge,
  ProxyFetchResult,
  ProxyRequestOptions,
  UpdateChannel,
  VerifySourceOptions,
  VerifySourceResult,
  WebviewFetchIpcResult,
  WebviewFetchOptions,
} from '../src/platform/types';
import { IPC_CHANNELS } from './ipc-channels';

const bridge: LumenDesktopBridge = {
  platform: process.platform,
  getAppVersion: () => ipcRenderer.invoke(IPC_CHANNELS.APP_GET_VERSION) as Promise<string>,
  proxyFetch: (options: ProxyRequestOptions) =>
    ipcRenderer.invoke(IPC_CHANNELS.NET_PROXY_FETCH, options) as Promise<ProxyFetchResult>,
  verifySource: (url: string, options?: VerifySourceOptions) =>
    ipcRenderer.invoke(IPC_CHANNELS.NET_VERIFY_SOURCE, url, options) as Promise<VerifySourceResult>,
  webviewFetch: (url: string, options?: WebviewFetchOptions) =>
    ipcRenderer.invoke(IPC_CHANNELS.NET_WEBVIEW_FETCH, url, options) as Promise<WebviewFetchIpcResult>,
  clearSourceSession: (origin?: string) =>
    ipcRenderer.invoke(IPC_CHANNELS.NET_CLEAR_SESSION, origin) as Promise<void>,
  setWakeLock: (enabled: boolean) =>
    ipcRenderer.invoke(IPC_CHANNELS.APP_SET_WAKE_LOCK, enabled) as Promise<boolean>,
  openExternal: (url: string) =>
    ipcRenderer.invoke(IPC_CHANNELS.APP_OPEN_EXTERNAL, url) as Promise<void>,
  updater: {
    getState: () => ipcRenderer.invoke(IPC_CHANNELS.UPDATER_GET_STATE) as Promise<AppUpdateState>,
    checkForUpdates: () =>
      ipcRenderer.invoke(IPC_CHANNELS.UPDATER_CHECK) as Promise<AppUpdateState>,
    downloadUpdate: () => ipcRenderer.invoke(IPC_CHANNELS.UPDATER_DOWNLOAD) as Promise<void>,
    quitAndInstall: () => ipcRenderer.invoke(IPC_CHANNELS.UPDATER_INSTALL) as Promise<void>,
    setChannel: (channel: UpdateChannel) =>
      ipcRenderer.invoke(IPC_CHANNELS.UPDATER_SET_CHANNEL, channel) as Promise<AppUpdateState>,
    onStateChange: (listener: (state: AppUpdateState) => void) => {
      const handler = (_event: Electron.IpcRendererEvent, state: AppUpdateState) => {
        listener(state);
      };
      ipcRenderer.on(IPC_CHANNELS.UPDATER_STATE_EVENT, handler);
      return () => {
        ipcRenderer.removeListener(IPC_CHANNELS.UPDATER_STATE_EVENT, handler);
      };
    },
  },
};

contextBridge.exposeInMainWorld('lumenDesktop', bridge);
