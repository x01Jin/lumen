import { useMemo, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { useLiveQuery } from 'dexie-react-hooks';
import dayjs from 'dayjs';
import { Check, Download, Play, RefreshCw } from 'lucide-react';
import { db } from '../../db';
import { useAppStore } from '../../app/store';
import { updateLibraryNovels } from '../novel/service';
import { downloadManager } from '../downloads/manager';
import { NovelCover } from '../../components/NovelCover';
import type { Chapter, Novel } from '../../types';

export function UpdatesPage() {
  const navigate = useNavigate();
  const updateProgress = useAppStore((s) => s.updateProgress);
  const dateFormat = useAppStore((s) => s.settings.general.dateFormat);
  const [unreadOnly, setUnreadOnly] = useState(false);

  const novels = useLiveQuery(() => db.novels.filter((n) => n.inLibrary).toArray(), []) ?? [];
  const chapters = useLiveQuery(() => db.chapters.orderBy('foundAt').reverse().limit(250).toArray(), []) ?? [];

  const grouped = useMemo(() => {
    const novelMap = new Map<number, Novel>();
    for (const n of novels) if (n.id !== undefined) novelMap.set(n.id, n);

    const groups = new Map<string, Array<{ chapter: Chapter; novel: Novel }>>();
    for (const ch of chapters) {
      if (unreadOnly && ch.read) continue;
      const novel = novelMap.get(ch.novelId);
      if (!novel) continue;
      const dayKey = dayjs(ch.foundAt).format(dateFormat);
      const arr = groups.get(dayKey) ?? [];
      arr.push({ chapter: ch, novel });
      groups.set(dayKey, arr);
    }
    return Array.from(groups.entries());
  }, [novels, chapters, dateFormat, unreadOnly]);

  return (
    <div className="mx-auto max-w-[1100px] space-y-5">
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div>
          <h1 className="text-2xl font-bold tracking-tight text-slate-950 dark:text-white">
            Updates
          </h1>
          <p className="mt-0.5 text-sm text-slate-600 dark:text-slate-400">
            Recently discovered chapters across novels in your library.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <div className="flex items-center gap-1 rounded-lg bg-slate-100 p-1 dark:bg-slate-900">
            <button
              type="button"
              aria-pressed={!unreadOnly}
              onClick={() => setUnreadOnly(false)}
              className={`h-7 rounded-md px-2.5 text-xs font-medium transition-colors ${
                !unreadOnly
                  ? 'bg-white text-slate-950 shadow-xs dark:bg-slate-800 dark:text-white'
                  : 'text-slate-600 dark:text-slate-400'
              }`}
            >
              All
            </button>
            <button
              type="button"
              aria-pressed={unreadOnly}
              onClick={() => setUnreadOnly(true)}
              className={`h-7 rounded-md px-2.5 text-xs font-medium transition-colors ${
                unreadOnly
                  ? 'bg-white text-slate-950 shadow-xs dark:bg-slate-800 dark:text-white'
                  : 'text-slate-600 dark:text-slate-400'
              }`}
            >
              Unread
            </button>
          </div>

          <button
            type="button"
            disabled={updateProgress.running}
            onClick={() => void updateLibraryNovels('all')}
            className="inline-flex h-9 items-center gap-1.5 rounded-lg bg-[var(--lumen-accent)] px-4 text-xs font-medium text-[var(--lumen-accent-fg)] disabled:opacity-50"
          >
            <RefreshCw className={`h-3.5 w-3.5 ${updateProgress.running ? 'animate-spin' : ''}`} />
            {updateProgress.running ? 'Checking...' : 'Check for updates'}
          </button>
        </div>
      </div>

      {grouped.length === 0 ? (
        <div className="rounded-xl border border-dashed border-slate-300 bg-white px-6 py-16 text-center dark:border-slate-800 dark:bg-[#161b22]">
          <h2 className="text-base font-semibold">
            {unreadOnly ? 'All caught up!' : 'No recent updates'}
          </h2>
          <p className="mt-1 text-sm text-slate-500">
            {unreadOnly
              ? 'You have read all recently discovered chapters.'
              : 'Add novels to your library and run an update check to see newly released chapters here.'}
          </p>
        </div>
      ) : (
        <div className="space-y-6">
          {grouped.map(([day, rows]) => (
            <section key={day} className="space-y-2">
              <h2 className="text-xs font-semibold text-slate-500 dark:text-slate-400">{day}</h2>
              <div className="divide-y divide-slate-200 overflow-hidden rounded-xl border border-slate-200 bg-white dark:divide-slate-800 dark:border-slate-800 dark:bg-[#161b22]">
                {rows.map(({ chapter, novel }) => {
                  const title = novel.customTitle || novel.name;
                  return (
                    <div
                      key={chapter.id}
                      className="flex items-center justify-between gap-4 px-4 py-3 hover:bg-slate-50/70 dark:hover:bg-slate-800/30"
                    >
                      <div className="flex min-w-0 flex-1 items-center gap-3">
                        <button
                          type="button"
                          onClick={() => navigate(`/novel/${novel.id}`)}
                          aria-label={`Open ${title}`}
                          className="w-9 shrink-0"
                        >
                          <NovelCover
                            src={novel.customCover || novel.cover}
                            title={title}
                            pluginId={novel.pluginId}
                          />
                        </button>
                        <div className="min-w-0">
                          <button
                            type="button"
                            onClick={() => navigate(`/novel/${novel.id}`)}
                            className="block truncate text-left text-xs font-medium text-slate-500 hover:text-[var(--lumen-accent)] dark:text-slate-400"
                          >
                            {title}
                          </button>
                          <button
                            type="button"
                            onClick={() => navigate(`/read/${novel.id}/${chapter.id}`)}
                            className={`flex items-center gap-2 truncate text-left text-sm font-semibold hover:text-[var(--lumen-accent)] ${
                              chapter.read ? 'text-slate-400' : 'text-slate-900 dark:text-white'
                            }`}
                          >
                            {!chapter.read && (
                              <span
                                aria-hidden="true"
                                className="h-1.5 w-1.5 shrink-0 rounded-full bg-[var(--lumen-accent)]"
                              />
                            )}
                            <span className="truncate">{chapter.name}</span>
                          </button>
                        </div>
                      </div>

                      <div className="flex shrink-0 items-center gap-1.5">
                        <button
                          type="button"
                          onClick={() => navigate(`/read/${novel.id}/${chapter.id}`)}
                          aria-label={`Read ${chapter.name} of ${title}`}
                          className="inline-flex h-8 items-center gap-1 rounded-lg border border-slate-200 px-2.5 text-xs font-medium text-slate-700 hover:bg-slate-100 dark:border-slate-700 dark:text-slate-200 dark:hover:bg-slate-800"
                        >
                          <Play className="h-3 w-3" />
                          Read
                        </button>
                        {!novel.isLocal && (
                          chapter.downloaded ? (
                            <span
                              aria-label="Downloaded offline"
                              className="inline-flex h-8 items-center gap-1 px-2 text-xs text-emerald-700 dark:text-emerald-400"
                            >
                              <Check className="h-3.5 w-3.5" />
                              Offline
                            </span>
                          ) : (
                            <button
                              type="button"
                              onClick={() => void downloadManager.enqueue(novel.id!, [chapter.id!])}
                              title="Download for offline reading"
                              aria-label={`Download ${chapter.name}`}
                              className="flex h-8 w-8 items-center justify-center rounded-lg border border-slate-200 text-slate-600 hover:bg-slate-100 dark:border-slate-700 dark:text-slate-300 dark:hover:bg-slate-800"
                            >
                              <Download className="h-3.5 w-3.5" />
                            </button>
                          )
                        )}
                      </div>
                    </div>
                  );
                })}
              </div>
            </section>
          ))}
        </div>
      )}
    </div>
  );
}
