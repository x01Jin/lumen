import { useEffect, useMemo, useState, type ComponentType } from 'react';
import { useLiveQuery } from 'dexie-react-hooks';
import {
  ArrowDownToLine,
  BookMarked,
  BookOpen,
  Compass,
  Copy,
  Download,
  HardDrive,
  Keyboard,
  Palette,
  RefreshCw,
  RotateCcw,
  Search,
  Sliders,
  Trash2,
  Upload,
  Wrench,
} from 'lucide-react';
import { db } from '../../db';
import { ACCENT_PRESETS, DEFAULT_SETTINGS, READER_FONTS, READER_THEMES } from '../../db/defaults';
import { useAppStore } from '../../app/store';
import { platform, type AppUpdateState, type UpdateChannel } from '../../platform';
import { exportBackup, restoreBackupFile } from '../backup/service';
import { formatBytes } from '../../lib/chapter-utils';
import { eventToShortcutString } from '../../lib/shortcuts';
import type { AccentPreset, ReaderThemeId, ShortcutMap } from '../../types';

type SettingsSection =
  | 'general'
  | 'appearance'
  | 'library'
  | 'reader'
  | 'browse'
  | 'downloads'
  | 'backup'
  | 'shortcuts'
  | 'advanced';

const SECTIONS: Array<{
  id: SettingsSection;
  label: string;
  keywords: string;
  icon: ComponentType<{ className?: string }>;
}> = [
  { id: 'general', label: 'General', keywords: 'date time updates version channel', icon: Sliders },
  { id: 'appearance', label: 'Appearance', keywords: 'theme dark light accent scale density contrast motion', icon: Palette },
  { id: 'library', label: 'Library', keywords: 'categories updates skip completed concurrency', icon: BookMarked },
  { id: 'reader', label: 'Reader Defaults', keywords: 'font scroll paged theme code editor stealth', icon: BookOpen },
  { id: 'browse', label: 'Browse', keywords: 'catalog view grid list search', icon: Compass },
  { id: 'downloads', label: 'Downloads', keywords: 'offline cooldown concurrency delete auto', icon: Download },
  { id: 'backup', label: 'Backup & Storage', keywords: 'export import zip json restore cache images', icon: HardDrive },
  { id: 'shortcuts', label: 'Shortcuts', keywords: 'keyboard keys hotkeys bindings', icon: Keyboard },
  { id: 'advanced', label: 'Advanced & Diagnostics', keywords: 'proxy timeout user agent logs session reset', icon: Wrench },
];

export function SettingsPage() {
  const settings = useAppStore((s) => s.settings);
  const updateSettings = useAppStore((s) => s.updateSettings);
  const diagnostics = useAppStore((s) => s.diagnostics);
  const clearDiagnostics = useAppStore((s) => s.clearDiagnostics);

  const [section, setSection] = useState<SettingsSection>('general');
  const [sectionQuery, setSectionQuery] = useState('');
  const [restoreMode, setRestoreMode] = useState<'merge' | 'replace'>('merge');
  const [recordingKey, setRecordingKey] = useState<keyof ShortcutMap | null>(null);
  const [updateState, setUpdateState] = useState<AppUpdateState | null>(null);
  const [clearingSession, setClearingSession] = useState(false);

  const visibleSections = useMemo(() => {
    const q = sectionQuery.trim().toLowerCase();
    if (!q) return SECTIONS;
    return SECTIONS.filter(
      (s) => s.label.toLowerCase().includes(q) || s.keywords.toLowerCase().includes(q)
    );
  }, [sectionQuery]);

  const categories = useLiveQuery(() => db.categories.orderBy('sortOrder').toArray(), []) ?? [];
  const contents = useLiveQuery(() => db.chapterContent.toArray(), []) ?? [];
  const images = useLiveQuery(() => db.images.toArray(), []) ?? [];

  const chapterBytes = contents.reduce((s, c) => s + (c.byteSize || 0), 0);
  const imageBytes = images.reduce((s, i) => s + (i.byteSize || 0), 0);

  useEffect(() => {
    let active = true;
    void platform.updater.getState().then((s) => {
      if (active) setUpdateState(s);
    });
    const unsub = platform.updater.subscribe((next) => {
      if (active) setUpdateState(next);
    });
    return () => {
      active = false;
      unsub();
    };
  }, []);

  const handleClearSourceSession = async () => {
    setClearingSession(true);
    try {
      await platform.clearSourceSession();
      useAppStore.getState().addToast({
        message: 'Cleared saved desktop source session cookies and cache.',
        variant: 'info',
      });
    } catch (err) {
      useAppStore.getState().addToast({
        message: err instanceof Error ? err.message : 'Failed to clear source session',
        variant: 'error',
      });
    } finally {
      setClearingSession(false);
    }
  };

  const handleRestoreBackup = async () => {
    const files = await platform.openFile('.json,.zip', false);
    const file = files[0];
    if (!file) return;
    try {
      const res = await restoreBackupFile(file, restoreMode);
      useAppStore.getState().addToast({
        message: `Restored ${res.novelsRestored} novel(s) and ${res.chaptersRestored} chapter(s) (${restoreMode}).`,
        variant: 'success',
      });
    } catch (err) {
      useAppStore.getState().addToast({
        message: err instanceof Error ? err.message : 'Backup restore failed',
        variant: 'error',
      });
    }
  };

  const handleCopyDiagnostics = async () => {
    const text = diagnostics
      .map(
        (d) =>
          `[${new Date(d.timestamp).toISOString()}] [${d.level.toUpperCase()}] [${d.source}] ${d.message}${
            d.detail ? `: ${d.detail}` : ''
          }`
      )
      .join('\n');
    const ok = await platform.copyText(text || 'No diagnostic entries recorded.');
    useAppStore.getState().addToast({
      message: ok ? 'Copied diagnostics log.' : 'Failed to copy log.',
      variant: ok ? 'success' : 'warning',
    });
  };

  return (
    <div className="mx-auto max-w-[1200px] space-y-5">
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div>
          <h1 className="text-2xl font-bold tracking-tight text-slate-950 dark:text-white">
            Settings
          </h1>
          <p className="mt-0.5 text-sm text-slate-600 dark:text-slate-400">
            All preferences save locally on your device and apply right away.
          </p>
        </div>
        <div className="relative w-full sm:w-64">
          <Search className="pointer-events-none absolute top-1/2 left-2.5 h-3.5 w-3.5 -translate-y-1/2 text-slate-400" />
          <input
            type="search"
            value={sectionQuery}
            onChange={(e) => {
              const val = e.target.value;
              setSectionQuery(val);
              const q = val.trim().toLowerCase();
              if (q) {
                const hit = SECTIONS.find(
                  (s) => s.label.toLowerCase().includes(q) || s.keywords.toLowerCase().includes(q)
                );
                if (hit) setSection(hit.id);
              }
            }}
            placeholder="Find a setting (e.g. code, font)..."
            aria-label="Filter settings sections"
            className="h-9 w-full rounded-lg border border-slate-200 bg-white pr-3 pl-8 text-xs dark:border-slate-800 dark:bg-[#161b22]"
          />
        </div>
      </div>

      <div className="grid gap-4 xl:grid-cols-[216px_minmax(0,1fr)] xl:gap-6">
        {/* Section Nav */}
        <nav aria-label="Settings sections" className="hidden space-y-1 xl:block">
          {visibleSections.map((s) => {
            const Icon = s.icon;
            return (
              <button
                key={s.id}
                type="button"
                aria-current={section === s.id ? 'page' : undefined}
                onClick={() => setSection(s.id)}
                className={`flex h-9 w-full items-center gap-2.5 rounded-lg px-3 text-left text-sm font-medium transition-colors ${
                  section === s.id
                    ? 'bg-[var(--lumen-accent-soft)] text-[var(--lumen-accent)] font-semibold'
                    : 'text-slate-600 hover:bg-slate-100 hover:text-slate-900 dark:text-slate-400 dark:hover:bg-slate-800 dark:hover:text-white'
                }`}
              >
                <Icon className="h-4 w-4 shrink-0" aria-hidden="true" />
                <span className="truncate">{s.label}</span>
              </button>
            );
          })}
        </nav>

        <label className="block text-xs xl:hidden">
          <span className="mb-1.5 block font-medium text-slate-600 dark:text-slate-300">
            Settings section
          </span>
          <select
            value={section}
            onChange={(e) => setSection(e.target.value as SettingsSection)}
            className="h-10 w-full rounded-lg border border-slate-300 bg-white px-3 text-sm text-slate-900 dark:border-slate-700 dark:bg-slate-950 dark:text-slate-100"
          >
            {SECTIONS.map((item) => (
              <option key={item.id} value={item.id}>
                {item.label}
              </option>
            ))}
          </select>
        </label>

        {/* Settings Panel */}
        <div className="min-w-0 space-y-5 rounded-xl border border-slate-200 bg-white p-4 sm:p-6 dark:border-slate-800 dark:bg-[#161b22]">
          {section === 'general' && (
            <div className="space-y-4">
              <h2 className="text-base font-semibold">General</h2>
              <label className="flex flex-col gap-1.5 text-xs">
                <span className="font-medium">Date format</span>
                <select
                  value={settings.general.dateFormat}
                  onChange={(e) =>
                    void updateSettings((s) => ({
                      ...s,
                      general: {
                        ...s.general,
                        dateFormat: e.target.value as typeof s.general.dateFormat,
                      },
                    }))
                  }
                  className="h-9 w-64 rounded-lg border border-slate-300 bg-white px-2.5 text-sm dark:border-slate-700 dark:bg-slate-950"
                >
                  <option value="MMM D, YYYY">Dec 16, 2026</option>
                  <option value="YYYY-MM-DD">2026-12-16</option>
                  <option value="DD/MM/YYYY">16/12/2026</option>
                </select>
              </label>

              <label className="flex items-center justify-between gap-4 py-1 text-sm">
                <div>
                  <div className="font-medium">Relative timestamps</div>
                  <p className="text-xs text-slate-500">Show “2h ago” instead of calendar dates for recent items.</p>
                </div>
                <input
                  type="checkbox"
                  checked={settings.general.relativeTimestamps}
                  onChange={(e) =>
                    void updateSettings((s) => ({
                      ...s,
                      general: { ...s.general, relativeTimestamps: e.target.checked },
                    }))
                  }
                  className="h-4 w-4 accent-[var(--lumen-accent)]"
                />
              </label>

              <label className="flex items-center justify-between gap-4 py-1 text-sm">
                <div>
                  <div className="font-medium">Confirm destructive actions</div>
                  <p className="text-xs text-slate-500">Ask before clearing reading history or bulk downloads.</p>
                </div>
                <input
                  type="checkbox"
                  checked={settings.general.confirmDelete}
                  onChange={(e) =>
                    void updateSettings((s) => ({
                      ...s,
                      general: { ...s.general, confirmDelete: e.target.checked },
                    }))
                  }
                  className="h-4 w-4 accent-[var(--lumen-accent)]"
                />
              </label>

              <label className="flex flex-col gap-1.5 text-xs">
                <span className="font-medium">Reading stats inactivity timeout (seconds)</span>
                <input
                  type="number"
                  min={30}
                  max={900}
                  value={settings.general.inactivityTimeoutSec}
                  onChange={(e) =>
                    void updateSettings((s) => ({
                      ...s,
                      general: { ...s.general, inactivityTimeoutSec: Math.max(30, Number(e.target.value) || 120) },
                    }))
                  }
                  className="h-9 w-36 rounded-lg border border-slate-300 bg-transparent px-3 text-sm tabular-nums dark:border-slate-700"
                />
              </label>

              {/* Desktop App Updates */}
              <div className="space-y-3 border-t border-slate-200 pt-5 dark:border-slate-800">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div>
                    <h3 className="text-sm font-semibold">App Updates</h3>
                    <p className="text-xs text-slate-500">
                      Current version:{' '}
                      <span className="font-mono">{updateState?.currentVersion ?? 'Unknown'}</span>
                      {' · '}
                      {platform.capabilities.autoUpdate ? 'Desktop app' : 'Web preview'}
                    </p>
                  </div>
                  {platform.capabilities.autoUpdate && (
                    <label className="flex items-center gap-2 text-xs">
                      <span className="font-medium text-slate-600 dark:text-slate-400">Channel</span>
                      <select
                        value={updateState?.channel ?? 'stable'}
                        onChange={(e) =>
                          void platform.updater
                            .setChannel(e.target.value as UpdateChannel)
                            .then((s) => setUpdateState(s))
                        }
                        className="h-8 rounded-lg border border-slate-300 bg-white px-2 text-xs dark:border-slate-700 dark:bg-slate-950"
                      >
                        <option value="stable">Stable</option>
                        <option value="beta">Beta (pre-releases)</option>
                      </select>
                    </label>
                  )}
                </div>

                {platform.capabilities.autoUpdate ? (
                  <div className="space-y-3 rounded-lg border border-slate-200 bg-slate-50/70 p-3.5 text-xs dark:border-slate-800 dark:bg-slate-900/50">
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <div className="space-y-0.5">
                        <span className="font-medium text-slate-800 dark:text-slate-200">
                          {updateState?.stage === 'checking' && 'Checking for updates...'}
                          {updateState?.stage === 'available' &&
                            `Lumen ${updateState.availableVersion || ''} is ready to download.`}
                          {updateState?.stage === 'downloading' &&
                            `Downloading Lumen ${updateState.availableVersion || ''} (${updateState.progressPercent ?? 0}%)${
                              updateState.bytesPerSecond
                                ? ` · ${formatBytes(updateState.bytesPerSecond)}/s`
                                : ''
                            }`}
                          {updateState?.stage === 'downloaded' &&
                            `Lumen ${updateState.availableVersion || ''} is ready to install.`}
                          {updateState?.stage === 'installing' &&
                            'Installing update and restarting Lumen...'}
                          {updateState?.stage === 'not-available' &&
                            (updateState.error || 'You are up to date.')}
                          {updateState?.stage === 'error' &&
                            (updateState.error || 'Could not check for updates.')}
                          {(!updateState || updateState.stage === 'idle') &&
                            'Lumen checks for updates automatically when you open the app.'}
                        </span>
                        {updateState?.stage === 'downloaded' && (
                          <p className="text-[11px] text-slate-500 dark:text-slate-400">
                            Lumen will close, install silently, and reopen automatically.
                          </p>
                        )}
                      </div>
                      <div className="flex items-center gap-2">
                        {updateState?.stage === 'available' && (
                          <button
                            type="button"
                            onClick={() => void platform.updater.downloadUpdate()}
                            className="inline-flex h-8 items-center gap-1.5 rounded-lg bg-[var(--lumen-accent)] px-3 font-medium text-[var(--lumen-accent-fg)] hover:opacity-90"
                          >
                            <ArrowDownToLine className="h-3.5 w-3.5" aria-hidden="true" />
                            Download update
                          </button>
                        )}
                        {updateState?.stage === 'downloaded' && (
                          <button
                            type="button"
                            onClick={() => void platform.updater.quitAndInstall()}
                            className="inline-flex h-8 items-center gap-1.5 rounded-lg bg-[var(--lumen-accent)] px-3 font-medium text-[var(--lumen-accent-fg)] hover:opacity-90"
                          >
                            <RefreshCw className="h-3.5 w-3.5" aria-hidden="true" />
                            Restart &amp; update
                          </button>
                        )}
                        <button
                          type="button"
                          disabled={
                            updateState?.stage === 'checking' ||
                            updateState?.stage === 'downloading' ||
                            updateState?.stage === 'installing'
                          }
                          onClick={() =>
                            void platform.updater.checkForUpdates().then((s) => setUpdateState(s))
                          }
                          className="inline-flex h-8 items-center gap-1.5 rounded-lg border border-slate-300 bg-white px-3 font-medium text-slate-700 hover:bg-slate-50 hover:text-slate-950 disabled:opacity-50 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-200 dark:hover:bg-slate-800 dark:hover:text-white"
                        >
                          <RefreshCw
                            className={`h-3.5 w-3.5 ${
                              updateState?.stage === 'checking' || updateState?.stage === 'installing'
                                ? 'animate-spin'
                                : ''
                            }`}
                            aria-hidden="true"
                          />
                          Check for updates
                        </button>
                      </div>
                    </div>
                    {updateState?.stage === 'downloading' && (
                      <div
                        className="h-1.5 w-full overflow-hidden rounded-full bg-slate-200 dark:bg-slate-800"
                        role="progressbar"
                        aria-valuenow={updateState.progressPercent ?? 0}
                        aria-valuemin={0}
                        aria-valuemax={100}
                        aria-label="Update download progress"
                      >
                        <div
                          className="h-full rounded-full bg-[var(--lumen-accent)] transition-[width] duration-200"
                          style={{ width: `${Math.min(100, Math.max(2, updateState.progressPercent ?? 0))}%` }}
                        />
                      </div>
                    )}
                    {updateState?.releaseNotes && (
                      <div className="max-h-48 space-y-1.5 overflow-y-auto border-t border-slate-200 pt-2.5 text-[11px] leading-relaxed text-slate-600 dark:border-slate-800 dark:text-slate-300">
                        {updateState.releaseNotes.split('\n').map((line, idx) => {
                          const trimmed = line.trim();
                          if (!trimmed) return null;
                          if (trimmed.startsWith('- ')) {
                            return (
                              <div key={idx} className="flex gap-1.5 pl-1">
                                <span className="select-none text-slate-400">•</span>
                                <span>{trimmed.slice(2)}</span>
                              </div>
                            );
                          }
                          return (
                            <p
                              key={idx}
                              className={
                                idx === 0
                                  ? 'font-semibold text-slate-800 dark:text-slate-100'
                                  : 'text-slate-500 dark:text-slate-400'
                              }
                            >
                              {trimmed}
                            </p>
                          );
                        })}
                      </div>
                    )}
                  </div>
                ) : (
                  <p className="text-xs text-slate-500">
                    Automatic updates and in-app site verification activate automatically when running the installed Lumen desktop app.
                  </p>
                )}
              </div>
            </div>
          )}

          {section === 'appearance' && (
            <div className="space-y-5">
              <h2 className="text-base font-semibold">Appearance</h2>

              <div className="space-y-2">
                <div className="text-xs font-medium">App theme</div>
                <div className="flex gap-2">
                  {(['system', 'light', 'dark'] as const).map((t) => (
                    <button
                      key={t}
                      type="button"
                      aria-pressed={settings.appearance.theme === t}
                      onClick={() =>
                        void updateSettings((s) => ({
                          ...s,
                          appearance: { ...s.appearance, theme: t },
                        }))
                      }
                      className={`h-9 rounded-lg border px-4 text-xs font-medium capitalize ${
                        settings.appearance.theme === t
                          ? 'border-[var(--lumen-accent)] bg-[var(--lumen-accent-soft)] text-[var(--lumen-accent)]'
                          : 'border-slate-200 dark:border-slate-700'
                      }`}
                    >
                      {t}
                    </button>
                  ))}
                </div>
              </div>

              <div className="space-y-2">
                <div className="text-xs font-medium">Accent color</div>
                <div className="flex flex-wrap gap-2">
                  {(Object.keys(ACCENT_PRESETS) as AccentPreset[]).map((key) => (
                    <button
                      key={key}
                      type="button"
                      aria-pressed={settings.appearance.accent === key}
                      onClick={() =>
                        void updateSettings((s) => ({
                          ...s,
                          appearance: { ...s.appearance, accent: key },
                        }))
                      }
                      className={`inline-flex h-9 items-center gap-2 rounded-lg border px-3 text-xs font-medium ${
                        settings.appearance.accent === key
                          ? 'border-[var(--lumen-accent)] bg-[var(--lumen-accent-soft)]'
                          : 'border-slate-200 dark:border-slate-700'
                      }`}
                    >
                      <span
                        aria-hidden="true"
                        className="h-3 w-3 rounded-sm"
                        style={{ backgroundColor: ACCENT_PRESETS[key].light }}
                      />
                      {ACCENT_PRESETS[key].label}
                    </button>
                  ))}
                </div>
              </div>

              <div className="space-y-2">
                <div className="text-xs font-medium">Interface spacing</div>
                <div className="flex gap-2">
                  {(['compact', 'normal', 'comfortable'] as const).map((d) => (
                    <button
                      key={d}
                      type="button"
                      aria-pressed={settings.appearance.density === d}
                      onClick={() =>
                        void updateSettings((s) => ({
                          ...s,
                          appearance: { ...s.appearance, density: d },
                        }))
                      }
                      className={`h-9 rounded-lg border px-4 text-xs font-medium capitalize ${
                        settings.appearance.density === d
                          ? 'border-[var(--lumen-accent)] bg-[var(--lumen-accent-soft)] text-[var(--lumen-accent)]'
                          : 'border-slate-200 dark:border-slate-700'
                      }`}
                    >
                      {d}
                    </button>
                  ))}
                </div>
              </div>

              <label className="block max-w-sm space-y-1 text-xs">
                <span className="flex justify-between font-medium">
                  <span>UI scale</span>
                  <span className="font-mono tabular-nums">
                    {Math.round(settings.appearance.uiScale * 100)}%
                  </span>
                </span>
                <input
                  type="range"
                  min={0.8}
                  max={1.5}
                  step={0.05}
                  value={settings.appearance.uiScale}
                  onChange={(e) =>
                    void updateSettings((s) => ({
                      ...s,
                      appearance: { ...s.appearance, uiScale: Number(e.target.value) },
                    }))
                  }
                  className="w-full accent-[var(--lumen-accent)]"
                />
              </label>

              <label className="flex items-center justify-between gap-4 py-1 text-sm">
                <div>
                  <div className="font-medium">Reduced motion</div>
                  <p className="text-xs text-slate-500">Disable UI transitions and animations across the app.</p>
                </div>
                <input
                  type="checkbox"
                  checked={settings.appearance.reducedMotion}
                  onChange={(e) =>
                    void updateSettings((s) => ({
                      ...s,
                      appearance: { ...s.appearance, reducedMotion: e.target.checked },
                    }))
                  }
                  className="h-4 w-4 accent-[var(--lumen-accent)]"
                />
              </label>

              <label className="flex items-center justify-between gap-4 py-1 text-sm">
                <div>
                  <div className="font-medium">High contrast mode</div>
                  <p className="text-xs text-slate-500">Increase accent and border contrast for readability.</p>
                </div>
                <input
                  type="checkbox"
                  checked={settings.appearance.highContrast}
                  onChange={(e) =>
                    void updateSettings((s) => ({
                      ...s,
                      appearance: { ...s.appearance, highContrast: e.target.checked },
                    }))
                  }
                  className="h-4 w-4 accent-[var(--lumen-accent)]"
                />
              </label>
            </div>
          )}

          {section === 'library' && (
            <div className="space-y-4">
              <h2 className="text-base font-semibold">Library &amp; Updates</h2>
              <label className="flex flex-col gap-1.5 text-xs">
                <span className="font-medium">Default category when adding a novel</span>
                <select
                  value={
                    settings.library.defaultCategoryId === null
                      ? ''
                      : String(settings.library.defaultCategoryId)
                  }
                  onChange={(e) => {
                    const val = e.target.value;
                    void updateSettings((s) => ({
                      ...s,
                      library: {
                        ...s.library,
                        defaultCategoryId:
                          val === '' ? null : val === 'ask' ? 'ask' : Number(val),
                      },
                    }));
                  }}
                  className="h-9 w-64 rounded-lg border border-slate-300 bg-white px-2.5 text-sm dark:border-slate-700 dark:bg-slate-950"
                >
                  <option value="">None (All only)</option>
                  <option value="ask">Always ask</option>
                  {categories.map((c) => (
                    <option key={c.id} value={String(c.id)}>
                      {c.name}
                    </option>
                  ))}
                </select>
              </label>

              <div className="space-y-2 border-t border-slate-200 pt-3 dark:border-slate-800">
                <div className="text-xs font-semibold text-slate-500">Smart-skip filters during updates</div>
                {[
                  { key: 'updateSkipCompleted', label: 'Skip completed novels' },
                  { key: 'updateSkipNotStarted', label: 'Skip novels not yet started' },
                  { key: 'updateSkipHasUnread', label: 'Skip novels that already have unread chapters' },
                ].map((opt) => (
                  <label key={opt.key} className="flex items-center gap-2.5 text-sm">
                    <input
                      type="checkbox"
                      checked={Boolean(settings.library[opt.key as keyof typeof settings.library])}
                      onChange={(e) =>
                        void updateSettings((s) => ({
                          ...s,
                          library: { ...s.library, [opt.key]: e.target.checked },
                        }))
                      }
                      className="h-4 w-4 accent-[var(--lumen-accent)]"
                    />
                    <span>{opt.label}</span>
                  </label>
                ))}
              </div>

              <div className="grid gap-4 sm:grid-cols-2">
                <label className="flex flex-col gap-1.5 text-xs">
                  <span className="font-medium">Update concurrency</span>
                  <input
                    type="number"
                    min={1}
                    max={8}
                    value={settings.library.updateConcurrency}
                    onChange={(e) =>
                      void updateSettings((s) => ({
                        ...s,
                        library: { ...s.library, updateConcurrency: Math.max(1, Number(e.target.value) || 3) },
                      }))
                    }
                    className="h-9 w-full rounded-lg border border-slate-300 bg-transparent px-3 text-sm tabular-nums dark:border-slate-700"
                  />
                </label>

                <label className="flex flex-col gap-1.5 text-xs">
                  <span className="font-medium">Automatic background update interval (hours, 0 = off)</span>
                  <input
                    type="number"
                    min={0}
                    max={72}
                    value={settings.library.autoUpdateIntervalHours}
                    onChange={(e) =>
                      void updateSettings((s) => ({
                        ...s,
                        library: { ...s.library, autoUpdateIntervalHours: Math.max(0, Number(e.target.value) || 0) },
                      }))
                    }
                    className="h-9 w-full rounded-lg border border-slate-300 bg-transparent px-3 text-sm tabular-nums dark:border-slate-700"
                  />
                </label>
              </div>
            </div>
          )}

          {section === 'reader' && (
            <div className="space-y-5">
              <div>
                <h2 className="text-base font-semibold">Reader Defaults</h2>
                <p className="mt-0.5 text-xs text-slate-500">
                  You can also customize every typography, theme, and stealth option live while reading by pressing S (or press C to toggle Code Editor stealth mode).
                </p>
              </div>
              <div className="grid gap-4 sm:grid-cols-2">
                <label className="flex flex-col gap-1.5 text-xs">
                  <span className="font-medium">Default reading mode</span>
                  <select
                    value={settings.reader.mode}
                    onChange={(e) =>
                      void updateSettings((s) => ({
                        ...s,
                        reader: { ...s.reader, mode: e.target.value as 'scroll' | 'paged' },
                      }))
                    }
                    className="h-9 w-full rounded-lg border border-slate-300 bg-white px-2.5 text-sm dark:border-slate-700 dark:bg-slate-950"
                  >
                    <option value="scroll">Scroll mode (continuous)</option>
                    <option value="paged">Paged mode (flip pages like a book)</option>
                  </select>
                </label>
                <label className="flex flex-col gap-1.5 text-xs">
                  <span className="font-medium">Default reader font</span>
                  <select
                    value={settings.reader.fontFamily}
                    onChange={(e) =>
                      void updateSettings((s) => ({
                        ...s,
                        reader: { ...s.reader, fontFamily: e.target.value },
                      }))
                    }
                    className="h-9 w-full rounded-lg border border-slate-300 bg-white px-2.5 text-sm dark:border-slate-700 dark:bg-slate-950"
                  >
                    {READER_FONTS.map((f) => (
                      <option key={f.id} value={f.id}>
                        {f.label}
                      </option>
                    ))}
                  </select>
                </label>
              </div>

              <div className="space-y-2 border-t border-slate-200 pt-4 dark:border-slate-800">
                <div className="text-xs font-medium">Default reader theme</div>
                <div className="grid gap-2 sm:grid-cols-3 lg:grid-cols-4">
                  {(Object.keys(READER_THEMES) as Array<Exclude<ReaderThemeId, 'custom'>>).map(
                    (id) => {
                      const p = READER_THEMES[id];
                      const active = !settings.reader.followSystemTheme && settings.reader.theme === id;
                      return (
                        <button
                          key={id}
                          type="button"
                          aria-pressed={active}
                          onClick={() =>
                            void updateSettings((s) => ({
                              ...s,
                              reader: { ...s.reader, theme: id, followSystemTheme: false },
                            }))
                          }
                          style={{ backgroundColor: p.bg, color: p.fg, borderColor: p.border }}
                          className={`flex h-10 items-center justify-between rounded-lg border px-3 text-left text-xs font-medium ${
                            active ? 'ring-2 ring-[var(--lumen-accent)] ring-offset-1' : ''
                          }`}
                        >
                          <span className="truncate">{p.label}</span>
                          {id === 'code-editor' && (
                            <span className="ml-1 shrink-0 rounded bg-[#0078d4]/20 px-1.5 py-0.5 font-mono text-[9px] text-[#4daafc]">
                              IDE
                            </span>
                          )}
                        </button>
                      );
                    }
                  )}
                </div>
                <label className="flex items-start gap-2.5 pt-2 text-xs">
                  <input
                    type="checkbox"
                    checked={settings.reader.codeModeAutoShowImages}
                    onChange={(e) =>
                      void updateSettings((s) => ({
                        ...s,
                        reader: { ...s.reader, codeModeAutoShowImages: e.target.checked },
                      }))
                    }
                    className="mt-0.5 h-4 w-4 accent-[var(--lumen-accent)]"
                  />
                  <span>
                    <span className="font-medium text-slate-800 dark:text-slate-200">
                      Auto-show illustrations in Code Editor mode
                    </span>
                    <span className="block text-[11px] text-slate-500">
                      Off by default so chapter images stay hidden as <code>&lt;Asset /&gt;</code> stubs until you click to preview them.
                    </span>
                  </span>
                </label>
              </div>
            </div>
          )}

          {section === 'browse' && (
            <div className="space-y-4">
              <h2 className="text-base font-semibold">Browse</h2>
              <label className="flex flex-col gap-1.5 text-xs">
                <span className="font-medium">Default catalog view</span>
                <select
                  value={settings.browse.defaultView}
                  onChange={(e) =>
                    void updateSettings((s) => ({
                      ...s,
                      browse: { ...s.browse, defaultView: e.target.value as 'grid' | 'list' },
                    }))
                  }
                  className="h-9 w-52 rounded-lg border border-slate-300 bg-white px-2.5 text-sm dark:border-slate-700 dark:bg-slate-950"
                >
                  <option value="grid">Grid</option>
                  <option value="list">List</option>
                </select>
              </label>

              <label className="flex flex-col gap-1.5 text-xs">
                <span className="font-medium">Global search concurrency</span>
                <input
                  type="number"
                  min={1}
                  max={10}
                  value={settings.browse.globalSearchConcurrency}
                  onChange={(e) =>
                    void updateSettings((s) => ({
                      ...s,
                      browse: { ...s.browse, globalSearchConcurrency: Math.max(1, Number(e.target.value) || 4) },
                    }))
                  }
                  className="h-9 w-36 rounded-lg border border-slate-300 bg-transparent px-3 text-sm tabular-nums dark:border-slate-700"
                />
              </label>
            </div>
          )}

          {section === 'downloads' && (
            <div className="space-y-4">
              <h2 className="text-base font-semibold">Downloads</h2>
              <div className="grid gap-4 sm:grid-cols-3">
                <label className="flex flex-col gap-1.5 text-xs">
                  <span className="font-medium">Concurrency</span>
                  <input
                    type="number"
                    min={1}
                    max={6}
                    value={settings.downloads.concurrency}
                    onChange={(e) =>
                      void updateSettings((s) => ({
                        ...s,
                        downloads: { ...s.downloads, concurrency: Math.max(1, Number(e.target.value) || 2) },
                      }))
                    }
                    className="h-9 w-full rounded-lg border border-slate-300 bg-transparent px-3 text-sm tabular-nums dark:border-slate-700"
                  />
                </label>
                <label className="flex flex-col gap-1.5 text-xs">
                  <span className="font-medium">Request cooldown (ms)</span>
                  <input
                    type="number"
                    min={0}
                    max={10000}
                    step={250}
                    value={settings.downloads.cooldownMs}
                    onChange={(e) =>
                      void updateSettings((s) => ({
                        ...s,
                        downloads: { ...s.downloads, cooldownMs: Math.max(0, Number(e.target.value) || 0) },
                      }))
                    }
                    className="h-9 w-full rounded-lg border border-slate-300 bg-transparent px-3 text-sm tabular-nums dark:border-slate-700"
                  />
                </label>
                <label className="flex flex-col gap-1.5 text-xs">
                  <span className="font-medium">Keep last N chapters (0 = all)</span>
                  <input
                    type="number"
                    min={0}
                    max={500}
                    value={settings.downloads.keepLastN}
                    onChange={(e) =>
                      void updateSettings((s) => ({
                        ...s,
                        downloads: { ...s.downloads, keepLastN: Math.max(0, Number(e.target.value) || 0) },
                      }))
                    }
                    className="h-9 w-full rounded-lg border border-slate-300 bg-transparent px-3 text-sm tabular-nums dark:border-slate-700"
                  />
                </label>
              </div>

              <label className="flex items-center gap-2.5 text-sm">
                <input
                  type="checkbox"
                  checked={settings.downloads.autoDownloadNewChapters}
                  onChange={(e) =>
                    void updateSettings((s) => ({
                      ...s,
                      downloads: { ...s.downloads, autoDownloadNewChapters: e.target.checked },
                    }))
                  }
                  className="h-4 w-4 accent-[var(--lumen-accent)]"
                />
                <span>Auto-download newly discovered library chapters</span>
              </label>

              <label className="flex items-center gap-2.5 text-sm">
                <input
                  type="checkbox"
                  checked={settings.downloads.deleteAfterReading}
                  onChange={(e) =>
                    void updateSettings((s) => ({
                      ...s,
                      downloads: { ...s.downloads, deleteAfterReading: e.target.checked },
                    }))
                  }
                  className="h-4 w-4 accent-[var(--lumen-accent)]"
                />
                <span>Delete downloaded chapter after marking it read</span>
              </label>
            </div>
          )}

          {section === 'backup' && (
            <div className="space-y-6">
              <div className="space-y-3">
                <h2 className="text-base font-semibold">Backup &amp; Restore</h2>
                <p className="text-xs text-slate-500">
                  Exports library, categories, chapter read state &amp; progress, history, stats, settings, plugin settings, and repositories.
                </p>
                <div className="flex flex-wrap gap-2">
                  <button
                    type="button"
                    onClick={() => void exportBackup(false)}
                    className="inline-flex h-9 items-center gap-1.5 rounded-lg bg-[var(--lumen-accent)] px-4 text-xs font-medium text-[var(--lumen-accent-fg)]"
                  >
                    <Download className="h-3.5 w-3.5" />
                    Export JSON backup
                  </button>
                  <button
                    type="button"
                    onClick={() => void exportBackup(true)}
                    className="inline-flex h-9 items-center gap-1.5 rounded-lg border border-slate-200 px-4 text-xs font-medium dark:border-slate-700"
                  >
                    <Download className="h-3.5 w-3.5" />
                    Export ZIP (with offline downloads)
                  </button>
                </div>

                <div className="flex flex-wrap items-center gap-3 pt-2">
                  <div className="flex items-center gap-2 text-xs">
                    <span className="font-medium">Restore mode:</span>
                    <label className="flex items-center gap-1">
                      <input
                        type="radio"
                        name="restoreMode"
                        checked={restoreMode === 'merge'}
                        onChange={() => setRestoreMode('merge')}
                        className="accent-[var(--lumen-accent)]"
                      />
                      Merge (default)
                    </label>
                    <label className="flex items-center gap-1">
                      <input
                        type="radio"
                        name="restoreMode"
                        checked={restoreMode === 'replace'}
                        onChange={() => setRestoreMode('replace')}
                        className="accent-[var(--lumen-accent)]"
                      />
                      Replace existing data
                    </label>
                  </div>
                  <button
                    type="button"
                    onClick={() => void handleRestoreBackup()}
                    className="inline-flex h-9 items-center gap-1.5 rounded-lg border border-slate-200 px-4 text-xs font-medium dark:border-slate-700"
                  >
                    <Upload className="h-3.5 w-3.5" />
                    Import backup (.json / .zip)
                  </button>
                </div>
              </div>

              <div className="space-y-3 border-t border-slate-200 pt-5 dark:border-slate-800">
                <h3 className="text-sm font-semibold">Storage Viewer</h3>
                <div className="grid gap-3 sm:grid-cols-2 text-xs">
                  <div className="flex items-center justify-between rounded-lg border border-slate-200 p-3 dark:border-slate-800">
                    <div>
                      <div className="font-medium">Offline chapters ({contents.length})</div>
                      <div className="font-mono text-slate-500 tabular-nums">{formatBytes(chapterBytes)}</div>
                    </div>
                    <button
                      type="button"
                      onClick={async () => {
                        await db.chapterContent.clear();
                        await db.chapters.toCollection().modify({ downloaded: false });
                        useAppStore.getState().addToast({ message: 'Cleared all downloaded chapters.', variant: 'info' });
                      }}
                      className="inline-flex h-8 items-center gap-1 rounded-lg border border-rose-200 px-2.5 font-medium text-rose-700 dark:border-rose-900 dark:text-rose-400"
                    >
                      <Trash2 className="h-3.5 w-3.5" />
                      Clear
                    </button>
                  </div>
                  <div className="flex items-center justify-between rounded-lg border border-slate-200 p-3 dark:border-slate-800">
                    <div>
                      <div className="font-medium">Cached images ({images.length})</div>
                      <div className="font-mono text-slate-500 tabular-nums">{formatBytes(imageBytes)}</div>
                    </div>
                    <button
                      type="button"
                      onClick={async () => {
                        await db.images.clear();
                        useAppStore.getState().addToast({ message: 'Cleared image cache.', variant: 'info' });
                      }}
                      className="inline-flex h-8 items-center gap-1 rounded-lg border border-rose-200 px-2.5 font-medium text-rose-700 dark:border-rose-900 dark:text-rose-400"
                    >
                      <Trash2 className="h-3.5 w-3.5" />
                      Clear
                    </button>
                  </div>
                </div>
              </div>
            </div>
          )}

          {section === 'shortcuts' && (
            <div className="space-y-4">
              <div className="flex items-center justify-between">
                <div>
                  <h2 className="text-base font-semibold">Keyboard Shortcuts</h2>
                  <p className="text-xs text-slate-500">
                    WCAG 2.1.4: Single-key shortcuts can be remapped or disabled completely.
                  </p>
                </div>
                <button
                  type="button"
                  onClick={() =>
                    void updateSettings((s) => ({
                      ...s,
                      shortcuts: { ...DEFAULT_SETTINGS.shortcuts },
                    }))
                  }
                  className="inline-flex h-8 items-center gap-1 rounded-lg border border-slate-200 px-3 text-xs font-medium dark:border-slate-700"
                >
                  <RotateCcw className="h-3.5 w-3.5" />
                  Reset defaults
                </button>
              </div>

              <label className="flex items-center gap-2.5 text-sm">
                <input
                  type="checkbox"
                  checked={settings.shortcutsEnabled}
                  onChange={(e) =>
                    void updateSettings((s) => ({ ...s, shortcutsEnabled: e.target.checked }))
                  }
                  className="h-4 w-4 accent-[var(--lumen-accent)]"
                />
                <span>Enable single-key shortcuts</span>
              </label>

              <div className="divide-y divide-slate-200 dark:divide-slate-800">
                {(Object.keys(settings.shortcuts) as Array<keyof ShortcutMap>).map((key) => (
                  <div key={key} className="flex items-center justify-between gap-4 py-2.5 text-sm">
                    <span className="capitalize">
                      {key.replace(/([A-Z])/g, ' $1')}
                    </span>
                    <button
                      type="button"
                      onClick={() => setRecordingKey(key)}
                      onKeyDown={(e) => {
                        if (recordingKey !== key) return;
                        e.preventDefault();
                        e.stopPropagation();
                        const combo = eventToShortcutString(e.nativeEvent);
                        if (combo) {
                          void updateSettings((s) => ({
                            ...s,
                            shortcuts: { ...s.shortcuts, [key]: combo },
                          }));
                          setRecordingKey(null);
                        }
                      }}
                      className={`h-8 min-w-[92px] rounded-lg border px-3 font-mono text-xs ${
                        recordingKey === key
                          ? 'border-[var(--lumen-accent)] bg-[var(--lumen-accent-soft)] text-[var(--lumen-accent)]'
                          : 'border-slate-300 dark:border-slate-700'
                      }`}
                    >
                      {recordingKey === key ? 'Press key...' : settings.shortcuts[key]}
                    </button>
                  </div>
                ))}
              </div>
            </div>
          )}

          {section === 'advanced' && (
            <div className="space-y-5">
              <h2 className="text-base font-semibold">Advanced &amp; Diagnostics</h2>
              <div className="grid gap-4 sm:grid-cols-2 text-xs">
                <label className="flex flex-col gap-1.5">
                  <span className="font-medium">Proxy base URL (blank = same origin)</span>
                  <input
                    type="url"
                    value={settings.advanced.proxyBaseUrl}
                    onChange={(e) =>
                      void updateSettings((s) => ({
                        ...s,
                        advanced: { ...s.advanced, proxyBaseUrl: e.target.value },
                      }))
                    }
                    placeholder="http://127.0.0.1:3000"
                    className="h-9 w-full rounded-lg border border-slate-300 bg-transparent px-3 text-sm dark:border-slate-700"
                  />
                </label>

                <label className="flex flex-col gap-1.5">
                  <span className="font-medium">Request timeout (ms)</span>
                  <input
                    type="number"
                    min={3000}
                    max={60000}
                    step={1000}
                    value={settings.advanced.requestTimeoutMs}
                    onChange={(e) =>
                      void updateSettings((s) => ({
                        ...s,
                        advanced: { ...s.advanced, requestTimeoutMs: Number(e.target.value) || 30000 },
                      }))
                    }
                    className="h-9 w-full rounded-lg border border-slate-300 bg-transparent px-3 text-sm tabular-nums dark:border-slate-700"
                  />
                </label>

                <label className="flex flex-col gap-1.5 sm:col-span-2">
                  <span className="font-medium">Default User-Agent</span>
                  <input
                    type="text"
                    value={settings.advanced.defaultUserAgent}
                    onChange={(e) =>
                      void updateSettings((s) => ({
                        ...s,
                        advanced: { ...s.advanced, defaultUserAgent: e.target.value },
                      }))
                    }
                    className="h-9 w-full rounded-lg border border-slate-300 bg-transparent px-3 font-mono text-xs dark:border-slate-700"
                  />
                </label>
              </div>

              {platform.capabilities.inAppVerification && (
                <div className="flex flex-wrap items-center justify-between gap-3 rounded-lg border border-slate-200 p-3.5 text-xs dark:border-slate-800">
                  <div>
                    <div className="font-semibold text-slate-900 dark:text-slate-100">
                      Desktop Source Session Cookies
                    </div>
                    <p className="mt-0.5 text-slate-500">
                      Clears saved verification cookies and browser cache used by Lumen&apos;s built-in source solver.
                    </p>
                  </div>
                  <button
                    type="button"
                    disabled={clearingSession}
                    onClick={() => void handleClearSourceSession()}
                    className="inline-flex h-8 items-center gap-1.5 rounded-lg border border-rose-200 px-3 font-medium text-rose-700 hover:bg-rose-50 disabled:opacity-50 dark:border-rose-900 dark:text-rose-400 dark:hover:bg-rose-950/40"
                  >
                    <Trash2 className="h-3.5 w-3.5" aria-hidden="true" />
                    {clearingSession ? 'Clearing...' : 'Clear session cookies'}
                  </button>
                </div>
              )}

              {/* Diagnostics Log */}
              <div className="space-y-2 border-t border-slate-200 pt-4 dark:border-slate-800">
                <div className="flex items-center justify-between">
                  <div>
                    <h3 className="text-sm font-semibold">Diagnostics Log ({diagnostics.length}/200)</h3>
                    <p className="text-xs text-slate-500">Recent plugin errors and failed network requests.</p>
                  </div>
                  <div className="flex items-center gap-2">
                    <button
                      type="button"
                      onClick={() => void handleCopyDiagnostics()}
                      className="inline-flex h-8 items-center gap-1 rounded-lg border border-slate-200 px-3 text-xs font-medium dark:border-slate-700"
                    >
                      <Copy className="h-3.5 w-3.5" />
                      Copy log
                    </button>
                    <button
                      type="button"
                      onClick={clearDiagnostics}
                      className="inline-flex h-8 items-center gap-1 rounded-lg border border-slate-200 px-3 text-xs font-medium dark:border-slate-700"
                    >
                      Clear
                    </button>
                  </div>
                </div>

                <div className="max-h-64 overflow-y-auto rounded-lg border border-slate-200 bg-slate-50 p-3 font-mono text-xs dark:border-slate-800 dark:bg-slate-950">
                  {diagnostics.length === 0 ? (
                    <span className="text-slate-500">No errors or warnings recorded this session.</span>
                  ) : (
                    diagnostics.map((d) => (
                      <div key={d.id} className="border-b border-slate-200/60 py-1.5 last:border-0 dark:border-slate-800/60">
                        <span className="text-slate-400">
                          {new Date(d.timestamp).toLocaleTimeString()}
                        </span>{' '}
                        <span
                          className={
                            d.level === 'error'
                              ? 'font-semibold text-rose-600 dark:text-rose-400'
                              : 'text-amber-600'
                          }
                        >
                          [{d.source}]
                        </span>{' '}
                        <span>{d.message}</span>
                        {d.detail && <div className="text-[11px] text-slate-500">{d.detail}</div>}
                      </div>
                    ))
                  )}
                </div>
              </div>
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
