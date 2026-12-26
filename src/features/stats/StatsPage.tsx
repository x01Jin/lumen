import { useMemo } from 'react';
import { useNavigate } from 'react-router-dom';
import { useLiveQuery } from 'dexie-react-hooks';
import dayjs from 'dayjs';
import { db } from '../../db';
import { useAppStore } from '../../app/store';
import { formatBytes } from '../../lib/chapter-utils';

export function StatsPage() {
  const navigate = useNavigate();
  const inactivityTimeoutSec = useAppStore((s) => s.settings.general.inactivityTimeoutSec);

  const stats = useLiveQuery(() => db.stats.toArray(), []) ?? [];
  const novels = useLiveQuery(() => db.novels.filter((n) => n.inLibrary).toArray(), []) ?? [];
  const chapters = useLiveQuery(() => db.chapters.toArray(), []) ?? [];
  const contents = useLiveQuery(() => db.chapterContent.toArray(), []) ?? [];
  const images = useLiveQuery(() => db.images.toArray(), []) ?? [];

  const totalSeconds = stats.reduce((sum, s) => sum + s.seconds, 0);
  const totalChaptersRead = chapters.filter((c) => c.read).length;
  const totalStorage =
    contents.reduce((sum, c) => sum + (c.byteSize || 0), 0) +
    images.reduce((sum, i) => sum + (i.byteSize || 0), 0);

  const last14Days = useMemo(() => {
    const byDay = new Map(stats.map((s) => [s.day, s]));
    const out: Array<{ day: string; label: string; minutes: number; chapters: number }> = [];
    for (let i = 13; i >= 0; i--) {
      const d = dayjs().subtract(i, 'day');
      const key = d.format('YYYY-MM-DD');
      const row = byDay.get(key);
      out.push({
        day: key,
        label: d.format('MMM D'),
        minutes: row ? Math.round(row.seconds / 60) : 0,
        chapters: row?.chapters ?? 0,
      });
    }
    return out;
  }, [stats]);

  // Calculate current daily reading streak (today or yesterday counts as active)
  const readingStreak = useMemo(() => {
    const activeDays = new Set(stats.filter((s) => s.seconds >= 60).map((s) => s.day));
    let streak = 0;
    let cursor = dayjs();
    if (!activeDays.has(cursor.format('YYYY-MM-DD'))) {
      cursor = cursor.subtract(1, 'day');
    }
    while (activeDays.has(cursor.format('YYYY-MM-DD'))) {
      streak++;
      cursor = cursor.subtract(1, 'day');
    }
    return streak;
  }, [stats]);

  const maxMinutes = Math.max(10, ...last14Days.map((d) => d.minutes));
  const avgDailyMinutes = Math.round(
    last14Days.reduce((sum, d) => sum + d.minutes, 0) / last14Days.length
  );

  const mostReadNovels = useMemo(() => {
    const readCounts = new Map<number, number>();
    const totalCounts = new Map<number, number>();
    for (const c of chapters) {
      totalCounts.set(c.novelId, (totalCounts.get(c.novelId) ?? 0) + 1);
      if (c.read) readCounts.set(c.novelId, (readCounts.get(c.novelId) ?? 0) + 1);
    }
    return novels
      .map((n) => ({
        novel: n,
        readChapters: readCounts.get(n.id!) ?? 0,
        totalChapters: totalCounts.get(n.id!) ?? 0,
      }))
      .sort((a, b) => b.readChapters - a.readChapters)
      .slice(0, 6);
  }, [novels, chapters]);

  const hours = Math.floor(totalSeconds / 3600);
  const mins = Math.floor((totalSeconds % 3600) / 60);

  return (
    <div className="mx-auto max-w-[1150px] space-y-6">
      <div>
        <h1 className="text-2xl font-bold tracking-tight text-slate-950 dark:text-white">
          Statistics
        </h1>
        <p className="mt-0.5 text-sm text-slate-600 dark:text-slate-400">
          Reading time pauses automatically after {inactivityTimeoutSec} seconds of inactivity.
        </p>
      </div>

      {/* KPI Strip */}
      <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-5">
        <div className="rounded-xl border border-slate-200 bg-white p-5 dark:border-slate-800 dark:bg-[#161b22]">
          <div className="text-xs font-medium text-slate-500">Total reading time</div>
          <div className="mt-2 font-mono text-2xl font-bold tabular-nums text-slate-950 dark:text-white">
            {hours}h {mins}m
          </div>
        </div>
        <div className="rounded-xl border border-slate-200 bg-white p-5 dark:border-slate-800 dark:bg-[#161b22]">
          <div className="text-xs font-medium text-slate-500">Reading streak</div>
          <div className="mt-2 font-mono text-2xl font-bold tabular-nums text-slate-950 dark:text-white">
            {readingStreak} {readingStreak === 1 ? 'day' : 'days'}
          </div>
        </div>
        <div className="rounded-xl border border-slate-200 bg-white p-5 dark:border-slate-800 dark:bg-[#161b22]">
          <div className="text-xs font-medium text-slate-500">Chapters read</div>
          <div className="mt-2 font-mono text-2xl font-bold tabular-nums text-slate-950 dark:text-white">
            {totalChaptersRead}
          </div>
        </div>
        <div className="rounded-xl border border-slate-200 bg-white p-5 dark:border-slate-800 dark:bg-[#161b22]">
          <div className="text-xs font-medium text-slate-500">Library size</div>
          <div className="mt-2 font-mono text-2xl font-bold tabular-nums text-slate-950 dark:text-white">
            {novels.length}
          </div>
        </div>
        <div className="rounded-xl border border-slate-200 bg-white p-5 dark:border-slate-800 dark:bg-[#161b22]">
          <div className="text-xs font-medium text-slate-500">Offline storage</div>
          <div className="mt-2 font-mono text-2xl font-bold tabular-nums text-slate-950 dark:text-white">
            {formatBytes(totalStorage)}
          </div>
        </div>
      </div>

      {/* Daily Reading Time Bar Chart */}
      <section className="rounded-xl border border-slate-200 bg-white p-5 dark:border-slate-800 dark:bg-[#161b22]">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div>
            <h2 className="text-sm font-semibold text-slate-950 dark:text-white">
              Reading Time (Last 14 Days)
            </h2>
            <p className="text-xs text-slate-500">Minutes actively reading per day</p>
          </div>
          <div className="flex items-center gap-3 font-mono text-xs text-slate-500 tabular-nums">
            <span>Avg {avgDailyMinutes} min/day</span>
            <span aria-hidden="true">·</span>
            <span>Peak {Math.max(...last14Days.map((d) => d.minutes))} min</span>
          </div>
        </div>

        <div className="mt-6 flex h-52 items-end gap-2">
          {last14Days.map((day) => {
            const pct = Math.max(3, Math.round((day.minutes / maxMinutes) * 100));
            return (
              <div key={day.day} className="group flex flex-1 flex-col items-center gap-1.5">
                <span className="h-4 font-mono text-[10px] text-slate-500 tabular-nums opacity-0 transition-opacity group-hover:opacity-100">
                  {day.minutes > 0 ? `${day.minutes}m` : ''}
                </span>
                <div className="flex h-36 w-full items-end">
                  <div
                    title={`${day.label}: ${day.minutes} min (${day.chapters} chapters)`}
                    className="w-full rounded-t bg-[var(--lumen-accent)] transition-all group-hover:opacity-100"
                    style={{
                      height: `${day.minutes > 0 ? pct : 3}%`,
                      opacity: day.minutes > 0 ? 0.88 : 0.16,
                    }}
                  />
                </div>
                <span className="font-mono text-[10px] text-slate-500 tabular-nums">
                  {day.label.split(' ')[1]}
                </span>
              </div>
            );
          })}
        </div>
      </section>

      {/* Most Read Novels */}
      <section className="rounded-xl border border-slate-200 bg-white p-5 dark:border-slate-800 dark:bg-[#161b22]">
        <h2 className="text-sm font-semibold text-slate-950 dark:text-white">Most Read Novels</h2>
        {mostReadNovels.length === 0 ? (
          <p className="mt-3 text-sm text-slate-500">No library novels tracked yet.</p>
        ) : (
          <div className="mt-3 divide-y divide-slate-200 dark:divide-slate-800">
            {mostReadNovels.map(({ novel, readChapters, totalChapters }) => {
              const pct = totalChapters > 0 ? Math.round((readChapters / totalChapters) * 100) : 0;
              return (
                <div key={novel.id} className="space-y-1.5 py-3 text-sm">
                  <div className="flex items-center justify-between gap-4">
                    <button
                      type="button"
                      onClick={() => navigate(`/novel/${novel.id}`)}
                      className="truncate text-left font-medium text-slate-900 hover:text-[var(--lumen-accent)] dark:text-slate-100"
                    >
                      {novel.customTitle || novel.name}
                    </button>
                    <span className="shrink-0 font-mono text-xs text-slate-500 tabular-nums">
                      {readChapters} / {totalChapters} read ({pct}%)
                    </span>
                  </div>
                  <div className="h-1.5 w-full overflow-hidden rounded-full bg-slate-100 dark:bg-slate-800">
                    <div
                      className="h-full rounded-full bg-[var(--lumen-accent)]"
                      style={{ width: `${pct}%` }}
                    />
                  </div>
                </div>
              );
            })}
          </div>
        )}
      </section>
    </div>
  );
}
