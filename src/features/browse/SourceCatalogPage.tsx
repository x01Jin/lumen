import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { useNavigate, useParams } from 'react-router-dom';
import { useLiveQuery } from 'dexie-react-hooks';
import {
  ArrowLeft,
  Check,
  Filter,
  LayoutGrid,
  List,
  RefreshCw,
  Search,
} from 'lucide-react';
import { db } from '../../db';
import { useAppStore } from '../../app/store';
import { PluginBlockedError, pluginLoader, type PluginRuntimeInfo } from '../../plugins/loader';
import { fetchAndSyncNovel } from '../novel/service';
import { NovelCover } from '../../components/NovelCover';
import { Modal } from '../../components/Modal';
import { BlockedSourceBanner } from '../../components/BlockedSourceBanner';
import type { NovelItem, PluginFilterDef, PluginFilters } from '../../types';

export function SourceCatalogPage() {
  const { pluginId: encodedId } = useParams<{ pluginId: string }>();
  const pluginId = encodedId ? decodeURIComponent(encodedId) : '';
  const navigate = useNavigate();
  const settings = useAppStore((s) => s.settings);
  const updateSettings = useAppStore((s) => s.updateSettings);

  const plugin = useLiveQuery(() => db.plugins.get(pluginId), [pluginId]);
  const libraryNovels =
    useLiveQuery(
      () => db.novels.where('pluginId').equals(pluginId).filter((n) => n.inLibrary).toArray(),
      [pluginId]
    ) ?? [];

  const inLibraryPaths = useMemo(
    () => new Set(libraryNovels.map((n) => n.path)),
    [libraryNovels]
  );

  const [mode, setMode] = useState<'popular' | 'latest' | 'search'>('popular');
  const [searchInput, setSearchInput] = useState('');
  const [activeSearch, setActiveSearch] = useState('');
  const [page, setPage] = useState(1);
  const [hasMore, setHasMore] = useState(true);
  const [items, setItems] = useState<NovelItem[]>([]);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [blockedInfo, setBlockedInfo] = useState<{ url?: string; message?: string } | null>(null);
  const [openingPath, setOpeningPath] = useState<string | null>(null);

  const [runtimeInfo, setRuntimeInfo] = useState<PluginRuntimeInfo | null>(null);
  const [filters, setFilters] = useState<PluginFilters>({});
  const [filterOpen, setFilterOpen] = useState(false);

  const sentinelRef = useRef<HTMLDivElement>(null);
  const abortRef = useRef<AbortController | null>(null);

  useEffect(() => {
    let alive = true;
    setRuntimeInfo(null);
    setFilters({});
    pluginLoader
      .getRuntimeInfo(pluginId)
      .then((info) => {
        if (!alive) return;
        setRuntimeInfo(info);
        if (info.filters) {
          setFilters(structuredClone(info.filters));
        }
      })
      .catch((err) => {
        if (!alive) return;
        const msg = err instanceof Error ? err.message : 'Failed to initialize plugin';
        setError(msg);
        useAppStore.getState().logDiagnostic('error', `plugin:${pluginId}`, msg);
      });
    return () => {
      alive = false;
    };
  }, [pluginId]);

  const loadPage = useCallback(
    async (pageToLoad: number, replace: boolean, activeFilters: PluginFilters) => {
      abortRef.current?.abort();
      const ctrl = new AbortController();
      abortRef.current = ctrl;

      setLoading(true);
      setError(null);
      setBlockedInfo(null);
      try {
        let fetched: NovelItem[];
        if (mode === 'search' && activeSearch.trim()) {
          fetched = await pluginLoader.searchNovels(pluginId, activeSearch.trim(), pageToLoad, ctrl.signal);
        } else {
          fetched = await pluginLoader.popularNovels(
            pluginId,
            pageToLoad,
            {
              showLatestNovels: mode === 'latest',
              filters: Object.keys(activeFilters).length > 0 ? activeFilters : undefined,
            },
            ctrl.signal
          );
        }
        if (ctrl.signal.aborted) return;
        setItems((prev) => {
          if (replace) return fetched;
          const seen = new Set(prev.map((x) => x.path));
          return [...prev, ...fetched.filter((x) => !seen.has(x.path))];
        });
        setPage(pageToLoad);
        setHasMore(fetched.length > 0);
      } catch (err) {
        if (ctrl.signal.aborted) return;
        setHasMore(false);
        if (err instanceof PluginBlockedError) {
          setBlockedInfo({ url: err.url || plugin?.meta.site, message: err.message });
        } else {
          const msg = err instanceof Error ? err.message : 'Failed to fetch novels';
          setError(msg);
          useAppStore.getState().logDiagnostic('error', `catalog:${pluginId}`, msg);
        }
      } finally {
        if (!ctrl.signal.aborted) setLoading(false);
      }
    },
    [pluginId, mode, activeSearch, plugin?.meta.site]
  );

  useEffect(() => {
    void loadPage(1, true, filters);
    return () => abortRef.current?.abort();
  }, [pluginId, mode, activeSearch]);

  // Infinite scroll observer (only when we already have items and no error/block)
  useEffect(() => {
    const el = sentinelRef.current;
    if (!el || !hasMore || loading || blockedInfo || error || items.length === 0) return;
    const obs = new IntersectionObserver(
      (entries) => {
        if (entries[0]?.isIntersecting && !loading && hasMore && !blockedInfo && !error) {
          void loadPage(page + 1, false, filters);
        }
      },
      { rootMargin: '240px' }
    );
    obs.observe(el);
    return () => obs.disconnect();
  }, [hasMore, loading, blockedInfo, error, items.length, page, filters, loadPage]);

  const handleOpenNovel = async (item: NovelItem) => {
    setOpeningPath(item.path);
    try {
      const { novel } = await fetchAndSyncNovel(pluginId, item.path);
      navigate(`/novel/${novel.id}`);
    } catch (err) {
      if (err instanceof PluginBlockedError) {
        setBlockedInfo({ url: err.url || plugin?.meta.site, message: err.message });
      } else {
        useAppStore.getState().addToast({
          message: err instanceof Error ? err.message : 'Failed to open novel',
          variant: 'error',
        });
      }
    } finally {
      setOpeningPath(null);
    }
  };

  const updateFilterValue = (key: string, value: PluginFilterDef['value']) => {
    setFilters((prev) => ({
      ...prev,
      [key]: { ...prev[key], value },
    }));
  };

  const viewMode = settings.browse.defaultView;
  const filterEntries = Object.entries(filters);

  return (
    <div className="mx-auto max-w-[1400px] space-y-5">
      {/* Header */}
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div className="flex items-center gap-3">
          <button
            type="button"
            onClick={() => navigate('/browse')}
            aria-label="Back to Browse"
            className="flex h-9 w-9 items-center justify-center rounded-lg border border-slate-200 bg-white text-slate-700 hover:bg-slate-50 hover:text-slate-950 dark:border-slate-800 dark:bg-[#161b22] dark:text-slate-200 dark:hover:bg-slate-800 dark:hover:text-white"
          >
            <ArrowLeft className="h-4 w-4" />
          </button>
          <div>
            <h1 className="text-xl font-bold tracking-tight text-slate-950 dark:text-white">
              {plugin?.meta.name || pluginId}
            </h1>
            <p className="text-xs text-slate-500 dark:text-slate-400">
              {plugin?.meta.lang || 'Source'} · v{plugin?.meta.version || '1.0'}
            </p>
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <div className="flex items-center gap-1 rounded-lg bg-slate-100 p-1 dark:bg-slate-900">
            <button
              type="button"
              aria-pressed={mode === 'popular'}
              onClick={() => {
                setActiveSearch('');
                setMode('popular');
              }}
              className={`h-7 rounded-md px-3 text-xs font-medium ${
                mode === 'popular'
                  ? 'bg-white text-slate-950 shadow-xs dark:bg-slate-800 dark:text-white'
                  : 'text-slate-600 dark:text-slate-400'
              }`}
            >
              Popular
            </button>
            <button
              type="button"
              aria-pressed={mode === 'latest'}
              onClick={() => {
                setActiveSearch('');
                setMode('latest');
              }}
              className={`h-7 rounded-md px-3 text-xs font-medium ${
                mode === 'latest'
                  ? 'bg-white text-slate-950 shadow-xs dark:bg-slate-800 dark:text-white'
                  : 'text-slate-600 dark:text-slate-400'
              }`}
            >
              Latest
            </button>
          </div>

          <form
            onSubmit={(e) => {
              e.preventDefault();
              if (searchInput.trim()) {
                setMode('search');
                setActiveSearch(searchInput.trim());
              } else {
                setActiveSearch('');
                setMode('popular');
              }
            }}
            className="relative flex items-center"
          >
            <Search className="pointer-events-none absolute left-2.5 h-3.5 w-3.5 text-slate-400" />
            <input
              type="search"
              value={searchInput}
              onChange={(e) => setSearchInput(e.target.value)}
              placeholder="Search this source..."
              aria-label="Search source catalog"
              className="h-9 w-52 rounded-lg border border-slate-200 bg-white pr-3 pl-8 text-xs dark:border-slate-800 dark:bg-[#161b22]"
            />
          </form>

          {filterEntries.length > 0 && (
            <button
              type="button"
              onClick={() => setFilterOpen(true)}
              className="inline-flex h-9 items-center gap-1.5 rounded-lg border border-slate-200 bg-white px-3 text-xs font-medium text-slate-700 hover:bg-slate-50 hover:text-slate-950 dark:border-slate-800 dark:bg-[#161b22] dark:text-slate-200 dark:hover:bg-slate-800 dark:hover:text-white"
            >
              <Filter className="h-3.5 w-3.5" aria-hidden="true" />
              Filters
            </button>
          )}

          <button
            type="button"
            aria-label={viewMode === 'grid' ? 'Switch to list view' : 'Switch to grid view'}
            onClick={() =>
              void updateSettings((s) => ({
                ...s,
                browse: { ...s.browse, defaultView: viewMode === 'grid' ? 'list' : 'grid' },
              }))
            }
            className="flex h-9 w-9 items-center justify-center rounded-lg border border-slate-200 bg-white text-slate-600 dark:border-slate-800 dark:bg-[#161b22] dark:text-slate-300"
          >
            {viewMode === 'grid' ? <List className="h-4 w-4" /> : <LayoutGrid className="h-4 w-4" />}
          </button>
        </div>
      </div>

      {/* Blocked Source UI */}
      {blockedInfo && (
        <BlockedSourceBanner
          pluginId={pluginId}
          targetUrl={blockedInfo.url}
          message={blockedInfo.message}
          onRetry={() => void loadPage(1, true, filters)}
        />
      )}

      {/* Error State */}
      {error && !blockedInfo && (
        <div
          role="alert"
          className="flex flex-wrap items-center justify-between gap-4 rounded-xl border border-rose-300 bg-rose-50 px-4 py-3 text-sm text-rose-900 dark:border-rose-800 dark:bg-rose-950/30 dark:text-rose-200"
        >
          <span>{error}</span>
          <button
            type="button"
            onClick={() => void loadPage(1, true, filters)}
            className="inline-flex h-8 items-center gap-1.5 rounded-lg bg-rose-700 px-3 text-xs font-medium text-white"
          >
            <RefreshCw className="h-3.5 w-3.5" />
            Retry
          </button>
        </div>
      )}

      {/* Catalog Results */}
      {items.length === 0 && !loading && !error && !blockedInfo ? (
        <div className="rounded-xl border border-dashed border-slate-300 bg-white px-6 py-14 text-center text-sm text-slate-500 dark:border-slate-800 dark:bg-[#161b22]">
          No novels returned for this view. Try switching between Popular/Latest or adjusting filters.
        </div>
      ) : viewMode === 'list' ? (
        <div className="divide-y divide-slate-200 overflow-hidden rounded-xl border border-slate-200 bg-white dark:divide-slate-800 dark:border-slate-800 dark:bg-[#161b22]">
          {items.map((item) => {
            const inLib = inLibraryPaths.has(item.path);
            return (
              <button
                key={item.path}
                type="button"
                disabled={openingPath === item.path}
                onClick={() => void handleOpenNovel(item)}
                className="flex w-full items-center justify-between gap-4 px-4 py-3 text-left hover:bg-slate-50 dark:hover:bg-slate-800/40"
              >
                <div className="flex min-w-0 items-center gap-3">
                  <div className="w-10 shrink-0">
                    <NovelCover src={item.cover} title={item.name} pluginId={pluginId} />
                  </div>
                  <span className="truncate text-sm font-medium text-slate-900 dark:text-slate-100">
                    {item.name}
                  </span>
                </div>
                {inLib && (
                  <span className="inline-flex shrink-0 items-center gap-1 text-xs font-medium text-emerald-700 dark:text-emerald-400">
                    <Check className="h-3.5 w-3.5" />
                    In library
                  </span>
                )}
              </button>
            );
          })}
        </div>
      ) : (
        <div className="grid grid-cols-2 gap-4 sm:grid-cols-3 md:grid-cols-4 lg:grid-cols-5 xl:grid-cols-6">
          {items.map((item) => {
            const inLib = inLibraryPaths.has(item.path);
            return (
              <button
                key={item.path}
                type="button"
                disabled={openingPath === item.path}
                onClick={() => void handleOpenNovel(item)}
                className="group relative flex flex-col text-left disabled:opacity-60"
              >
                <div className="relative w-full">
                  <NovelCover src={item.cover} title={item.name} pluginId={pluginId} />
                  {inLib && (
                    <span className="absolute top-2 left-2 rounded bg-emerald-700/90 px-1.5 py-0.5 text-[11px] font-semibold text-white">
                      In library
                    </span>
                  )}
                </div>
                <span className="mt-2 line-clamp-2 text-sm font-medium leading-snug text-slate-900 group-hover:text-[var(--lumen-accent)] dark:text-slate-100">
                  {openingPath === item.path ? 'Opening...' : item.name}
                </span>
              </button>
            );
          })}
        </div>
      )}

      {/* Loading / Infinite Scroll Sentinel */}
      <div ref={sentinelRef} className="flex justify-center py-4">
        {loading && <span className="text-xs text-slate-500">Loading catalog...</span>}
        {!loading && hasMore && items.length > 0 && (
          <button
            type="button"
            onClick={() => void loadPage(page + 1, false, filters)}
            className="h-9 rounded-lg border border-slate-200 bg-white px-4 text-xs font-medium text-slate-700 dark:border-slate-800 dark:bg-[#161b22] dark:text-slate-200"
          >
            Load more
          </button>
        )}
      </div>

      {/* Generic Plugin Filter Sheet */}
      <Modal
        open={filterOpen}
        onClose={() => setFilterOpen(false)}
        title="Source Filters"
        description={`Filters declared by ${plugin?.meta.name || pluginId}`}
        maxWidthClass="max-w-lg"
        footer={
          <>
            <button
              type="button"
              onClick={() => {
                if (runtimeInfo?.filters) {
                  setFilters(structuredClone(runtimeInfo.filters));
                }
              }}
              className="h-9 rounded-lg border border-slate-200 px-3 text-xs font-medium dark:border-slate-700"
            >
              Reset
            </button>
            <button
              type="button"
              onClick={() => {
                setFilterOpen(false);
                setMode('popular');
                void loadPage(1, true, filters);
              }}
              className="h-9 rounded-lg bg-[var(--lumen-accent)] px-4 text-xs font-medium text-[var(--lumen-accent-fg)]"
            >
              Apply filters
            </button>
          </>
        }
      >
        <div className="space-y-4">
          {filterEntries.map(([key, def]) => {
            const t = String(def.type);

            if (t === 'Picker') {
              return (
                <label key={key} className="block space-y-1 text-xs">
                  <span className="font-medium text-slate-700 dark:text-slate-300">{def.label}</span>
                  <select
                    value={String(def.value ?? '')}
                    onChange={(e) => updateFilterValue(key, e.target.value)}
                    className="h-9 w-full rounded-lg border border-slate-300 bg-white px-2.5 text-xs dark:border-slate-700 dark:bg-slate-950"
                  >
                    {(def.options ?? []).map((opt) => (
                      <option key={opt.value} value={opt.value}>
                        {opt.label}
                      </option>
                    ))}
                  </select>
                </label>
              );
            }

            if (t === 'TextInput' || t === 'Text') {
              return (
                <label key={key} className="block space-y-1 text-xs">
                  <span className="font-medium text-slate-700 dark:text-slate-300">{def.label}</span>
                  <input
                    type="text"
                    value={String(def.value ?? '')}
                    onChange={(e) => updateFilterValue(key, e.target.value)}
                    className="h-9 w-full rounded-lg border border-slate-300 bg-white px-3 text-xs dark:border-slate-700 dark:bg-slate-950"
                  />
                </label>
              );
            }

            if (t === 'Switch') {
              return (
                <label key={key} className="flex items-center justify-between gap-3 py-1 text-sm">
                  <span>{def.label}</span>
                  <input
                    type="checkbox"
                    checked={Boolean(def.value)}
                    onChange={(e) => updateFilterValue(key, e.target.checked)}
                    className="h-4 w-4 accent-[var(--lumen-accent)]"
                  />
                </label>
              );
            }

            if (t === 'Checkbox' || t === 'CheckboxGroup') {
              const selected = Array.isArray(def.value) ? def.value : [];
              return (
                <fieldset key={key} className="space-y-1.5">
                  <legend className="text-xs font-medium text-slate-700 dark:text-slate-300">
                    {def.label}
                  </legend>
                  <div className="grid grid-cols-2 gap-1.5">
                    {(def.options ?? []).map((opt) => {
                      const checked = selected.includes(opt.value);
                      return (
                        <label key={opt.value} className="flex items-center gap-2 text-xs">
                          <input
                            type="checkbox"
                            checked={checked}
                            onChange={(e) => {
                              const next = e.target.checked
                                ? [...selected, opt.value]
                                : selected.filter((v) => v !== opt.value);
                              updateFilterValue(key, next);
                            }}
                            className="h-4 w-4 accent-[var(--lumen-accent)]"
                          />
                          <span>{opt.label}</span>
                        </label>
                      );
                    })}
                  </div>
                </fieldset>
              );
            }

            if (t === 'ExcludableCheckboxGroup' || t === 'XCheckbox') {
              const current =
                def.value && typeof def.value === 'object' && !Array.isArray(def.value)
                  ? def.value
                  : { include: [], exclude: [] };
              const inc = current.include ?? [];
              const exc = current.exclude ?? [];

              const cycleOption = (val: string) => {
                if (inc.includes(val)) {
                  updateFilterValue(key, {
                    include: inc.filter((x) => x !== val),
                    exclude: [...exc, val],
                  });
                } else if (exc.includes(val)) {
                  updateFilterValue(key, {
                    include: inc,
                    exclude: exc.filter((x) => x !== val),
                  });
                } else {
                  updateFilterValue(key, {
                    include: [...inc, val],
                    exclude: exc,
                  });
                }
              };

              return (
                <fieldset key={key} className="space-y-2">
                  <legend className="text-xs font-medium text-slate-700 dark:text-slate-300">
                    {def.label} (click once to include, twice to exclude)
                  </legend>
                  <div className="flex flex-wrap gap-1.5">
                    {(def.options ?? []).map((opt) => {
                      const state = inc.includes(opt.value)
                        ? 'include'
                        : exc.includes(opt.value)
                          ? 'exclude'
                          : 'none';
                      return (
                        <button
                          key={opt.value}
                          type="button"
                          onClick={() => cycleOption(opt.value)}
                          className={`h-8 rounded-lg border px-2.5 text-xs font-medium ${
                            state === 'include'
                              ? 'border-emerald-500 bg-emerald-50 text-emerald-800 dark:bg-emerald-950/60 dark:text-emerald-300'
                              : state === 'exclude'
                                ? 'border-rose-500 bg-rose-50 text-rose-800 line-through dark:bg-rose-950/60 dark:text-rose-300'
                                : 'border-slate-200 text-slate-700 dark:border-slate-700 dark:text-slate-300'
                          }`}
                        >
                          {state === 'include' ? '+ ' : state === 'exclude' ? '− ' : ''}
                          {opt.label}
                        </button>
                      );
                    })}
                  </div>
                </fieldset>
              );
            }

            // Unknown filter type: render gracefully as disabled row with note
            return (
              <div
                key={key}
                className="rounded-lg border border-slate-200 bg-slate-50 px-3 py-2 text-xs text-slate-500 dark:border-slate-800 dark:bg-slate-900/50"
              >
                <div className="font-medium">{def.label}</div>
                <div className="mt-0.5">Unsupported filter type “{t}” (disabled).</div>
              </div>
            );
          })}
        </div>
      </Modal>
    </div>
  );
}
