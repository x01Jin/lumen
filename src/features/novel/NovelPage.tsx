import React, { useMemo, useRef, useState } from 'react';
import { useNavigate, useParams } from 'react-router-dom';
import { useLiveQuery } from 'dexie-react-hooks';
import { useVirtualizer } from '@tanstack/react-virtual';
import {
  AlertCircle,
  ArrowDown,
  ArrowLeft,
  ArrowUp,
  Bookmark,
  BookOpen,
  Check,
  CheckCheck,
  Copy,
  Download,
  Edit3,
  ExternalLink,
  FileDown,
  Folder,
  Heart,
  Play,
  RefreshCw,
  Search,
  Trash2,
} from 'lucide-react';
import { db } from '../../db';
import { useAppStore } from '../../app/store';
import { platform } from '../../platform';
import { PluginBlockedError, pluginLoader } from '../../plugins/loader';
import { fetchAndSyncNovel } from './service';
import { downloadManager } from '../downloads/manager';
import { exportNovelToEpub } from '../epub/service';
import { findChapterGaps } from '../../lib/chapter-utils';
import { NovelCover } from '../../components/NovelCover';
import { Modal } from '../../components/Modal';
import { BlockedSourceBanner } from '../../components/BlockedSourceBanner';
import type { Chapter } from '../../types';

export function NovelPage() {
  const { novelId: novelIdParam } = useParams<{ novelId: string }>();
  const novelId = Number(novelIdParam);
  const navigate = useNavigate();

  const lastCollectionRoute = useAppStore((s) => s.lastCollectionRoute);
  const novel = useLiveQuery(() => db.novels.get(novelId), [novelId]);
  const allChapters =
    useLiveQuery(
      () => db.chapters.where('novelId').equals(novelId).sortBy('position'),
      [novelId]
    ) ?? [];
  const categories = useLiveQuery(() => db.categories.orderBy('sortOrder').toArray(), []) ?? [];
  const assignedCatRows =
    useLiveQuery(() => db.novelCategories.where('novelId').equals(novelId).toArray(), [novelId]) ?? [];
  const plugin = useLiveQuery(
    () => (novel?.pluginId && novel.pluginId !== 'local' ? db.plugins.get(novel.pluginId) : undefined),
    [novel?.pluginId]
  );

  const [summaryExpanded, setSummaryExpanded] = useState(false);
  const [refreshing, setRefreshing] = useState(false);
  const [blockedInfo, setBlockedInfo] = useState<{ url?: string; message?: string } | null>(null);

  // Chapter list controls
  const [sortAsc, setSortAsc] = useState(true);
  const [filterUnread, setFilterUnread] = useState(false);
  const [filterDownloaded, setFilterDownloaded] = useState(false);
  const [filterBookmarked, setFilterBookmarked] = useState(false);
  const [chapterSearch, setChapterSearch] = useState('');
  const [jumpInput, setJumpInput] = useState('');
  const [selectedChapterIds, setSelectedChapterIds] = useState<number[]>([]);
  const [lastSelectedIndex, setLastSelectedIndex] = useState<number | null>(null);

  // Modals & Menus
  const [downloadMenuOpen, setDownloadMenuOpen] = useState(false);
  const [customNextN, setCustomNextN] = useState('25');
  const [rangeStart, setRangeStart] = useState('1');
  const [rangeEnd, setRangeEnd] = useState('10');
  const [catModalOpen, setCatModalOpen] = useState(false);
  const [editModalOpen, setEditModalOpen] = useState(false);
  const [editTitle, setEditTitle] = useState('');
  const [editCover, setEditCover] = useState('');
  const [editSummary, setEditSummary] = useState('');

  // EPUB export state
  const [epubModalOpen, setEpubModalOpen] = useState(false);
  const [epubExporting, setEpubExporting] = useState(false);
  const [epubProgress, setEpubProgress] = useState({ current: 0, total: 0 });
  const epubAbortRef = useRef<AbortController | null>(null);

  const listParentRef = useRef<HTMLDivElement>(null);

  const assignedCatIds = useMemo(
    () => new Set(assignedCatRows.map((r) => r.categoryId)),
    [assignedCatRows]
  );

  const filteredChapters = useMemo(() => {
    const q = chapterSearch.trim().toLowerCase();
    const list = allChapters.filter((ch) => {
      if (filterUnread && ch.read) return false;
      if (filterDownloaded && !ch.downloaded) return false;
      if (filterBookmarked && !ch.bookmarked) return false;
      if (q) {
        const matchName = ch.name.toLowerCase().includes(q);
        const matchNum = ch.number !== null && String(ch.number).includes(q);
        if (!matchName && !matchNum) return false;
      }
      return true;
    });
    return sortAsc ? list : [...list].reverse();
  }, [allChapters, sortAsc, filterUnread, filterDownloaded, filterBookmarked, chapterSearch]);

  const chapterGaps = useMemo(() => findChapterGaps(filteredChapters), [filteredChapters]);

  const rowVirtualizer = useVirtualizer({
    count: filteredChapters.length,
    getScrollElement: () => listParentRef.current,
    estimateSize: (idx) => (chapterGaps.has(idx) ? 84 : 52),
    overscan: 12,
  });

  if (!novel) {
    return (
      <div className="mx-auto max-w-4xl py-16 text-center">
        <p className="text-sm text-slate-500">Novel not found.</p>
        <button
          type="button"
          onClick={() => navigate('/')}
          className="mt-4 h-9 rounded-lg bg-[var(--lumen-accent)] px-4 text-xs font-medium text-[var(--lumen-accent-fg)]"
        >
          Return to Library
        </button>
      </div>
    );
  }

  const displayTitle = novel.customTitle || novel.name;
  const displayCover = novel.customCover || novel.cover;
  const displaySummary = novel.customSummary ?? novel.summary ?? '';

  // Determine primary Read button target
  const lastReadChapter = novel.lastReadChapterId
    ? allChapters.find((c) => c.id === novel.lastReadChapterId)
    : undefined;
  const firstUnreadChapter = allChapters.find((c) => !c.read);
  const primaryChapter = lastReadChapter ?? firstUnreadChapter ?? allChapters[0];
  const primaryLabel = lastReadChapter
    ? `Continue chapter ${lastReadChapter.number ?? lastReadChapter.position + 1}`
    : firstUnreadChapter && allChapters.some((c) => c.read)
      ? `Continue chapter ${firstUnreadChapter.number ?? firstUnreadChapter.position + 1}`
      : 'Start reading';

  const handleToggleLibrary = async () => {
    const nextInLibrary = !novel.inLibrary;
    await db.novels.update(novelId, { inLibrary: nextInLibrary, addedAt: Date.now() });
    if (nextInLibrary) {
      const defCat = useAppStore.getState().settings.library.defaultCategoryId;
      if (defCat === 'ask') {
        setCatModalOpen(true);
      } else if (typeof defCat === 'number') {
        const exists = await db.novelCategories
          .where('[novelId+categoryId]')
          .equals([novelId, defCat])
          .first();
        if (!exists) await db.novelCategories.add({ novelId, categoryId: defCat });
      }
    }
    useAppStore.getState().addToast({
      message: nextInLibrary ? 'Added to library' : 'Removed from library',
      variant: 'info',
    });
  };

  const handleRefresh = async () => {
    if (novel.isLocal) return;
    setRefreshing(true);
    setBlockedInfo(null);
    try {
      const res = await fetchAndSyncNovel(novel.pluginId, novel.path, { forceRefresh: true });
      useAppStore.getState().addToast({
        message:
          res.newChaptersCount > 0
            ? `Found ${res.newChaptersCount} new chapter(s).`
            : 'Novel metadata and chapters are up to date.',
        variant: 'success',
      });
    } catch (err) {
      if (err instanceof PluginBlockedError) {
        setBlockedInfo({ url: err.url || plugin?.meta.site, message: err.message });
      } else {
        const msg = err instanceof Error ? err.message : 'Refresh failed';
        useAppStore.getState().logDiagnostic('error', `novel:${novel.pluginId}`, msg);
        useAppStore.getState().addToast({ message: msg, variant: 'error' });
      }
    } finally {
      setRefreshing(false);
    }
  };

  const handleOpenOriginal = async () => {
    if (novel.isLocal) return;
    const url = await pluginLoader.resolveUrl(novel.pluginId, novel.path, true);
    platform.openExternal(url);
  };

  const handleCopyLink = async () => {
    const url = novel.isLocal
      ? `local://${novel.path}`
      : await pluginLoader.resolveUrl(novel.pluginId, novel.path, true);
    const ok = await platform.copyText(url);
    useAppStore.getState().addToast({
      message: ok ? 'Copied novel link to clipboard.' : 'Unable to copy link.',
      variant: ok ? 'success' : 'warning',
    });
  };

  const toggleChapterSelection = (
    e: React.MouseEvent,
    chapterId: number,
    index: number
  ) => {
    if (e.shiftKey && lastSelectedIndex !== null) {
      const start = Math.min(lastSelectedIndex, index);
      const end = Math.max(lastSelectedIndex, index);
      const ids = filteredChapters.slice(start, end + 1).map((c) => c.id!).filter(Boolean);
      setSelectedChapterIds((prev) => Array.from(new Set([...prev, ...ids])));
    } else {
      setLastSelectedIndex(index);
      setSelectedChapterIds((prev) =>
        prev.includes(chapterId) ? prev.filter((id) => id !== chapterId) : [...prev, chapterId]
      );
    }
  };

  const handleMarkChaptersRead = async (ids: number[], read: boolean) => {
    const now = Date.now();
    await db.transaction('rw', db.chapters, async () => {
      for (const id of ids) {
        await db.chapters.update(id, {
          read,
          readAt: read ? now : undefined,
          progress: read ? 1 : 0,
        });
      }
    });
    setSelectedChapterIds([]);
  };

  const handleMarkPreviousRead = async (target: Chapter) => {
    const now = Date.now();
    const prevIds = allChapters
      .filter((c) => c.position <= target.position)
      .map((c) => c.id!)
      .filter(Boolean);
    await db.transaction('rw', db.chapters, async () => {
      for (const id of prevIds) {
        await db.chapters.update(id, { read: true, readAt: now, progress: 1 });
      }
    });
    useAppStore.getState().addToast({
      message: `Marked ${prevIds.length} chapter(s) as read.`,
      variant: 'success',
    });
  };

  const queueNextUnread = async (count: number) => {
    const unreadUndownloaded = allChapters
      .filter((c) => !c.read && !c.downloaded)
      .slice(0, count)
      .map((c) => c.id!)
      .filter(Boolean);
    const added = await downloadManager.enqueue(novelId, unreadUndownloaded);
    setDownloadMenuOpen(false);
    useAppStore.getState().addToast({
      message: added > 0 ? `Queued ${added} chapter(s) for download.` : 'No chapters to queue.',
      variant: 'info',
    });
  };

  const queueRange = async () => {
    const s = Math.max(1, Number(rangeStart) || 1);
    const e = Math.max(s, Number(rangeEnd) || s);
    const ids = allChapters
      .filter((c) => {
        const n = c.number ?? c.position + 1;
        return n >= s && n <= e && !c.downloaded;
      })
      .map((c) => c.id!)
      .filter(Boolean);
    const added = await downloadManager.enqueue(novelId, ids);
    setDownloadMenuOpen(false);
    useAppStore.getState().addToast({
      message: added > 0 ? `Queued ${added} chapter(s) in range ${s} to ${e}.` : 'No undownloaded chapters in range.',
      variant: 'info',
    });
  };

  const handleJumpToChapter = () => {
    const num = Number(jumpInput);
    if (!Number.isFinite(num)) return;
    const idx = filteredChapters.findIndex(
      (c) => c.number === num || c.position + 1 === num
    );
    if (idx >= 0) {
      rowVirtualizer.scrollToIndex(idx, { align: 'center' });
    } else {
      useAppStore.getState().addToast({ message: `Chapter ${num} not in current list.`, variant: 'info' });
    }
  };

  const handleExportEpub = async (scope: 'downloaded' | 'selected') => {
    const targets =
      scope === 'selected' && selectedChapterIds.length > 0
        ? allChapters.filter((c) => c.id !== undefined && selectedChapterIds.includes(c.id))
        : allChapters.filter((c) => c.downloaded);

    if (targets.length === 0) {
      useAppStore.getState().addToast({
        message: 'Download chapters first before exporting to EPUB.',
        variant: 'warning',
      });
      return;
    }

    const ctrl = new AbortController();
    epubAbortRef.current = ctrl;
    setEpubExporting(true);
    setEpubProgress({ current: 0, total: targets.length });
    try {
      await exportNovelToEpub(
        novel,
        targets,
        (current, total) => setEpubProgress({ current, total }),
        ctrl.signal
      );
      useAppStore.getState().addToast({
        message: `Exported "${displayTitle}.epub" (${targets.length} chapters).`,
        variant: 'success',
      });
      setEpubModalOpen(false);
    } catch (err) {
      useAppStore.getState().addToast({
        message: err instanceof Error ? err.message : 'EPUB export failed',
        variant: 'error',
      });
    } finally {
      setEpubExporting(false);
    }
  };

  const downloadedCount = allChapters.filter((c) => c.downloaded).length;
  const unreadCount = allChapters.filter((c) => !c.read).length;
  const readCount = allChapters.length - unreadCount;
  const completionPct =
    allChapters.length > 0 ? Math.round((readCount / allChapters.length) * 100) : 0;

  const handleJumpToCurrent = () => {
    if (!primaryChapter?.id) return;
    const idx = filteredChapters.findIndex((c) => c.id === primaryChapter.id);
    if (idx >= 0) {
      rowVirtualizer.scrollToIndex(idx, { align: 'center' });
    } else {
      useAppStore.getState().addToast({
        message: 'Current chapter is hidden by your active filters.',
        variant: 'info',
      });
    }
  };

  return (
    <div className="mx-auto max-w-[1280px] space-y-6">
      <div className="flex items-center justify-between gap-3">
        <button
          type="button"
          onClick={() => navigate(lastCollectionRoute || '/')}
          className="inline-flex h-9 items-center gap-1.5 rounded-lg border border-slate-200 bg-white px-3 text-xs font-medium text-slate-700 hover:bg-slate-50 hover:text-slate-950 dark:border-slate-800 dark:bg-[#161b22] dark:text-slate-200 dark:hover:bg-slate-800 dark:hover:text-white"
        >
          <ArrowLeft className="h-3.5 w-3.5" aria-hidden="true" />
          Back
        </button>
        <div className="flex flex-wrap items-center gap-2">
          {!novel.isLocal && (
            <>
              <button
                type="button"
                onClick={() => void handleRefresh()}
                disabled={refreshing}
                className="inline-flex h-9 items-center gap-1.5 rounded-lg border border-slate-200 bg-white px-3 text-xs font-medium text-slate-700 hover:bg-slate-50 dark:border-slate-800 dark:bg-[#161b22] dark:text-slate-200 dark:hover:bg-slate-800 dark:hover:text-white"
              >
                <RefreshCw className={`h-3.5 w-3.5 ${refreshing ? 'animate-spin' : ''}`} />
                Refresh
              </button>
              <button
                type="button"
                onClick={() => void handleOpenOriginal()}
                className="inline-flex h-9 items-center gap-1.5 rounded-lg border border-slate-200 bg-white px-3 text-xs font-medium text-slate-700 hover:bg-slate-50 dark:border-slate-800 dark:bg-[#161b22] dark:text-slate-200 dark:hover:bg-slate-800 dark:hover:text-white"
              >
                <ExternalLink className="h-3.5 w-3.5" />
                Original
              </button>
            </>
          )}
          <button
            type="button"
            onClick={() => void handleCopyLink()}
            className="inline-flex h-9 items-center gap-1.5 rounded-lg border border-slate-200 bg-white px-3 text-xs font-medium text-slate-700 hover:bg-slate-50 dark:border-slate-800 dark:bg-[#161b22] dark:text-slate-200 dark:hover:bg-slate-800 dark:hover:text-white"
          >
            <Copy className="h-3.5 w-3.5" />
            Copy link
          </button>
          <button
            type="button"
            onClick={() => {
              setEditTitle(novel.customTitle ?? novel.name);
              setEditCover(novel.customCover ?? novel.cover ?? '');
              setEditSummary(novel.customSummary ?? novel.summary ?? '');
              setEditModalOpen(true);
            }}
            className="inline-flex h-9 items-center gap-1.5 rounded-lg border border-slate-200 bg-white px-3 text-xs font-medium text-slate-700 hover:bg-slate-50 dark:border-slate-800 dark:bg-[#161b22] dark:text-slate-200 dark:hover:bg-slate-800 dark:hover:text-white"
          >
            <Edit3 className="h-3.5 w-3.5" />
            Edit details
          </button>
          <button
            type="button"
            onClick={() => setEpubModalOpen(true)}
            className="inline-flex h-9 items-center gap-1.5 rounded-lg border border-slate-200 bg-white px-3 text-xs font-medium text-slate-700 hover:bg-slate-50 dark:border-slate-800 dark:bg-[#161b22] dark:text-slate-200 dark:hover:bg-slate-800 dark:hover:text-white"
          >
            <FileDown className="h-3.5 w-3.5" />
            Export EPUB
          </button>
        </div>
      </div>

      {blockedInfo && (
        <BlockedSourceBanner
          pluginId={novel.pluginId}
          targetUrl={blockedInfo.url}
          message={blockedInfo.message}
          onRetry={() => void handleRefresh()}
        />
      )}

      {/* Novel Metadata Hero */}
      <section className="grid gap-6 rounded-xl border border-slate-200 bg-white p-6 dark:border-slate-800 dark:bg-[#161b22] md:grid-cols-[200px_1fr]">
        <div className="mx-auto w-[180px] md:w-full">
          <NovelCover src={displayCover} title={displayTitle} pluginId={novel.pluginId} />
        </div>

        <div className="flex min-w-0 flex-col justify-between gap-4">
          <div className="space-y-3">
            <h1 className="text-2xl font-bold tracking-tight text-slate-950 [text-wrap:balance] dark:text-white">
              {displayTitle}
            </h1>

            {/* Clean Unboxed Metadata */}
            <div className="flex flex-wrap items-center gap-x-2.5 gap-y-1 text-sm text-slate-600 dark:text-slate-400">
              <span>{novel.author || 'Unknown author'}</span>
              {novel.artist && (
                <>
                  <span aria-hidden="true">·</span>
                  <span>Art by {novel.artist}</span>
                </>
              )}
              <span aria-hidden="true">·</span>
              <span className="font-medium text-slate-800 dark:text-slate-200">{novel.status}</span>
              {typeof novel.rating === 'number' && (
                <>
                  <span aria-hidden="true">·</span>
                  <span className="tabular-nums">Rating {novel.rating.toFixed(1)}</span>
                </>
              )}
              <span aria-hidden="true">·</span>
              <span>{novel.isLocal ? 'Local EPUB' : plugin?.meta.name || novel.pluginId}</span>
            </div>

            {novel.genres.length > 0 && (
              <div className="text-xs text-slate-500 dark:text-slate-400">
                {novel.genres.join(' · ')}
              </div>
            )}

            {displaySummary && (
              <div>
                <p
                  className={`text-sm leading-relaxed text-slate-700 dark:text-slate-300 ${
                    summaryExpanded ? '' : 'line-clamp-3'
                  }`}
                >
                  {displaySummary}
                </p>
                {displaySummary.length > 180 && (
                  <button
                    type="button"
                    onClick={() => setSummaryExpanded((v) => !v)}
                    className="mt-1 text-xs font-medium text-[var(--lumen-accent)] hover:underline"
                  >
                    {summaryExpanded ? 'Show less' : 'Read full summary'}
                  </button>
                )}
              </div>
            )}

            {allChapters.length > 0 && (
              <div className="max-w-md space-y-1.5 pt-1">
                <div className="flex items-center justify-between text-xs text-slate-600 tabular-nums dark:text-slate-400">
                  <span>
                    Progress: <strong className="font-semibold text-slate-900 dark:text-slate-200">{readCount}</strong> of {allChapters.length} chapters read
                  </span>
                  <span className="font-mono">{completionPct}%</span>
                </div>
                <div className="h-1.5 w-full overflow-hidden rounded-full bg-slate-100 dark:bg-slate-800">
                  <div
                    className="h-full rounded-full bg-[var(--lumen-accent)] transition-[width] duration-200"
                    style={{ width: `${completionPct}%` }}
                  />
                </div>
              </div>
            )}
          </div>

          <div className="flex flex-wrap items-center gap-2.5 pt-2">
            {primaryChapter && (
              <button
                type="button"
                onClick={() => navigate(`/read/${novelId}/${primaryChapter.id}`)}
                className="inline-flex h-10 items-center gap-2 rounded-lg bg-[var(--lumen-accent)] px-5 text-sm font-semibold text-[var(--lumen-accent-fg)] hover:opacity-90"
              >
                <Play className="h-4 w-4 fill-current" aria-hidden="true" />
                {primaryLabel}
              </button>
            )}

            <button
              type="button"
              onClick={() => void handleToggleLibrary()}
              aria-pressed={novel.inLibrary}
              className={`inline-flex h-10 items-center gap-2 rounded-lg border px-4 text-xs font-semibold ${
                novel.inLibrary
                  ? 'border-[var(--lumen-accent)] bg-[var(--lumen-accent-soft)] text-[var(--lumen-accent)]'
                  : 'border-slate-200 bg-white text-slate-700 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-200'
              }`}
            >
              <Heart className={`h-4 w-4 ${novel.inLibrary ? 'fill-current' : ''}`} aria-hidden="true" />
              {novel.inLibrary ? 'In library' : 'Add to library'}
            </button>

            <button
              type="button"
              onClick={() => setCatModalOpen(true)}
              className="inline-flex h-10 items-center gap-2 rounded-lg border border-slate-200 bg-white px-3.5 text-xs font-medium text-slate-700 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-200"
            >
              <Folder className="h-4 w-4" aria-hidden="true" />
              Categories ({assignedCatIds.size})
            </button>

            {!novel.isLocal && (
              <button
                type="button"
                onClick={() => setDownloadMenuOpen(true)}
                className="inline-flex h-10 items-center gap-2 rounded-lg border border-slate-200 bg-white px-3.5 text-xs font-medium text-slate-700 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-200"
              >
                <Download className="h-4 w-4" aria-hidden="true" />
                Download
              </button>
            )}
          </div>
        </div>
      </section>

      {/* Chapter List Toolbar */}
      <section className="space-y-3 rounded-xl border border-slate-200 bg-white p-5 dark:border-slate-800 dark:bg-[#161b22]">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div>
            <h2 className="text-base font-semibold text-slate-950 dark:text-white">
              Chapters
            </h2>
            <p className="text-xs text-slate-500 tabular-nums dark:text-slate-400">
              {allChapters.length} total · {unreadCount} unread · {downloadedCount} offline
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <div className="relative">
              <Search className="pointer-events-none absolute top-1/2 left-2.5 h-3.5 w-3.5 -translate-y-1/2 text-slate-400" />
              <input
                type="search"
                value={chapterSearch}
                onChange={(e) => setChapterSearch(e.target.value)}
                placeholder="Search chapter..."
                aria-label="Search chapters by name or number"
                className="h-9 w-44 rounded-lg border border-slate-200 bg-transparent pr-2.5 pl-8 text-xs dark:border-slate-700"
              />
            </div>

            <div className="flex items-center gap-1">
              <input
                type="number"
                value={jumpInput}
                onChange={(e) => setJumpInput(e.target.value)}
                onKeyDown={(e) => {
                  if (e.key === 'Enter') handleJumpToChapter();
                }}
                placeholder="Ch #"
                aria-label="Jump to chapter number"
                className="h-9 w-20 rounded-lg border border-slate-200 bg-transparent px-2.5 text-xs tabular-nums dark:border-slate-700"
              />
              <button
                type="button"
                onClick={handleJumpToChapter}
                className="h-9 rounded-lg border border-slate-200 px-2.5 text-xs font-medium hover:bg-slate-50 dark:border-slate-700 dark:hover:bg-slate-800"
              >
                Jump
              </button>
              {primaryChapter && (
                <button
                  type="button"
                  onClick={handleJumpToCurrent}
                  title="Scroll to your current chapter"
                  className="h-9 rounded-lg border border-slate-200 px-2.5 text-xs font-medium text-[var(--lumen-accent)] hover:bg-[var(--lumen-accent-soft)] dark:border-slate-700"
                >
                  Current
                </button>
              )}
            </div>

            <div className="flex items-center gap-1 rounded-lg bg-slate-100 p-1 dark:bg-slate-900">
              {[
                { label: 'Unread', active: filterUnread, toggle: () => setFilterUnread((v) => !v) },
                { label: 'Downloaded', active: filterDownloaded, toggle: () => setFilterDownloaded((v) => !v) },
                { label: 'Bookmarked', active: filterBookmarked, toggle: () => setFilterBookmarked((v) => !v) },
              ].map((f) => (
                <button
                  key={f.label}
                  type="button"
                  aria-pressed={f.active}
                  onClick={f.toggle}
                  className={`h-7 rounded-md px-2.5 text-xs font-medium ${
                    f.active
                      ? 'bg-white text-slate-950 shadow-xs dark:bg-slate-800 dark:text-white'
                      : 'text-slate-600 dark:text-slate-400'
                  }`}
                >
                  {f.label}
                </button>
              ))}
            </div>

            <button
              type="button"
              onClick={() => setSortAsc((v) => !v)}
              aria-label={sortAsc ? 'Sort chapters newest first' : 'Sort chapters oldest first'}
              className="inline-flex h-9 items-center gap-1 rounded-lg border border-slate-200 px-2.5 text-xs font-medium dark:border-slate-700"
            >
              {sortAsc ? <ArrowUp className="h-3.5 w-3.5" /> : <ArrowDown className="h-3.5 w-3.5" />}
              {sortAsc ? 'Asc' : 'Desc'}
            </button>
          </div>
        </div>

        {/* Selected Chapters Batch Bar */}
        {selectedChapterIds.length > 0 && (
          <div className="flex flex-wrap items-center justify-between gap-3 rounded-lg border border-[var(--lumen-accent)] bg-[var(--lumen-accent-soft)] px-3.5 py-2 text-xs">
            <span className="font-semibold tabular-nums">{selectedChapterIds.length} chapters selected</span>
            <div className="flex flex-wrap items-center gap-2">
              <button
                type="button"
                onClick={() => void handleMarkChaptersRead(selectedChapterIds, true)}
                className="h-7 rounded bg-white px-2.5 font-medium text-slate-900 dark:bg-slate-900 dark:text-slate-100"
              >
                Mark read
              </button>
              <button
                type="button"
                onClick={() => void handleMarkChaptersRead(selectedChapterIds, false)}
                className="h-7 rounded bg-white px-2.5 font-medium text-slate-900 dark:bg-slate-900 dark:text-slate-100"
              >
                Mark unread
              </button>
              {!novel.isLocal && (
                <button
                  type="button"
                  onClick={async () => {
                    await downloadManager.enqueue(novelId, selectedChapterIds);
                    setSelectedChapterIds([]);
                  }}
                  className="h-7 rounded bg-white px-2.5 font-medium text-slate-900 dark:bg-slate-900 dark:text-slate-100"
                >
                  Download
                </button>
              )}
              <button
                type="button"
                onClick={async () => {
                  for (const id of selectedChapterIds) {
                    await downloadManager.deleteChapterDownload(id);
                  }
                  setSelectedChapterIds([]);
                }}
                className="h-7 rounded bg-rose-600 px-2.5 font-medium text-white"
              >
                Delete downloads
              </button>
              <button
                type="button"
                onClick={() => setSelectedChapterIds([])}
                className="underline"
              >
                Clear
              </button>
            </div>
          </div>
        )}

        {/* Virtualized Chapter List */}
        {filteredChapters.length === 0 ? (
          <div className="py-12 text-center text-sm text-slate-500">
            No chapters match the current filters.
          </div>
        ) : (
          <div
            ref={listParentRef}
            className="h-[clamp(420px,56vh,680px)] overflow-y-auto rounded-lg border border-slate-200 dark:border-slate-800"
          >
            <div
              style={{ height: `${rowVirtualizer.getTotalSize()}px`, position: 'relative', width: '100%' }}
            >
              {rowVirtualizer.getVirtualItems().map((vRow) => {
                const ch = filteredChapters[vRow.index];
                const gap = chapterGaps.get(vRow.index);
                const selected = ch.id !== undefined && selectedChapterIds.includes(ch.id);

                return (
                  <div
                    key={ch.id}
                    style={{
                      position: 'absolute',
                      top: 0,
                      left: 0,
                      width: '100%',
                      transform: `translateY(${vRow.start}px)`,
                    }}
                  >
                    <div
                      className={`flex h-[52px] items-center justify-between gap-3 border-b border-slate-100 px-3 text-sm transition-colors hover:bg-slate-50 dark:border-slate-800/70 dark:hover:bg-slate-800/40 ${
                        selected ? 'bg-[var(--lumen-accent-soft)]' : ''
                      }`}
                    >
                      <div className="flex min-w-0 flex-1 items-center gap-3">
                        <input
                          type="checkbox"
                          checked={selected}
                          onChange={() => {}}
                          onClick={(e) => toggleChapterSelection(e, ch.id!, vRow.index)}
                          aria-label={`Select ${ch.name}`}
                          className="h-4 w-4 shrink-0 accent-[var(--lumen-accent)]"
                        />
                        <button
                          type="button"
                          onClick={() => navigate(`/read/${novelId}/${ch.id}`)}
                          className="min-w-0 flex-1 text-left"
                        >
                          <div
                            className={`truncate font-medium ${
                              ch.read
                                ? 'text-slate-400 dark:text-slate-500'
                                : 'text-slate-900 dark:text-slate-100'
                            }`}
                          >
                            {ch.name}
                          </div>
                          <div className="flex items-center gap-2 text-[11px] text-slate-500 tabular-nums">
                            {ch.releaseTime && <span>{ch.releaseTime}</span>}
                            {ch.progress > 0 && !ch.read && (
                              <span>· {Math.round(ch.progress * 100)}% read</span>
                            )}
                            {ch.downloaded && (
                              <span className="text-emerald-700 dark:text-emerald-400">· Offline</span>
                            )}
                          </div>
                        </button>
                      </div>

                      <div className="flex shrink-0 items-center gap-1">
                        <button
                          type="button"
                          onClick={() => void db.chapters.update(ch.id!, { bookmarked: !ch.bookmarked })}
                          title={ch.bookmarked ? 'Remove bookmark' : 'Bookmark chapter'}
                          aria-label={ch.bookmarked ? `Remove bookmark on ${ch.name}` : `Bookmark ${ch.name}`}
                          className={`flex h-8 w-8 items-center justify-center rounded-md hover:bg-slate-200/70 dark:hover:bg-slate-800 ${
                            ch.bookmarked ? 'text-amber-500' : 'text-slate-400'
                          }`}
                        >
                          <Bookmark className={`h-3.5 w-3.5 ${ch.bookmarked ? 'fill-current' : ''}`} />
                        </button>

                        <button
                          type="button"
                          onClick={() =>
                            void db.chapters.update(ch.id!, {
                              read: !ch.read,
                              readAt: !ch.read ? Date.now() : undefined,
                              progress: !ch.read ? 1 : 0,
                            })
                          }
                          title={ch.read ? 'Mark as unread' : 'Mark as read'}
                          aria-label={ch.read ? `Mark ${ch.name} unread` : `Mark ${ch.name} read`}
                          className="flex h-8 w-8 items-center justify-center rounded-md text-slate-400 hover:bg-slate-200/70 hover:text-slate-900 dark:hover:bg-slate-800 dark:hover:text-white"
                        >
                          <Check className={`h-3.5 w-3.5 ${ch.read ? 'text-[var(--lumen-accent)]' : ''}`} />
                        </button>

                        <button
                          type="button"
                          onClick={() => void handleMarkPreviousRead(ch)}
                          title="Mark this and all previous chapters read"
                          aria-label={`Mark all previous chapters up to ${ch.name} as read`}
                          className="flex h-8 w-8 items-center justify-center rounded-md text-slate-400 hover:bg-slate-200/70 hover:text-slate-900 dark:hover:bg-slate-800 dark:hover:text-white"
                        >
                          <CheckCheck className="h-3.5 w-3.5" />
                        </button>

                        {!novel.isLocal && (
                          ch.downloaded ? (
                            <button
                              type="button"
                              onClick={() => void downloadManager.deleteChapterDownload(ch.id!)}
                              title="Remove offline download"
                              aria-label={`Delete downloaded ${ch.name}`}
                              className="flex h-8 w-8 items-center justify-center rounded-md text-emerald-700 hover:bg-rose-50 hover:text-rose-600 dark:text-emerald-400 dark:hover:bg-rose-950/40 dark:hover:text-rose-300"
                            >
                              <Trash2 className="h-3.5 w-3.5" />
                            </button>
                          ) : (
                            <button
                              type="button"
                              onClick={() => void downloadManager.enqueue(novelId, [ch.id!])}
                              title="Download chapter for offline reading"
                              aria-label={`Download ${ch.name}`}
                              className="flex h-8 w-8 items-center justify-center rounded-md text-slate-400 hover:bg-slate-200/70 hover:text-slate-900 dark:hover:bg-slate-800 dark:hover:text-white"
                            >
                              <Download className="h-3.5 w-3.5" />
                            </button>
                          )
                        )}
                      </div>
                    </div>

                    {/* Missing Chapter Gap Marker */}
                    {gap && (
                      <div className="flex h-8 items-center gap-2 border-b border-amber-200/70 bg-amber-50/70 px-4 text-xs text-amber-800 dark:border-amber-900/50 dark:bg-amber-950/30 dark:text-amber-300">
                        <AlertCircle className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
                        <span className="tabular-nums">
                          Missing {gap.missingCount === 1
                            ? `chapter ${gap.missingStart}`
                            : `${gap.missingCount} chapters (${gap.missingStart} to ${gap.missingEnd})`}
                        </span>
                      </div>
                    )}
                  </div>
                );
              })}
            </div>
          </div>
        )}
      </section>

      {/* Download Menu Modal */}
      <Modal
        open={downloadMenuOpen}
        onClose={() => setDownloadMenuOpen(false)}
        title="Download Chapters"
        description="Chapters and their images are saved locally for full offline reading."
      >
        <div className="space-y-4">
          <div className="grid grid-cols-2 gap-2">
            <button
              type="button"
              onClick={() => void queueNextUnread(1)}
              className="h-9 rounded-lg border border-slate-200 text-xs font-medium hover:bg-slate-50 dark:border-slate-700 dark:hover:bg-slate-800"
            >
              Next 1 unread
            </button>
            <button
              type="button"
              onClick={() => void queueNextUnread(5)}
              className="h-9 rounded-lg border border-slate-200 text-xs font-medium hover:bg-slate-50 dark:border-slate-700 dark:hover:bg-slate-800"
            >
              Next 5 unread
            </button>
            <button
              type="button"
              onClick={() => void queueNextUnread(10)}
              className="h-9 rounded-lg border border-slate-200 text-xs font-medium hover:bg-slate-50 dark:border-slate-700 dark:hover:bg-slate-800"
            >
              Next 10 unread
            </button>
            <button
              type="button"
              onClick={() => void queueNextUnread(allChapters.length)}
              className="h-9 rounded-lg border border-slate-200 text-xs font-medium hover:bg-slate-50 dark:border-slate-700 dark:hover:bg-slate-800"
            >
              All unread ({unreadCount})
            </button>
          </div>

          <button
            type="button"
            onClick={async () => {
              const ids = allChapters.filter((c) => !c.downloaded).map((c) => c.id!);
              await downloadManager.enqueue(novelId, ids);
              setDownloadMenuOpen(false);
            }}
            className="h-9 w-full rounded-lg bg-[var(--lumen-accent)] text-xs font-medium text-[var(--lumen-accent-fg)]"
          >
            Download all chapters ({allChapters.length - downloadedCount} remaining)
          </button>

          <div className="flex items-end gap-2 border-t border-slate-200 pt-3 dark:border-slate-800">
            <label className="flex-1 text-xs">
              <span className="font-medium">Next N unread</span>
              <input
                type="number"
                min={1}
                value={customNextN}
                onChange={(e) => setCustomNextN(e.target.value)}
                className="mt-1 h-9 w-full rounded-lg border border-slate-300 bg-transparent px-3 text-xs dark:border-slate-700"
              />
            </label>
            <button
              type="button"
              onClick={() => void queueNextUnread(Math.max(1, Number(customNextN) || 1))}
              className="h-9 rounded-lg border border-slate-200 px-3.5 text-xs font-medium dark:border-slate-700"
            >
              Queue
            </button>
          </div>

          <div className="flex items-end gap-2 border-t border-slate-200 pt-3 dark:border-slate-800">
            <label className="flex-1 text-xs">
              <span className="font-medium">From ch.</span>
              <input
                type="number"
                min={1}
                value={rangeStart}
                onChange={(e) => setRangeStart(e.target.value)}
                className="mt-1 h-9 w-full rounded-lg border border-slate-300 bg-transparent px-3 text-xs dark:border-slate-700"
              />
            </label>
            <label className="flex-1 text-xs">
              <span className="font-medium">To ch.</span>
              <input
                type="number"
                min={1}
                value={rangeEnd}
                onChange={(e) => setRangeEnd(e.target.value)}
                className="mt-1 h-9 w-full rounded-lg border border-slate-300 bg-transparent px-3 text-xs dark:border-slate-700"
              />
            </label>
            <button
              type="button"
              onClick={() => void queueRange()}
              className="h-9 rounded-lg border border-slate-200 px-3.5 text-xs font-medium dark:border-slate-700"
            >
              Queue range
            </button>
          </div>
        </div>
      </Modal>

      {/* Categories Modal */}
      <Modal
        open={catModalOpen}
        onClose={() => setCatModalOpen(false)}
        title="Assign Categories"
      >
        <div className="space-y-2">
          {categories.map((cat) => {
            const checked = assignedCatIds.has(cat.id!);
            return (
              <label key={cat.id} className="flex items-center gap-2.5 py-1.5 text-sm">
                <input
                  type="checkbox"
                  checked={checked}
                  onChange={async (e) => {
                    if (e.target.checked) {
                      await db.novelCategories.add({ novelId, categoryId: cat.id! });
                    } else {
                      await db.novelCategories
                        .where('[novelId+categoryId]')
                        .equals([novelId, cat.id!])
                        .delete();
                    }
                  }}
                  className="h-4 w-4 accent-[var(--lumen-accent)]"
                />
                <span>{cat.name}</span>
              </label>
            );
          })}
        </div>
      </Modal>

      {/* Local Metadata Edit Modal */}
      <Modal
        open={editModalOpen}
        onClose={() => setEditModalOpen(false)}
        title="Edit Local Novel Details"
        description="Overrides apply only inside your Lumen library and persist across refreshes."
        footer={
          <>
            <button
              type="button"
              onClick={() => setEditModalOpen(false)}
              className="h-9 rounded-lg border border-slate-200 px-3.5 text-xs font-medium dark:border-slate-700"
            >
              Cancel
            </button>
            <button
              type="button"
              onClick={async () => {
                await db.novels.update(novelId, {
                  customTitle: editTitle.trim() && editTitle.trim() !== novel.name ? editTitle.trim() : undefined,
                  customCover: editCover.trim() && editCover.trim() !== novel.cover ? editCover.trim() : undefined,
                  customSummary: editSummary.trim() !== (novel.summary || '') ? editSummary.trim() : undefined,
                });
                setEditModalOpen(false);
                useAppStore.getState().addToast({ message: 'Saved local overrides.', variant: 'success' });
              }}
              className="h-9 rounded-lg bg-[var(--lumen-accent)] px-4 text-xs font-medium text-[var(--lumen-accent-fg)]"
            >
              Save changes
            </button>
          </>
        }
      >
        <div className="space-y-3 text-xs">
          <label className="block">
            <span className="font-medium">Custom title</span>
            <input
              type="text"
              value={editTitle}
              onChange={(e) => setEditTitle(e.target.value)}
              className="mt-1 h-9 w-full rounded-lg border border-slate-300 bg-transparent px-3 text-sm dark:border-slate-700"
            />
          </label>
          <label className="block">
            <span className="font-medium">Custom cover URL</span>
            <input
              type="url"
              value={editCover}
              onChange={(e) => setEditCover(e.target.value)}
              className="mt-1 h-9 w-full rounded-lg border border-slate-300 bg-transparent px-3 text-sm dark:border-slate-700"
            />
          </label>
          <label className="block">
            <span className="font-medium">Custom summary</span>
            <textarea
              rows={4}
              value={editSummary}
              onChange={(e) => setEditSummary(e.target.value)}
              className="mt-1 w-full rounded-lg border border-slate-300 bg-transparent p-3 text-sm dark:border-slate-700"
            />
          </label>
        </div>
      </Modal>

      {/* EPUB 3 Export Modal */}
      <Modal
        open={epubModalOpen}
        onClose={() => {
          epubAbortRef.current?.abort();
          setEpubModalOpen(false);
        }}
        title="Export EPUB 3"
        description="Bundle offline chapters, table of contents, cover, and embedded images into a standard .epub file."
      >
        <div className="space-y-4 text-sm">
          <div className="flex items-center justify-between text-xs text-slate-600 dark:text-slate-400">
            <span>Downloaded chapters available:</span>
            <span className="font-mono font-semibold tabular-nums">{downloadedCount}</span>
          </div>

          {epubExporting && (
            <div className="space-y-2">
              <div className="flex justify-between text-xs tabular-nums">
                <span>Building EPUB...</span>
                <span>
                  {epubProgress.current} / {epubProgress.total}
                </span>
              </div>
              <div className="h-2 overflow-hidden rounded-full bg-slate-200 dark:bg-slate-800">
                <div
                  className="h-full bg-[var(--lumen-accent)] transition-all"
                  style={{
                    width: `${
                      epubProgress.total > 0 ? (epubProgress.current / epubProgress.total) * 100 : 0
                    }%`,
                  }}
                />
              </div>
              <button
                type="button"
                onClick={() => epubAbortRef.current?.abort()}
                className="h-8 rounded-lg border border-rose-300 px-3 text-xs font-medium text-rose-700 dark:border-rose-800 dark:text-rose-300"
              >
                Cancel export
              </button>
            </div>
          )}

          {!epubExporting && (
            <div className="flex flex-wrap gap-2">
              <button
                type="button"
                disabled={downloadedCount === 0}
                onClick={() => void handleExportEpub('downloaded')}
                className="inline-flex h-9 items-center gap-1.5 rounded-lg bg-[var(--lumen-accent)] px-4 text-xs font-medium text-[var(--lumen-accent-fg)] disabled:opacity-50"
              >
                <BookOpen className="h-3.5 w-3.5" />
                Export all downloaded ({downloadedCount})
              </button>
              {selectedChapterIds.length > 0 && (
                <button
                  type="button"
                  onClick={() => void handleExportEpub('selected')}
                  className="inline-flex h-9 items-center gap-1.5 rounded-lg border border-slate-200 px-4 text-xs font-medium dark:border-slate-700"
                >
                  Export selected ({selectedChapterIds.length})
                </button>
              )}
            </div>
          )}
        </div>
      </Modal>
    </div>
  );
}
