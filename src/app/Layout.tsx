import React, { useEffect, useRef, useState } from 'react';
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
  PanelLeftClose,
  PanelLeftOpen,
  RefreshCw,
  Search,
  Settings,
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
  }, [location.pathname]);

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

  return (
    <div className="flex min-h-screen bg-[#f8f9fb] text-slate-900 dark:bg-[#0e1116] dark:text-slate-100">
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
        className={`${isNarrow ? 'fixed inset-y-0 left-0 z-50' : 'sticky top-0'} flex h-screen shrink-0 flex-col border-r border-slate-200 bg-white transition-[width] duration-150 dark:border-slate-800/90 dark:bg-[#131820] ${
          sidebarExpanded ? 'w-[232px]' : 'w-[68px]'
        } ${isNarrow && narrowDrawerOpen ? 'shadow-2xl shadow-slate-950/40' : ''}`}
      >
        <div className="flex h-14 items-center justify-between border-b border-slate-200 px-3.5 dark:border-slate-800/90">
          {sidebarExpanded && (
            <span className="text-base font-bold tracking-tight text-slate-950 whitespace-nowrap dark:text-white">
              Lumen
            </span>
          )}
          <button
            ref={sidebarToggleRef}
            type="button"
            onClick={toggleSidebar}
            aria-label={sidebarExpanded ? 'Collapse navigation rail' : 'Expand navigation rail'}
            aria-expanded={isNarrow ? narrowDrawerOpen : undefined}
            aria-controls="primary-sidebar"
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
            title={sidebarExpanded ? undefined : 'Quick jump'}
            className={`flex h-9 w-full items-center gap-2 rounded-lg border border-slate-200 bg-slate-50 px-2.5 text-xs text-slate-600 transition-colors hover:border-slate-300 hover:text-slate-900 dark:border-slate-800 dark:bg-slate-900/70 dark:text-slate-400 dark:hover:border-slate-700 dark:hover:text-slate-200 ${
              sidebarExpanded ? 'justify-between' : 'justify-center'
            }`}
          >
            <span className="flex items-center gap-2 whitespace-nowrap">
              <Search className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
              {sidebarExpanded && <span>Quick jump</span>}
            </span>
            {sidebarExpanded && (
              <kbd className="font-mono text-[11px] text-slate-400">Ctrl+K</kbd>
            )}
          </button>
        </div>

        <nav aria-label="Main navigation" className="flex-1 space-y-0.5 overflow-y-auto px-2.5 py-1">
          {NAV_ITEMS.map((item) => {
            const Icon = item.icon;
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
                  `flex h-10 items-center gap-3 rounded-lg px-2.5 text-sm font-medium whitespace-nowrap transition-colors ${
                    sidebarExpanded ? '' : 'justify-center'
                  } ${
                    isActive
                      ? 'bg-[var(--lumen-accent-soft)] text-[var(--lumen-accent)]'
                      : 'text-slate-600 hover:bg-slate-100 hover:text-slate-900 dark:text-slate-400 dark:hover:bg-slate-800/70 dark:hover:text-slate-100'
                  }`
                }
              >
                <Icon className="h-4 w-4 shrink-0" aria-hidden="true" />
                {sidebarExpanded && <span className="flex-1 truncate">{item.label}</span>}
                {sidebarExpanded && item.to === '/downloads' && activeDownloadsCount > 0 && (
                  <span className="font-mono text-xs tabular-nums text-[var(--lumen-accent)]">
                    {activeDownloadsCount}
                  </span>
                )}
              </NavLink>
            );
          })}
        </nav>

        <div className="border-t border-slate-200 p-2.5 dark:border-slate-800/90">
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
            appUpdate.stage === 'downloaded') && (
            <div
              role="status"
              aria-live="polite"
              className="pointer-events-auto flex flex-wrap items-center justify-between gap-3 rounded-xl border border-slate-200 bg-white/95 px-4 py-3 text-xs text-slate-900 shadow-xl shadow-slate-950/15 backdrop-blur-md dark:border-slate-700 dark:bg-[#1c2430]/95 dark:text-slate-100"
            >
              <div className="flex items-center gap-2 font-medium">
                {appUpdate.stage === 'downloaded' ? (
                  <RefreshCw className="h-3.5 w-3.5 text-[var(--lumen-accent)]" aria-hidden="true" />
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
                    Restart &amp; install
                  </button>
                )}
                <button
                  type="button"
                  onClick={() => setUpdateBannerDismissed(true)}
                  aria-label="Dismiss update notification"
                  className="flex h-7 w-7 items-center justify-center rounded-md text-slate-500 hover:bg-slate-200 dark:hover:bg-slate-800"
                >
                  <X className="h-3.5 w-3.5" aria-hidden="true" />
                </button>
              </div>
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

        <main id="main-content" className="flex-1 px-6 py-6 lg:px-8">
          <Outlet />
        </main>
      </div>

      <CommandPalette />
      <ShortcutsModal />
      <ToastRegion />
    </div>
  );
}
