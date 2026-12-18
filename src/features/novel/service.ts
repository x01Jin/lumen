import { db } from '../../db';
import { pluginLoader } from '../../plugins/loader';
import { extractChapterNumber, normalizeStatus } from '../../lib/chapter-utils';
import { useAppStore } from '../../app/store';
import type { Chapter, Novel } from '../../types';

/**
 * Loads or creates a Novel record from a plugin + path, refreshing metadata and chapters.
 */
export async function fetchAndSyncNovel(
  pluginId: string,
  path: string,
  options: { forceRefresh?: boolean; signal?: AbortSignal } = {}
): Promise<{ novel: Novel; newChaptersCount: number }> {
  const existing = await db.novels.where('[pluginId+path]').equals([pluginId, path]).first();

  if (existing && !options.forceRefresh) {
    const chCount = await db.chapters.where('novelId').equals(existing.id!).count();
    if (chCount > 0 || existing.isLocal) {
      return { novel: existing, newChaptersCount: 0 };
    }
  }

  if (existing?.isLocal) {
    return { novel: existing, newChaptersCount: 0 };
  }

  const parsed = await pluginLoader.parseNovel(pluginId, path, options.signal);
  const now = Date.now();
  const genres = typeof parsed.genres === 'string'
    ? parsed.genres.split(',').map((g) => g.trim()).filter(Boolean)
    : Array.isArray(parsed.genres)
      ? parsed.genres.map((g) => String(g).trim()).filter(Boolean)
      : existing?.genres ?? [];

  let novelId: number;
  if (existing && existing.id !== undefined) {
    novelId = existing.id;
    await db.novels.update(novelId, {
      name: parsed.name || existing.name,
      cover: parsed.cover || existing.cover,
      author: parsed.author ?? existing.author,
      artist: parsed.artist ?? existing.artist,
      genres,
      summary: parsed.summary ?? existing.summary,
      status: normalizeStatus(parsed.status ?? existing.status),
      rating: typeof parsed.rating === 'number' ? parsed.rating : existing.rating,
      lastUpdatedAt: now,
      totalPages: parsed.totalPages ?? existing.totalPages,
    });
  } else {
    novelId = await db.novels.add({
      pluginId,
      path: parsed.path || path,
      name: parsed.name || path,
      cover: parsed.cover,
      author: parsed.author,
      artist: parsed.artist,
      genres,
      summary: parsed.summary,
      status: normalizeStatus(parsed.status),
      rating: parsed.rating,
      inLibrary: false,
      isLocal: false,
      addedAt: now,
      lastUpdatedAt: now,
      totalPages: parsed.totalPages,
    });
  }

  const incoming = parsed.chapters ?? [];
  const existingChapters = await db.chapters.where('novelId').equals(novelId).toArray();
  const byPath = new Map<string, Chapter>();
  for (const ch of existingChapters) {
    byPath.set(ch.path, ch);
  }

  let newChaptersCount = 0;
  const newChapterIds: number[] = [];

  await db.transaction('rw', db.chapters, async () => {
    for (let i = 0; i < incoming.length; i++) {
      const src = incoming[i];
      if (!src || !src.path) continue;
      const num = extractChapterNumber(src.name, src.chapterNumber);
      const prev = byPath.get(src.path);
      if (prev && prev.id !== undefined) {
        if (
          prev.name !== src.name ||
          prev.position !== i ||
          prev.number !== num ||
          prev.releaseTime !== (src.releaseTime ?? undefined)
        ) {
          await db.chapters.update(prev.id, {
            name: src.name || prev.name,
            number: num,
            position: i,
            releaseTime: src.releaseTime ?? undefined,
          });
        }
      } else {
        const addedId = await db.chapters.add({
          novelId,
          path: src.path,
          name: src.name || `Chapter ${i + 1}`,
          number: num,
          position: i,
          releaseTime: src.releaseTime ?? undefined,
          foundAt: now,
          read: false,
          progress: 0,
          bookmarked: false,
          downloaded: false,
        });
        newChaptersCount++;
        newChapterIds.push(addedId);
      }
    }
  });

  const updatedNovel = (await db.novels.get(novelId))!;

  // Auto-download new chapters if enabled and novel is in library
  const settings = useAppStore.getState().settings;
  if (
    updatedNovel.inLibrary &&
    settings.downloads.autoDownloadNewChapters &&
    newChapterIds.length > 0
  ) {
    const { downloadManager } = await import('../downloads/manager');
    await downloadManager.enqueue(novelId, newChapterIds);
  }

  return { novel: updatedNovel, newChaptersCount };
}

/**
 * Parallel library update with smart-skip filters and concurrency limit.
 */
export async function updateLibraryNovels(categoryId: number | 'all' = 'all'): Promise<void> {
  const store = useAppStore.getState();
  if (store.updateProgress.running) return;

  const {
    updateSkipCompleted,
    updateSkipNotStarted,
    updateSkipHasUnread,
    updateConcurrency,
  } = store.settings.library;

  let novels = await db.novels.filter((n) => n.inLibrary && !n.isLocal).toArray();

  if (categoryId !== 'all') {
    const links = await db.novelCategories.where('categoryId').equals(categoryId).toArray();
    const allowedIds = new Set(links.map((l) => l.novelId));
    novels = novels.filter((n) => n.id !== undefined && allowedIds.has(n.id));
  }

  // Apply smart-skip filters
  const filtered: Novel[] = [];
  for (const novel of novels) {
    if (updateSkipCompleted && novel.status === 'Completed') continue;
    const chs = await db.chapters.where('novelId').equals(novel.id!).toArray();
    const readCount = chs.filter((c) => c.read).length;
    const unreadCount = chs.length - readCount;
    if (updateSkipNotStarted && readCount === 0 && !novel.lastReadChapterId) continue;
    if (updateSkipHasUnread && unreadCount > 0) continue;
    filtered.push(novel);
  }

  if (filtered.length === 0) {
    store.addToast({ message: 'No eligible library novels to update.', variant: 'info' });
    return;
  }

  store.setUpdateProgress({
    running: true,
    total: filtered.length,
    completed: 0,
    currentNovel: filtered[0].customTitle || filtered[0].name,
    newChapters: 0,
    errors: 0,
  });

  let idx = 0;
  let completed = 0;
  let newChapters = 0;
  let errors = 0;

  const workerCount = Math.max(1, Math.min(updateConcurrency, filtered.length));
  const workers = Array.from({ length: workerCount }, async () => {
    while (idx < filtered.length) {
      const current = filtered[idx++];
      useAppStore.getState().setUpdateProgress({
        currentNovel: current.customTitle || current.name,
      });
      try {
        const res = await fetchAndSyncNovel(current.pluginId, current.path, {
          forceRefresh: true,
        });
        newChapters += res.newChaptersCount;
      } catch (err) {
        errors++;
        useAppStore
          .getState()
          .logDiagnostic(
            'error',
            `update:${current.pluginId}`,
            `Failed to update "${current.name}"`,
            err instanceof Error ? err.message : String(err)
          );
      } finally {
        completed++;
        useAppStore.getState().setUpdateProgress({ completed, newChapters, errors });
      }
    }
  });

  await Promise.all(workers);

  useAppStore.getState().setUpdateProgress({ running: false, currentNovel: '' });
  const msg = `Library update finished: ${newChapters} new chapter${newChapters === 1 ? '' : 's'}${errors > 0 ? ` (${errors} failed)` : ''}.`;
  useAppStore.getState().addToast({ message: msg, variant: errors > 0 ? 'warning' : 'success' });
  useAppStore.getState().announce(msg);
}
