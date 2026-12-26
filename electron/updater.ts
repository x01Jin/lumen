import { app, BrowserWindow } from 'electron';
import fs from 'fs';
import path from 'path';
import {
  createInitialUpdateState,
  formatUpdateError,
  normalizeReleaseNotes,
  type AppUpdateState,
  type UpdateChannel,
} from '../src/lib/updater-state';
import { IPC_CHANNELS } from './ipc-channels';

interface UpdaterPrefs {
  channel: UpdateChannel;
}

interface ElectronAutoUpdaterLike {
  autoDownload: boolean;
  autoInstallOnAppQuit: boolean;
  allowPrerelease: boolean;
  allowDowngrade: boolean;
  setFeedURL(options: { provider: 'github'; owner: string; repo: string }): void;
  on(event: string, listener: (...args: unknown[]) => void): void;
  checkForUpdates(): Promise<unknown>;
  downloadUpdate(): Promise<unknown>;
  quitAndInstall(isSilent?: boolean, isForceRunAfter?: boolean): void;
}

export class AppUpdaterController {
  private state: AppUpdateState;
  private autoUpdater: ElectronAutoUpdaterLike | null = null;
  private initialization: Promise<ElectronAutoUpdaterLike | null> | null = null;
  private prefsPath: string;

  constructor() {
    this.prefsPath = path.join(app.getPath('userData'), 'updater-prefs.json');
    const savedChannel = this.readSavedChannel();
    this.state = createInitialUpdateState(app.getVersion(), true, savedChannel);
  }

  private readSavedChannel(): UpdateChannel {
    try {
      const raw = fs.readFileSync(this.prefsPath, 'utf8');
      const parsed = JSON.parse(raw) as Partial<UpdaterPrefs>;
      if (parsed.channel === 'beta' || parsed.channel === 'stable') {
        return parsed.channel;
      }
    } catch {
      // Default to stable
    }
    return 'stable';
  }

  private writeSavedChannel(channel: UpdateChannel): void {
    try {
      fs.writeFileSync(this.prefsPath, JSON.stringify({ channel }, null, 2), 'utf8');
    } catch {
      // Ignore write failures
    }
  }

  private setState(patch: Partial<AppUpdateState>): AppUpdateState {
    this.state = {
      ...this.state,
      ...patch,
      currentVersion: app.getVersion(),
    };
    for (const win of BrowserWindow.getAllWindows()) {
      if (!win.isDestroyed()) {
        win.webContents.send(IPC_CHANNELS.UPDATER_STATE_EVENT, this.state);
      }
    }
    return this.state;
  }

  private ensureUpdater(): Promise<ElectronAutoUpdaterLike | null> {
    if (!this.initialization) this.initialization = this.initializeUpdater();
    return this.initialization;
  }

  private async initializeUpdater(): Promise<ElectronAutoUpdaterLike | null> {
    if (!app.isPackaged) {
      return null;
    }

    try {
      const mod = await import('electron-updater');
      const updater = (mod.autoUpdater ??
        (mod as unknown as { default?: { autoUpdater?: ElectronAutoUpdaterLike } }).default
          ?.autoUpdater) as ElectronAutoUpdaterLike | undefined;
      if (!updater) return null;

      // Pre-1.0.1 installers shipped without app-update.yml. Point those installs
      // at the same public GitHub releases feed declared in electron-builder.yml.
      if (!fs.existsSync(path.join(process.resourcesPath, 'app-update.yml'))) {
        updater.setFeedURL({ provider: 'github', owner: 'x01Jin', repo: 'lumen' });
      }

      updater.autoDownload = false;
      updater.autoInstallOnAppQuit = true;
      updater.allowPrerelease = this.state.channel === 'beta';
      updater.allowDowngrade = false;

      updater.on('checking-for-update', () => {
        this.setState({ stage: 'checking', error: undefined });
      });

      updater.on('update-available', (info: unknown) => {
        const obj = (info && typeof info === 'object' ? info : {}) as {
          version?: string;
          releaseNotes?: unknown;
        };
        this.setState({
          stage: 'available',
          availableVersion: obj.version,
          releaseNotes: normalizeReleaseNotes(obj.releaseNotes),
          checkedAt: Date.now(),
          error: undefined,
        });
      });

      updater.on('update-not-available', () => {
        this.setState({
          stage: 'not-available',
          availableVersion: undefined,
          releaseNotes: undefined,
          checkedAt: Date.now(),
          error: undefined,
        });
      });

      updater.on('download-progress', (progress: unknown) => {
        const obj = (progress && typeof progress === 'object' ? progress : {}) as {
          percent?: number;
          bytesPerSecond?: number;
        };
        this.setState({
          stage: 'downloading',
          progressPercent: typeof obj.percent === 'number' ? Math.round(obj.percent) : undefined,
          bytesPerSecond: typeof obj.bytesPerSecond === 'number' ? obj.bytesPerSecond : undefined,
        });
      });

      updater.on('update-downloaded', (info: unknown) => {
        const obj = (info && typeof info === 'object' ? info : {}) as {
          version?: string;
          releaseNotes?: unknown;
        };
        this.setState({
          stage: 'downloaded',
          availableVersion: obj.version ?? this.state.availableVersion,
          releaseNotes: normalizeReleaseNotes(obj.releaseNotes) ?? this.state.releaseNotes,
          progressPercent: 100,
          error: undefined,
        });
      });

      updater.on('error', (err: unknown) => {
        const message = formatUpdateError(err, 'Update check failed');
        this.setState({
          stage: 'error',
          checkedAt: Date.now(),
          error: message,
        });
      });

      this.autoUpdater = updater;
      return updater;
    } catch (err) {
      const message = formatUpdateError(err, 'Auto-updater module unavailable');
      this.setState({ stage: 'error', error: message });
      return null;
    }
  }

  getState(): AppUpdateState {
    return this.state;
  }

  async setChannel(channel: UpdateChannel): Promise<AppUpdateState> {
    const safeChannel: UpdateChannel = channel === 'beta' ? 'beta' : 'stable';
    this.writeSavedChannel(safeChannel);
    const updater = await this.ensureUpdater();
    if (updater) {
      updater.allowPrerelease = safeChannel === 'beta';
    }
    return this.setState({ channel: safeChannel });
  }

  async checkForUpdates(): Promise<AppUpdateState> {
    if (!app.isPackaged) {
      return this.setState({
        stage: 'not-available',
        checkedAt: Date.now(),
        error: 'Auto-updates run in packaged installer builds (GitHub Releases).',
      });
    }

    if (this.state.stage === 'checking' || this.state.stage === 'downloading') {
      return this.state;
    }

    const updater = await this.ensureUpdater();
    if (!updater) {
      return this.setState({
        stage: 'error',
        checkedAt: Date.now(),
        error: 'Auto-updater is not configured for this build.',
      });
    }

    try {
      this.setState({ stage: 'checking', error: undefined });
      await updater.checkForUpdates();
    } catch (err) {
      const message = formatUpdateError(err, 'Unable to check for updates');
      this.setState({ stage: 'error', checkedAt: Date.now(), error: message });
    }
    return this.state;
  }

  async downloadUpdate(): Promise<void> {
    if (this.state.stage === 'downloading' || this.state.stage === 'downloaded') {
      return;
    }
    const updater = await this.ensureUpdater();
    if (!updater) return;
    try {
      this.setState({ stage: 'downloading', progressPercent: 0, error: undefined });
      await updater.downloadUpdate();
    } catch (err) {
      this.setState({
        stage: 'error',
        checkedAt: Date.now(),
        error: formatUpdateError(err, 'Unable to download the update'),
      });
    }
  }

  quitAndInstall(): void {
    if (!this.autoUpdater) return;
    try {
      this.autoUpdater.quitAndInstall(false, true);
    } catch (err) {
      this.setState({
        stage: 'error',
        checkedAt: Date.now(),
        error: formatUpdateError(err, 'Unable to install the update'),
      });
    }
  }

  scheduleStartupCheck(): void {
    if (!app.isPackaged) return;
    setTimeout(() => {
      void this.checkForUpdates();
    }, 12_000);
  }
}
