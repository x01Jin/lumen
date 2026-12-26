import React, { useMemo, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { useLiveQuery } from 'dexie-react-hooks';
import {
  ArrowDown,
  ArrowUp,
  Check,
  CheckSquare,
  Download,
  FolderPlus,
  Grid2x2,
  LayoutGrid,
  List,
  Play,
  Plus,
  RefreshCw,
  Search,
  SlidersHorizontal,
  Square,
  Trash2,
  Upload,
} from 'lucide-react';
import { db } from '../../db';
import { useAppStore } from '../../app/store';
import { NovelCover } from '../../components/NovelCover';
import { Modal } from '../../components/Modal';
import { updateLibraryNovels } from '../novel/service';
import { downloadManager } from '../downloads/manager';
import { importEpubFile } from '../epub/service';
import { platform } from '../../platform';
import type { LibraryDisplayMode, LibrarySortField, Novel } from '../../types';

interface LibraryNovelSummary {
  novel: Novel;
  totalChapters: number;
  readCount: number;
  unreadCount: number;
  downloadedCount: number;
  sourceName: string;
  categoryIds: number[];
  continueChapterId?: number;
  continueChapterName?: string;
}

export function LibraryPage() {
  const navigate = useNavigate();
  const settings = useAppStore((s) => s.settings);
  const updateSettings = useAppStore((s) => s.updateSettings);
  const updateProgress = useAppStore((s) => s.updateProgress);

  const [search, setSearch] = useState('');
  const [filterDownloaded, setFilterDownloaded] = useState(false);
  const [filterUnread, setFilterUnread] = useState(false);
  const [filterStarted, setFilterStarted] = useState(false);
  const [filterCompleted, setFilterCompleted] = useState(false);
  const [showDisplayPopover, setShowDisplayPopover] = useState(false);
  const [selectedIds, setSelectedIds] = useState<number[]>([]);
  const [lastSelectedIdx, setLastSelectedIdx] = useState<number | null>(null);
  const [dragOver, setDragOver] = useState(false);

  // Modals
  const [catManagerOpen, setCatManagerOpen] = useState(false);
  const [newCatName, setNewCatName] = useState('');
  const [renameMap, setRenameMap] = useState<Record<number, string>>({});
  const [batchCatModalOpen, setBatchCatModalOpen] = useState(false);
  const [batchSelectedCats, setBatchSelectedCats] = useState<number[]>([]);

  const categories =
    useLiveQuery(() => db.categories.orderBy('sortOrder').toArray(), []) ?? [];
  const novels =
    useLiveQuery(() => db.novels.filter((n) => n.inLibrary).toArray(), []) ?? [];
  const chapters = useLiveQuery(() => db.chapters.toArray(), []) ?? [];
  const novelCategories = useLiveQuery(() => db.novelCategories.toArray(), []) ?? [];
  const plugins = useLiveQuery(() => db.plugins.toArray(), []) ?? [];

  const activeCategoryId = settings.library.lastCategoryId;

  const summaries = useMemo<LibraryNovelSummary[]>(() => {
    const pluginNames = new Map<string, string>();
    for (const p of plugins) pluginNames.set(p.id, p.meta.name);
    pluginNames.set('local', 'Local EPUB');

    const chaptersByNovel = new Map<number, typeof chapters>();
    for (const ch of chapters) {
      const arr = chaptersByNovel.get(ch.novelId);
      if (arr) arr.push(ch);
      else chaptersByNovel.set(ch.novelId, [ch]);
    }

    const catsByNovel = new Map<number, number[]>();
    for (const nc of novelCategories) {
      const arr = catsByNovel.get(nc.novelId);
      if (arr) arr.push(nc.categoryId);
      else catsByNovel.set(nc.novelId, [nc.categoryId]);
    }

    return novels.map((novel) => {
      const chs = (chaptersByNovel.get(novel.id!) ?? []).sort((a, b) => a.position - b.position);
      const unreadCount = chs.filter((c) => !c.read).length;
      const readCount = chs.length - unreadCount;
      const downloadedCount = chs.filter((c) => c.downloaded).length;
      const firstUnread = chs.find((c) => !c.read);
      const lastReadCh = novel.lastReadChapterId
        ? chs.find((c) => c.id === novel.lastReadChapterId)
        : undefined;
      const continueChapter = lastReadCh ?? firstUnread ?? chs[0];

      return {
        novel,
        totalChapters: chs.length,
        readCount,
        unreadCount,
        downloadedCount,
        sourceName: pluginNames.get(novel.pluginId) ?? novel.pluginId,
        categoryIds: catsByNovel.get(novel.id!) ?? [],
        continueChapterId: continueChapter?.id,
        continueChapterName: continueChapter?.name,
      };
    });
  }, [novels, chapters, novelCategories, plugins]);

  const visible = useMemo(() => {
    const q = search.trim().toLowerCase();
    const { sortField, sortDir } = settings.library;

    const filtered = summaries.filter((item) => {
      if (activeCategoryId !== 'all' && !item.categoryIds.includes(activeCategoryId)) {
        return false;
      }
      if (filterDownloaded && item.downloadedCount === 0) return false;
      if (filterUnread && item.unreadCount === 0) return false;
      if (filterStarted && item.unreadCount === item.totalChapters && !item.novel.lastReadChapterId) {
        return false;
      }
      if (filterCompleted && item.novel.status !== 'Completed') return false;
      if (q) {
        const title = (item.novel.customTitle || item.novel.name).toLowerCase();
        const author = (item.novel.author || '').toLowerCase();
        if (!title.includes(q) && !author.includes(q)) return false;
      }
      return true;
    });

    const dir = sortDir === 'asc' ? 1 : -1;
    filtered.sort((a, b) => {
      const titleA = (a.novel.customTitle || a.novel.name).toLowerCase();
      const titleB = (b.novel.customTitle || b.novel.name).toLowerCase();
      switch (sortField) {
        case 'title':
          return titleA.localeCompare(titleB) * dir;
        case 'lastRead':
          return ((a.novel.lastReadAt ?? 0) - (b.novel.lastReadAt ?? 0)) * dir || titleA.localeCompare(titleB);
        case 'lastUpdated':
          return ((a.novel.lastUpdatedAt ?? 0) - (b.novel.lastUpdatedAt ?? 0)) * dir;
        case 'dateAdded':
          return ((a.novel.addedAt ?? 0) - (b.novel.addedAt ?? 0)) * dir;
        case 'unread':
          return (a.unreadCount - b.unreadCount) * dir;
        case 'chapterCount':
          return (a.totalChapters - b.totalChapters) * dir;
        default:
          return 0;
      }
    });
    return filtered;
  }, [
    summaries,
    activeCategoryId,
    filterDownloaded,
    filterUnread,
    filterStarted,
    filterCompleted,
    search,
    settings.library,
  ]);

  const setActiveCategory = (catId: number | 'all') => {
    void updateSettings((s) => ({
      ...s,
      library: { ...s.library, lastCategoryId: catId },
    }));
    setSelectedIds([]);
  };

  const handleCardSelect = (
    e: React.MouseEvent,
    novelId: number,
    index: number
  ) => {
    if (e.shiftKey && lastSelectedIdx !== null) {
      e.preventDefault();
      const start = Math.min(lastSelectedIdx, index);
      const end = Math.max(lastSelectedIdx, index);
      const rangeIds = visible
        .slice(start, end + 1)
        .map((x) => x.novel.id!)
        .filter(Boolean);
      setSelectedIds((prev) => Array.from(new Set([...prev, ...rangeIds])));
      return;
    }

    if (e.ctrlKey || e.metaKey || selectedIds.length > 0) {
      e.preventDefault();
      setLastSelectedIdx(index);
      setSelectedIds((prev) =>
        prev.includes(novelId) ? prev.filter((id) => id !== novelId) : [...prev, novelId]
      );
      return;
    }

    navigate(`/novel/${novelId}`);
  };

  const handleImportEpubClick = async () => {
    const files = await platform.openFile('.epub', true);
    for (const file of files) {
      try {
        await importEpubFile(file);
      } catch (err) {
        useAppStore.getState().addToast({
          message: err instanceof Error ? err.message : 'Failed to import EPUB',
          variant: 'error',
        });
      }
    }
  };

  const handleDrop = async (e: React.DragEvent) => {
    e.preventDefault();
    setDragOver(false);
    const files = Array.from(e.dataTransfer.files).filter((f) =>
      f.name.toLowerCase().endsWith('.epub')
    );
    for (const file of files) {
      try {
        await importEpubFile(file);
      } catch (err) {
        useAppStore.getState().addToast({
          message: err instanceof Error ? err.message : 'Failed to import EPUB',
          variant: 'error',
        });
      }
    }
  };

  // Batch actions
  const batchDownloadUnread = async () => {
    let queued = 0;
    for (const novelId of selectedIds) {
      const chs = await db.chapters.where('novelId').equals(novelId).toArray();
      const ids = chs.filter((c) => !c.read && !c.downloaded).map((c) => c.id!);
      queued += await downloadManager.enqueue(novelId, ids);
    }
    useAppStore.getState().addToast({
      message: queued > 0 ? `Queued ${queued} unread chapters.` : 'No unread chapters to download.',
      variant: 'info',
    });
    setSelectedIds([]);
  };

  const batchMarkRead = async (read: boolean) => {
    const now = Date.now();
    await db.transaction('rw', db.chapters, async () => {
      for (const novelId of selectedIds) {
        await db.chapters.where('novelId').equals(novelId).modify({
          read,
          readAt: read ? now : undefined,
          progress: read ? 1 : 0,
        });
      }
    });
    useAppStore.getState().addToast({
      message: `Marked ${selectedIds.length} novel(s) as ${read ? 'read' : 'unread'}.`,
      variant: 'success',
    });
    setSelectedIds([]);
  };

  const batchRemoveFromLibrary = async () => {
    await db.transaction('rw', [db.novels, db.novelCategories], async () => {
      for (const novelId of selectedIds) {
        await db.novels.update(novelId, { inLibrary: false });
        await db.novelCategories.where('novelId').equals(novelId).delete();
      }
    });
    useAppStore.getState().addToast({
      message: `Removed ${selectedIds.length} novel(s) from library.`,
      variant: 'info',
    });
    setSelectedIds([]);
  };

  const applyBatchCategories = async () => {
    await db.transaction('rw', db.novelCategories, async () => {
      for (const novelId of selectedIds) {
        await db.novelCategories.where('novelId').equals(novelId).delete();
        for (const catId of batchSelectedCats) {
          await db.novelCategories.add({ novelId, categoryId: catId });
        }
      }
    });
    setBatchCatModalOpen(false);
    setSelectedIds([]);
    useAppStore.getState().addToast({ message: 'Updated categories.', variant: 'success' });
  };

  // Category CRUD
  const addCategory = async () => {
    const name = newCatName.trim();
    if (!name) return;
    await db.categories.add({ name, sortOrder: categories.length });
    setNewCatName('');
  };

  const moveCategory = async (index: number, delta: -1 | 1) => {
    const target = index + delta;
    if (target < 0 || target >= categories.length) return;
    const a = categories[index];
    const b = categories[target];
    if (!a.id || !b.id) return;
    await db.transaction('rw', db.categories, async () => {
      await db.categories.update(a.id!, { sortOrder: target });
      await db.categories.update(b.id!, { sortOrder: index });
    });
  };

  const deleteCategory = async (catId: number) => {
    await db.transaction('rw', [db.categories, db.novelCategories], async () => {
      await db.categories.delete(catId);
      await db.novelCategories.where('categoryId').equals(catId).delete();
    });
    if (activeCategoryId === catId) setActiveCategory('all');
  };

  const displayMode = settings.library.displayMode;
  const coverSize = settings.library.coverSize;

  const continueSummary = useMemo(() => {
    const started = summaries.filter((s) => s.novel.lastReadAt && s.continueChapterId);
    if (started.length === 0) return undefined;
    return started.sort((a, b) => (b.novel.lastReadAt ?? 0) - (a.novel.lastReadAt ?? 0))[0];
  }, [summaries]);

  const hasActiveFilters =
    Boolean(search.trim()) ||
    filterUnread ||
    filterDownloaded ||
    filterStarted ||
    filterCompleted;

  return (
    <div
      className="relative mx-auto max-w-[1400px] space-y-5"
      onDragOver={(e) => {
        e.preventDefault();
        setDragOver(true);
      }}
      onDragLeave={(e) => {
        if (!e.currentTarget.contains(e.relatedTarget as Node | null)) {
          setDragOver(false);
        }
      }}
      onDrop={handleDrop}
    >
      {/* Clear EPUB Drag-and-Drop Overlay */}
      {dragOver && (
        <div className="pointer-events-none fixed inset-4 z-50 flex flex-col items-center justify-center gap-3 rounded-2xl border-2 border-dashed border-[var(--lumen-accent)] bg-white/92 text-center shadow-2xl backdrop-blur-sm dark:bg-[#0d1117]/92">
          <div className="flex h-12 w-12 items-center justify-center rounded-xl bg-[var(--lumen-accent-soft)] text-[var(--lumen-accent)]">
            <Upload className="h-6 w-6" aria-hidden="true" />
          </div>
          <div>
            <p className="text-base font-semibold text-slate-950 dark:text-white">
              Drop EPUB files to import
            </p>
            <p className="mt-0.5 text-xs text-slate-600 dark:text-slate-400">
              Books are saved locally to your Lumen library for offline reading.
            </p>
          </div>
        </div>
      )}
      {/* Header Row */}
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div>
          <h1 className="text-2xl font-bold tracking-tight text-slate-950 dark:text-white">
            Library
          </h1>
          <p className="mt-0.5 text-sm text-slate-600 dark:text-slate-400 tabular-nums">
            {visible.length} {visible.length === 1 ? 'novel' : 'novels'}
            {activeCategoryId !== 'all' ? ' in category' : ' saved'}
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            onClick={handleImportEpubClick}
            className="inline-flex h-9 items-center gap-1.5 rounded-lg border border-slate-200 bg-white px-3 text-xs font-medium text-slate-700 whitespace-nowrap transition-colors hover:bg-slate-50 dark:border-slate-800 dark:bg-[#161b22] dark:text-slate-200 dark:hover:bg-slate-800"
          >
            <Upload className="h-3.5 w-3.5" aria-hidden="true" />
            Import EPUB
          </button>
          <button
            type="button"
            onClick={() => void updateLibraryNovels(activeCategoryId)}
            disabled={updateProgress.running}
            className="inline-flex h-9 items-center gap-1.5 rounded-lg bg-[var(--lumen-accent)] px-3.5 text-xs font-medium text-[var(--lumen-accent-fg)] whitespace-nowrap transition-opacity hover:opacity-90 disabled:opacity-50"
          >
            <RefreshCw
              className={`h-3.5 w-3.5 ${updateProgress.running ? 'animate-spin' : ''}`}
              aria-hidden="true"
            />
            {updateProgress.running ? 'Updating...' : 'Update library'}
          </button>
        </div>
      </div>

      {/* Continue Reading Quick-Resume Banner */}
      {continueSummary && !hasActiveFilters && activeCategoryId === 'all' && (
        <section
          aria-label="Continue reading"
          className="flex flex-wrap items-center justify-between gap-4 rounded-xl border border-slate-200/90 bg-white p-3.5 shadow-2xs dark:border-slate-800 dark:bg-[#161b22]"
        >
          <div className="flex min-w-0 flex-1 items-center gap-3.5">
            <button
              type="button"
              onClick={() => navigate(`/novel/${continueSummary.novel.id}`)}
              aria-label={`Open ${continueSummary.novel.customTitle || continueSummary.novel.name}`}
              className="w-11 shrink-0"
            >
              <NovelCover
                src={continueSummary.novel.customCover || continueSummary.novel.cover}
                title={continueSummary.novel.customTitle || continueSummary.novel.name}
                pluginId={continueSummary.novel.pluginId}
              />
            </button>
            <div className="min-w-0 flex-1">
              <div className="text-[11px] font-semibold tracking-wide text-[var(--lumen-accent)] uppercase">
                Continue reading
              </div>
              <div className="truncate text-sm font-bold text-slate-950 dark:text-white">
                {continueSummary.novel.customTitle || continueSummary.novel.name}
              </div>
              <div className="mt-0.5 flex flex-wrap items-center gap-x-2 text-xs text-slate-500 tabular-nums dark:text-slate-400">
                <span className="truncate">{continueSummary.continueChapterName}</span>
                {continueSummary.totalChapters > 0 && (
                  <>
                    <span aria-hidden="true">·</span>
                    <span>
                      {continueSummary.readCount}/{continueSummary.totalChapters} read
                    </span>
                  </>
                )}
              </div>
              {continueSummary.totalChapters > 0 && (
                <div className="mt-2 h-1.5 max-w-xs overflow-hidden rounded-full bg-slate-100 dark:bg-slate-800">
                  <div
                    className="h-full rounded-full bg-[var(--lumen-accent)] transition-[width]"
                    style={{
                      width: `${Math.max(
                        4,
                        Math.round((continueSummary.readCount / continueSummary.totalChapters) * 100)
                      )}%`,
                    }}
                  />
                </div>
              )}
            </div>
          </div>

          <div className="flex shrink-0 items-center gap-2">
            <button
              type="button"
              onClick={() => navigate(`/novel/${continueSummary.novel.id}`)}
              className="h-9 rounded-lg border border-slate-200 px-3 text-xs font-medium text-slate-700 hover:bg-slate-50 dark:border-slate-700 dark:text-slate-200 dark:hover:bg-slate-800"
            >
              Details
            </button>
            <button
              type="button"
              onClick={() =>
                navigate(`/read/${continueSummary.novel.id}/${continueSummary.continueChapterId}`)
              }
              className="inline-flex h-9 items-center gap-1.5 rounded-lg bg-[var(--lumen-accent)] px-4 text-xs font-semibold text-[var(--lumen-accent-fg)] shadow-xs transition-opacity hover:opacity-90"
            >
              <Play className="h-3.5 w-3.5 fill-current" aria-hidden="true" />
              Resume
            </button>
          </div>
        </section>
      )}

      {/* Category Tabs */}
      <div className="flex items-center justify-between gap-3 border-b border-slate-200 pb-2 dark:border-slate-800">
        <div role="tablist" aria-label="Library categories" className="flex flex-wrap items-center gap-1">
          <button
            type="button"
            role="tab"
            aria-selected={activeCategoryId === 'all'}
            onClick={() => setActiveCategory('all')}
            className={`h-9 rounded-lg px-3 text-sm font-medium whitespace-nowrap transition-colors ${
              activeCategoryId === 'all'
                ? 'bg-[var(--lumen-accent-soft)] text-[var(--lumen-accent)]'
                : 'text-slate-600 hover:bg-slate-100 hover:text-slate-900 dark:text-slate-400 dark:hover:bg-slate-800 dark:hover:text-slate-100'
            }`}
          >
            All ({novels.length})
          </button>
          {categories.map((cat) => {
            const count = summaries.filter((s) => s.categoryIds.includes(cat.id!)).length;
            return (
              <button
                key={cat.id}
                type="button"
                role="tab"
                aria-selected={activeCategoryId === cat.id}
                onClick={() => setActiveCategory(cat.id!)}
                className={`h-9 rounded-lg px-3 text-sm font-medium whitespace-nowrap transition-colors tabular-nums ${
                  activeCategoryId === cat.id
                    ? 'bg-[var(--lumen-accent-soft)] text-[var(--lumen-accent)]'
                    : 'text-slate-600 hover:bg-slate-100 hover:text-slate-900 dark:text-slate-400 dark:hover:bg-slate-800 dark:hover:text-slate-100'
                }`}
              >
                {cat.name} ({count})
              </button>
            );
          })}
        </div>

        <button
          type="button"
          onClick={() => setCatManagerOpen(true)}
          aria-label="Manage categories"
          className="inline-flex h-8 shrink-0 items-center gap-1.5 rounded-lg px-2.5 text-xs font-medium text-slate-600 hover:bg-slate-100 hover:text-slate-900 dark:text-slate-400 dark:hover:bg-slate-800 dark:hover:text-slate-100"
        >
          <FolderPlus className="h-3.5 w-3.5" aria-hidden="true" />
          Categories
        </button>
      </div>

      {/* Filter / Search / Sort / Display Bar */}
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="flex flex-1 flex-wrap items-center gap-2">
          <div className="relative min-w-[220px] max-w-xs flex-1">
            <Search
              className="pointer-events-none absolute top-1/2 left-3 h-4 w-4 -translate-y-1/2 text-slate-400"
              aria-hidden="true"
            />
            <input
              type="search"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder="Filter library..."
              aria-label="Filter library novels"
              className="h-9 w-full rounded-lg border border-slate-200 bg-white pr-3 pl-9 text-sm text-slate-900 placeholder:text-slate-400 dark:border-slate-800 dark:bg-[#161b22] dark:text-slate-100"
            />
          </div>

          {/* Interactive Filter Controls */}
          <div className="flex flex-wrap items-center gap-1 rounded-lg bg-slate-100 p-1 dark:bg-slate-900">
            {[
              { label: 'Unread', active: filterUnread, toggle: () => setFilterUnread((v) => !v) },
              { label: 'Downloaded', active: filterDownloaded, toggle: () => setFilterDownloaded((v) => !v) },
              { label: 'Started', active: filterStarted, toggle: () => setFilterStarted((v) => !v) },
              { label: 'Completed', active: filterCompleted, toggle: () => setFilterCompleted((v) => !v) },
            ].map((f) => (
              <button
                key={f.label}
                type="button"
                aria-pressed={f.active}
                onClick={f.toggle}
                className={`h-7 rounded-md px-2.5 text-xs font-medium whitespace-nowrap transition-colors ${
                  f.active
                    ? 'bg-white text-slate-950 shadow-sm dark:bg-slate-800 dark:text-white'
                    : 'text-slate-600 hover:text-slate-900 dark:text-slate-400 dark:hover:text-slate-200'
                }`}
              >
                {f.label}
              </button>
            ))}
          </div>

          {hasActiveFilters && (
            <button
              type="button"
              onClick={() => {
                setSearch('');
                setFilterUnread(false);
                setFilterDownloaded(false);
                setFilterStarted(false);
                setFilterCompleted(false);
              }}
              className="h-7 rounded-md px-2 text-xs font-medium text-[var(--lumen-accent)] hover:underline"
            >
              Clear filters
            </button>
          )}
        </div>

        <div className="flex items-center gap-2">
          <label className="sr-only" htmlFor="library-sort">
            Sort library by
          </label>
          <select
            id="library-sort"
            value={settings.library.sortField}
            onChange={(e) =>
              void updateSettings((s) => ({
                ...s,
                library: { ...s.library, sortField: e.target.value as LibrarySortField },
              }))
            }
            className="h-9 rounded-lg border border-slate-200 bg-white px-2.5 text-xs font-medium text-slate-700 dark:border-slate-800 dark:bg-[#161b22] dark:text-slate-200"
          >
            <option value="lastRead">Last read</option>
            <option value="title">Title</option>
            <option value="lastUpdated">Last updated</option>
            <option value="dateAdded">Date added</option>
            <option value="unread">Unread count</option>
            <option value="chapterCount">Chapter count</option>
          </select>

          <button
            type="button"
            onClick={() =>
              void updateSettings((s) => ({
                ...s,
                library: {
                  ...s.library,
                  sortDir: s.library.sortDir === 'asc' ? 'desc' : 'asc',
                },
              }))
            }
            aria-label={`Sort ${settings.library.sortDir === 'asc' ? 'descending' : 'ascending'}`}
            className="flex h-9 w-9 items-center justify-center rounded-lg border border-slate-200 bg-white text-slate-600 hover:bg-slate-50 hover:text-slate-950 dark:border-slate-800 dark:bg-[#161b22] dark:text-slate-300 dark:hover:bg-slate-800 dark:hover:text-white"
          >
            {settings.library.sortDir === 'asc' ? (
              <ArrowUp className="h-4 w-4" />
            ) : (
              <ArrowDown className="h-4 w-4" />
            )}
          </button>

          <button
            type="button"
            onClick={() => setShowDisplayPopover((v) => !v)}
            aria-expanded={showDisplayPopover}
            aria-label="Display options"
            className={`inline-flex h-9 items-center gap-1.5 rounded-lg border px-3 text-xs font-medium whitespace-nowrap ${
              showDisplayPopover
                ? 'border-[var(--lumen-accent)] bg-[var(--lumen-accent-soft)] text-[var(--lumen-accent)]'
                : 'border-slate-200 bg-white text-slate-700 hover:bg-slate-50 dark:border-slate-800 dark:bg-[#161b22] dark:text-slate-200 dark:hover:bg-slate-800 dark:hover:text-white'
            }`}
          >
            <SlidersHorizontal className="h-3.5 w-3.5" aria-hidden="true" />
            Display
          </button>
        </div>
      </div>

      {/* Display Options Drawer */}
      {showDisplayPopover && (
        <div className="grid gap-4 rounded-xl border border-slate-200 bg-white p-4 dark:border-slate-800 dark:bg-[#161b22] md:grid-cols-3">
          <div>
            <div className="text-xs font-semibold text-slate-700 dark:text-slate-300">Layout mode</div>
            <div className="mt-2 grid grid-cols-2 gap-1.5">
              {(
                [
                  { id: 'comfortable', label: 'Comfortable', icon: LayoutGrid },
                  { id: 'compact', label: 'Compact', icon: Grid2x2 },
                  { id: 'cover-only', label: 'Cover only', icon: Square },
                  { id: 'list', label: 'List', icon: List },
                ] as Array<{ id: LibraryDisplayMode; label: string; icon: React.ComponentType<{ className?: string }> }>
              ).map((m) => {
                const Icon = m.icon;
                return (
                  <button
                    key={m.id}
                    type="button"
                    aria-pressed={displayMode === m.id}
                    onClick={() =>
                      void updateSettings((s) => ({
                        ...s,
                        library: { ...s.library, displayMode: m.id },
                      }))
                    }
                    className={`flex h-9 items-center gap-2 rounded-lg border px-2.5 text-xs font-medium ${
                      displayMode === m.id
                        ? 'border-[var(--lumen-accent)] bg-[var(--lumen-accent-soft)] text-[var(--lumen-accent)]'
                        : 'border-slate-200 text-slate-600 dark:border-slate-800 dark:text-slate-300'
                    }`}
                  >
                    <Icon className="h-3.5 w-3.5" aria-hidden="true" />
                    {m.label}
                  </button>
                );
              })}
            </div>
          </div>

          <div>
            <label htmlFor="cover-size-slider" className="flex justify-between text-xs font-semibold text-slate-700 dark:text-slate-300">
              <span>Cover width</span>
              <span className="font-mono tabular-nums">{coverSize}px</span>
            </label>
            <input
              id="cover-size-slider"
              type="range"
              min={120}
              max={240}
              step={12}
              value={coverSize}
              onChange={(e) =>
                void updateSettings((s) => ({
                  ...s,
                  library: { ...s.library, coverSize: Number(e.target.value) },
                }))
              }
              className="mt-3 w-full accent-[var(--lumen-accent)]"
            />
          </div>

          <div className="space-y-2 text-xs">
            <div className="font-semibold text-slate-700 dark:text-slate-300">Card details</div>
            {[
              { key: 'showUnreadBadge', label: 'Unread counter' },
              { key: 'showDownloadedBadge', label: 'Downloaded counter' },
              { key: 'showSourceBadge', label: 'Source label' },
              { key: 'showContinueButton', label: 'Continue reading button' },
            ].map((opt) => (
              <label key={opt.key} className="flex items-center gap-2 text-slate-700 dark:text-slate-300">
                <input
                  type="checkbox"
                  checked={Boolean(settings.library[opt.key as keyof typeof settings.library])}
                  onChange={(e) =>
                    void updateSettings((s) => ({
                      ...s,
                      library: { ...s.library, [opt.key]: e.target.checked },
                    }))
                  }
                  className="h-4 w-4 rounded accent-[var(--lumen-accent)]"
                />
                {opt.label}
              </label>
            ))}
          </div>
        </div>
      )}

      {/* Multi-Select Batch Toolbar */}
      {selectedIds.length > 0 && (
        <div
          role="region"
          aria-label="Selected novels actions"
          className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-[var(--lumen-accent)] bg-[var(--lumen-accent-soft)] px-4 py-2.5"
        >
          <div className="flex items-center gap-3 text-sm font-medium">
            <span className="tabular-nums">{selectedIds.length} selected</span>
            <button
              type="button"
              onClick={() => setSelectedIds(visible.map((v) => v.novel.id!))}
              className="text-xs underline underline-offset-2"
            >
              Select all
            </button>
            <button
              type="button"
              onClick={() => setSelectedIds([])}
              className="text-xs underline underline-offset-2"
            >
              Clear
            </button>
          </div>
          <div className="flex flex-wrap items-center gap-2">
            <button
              type="button"
              onClick={() => void batchDownloadUnread()}
              className="inline-flex h-8 items-center gap-1.5 rounded-lg bg-white px-3 text-xs font-medium text-slate-900 shadow-xs dark:bg-slate-900 dark:text-slate-100"
            >
              <Download className="h-3.5 w-3.5" />
              Download unread
            </button>
            <button
              type="button"
              onClick={() => void batchMarkRead(true)}
              className="inline-flex h-8 items-center gap-1.5 rounded-lg bg-white px-3 text-xs font-medium text-slate-900 shadow-xs dark:bg-slate-900 dark:text-slate-100"
            >
              <Check className="h-3.5 w-3.5" />
              Mark read
            </button>
            <button
              type="button"
              onClick={() => void batchMarkRead(false)}
              className="inline-flex h-8 items-center gap-1.5 rounded-lg bg-white px-3 text-xs font-medium text-slate-900 shadow-xs dark:bg-slate-900 dark:text-slate-100"
            >
              Mark unread
            </button>
            <button
              type="button"
              onClick={() => {
                setBatchSelectedCats([]);
                setBatchCatModalOpen(true);
              }}
              className="inline-flex h-8 items-center gap-1.5 rounded-lg bg-white px-3 text-xs font-medium text-slate-900 shadow-xs dark:bg-slate-900 dark:text-slate-100"
            >
              Category
            </button>
            <button
              type="button"
              onClick={() => void batchRemoveFromLibrary()}
              className="inline-flex h-8 items-center gap-1.5 rounded-lg bg-rose-600 px-3 text-xs font-medium text-white"
            >
              <Trash2 className="h-3.5 w-3.5" />
              Remove
            </button>
          </div>
        </div>
      )}

      {/* Library Grid / List / Empty State */}
      {visible.length === 0 ? (
        <div className="flex flex-col items-center justify-center rounded-xl border border-dashed border-slate-300 bg-white px-6 py-16 text-center dark:border-slate-800 dark:bg-[#161b22]">
          <h2 className="text-base font-semibold text-slate-900 dark:text-white">
            {novels.length === 0 ? 'Your library is empty' : 'No novels match your filters'}
          </h2>
          <p className="mt-1 max-w-md text-sm text-slate-600 dark:text-slate-400">
            {novels.length === 0
              ? 'Browse installed sources, add a plugin repository, or drop an EPUB file here to start reading.'
              : 'Try clearing your search query or status filters.'}
          </p>
          <div className="mt-5 flex items-center gap-2">
            {novels.length === 0 ? (
              <>
                <button
                  type="button"
                  onClick={() => navigate('/browse')}
                  className="inline-flex h-9 items-center rounded-lg bg-[var(--lumen-accent)] px-4 text-xs font-medium text-[var(--lumen-accent-fg)]"
                >
                  Browse sources
                </button>
                <button
                  type="button"
                  onClick={handleImportEpubClick}
                  className="inline-flex h-9 items-center rounded-lg border border-slate-200 px-4 text-xs font-medium text-slate-700 dark:border-slate-700 dark:text-slate-200"
                >
                  Import EPUB
                </button>
              </>
            ) : (
              <button
                type="button"
                onClick={() => {
                  setSearch('');
                  setFilterUnread(false);
                  setFilterDownloaded(false);
                  setFilterStarted(false);
                  setFilterCompleted(false);
                  setActiveCategory('all');
                }}
                className="inline-flex h-9 items-center rounded-lg bg-[var(--lumen-accent)] px-4 text-xs font-medium text-[var(--lumen-accent-fg)]"
              >
                Reset filters
              </button>
            )}
          </div>
        </div>
      ) : displayMode === 'list' ? (
        <div className="divide-y divide-slate-200 overflow-hidden rounded-xl border border-slate-200 bg-white dark:divide-slate-800 dark:border-slate-800 dark:bg-[#161b22]">
          {visible.map((item, idx) => {
            const id = item.novel.id!;
            const isSelected = selectedIds.includes(id);
            const title = item.novel.customTitle || item.novel.name;
            return (
              <div
                key={id}
                className={`flex items-center justify-between gap-4 px-4 py-3 transition-colors hover:bg-slate-50 dark:hover:bg-slate-800/40 ${
                  isSelected ? 'bg-[var(--lumen-accent-soft)]' : ''
                }`}
              >
                <div className="flex min-w-0 flex-1 items-center gap-3.5">
                  <button
                    type="button"
                    aria-label={isSelected ? `Deselect ${title}` : `Select ${title}`}
                    onClick={(e) => {
                      e.stopPropagation();
                      setSelectedIds((prev) =>
                        prev.includes(id) ? prev.filter((x) => x !== id) : [...prev, id]
                      );
                    }}
                    className="flex h-8 w-8 shrink-0 items-center justify-center rounded text-slate-400 hover:text-slate-900 dark:hover:text-white"
                  >
                    {isSelected ? (
                      <CheckSquare className="h-4 w-4 text-[var(--lumen-accent)]" />
                    ) : (
                      <Square className="h-4 w-4" />
                    )}
                  </button>
                  <div className="w-10 shrink-0">
                    <NovelCover
                      src={item.novel.customCover || item.novel.cover}
                      title={title}
                      pluginId={item.novel.pluginId}
                    />
                  </div>
                  <button
                    type="button"
                    onClick={(e) => handleCardSelect(e, id, idx)}
                    className="min-w-0 flex-1 text-left"
                  >
                    <div className="truncate text-sm font-semibold text-slate-950 dark:text-white">
                      {title}
                    </div>
                    <div className="mt-0.5 flex flex-wrap items-center gap-x-2 text-xs text-slate-500 dark:text-slate-400 tabular-nums">
                      <span>{item.novel.author || 'Unknown author'}</span>
                      {settings.library.showSourceBadge && (
                        <>
                          <span aria-hidden="true">·</span>
                          <span>{item.sourceName}</span>
                        </>
                      )}
                      {settings.library.showUnreadBadge && (
                        <>
                          <span aria-hidden="true">·</span>
                          <span>{item.unreadCount} unread</span>
                        </>
                      )}
                      {settings.library.showDownloadedBadge && item.downloadedCount > 0 && (
                        <>
                          <span aria-hidden="true">·</span>
                          <span>{item.downloadedCount} offline</span>
                        </>
                      )}
                    </div>
                  </button>
                </div>

                {settings.library.showContinueButton && item.continueChapterId && (
                  <button
                    type="button"
                    onClick={() => navigate(`/read/${id}/${item.continueChapterId}`)}
                    aria-label={`Continue reading ${title}`}
                    className="inline-flex h-8 shrink-0 items-center gap-1.5 rounded-lg border border-slate-200 px-3 text-xs font-medium text-slate-700 hover:bg-slate-100 dark:border-slate-700 dark:text-slate-200 dark:hover:bg-slate-800"
                  >
                    <Play className="h-3 w-3" aria-hidden="true" />
                    Read
                  </button>
                )}
              </div>
            );
          })}
        </div>
      ) : (
        <div
          className="grid gap-4"
          style={{
            gridTemplateColumns: `repeat(auto-fill, minmax(${coverSize}px, 1fr))`,
          }}
        >
          {visible.map((item, idx) => {
            const id = item.novel.id!;
            const isSelected = selectedIds.includes(id);
            const title = item.novel.customTitle || item.novel.name;

            return (
              <article
                key={id}
                className={`group relative flex flex-col rounded-xl transition-transform duration-150 ${
                  isSelected ? 'ring-2 ring-[var(--lumen-accent)] ring-offset-2 dark:ring-offset-[#0e1116]' : ''
                }`}
              >
                <div className="relative">
                  <button
                    type="button"
                    onClick={(e) => handleCardSelect(e, id, idx)}
                    aria-label={`Open ${title}`}
                    className="block w-full text-left"
                  >
                    <NovelCover
                      src={item.novel.customCover || item.novel.cover}
                      title={title}
                      pluginId={item.novel.pluginId}
                    />
                  </button>

                  {/* Top-left numeric unread/downloaded indicators */}
                  {(settings.library.showUnreadBadge || settings.library.showDownloadedBadge) && (
                    <div className="pointer-events-none absolute top-2 left-2 flex items-center gap-1 font-mono text-[11px] font-semibold tabular-nums">
                      {settings.library.showUnreadBadge && item.unreadCount > 0 && (
                        <span className="rounded bg-slate-950/85 px-1.5 py-0.5 text-white">
                          {item.unreadCount}
                        </span>
                      )}
                      {settings.library.showDownloadedBadge && item.downloadedCount > 0 && (
                        <span className="rounded bg-emerald-700/90 px-1.5 py-0.5 text-white">
                          {item.downloadedCount}↓
                        </span>
                      )}
                    </div>
                  )}

                  {/* Quick select checkbox on hover or selection mode */}
                  <button
                    type="button"
                    aria-label={isSelected ? `Deselect ${title}` : `Select ${title}`}
                    onClick={(e) => {
                      e.stopPropagation();
                      setSelectedIds((prev) =>
                        prev.includes(id) ? prev.filter((x) => x !== id) : [...prev, id]
                      );
                    }}
                    className={`absolute top-2 right-2 flex h-7 w-7 items-center justify-center rounded-md bg-slate-950/75 text-white transition-opacity ${
                      isSelected || selectedIds.length > 0
                        ? 'opacity-100'
                        : 'opacity-0 group-hover:opacity-100 focus-visible:opacity-100'
                    }`}
                  >
                    {isSelected ? <Check className="h-3.5 w-3.5" /> : <Plus className="h-3.5 w-3.5" />}
                  </button>

                  {/* Reading Progress Hairline along Cover Bottom */}
                  {item.totalChapters > 0 && item.readCount > 0 && (
                    <div
                      aria-hidden="true"
                      className="pointer-events-none absolute inset-x-0 bottom-0 h-1 overflow-hidden rounded-b-lg bg-black/35"
                    >
                      <div
                        className="h-full bg-[var(--lumen-accent)]"
                        style={{
                          width: `${Math.round((item.readCount / item.totalChapters) * 100)}%`,
                        }}
                      />
                    </div>
                  )}

                  {/* Compact overlay title */}
                  {displayMode === 'compact' && (
                    <div className="pointer-events-none absolute inset-x-0 bottom-0 rounded-b-lg bg-gradient-to-t from-black/85 via-black/45 to-transparent p-2.5 pt-8">
                      <div className="line-clamp-2 text-xs font-semibold leading-snug text-white">
                        {title}
                      </div>
                    </div>
                  )}

                  {/* Optional continue-reading quick button */}
                  {settings.library.showContinueButton && item.continueChapterId && (
                    <button
                      type="button"
                      onClick={(e) => {
                        e.stopPropagation();
                        navigate(`/read/${id}/${item.continueChapterId}`);
                      }}
                      aria-label={`Continue reading ${title}`}
                      className="absolute right-2 bottom-2 flex h-8 w-8 items-center justify-center rounded-lg bg-[var(--lumen-accent)] text-[var(--lumen-accent-fg)] opacity-0 shadow-md transition-opacity group-hover:opacity-100 focus-visible:opacity-100"
                    >
                      <Play className="h-3.5 w-3.5 fill-current" aria-hidden="true" />
                    </button>
                  )}
                </div>

                {displayMode === 'comfortable' && (
                  <div className="mt-2 space-y-0.5 px-0.5">
                    <button
                      type="button"
                      onClick={(e) => handleCardSelect(e, id, idx)}
                      className="line-clamp-2 text-left text-sm font-semibold leading-snug text-slate-900 hover:text-[var(--lumen-accent)] dark:text-slate-100"
                    >
                      {title}
                    </button>
                    {settings.library.showSourceBadge && (
                      <div className="truncate text-xs text-slate-500 dark:text-slate-400">
                        {item.sourceName}
                      </div>
                    )}
                  </div>
                )}
              </article>
            );
          })}
        </div>
      )}

      {/* Manage Categories Modal */}
      <Modal
        open={catManagerOpen}
        onClose={() => setCatManagerOpen(false)}
        title="Manage Categories"
        description="Add, rename, reorder, or remove library categories."
      >
        <div className="space-y-4">
          <div className="flex gap-2">
            <input
              type="text"
              value={newCatName}
              onChange={(e) => setNewCatName(e.target.value)}
              onKeyDown={(e) => {
                if (e.key === 'Enter') void addCategory();
              }}
              placeholder="New category name"
              aria-label="New category name"
              className="h-9 flex-1 rounded-lg border border-slate-300 bg-white px-3 text-sm dark:border-slate-700 dark:bg-slate-950"
            />
            <button
              type="button"
              onClick={() => void addCategory()}
              className="inline-flex h-9 items-center gap-1 rounded-lg bg-[var(--lumen-accent)] px-3.5 text-xs font-medium text-[var(--lumen-accent-fg)]"
            >
              <Plus className="h-3.5 w-3.5" />
              Add
            </button>
          </div>

          <div className="divide-y divide-slate-200 dark:divide-slate-800">
            {categories.map((cat, idx) => (
              <div key={cat.id} className="flex items-center gap-2 py-2.5">
                <input
                  type="text"
                  value={renameMap[cat.id!] ?? cat.name}
                  onChange={(e) =>
                    setRenameMap((prev) => ({ ...prev, [cat.id!]: e.target.value }))
                  }
                  onBlur={() => {
                    const next = (renameMap[cat.id!] ?? cat.name).trim();
                    if (next && next !== cat.name) {
                      void db.categories.update(cat.id!, { name: next });
                    }
                  }}
                  aria-label={`Category ${cat.name} name`}
                  className="h-8 flex-1 rounded border border-slate-200 bg-transparent px-2 text-sm dark:border-slate-700"
                />
                <button
                  type="button"
                  disabled={idx === 0}
                  onClick={() => void moveCategory(idx, -1)}
                  aria-label={`Move ${cat.name} up`}
                  className="flex h-8 w-8 items-center justify-center rounded hover:bg-slate-100 disabled:opacity-30 dark:hover:bg-slate-800"
                >
                  <ArrowUp className="h-3.5 w-3.5" />
                </button>
                <button
                  type="button"
                  disabled={idx === categories.length - 1}
                  onClick={() => void moveCategory(idx, 1)}
                  aria-label={`Move ${cat.name} down`}
                  className="flex h-8 w-8 items-center justify-center rounded hover:bg-slate-100 disabled:opacity-30 dark:hover:bg-slate-800"
                >
                  <ArrowDown className="h-3.5 w-3.5" />
                </button>
                <button
                  type="button"
                  onClick={() => void deleteCategory(cat.id!)}
                  aria-label={`Delete category ${cat.name}`}
                  className="flex h-8 w-8 items-center justify-center rounded text-rose-600 hover:bg-rose-50 dark:hover:bg-rose-950/50"
                >
                  <Trash2 className="h-3.5 w-3.5" />
                </button>
              </div>
            ))}
          </div>
        </div>
      </Modal>

      {/* Batch Change Category Modal */}
      <Modal
        open={batchCatModalOpen}
        onClose={() => setBatchCatModalOpen(false)}
        title="Assign Categories"
        description={`Choose categories for ${selectedIds.length} selected novel(s).`}
        footer={
          <>
            <button
              type="button"
              onClick={() => setBatchCatModalOpen(false)}
              className="h-9 rounded-lg border border-slate-200 px-3.5 text-xs font-medium dark:border-slate-700"
            >
              Cancel
            </button>
            <button
              type="button"
              onClick={() => void applyBatchCategories()}
              className="h-9 rounded-lg bg-[var(--lumen-accent)] px-4 text-xs font-medium text-[var(--lumen-accent-fg)]"
            >
              Save categories
            </button>
          </>
        }
      >
        <div className="space-y-2">
          {categories.map((cat) => (
            <label key={cat.id} className="flex items-center gap-2.5 py-1 text-sm">
              <input
                type="checkbox"
                checked={batchSelectedCats.includes(cat.id!)}
                onChange={(e) => {
                  setBatchSelectedCats((prev) =>
                    e.target.checked ? [...prev, cat.id!] : prev.filter((id) => id !== cat.id!)
                  );
                }}
                className="h-4 w-4 rounded accent-[var(--lumen-accent)]"
              />
              {cat.name}
            </label>
          ))}
        </div>
      </Modal>
    </div>
  );
}
