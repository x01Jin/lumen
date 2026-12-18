import JSZip from 'jszip';
import { db, saveSettings } from '../../db';
import { mergeWithDefaultSettings } from '../../db/defaults';
import { platform } from '../../platform';
import { useAppStore } from '../../app/store';
import type {
  AppSettings,
  Category,
  Chapter,
  DailyStat,
  HistoryEntry,
  InstalledPlugin,
  Novel,
  NovelCategory,
  PluginRepo,
} from '../../types';

export interface LumenBackupPayload {
  schemaVersion: 1;
  exportedAt: number;
  repos: PluginRepo[];
  plugins: Array<Pick<InstalledPlugin, 'id' | 'meta' | 'enabled' | 'pinned' | 'settings' | 'customCookie' | 'customUserAgent' | 'customJsEnabled'>>;
  categories: Category[];
  novels: Novel[];
  chapters: Chapter[];
  novelCategories: NovelCategory[];
  history: HistoryEntry[];
  stats: DailyStat[];
  settings: AppSettings;
}

export async function createBackupPayload(): Promise<LumenBackupPayload> {
  const [repos, plugins, categories, novels, chapters, novelCategories, history, stats] =
    await Promise.all([
      db.repos.toArray(),
      db.plugins.toArray(),
      db.categories.toArray(),
      db.novels.toArray(),
      db.chapters.toArray(),
      db.novelCategories.toArray(),
      db.history.toArray(),
      db.stats.toArray(),
    ]);

  return {
    schemaVersion: 1,
    exportedAt: Date.now(),
    repos,
    plugins: plugins.map((p) => ({
      id: p.id,
      meta: p.meta,
      enabled: p.enabled,
      pinned: p.pinned,
      settings: p.settings,
      customCookie: p.customCookie,
      customUserAgent: p.customUserAgent,
      customJsEnabled: p.customJsEnabled,
    })),
    categories,
    novels,
    chapters,
    novelCategories,
    history,
    stats,
    settings: useAppStore.getState().settings,
  };
}

export async function exportBackup(includeDownloadsZip: boolean): Promise<void> {
  const payload = await createBackupPayload();
  const stamp = new Date().toISOString().slice(0, 10);

  if (!includeDownloadsZip) {
    const json = JSON.stringify(payload, null, 2);
    await platform.saveFile(`lumen-backup-${stamp}.json`, json, 'application/json');
    return;
  }

  const zip = new JSZip();
  zip.file('backup.json', JSON.stringify(payload, null, 2));
  const contents = await db.chapterContent.toArray();
  zip.file('downloads/chapters.json', JSON.stringify(contents));
  const images = await db.images.toArray();
  const imgMeta: Array<{ key: string; novelId?: number; chapterId?: number; mimeType: string; file: string }> = [];
  for (let i = 0; i < images.length; i++) {
    const img = images[i];
    const file = `downloads/img-${i}.bin`;
    zip.file(file, await img.blob.arrayBuffer());
    imgMeta.push({
      key: img.key,
      novelId: img.novelId,
      chapterId: img.chapterId,
      mimeType: img.mimeType,
      file,
    });
  }
  zip.file('downloads/images.json', JSON.stringify(imgMeta));
  const blob = await zip.generateAsync({ type: 'blob', compression: 'DEFLATE' });
  await platform.saveFile(`lumen-backup-full-${stamp}.zip`, blob, 'application/zip');
}

export async function restoreBackupFile(
  file: File,
  mode: 'merge' | 'replace'
): Promise<{ novelsRestored: number; chaptersRestored: number }> {
  let payload: LumenBackupPayload;
  let zip: JSZip | null = null;

  if (file.name.toLowerCase().endsWith('.zip')) {
    zip = await JSZip.loadAsync(await file.arrayBuffer());
    const jsonFile = zip.file('backup.json');
    if (!jsonFile) throw new Error('Backup ZIP is missing backup.json');
    payload = JSON.parse(await jsonFile.async('string')) as LumenBackupPayload;
  } else {
    payload = JSON.parse(await file.text()) as LumenBackupPayload;
  }

  if (!payload || payload.schemaVersion !== 1 || !Array.isArray(payload.novels)) {
    throw new Error('Unrecognized or invalid Lumen backup file');
  }

  if (mode === 'replace') {
    await db.transaction(
      'rw',
      [
        db.repos,
        db.categories,
        db.novels,
        db.chapters,
        db.chapterContent,
        db.images,
        db.novelCategories,
        db.history,
        db.stats,
      ],
      async () => {
        await db.repos.clear();
        await db.categories.clear();
        await db.novels.clear();
        await db.chapters.clear();
        await db.chapterContent.clear();
        await db.images.clear();
        await db.novelCategories.clear();
        await db.history.clear();
        await db.stats.clear();
      }
    );
  }

  // Restore repos
  for (const repo of payload.repos || []) {
    await db.repos.put(repo);
  }

  // Merge plugin settings for installed plugins
  for (const p of payload.plugins || []) {
    const existing = await db.plugins.get(p.id);
    if (existing) {
      await db.plugins.update(p.id, {
        enabled: p.enabled,
        pinned: p.pinned,
        settings: p.settings,
        customCookie: p.customCookie,
        customUserAgent: p.customUserAgent,
      });
    }
  }

  // Restore categories with oldId -> newId mapping
  const catIdMap = new Map<number, number>();
  for (const cat of payload.categories || []) {
    const existing = await db.categories.where('name').equals(cat.name).first();
    if (existing && existing.id !== undefined) {
      if (cat.id !== undefined) catIdMap.set(cat.id, existing.id);
    } else {
      const newId = await db.categories.add({ name: cat.name, sortOrder: cat.sortOrder });
      if (cat.id !== undefined) catIdMap.set(cat.id, newId);
    }
  }

  // Restore novels with oldId -> newId mapping
  const novelIdMap = new Map<number, number>();
  let novelsRestored = 0;
  for (const novel of payload.novels || []) {
    const existing = await db.novels
      .where('[pluginId+path]')
      .equals([novel.pluginId, novel.path])
      .first();
    if (existing && existing.id !== undefined) {
      if (novel.id !== undefined) novelIdMap.set(novel.id, existing.id);
      await db.novels.update(existing.id, {
        inLibrary: novel.inLibrary || existing.inLibrary,
        customTitle: novel.customTitle ?? existing.customTitle,
        customCover: novel.customCover ?? existing.customCover,
        customSummary: novel.customSummary ?? existing.customSummary,
      });
      novelsRestored++;
    } else {
      const copy = { ...novel };
      delete copy.id;
      const newId = await db.novels.add(copy);
      if (novel.id !== undefined) novelIdMap.set(novel.id, newId);
      novelsRestored++;
    }
  }

  // Restore novel-category links
  for (const link of payload.novelCategories || []) {
    const mappedNovel = novelIdMap.get(link.novelId);
    const mappedCat = catIdMap.get(link.categoryId);
    if (!mappedNovel || !mappedCat) continue;
    const exists = await db.novelCategories
      .where('[novelId+categoryId]')
      .equals([mappedNovel, mappedCat])
      .first();
    if (!exists) {
      await db.novelCategories.add({ novelId: mappedNovel, categoryId: mappedCat });
    }
  }

  // Restore chapters with oldId -> newId mapping
  const chapterIdMap = new Map<number, number>();
  let chaptersRestored = 0;
  for (const ch of payload.chapters || []) {
    const mappedNovel = novelIdMap.get(ch.novelId);
    if (!mappedNovel) continue;
    const existing = await db.chapters
      .where('[novelId+path]')
      .equals([mappedNovel, ch.path])
      .first();
    if (existing && existing.id !== undefined) {
      if (ch.id !== undefined) chapterIdMap.set(ch.id, existing.id);
      await db.chapters.update(existing.id, {
        read: ch.read || existing.read,
        readAt: ch.readAt ?? existing.readAt,
        progress: Math.max(ch.progress || 0, existing.progress || 0),
        bookmarked: ch.bookmarked || existing.bookmarked,
      });
      chaptersRestored++;
    } else {
      const copy = { ...ch, novelId: mappedNovel, downloaded: Boolean(zip && ch.downloaded) };
      delete copy.id;
      const newId = await db.chapters.add(copy);
      if (ch.id !== undefined) chapterIdMap.set(ch.id, newId);
      chaptersRestored++;
    }
  }

  // Update novel.lastReadChapterId with remapped IDs
  for (const novel of payload.novels || []) {
    if (novel.id !== undefined && novel.lastReadChapterId !== undefined) {
      const newNovelId = novelIdMap.get(novel.id);
      const newChId = chapterIdMap.get(novel.lastReadChapterId);
      if (newNovelId && newChId) {
        await db.novels.update(newNovelId, { lastReadChapterId: newChId });
      }
    }
  }

  // Restore history
  for (const h of payload.history || []) {
    const newNovelId = novelIdMap.get(h.novelId);
    const newChId = chapterIdMap.get(h.chapterId);
    if (!newNovelId || !newChId) continue;
    const exists = await db.history.where('chapterId').equals(newChId).first();
    if (exists && exists.id !== undefined) {
      await db.history.update(exists.id, { readAt: Math.max(exists.readAt, h.readAt) });
    } else {
      await db.history.add({ chapterId: newChId, novelId: newNovelId, readAt: h.readAt });
    }
  }

  // Restore stats
  for (const s of payload.stats || []) {
    const existing = await db.stats.get(s.day);
    if (existing && mode === 'merge') {
      await db.stats.put({
        day: s.day,
        seconds: Math.max(existing.seconds, s.seconds),
        chapters: Math.max(existing.chapters, s.chapters),
      });
    } else {
      await db.stats.put(s);
    }
  }

  // Optional ZIP downloaded chapter content + images
  if (zip) {
    const chFile = zip.file('downloads/chapters.json');
    if (chFile) {
      const items = JSON.parse(await chFile.async('string')) as Array<{
        chapterId: number;
        html: string;
        downloadedAt: number;
        byteSize: number;
      }>;
      for (const item of items) {
        const mappedCh = chapterIdMap.get(item.chapterId);
        if (!mappedCh) continue;
        await db.chapterContent.put({ ...item, chapterId: mappedCh });
        await db.chapters.update(mappedCh, { downloaded: true });
      }
    }
    const imgFile = zip.file('downloads/images.json');
    if (imgFile) {
      const meta = JSON.parse(await imgFile.async('string')) as Array<{
        key: string;
        novelId?: number;
        chapterId?: number;
        mimeType: string;
        file: string;
      }>;
      for (const m of meta) {
        const bin = zip.file(m.file);
        if (!bin) continue;
        const arr = await bin.async('uint8array');
        const blob = new Blob([arr.slice()], { type: m.mimeType });
        await db.images.put({
          key: m.key,
          novelId: m.novelId ? novelIdMap.get(m.novelId) : undefined,
          chapterId: m.chapterId ? chapterIdMap.get(m.chapterId) : undefined,
          blob,
          mimeType: m.mimeType,
          byteSize: blob.size,
          createdAt: Date.now(),
        });
      }
    }
  }

  if (payload.settings) {
    const merged = mergeWithDefaultSettings(payload.settings);
    await saveSettings(merged);
    await useAppStore.getState().replaceSettings(merged);
  }

  return { novelsRestored, chaptersRestored };
}
