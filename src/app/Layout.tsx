import { useEffect, useMemo, useRef, useState } from 'react';
import { NavLink, Outlet, useLocation, useNavigate } from 'react-router-dom';
import { useLiveQuery } from 'dexie-react-hooks';
import {
  ArrowDownToLine,
  BarChart3,
  Bell,
  BookMarked,
  Compass,
  Download,
  History,
  Keyboard,
  Monitor,
  Moon,
  PanelLeftClose,
  PanelLeftOpen,
  Play,
  RefreshCw,
  Search,
  Settings,
  Sun,
  X,
} from 'lucide-react';
import { db } from '../db';
import { useAppStore } from '../app/store';
import { platform, type AppUpdateState } from '../platform';
import { isTypingInInput, matchesShortcut } from '../lib/shortcuts';
import { CommandPalette } from '../components/CommandPalette';
import { ShortcutsModal } from '../components/ShortcutsModal';
import { ToastRegion } from '../components/ToastRegion';

const NAV_ITEMS = [
  { to: '/', label: 'Library', icon: BookMarked, end: true },
  { to: '/updates', label: 'Updates', icon: Bell, end: false },
  { to: '/history', label: 'History', icon: History, end: false },
  { to: '/browse', label: 'Browse', icon: Compass, end: false },
  { to: '/downloads', label: 'Downloads', icon: Download, end: false },
  { to: '/stats', label: 'Statistics', icon: BarChart3, end: false },
  { to: '/settings', label: 'Settings', icon: Settings, end: false },
];

export function AppLayout() {
  const collapsed = useAppStore((s) => s.sidebarCollapsed);
  const setCollapsed = useAppStore((s) => s.setSidebarCollapsed);
  const setCommandPaletteOpen = useAppStore((s) => s.setCommandPaletteOpen);
  const setShortcutsModalOpen = useAppStore((s) => s.setShortcutsModalOpen);
  const settings = useAppStore((s) => s.settings);
  const updateSettings = useAppStore((s) => s.updateSettings);
  const updateProgress = useAppStore((s) => s.updateProgress);

  const navigate = useNavigate();
  const location = useLocation();
  const pendingGKeyRef = useRef<number>(0);
  const sidebarToggleRef = useRef<HTMLButtonElement>(null);
  const [appUpdate, setAppUpdate] = useState<AppUpdateState | null>(null);
  const [updateBannerDismissed, setUpdateBannerDismissed] = useState(false);
  const [isNarrow, setIsNarrow] = useState(() => window.matchMedia('(max-width: 1023px)').matches);
  const [narrowDrawerOpen, setNarrowDrawerOpen] = useState(false);
  const sidebarExpanded = isNarrow ? narrowDrawerOpen : !collapsed;

  useEffect(() => {
    const media = window.matchMedia('(max-width: 1023px)');
    const onChange = (event: MediaQueryListEvent) => {
      setIsNarrow(event.matches);
      setNarrowDrawerOpen(false);
    };
    media.addEventListener('change', onChange);
    return () => media.removeEventListener('change', onChange);
  }, []);

  useEffect(() => {
    setNarrowDrawerOpen(false);
    // Remember the last top-level browsing screen (Library, Browse, History, etc.)
    // so NovelPage's Back button always returns upward instead of ping-ponging into the Reader.
    if (
      !location.pathname.startsWith('/read/') &&
      !location.pathname.startsWith('/novel/')
    ) {
      useAppStore
        .getState()
        .setLastCollectionRoute(`${location.pathname}${location.search}`);
    }
  }, [location.pathname, location.search]);

  useEffect(() => {
    if (!narrowDrawerOpen) return;
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key !== 'Escape') return;
      setNarrowDrawerOpen(false);
      sidebarToggleRef.current?.focus();
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [narrowDrawerOpen]);

  const toggleSidebar = () => {
    if (isNarrow) setNarrowDrawerOpen((open) => !open);
    else setCollapsed(!collapsed);
  };

  const activeDownloadsCount =
    useLiveQuery(
      () => db.downloadQueue.where('state').anyOf('queued', 'downloading').count(),
      []
    ) ?? 0;

  const recentNovels =
    useLiveQuery(
      () =>
        db.novels
          .filter((n) => Boolean(n.lastReadAt && n.lastReadChapterId))
          .toArray(),
      []
    ) ?? [];

  const lastReadNovel = useMemo(() => {
    if (recentNovels.length === 0) return undefined;
    return [...recentNovels].sort((a, b) => (b.lastReadAt ?? 0) - (a.lastReadAt ?? 0))[0];
  }, [recentNovels]);

  const lastReadChapter = useLiveQuery(
    () =>
      lastReadNovel?.lastReadChapterId
        ? db.chapters.get(lastReadNovel.lastReadChapterId)
        : undefined,
    [lastReadNovel?.lastReadChapterId]
  );

  const cycleAppearanceTheme = () => {
    const order: Array<'system' | 'light' | 'dark'> = ['system', 'light', 'dark'];
    const current = settings.appearance.theme;
    const next = order[(order.indexOf(current) + 1) % order.length];
    void updateSettings((s) => ({
      ...s,
      appearance: { ...s.appearance, theme: next },
    }));
  };

  useEffect(() => {
    if (!platform.capabilities.autoUpdate) return;
    let active = true;
    void platform.updater.getState().then((s) => {
      if (active) setAppUpdate(s);
    });
    const unsubscribe = platform.updater.subscribe((next) => {
      setAppUpdate(next);
      if (next.stage === 'available' || next.stage === 'downloaded') {
        setUpdateBannerDismissed(false);
      }
    });
    return () => {
      active = false;
      unsubscribe();
    };
  }, []);

  // Global keyboard shortcuts (Ctrl+K, ?, G then L/U/H/B/D)
  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if (matchesShortcut(e, settings.shortcuts.commandPalette)) {
        e.preventDefault();
        setCommandPaletteOpen(!useAppStore.getState().commandPaletteOpen);
        return;
      }

      if (!settings.shortcutsEnabled || isTypingInInput(e.target)) return;

      if (matchesShortcut(e, settings.shortcuts.help)) {
        e.preventDefault();
        setShortcutsModalOpen(true);
        return;
      }

      const now = Date.now();
      const k = e.key.toLowerCase();
      if (!e.ctrlKey && !e.metaKey && !e.altKey) {
        if (k === 'g') {
          pendingGKeyRef.current = now;
          return;
        }
        if (now - pendingGKeyRef.current < 900) {
          pendingGKeyRef.current = 0;
          if (k === 'l') navigate('/');
          else if (k === 'u') navigate('/updates');
          else if (k === 'h') navigate('/history');
          else if (k === 'b') navigate('/browse');
          else if (k === 'd') navigate('/downloads');
        }
      }
    };

    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [settings.shortcuts, settings.shortcutsEnabled, navigate, setCommandPaletteOpen, setShortcutsModalOpen]);

  // Reader route uses its own distraction-free full-viewport layout
  const isReaderRoute = location.pathname.startsWith('/read/');
  if (isReaderRoute) {
    return (
      <>
        <Outlet />
        <CommandPalette />
        <ShortcutsModal />
        <ToastRegion />
      </>
    );
  }

  const themeIcon =
    settings.appearance.theme === 'dark' ? (
      <Moon className="h-4 w-4 shrink-0" aria-hidden="true" />
    ) : settings.appearance.theme === 'light' ? (
      <Sun className="h-4 w-4 shrink-0" aria-hidden="true" />
    ) : (
      <Monitor className="h-4 w-4 shrink-0" aria-hidden="true" />
    );

  const themeLabel =
    settings.appearance.theme === 'dark'
      ? 'Dark theme'
      : settings.appearance.theme === 'light'
        ? 'Light theme'
        : 'System theme';

  return (
    <div className="flex min-h-screen bg-[#f6f7fb] text-slate-900 dark:bg-[#0d1117] dark:text-slate-100">
      <a href="#main-content" className="skip-link">
        Skip to main content
      </a>

      {isNarrow && <div aria-hidden="true" className="w-[68px] shrink-0" />}
      {isNarrow && narrowDrawerOpen && (
        <button
          type="button"
          aria-label="Close navigation drawer"
          tabIndex={-1}
          onClick={() => setNarrowDrawerOpen(false)}
          className="fixed inset-0 z-40 cursor-default bg-slate-950/45 backdrop-blur-[1px]"
        />
      )}

      {/* Collapsible Left Navigation Rail */}
      <aside
        id="primary-sidebar"
        aria-label="Primary sidebar"
        className={`${isNarrow ? 'fixed inset-y-0 left-0 z-50' : 'sticky top-0'} flex h-screen shrink-0 flex-col border-r border-slate-200/90 bg-white transition-[width] duration-150 dark:border-slate-800/90 dark:bg-[#131820] ${
          sidebarExpanded ? 'w-[236px]' : 'w-[68px]'
        } ${isNarrow && narrowDrawerOpen ? 'shadow-2xl shadow-slate-950/40' : ''}`}
      >
        <div
          className={`flex h-14 items-center border-b border-slate-200/80 px-3 dark:border-slate-800/90 ${
            sidebarExpanded ? 'justify-between' : 'justify-center'
          }`}
        >
          {sidebarExpanded && (
            <button
              type="button"
              onClick={() => navigate('/')}
              className="flex items-center gap-2.5 rounded-lg px-1 py-1 text-left transition-opacity hover:opacity-85"
            >
              <span
                aria-hidden="true"
                className="flex h-7 w-7 shrink-0 items-center justify-center rounded-lg bg-[var(--lumen-accent)] text-[var(--lumen-accent-fg)] shadow-xs"
              >
                <svg viewBox="0 0 20 20" className="h-4 w-4" fill="none">
                  <path
                    d="M5 4.25A1.75 1.75 0 0 1 6.75 2.5h6.5A1.75 1.75 0 0 1 15 4.25v12.8a.45.45 0 0 1-.72.36L10 14.25l-4.28 3.16a.45.45 0 0 1-.72-.36V4.25Z"
                    fill="currentColor"
                  />
                </svg>
              </span>
              <span className="text-[15px] font-bold tracking-tight text-slate-950 whitespace-nowrap dark:text-white">
                Lumen
              </span>
            </button>
          )}
          <button
            ref={sidebarToggleRef}
            type="button"
            onClick={toggleSidebar}
            aria-label={sidebarExpanded ? 'Collapse navigation rail' : 'Expand navigation rail'}
            aria-expanded={isNarrow ? narrowDrawerOpen : undefined}
            aria-controls="primary-sidebar"
            title={sidebarExpanded ? 'Collapse sidebar' : 'Expand sidebar'}
            className="flex h-9 w-9 items-center justify-center rounded-lg text-slate-500 transition-colors hover:bg-slate-100 hover:text-slate-900 dark:text-slate-400 dark:hover:bg-slate-800 dark:hover:text-slate-100"
          >
            {sidebarExpanded ? <PanelLeftClose className="h-4 w-4" /> : <PanelLeftOpen className="h-4 w-4" />}
          </button>
        </div>

        <div className="p-2.5">
          <button
            type="button"
            onClick={() => {
              if (isNarrow) setNarrowDrawerOpen(false);
              setCommandPaletteOpen(true);
            }}
            aria-label="Open Command Palette (Ctrl+K)"
            title={sidebarExpanded ? undefined : 'Quick jump (Ctrl+K)'}
            className={`flex h-9 w-full items-center gap-2 rounded-lg border border-slate-200 bg-slate-50/90 px-2.5 text-xs text-slate-600 transition-colors hover:border-slate-300 hover:bg-slate-100/80 hover:text-slate-900 dark:border-slate-800 dark:bg-slate-900/70 dark:text-slate-400 dark:hover:border-slate-700 dark:hover:text-slate-200 ${
              sidebarExpanded ? 'justify-between' : 'justify-center'
            }`}
          >
            <span className="flex items-center gap-2 whitespace-nowrap">
              <Search className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
              {sidebarExpanded && <span>Quick jump</span>}
            </span>
            {sidebarExpanded && (
              <kbd className="rounded border border-slate-200 bg-white px-1.5 py-0.5 font-mono text-[10px] text-slate-500 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-400">
                Ctrl+K
              </kbd>
            )}
          </button>
        </div>

        <nav aria-label="Main navigation" className="flex-1 space-y-0.5 overflow-y-auto px-2.5 py-1">
          {NAV_ITEMS.map((item) => {
            const Icon = item.icon;
            const showDownloadDot = item.to === '/downloads' && activeDownloadsCount > 0;
            return (
              <NavLink
                key={item.to}
                to={item.to}
                end={item.end}
                title={sidebarExpanded ? undefined : item.label}
                aria-label={item.label}
                onClick={() => {
                  if (isNarrow) setNarrowDrawerOpen(false);
                }}
                className={({ isActive }) =>
                  `relative flex h-10 items-center gap-3 rounded-lg px-2.5 text-sm font-medium whitespace-nowrap transition-colors ${
                    sidebarExpanded ? '' : 'justify-center'
                  } ${
                    isActive
                      ? 'bg-[var(--lumen-accent-soft)] text-[var(--lumen-accent)] font-semibold'
                      : 'text-slate-600 hover:bg-slate-100 hover:text-slate-900 dark:text-slate-400 dark:hover:bg-slate-800/70 dark:hover:text-slate-100'
                  }`
                }
              >
                <span className="relative flex shrink-0 items-center justify-center">
                  <Icon className="h-4 w-4 shrink-0" aria-hidden="true" />
                  {!sidebarExpanded && showDownloadDot && (
                    <span
                      aria-hidden="true"
                      className="absolute -top-1 -right-1 h-2 w-2 rounded-full bg-[var(--lumen-accent)]"
                    />
                  )}
                </span>
                {sidebarExpanded && <span className="flex-1 truncate">{item.label}</span>}
                {sidebarExpanded && showDownloadDot && (
                  <span className="rounded-full bg-[var(--lumen-accent-soft)] px-1.5 py-0.5 font-mono text-[11px] font-semibold tabular-nums text-[var(--lumen-accent)]">
                    {activeDownloadsCount}
                  </span>
                )}
              </NavLink>
            );
          })}
        </nav>

        {/* Quick Resume Reading Mini-Card */}
        {lastReadNovel?.id && lastReadChapter?.id && (
          <div className="px-2.5 pb-2">
            {sidebarExpanded ? (
              <button
                type="button"
                onClick={() => {
                  if (isNarrow) setNarrowDrawerOpen(false);
                  navigate(`/read/${lastReadNovel.id}/${lastReadChapter.id}`);
                }}
                className="group w-full rounded-xl border border-slate-200/90 bg-slate-50/90 p-2.5 text-left transition-colors hover:border-[var(--lumen-accent)]/50 hover:bg-[var(--lumen-accent-soft)]/50 dark:border-slate-800 dark:bg-slate-900/60"
              >
                <div className="flex items-center justify-between gap-2">
                  <span className="text-[10px] font-semibold tracking-wider text-[var(--lumen-accent)] uppercase">
                    Continue reading
                  </span>
                  <Play className="h-3 w-3 shrink-0 fill-current text-[var(--lumen-accent)] transition-transform group-hover:translate-x-0.5" />
                </div>
                <div className="mt-1 truncate text-xs font-semibold text-slate-900 dark:text-slate-100">
                  {lastReadNovel.customTitle || lastReadNovel.name}
                </div>
                <div className="truncate text-[11px] text-slate-500 dark:text-slate-400">
                  {lastReadChapter.name}
                </div>
                <div className="mt-2 h-1 w-full overflow-hidden rounded-full bg-slate-200 dark:bg-slate-800">
                  <div
                    className="h-full rounded-full bg-[var(--lumen-accent)]"
                    style={{ width: `${Math.max(4, Math.round((lastReadChapter.progress || 0) * 100))}%` }}
                  />
                </div>
              </button>
            ) : (
              <button
                type="button"
                onClick={() => navigate(`/read/${lastReadNovel.id}/${lastReadChapter.id}`)}
                aria-label={`Continue reading ${lastReadNovel.customTitle || lastReadNovel.name}`}
                title={`Continue: ${lastReadNovel.customTitle || lastReadNovel.name}`}
                className="flex h-9 w-full items-center justify-center rounded-lg bg-[var(--lumen-accent-soft)] text-[var(--lumen-accent)] transition-opacity hover:opacity-85"
              >
                <Play className="h-4 w-4 fill-current" aria-hidden="true" />
              </button>
            )}
          </div>
        )}

        <div className="space-y-0.5 border-t border-slate-200/80 p-2.5 dark:border-slate-800/90">
          <button
            type="button"
            onClick={cycleAppearanceTheme}
            aria-label={`Switch app theme (currently ${themeLabel})`}
            title={sidebarExpanded ? 'Click to switch Light / Dark / System' : `${themeLabel} (click to switch)`}
            className={`flex h-9 w-full items-center gap-2.5 rounded-lg px-2.5 text-xs font-medium text-slate-600 transition-colors hover:bg-slate-100 hover:text-slate-900 dark:text-slate-400 dark:hover:bg-slate-800 dark:hover:text-slate-100 ${
              sidebarExpanded ? '' : 'justify-center'
            }`}
          >
            {themeIcon}
            {sidebarExpanded && <span className="flex-1 text-left whitespace-nowrap">{themeLabel}</span>}
          </button>

          <button
            type="button"
            onClick={() => {
              if (isNarrow) setNarrowDrawerOpen(false);
              setShortcutsModalOpen(true);
            }}
            aria-label="Keyboard shortcuts"
            title={sidebarExpanded ? undefined : 'Shortcuts (?)'}
            className={`flex h-9 w-full items-center gap-2.5 rounded-lg px-2.5 text-xs font-medium text-slate-600 transition-colors hover:bg-slate-100 hover:text-slate-900 dark:text-slate-400 dark:hover:bg-slate-800 dark:hover:text-slate-100 ${
              sidebarExpanded ? '' : 'justify-center'
            }`}
          >
            <Keyboard className="h-4 w-4 shrink-0" aria-hidden="true" />
            {sidebarExpanded && (
              <>
                <span className="flex-1 text-left whitespace-nowrap">Shortcuts</span>
                <kbd className="font-mono text-[11px] text-slate-400">?</kbd>
              </>
            )}
          </button>
        </div>
      </aside>

      {/* Main Content Viewport */}
      <div className="flex min-w-0 flex-1 flex-col">
        <div className="pointer-events-none fixed right-4 bottom-4 z-40 flex w-[min(30rem,calc(100vw-2rem))] flex-col gap-2">
          {appUpdate &&
            !updateBannerDismissed &&
            (appUpdate.stage === 'available' ||
              appUpdate.stage === 'downloading' ||
              appUpdate.stage === 'downloaded' ||
              appUpdate.stage === 'installing') && (
              <div
                role="status"
                aria-live="polite"
                className="pointer-events-auto space-y-2 rounded-xl border border-slate-200 bg-white/95 px-4 py-3 text-xs text-slate-900 shadow-xl shadow-slate-950/15 backdrop-blur-md dark:border-slate-700 dark:bg-[#1c2430]/95 dark:text-slate-100"
              >
                <div className="flex flex-wrap items-center justify-between gap-3">
                  <div className="flex items-center gap-2 font-medium">
                    {appUpdate.stage === 'downloaded' || appUpdate.stage === 'installing' ? (
                      <RefreshCw
                        className={`h-3.5 w-3.5 text-[var(--lumen-accent)] ${
                          appUpdate.stage === 'installing' ? 'animate-spin' : ''
                        }`}
                        aria-hidden="true"
                      />
                    ) : (
                      <ArrowDownToLine className="h-3.5 w-3.5 text-[var(--lumen-accent)]" aria-hidden="true" />
                    )}
                    <span>
                      {appUpdate.stage === 'available' &&
                        `Lumen ${appUpdate.availableVersion || ''} is available.`}
                      {appUpdate.stage === 'downloading' &&
                        `Downloading Lumen ${appUpdate.availableVersion || ''} (${appUpdate.progressPercent ?? 0}%)...`}
                      {appUpdate.stage === 'downloaded' &&
                        `Lumen ${appUpdate.availableVersion || ''} is ready to install.`}
                      {appUpdate.stage === 'installing' &&
                        'Installing update and restarting Lumen...'}
                    </span>
                  </div>
                  <div className="flex items-center gap-2">
                    {appUpdate.stage === 'available' && (
                      <button
                        type="button"
                        onClick={() => void platform.updater.downloadUpdate()}
                        className="h-7 rounded-md bg-[var(--lumen-accent)] px-2.5 text-xs font-medium text-[var(--lumen-accent-fg)] hover:opacity-90"
                      >
                        Download update
                      </button>
                    )}
                    {appUpdate.stage === 'downloaded' && (
                      <button
                        type="button"
                        onClick={() => void platform.updater.quitAndInstall()}
                        className="h-7 rounded-md bg-[var(--lumen-accent)] px-2.5 text-xs font-medium text-[var(--lumen-accent-fg)] hover:opacity-90"
                      >
                        Restart &amp; update
                      </button>
                    )}
                    {appUpdate.stage !== 'installing' && (
                      <button
                        type="button"
                        onClick={() => setUpdateBannerDismissed(true)}
                        aria-label="Dismiss update notification"
                        className="flex h-7 w-7 items-center justify-center rounded-md text-slate-500 hover:bg-slate-200 dark:hover:bg-slate-800"
                      >
                        <X className="h-3.5 w-3.5" aria-hidden="true" />
                      </button>
                    )}
                  </div>
                </div>
                {appUpdate.stage === 'downloading' && (
                  <div className="h-1 w-full overflow-hidden rounded-full bg-slate-200 dark:bg-slate-800">
                    <div
                      className="h-full rounded-full bg-[var(--lumen-accent)] transition-[width] duration-200"
                      style={{ width: `${Math.min(100, Math.max(2, appUpdate.progressPercent ?? 0))}%` }}
                    />
                  </div>
                )}
              </div>
            )}

          {updateProgress.running && (
            <div
              role="status"
              aria-live="polite"
              className="pointer-events-auto flex items-center justify-between gap-4 rounded-xl border border-[var(--lumen-accent)]/35 bg-[#eef2ff]/95 px-4 py-3 text-xs text-slate-900 shadow-xl shadow-slate-950/15 backdrop-blur-md dark:bg-[#1c2430]/95 dark:text-slate-100"
            >
              <span className="truncate font-medium">
                Updating library ({updateProgress.completed}/{updateProgress.total}): {updateProgress.currentNovel}
              </span>
              <span className="shrink-0 font-mono tabular-nums">
                +{updateProgress.newChapters} new
              </span>
            </div>
          )}
        </div>

        <main
          id="main-content"
          style={{
            paddingLeft: 'var(--lumen-page-px)',
            paddingRight: 'var(--lumen-page-px)',
            paddingTop: 'var(--lumen-page-py)',
            paddingBottom: 'var(--lumen-page-py)',
          }}
          className="flex-1 lg:px-8"
        >
          <Outlet />
        </main>
      </div>

      <CommandPalette />
      <ShortcutsModal />
      <ToastRegion />
    </div>
  );
}
