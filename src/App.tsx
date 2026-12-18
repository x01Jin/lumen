import { lazy, Suspense, useEffect, useState } from 'react';
import { HashRouter, Navigate, Route, Routes } from 'react-router-dom';
import { AppLayout } from './app/Layout';
import { applyAppearanceToDocument, useAppStore } from './app/store';
import { ensureInitialSeed } from './db/seed';
import { downloadManager } from './features/downloads/manager';
import { updateLibraryNovels } from './features/novel/service';
import { ErrorBoundary } from './components/ErrorBoundary';
import { OverlayScrollbars } from './components/OverlayScrollbars';

// Lazy-load all route modules
const LibraryPage = lazy(() =>
  import('./features/library/LibraryPage').then((m) => ({ default: m.LibraryPage }))
);
const BrowsePage = lazy(() =>
  import('./features/browse/BrowsePage').then((m) => ({ default: m.BrowsePage }))
);
const SourceCatalogPage = lazy(() =>
  import('./features/browse/SourceCatalogPage').then((m) => ({ default: m.SourceCatalogPage }))
);
const NovelPage = lazy(() =>
  import('./features/novel/NovelPage').then((m) => ({ default: m.NovelPage }))
);
const ReaderPage = lazy(() =>
  import('./features/reader/ReaderPage').then((m) => ({ default: m.ReaderPage }))
);
const UpdatesPage = lazy(() =>
  import('./features/updates/UpdatesPage').then((m) => ({ default: m.UpdatesPage }))
);
const HistoryPage = lazy(() =>
  import('./features/history/HistoryPage').then((m) => ({ default: m.HistoryPage }))
);
const DownloadsPage = lazy(() =>
  import('./features/downloads/DownloadsPage').then((m) => ({ default: m.DownloadsPage }))
);
const StatsPage = lazy(() =>
  import('./features/stats/StatsPage').then((m) => ({ default: m.StatsPage }))
);
const SettingsPage = lazy(() =>
  import('./features/settings/SettingsPage').then((m) => ({ default: m.SettingsPage }))
);

function RouteFallback() {
  return (
    <div className="flex h-64 items-center justify-center text-sm text-slate-500">
      Loading view...
    </div>
  );
}

export default function App() {
  const [ready, setReady] = useState(false);
  const autoUpdateHours = useAppStore((s) => s.settings.library.autoUpdateIntervalHours);

  useEffect(() => {
    let active = true;
    (async () => {
      await useAppStore.getState().initSettings();
      await ensureInitialSeed();
      await downloadManager.init();
      if (active) setReady(true);
    })();

    // Respond to OS dark mode or contrast preference changes
    const mqDark = window.matchMedia('(prefers-color-scheme: dark)');
    const mqContrast = window.matchMedia('(prefers-contrast: more)');
    const onPrefChange = () => applyAppearanceToDocument(useAppStore.getState().settings);
    mqDark.addEventListener?.('change', onPrefChange);
    mqContrast.addEventListener?.('change', onPrefChange);

    return () => {
      active = false;
      mqDark.removeEventListener?.('change', onPrefChange);
      mqContrast.removeEventListener?.('change', onPrefChange);
    };
  }, []);

  // Optional background library auto-update timer (P2)
  useEffect(() => {
    if (!ready || autoUpdateHours <= 0) return;
    const ms = autoUpdateHours * 3600_000;
    const timer = setInterval(() => {
      void updateLibraryNovels('all');
    }, ms);
    return () => clearInterval(timer);
  }, [ready, autoUpdateHours]);

  if (!ready) {
    return (
      <div className="flex h-screen items-center justify-center bg-[#f8f9fb] text-sm text-slate-500 dark:bg-[#0e1116] dark:text-slate-400">
        Starting Lumen...
      </div>
    );
  }

  return (
    <ErrorBoundary>
      <HashRouter>
        <OverlayScrollbars />
        <Suspense fallback={<RouteFallback />}>
          <Routes>
            <Route element={<AppLayout />}>
              <Route path="/" element={<LibraryPage />} />
              <Route path="/updates" element={<UpdatesPage />} />
              <Route path="/history" element={<HistoryPage />} />
              <Route path="/browse" element={<BrowsePage />} />
              <Route path="/browse/:pluginId" element={<SourceCatalogPage />} />
              <Route path="/novel/:novelId" element={<NovelPage />} />
              <Route path="/read/:novelId/:chapterId" element={<ReaderPage />} />
              <Route path="/downloads" element={<DownloadsPage />} />
              <Route path="/stats" element={<StatsPage />} />
              <Route path="/settings" element={<SettingsPage />} />
              <Route path="*" element={<Navigate to="/" replace />} />
            </Route>
          </Routes>
        </Suspense>
      </HashRouter>
    </ErrorBoundary>
  );
}
