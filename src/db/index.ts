import Dexie, { type Table } from 'dexie';
import type {
  AppSettings,
  CachedImage,
  Category,
  Chapter,
  ChapterContent,
  DailyStat,
  DownloadTask,
  HistoryEntry,
  InstalledPlugin,
  Novel,
  NovelCategory,
  PluginRepo,
  PluginStoreEntry,
} from '../types';
import { DEFAULT_SETTINGS, mergeWithDefaultSettings } from './defaults';

export interface SettingsRow {
  key: string;
  value: unknown;
}

class LumenDatabase extends Dexie {
  repos!: Table<PluginRepo, string>;
  plugins!: Table<InstalledPlugin, string>;
  pluginStore!: Table<PluginStoreEntry, string>;
  novels!: Table<Novel, number>;
  chapters!: Table<Chapter, number>;
  chapterContent!: Table<ChapterContent, number>;
  images!: Table<CachedImage, string>;
  categories!: Table<Category, number>;
  novelCategories!: Table<NovelCategory, number>;
  history!: Table<HistoryEntry, number>;
  downloadQueue!: Table<DownloadTask, number>;
  stats!: Table<DailyStat, string>;
  settings!: Table<SettingsRow, string>;

  constructor() {
    super('lumen_reader_db');

    // Version 1: initial schema with compound uniqueness and non-HTML list separation
    this.version(1).stores({
      repos: 'id, url, addedAt',
      plugins: 'id, enabled, pinned, installedAt',
      pluginStore: 'key, pluginId',
      novels: '++id, &[pluginId+path], pluginId, inLibrary, isLocal, lastUpdatedAt, lastReadAt, addedAt',
      chapters: '++id, &[novelId+path], novelId, [novelId+position], foundAt, read, bookmarked, downloaded',
      chapterContent: 'chapterId',
      images: 'key, novelId, chapterId, createdAt',
      categories: '++id, name, sortOrder',
      novelCategories: '++id, &[novelId+categoryId], novelId, categoryId',
      history: '++id, &chapterId, novelId, readAt',
      downloadQueue: '++id, &chapterId, novelId, state, addedAt',
      stats: 'day',
      settings: 'key',
    });
  }
}

export const db = new LumenDatabase();

export async function loadSettings(): Promise<AppSettings> {
  const row = await db.settings.get('app_settings');
  if (!row || typeof row.value !== 'object' || row.value === null) {
    return structuredClone(DEFAULT_SETTINGS);
  }
  return mergeWithDefaultSettings(row.value as Partial<AppSettings>);
}

export async function saveSettings(next: AppSettings): Promise<void> {
  await db.settings.put({ key: 'app_settings', value: next });
}

export async function getPluginStorageValue(pluginId: string, itemKey: string): Promise<string | null> {
  const row = await db.pluginStore.get(`${pluginId}:${itemKey}`);
  return row ? row.value : null;
}

export async function setPluginStorageValue(pluginId: string, itemKey: string, value: string): Promise<void> {
  await db.pluginStore.put({
    key: `${pluginId}:${itemKey}`,
    pluginId,
    itemKey,
    value,
  });
}

export async function deletePluginStorageValue(pluginId: string, itemKey: string): Promise<void> {
  await db.pluginStore.delete(`${pluginId}:${itemKey}`);
}

export async function getAllPluginStorage(pluginId: string): Promise<Record<string, string>> {
  const rows = await db.pluginStore.where('pluginId').equals(pluginId).toArray();
  const out: Record<string, string> = {};
  for (const r of rows) {
    out[r.itemKey] = r.value;
  }
  return out;
}

export async function recordReadingStats(secondsDelta: number, chaptersDelta: number): Promise<void> {
  if (secondsDelta <= 0 && chaptersDelta <= 0) return;
  const now = new Date();
  const day = `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, '0')}-${String(now.getDate()).padStart(2, '0')}`;
  await db.transaction('rw', db.stats, async () => {
    const existing = await db.stats.get(day);
    if (existing) {
      await db.stats.put({
        day,
        seconds: existing.seconds + secondsDelta,
        chapters: existing.chapters + chaptersDelta,
      });
    } else {
      await db.stats.put({ day, seconds: secondsDelta, chapters: chaptersDelta });
    }
  });
}
