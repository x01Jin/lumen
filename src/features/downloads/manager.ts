import { db } from '../../db';
import { pluginLoader } from '../../plugins/loader';
import { extractImageUrls, plainTextToHtmlFallback } from './image-helper';
import { platform } from '../../platform';
import { useAppStore } from '../../app/store';
import type { DownloadTask } from '../../types';

const MAX_RETRIES = 3;

class DownloadManager {
  private active = new Map<number, AbortController>();
  private pumping = false;
  private lastRequestAt = 0;

  async init(): Promise<void> {
    // Resume any interrupted downloading tasks back to queued after reload
    const stale = await db.downloadQueue.where('state').equals('downloading').toArray();
    for (const task of stale) {
      if (task.id !== undefined) {
        await db.downloadQueue.update(task.id, { state: 'queued' });
      }
    }
    void this.pump();
  }

  async enqueue(novelId: number, chapterIds: number[]): Promise<number> {
    let added = 0;
    const now = Date.now();
    for (const chapterId of chapterIds) {
      const ch = await db.chapters.get(chapterId);
      if (!ch || ch.downloaded) continue;
      const existing = await db.downloadQueue.where('chapterId').equals(chapterId).first();
      if (existing) {
        if (existing.state === 'failed' || existing.state === 'paused') {
          await db.downloadQueue.update(existing.id!, {
            state: 'queued',
            attempts: 0,
            error: undefined,
          });
          added++;
        }
        continue;
      }
      await db.downloadQueue.add({
        chapterId,
        novelId,
        state: 'queued',
        attempts: 0,
        addedAt: now + added,
      });
      added++;
    }
    if (added > 0) {
      useAppStore.getState().announce(`Queued ${added} chapter${added === 1 ? '' : 's'} for download`);
      void this.pump();
    }
    return added;
  }

  pauseAll(): void {
    useAppStore.getState().setDownloadsPaused(true);
    for (const [taskId, ctrl] of this.active.entries()) {
      ctrl.abort();
      this.active.delete(taskId);
    }
    void db.downloadQueue
      .where('state')
      .anyOf('queued', 'downloading')
      .modify({ state: 'paused' });
  }

  async resumeAll(): Promise<void> {
    useAppStore.getState().setDownloadsPaused(false);
    await db.downloadQueue.where('state').equals('paused').modify({ state: 'queued' });
    void this.pump();
  }

  async cancelTask(taskId: number): Promise<void> {
    const ctrl = this.active.get(taskId);
    if (ctrl) {
      ctrl.abort();
      this.active.delete(taskId);
    }
    await db.downloadQueue.delete(taskId);
    void this.pump();
  }

  async retryTask(taskId: number): Promise<void> {
    await db.downloadQueue.update(taskId, { state: 'queued', attempts: 0, error: undefined });
    void this.pump();
  }

  async clearCompleted(): Promise<void> {
    await db.downloadQueue.where('state').equals('completed').delete();
  }

  async deleteChapterDownload(chapterId: number): Promise<void> {
    await db.transaction('rw', [db.chapterContent, db.images, db.chapters, db.downloadQueue], async () => {
      await db.chapterContent.delete(chapterId);
      await db.images.where('chapterId').equals(chapterId).delete();
      await db.chapters.update(chapterId, { downloaded: false });
      await db.downloadQueue.where('chapterId').equals(chapterId).delete();
    });
  }

  async deleteNovelDownloads(novelId: number): Promise<void> {
    const chapters = await db.chapters.where('novelId').equals(novelId).toArray();
    const chIds = chapters.map((c) => c.id!).filter(Boolean);
    await db.transaction('rw', [db.chapterContent, db.images, db.chapters, db.downloadQueue], async () => {
      await db.chapterContent.bulkDelete(chIds);
      await db.images.where('novelId').equals(novelId).delete();
      for (const id of chIds) {
        await db.chapters.update(id, { downloaded: false });
      }
      await db.downloadQueue.where('novelId').equals(novelId).delete();
    });
  }

  private async pump(): Promise<void> {
    if (this.pumping) return;
    this.pumping = true;
    try {
      while (!useAppStore.getState().downloadsPaused) {
        const concurrency = Math.max(1, useAppStore.getState().settings.downloads.concurrency);
        if (this.active.size >= concurrency) break;

        const next = await db.downloadQueue
          .where('state')
          .equals('queued')
          .sortBy('addedAt')
          .then((list) => list[0]);

        if (!next || next.id === undefined) break;

        await db.downloadQueue.update(next.id, { state: 'downloading' });
        const ctrl = new AbortController();
        this.active.set(next.id, ctrl);
        void this.runTask(next, ctrl);
      }
    } finally {
      this.pumping = false;
    }
  }

  private async waitCooldown(cooldownMs: number, signal: AbortSignal): Promise<void> {
    if (cooldownMs <= 0) return;
    const elapsed = Date.now() - this.lastRequestAt;
    const wait = Math.max(0, cooldownMs - elapsed);
    this.lastRequestAt = Date.now() + wait;
    if (wait === 0) return;
    await new Promise<void>((resolve, reject) => {
      const t = setTimeout(resolve, wait);
      signal.addEventListener(
        'abort',
        () => {
          clearTimeout(t);
          reject(new Error('Paused'));
        },
        { once: true }
      );
    });
  }

  private async runTask(task: DownloadTask, ctrl: AbortController): Promise<void> {
    const taskId = task.id!;
    try {
      const settings = useAppStore.getState().settings;
      await this.waitCooldown(settings.downloads.cooldownMs, ctrl.signal);

      const chapter = await db.chapters.get(task.chapterId);
      const novel = await db.novels.get(task.novelId);
      if (!chapter || !novel) {
        await db.downloadQueue.delete(taskId);
        return;
      }

      const rawHtml = await pluginLoader.parseChapter(novel.pluginId, chapter.path, ctrl.signal);
      let html = plainTextToHtmlFallback(rawHtml);

      // Download remote and inline images into Dexie blobs so chapter renders 100% offline
      const plugin = await db.plugins.get(novel.pluginId);
      const baseUrl = plugin?.meta.site || undefined;
      const imgHeaders = pluginLoader.getCachedImageHeaders(novel.pluginId);
      const proxyBase = settings.advanced.proxyBaseUrl;

      const imageSources = extractImageUrls(html, baseUrl);
      for (let i = 0; i < imageSources.length; i++) {
        if (ctrl.signal.aborted) throw new Error('Paused');
        const { raw, resolved } = imageSources[i];
        const key = `ch:${chapter.id}:img:${i}`;
        try {
          let blob: Blob;
          if (resolved.startsWith('data:image/')) {
            const resp = await fetch(resolved);
            blob = await resp.blob();
          } else {
            const proxyUrl = platform.getProxyImageUrl(resolved, imgHeaders, proxyBase);
            const resp = await fetch(proxyUrl, { signal: ctrl.signal });
            if (!resp.ok) continue;
            blob = await resp.blob();
          }
          await db.images.put({
            key,
            novelId: novel.id,
            chapterId: chapter.id,
            blob,
            mimeType: blob.type || 'image/jpeg',
            byteSize: blob.size,
            createdAt: Date.now(),
          });
          html = html.split(raw).join(`lumen-img://${key}`);
        } catch {
          // Keep original src if a single decorative image fails
        }
      }

      const byteSize = new TextEncoder().encode(html).byteLength;
      await db.transaction('rw', [db.chapterContent, db.chapters, db.downloadQueue], async () => {
        await db.chapterContent.put({
          chapterId: chapter.id!,
          html,
          downloadedAt: Date.now(),
          byteSize,
        });
        await db.chapters.update(chapter.id!, { downloaded: true });
        await db.downloadQueue.update(taskId, { state: 'completed', error: undefined });
      });

      // Enforce keepLastN policy if configured
      const keepLastN = settings.downloads.keepLastN;
      if (keepLastN > 0) {
        const downloadedChapters = (
          await db.chapters.where('novelId').equals(novel.id!).toArray()
        )
          .filter((c) => c.downloaded)
          .sort((a, b) => b.position - a.position);
        const toPrune = downloadedChapters.slice(keepLastN);
        for (const old of toPrune) {
          if (old.id !== undefined) {
            await this.deleteChapterDownload(old.id);
          }
        }
      }

      useAppStore.getState().announce(`Downloaded ${chapter.name}`);
    } catch (err) {
      if (ctrl.signal.aborted || useAppStore.getState().downloadsPaused) {
        const exists = await db.downloadQueue.get(taskId);
        if (exists) {
          await db.downloadQueue.update(taskId, { state: 'paused' });
        }
      } else {
        const message = err instanceof Error ? err.message : 'Download failed';
        const attempts = task.attempts + 1;
        useAppStore.getState().logDiagnostic('error', 'downloads', `Chapter download failed: ${message}`);

        if (attempts < MAX_RETRIES) {
          await db.downloadQueue.update(taskId, { state: 'paused', attempts, error: message });
          const backoffMs = Math.pow(2, attempts) * 1500;
          setTimeout(async () => {
            const current = await db.downloadQueue.get(taskId);
            if (current && current.state === 'paused' && !useAppStore.getState().downloadsPaused) {
              await db.downloadQueue.update(taskId, { state: 'queued' });
              void this.pump();
            }
          }, backoffMs);
        } else {
          await db.downloadQueue.update(taskId, { state: 'failed', attempts, error: message });
        }
      }
    } finally {
      this.active.delete(taskId);
      void this.pump();
    }
  }
}

export const downloadManager = new DownloadManager();
