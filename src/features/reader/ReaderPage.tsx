import { useCallback, useEffect, useMemo, useRef, useState, type CSSProperties } from 'react';
import { useNavigate, useParams } from 'react-router-dom';
import { useLiveQuery } from 'dexie-react-hooks';
import {
  ArrowLeft,
  Bookmark,
  ChevronLeft,
  ChevronRight,
  FileCode2,
  GitBranch,
  List,
  Maximize2,
  Minimize2,
  Pause,
  Play,
  RefreshCw,
  Search,
  Settings,
  Volume2,
  X,
} from 'lucide-react';
import { db, recordReadingStats } from '../../db';
import { READER_THEMES, type ReaderThemePalette } from '../../db/defaults';
import { useAppStore } from '../../app/store';
import { platform } from '../../platform';
import { PluginBlockedError, pluginLoader } from '../../plugins/loader';
import { sanitizeChapterHtml } from '../../lib/sanitize';
import { applyReplaceRules } from '../../lib/replace-rules';
import { applyBionicHtml } from '../../lib/bionic';
import { resolveChapterScrollRatio } from '../../lib/chapter-scroll';
import { highlightCodeThemeProse } from '../../lib/code-theme';
import { isTypingInInput, matchesShortcut } from '../../lib/shortcuts';
import { downloadManager } from '../downloads/manager';
import { BlockedSourceBanner } from '../../components/BlockedSourceBanner';
import { ShadowChapterView, type ShadowChapterHandle } from './ShadowChapterView';
import { ReaderSettingsDrawer } from './ReaderSettingsDrawer';
import { useTts } from '../tts/useTts';
import { TtsBar } from '../tts/TtsBar';

// In-memory prefetch cache keyed by chapterId
const prefetchCache = new Map<number, string>();

export function ReaderPage() {
  const { novelId: nParam, chapterId: cParam } = useParams<{
    novelId: string;
    chapterId: string;
  }>();
  const novelId = Number(nParam);
  const chapterId = Number(cParam);
  const navigate = useNavigate();

  const settings = useAppStore((s) => s.settings);
  const r = settings.reader;

  const novel = useLiveQuery(() => db.novels.get(novelId), [novelId]);
  const chapters =
    useLiveQuery(
      () => db.chapters.where('novelId').equals(novelId).sortBy('position'),
      [novelId]
    ) ?? [];
  const plugin = useLiveQuery(
    () => (novel?.pluginId && novel.pluginId !== 'local' ? db.plugins.get(novel.pluginId) : undefined),
    [novel?.pluginId]
  );

  const currentIdx = chapters.findIndex((c) => c.id === chapterId);
  const chapter = currentIdx >= 0 ? chapters[currentIdx] : undefined;
  const prevChapter = currentIdx > 0 ? chapters[currentIdx - 1] : undefined;
  const nextChapter = currentIdx >= 0 && currentIdx < chapters.length - 1 ? chapters[currentIdx + 1] : undefined;

  const [rawHtml, setRawHtml] = useState<string>('');
  const [offlineImages, setOfflineImages] = useState<Record<string, string>>({});
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [blockedInfo, setBlockedInfo] = useState<{ url?: string; message?: string } | null>(null);

  // Reader UI state
  const [chromeVisible, setChromeVisible] = useState(true);
  const [settingsOpen, setSettingsOpen] = useState(false);
  const [drawerOpen, setDrawerOpen] = useState(false);
  const [drawerSearch, setDrawerSearch] = useState('');
  const [ttsOpen, setTtsOpen] = useState(false);
  const [autoScrolling, setAutoScrolling] = useState(false);
  const [isFullscreen, setIsFullscreen] = useState(false);
  const [progress, setProgress] = useState(0);
  const [clockText, setClockText] = useState(() =>
    new Date().toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })
  );
  const [rulerY, setRulerY] = useState(280);
  const [autoAdvanceCountdown, setAutoAdvanceCountdown] = useState<number | null>(null);

  // Paged mode metrics
  const [viewportSize, setViewportSize] = useState(() => ({
    w: typeof window !== 'undefined' ? window.innerWidth : 1440,
    h: typeof window !== 'undefined' ? window.innerHeight : 900,
  }));
  const [pageCount, setPageCount] = useState(1);
  const [currentPage, setCurrentPage] = useState(0);

  // In-chapter find state
  const [findOpen, setFindOpen] = useState(false);
  const [findQuery, setFindQuery] = useState('');
  const [findMatches, setFindMatches] = useState<HTMLElement[]>([]);
  const [findIdx, setFindIdx] = useState(0);

  const shadowViewRef = useRef<ShadowChapterHandle>(null);
  const scrollContainerRef = useRef<HTMLDivElement>(null);
  const pagedContainerRef = useRef<HTMLDivElement>(null);
  const progressRef = useRef(0);
  const loadedChapterIdRef = useRef<number | null>(null);
  const restoredChapterIdRef = useRef<number | null>(null);
  const hasRestoredChapterRef = useRef(false);
  const markedReadForChapterRef = useRef<number | null>(null);
  const lastActivityRef = useRef<number>(Date.now());
  const progressTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const objectUrlsRef = useRef<string[]>([]);

  // Resolve reader color palette
  const palette: ReaderThemePalette = useMemo(() => {
    if (r.followSystemTheme) {
      const dark =
        typeof window !== 'undefined' &&
        window.matchMedia('(prefers-color-scheme: dark)').matches;
      return dark ? READER_THEMES.dark : READER_THEMES.light;
    }
    if (r.theme === 'custom') {
      return {
        id: 'custom',
        label: 'Custom',
        bg: r.customBg,
        fg: r.customFg,
        muted: r.customFg,
        surface: r.customBg,
        border: 'rgba(128,128,128,0.28)',
        accent: r.customAccent,
        isDark: false,
      };
    }
    return READER_THEMES[r.theme] ?? READER_THEMES.light;
  }, [r.followSystemTheme, r.theme, r.customBg, r.customFg, r.customAccent]);
  const isCodeTheme = palette.id === 'code-editor';

  // Editor-style tab name for the Code Editor theme, e.g. chapter-02.ts
  const codeFileLabel = useMemo(() => {
    if (!chapter) return 'chapter.ts';
    if (chapter.number !== null && chapter.number !== undefined) {
      return `chapter-${String(chapter.number).padStart(2, '0')}.ts`;
    }
    const slug = chapter.name
      .toLowerCase()
      .replace(/[^a-z0-9]+/g, '-')
      .replace(/^-+|-+$/g, '')
      .slice(0, 28);
    return `${slug || 'chapter'}.ts`;
  }, [chapter]);

  // Track viewport resize for paged mode column sizing
  useEffect(() => {
    const onResize = () => setViewportSize({ w: window.innerWidth, h: window.innerHeight });
    window.addEventListener('resize', onResize);
    return () => window.removeEventListener('resize', onResize);
  }, []);

  // Layout changes (for example closing the settings drawer in paged mode)
  // can reduce the page count; keep the page indicator on a real page.
  useEffect(() => {
    setCurrentPage((page) => Math.min(page, Math.max(0, pageCount - 1)));
  }, [pageCount]);

  // Clock tick
  useEffect(() => {
    const t = setInterval(() => {
      setClockText(new Date().toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' }));
    }, 30_000);
    return () => clearInterval(t);
  }, []);

  // Wake Lock
  useEffect(() => {
    if (r.keepAwake) {
      void platform.acquireWakeLock();
    } else {
      void platform.releaseWakeLock();
    }
    return () => {
      void platform.releaseWakeLock();
    };
  }, [r.keepAwake]);

  // Fullscreen listener
  useEffect(() => {
    const onFs = () => setIsFullscreen(Boolean(document.fullscreenElement));
    document.addEventListener('fullscreenchange', onFs);
    return () => document.removeEventListener('fullscreenchange', onFs);
  }, []);

  // Reading time statistics tracker (pauses after configured inactivity timeout)
  useEffect(() => {
    const bump = () => {
      lastActivityRef.current = Date.now();
    };
    window.addEventListener('mousemove', bump, { passive: true });
    window.addEventListener('keydown', bump);
    window.addEventListener('wheel', bump, { passive: true });

    const interval = setInterval(() => {
      if (document.visibilityState !== 'visible') return;
      const idleSec = (Date.now() - lastActivityRef.current) / 1000;
      if (idleSec < settings.general.inactivityTimeoutSec) {
        void recordReadingStats(10, 0);
      }
    }, 10_000);

    return () => {
      clearInterval(interval);
      window.removeEventListener('mousemove', bump);
      window.removeEventListener('keydown', bump);
      window.removeEventListener('wheel', bump);
    };
  }, [settings.general.inactivityTimeoutSec]);

  // Load chapter content (offline Dexie first -> prefetch cache -> plugin network)
  const loadChapterContent = useCallback(async () => {
    if (!novel || !chapter) return;
    setLoading(true);
    setError(null);
    setBlockedInfo(null);
    setAutoAdvanceCountdown(null);
    loadedChapterIdRef.current = null;
    markedReadForChapterRef.current = chapter.read ? chapterId : null;

    // Revoke prior chapter object URLs
    for (const u of objectUrlsRef.current) URL.revokeObjectURL(u);
    objectUrlsRef.current = [];

    try {
      let html = '';
      const offline = await db.chapterContent.get(chapterId);
      if (offline) {
        html = offline.html;
        // Load offline blobs referenced by lumen-img://
        const imgMap: Record<string, string> = {};
        const matches = html.matchAll(/lumen-img:\/\/([^"'\s>]+)/g);
        for (const m of matches) {
          const key = m[1];
          const token = `lumen-img://${key}`;
          if (imgMap[token]) continue;
          const imgRow = await db.images.get(key);
          if (imgRow) {
            const objUrl = URL.createObjectURL(imgRow.blob);
            objectUrlsRef.current.push(objUrl);
            imgMap[token] = objUrl;
          }
        }
        setOfflineImages(imgMap);
      } else if (prefetchCache.has(chapterId)) {
        html = prefetchCache.get(chapterId)!;
        setOfflineImages({});
      } else {
        html = await pluginLoader.parseChapter(novel.pluginId, chapter.path);
        setOfflineImages({});
      }

      setRawHtml(html);

      // Update novel lastRead & history
      const now = Date.now();
      await db.novels.update(novelId, { lastReadChapterId: chapterId, lastReadAt: now });
      const existingHist = await db.history.where('chapterId').equals(chapterId).first();
      if (existingHist?.id !== undefined) {
        await db.history.update(existingHist.id, { readAt: now });
      } else {
        await db.history.add({ chapterId, novelId, readAt: now });
      }

      useAppStore.getState().announce(`Opened ${chapter.name}`);

      // Pre-fetch next chapter in background if enabled
      if (r.prefetchNextChapter && nextChapter?.id && !nextChapter.downloaded && !prefetchCache.has(nextChapter.id)) {
        void pluginLoader
          .parseChapter(novel.pluginId, nextChapter.path)
          .then((nextHtml) => {
            if (nextChapter.id) prefetchCache.set(nextChapter.id, nextHtml);
          })
          .catch(() => {
            // Prefetch failures are silent
          });
      }

      loadedChapterIdRef.current = chapterId;
    } catch (err) {
      if (err instanceof PluginBlockedError) {
        setBlockedInfo({ url: err.url || plugin?.meta.site, message: err.message });
      } else {
        const msg = err instanceof Error ? err.message : 'Failed to load chapter';
        setError(msg);
        useAppStore.getState().logDiagnostic('error', `reader:${novel.pluginId}`, msg);
      }
    } finally {
      setLoading(false);
    }
  }, [novel?.id, novel?.pluginId, chapter?.id, chapter?.path, chapter?.name, chapterId, novelId, nextChapter?.id, nextChapter?.path, nextChapter?.downloaded, plugin?.meta.site, r.prefetchNextChapter]);

  useEffect(() => {
    void loadChapterContent();
    return () => {
      for (const u of objectUrlsRef.current) URL.revokeObjectURL(u);
      objectUrlsRef.current = [];
    };
  }, [loadChapterContent]);

  // A chapter transition is a fresh start: clear the previous chapter's
  // progress before the new chapter is rendered and positioned.
  useEffect(() => {
    progressRef.current = 0;
    setProgress(0);
    setCurrentPage(0);
    setPageCount(1);
    setAutoAdvanceCountdown(null);
  }, [chapterId]);

  // Sanitize -> Relative URLs -> Replace Rules -> [Code Editor highlighting] -> Bionic Reading pipeline
  const processedHtml = useMemo(() => {
    if (!rawHtml) return '';
    const imgHeaders = novel ? pluginLoader.getCachedImageHeaders(novel.pluginId) : undefined;
    const proxyBase = settings.advanced.proxyBaseUrl;

    let clean = sanitizeChapterHtml(rawHtml, {
      baseUrl: plugin?.meta.site || undefined,
      offlineImageMap: offlineImages,
      imageProxyBuilder: (absUrl) => platform.getProxyImageUrl(absUrl, imgHeaders, proxyBase),
    });

    clean = applyReplaceRules(clean, settings.replaceRules, novelId);

    if (isCodeTheme) {
      clean = highlightCodeThemeProse(clean);
    }

    if (r.bionicEnabled) {
      clean = applyBionicHtml(clean, r.bionicStrength);
    }
    return clean;
  }, [
    rawHtml,
    novel,
    plugin?.meta.site,
    offlineImages,
    settings.advanced.proxyBaseUrl,
    settings.replaceRules,
    novelId,
    r.bionicEnabled,
    r.bionicStrength,
    isCodeTheme,
  ]);

  // Optional user custom JS (strictly opt-in) & plugin customJS (strictly opt-in)
  useEffect(() => {
    if (loading || !processedHtml) return;
    const shadow = shadowViewRef.current?.getShadowRoot();
    if (!shadow) return;

    if (r.customJsEnabled && r.customJs.trim()) {
      try {
        const fn = new Function('shadowRoot', r.customJs);
        fn(shadow);
      } catch (err) {
        useAppStore.getState().logDiagnostic(
          'error',
          'reader:customJS',
          err instanceof Error ? err.message : 'User custom JS error'
        );
      }
    }

    if (plugin?.customJsEnabled && plugin.meta.customJS) {
      try {
        const fn = new Function('shadowRoot', plugin.meta.customJS);
        fn(shadow);
      } catch (err) {
        useAppStore.getState().logDiagnostic(
          'error',
          `plugin-js:${plugin.id}`,
          err instanceof Error ? err.message : 'Plugin custom JS error'
        );
      }
    }
  }, [loading, processedHtml, r.customJsEnabled, r.customJs, plugin?.customJsEnabled, plugin?.meta.customJS, plugin?.id]);

  // Debounced progress persistence + auto-mark read
  const persistProgress = useCallback(
    (ratio: number) => {
      const clamped = Math.max(0, Math.min(1, ratio));
      progressRef.current = clamped;
      setProgress(clamped);

      if (progressTimerRef.current) clearTimeout(progressTimerRef.current);
      progressTimerRef.current = setTimeout(async () => {
        const pct = clamped * 100;
        const shouldMarkRead =
          pct >= r.autoMarkReadPercent && markedReadForChapterRef.current !== chapterId;

        if (shouldMarkRead) {
          markedReadForChapterRef.current = chapterId;
          await db.chapters.update(chapterId, {
            progress: clamped,
            read: true,
            readAt: Date.now(),
          });
          await recordReadingStats(0, 1);

          if (settings.downloads.deleteAfterReading && chapter?.downloaded && !novel?.isLocal) {
            await downloadManager.deleteChapterDownload(chapterId);
          }
        } else {
          await db.chapters.update(chapterId, { progress: clamped });
        }
      }, 350);
    },
    [chapterId, r.autoMarkReadPercent, settings.downloads.deleteAfterReading, chapter?.downloaded, novel?.isLocal]
  );

  // The chapter opened with this reader mount resumes saved progress. Every
  // chapter transition starts at the top / first page. Layout changes within
  // the chapter on screen keep the current ratio.
  useEffect(() => {
    if (loading || !chapter) return;
    const targetRatio = resolveChapterScrollRatio(chapterId, {
      loadedChapterId: loadedChapterIdRef.current,
      restoredChapterId: restoredChapterIdRef.current,
      hasRestoredChapter: hasRestoredChapterRef.current,
      savedProgress: chapter.progress || 0,
      currentProgress: progressRef.current,
    });
    if (targetRatio === null) return;

    const frame = requestAnimationFrame(() => {
      if (r.mode === 'scroll' && scrollContainerRef.current) {
        const el = scrollContainerRef.current;
        const maxScroll = Math.max(0, el.scrollHeight - el.clientHeight);
        el.scrollTop = Math.round(targetRatio * maxScroll);
      } else if (r.mode === 'paged' && pagedContainerRef.current) {
        const pages = shadowViewRef.current?.getPageCount() ?? 1;
        setPageCount(pages);
        const targetPage = Math.min(pages - 1, Math.max(0, Math.round(targetRatio * (pages - 1))));
        setCurrentPage(targetPage);
        pagedContainerRef.current.scrollTo({ left: targetPage * viewportSize.w, behavior: 'auto' });
      } else {
        // The reading container is not mounted yet; retry on the next effect run.
        return;
      }

      restoredChapterIdRef.current = chapterId;
      hasRestoredChapterRef.current = true;
      setProgress(targetRatio);
      progressRef.current = targetRatio;
    });
    return () => cancelAnimationFrame(frame);
  }, [loading, chapterId, r.mode, r.fontSize, r.lineHeight, r.maxWidthCh, r.theme, r.followSystemTheme, viewportSize.w]);

  // Auto-scroll loop
  useEffect(() => {
    if (!autoScrolling || r.mode !== 'scroll') return;
    let rafId = 0;
    let lastTs = performance.now();

    const step = (ts: number) => {
      const dt = (ts - lastTs) / 1000;
      lastTs = ts;
      const el = scrollContainerRef.current;
      if (el) {
        el.scrollTop += r.autoScrollSpeed * dt;
        if (el.scrollTop + el.clientHeight >= el.scrollHeight - 2) {
          setAutoScrolling(false);
          return;
        }
      }
      rafId = requestAnimationFrame(step);
    };
    rafId = requestAnimationFrame(step);
    return () => cancelAnimationFrame(rafId);
  }, [autoScrolling, r.autoScrollSpeed, r.mode]);

  const goToChapter = useCallback(
    (targetId: number) => {
      setAutoScrolling(false);
      setDrawerOpen(false);
      navigate(`/read/${novelId}/${targetId}`, { replace: true });
    },
    [navigate, novelId]
  );

  // Auto-advance countdown at chapter end
  useEffect(() => {
    if (!r.autoAdvanceChapter || !nextChapter?.id || progress < 0.99 || loading) {
      setAutoAdvanceCountdown(null);
      return;
    }
    setAutoAdvanceCountdown(4);
    const t = setInterval(() => {
      setAutoAdvanceCountdown((prev) => {
        if (prev === null) return null;
        if (prev <= 1) {
          clearInterval(t);
          goToChapter(nextChapter.id!);
          return null;
        }
        return prev - 1;
      });
    }, 1000);
    return () => clearInterval(t);
  }, [r.autoAdvanceChapter, nextChapter?.id, progress >= 0.99, loading, goToChapter]);

  // Paged navigation helpers
  const goPagedDelta = useCallback(
    (delta: number) => {
      const container = pagedContainerRef.current;
      if (!container) return;
      const pages = shadowViewRef.current?.getPageCount() ?? pageCount;
      const next = currentPage + delta;
      if (next < 0) {
        if (prevChapter?.id) goToChapter(prevChapter.id);
        return;
      }
      if (next >= pages) {
        if (nextChapter?.id) goToChapter(nextChapter.id);
        return;
      }
      setCurrentPage(next);
      container.scrollTo({ left: next * viewportSize.w, behavior: 'smooth' });
      persistProgress(pages > 1 ? next / (pages - 1) : 1);
    },
    [currentPage, pageCount, viewportSize.w, prevChapter?.id, nextChapter?.id, goToChapter, persistProgress]
  );

  // TTS controller
  const tts = useTts({
    getShadowRoot: () => shadowViewRef.current?.getShadowRoot() ?? null,
    chapterId,
    novelTitle: novel?.customTitle || novel?.name || 'Lumen',
    chapterTitle: chapter?.name || '',
    onChapterFinished: () => {
      if (nextChapter?.id) {
        goToChapter(nextChapter.id);
      }
    },
  });

  // In-chapter search (works with bionic enabled)
  useEffect(() => {
    if (!findOpen) {
      shadowViewRef.current?.highlightSearch('');
      setFindMatches([]);
      setFindIdx(0);
      return;
    }
    const hits = shadowViewRef.current?.highlightSearch(findQuery) ?? [];
    setFindMatches(hits);
    setFindIdx(0);
    if (hits[0]) {
      hits[0].classList.add('lumen-find-current');
      hits[0].scrollIntoView({ behavior: 'smooth', block: 'center' });
    }
  }, [findOpen, findQuery, processedHtml]);

  const jumpFindMatch = (delta: number) => {
    if (findMatches.length === 0) return;
    findMatches[findIdx]?.classList.remove('lumen-find-current');
    const next = (findIdx + delta + findMatches.length) % findMatches.length;
    setFindIdx(next);
    findMatches[next]?.classList.add('lumen-find-current');
    findMatches[next]?.scrollIntoView({ behavior: 'smooth', block: 'center' });
  };

  const toggleFullscreen = async () => {
    try {
      if (!document.fullscreenElement) {
        await document.documentElement.requestFullscreen();
      } else {
        await document.exitFullscreen();
      }
    } catch {
      // Fullscreen may be disallowed in some iframe sandboxes
    }
  };

  const toggleBookmark = useCallback(() => {
    if (!chapter?.id) return;
    const next = !chapter.bookmarked;
    void db.chapters.update(chapter.id, { bookmarked: next });
    useAppStore.getState().addToast({
      message: next ? 'Bookmarked chapter.' : 'Removed chapter bookmark.',
      variant: 'info',
    });
  }, [chapter?.id, chapter?.bookmarked]);

  // Reader keyboard shortcuts
  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'f') {
        e.preventDefault();
        setFindOpen(true);
        setChromeVisible(true);
        return;
      }

      if (e.key === 'Escape') {
        if (findOpen) setFindOpen(false);
        else if (settingsOpen) setSettingsOpen(false);
        else if (drawerOpen) setDrawerOpen(false);
        else setChromeVisible(true);
        return;
      }

      if (!settings.shortcutsEnabled || isTypingInInput(e.target)) return;

      if (matchesShortcut(e, settings.shortcuts.readerSettings)) {
        e.preventDefault();
        setSettingsOpen((v) => !v);
      } else if (matchesShortcut(e, settings.shortcuts.fullscreen)) {
        e.preventDefault();
        void toggleFullscreen();
      } else if (matchesShortcut(e, settings.shortcuts.prevChapter)) {
        e.preventDefault();
        if (prevChapter?.id) goToChapter(prevChapter.id);
      } else if (matchesShortcut(e, settings.shortcuts.nextChapter)) {
        e.preventDefault();
        if (nextChapter?.id) goToChapter(nextChapter.id);
      } else if (matchesShortcut(e, settings.shortcuts.autoScroll)) {
        e.preventDefault();
        if (r.mode === 'scroll') setAutoScrolling((v) => !v);
        else goPagedDelta(1);
      } else if (matchesShortcut(e, settings.shortcuts.bookmark)) {
        e.preventDefault();
        toggleBookmark();
      } else if (matchesShortcut(e, settings.shortcuts.tts)) {
        e.preventDefault();
        setTtsOpen((v) => !v);
      } else if (r.mode === 'paged' && (e.key === 'ArrowRight' || e.key === 'j')) {
        e.preventDefault();
        goPagedDelta(1);
      } else if (r.mode === 'paged' && (e.key === 'ArrowLeft' || e.key === 'k')) {
        e.preventDefault();
        goPagedDelta(-1);
      } else if (r.mode === 'scroll' && (e.key === 'j' || e.key === 'ArrowDown')) {
        scrollContainerRef.current?.scrollBy({ top: r.keyScrollStep, behavior: 'smooth' });
      } else if (r.mode === 'scroll' && (e.key === 'k' || e.key === 'ArrowUp')) {
        scrollContainerRef.current?.scrollBy({ top: -r.keyScrollStep, behavior: 'smooth' });
      }
    };

    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [
    settings.shortcutsEnabled,
    settings.shortcuts,
    findOpen,
    settingsOpen,
    drawerOpen,
    prevChapter?.id,
    nextChapter?.id,
    r.mode,
    r.keyScrollStep,
    goToChapter,
    goPagedDelta,
    toggleBookmark,
  ]);

  const filteredDrawerChapters = useMemo(() => {
    const q = drawerSearch.trim().toLowerCase();
    if (!q) return chapters;
    return chapters.filter(
      (c) =>
        c.name.toLowerCase().includes(q) ||
        (c.number !== null && String(c.number).includes(q))
    );
  }, [chapters, drawerSearch]);

  // In the Code Editor theme, point the reader's existing accent variables at
  // the editor blue so buttons, progress and focus states match the palette.
  const readerRootStyle = {
    backgroundColor: palette.bg,
    color: palette.fg,
    ...(isCodeTheme
      ? ({
          // VS Code Dark Modern's interactive blue. The lighter palette accent
          // is reserved for links and syntax inside the editor surface.
          '--lumen-accent': '#0078d4',
          '--lumen-accent-hover': '#026ec1',
          '--lumen-accent-soft': 'rgba(0, 120, 212, 0.18)',
          '--lumen-accent-fg': '#ffffff',
        } as CSSProperties)
      : {}),
  } as CSSProperties;

  if (!novel || !chapter) {
    return (
      <div className="flex h-screen flex-col items-center justify-center gap-3 bg-[#f8f9fb] text-slate-800 dark:bg-[#0e1116] dark:text-slate-200">
        <p className="text-sm">Loading chapter...</p>
        <button
          type="button"
          onClick={() => navigate(`/novel/${novelId}`)}
          className="h-9 rounded-lg border border-slate-300 px-4 text-xs font-medium dark:border-slate-700"
        >
          Back to novel
        </button>
      </div>
    );
  }

  return (
    <div
      data-reader-theme={palette.id}
      style={readerRootStyle}
      className="relative flex h-screen w-screen flex-col overflow-hidden select-text"
      onMouseMove={(e) => {
        if (r.readingRulerEnabled) setRulerY(e.clientY);
        if (!chromeVisible && e.clientY < 64) setChromeVisible(true);
      }}
    >
      {/* Dim Overlay */}
      {r.dimOverlay > 0 && (
        <div
          aria-hidden="true"
          className="pointer-events-none fixed inset-0 z-30 bg-black"
          style={{ opacity: r.dimOverlay }}
        />
      )}

      {/* Reading Ruler */}
      {r.readingRulerEnabled && (
        <div
          aria-hidden="true"
          className="pointer-events-none fixed inset-x-0 z-20 border-y border-[var(--lumen-accent)]/40 transition-[top] duration-75"
          style={{
            top: `${Math.max(0, rulerY - r.readingRulerHeight / 2)}px`,
            height: `${r.readingRulerHeight}px`,
            backgroundColor: isCodeTheme
              ? `rgba(0, 120, 212, ${r.readingRulerOpacity})`
              : palette.isDark
                ? `rgba(129, 140, 248, ${r.readingRulerOpacity})`
                : `rgba(79, 70, 229, ${r.readingRulerOpacity})`,
          }}
        />
      )}

      {/* Top Chrome Bar */}
      <header
        style={{
          backgroundColor: palette.surface,
          borderColor: palette.border,
          color: palette.fg,
        }}
        className={`fixed inset-x-0 top-0 z-30 flex h-13 items-center justify-between gap-3 border-b px-4 transition-opacity duration-200 ${
          isCodeTheme ? 'font-mono' : ''
        } ${
          chromeVisible || settingsOpen || drawerOpen || findOpen
            ? 'opacity-100'
            : 'pointer-events-none opacity-0'
        }`}
      >
        <div className="flex min-w-0 items-center gap-2 self-stretch">
          <button
            type="button"
            onClick={() => navigate(`/novel/${novelId}`)}
            aria-label="Back to novel details"
            className="flex h-9 w-9 shrink-0 items-center justify-center rounded-lg hover:bg-black/5 dark:hover:bg-white/10"
          >
            <ArrowLeft className="h-4 w-4" />
          </button>
          {r.showTitleHeader &&
            (isCodeTheme ? (
              <div className="flex min-w-0 items-center gap-3">
                <div
                  className="flex h-full min-w-0 shrink-0 items-center gap-1.5 border-r border-t-2 px-3 text-[11px]"
                  style={{
                    backgroundColor: palette.bg,
                    borderTopColor: '#0078d4',
                    borderRightColor: palette.border,
                    color: palette.fg,
                  }}
                >
                  <FileCode2
                    className="h-3.5 w-3.5 shrink-0"
                    style={{ color: palette.accent }}
                    aria-hidden="true"
                  />
                  <span className="truncate">{codeFileLabel}</span>
                </div>
                <div
                  className="hidden min-w-0 items-center gap-1 text-[10px] md:flex"
                  style={{ color: palette.muted }}
                >
                  <span className="max-w-[220px] truncate">{novel.customTitle || novel.name}</span>
                  <ChevronRight className="h-3 w-3 shrink-0" aria-hidden="true" />
                  <span className="truncate">{chapter.name}</span>
                </div>
              </div>
            ) : (
              <div className="min-w-0">
                <div className="truncate text-xs font-semibold leading-tight">
                  {novel.customTitle || novel.name}
                </div>
                <div className="truncate text-[11px] opacity-75">{chapter.name}</div>
              </div>
            ))}
        </div>

        <div className="flex shrink-0 items-center gap-1">
          <button
            type="button"
            onClick={() => setDrawerOpen(true)}
            aria-label="Open chapter list"
            className="flex h-9 w-9 items-center justify-center rounded-lg hover:bg-black/5 dark:hover:bg-white/10"
          >
            <List className="h-4 w-4" />
          </button>
          <button
            type="button"
            onClick={() => setFindOpen((v) => !v)}
            aria-label="Find in chapter (Ctrl+F)"
            className="flex h-9 w-9 items-center justify-center rounded-lg hover:bg-black/5 dark:hover:bg-white/10"
          >
            <Search className="h-4 w-4" />
          </button>
          <button
            type="button"
            onClick={() => setTtsOpen((v) => !v)}
            aria-label="Toggle Text-to-Speech (T)"
            className={`flex h-9 w-9 items-center justify-center rounded-lg hover:bg-black/5 dark:hover:bg-white/10 ${
              ttsOpen ? 'text-[var(--lumen-accent)]' : ''
            }`}
          >
            <Volume2 className="h-4 w-4" />
          </button>
          {r.mode === 'scroll' && (
            <button
              type="button"
              onClick={() => setAutoScrolling((v) => !v)}
              aria-label={autoScrolling ? 'Stop auto-scroll' : 'Start auto-scroll (Space)'}
              className={`flex h-9 w-9 items-center justify-center rounded-lg hover:bg-black/5 dark:hover:bg-white/10 ${
                autoScrolling ? 'text-[var(--lumen-accent)]' : ''
              }`}
            >
              {autoScrolling ? <Pause className="h-4 w-4" /> : <Play className="h-4 w-4" />}
            </button>
          )}
          <button
            type="button"
            onClick={toggleBookmark}
            aria-label={chapter.bookmarked ? 'Remove chapter bookmark' : 'Bookmark chapter (B)'}
            className={`flex h-9 w-9 items-center justify-center rounded-lg hover:bg-black/5 dark:hover:bg-white/10 ${
              chapter.bookmarked ? 'text-amber-500' : ''
            }`}
          >
            <Bookmark className={`h-4 w-4 ${chapter.bookmarked ? 'fill-current' : ''}`} />
          </button>
          <button
            type="button"
            onClick={() => void toggleFullscreen()}
            aria-label={isFullscreen ? 'Exit fullscreen' : 'Enter fullscreen (F)'}
            className="flex h-9 w-9 items-center justify-center rounded-lg hover:bg-black/5 dark:hover:bg-white/10"
          >
            {isFullscreen ? <Minimize2 className="h-4 w-4" /> : <Maximize2 className="h-4 w-4" />}
          </button>
          <button
            type="button"
            onClick={() => setSettingsOpen((v) => !v)}
            aria-label="Reader settings (S)"
            className={`flex h-9 w-9 items-center justify-center rounded-lg hover:bg-black/5 dark:hover:bg-white/10 ${
              settingsOpen ? 'text-[var(--lumen-accent)]' : ''
            }`}
          >
            <Settings className="h-4 w-4" />
          </button>
        </div>
      </header>

      {/* In-Chapter Find Bar */}
      {findOpen && (
        <div
          role="search"
          aria-label="Find in chapter"
          style={
            isCodeTheme
              ? { backgroundColor: palette.surface, borderColor: palette.border, color: palette.fg }
              : undefined
          }
          className={`fixed top-14 right-5 z-40 flex items-center gap-2 rounded-xl border border-slate-200 bg-white px-3 py-2 text-xs text-slate-900 shadow-lg dark:border-slate-700 dark:bg-[#161b22] dark:text-slate-100 ${
            isCodeTheme ? 'font-mono' : ''
          }`}
        >
          <input
            type="search"
            autoFocus
            value={findQuery}
            onChange={(e) => setFindQuery(e.target.value)}
            onKeyDown={(e) => {
              if (e.key === 'Enter') jumpFindMatch(e.shiftKey ? -1 : 1);
            }}
            placeholder="Find in chapter..."
            aria-label="Find text in chapter"
            className="h-7 w-44 bg-transparent focus:outline-none"
          />
          <span
            className={`font-mono text-[11px] tabular-nums ${isCodeTheme ? '' : 'text-slate-500'}`}
            style={isCodeTheme ? { color: palette.muted } : undefined}
          >
            {findMatches.length > 0 ? `${findIdx + 1}/${findMatches.length}` : '0/0'}
          </span>
          <button
            type="button"
            onClick={() => jumpFindMatch(-1)}
            aria-label="Previous match"
            className={`flex h-7 w-7 items-center justify-center rounded ${
              isCodeTheme ? 'hover:bg-white/10' : 'hover:bg-slate-100 dark:hover:bg-slate-800'
            }`}
          >
            <ChevronLeft className="h-3.5 w-3.5" />
          </button>
          <button
            type="button"
            onClick={() => jumpFindMatch(1)}
            aria-label="Next match"
            className={`flex h-7 w-7 items-center justify-center rounded ${
              isCodeTheme ? 'hover:bg-white/10' : 'hover:bg-slate-100 dark:hover:bg-slate-800'
            }`}
          >
            <ChevronRight className="h-3.5 w-3.5" />
          </button>
          <button
            type="button"
            onClick={() => setFindOpen(false)}
            aria-label="Close find bar"
            className={`flex h-7 w-7 items-center justify-center rounded ${
              isCodeTheme ? 'hover:bg-white/10' : 'hover:bg-slate-100 dark:hover:bg-slate-800'
            }`}
          >
            <X className="h-3.5 w-3.5" />
          </button>
        </div>
      )}

      {/* Main Reading Viewport */}
      <main id="main-content" className="relative flex-1 overflow-hidden">
        {loading ? (
          <div
            className={`flex h-full items-center justify-center text-sm opacity-70 ${
              isCodeTheme ? 'font-mono' : ''
            }`}
          >
            {isCodeTheme ? '// loading chapter...' : 'Loading chapter...'}
          </div>
        ) : blockedInfo ? (
          <div className="mx-auto max-w-2xl px-6 pt-24">
            <BlockedSourceBanner
              pluginId={novel.pluginId}
              targetUrl={blockedInfo.url}
              message={blockedInfo.message}
              onRetry={() => void loadChapterContent()}
            />
          </div>
        ) : error ? (
          <div className="mx-auto flex max-w-md flex-col items-center gap-3 px-6 pt-28 text-center">
            <p className="text-sm font-medium">{error}</p>
            <button
              type="button"
              onClick={() => void loadChapterContent()}
              className="inline-flex h-9 items-center gap-1.5 rounded-lg bg-[var(--lumen-accent)] px-4 text-xs font-medium text-[var(--lumen-accent-fg)]"
            >
              <RefreshCw className="h-3.5 w-3.5" />
              Retry loading chapter
            </button>
          </div>
        ) : r.mode === 'scroll' ? (
          <div
            ref={scrollContainerRef}
            onClick={() => {
              if (r.hideChromeWhileReading) setChromeVisible((v) => !v);
            }}
            onScroll={(e) => {
              // Ignore scroll events fired by old layout while the next
              // chapter is loading; they belong to the previous chapter.
              if (loadedChapterIdRef.current !== chapterId) return;
              const el = e.currentTarget;
              const max = Math.max(1, el.scrollHeight - el.clientHeight);
              const ratio = el.scrollTop / max;
              persistProgress(ratio);
              if (r.hideChromeWhileReading && el.scrollTop > 80) {
                setChromeVisible(false);
              }
            }}
            className={`h-full w-full overflow-y-auto pt-14 pb-24 ${
              isCodeTheme ? '' : 'transition-[padding] duration-200'
            } ${settingsOpen ? 'lg:pr-[420px]' : ''}`}
          >
            <ShadowChapterView
              ref={shadowViewRef}
              html={processedHtml}
              chapterTitle={chapter.name}
              readerSettings={r}
              palette={palette}
              pluginCustomCss={plugin?.meta.customCSS}
              pagedWidth={
                isCodeTheme && settingsOpen && viewportSize.w >= 1024
                  ? viewportSize.w - 420
                  : viewportSize.w
              }
              pagedHeight={viewportSize.h}
            />

            {/* End-of-Chapter Navigation Card */}
            <div
              onClick={(e) => e.stopPropagation()}
              style={{
                borderColor: palette.border,
                backgroundColor: palette.surface,
                ...(isCodeTheme ? { borderLeft: `2px solid ${palette.accent}` } : {}),
              }}
              className={`mx-auto mt-8 mb-16 max-w-xl rounded-xl border p-6 text-center ${
                isCodeTheme ? 'font-mono' : ''
              }`}
            >
              <div className="text-xs opacity-70">
                {isCodeTheme ? '// end of file' : 'Finished chapter'}
              </div>
              <div
                className="mt-1 text-base font-semibold"
                style={isCodeTheme ? { color: palette.accent } : undefined}
              >
                {chapter.name}
              </div>
              {autoAdvanceCountdown !== null && nextChapter && (
                <div className="mt-2 text-xs text-[var(--lumen-accent)]">
                  Advancing to {nextChapter.name} in {autoAdvanceCountdown}s...
                </div>
              )}
              <div className="mt-5 flex flex-wrap items-center justify-center gap-2.5">
                {prevChapter && (
                  <button
                    type="button"
                    onClick={() => goToChapter(prevChapter.id!)}
                    style={{ borderColor: palette.border }}
                    className="inline-flex h-10 items-center gap-1.5 rounded-lg border px-4 text-xs font-medium hover:opacity-80"
                  >
                    <ChevronLeft className="h-4 w-4" />
                    Previous
                  </button>
                )}
                {nextChapter ? (
                  <button
                    type="button"
                    onClick={() => goToChapter(nextChapter.id!)}
                    className="inline-flex h-10 items-center gap-1.5 rounded-lg bg-[var(--lumen-accent)] px-5 text-xs font-semibold text-[var(--lumen-accent-fg)] hover:opacity-90"
                  >
                    Next: {nextChapter.name}
                    <ChevronRight className="h-4 w-4" />
                  </button>
                ) : (
                  <button
                    type="button"
                    onClick={() => navigate(`/novel/${novelId}`)}
                    className="inline-flex h-10 items-center rounded-lg bg-[var(--lumen-accent)] px-5 text-xs font-semibold text-[var(--lumen-accent-fg)]"
                  >
                    Back to novel
                  </button>
                )}
              </div>
            </div>
          </div>
        ) : (
          /* Paged Mode (CSS Multi-Columns) */
          <div
            ref={pagedContainerRef}
            onWheel={(e) => {
              if (Math.abs(e.deltaY) >= 20 || Math.abs(e.deltaX) >= 20) {
                e.preventDefault();
                goPagedDelta(e.deltaY + e.deltaX > 0 ? 1 : -1);
              }
            }}
            onClick={(e) => {
              if (!r.pagedClickZones) return;
              const x = e.clientX / viewportSize.w;
              if (x < 0.32) goPagedDelta(-1);
              else if (x > 0.68) goPagedDelta(1);
              else setChromeVisible((v) => !v);
            }}
            className={`h-full w-full overflow-hidden pt-14 pb-10 ${
              settingsOpen && !isCodeTheme ? 'lg:pr-[420px]' : ''
            }`}
          >
            <ShadowChapterView
              ref={shadowViewRef}
              html={processedHtml}
              chapterTitle={chapter.name}
              readerSettings={r}
              palette={palette}
              pluginCustomCss={plugin?.meta.customCSS}
              pagedWidth={
                !isCodeTheme && settingsOpen && viewportSize.w >= 1024
                  ? viewportSize.w - 420
                  : viewportSize.w
              }
              pagedHeight={viewportSize.h - 96}
              onPagedMetricsChange={setPageCount}
            />
          </div>
        )}
      </main>

      {/* Bottom Status & Navigation Strip */}
      <footer
        style={{
          backgroundColor: palette.surface,
          borderColor: palette.border,
          color: palette.muted,
        }}
        className={`fixed inset-x-0 bottom-0 z-20 border-t transition-opacity duration-200 ${
          isCodeTheme ? 'font-mono' : ''
        } ${chromeVisible ? 'opacity-100' : 'opacity-80'}`}
      >
        {r.showProgressBar && (
          <div
            className="h-0.5 w-full bg-black/10 dark:bg-white/10"
            style={isCodeTheme ? { backgroundColor: 'rgba(255, 255, 255, 0.08)' } : undefined}
          >
            <div
              className="h-full bg-[var(--lumen-accent)] transition-[width] duration-150"
              style={{ width: `${Math.round(progress * 100)}%` }}
            />
          </div>
        )}
        <div className="flex h-9 items-center justify-between gap-4 px-4 text-[11px] tabular-nums">
          <div className="flex items-center gap-2">
            <button
              type="button"
              disabled={!prevChapter}
              onClick={() => prevChapter?.id && goToChapter(prevChapter.id)}
              aria-label="Previous chapter"
              className="inline-flex items-center gap-0.5 hover:opacity-100 disabled:opacity-30"
            >
              <ChevronLeft className="h-3.5 w-3.5" />
              Prev
            </button>
            <span aria-hidden="true">·</span>
            <button
              type="button"
              disabled={!nextChapter}
              onClick={() => nextChapter?.id && goToChapter(nextChapter.id)}
              aria-label="Next chapter"
              className="inline-flex items-center gap-0.5 hover:opacity-100 disabled:opacity-30"
            >
              Next
              <ChevronRight className="h-3.5 w-3.5" />
            </button>
          </div>

          {isCodeTheme && (
            <div
              aria-hidden="true"
              className="hidden min-w-0 items-center gap-3 text-[10px] opacity-70 md:flex"
            >
              <span className="inline-flex items-center gap-1">
                <GitBranch className="h-3 w-3" />
                main
              </span>
              <span>UTF-8</span>
              <span>LF</span>
              <span className="hidden lg:inline">TypeScript</span>
            </div>
          )}

          <div className="flex items-center gap-3 font-mono">
            {r.mode === 'paged' && (
              <span>
                Page {currentPage + 1} / {pageCount}
              </span>
            )}
            {r.showPercent && <span>{Math.round(progress * 100)}%</span>}
            {r.showClock && <span>{clockText}</span>}
          </div>
        </div>
      </footer>

      {/* Searchable Chapter Drawer */}
      {drawerOpen && (
        <div
          className="fixed inset-0 z-50 flex bg-black/50"
          onMouseDown={(e) => {
            if (e.target === e.currentTarget) setDrawerOpen(false);
          }}
        >
          <aside
            role="dialog"
            aria-label="Chapters drawer"
            className="flex h-full w-[min(360px,90vw)] flex-col border-r border-slate-200 bg-white text-slate-900 shadow-2xl dark:border-slate-800 dark:bg-[#161b22] dark:text-slate-100"
          >
            <div className="flex items-center justify-between border-b border-slate-200 px-4 py-3 dark:border-slate-800">
              <h2 className="text-sm font-semibold">Chapters ({chapters.length})</h2>
              <button
                type="button"
                onClick={() => setDrawerOpen(false)}
                aria-label="Close chapters drawer"
                className="flex h-8 w-8 items-center justify-center rounded-lg hover:bg-slate-100 dark:hover:bg-slate-800"
              >
                <X className="h-4 w-4" />
              </button>
            </div>
            <div className="border-b border-slate-200 p-3 dark:border-slate-800">
              <input
                type="search"
                value={drawerSearch}
                onChange={(e) => setDrawerSearch(e.target.value)}
                placeholder="Filter or jump to chapter..."
                aria-label="Search chapters in drawer"
                className="h-9 w-full rounded-lg border border-slate-300 bg-transparent px-3 text-xs dark:border-slate-700"
              />
            </div>
            <div className="flex-1 overflow-y-auto divide-y divide-slate-100 dark:divide-slate-800">
              {filteredDrawerChapters.map((c) => (
                <button
                  key={c.id}
                  type="button"
                  onClick={() => goToChapter(c.id!)}
                  className={`flex w-full items-center justify-between gap-2 px-4 py-2.5 text-left text-xs transition-colors hover:bg-slate-50 dark:hover:bg-slate-800/60 ${
                    c.id === chapterId
                      ? 'bg-[var(--lumen-accent-soft)] font-semibold text-[var(--lumen-accent)]'
                      : c.read
                        ? 'text-slate-400'
                        : 'text-slate-800 dark:text-slate-200'
                  }`}
                >
                  <span className="truncate">{c.name}</span>
                  {c.downloaded && <span className="shrink-0 text-[10px] text-emerald-600">Offline</span>}
                </button>
              ))}
            </div>
          </aside>
        </div>
      )}

      {/* Live Settings Drawer */}
      <ReaderSettingsDrawer
        open={settingsOpen}
        novelId={novelId}
        onClose={() => setSettingsOpen(false)}
      />

      {/* TTS Control Bar */}
      {ttsOpen && <TtsBar tts={tts} onClose={() => setTtsOpen(false)} />}
    </div>
  );
}
