import { app, BrowserWindow, ipcMain, powerSaveBlocker, protocol } from 'electron';
import fs from 'fs';
import path from 'path';
import { serializeNetworkFailure } from '../src/lib/network-errors';
import type {
  ProxyRequestOptions,
  UpdateChannel,
  VerifySourceOptions,
  WebviewFetchOptions,
} from '../src/platform/types';
import { IPC_CHANNELS, MEDIA_SCHEME } from './ipc-channels';
import {
  clearSourceSession,
  getSourcesSession,
  proxyFetchForIpc,
  registerMediaProtocol,
} from './network';
import { AppUpdaterController } from './updater';
import {
  openSafeExternalUrl,
  verifySourceInApp,
  webviewFetchInApp,
} from './webview-solver';

// Register custom image proxy scheme before app is ready
protocol.registerSchemesAsPrivileged([
  {
    scheme: MEDIA_SCHEME,
    privileges: {
      standard: true,
      secure: true,
      supportFetchAPI: true,
      corsEnabled: true,
    },
  },
]);

interface WindowBoundsState {
  width: number;
  height: number;
  x?: number;
  y?: number;
  isMaximized?: boolean;
}

let mainWindow: BrowserWindow | null = null;
let wakeLockId: number | null = null;
let updaterController: AppUpdaterController | null = null;

function getWindowStatePath(): string {
  return path.join(app.getPath('userData'), 'window-state.json');
}

function loadWindowBounds(): WindowBoundsState {
  try {
    const raw = fs.readFileSync(getWindowStatePath(), 'utf8');
    const parsed = JSON.parse(raw) as Partial<WindowBoundsState>;
    if (
      typeof parsed.width === 'number' &&
      parsed.width >= 640 &&
      typeof parsed.height === 'number' &&
      parsed.height >= 480
    ) {
      return {
        width: parsed.width,
        height: parsed.height,
        x: typeof parsed.x === 'number' ? parsed.x : undefined,
        y: typeof parsed.y === 'number' ? parsed.y : undefined,
        isMaximized: Boolean(parsed.isMaximized),
      };
    }
  } catch {
    // Use defaults
  }
  return { width: 1360, height: 860 };
}

function saveWindowBounds(win: BrowserWindow): void {
  if (win.isDestroyed()) return;
  try {
    const isMaximized = win.isMaximized();
    const bounds = isMaximized ? win.getNormalBounds() : win.getBounds();
    const payload: WindowBoundsState = {
      width: bounds.width,
      height: bounds.height,
      x: bounds.x,
      y: bounds.y,
      isMaximized,
    };
    fs.writeFileSync(getWindowStatePath(), JSON.stringify(payload, null, 2), 'utf8');
  } catch {
    // Ignore persistence errors
  }
}

function createMainWindow(): BrowserWindow {
  const saved = loadWindowBounds();
  const preloadPath = path.join(__dirname, 'preload.cjs');

  const win = new BrowserWindow({
    width: saved.width,
    height: saved.height,
    x: saved.x,
    y: saved.y,
    minWidth: 760,
    minHeight: 540,
    title: 'Lumen',
    backgroundColor: '#0e1117',
    autoHideMenuBar: true,
    show: false,
    webPreferences: {
      preload: preloadPath,
      contextIsolation: true,
      nodeIntegration: false,
      sandbox: true,
      webSecurity: true,
      allowRunningInsecureContent: false,
    },
  });

  if (saved.isMaximized) {
    win.maximize();
  }

  win.once('ready-to-show', () => {
    win.show();
  });

  // Never allow untrusted external links to navigate or open inside the main app shell
  win.webContents.setWindowOpenHandler(({ url }) => {
    openSafeExternalUrl(url);
    return { action: 'deny' };
  });

  win.webContents.on('will-navigate', (event, targetUrl) => {
    const devUrl = process.env.ELECTRON_DEV_URL;
    const isAllowedLocal =
      (devUrl && targetUrl.startsWith(devUrl)) || targetUrl.startsWith('file://');
    if (!isAllowedLocal) {
      event.preventDefault();
      openSafeExternalUrl(targetUrl);
    }
  });

  let saveTimer: ReturnType<typeof setTimeout> | null = null;
  const scheduleSave = () => {
    if (saveTimer) clearTimeout(saveTimer);
    saveTimer = setTimeout(() => saveWindowBounds(win), 250);
  };
  win.on('resize', scheduleSave);
  win.on('move', scheduleSave);
  win.on('close', () => saveWindowBounds(win));
  win.on('closed', () => {
    if (mainWindow === win) mainWindow = null;
  });

  const devUrl = process.env.ELECTRON_DEV_URL;
  if (devUrl) {
    void win.loadURL(devUrl);
  } else {
    const indexHtml = path.join(__dirname, '..', 'dist', 'index.html');
    void win.loadFile(indexHtml);
  }

  return win;
}

function registerIpcHandlers(): void {
  ipcMain.handle(IPC_CHANNELS.APP_GET_VERSION, () => app.getVersion());

  ipcMain.handle(IPC_CHANNELS.APP_OPEN_EXTERNAL, (_event, url: unknown) => {
    if (typeof url === 'string') {
      openSafeExternalUrl(url);
    }
  });

  ipcMain.handle(IPC_CHANNELS.APP_SET_WAKE_LOCK, (_event, enabled: unknown) => {
    if (enabled) {
      if (wakeLockId === null || !powerSaveBlocker.isStarted(wakeLockId)) {
        wakeLockId = powerSaveBlocker.start('prevent-display-sleep');
      }
      return true;
    }
    if (wakeLockId !== null && powerSaveBlocker.isStarted(wakeLockId)) {
      powerSaveBlocker.stop(wakeLockId);
    }
    wakeLockId = null;
    return false;
  });

  ipcMain.handle(IPC_CHANNELS.NET_PROXY_FETCH, (_event, options: ProxyRequestOptions) =>
    proxyFetchForIpc(options)
  );

  ipcMain.handle(
    IPC_CHANNELS.NET_VERIFY_SOURCE,
    (_event, url: string, options?: VerifySourceOptions) =>
      verifySourceInApp(mainWindow, url, options)
  );

  ipcMain.handle(
    IPC_CHANNELS.NET_WEBVIEW_FETCH,
    async (_event, url: string, options?: WebviewFetchOptions) => {
      try {
        return { ok: true, result: await webviewFetchInApp(mainWindow, url, options) };
      } catch (error) {
        return { ok: false, error: serializeNetworkFailure(error, { url }) };
      }
    }
  );

  ipcMain.handle(IPC_CHANNELS.NET_CLEAR_SESSION, (_event, origin?: string) =>
    clearSourceSession(typeof origin === 'string' && origin ? origin : undefined)
  );

  ipcMain.handle(IPC_CHANNELS.UPDATER_GET_STATE, () => updaterController?.getState());
  ipcMain.handle(IPC_CHANNELS.UPDATER_CHECK, () => updaterController?.checkForUpdates());
  ipcMain.handle(IPC_CHANNELS.UPDATER_DOWNLOAD, () => updaterController?.downloadUpdate());
  ipcMain.handle(IPC_CHANNELS.UPDATER_INSTALL, () => updaterController?.quitAndInstall());
  ipcMain.handle(IPC_CHANNELS.UPDATER_SET_CHANNEL, (_event, channel: UpdateChannel) =>
    updaterController?.setChannel(channel)
  );
}

const gotSingleInstanceLock = app.requestSingleInstanceLock();
if (!gotSingleInstanceLock) {
  app.quit();
} else {
  app.on('second-instance', () => {
    if (!mainWindow) return;
    if (mainWindow.isMinimized()) mainWindow.restore();
    mainWindow.focus();
  });

  void app.whenReady().then(() => {
    getSourcesSession();
    registerMediaProtocol();
    updaterController = new AppUpdaterController();
    registerIpcHandlers();
    mainWindow = createMainWindow();
    updaterController.scheduleStartupCheck();

    app.on('activate', () => {
      if (BrowserWindow.getAllWindows().length === 0) {
        mainWindow = createMainWindow();
      }
    });
  });

  app.on('before-quit', () => {
    if (wakeLockId !== null && powerSaveBlocker.isStarted(wakeLockId)) {
      powerSaveBlocker.stop(wakeLockId);
      wakeLockId = null;
    }
  });

  app.on('window-all-closed', () => {
    if (wakeLockId !== null && powerSaveBlocker.isStarted(wakeLockId)) {
      powerSaveBlocker.stop(wakeLockId);
      wakeLockId = null;
    }
    if (process.platform !== 'darwin') {
      app.quit();
    }
  });
}
