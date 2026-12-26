import { useMemo, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { useLiveQuery } from 'dexie-react-hooks';
import dayjs from 'dayjs';
import { Play, Search, Trash2 } from 'lucide-react';
import { db } from '../../db';
import { useAppStore } from '../../app/store';
import { NovelCover } from '../../components/NovelCover';
import { Modal } from '../../components/Modal';
import type { Chapter, HistoryEntry, Novel } from '../../types';

export function HistoryPage() {
  const navigate = useNavigate();
  const dateFormat = useAppStore((s) => s.settings.general.dateFormat);
  const confirmDelete = useAppStore((s) => s.settings.general.confirmDelete);

  const [query, setQuery] = useState('');
  const [confirmClearOpen, setConfirmClearOpen] = useState(false);

  const entries = useLiveQuery(() => db.history.orderBy('readAt').reverse().toArray(), []) ?? [];
  const novels = useLiveQuery(() => db.novels.toArray(), []) ?? [];
  const chapters = useLiveQuery(() => db.chapters.toArray(), []) ?? [];

  const grouped = useMemo(() => {
    const nMap = new Map<number, Novel>();
    for (const n of novels) if (n.id !== undefined) nMap.set(n.id, n);
    const cMap = new Map<number, Chapter>();
    for (const c of chapters) if (c.id !== undefined) cMap.set(c.id, c);

    const q = query.trim().toLowerCase();
    const groups = new Map<string, Array<{ entry: HistoryEntry; novel: Novel; chapter: Chapter }>>();

    for (const entry of entries) {
      const novel = nMap.get(entry.novelId);
      const chapter = cMap.get(entry.chapterId);
      if (!novel || !chapter) continue;
      const title = novel.customTitle || novel.name;
      if (q && !title.toLowerCase().includes(q) && !chapter.name.toLowerCase().includes(q)) {
        continue;
      }
      const dayKey = dayjs(entry.readAt).format(dateFormat);
      const arr = groups.get(dayKey) ?? [];
      arr.push({ entry, novel, chapter });
      groups.set(dayKey, arr);
    }

    return Array.from(groups.entries());
  }, [entries, novels, chapters, query, dateFormat]);

  const handleClearAll = async () => {
    await db.history.clear();
    setConfirmClearOpen(false);
    useAppStore.getState().addToast({ message: 'Reading history cleared.', variant: 'info' });
  };

  return (
    <div className="mx-auto max-w-[1100px] space-y-5">
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div>
          <h1 className="text-2xl font-bold tracking-tight text-slate-950 dark:text-white">
            History
          </h1>
          <p className="mt-0.5 text-sm text-slate-600 dark:text-slate-400">
            Jump right back into chapters you read recently.
          </p>
        </div>

        <div className="flex items-center gap-2">
          <div className="relative">
            <Search className="pointer-events-none absolute top-1/2 left-2.5 h-3.5 w-3.5 -translate-y-1/2 text-slate-400" />
            <input
              type="search"
              value={query}
              onChange={(e) => setQuery(e.target.value)}
              placeholder="Filter history..."
              aria-label="Filter reading history"
              className="h-9 w-52 rounded-lg border border-slate-200 bg-white pr-3 pl-8 text-xs dark:border-slate-800 dark:bg-[#161b22]"
            />
          </div>
          {entries.length > 0 && (
            <button
              type="button"
              onClick={() => (confirmDelete ? setConfirmClearOpen(true) : void handleClearAll())}
              className="inline-flex h-9 items-center gap-1.5 rounded-lg border border-rose-200 bg-white px-3 text-xs font-medium text-rose-700 hover:bg-rose-50 dark:border-rose-900 dark:bg-[#161b22] dark:text-rose-400 dark:hover:bg-rose-950/40 dark:hover:text-rose-200"
            >
              <Trash2 className="h-3.5 w-3.5" />
              Clear all
            </button>
          )}
        </div>
      </div>

      {grouped.length === 0 ? (
        <div className="rounded-xl border border-dashed border-slate-300 bg-white px-6 py-16 text-center dark:border-slate-800 dark:bg-[#161b22]">
          <h2 className="text-base font-semibold">No reading history yet</h2>
          <p className="mt-1 text-sm text-slate-500">
            Chapters you open in the reader will appear here, grouped by day.
          </p>
          <button
            type="button"
            onClick={() => navigate('/')}
            className="mt-4 h-9 rounded-lg bg-[var(--lumen-accent)] px-4 text-xs font-medium text-[var(--lumen-accent-fg)]"
          >
            Open Library
          </button>
        </div>
      ) : (
        <div className="space-y-6">
          {grouped.map(([day, rows]) => (
            <section key={day} className="space-y-2">
              <h2 className="text-xs font-semibold text-slate-500 dark:text-slate-400">{day}</h2>
              <div className="divide-y divide-slate-200 overflow-hidden rounded-xl border border-slate-200 bg-white dark:divide-slate-800 dark:border-slate-800 dark:bg-[#161b22]">
                {rows.map(({ entry, novel, chapter }) => {
                  const title = novel.customTitle || novel.name;
                  return (
                    <div
                      key={entry.id}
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
                            className="block truncate text-left text-sm font-semibold text-slate-950 hover:text-[var(--lumen-accent)] dark:text-white"
                          >
                            {title}
                          </button>
                          <div className="flex flex-wrap items-center gap-x-2 text-xs text-slate-500 tabular-nums dark:text-slate-400">
                            <span className="truncate">{chapter.name}</span>
                            <span aria-hidden="true">·</span>
                            <span>{dayjs(entry.readAt).format('HH:mm')}</span>
                            <span aria-hidden="true">·</span>
                            <span className="inline-flex items-center gap-1.5">
                              <span
                                aria-hidden="true"
                                className="inline-block h-1.5 w-12 overflow-hidden rounded-full bg-slate-200 dark:bg-slate-800"
                              >
                                <span
                                  className="block h-full rounded-full bg-[var(--lumen-accent)]"
                                  style={{ width: `${Math.round((chapter.progress || 0) * 100)}%` }}
                                />
                              </span>
                              <span>{Math.round((chapter.progress || 0) * 100)}%</span>
                            </span>
                          </div>
                        </div>
                      </div>

                      <div className="flex shrink-0 items-center gap-1.5">
                        <button
                          type="button"
                          onClick={() => navigate(`/read/${novel.id}/${chapter.id}`)}
                          aria-label={`Resume ${title}`}
                          className="inline-flex h-8 items-center gap-1.5 rounded-lg bg-[var(--lumen-accent-soft)] px-3 text-xs font-medium text-[var(--lumen-accent)]"
                        >
                          <Play className="h-3 w-3 fill-current" />
                          Resume
                        </button>
                        <button
                          type="button"
                          onClick={() => entry.id && void db.history.delete(entry.id)}
                          aria-label={`Remove ${chapter.name} from history`}
                          className="flex h-8 w-8 items-center justify-center rounded-lg text-slate-400 hover:bg-rose-50 hover:text-rose-600 dark:hover:bg-rose-950/40 dark:hover:text-rose-300"
                        >
                          <Trash2 className="h-3.5 w-3.5" />
                        </button>
                      </div>
                    </div>
                  );
                })}
              </div>
            </section>
          ))}
        </div>
      )}

      <Modal
        open={confirmClearOpen}
        onClose={() => setConfirmClearOpen(false)}
        title="Clear reading history?"
        description="This removes your history timeline. Your chapter read status and bookmarks will remain intact."
        footer={
          <>
            <button
              type="button"
              onClick={() => setConfirmClearOpen(false)}
              className="h-9 rounded-lg border border-slate-200 px-3.5 text-xs font-medium dark:border-slate-700"
            >
              Cancel
            </button>
            <button
              type="button"
              onClick={() => void handleClearAll()}
              className="h-9 rounded-lg bg-rose-600 px-4 text-xs font-medium text-white"
            >
              Clear history
            </button>
          </>
        }
      >
        <p className="text-sm text-slate-600 dark:text-slate-300">
          Are you sure you want to remove all {entries.length} history entries?
        </p>
      </Modal>
    </div>
  );
}
