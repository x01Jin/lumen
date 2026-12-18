import { db } from '../db';
import type { PluginManifestItem, PluginRepo } from '../types';

const CACHE_KEY = 'plugin_catalog_cache_v1';

export interface PluginCatalogCache {
  repoSignature: string;
  items: PluginManifestItem[];
  updatedAt: number;
}

let memoryCache: PluginCatalogCache | null = null;

export function getPluginRepoSignature(
  repos: Array<Pick<PluginRepo, 'id' | 'url'>>
): string {
  return repos
    .map((repo) => `${encodeURIComponent(repo.id)}:${encodeURIComponent(repo.url)}`)
    .sort()
    .join('|');
}

function isCatalogCache(value: unknown): value is PluginCatalogCache {
  if (!value || typeof value !== 'object') return false;
  const candidate = value as Partial<PluginCatalogCache>;
  return (
    typeof candidate.repoSignature === 'string' &&
    typeof candidate.updatedAt === 'number' &&
    Array.isArray(candidate.items) &&
    candidate.items.every(
      (item) =>
        item &&
        typeof item.id === 'string' &&
        typeof item.name === 'string' &&
        typeof item.version === 'string' &&
        typeof item.url === 'string'
    )
  );
}

/** Last catalog saved or loaded during this renderer session. */
export function getPluginCatalogSnapshot(): PluginCatalogCache | null {
  return memoryCache;
}

/** Restore the catalog before the app renders routes, so counts never start at zero after a reload. */
export async function loadPluginCatalogCache(): Promise<PluginCatalogCache | null> {
  try {
    const row = await db.settings.get(CACHE_KEY);
    memoryCache = isCatalogCache(row?.value) ? row.value : null;
  } catch {
    memoryCache = null;
  }
  return memoryCache;
}

export async function savePluginCatalogCache(
  repos: Array<Pick<PluginRepo, 'id' | 'url'>>,
  items: PluginManifestItem[]
): Promise<PluginCatalogCache> {
  const cache: PluginCatalogCache = {
    repoSignature: getPluginRepoSignature(repos),
    items,
    updatedAt: Date.now(),
  };
  memoryCache = cache;
  await db.settings.put({ key: CACHE_KEY, value: cache });
  return cache;
}

export async function clearPluginCatalogCache(): Promise<void> {
  memoryCache = null;
  await db.settings.delete(CACHE_KEY);
}
