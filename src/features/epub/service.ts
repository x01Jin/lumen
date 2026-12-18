import { db } from '../../db';
import { generateEpub3, parseEpubArchive } from '../../lib/epub';
import { extractChapterNumber } from '../../lib/chapter-utils';
import { platform } from '../../platform';
import { useAppStore } from '../../app/store';
import type { Chapter, Novel } from '../../types';

export async function importEpubFile(file: File): Promise<Novel> {
  const buf = await file.arrayBuffer();
  const parsed = await parseEpubArchive(buf);
  const now = Date.now();
  const path = `epub-${now}-${file.name.replace(/[^a-z0-9._-]/gi, '_')}`;

  let coverDataUrl: string | undefined;
  if (parsed.cover) {
    const blob = new Blob([parsed.cover.data.slice()], { type: parsed.cover.mimeType });
    coverDataUrl = await new Promise<string>((resolve) => {
      const reader = new FileReader();
      reader.onload = () => resolve(String(reader.result || ''));
      reader.readAsDataURL(blob);
    });
  }

  const novelId = await db.novels.add({
    pluginId: 'local',
    path,
    name: parsed.title,
    cover: coverDataUrl,
    author: parsed.author,
    genres: ['Local EPUB'],
    summary: parsed.summary || `Imported from ${file.name}`,
    status: 'Completed',
    inLibrary: true,
    isLocal: true,
    addedAt: now,
    lastUpdatedAt: now,
  });

  // Store embedded EPUB images in Dexie images table keyed by zip path
  const imgKeyMap = new Map<string, string>();
  for (let i = 0; i < parsed.images.length; i++) {
    const img = parsed.images[i];
    const key = `local:${novelId}:img:${i}`;
    const blob = new Blob([img.data.slice()], { type: img.mimeType });
    await db.images.put({
      key,
      novelId,
      blob,
      mimeType: img.mimeType,
      byteSize: blob.size,
      createdAt: now,
    });
    imgKeyMap.set(img.path, key);
  }

  for (let i = 0; i < parsed.chapters.length; i++) {
    const ch = parsed.chapters[i];
    let html = ch.html;
    for (const [zipPath, key] of imgKeyMap.entries()) {
      html = html.split(`lumen-img://${zipPath}`).join(`lumen-img://${key}`);
    }
    const chapterId = await db.chapters.add({
      novelId,
      path: `${path}/ch-${i + 1}`,
      name: ch.name,
      number: extractChapterNumber(ch.name, i + 1),
      position: i,
      foundAt: now,
      read: false,
      progress: 0,
      bookmarked: false,
      downloaded: true,
    });
    await db.chapterContent.put({
      chapterId,
      html,
      downloadedAt: now,
      byteSize: new TextEncoder().encode(html).byteLength,
    });
  }

  const novel = (await db.novels.get(novelId))!;
  useAppStore.getState().addToast({
    message: `Imported "${novel.name}" (${parsed.chapters.length} chapters)`,
    variant: 'success',
  });
  return novel;
}

export async function exportNovelToEpub(
  novel: Novel,
  chapters: Chapter[],
  onProgress?: (current: number, total: number) => void,
  signal?: AbortSignal
): Promise<void> {
  if (chapters.length === 0) {
    throw new Error('Select or download at least one chapter before exporting.');
  }

  const exportChapters: Array<{ id: number; title: string; number: number | null; html: string }> = [];
  const imageMap = new Map<string, { data: Uint8Array; mimeType: string }>();

  for (const ch of chapters) {
    if (!ch.id) continue;
    const content = await db.chapterContent.get(ch.id);
    if (!content) continue;

    // Collect referenced local images
    const imgMatches = content.html.matchAll(/lumen-img:\/\/([^"'\s>]+)/g);
    for (const match of imgMatches) {
      const key = match[1];
      const token = `lumen-img://${key}`;
      if (!imageMap.has(token)) {
        const cached = await db.images.get(key);
        if (cached) {
          const arr = new Uint8Array(await cached.blob.arrayBuffer());
          imageMap.set(token, { data: arr, mimeType: cached.mimeType });
        }
      }
    }

    exportChapters.push({
      id: ch.id,
      title: ch.name,
      number: ch.number,
      html: content.html,
    });
  }

  if (exportChapters.length === 0) {
    throw new Error('None of the selected chapters are downloaded offline yet.');
  }

  let cover: { data: Uint8Array; mimeType: string } | undefined;
  const coverSrc = novel.customCover || novel.cover;
  if (coverSrc && coverSrc.startsWith('data:image/')) {
    try {
      const resp = await fetch(coverSrc);
      const blob = await resp.blob();
      cover = {
        data: new Uint8Array(await blob.arrayBuffer()),
        mimeType: blob.type || 'image/png',
      };
    } catch {
      // Optional cover
    }
  }

  const bytes = await generateEpub3({
    title: novel.customTitle || novel.name,
    author: novel.author || 'Unknown',
    summary: novel.customSummary || novel.summary || '',
    cover,
    chapters: exportChapters,
    images: imageMap,
    onProgress,
    signal,
  });

  const safeName = (novel.customTitle || novel.name)
    .replace(/[^a-z0-9\s-_]/gi, '')
    .trim()
    .replace(/\s+/g, '_') || 'novel';
  const blob = new Blob([bytes.slice()], { type: 'application/epub+zip' });
  await platform.saveFile(`${safeName}.epub`, blob, 'application/epub+zip');
}
