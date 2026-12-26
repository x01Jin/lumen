import { useEffect, useMemo, useRef, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { useLiveQuery } from 'dexie-react-hooks';
import {
  AlertTriangle,
  ArrowUpRight,
  Download,
  Globe,
  Link2,
  Pin,
  PinOff,
  Plus,
  RefreshCw,
  Search,
  Settings2,
  Trash2,
} from 'lucide-react';
import { db, setPluginStorageValue } from '../../db';
import { useAppStore } from '../../app/store';
import { platform } from '../../platform';
import { pluginLoader, type PluginRuntimeInfo } from '../../plugins/loader';
import {
  DEFAULT_LNREADER_GITHUB,
  discoverGitHubPluginsRepo,
  fetchRepoManifest,
} from '../../plugins/manifest';
import { DEMO_PLUGIN_ID } from '../../plugins/demo';
import { compareVersions, matchPluginByUrl } from '../../lib/chapter-utils';
import { getPluginRepoSignature } from '../../plugins/catalog-cache';
import { fetchAndSyncNovel } from '../novel/service';
import { Modal } from '../../components/Modal';
import { NovelCover } from '../../components/NovelCover';
import type { InstalledPlugin, NovelItem, PluginManifestItem, PluginRepo } from '../../types';

interface GlobalSearchGroup {
  pluginId: string;
  pluginName: string;
  status: 'loading' | 'done' | 'error';
  results: NovelItem[];
  error?: string;
}

export function BrowsePage() {
  const navigate = useNavigate();
  const settings = useAppStore((s) => s.settings);
  const updateSettings = useAppStore((s) => s.updateSettings);
  const pluginCatalog = useAppStore((s) => s.pluginCatalog);

  const [activeTab, setActiveTab] = useState<'installed' | 'available' | 'global-search'>('installed');
  const [searchTerm, setSearchTerm] = useState('');
  const [loadingRepos, setLoadingRepos] = useState(false);
  const autoFetchedSignatureRef = useRef<string | null>(null);
  const [installingId, setInstallingId] = useState<string | null>(null);
  const [updatingAll, setUpdatingAll] = useState(false);

  // Repo modal
  const [repoModalOpen, setRepoModalOpen] = useState(false);
  const [repoNameInput, setRepoNameInput] = useState('');
  const [repoUrlInput, setRepoUrlInput] = useState('');
  const [discoveringDefault, setDiscoveringDefault] = useState(false);

  // Open by URL modal
  const [urlModalOpen, setUrlModalOpen] = useState(false);
  const [novelUrlInput, setNovelUrlInput] = useState('');
  const [openingUrl, setOpeningUrl] = useState(false);

  // Plugin settings modal
  const [settingsPlugin, setSettingsPlugin] = useState<InstalledPlugin | null>(null);
  const [runtimeInfo, setRuntimeInfo] = useState<PluginRuntimeInfo | null>(null);
  const [pluginCookie, setPluginCookie] = useState('');
  const [pluginUa, setPluginUa] = useState('');
  const [pluginCustomJs, setPluginCustomJs] = useState(false);
  const [pluginSettingsValues, setPluginSettingsValues] = useState<Record<string, unknown>>({});

  // Global search state
  const [globalQuery, setGlobalQuery] = useState('');
  const [globalGroups, setGlobalGroups] = useState<GlobalSearchGroup[]>([]);
  const [globalSearching, setGlobalSearching] = useState(false);

  const installedPlugins = useLiveQuery(() => db.plugins.toArray(), []) ?? [];
  const reposResult = useLiveQuery(() => db.repos.toArray(), []);
  const repos = reposResult ?? [];
  const repoSignature = getPluginRepoSignature(repos);
  const availableList = useMemo(
    () => (pluginCatalog?.repoSignature === repoSignature ? pluginCatalog.items : []),
    [pluginCatalog, repoSignature]
  );

  const installedMap = useMemo(() => {
    const m = new Map<string, InstalledPlugin>();
    for (const p of installedPlugins) m.set(p.id, p);
    return m;
  }, [installedPlugins]);

  const sortedInstalled = useMemo(() => {
    const q = searchTerm.trim().toLowerCase();
    const langFilter = settings.browse.languageFilter;
    return installedPlugins
      .filter((p) => {
        if (langFilter !== 'All' && p.meta.lang !== langFilter) return false;
        if (q && !p.meta.name.toLowerCase().includes(q) && !p.id.toLowerCase().includes(q)) {
          return false;
        }
        return true;
      })
      .sort((a, b) => {
        if (Boolean(a.pinned) !== Boolean(b.pinned)) return a.pinned ? -1 : 1;
        return a.meta.name.localeCompare(b.meta.name);
      });
  }, [installedPlugins, searchTerm, settings.browse.languageFilter]);

  const filteredAvailable = useMemo(() => {
    const q = searchTerm.trim().toLowerCase();
    const langFilter = settings.browse.languageFilter;
    return availableList
      .filter((item) => {
        if (langFilter !== 'All' && item.lang !== langFilter) return false;
        if (q && !item.name.toLowerCase().includes(q) && !item.id.toLowerCase().includes(q)) {
          return false;
        }
        return true;
      })
      .sort((a, b) => a.name.localeCompare(b.name));
  }, [availableList, searchTerm, settings.browse.languageFilter]);

  const allLanguages = useMemo(() => {
    const set = new Set<string>(['All']);
    for (const p of installedPlugins) if (p.meta.lang) set.add(p.meta.lang);
    for (const a of availableList) if (a.lang) set.add(a.lang);
    return Array.from(set).sort((a, b) => (a === 'All' ? -1 : b === 'All' ? 1 : a.localeCompare(b)));
  }, [installedPlugins, availableList]);

  const updatablePlugins = useMemo(() => {
    const list: PluginManifestItem[] = [];
    for (const item of availableList) {
      const inst = installedMap.get(item.id);
      if (inst && compareVersions(item.version, inst.meta.version) > 0) {
        list.push(item);
      }
    }
    return list;
  }, [availableList, installedMap]);

  const refreshAllRepos = async (repoList?: PluginRepo[]) => {
    const targets = repoList ?? (await db.repos.toArray());
    if (targets.length === 0) {
      await useAppStore.getState().clearPluginCatalog();
      return;
    }
    setLoadingRepos(true);
    const merged = new Map<string, PluginManifestItem>();
    const failedRepoIds = new Set<string>();
    const adv = useAppStore.getState().settings.advanced;

    for (const repo of targets) {
      try {
        const items = await fetchRepoManifest(repo, adv.proxyBaseUrl, adv.requestTimeoutMs);
        await db.repos.update(repo.id, { lastFetchedAt: Date.now() });
        for (const item of items) {
          const prev = merged.get(item.id);
          if (!prev || compareVersions(item.version, prev.version) > 0) {
            merged.set(item.id, item);
          }
        }
      } catch (err) {
        failedRepoIds.add(repo.id);
        const msg = err instanceof Error ? err.message : 'Failed to load repository';
        useAppStore.getState().logDiagnostic('error', `repo:${repo.name}`, msg);
        useAppStore.getState().addToast({ message: msg, variant: 'error' });
      }
    }
    const signature = getPluginRepoSignature(targets);
    const previous = useAppStore.getState().pluginCatalog;
    if (failedRepoIds.size > 0 && previous?.repoSignature === signature) {
      for (const item of previous.items) {
        if (item.repoId && failedRepoIds.has(item.repoId) && !merged.has(item.id)) {
          merged.set(item.id, item);
        }
      }
    }
    await useAppStore.getState().savePluginCatalog(targets, Array.from(merged.values()));
    setLoadingRepos(false);
  };

  useEffect(() => {
    if (
      activeTab === 'available' &&
      reposResult !== undefined &&
      repos.length > 0 &&
      availableList.length === 0 &&
      !loadingRepos &&
      autoFetchedSignatureRef.current !== repoSignature
    ) {
      autoFetchedSignatureRef.current = repoSignature;
      void refreshAllRepos(repos);
    }
  }, [activeTab, reposResult, repoSignature, availableList, loadingRepos]);

  const handleAddOfficialRepo = async () => {
    setDiscoveringDefault(true);
    try {
      const adv = useAppStore.getState().settings.advanced;
      const discovered = await discoverGitHubPluginsRepo(
        DEFAULT_LNREADER_GITHUB,
        adv.proxyBaseUrl,
        adv.requestTimeoutMs
      );
      const existing = repos.find((r) => r.url === discovered.url);
      const repo: PluginRepo = existing ?? {
        id: `gh-${Date.now()}`,
        name: `LNReader Official (${discovered.tag})`,
        url: discovered.url,
        addedAt: Date.now(),
      };
      if (!existing) {
        await db.repos.put(repo);
      }
      setRepoModalOpen(false);
      setActiveTab('available');
      useAppStore.getState().addToast({
        message: existing
          ? `Refreshed LNReader Official repository (${discovered.tag}).`
          : `Added LNReader Official repository (${discovered.tag}).`,
        variant: 'success',
      });
      await refreshAllRepos(existing ? repos : [...repos, repo]);
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'Auto-discovery failed';
      useAppStore.getState().logDiagnostic('error', 'repo:discover', msg);
      useAppStore.getState().addToast({ message: msg, variant: 'warning' });
    } finally {
      setDiscoveringDefault(false);
    }
  };

  const handleAddManualRepo = async () => {
    const rawInput = repoUrlInput.trim();
    if (!rawInput) return;
    try {
      const adv = useAppStore.getState().settings.advanced;
      let url = rawInput;
      let autoLabel = '';

      // Allow pasting "owner/repo" or "https://github.com/owner/repo" shorthand
      if (/^[a-z0-9_.-]+\/[a-z0-9_.-]+$/i.test(rawInput) || /^https?:\/\/github\.com\/[^/]+\/[^/]+\/?$/i.test(rawInput)) {
        const discovered = await discoverGitHubPluginsRepo(rawInput, adv.proxyBaseUrl, adv.requestTimeoutMs);
        url = discovered.url;
        autoLabel = `${rawInput.replace(/^https?:\/\/github\.com\//i, '').replace(/\/+$/, '')} (${discovered.tag})`;
      }

      const parsed = new URL(url);
      if (parsed.protocol !== 'http:' && parsed.protocol !== 'https:') {
        throw new Error('Repository URL must start with http:// or https://');
      }
      const repo: PluginRepo = {
        id: `repo-${Date.now()}`,
        name: repoNameInput.trim() || autoLabel || parsed.hostname,
        url,
        addedAt: Date.now(),
      };
      // Validate by fetching manifest before saving
      await fetchRepoManifest(repo, adv.proxyBaseUrl, adv.requestTimeoutMs);
      await db.repos.put(repo);
      setRepoNameInput('');
      setRepoUrlInput('');
      setRepoModalOpen(false);
      setActiveTab('available');
      useAppStore.getState().addToast({ message: `Added repository "${repo.name}".`, variant: 'success' });
      await refreshAllRepos([...repos, repo]);
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'Invalid repository URL';
      useAppStore.getState().addToast({ message: msg, variant: 'error' });
    }
  };

  const installOrUpdatePlugin = async (item: PluginManifestItem) => {
    setInstallingId(item.id);
    try {
      const adv = useAppStore.getState().settings.advanced;
      const res = await platform.proxyFetch(
        { url: item.url, method: 'GET', timeout: adv.requestTimeoutMs },
        adv.proxyBaseUrl
      );
      if (!res.ok || !res.body) {
        throw new Error(`Failed to download plugin code (HTTP ${res.status})`);
      }
      const existing = await db.plugins.get(item.id);
      const now = Date.now();
      await db.plugins.put({
        id: item.id,
        meta: item,
        code: res.body,
        enabled: true,
        pinned: existing?.pinned ?? false,
        customJsEnabled: existing?.customJsEnabled ?? false,
        customCookie: existing?.customCookie,
        customUserAgent: existing?.customUserAgent,
        settings: existing?.settings ?? {},
        installedAt: existing?.installedAt ?? now,
        updatedAt: now,
      });
      pluginLoader.terminate(item.id);
      useAppStore.getState().addToast({
        message: `${existing ? 'Updated' : 'Installed'} ${item.name} v${item.version}`,
        variant: 'success',
      });
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'Plugin install failed';
      useAppStore.getState().logDiagnostic('error', `plugin:${item.id}`, msg);
      useAppStore.getState().addToast({ message: msg, variant: 'error' });
    } finally {
      setInstallingId(null);
    }
  };

  const handleUpdateAll = async () => {
    setUpdatingAll(true);
    for (const item of updatablePlugins) {
      await installOrUpdatePlugin(item);
    }
    setUpdatingAll(false);
  };

  const uninstallPlugin = async (plugin: InstalledPlugin) => {
    if (plugin.id === DEMO_PLUGIN_ID) return;
    pluginLoader.terminate(plugin.id);
    await db.plugins.delete(plugin.id);
    useAppStore.getState().addToast({ message: `Uninstalled ${plugin.meta.name}`, variant: 'info' });
  };

  const togglePin = async (plugin: InstalledPlugin) => {
    await db.plugins.update(plugin.id, { pinned: !plugin.pinned });
  };

  const openPluginSettings = async (plugin: InstalledPlugin) => {
    setSettingsPlugin(plugin);
    setPluginCookie(plugin.customCookie || '');
    setPluginUa(plugin.customUserAgent || '');
    setPluginCustomJs(Boolean(plugin.customJsEnabled));
    setPluginSettingsValues(plugin.settings || {});
    setRuntimeInfo(null);
    try {
      const info = await pluginLoader.getRuntimeInfo(plugin.id);
      setRuntimeInfo(info);
      if (info.pluginSettings) {
        const merged: Record<string, unknown> = {};
        for (const [k, def] of Object.entries(info.pluginSettings)) {
          merged[k] = k in (plugin.settings || {}) ? plugin.settings[k] : def.value;
        }
        setPluginSettingsValues(merged);
      }
    } catch (err) {
      useAppStore.getState().logDiagnostic(
        'error',
        `plugin:${plugin.id}`,
        'Could not inspect plugin settings',
        err instanceof Error ? err.message : String(err)
      );
    }
  };

  const savePluginSettings = async () => {
    if (!settingsPlugin) return;
    await db.plugins.update(settingsPlugin.id, {
      customCookie: pluginCookie.trim() || undefined,
      customUserAgent: pluginUa.trim() || undefined,
      customJsEnabled: pluginCustomJs,
      settings: pluginSettingsValues,
      updatedAt: Date.now(),
    });
    for (const [k, v] of Object.entries(pluginSettingsValues)) {
      await setPluginStorageValue(
        settingsPlugin.id,
        k,
        typeof v === 'string' ? v : JSON.stringify(v)
      );
    }
    pluginLoader.terminate(settingsPlugin.id);
    setSettingsPlugin(null);
    useAppStore.getState().addToast({ message: 'Saved plugin settings.', variant: 'success' });
  };

  const runGlobalSearch = async () => {
    const q = globalQuery.trim();
    if (!q) return;
    const sources = installedPlugins.filter((p) => p.enabled);
    if (sources.length === 0) return;

    setGlobalSearching(true);
    setGlobalGroups(
      sources.map((p) => ({
        pluginId: p.id,
        pluginName: p.meta.name,
        status: 'loading',
        results: [],
      }))
    );

    const concurrency = Math.max(1, settings.browse.globalSearchConcurrency);
    let cursor = 0;

    const workers = Array.from({ length: Math.min(concurrency, sources.length) }, async () => {
      while (cursor < sources.length) {
        const plugin = sources[cursor++];
        try {
          const results = await pluginLoader.searchNovels(plugin.id, q, 1);
          setGlobalGroups((prev) =>
            prev.map((g) =>
              g.pluginId === plugin.id ? { ...g, status: 'done', results } : g
            )
          );
        } catch (err) {
          const msg = err instanceof Error ? err.message : 'Search failed';
          useAppStore.getState().logDiagnostic('error', `search:${plugin.id}`, msg);
          setGlobalGroups((prev) =>
            prev.map((g) =>
              g.pluginId === plugin.id ? { ...g, status: 'error', error: msg } : g
            )
          );
        }
      }
    });

    await Promise.all(workers);
    setGlobalSearching(false);
  };

  const handleOpenByUrl = async () => {
    const raw = novelUrlInput.trim();
    if (!raw) return;
    const matched = matchPluginByUrl(raw, installedPlugins);
    if (!matched) {
      useAppStore.getState().addToast({
        message: 'No installed plugin matches that site URL.',
        variant: 'warning',
      });
      return;
    }
    setOpeningUrl(true);
    try {
      const { novel } = await fetchAndSyncNovel(matched.plugin.id, matched.path);
      setUrlModalOpen(false);
      setNovelUrlInput('');
      navigate(`/novel/${novel.id}`);
    } catch (err) {
      useAppStore.getState().addToast({
        message: err instanceof Error ? err.message : 'Failed to open novel URL',
        variant: 'error',
      });
    } finally {
      setOpeningUrl(false);
    }
  };

  const openRemoteNovel = async (pluginId: string, item: NovelItem) => {
    try {
      const { novel } = await fetchAndSyncNovel(pluginId, item.path);
      navigate(`/novel/${novel.id}`);
    } catch (err) {
      useAppStore.getState().addToast({
        message: err instanceof Error ? err.message : 'Failed to load novel',
        variant: 'error',
      });
    }
  };

  return (
    <div className="mx-auto max-w-[1400px] space-y-5">
      {/* Header */}
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div>
          <h1 className="text-2xl font-bold tracking-tight text-slate-950 dark:text-white">
            Browse &amp; Sources
          </h1>
          <p className="mt-0.5 text-sm text-slate-600 dark:text-slate-400">
            Browse novels from your installed sites, search multiple sources at once, or paste a novel link.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            onClick={() => setUrlModalOpen(true)}
            className="inline-flex h-9 items-center gap-1.5 rounded-lg border border-slate-200 bg-white px-3 text-xs font-medium text-slate-700 hover:bg-slate-50 hover:text-slate-950 dark:border-slate-800 dark:bg-[#161b22] dark:text-slate-200 dark:hover:bg-slate-800 dark:hover:text-white"
          >
            <Link2 className="h-3.5 w-3.5" aria-hidden="true" />
            Open by URL
          </button>
          <button
            type="button"
            onClick={() => setRepoModalOpen(true)}
            className="inline-flex h-9 items-center gap-1.5 rounded-lg bg-[var(--lumen-accent)] px-3.5 text-xs font-medium text-[var(--lumen-accent-fg)] hover:opacity-90"
          >
            <Plus className="h-3.5 w-3.5" aria-hidden="true" />
            Repositories ({repos.length})
          </button>
        </div>
      </div>

      {/* Tabs */}
      <div className="flex flex-wrap items-center justify-between gap-3 border-b border-slate-200 pb-2 dark:border-slate-800">
        <div role="tablist" aria-label="Browse views" className="flex items-center gap-1">
          {(
            [
              { id: 'installed', label: `Installed (${installedPlugins.length})` },
              { id: 'available', label: `Available (${availableList.length})` },
              { id: 'global-search', label: 'Global Search' },
            ] as const
          ).map((tab) => (
            <button
              key={tab.id}
              type="button"
              role="tab"
              aria-selected={activeTab === tab.id}
              onClick={() => setActiveTab(tab.id)}
              className={`h-9 rounded-lg px-3.5 text-sm font-medium whitespace-nowrap transition-colors ${
                activeTab === tab.id
                  ? 'bg-[var(--lumen-accent-soft)] text-[var(--lumen-accent)]'
                  : 'text-slate-600 hover:bg-slate-100 hover:text-slate-900 dark:text-slate-400 dark:hover:bg-slate-800 dark:hover:text-slate-100'
              }`}
            >
              {tab.label}
            </button>
          ))}
        </div>

        {activeTab !== 'global-search' && (
          <div className="flex flex-wrap items-center gap-2">
            <div className="relative">
              <Search className="pointer-events-none absolute top-1/2 left-2.5 h-3.5 w-3.5 -translate-y-1/2 text-slate-400" />
              <input
                type="search"
                value={searchTerm}
                onChange={(e) => setSearchTerm(e.target.value)}
                placeholder="Search plugin name or id..."
                aria-label="Search plugins"
                className="h-9 w-56 rounded-lg border border-slate-200 bg-white pr-3 pl-8 text-xs dark:border-slate-800 dark:bg-[#161b22]"
              />
            </div>
            <select
              aria-label="Filter plugins by language"
              value={settings.browse.languageFilter}
              onChange={(e) =>
                void updateSettings((s) => ({
                  ...s,
                  browse: { ...s.browse, languageFilter: e.target.value },
                }))
              }
              className="h-9 rounded-lg border border-slate-200 bg-white px-2.5 text-xs dark:border-slate-800 dark:bg-[#161b22]"
            >
              {allLanguages.map((lang) => (
                <option key={lang} value={lang}>
                  {lang === 'All' ? 'All languages' : lang}
                </option>
              ))}
            </select>
            {activeTab === 'available' && (
              <>
                <button
                  type="button"
                  onClick={() => void refreshAllRepos()}
                  disabled={loadingRepos}
                  className="inline-flex h-9 items-center gap-1.5 rounded-lg border border-slate-200 bg-white px-3 text-xs font-medium dark:border-slate-800 dark:bg-[#161b22]"
                >
                  <RefreshCw className={`h-3.5 w-3.5 ${loadingRepos ? 'animate-spin' : ''}`} />
                  Refresh
                </button>
                {updatablePlugins.length > 0 && (
                  <button
                    type="button"
                    disabled={updatingAll}
                    onClick={() => void handleUpdateAll()}
                    className="inline-flex h-9 items-center gap-1.5 rounded-lg bg-[var(--lumen-accent)] px-3 text-xs font-medium text-[var(--lumen-accent-fg)]"
                  >
                    Update all ({updatablePlugins.length})
                  </button>
                )}
              </>
            )}
          </div>
        )}
      </div>

      {/* Installed Plugins List */}
      {activeTab === 'installed' && (
        <div className="space-y-4">
          {repos.length === 0 && (
            <div className="flex flex-wrap items-center justify-between gap-4 rounded-xl border border-[var(--lumen-accent)]/30 bg-[var(--lumen-accent-soft)]/70 px-4 py-3.5">
              <div className="min-w-0">
                <div className="text-sm font-semibold text-slate-950 dark:text-white">
                  Looking for more novel websites?
                </div>
                <p className="mt-0.5 text-xs text-slate-600 dark:text-slate-300">
                  Connect the official LNReader source directory in one click to browse and install hundreds of sites.
                </p>
              </div>
              <button
                type="button"
                disabled={discoveringDefault}
                onClick={() => void handleAddOfficialRepo()}
                className="inline-flex h-9 shrink-0 items-center gap-1.5 rounded-lg bg-[var(--lumen-accent)] px-4 text-xs font-semibold text-[var(--lumen-accent-fg)] hover:opacity-90 disabled:opacity-50"
              >
                <Plus className="h-3.5 w-3.5" aria-hidden="true" />
                {discoveringDefault ? 'Connecting...' : 'Add Official Sources'}
              </button>
            </div>
          )}

          <div className="divide-y divide-slate-200 overflow-hidden rounded-xl border border-slate-200 bg-white dark:divide-slate-800 dark:border-slate-800 dark:bg-[#161b22]">
          {sortedInstalled.length === 0 ? (
            <div className="px-6 py-12 text-center text-sm text-slate-500">
              No installed plugins match your filter.
            </div>
          ) : (
            sortedInstalled.map((plugin) => (
              <div
                key={plugin.id}
                className="flex flex-wrap items-center justify-between gap-4 px-4 py-3.5 hover:bg-slate-50/70 dark:hover:bg-slate-800/30"
              >
                <button
                  type="button"
                  onClick={() => navigate(`/browse/${encodeURIComponent(plugin.id)}`)}
                  className="flex min-w-0 flex-1 items-center gap-3.5 text-left"
                >
                  <div className="flex h-10 w-10 shrink-0 items-center justify-center overflow-hidden rounded-lg border border-slate-200 bg-slate-100 dark:border-slate-700 dark:bg-slate-800">
                    {plugin.meta.iconUrl ? (
                      <img
                        src={platform.getProxyImageUrl(
                          plugin.meta.iconUrl,
                          undefined,
                          settings.advanced.proxyBaseUrl
                        )}
                        alt=""
                        referrerPolicy="no-referrer"
                        className="h-full w-full object-cover"
                      />
                    ) : (
                      <Globe className="h-4 w-4 text-slate-400" />
                    )}
                  </div>
                  <div className="min-w-0">
                    <div className="flex items-center gap-2">
                      <span className="truncate text-sm font-semibold text-slate-950 dark:text-white">
                        {plugin.meta.name}
                      </span>
                      {plugin.pinned && (
                        <span className="text-xs font-medium text-[var(--lumen-accent)]">Pinned</span>
                      )}
                    </div>
                    <div className="mt-0.5 flex flex-wrap items-center gap-x-2 text-xs text-slate-500 dark:text-slate-400">
                      <span>{plugin.meta.lang}</span>
                      <span aria-hidden="true">·</span>
                      <span className="font-mono">v{plugin.meta.version}</span>
                      <span aria-hidden="true">·</span>
                      <span className="truncate font-mono">{plugin.id}</span>
                    </div>
                  </div>
                </button>

                <div className="flex items-center gap-1.5">
                  <button
                    type="button"
                    onClick={() => navigate(`/browse/${encodeURIComponent(plugin.id)}`)}
                    className="inline-flex h-8 items-center gap-1 rounded-lg bg-[var(--lumen-accent-soft)] px-3 text-xs font-medium text-[var(--lumen-accent)] hover:opacity-90"
                  >
                    Browse
                    <ArrowUpRight className="h-3.5 w-3.5" aria-hidden="true" />
                  </button>
                  <button
                    type="button"
                    onClick={() => void togglePin(plugin)}
                    aria-label={plugin.pinned ? `Unpin ${plugin.meta.name}` : `Pin ${plugin.meta.name}`}
                    className="flex h-8 w-8 items-center justify-center rounded-lg text-slate-500 hover:bg-slate-100 hover:text-slate-900 dark:hover:bg-slate-800 dark:hover:text-white"
                  >
                    {plugin.pinned ? <PinOff className="h-4 w-4" /> : <Pin className="h-4 w-4" />}
                  </button>
                  <button
                    type="button"
                    onClick={() => void openPluginSettings(plugin)}
                    aria-label={`Settings for ${plugin.meta.name}`}
                    className="flex h-8 w-8 items-center justify-center rounded-lg text-slate-500 hover:bg-slate-100 hover:text-slate-900 dark:hover:bg-slate-800 dark:hover:text-white"
                  >
                    <Settings2 className="h-4 w-4" />
                  </button>
                  {plugin.id !== DEMO_PLUGIN_ID && (
                    <button
                      type="button"
                      onClick={() => void uninstallPlugin(plugin)}
                      aria-label={`Uninstall ${plugin.meta.name}`}
                      className="flex h-8 w-8 items-center justify-center rounded-lg text-rose-600 hover:bg-rose-50 dark:hover:bg-rose-950/40"
                    >
                      <Trash2 className="h-4 w-4" />
                    </button>
                  )}
                </div>
              </div>
            ))
          )}
          </div>
        </div>
      )}

      {/* Available Plugins Tab */}
      {activeTab === 'available' && (
        <div className="space-y-4">
          {repos.length === 0 ? (
            <div className="flex flex-col items-center justify-center rounded-xl border border-dashed border-slate-300 bg-white px-6 py-14 text-center dark:border-slate-800 dark:bg-[#161b22]">
              <h2 className="text-base font-semibold">No plugin repositories added</h2>
              <p className="mt-1 max-w-md text-sm text-slate-600 dark:text-slate-400">
                Add the official LNReader plugin repository or any compatible plugins.min.json URL to browse and install sources.
              </p>
              <div className="mt-5 flex flex-wrap justify-center gap-2">
                <button
                  type="button"
                  disabled={discoveringDefault}
                  onClick={() => void handleAddOfficialRepo()}
                  className="inline-flex h-9 items-center gap-1.5 rounded-lg bg-[var(--lumen-accent)] px-4 text-xs font-medium text-[var(--lumen-accent-fg)]"
                >
                  {discoveringDefault ? 'Discovering latest tag...' : 'Add LNReader Official Repo'}
                </button>
                <button
                  type="button"
                  onClick={() => setRepoModalOpen(true)}
                  className="inline-flex h-9 items-center rounded-lg border border-slate-200 px-4 text-xs font-medium dark:border-slate-700"
                >
                  Add custom URL
                </button>
              </div>
            </div>
          ) : loadingRepos ? (
            <div className="rounded-xl border border-slate-200 bg-white p-10 text-center text-sm text-slate-500 dark:border-slate-800 dark:bg-[#161b22]">
              Fetching plugin manifests...
            </div>
          ) : (
            <div className="divide-y divide-slate-200 overflow-hidden rounded-xl border border-slate-200 bg-white dark:divide-slate-800 dark:border-slate-800 dark:bg-[#161b22]">
              {filteredAvailable.slice(0, 150).map((item) => {
                const inst = installedMap.get(item.id);
                const hasUpdate = inst && compareVersions(item.version, inst.meta.version) > 0;
                const isBusy = installingId === item.id;
                return (
                  <div
                    key={item.id}
                    className="flex flex-wrap items-center justify-between gap-4 px-4 py-3"
                  >
                    <div className="flex min-w-0 flex-1 items-center gap-3">
                      <div className="flex h-9 w-9 shrink-0 items-center justify-center overflow-hidden rounded-lg border border-slate-200 bg-slate-100 dark:border-slate-700 dark:bg-slate-800">
                        {item.iconUrl ? (
                          <img
                            src={platform.getProxyImageUrl(
                              item.iconUrl,
                              undefined,
                              settings.advanced.proxyBaseUrl
                            )}
                            alt=""
                            loading="lazy"
                            referrerPolicy="no-referrer"
                            className="h-full w-full object-cover"
                          />
                        ) : (
                          <Globe className="h-4 w-4 text-slate-400" />
                        )}
                      </div>
                      <div className="min-w-0 flex-1">
                        <div className="truncate text-sm font-semibold text-slate-900 dark:text-white">
                          {item.name}
                        </div>
                        <div className="mt-0.5 flex flex-wrap items-center gap-x-2 text-xs text-slate-500 dark:text-slate-400">
                          <span>{item.lang}</span>
                          <span aria-hidden="true">·</span>
                          <span className="font-mono">v{item.version}</span>
                          <span aria-hidden="true">·</span>
                          <span className="truncate font-mono">{item.id}</span>
                        </div>
                      </div>
                    </div>

                    <div className="flex items-center gap-2">
                      {inst && !hasUpdate ? (
                        <button
                          type="button"
                          onClick={() => navigate(`/browse/${encodeURIComponent(item.id)}`)}
                          className="inline-flex h-8 items-center gap-1 rounded-lg bg-[var(--lumen-accent-soft)] px-3 text-xs font-medium text-[var(--lumen-accent)] hover:opacity-90"
                        >
                          Browse
                          <ArrowUpRight className="h-3.5 w-3.5" aria-hidden="true" />
                        </button>
                      ) : (
                        <button
                          type="button"
                          disabled={isBusy}
                          onClick={() => void installOrUpdatePlugin(item)}
                          className="inline-flex h-8 items-center gap-1.5 rounded-lg bg-[var(--lumen-accent)] px-3 text-xs font-medium text-[var(--lumen-accent-fg)] disabled:opacity-50"
                        >
                          <Download className="h-3.5 w-3.5" aria-hidden="true" />
                          {isBusy ? 'Installing...' : hasUpdate ? `Update to v${item.version}` : 'Install'}
                        </button>
                      )}
                    </div>
                  </div>
                );
              })}
              {filteredAvailable.length > 150 && (
                <div className="px-4 py-3 text-center text-xs text-slate-500">
                  Showing first 150 of {filteredAvailable.length} plugins. Use search or language filter to narrow results.
                </div>
              )}
            </div>
          )}
        </div>
      )}

      {/* Global Search Tab */}
      {activeTab === 'global-search' && (
        <div className="space-y-5">
          <form
            onSubmit={(e) => {
              e.preventDefault();
              void runGlobalSearch();
            }}
            className="flex gap-2"
          >
            <input
              type="search"
              value={globalQuery}
              onChange={(e) => setGlobalQuery(e.target.value)}
              placeholder="Search across all installed sources..."
              aria-label="Global search query"
              className="h-10 flex-1 rounded-lg border border-slate-200 bg-white px-3.5 text-sm dark:border-slate-800 dark:bg-[#161b22]"
            />
            <button
              type="submit"
              disabled={globalSearching || !globalQuery.trim()}
              className="inline-flex h-10 items-center gap-2 rounded-lg bg-[var(--lumen-accent)] px-5 text-xs font-semibold text-[var(--lumen-accent-fg)] disabled:opacity-50"
            >
              <Search className="h-4 w-4" aria-hidden="true" />
              {globalSearching ? 'Searching...' : 'Search all'}
            </button>
          </form>

          {globalGroups.length === 0 ? (
            <div className="rounded-xl border border-dashed border-slate-300 bg-white p-12 text-center text-sm text-slate-500 dark:border-slate-800 dark:bg-[#161b22]">
              Enter a title or keyword to query {installedPlugins.filter((p) => p.enabled).length} active source(s) in parallel.
            </div>
          ) : (
            <div className="space-y-5">
              {globalGroups.map((group) => (
                <section
                  key={group.pluginId}
                  className="rounded-xl border border-slate-200 bg-white p-4 dark:border-slate-800 dark:bg-[#161b22]"
                >
                  <div className="flex items-center justify-between gap-2 pb-3">
                    <h2 className="text-sm font-semibold text-slate-950 dark:text-white">
                      {group.pluginName}
                    </h2>
                    <span className="text-xs text-slate-500 tabular-nums">
                      {group.status === 'loading'
                        ? 'Searching...'
                        : group.status === 'error'
                          ? 'Failed'
                          : `${group.results.length} results`}
                    </span>
                  </div>

                  {group.status === 'error' ? (
                    <p className="text-xs text-rose-600 dark:text-rose-400">{group.error}</p>
                  ) : group.status === 'done' && group.results.length === 0 ? (
                    <p className="text-xs text-slate-500">No matches in this source.</p>
                  ) : (
                    <div className="grid grid-cols-2 gap-3 sm:grid-cols-4 md:grid-cols-6">
                      {group.results.slice(0, 12).map((novel) => (
                        <button
                          key={novel.path}
                          type="button"
                          onClick={() => void openRemoteNovel(group.pluginId, novel)}
                          className="group text-left"
                        >
                          <NovelCover
                            src={novel.cover}
                            title={novel.name}
                            pluginId={group.pluginId}
                          />
                          <div className="mt-1.5 line-clamp-2 text-xs font-medium text-slate-800 group-hover:text-[var(--lumen-accent)] dark:text-slate-200">
                            {novel.name}
                          </div>
                        </button>
                      ))}
                    </div>
                  )}
                </section>
              ))}
            </div>
          )}
        </div>
      )}

      {/* Repositories Modal */}
      <Modal
        open={repoModalOpen}
        onClose={() => setRepoModalOpen(false)}
        title="Plugin Repositories"
        description="Manage LNReader plugins.min.json repositories."
        maxWidthClass="max-w-xl"
      >
        <div className="space-y-5">
          <div className="rounded-lg border border-slate-200 bg-slate-50 p-3.5 dark:border-slate-800 dark:bg-slate-900/60">
            <div className="flex flex-wrap items-center justify-between gap-3">
              <div>
                <div className="text-sm font-semibold">Official LNReader Plugins</div>
                <p className="text-xs text-slate-500 dark:text-slate-400">
                  Auto-discovers the latest version tag on github.com/{DEFAULT_LNREADER_GITHUB}
                </p>
              </div>
              <button
                type="button"
                disabled={discoveringDefault}
                onClick={() => void handleAddOfficialRepo()}
                className="inline-flex h-8 items-center rounded-lg bg-[var(--lumen-accent)] px-3 text-xs font-medium text-[var(--lumen-accent-fg)] disabled:opacity-50"
              >
                {discoveringDefault ? 'Discovering...' : 'Discover & Add'}
              </button>
            </div>
          </div>

          <div className="space-y-2.5">
            <div className="text-xs font-semibold text-slate-700 dark:text-slate-300">
              Add manual repository URL
            </div>
            <input
              type="text"
              value={repoNameInput}
              onChange={(e) => setRepoNameInput(e.target.value)}
              placeholder="Repository label (optional)"
              aria-label="Repository label"
              className="h-9 w-full rounded-lg border border-slate-300 bg-white px-3 text-xs dark:border-slate-700 dark:bg-slate-950"
            />
            <div className="flex gap-2">
              <input
                type="url"
                value={repoUrlInput}
                onChange={(e) => setRepoUrlInput(e.target.value)}
                placeholder="https://raw.githubusercontent.com/.../plugins.min.json"
                aria-label="Repository plugins.min.json URL"
                className="h-9 flex-1 rounded-lg border border-slate-300 bg-white px-3 text-xs dark:border-slate-700 dark:bg-slate-950"
              />
              <button
                type="button"
                onClick={() => void handleAddManualRepo()}
                className="h-9 rounded-lg bg-[var(--lumen-accent)] px-4 text-xs font-medium text-[var(--lumen-accent-fg)]"
              >
                Add
              </button>
            </div>
          </div>

          {repos.length > 0 && (
            <div className="divide-y divide-slate-200 border-t border-slate-200 dark:divide-slate-800 dark:border-slate-800">
              {repos.map((r) => (
                <div key={r.id} className="flex items-center justify-between gap-3 py-2.5">
                  <div className="min-w-0">
                    <div className="truncate text-sm font-medium">{r.name}</div>
                    <div className="truncate font-mono text-xs text-slate-500">{r.url}</div>
                  </div>
                  <button
                    type="button"
                    onClick={async () => {
                      await db.repos.delete(r.id);
                      void refreshAllRepos(repos.filter((x) => x.id !== r.id));
                    }}
                    aria-label={`Remove repository ${r.name}`}
                    className="flex h-8 w-8 shrink-0 items-center justify-center rounded text-rose-600 hover:bg-rose-50 dark:hover:bg-rose-950/40"
                  >
                    <Trash2 className="h-4 w-4" />
                  </button>
                </div>
              ))}
            </div>
          )}
        </div>
      </Modal>

      {/* Open by URL Modal */}
      <Modal
        open={urlModalOpen}
        onClose={() => setUrlModalOpen(false)}
        title="Open Novel by URL"
        description="Paste a novel URL from any installed source plugin."
        footer={
          <>
            <button
              type="button"
              onClick={() => setUrlModalOpen(false)}
              className="h-9 rounded-lg border border-slate-200 px-3.5 text-xs font-medium dark:border-slate-700"
            >
              Cancel
            </button>
            <button
              type="button"
              disabled={openingUrl || !novelUrlInput.trim()}
              onClick={() => void handleOpenByUrl()}
              className="h-9 rounded-lg bg-[var(--lumen-accent)] px-4 text-xs font-medium text-[var(--lumen-accent-fg)] disabled:opacity-50"
            >
              {openingUrl ? 'Opening...' : 'Open novel'}
            </button>
          </>
        }
      >
        <label className="block text-xs">
          <span className="font-medium text-slate-700 dark:text-slate-300">Novel URL</span>
          <input
            type="url"
            value={novelUrlInput}
            onChange={(e) => setNovelUrlInput(e.target.value)}
            placeholder="https://demo.lumen.local/clockwork-observatory"
            className="mt-1.5 h-10 w-full rounded-lg border border-slate-300 bg-white px-3 text-sm dark:border-slate-700 dark:bg-slate-950"
          />
        </label>
      </Modal>

      {/* Per-Plugin Settings Modal */}
      <Modal
        open={Boolean(settingsPlugin)}
        onClose={() => setSettingsPlugin(null)}
        title={settingsPlugin ? `${settingsPlugin.meta.name} Settings` : 'Plugin Settings'}
        maxWidthClass="max-w-lg"
        footer={
          <>
            <button
              type="button"
              onClick={() => setSettingsPlugin(null)}
              className="h-9 rounded-lg border border-slate-200 px-3.5 text-xs font-medium dark:border-slate-700"
            >
              Cancel
            </button>
            <button
              type="button"
              onClick={() => void savePluginSettings()}
              className="h-9 rounded-lg bg-[var(--lumen-accent)] px-4 text-xs font-medium text-[var(--lumen-accent-fg)]"
            >
              Save
            </button>
          </>
        }
      >
        {settingsPlugin && (
          <div className="space-y-4 text-sm">
            {runtimeInfo?.pluginSettings && Object.keys(runtimeInfo.pluginSettings).length > 0 && (
              <div className="space-y-3 border-b border-slate-200 pb-4 dark:border-slate-800">
                <div className="text-xs font-semibold text-slate-500">Plugin Options</div>
                {Object.entries(runtimeInfo.pluginSettings).map(([key, def]) => (
                  <div key={key} className="space-y-1">
                    {def.type === 'Switch' ? (
                      <label className="flex items-center justify-between gap-3">
                        <span className="text-sm">{def.label}</span>
                        <input
                          type="checkbox"
                          checked={Boolean(pluginSettingsValues[key])}
                          onChange={(e) =>
                            setPluginSettingsValues((prev) => ({ ...prev, [key]: e.target.checked }))
                          }
                          className="h-4 w-4 accent-[var(--lumen-accent)]"
                        />
                      </label>
                    ) : def.type === 'Picker' && def.options ? (
                      <label className="block">
                        <span className="text-xs font-medium">{def.label}</span>
                        <select
                          value={String(pluginSettingsValues[key] ?? '')}
                          onChange={(e) =>
                            setPluginSettingsValues((prev) => ({ ...prev, [key]: e.target.value }))
                          }
                          className="mt-1 h-9 w-full rounded-lg border border-slate-300 bg-white px-2.5 text-xs dark:border-slate-700 dark:bg-slate-950"
                        >
                          {def.options.map((opt) => (
                            <option key={opt.value} value={opt.value}>
                              {opt.label}
                            </option>
                          ))}
                        </select>
                      </label>
                    ) : (
                      <label className="block">
                        <span className="text-xs font-medium">{def.label}</span>
                        <input
                          type="text"
                          value={String(pluginSettingsValues[key] ?? '')}
                          onChange={(e) =>
                            setPluginSettingsValues((prev) => ({ ...prev, [key]: e.target.value }))
                          }
                          className="mt-1 h-9 w-full rounded-lg border border-slate-300 bg-white px-3 text-xs dark:border-slate-700 dark:bg-slate-950"
                        />
                      </label>
                    )}
                  </div>
                ))}
              </div>
            )}

            <div className="space-y-3">
              <div className="text-xs font-semibold text-slate-500">Request Overrides</div>
              <label className="block">
                <span className="text-xs font-medium">Custom Cookie header</span>
                <input
                  type="text"
                  value={pluginCookie}
                  onChange={(e) => setPluginCookie(e.target.value)}
                  placeholder="Optional per-source cookie"
                  className="mt-1 h-9 w-full rounded-lg border border-slate-300 bg-white px-3 text-xs dark:border-slate-700 dark:bg-slate-950"
                />
              </label>
              <label className="block">
                <span className="text-xs font-medium">Custom User-Agent</span>
                <input
                  type="text"
                  value={pluginUa}
                  onChange={(e) => setPluginUa(e.target.value)}
                  placeholder="Optional per-source User-Agent"
                  className="mt-1 h-9 w-full rounded-lg border border-slate-300 bg-white px-3 text-xs dark:border-slate-700 dark:bg-slate-950"
                />
              </label>
            </div>

            {settingsPlugin.meta.customJS && (
              <div className="rounded-lg border border-amber-300 bg-amber-50 p-3 dark:border-amber-800 dark:bg-amber-950/30">
                <div className="flex items-start gap-2">
                  <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0 text-amber-700 dark:text-amber-400" />
                  <div className="space-y-2 text-xs">
                    <p className="font-medium">
                      This plugin supplies custom reader JavaScript. Enabling untrusted plugin JS can run arbitrary scripts inside the reader frame.
                    </p>
                    <label className="flex items-center gap-2 font-medium">
                      <input
                        type="checkbox"
                        checked={pluginCustomJs}
                        onChange={(e) => setPluginCustomJs(e.target.checked)}
                        className="h-4 w-4 accent-[var(--lumen-accent)]"
                      />
                      Allow plugin customJS for this source
                    </label>
                  </div>
                </div>
              </div>
            )}
          </div>
        )}
      </Modal>
    </div>
  );
}
