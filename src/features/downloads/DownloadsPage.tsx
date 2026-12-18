import { useMemo } from 'react';
import { useNavigate } from 'react-router-dom';
import { useLiveQuery } from 'dexie-react-hooks';
import {
  CheckCircle2,
  Pause,
  Play,
  RotateCcw,
  Trash2,
  X,
} from 'lucide-react';
import { db } from '../../db';
import { useAppStore } from '../../app/store';
import { downloadManager } from './manager';
import { formatBytes } from '../../lib/chapter-utils';
import type { Chapter, Novel } from '../../types';

export function DownloadsPage() {
  const navigate = useNavigate();
  const paused = useAppStore((s) => s.downloadsPaused);

  const queue = useLiveQuery(() => db.downloadQueue.orderBy('addedAt').toArray(), []) ?? [];
  const novels = useLiveQuery(() => db.novels.toArray(), []) ?? [];
  const chapters = useLiveQuery(() => db.chapters.toArray(), []) ?? [];
  const contents = useLiveQuery(() => db.chapterContent.toArray(), []) ?? [];
  const images = useLiveQuery(() => db.images.toArray(), []) ?? [];

  const novelMap = useMemo(() => {
    const m = new Map<number, Novel>();
    for (const n of novels) if (n.id !== undefined) m.set(n.id, n);
    return m;
  }, [novels]);

  const chapterMap = useMemo(() => {
    const m = new Map<number, Chapter>();
    for (const c of chapters) if (c.id !== undefined) m.set(c.id, c);
    return m;
  }, [chapters]);

  const storageByNovel = useMemo(() => {
    const map = new Map<number, { novel: Novel; chapters: number; bytes: number }>();
    for (const content of contents) {
      const ch = chapterMap.get(content.chapterId);
      if (!ch) continue;
      const novel = novelMap.get(ch.novelId);
      if (!novel || novel.id === undefined) continue;
      const cur = map.get(novel.id) ?? { novel, chapters: 0, bytes: 0 };
      cur.chapters++;
      cur.bytes += content.byteSize || 0;
      map.set(novel.id, cur);
    }
    for (const img of images) {
      if (!img.novelId) continue;
      const entry = map.get(img.novelId);
      if (entry) entry.bytes += img.byteSize || 0;
    }
    return Array.from(map.values()).sort((a, b) => b.bytes - a.bytes);
  }, [contents, images, chapterMap, novelMap]);

  const totalBytes = storageByNovel.reduce((sum, x) => sum + x.bytes, 0);
  const completedCount = queue.filter((t) => t.state === 'completed').length;

  return (
    <div className="mx-auto max-w-[1100px] space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div>
          <h1 className="text-2xl font-bold tracking-tight text-slate-950 dark:text-white">
            Downloads
          </h1>
          <p className="mt-0.5 text-sm text-slate-600 tabular-nums dark:text-slate-400">
            {queue.length} queued/recent tasks · {formatBytes(totalBytes)} stored offline
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          {paused ? (
            <button
              type="button"
              onClick={() => void downloadManager.resumeAll()}
              className="inline-flex h-9 items-center gap-1.5 rounded-lg bg-[var(--lumen-accent)] px-3.5 text-xs font-medium text-[var(--lumen-accent-fg)]"
            >
              <Play className="h-3.5 w-3.5" />
              Resume all
            </button>
          ) : (
            <button
              type="button"
              onClick={() => downloadManager.pauseAll()}
              className="inline-flex h-9 items-center gap-1.5 rounded-lg border border-slate-200 bg-white px-3.5 text-xs font-medium text-slate-700 dark:border-slate-800 dark:bg-[#161b22] dark:text-slate-200"
            >
              <Pause className="h-3.5 w-3.5" />
              Pause all
            </button>
          )}

          {completedCount > 0 && (
            <button
              type="button"
              onClick={() => void downloadManager.clearCompleted()}
              className="inline-flex h-9 items-center gap-1.5 rounded-lg border border-slate-200 bg-white px-3.5 text-xs font-medium text-slate-700 dark:border-slate-800 dark:bg-[#161b22] dark:text-slate-200"
            >
              <CheckCircle2 className="h-3.5 w-3.5" />
              Clear completed ({completedCount})
            </button>
          )}
        </div>
      </div>

      {/* Live Download Queue */}
      <section className="space-y-2">
        <h2 className="text-sm font-semibold text-slate-900 dark:text-white">Active Queue</h2>
        {queue.length === 0 ? (
          <div className="rounded-xl border border-dashed border-slate-300 bg-white px-6 py-10 text-center text-sm text-slate-500 dark:border-slate-800 dark:bg-[#161b22]">
            Download queue is idle. Queue chapters from any novel page to read offline.
          </div>
        ) : (
          <div className="divide-y divide-slate-200 overflow-hidden rounded-xl border border-slate-200 bg-white dark:divide-slate-800 dark:border-slate-800 dark:bg-[#161b22]">
            {queue.map((task) => {
              const novel = novelMap.get(task.novelId);
              const chapter = chapterMap.get(task.chapterId);
              return (
                <div key={task.id} className="flex items-center justify-between gap-4 px-4 py-3 text-sm">
                  <div className="min-w-0 flex-1">
                    <div className="truncate font-medium text-slate-900 dark:text-white">
                      {chapter?.name || `Chapter #${task.chapterId}`}
                    </div>
                    <div className="mt-0.5 flex flex-wrap items-center gap-x-2 text-xs text-slate-500">
                      <span>{novel?.customTitle || novel?.name || `Novel #${task.novelId}`}</span>
                      <span aria-hidden="true">·</span>
                      <span
                        className={`font-medium capitalize ${
                          task.state === 'failed'
                            ? 'text-rose-600 dark:text-rose-400'
                            : task.state === 'completed'
                              ? 'text-emerald-700 dark:text-emerald-400'
                              : 'text-[var(--lumen-accent)]'
                        }`}
                      >
                        {task.state}
                      </span>
                      {task.error && (
                        <>
                          <span aria-hidden="true">·</span>
                          <span className="truncate text-rose-600 dark:text-rose-400">
                            {task.error}
                          </span>
                        </>
                      )}
                    </div>
                  </div>

                  <div className="flex shrink-0 items-center gap-1">
                    {(task.state === 'failed' || task.state === 'paused') && (
                      <button
                        type="button"
                        onClick={() => task.id && void downloadManager.retryTask(task.id)}
                        aria-label={`Retry downloading ${chapter?.name || 'chapter'}`}
                        className="flex h-8 w-8 items-center justify-center rounded-lg text-slate-500 hover:bg-slate-100 dark:hover:bg-slate-800"
                      >
                        <RotateCcw className="h-3.5 w-3.5" />
                      </button>
                    )}
                    <button
                      type="button"
                      onClick={() => task.id && void downloadManager.cancelTask(task.id)}
                      aria-label={`Cancel download task for ${chapter?.name || 'chapter'}`}
                      className="flex h-8 w-8 items-center justify-center rounded-lg text-slate-400 hover:bg-rose-50 hover:text-rose-600 dark:hover:bg-rose-950/40 dark:hover:text-rose-300"
                    >
                      <X className="h-4 w-4" />
                    </button>
                  </div>
                </div>
              );
            })}
          </div>
        )}
      </section>

      {/* Storage per Novel */}
      <section className="space-y-2">
        <h2 className="text-sm font-semibold text-slate-900 dark:text-white">Offline Storage by Novel</h2>
        {storageByNovel.length === 0 ? (
          <div className="rounded-xl border border-slate-200 bg-white px-6 py-8 text-center text-sm text-slate-500 dark:border-slate-800 dark:bg-[#161b22]">
            No offline chapters saved yet.
          </div>
        ) : (
          <div className="divide-y divide-slate-200 overflow-hidden rounded-xl border border-slate-200 bg-white dark:divide-slate-800 dark:border-slate-800 dark:bg-[#161b22]">
            {storageByNovel.map((row) => {
              const title = row.novel.customTitle || row.novel.name;
              return (
                <div key={row.novel.id} className="flex items-center justify-between gap-4 px-4 py-3">
                  <button
                    type="button"
                    onClick={() => navigate(`/novel/${row.novel.id}`)}
                    className="min-w-0 flex-1 text-left"
                  >
                    <div className="truncate text-sm font-semibold text-slate-900 hover:text-[var(--lumen-accent)] dark:text-white">
                      {title}
                    </div>
                    <div className="text-xs text-slate-500 tabular-nums">
                      {row.chapters} offline chapter{row.chapters === 1 ? '' : 's'} · {formatBytes(row.bytes)}
                    </div>
                  </button>
                  {!row.novel.isLocal && (
                    <button
                      type="button"
                      onClick={() => row.novel.id && void downloadManager.deleteNovelDownloads(row.novel.id)}
                      aria-label={`Delete offline downloads for ${title}`}
                      className="inline-flex h-8 items-center gap-1.5 rounded-lg border border-rose-200 px-3 text-xs font-medium text-rose-700 hover:bg-rose-50 dark:border-rose-900 dark:text-rose-400 dark:hover:bg-rose-950/40"
                    >
                      <Trash2 className="h-3.5 w-3.5" />
                      Delete
                    </button>
                  )}
                </div>
              );
            })}
          </div>
        )}
      </section>
    </div>
  );
}
