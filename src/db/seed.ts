import { db } from './index';
import { DEMO_PLUGIN_ID, DEMO_PLUGIN_META, demoPlugin } from '../plugins/demo';
import { extractChapterNumber, normalizeStatus } from '../lib/chapter-utils';

/**
 * Ensures the built-in Demo plugin and Default category exist on first run,
 * and seeds two Demo novels into the library so the reader is immediately usable offline.
 */
export async function ensureInitialSeed(): Promise<void> {
  // Always ensure demo plugin record exists
  const existingDemo = await db.plugins.get(DEMO_PLUGIN_ID);
  if (!existingDemo) {
    await db.plugins.put({
      id: DEMO_PLUGIN_ID,
      meta: DEMO_PLUGIN_META,
      code: '// Built-in offline demo plugin',
      enabled: true,
      pinned: true,
      settings: { includeIllustratorNotes: true, catalogSort: 'popular' },
      installedAt: Date.now(),
      updatedAt: Date.now(),
    });
  }

  // Ensure default category exists on first boot
  const initialized = await db.settings.get('initial_seed_v1');
  if (initialized) return;

  let readingCatId: number;
  const existingCats = await db.categories.toArray();
  if (existingCats.length === 0) {
    readingCatId = await db.categories.add({ name: 'Reading', sortOrder: 0 });
    await db.categories.add({ name: 'Plan to Read', sortOrder: 1 });
    await db.categories.add({ name: 'Completed', sortOrder: 2 });
  } else {
    readingCatId = existingCats[0].id!;
  }

  // Seed two offline demo novels into the library for immediate zero-network use
  const demoPaths = ['clockwork-observatory', 'paper-crane-tea-house'];
  const now = Date.now();

  for (let idx = 0; idx < demoPaths.length; idx++) {
    const path = demoPaths[idx];
    const existing = await db.novels.where('[pluginId+path]').equals([DEMO_PLUGIN_ID, path]).first();
    if (existing) continue;

    const parsed = await demoPlugin.parseNovel(path);
    const genres = typeof parsed.genres === 'string'
      ? parsed.genres.split(',').map((g) => g.trim()).filter(Boolean)
      : Array.isArray(parsed.genres)
        ? parsed.genres
        : [];

    const novelId = await db.novels.add({
      pluginId: DEMO_PLUGIN_ID,
      path: parsed.path,
      name: parsed.name,
      cover: parsed.cover,
      author: parsed.author,
      artist: parsed.artist,
      genres,
      summary: parsed.summary,
      status: normalizeStatus(parsed.status),
      rating: parsed.rating,
      inLibrary: true,
      isLocal: false,
      addedAt: now - (idx + 1) * 3600_000,
      lastUpdatedAt: now - idx * 1800_000,
    });

    await db.novelCategories.add({
      novelId,
      categoryId: readingCatId,
    });

    const chapters = parsed.chapters || [];
    for (let i = 0; i < chapters.length; i++) {
      const ch = chapters[i];
      await db.chapters.add({
        novelId,
        path: ch.path,
        name: ch.name,
        number: extractChapterNumber(ch.name, ch.chapterNumber),
        position: i,
        releaseTime: ch.releaseTime || undefined,
        foundAt: now - (chapters.length - i) * 86_400_000,
        read: false,
        progress: 0,
        bookmarked: false,
        downloaded: false,
      });
    }
  }

  await db.settings.put({ key: 'initial_seed_v1', value: true });
}
