import { useEffect, useMemo, useRef, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { useLiveQuery } from 'dexie-react-hooks';
import {
  BarChart3,
  Bell,
  BookOpen,
  Code2,
  Compass,
  Download,
  History,
  Moon,
  Play,
  RefreshCw,
  Search,
  Settings,
  Sun,
} from 'lucide-react';
import { db } from '../db';
import { useAppStore } from '../app/store';
import { updateLibraryNovels } from '../features/novel/service';

interface CommandItem {
  id: string;
  group: 'Continue' | 'Novels' | 'Sources' | 'Navigation' | 'Actions';
  label: string;
  subtitle?: string;
  run: () => void;
}

export function CommandPalette() {
  const open = useAppStore((s) => s.commandPaletteOpen);
  const setOpen = useAppStore((s) => s.setCommandPaletteOpen);
  const settings = useAppStore((s) => s.settings);
  const updateSettings = useAppStore((s) => s.updateSettings);
  const [query, setQuery] = useState('');
  const [activeIdx, setActiveIdx] = useState(0);
  const inputRef = useRef<HTMLInputElement>(null);
  const navigate = useNavigate();

  const novels = useLiveQuery(() => db.novels.filter((n) => n.inLibrary).toArray(), []) ?? [];
  const plugins = useLiveQuery(() => db.plugins.toArray(), []) ?? [];

  useEffect(() => {
    if (open) {
      setQuery('');
      setActiveIdx(0);
      requestAnimationFrame(() => inputRef.current?.focus());
    }
  }, [open]);

  const lastReadNovel = useMemo(() => {
    const read = novels.filter((n) => n.lastReadAt && n.lastReadChapterId);
    if (read.length === 0) return undefined;
    return read.sort((a, b) => (b.lastReadAt ?? 0) - (a.lastReadAt ?? 0))[0];
  }, [novels]);

  const items = useMemo<CommandItem[]>(() => {
    const q = query.trim().toLowerCase();
    const isDark =
      settings.appearance.theme === 'dark' ||
      (settings.appearance.theme === 'system' &&
        typeof window !== 'undefined' &&
        window.matchMedia('(prefers-color-scheme: dark)').matches);
    const isCodeReader = !settings.reader.followSystemTheme && settings.reader.theme === 'code-editor';

    const list: CommandItem[] = [
      ...(lastReadNovel?.id && lastReadNovel.lastReadChapterId
        ? [
            {
              id: 'resume-last',
              group: 'Continue' as const,
              label: `Continue reading: ${lastReadNovel.customTitle || lastReadNovel.name}`,
              subtitle: 'Jump straight back to your last chapter',
              run: () => navigate(`/read/${lastReadNovel.id}/${lastReadNovel.lastReadChapterId}`),
            },
          ]
        : []),
      {
        id: 'act-toggle-theme',
        group: 'Actions',
        label: isDark ? 'Switch to Light Mode' : 'Switch to Dark Mode',
        subtitle: 'Toggle the app appearance immediately',
        run: () =>
          void updateSettings((s) => ({
            ...s,
            appearance: { ...s.appearance, theme: isDark ? 'light' : 'dark' },
          })),
      },
      {
        id: 'act-toggle-stealth',
        group: 'Actions',
        label: isCodeReader
          ? 'Switch Reader Back to Book Theme'
          : 'Enable Stealth Code Editor Reader Theme',
        subtitle: isCodeReader
          ? 'Use Paper Light / Slate Dark in the reader'
          : 'Disguise the reader as a TypeScript IDE workspace',
        run: () =>
          void updateSettings((s) => ({
            ...s,
            reader: isCodeReader
              ? { ...s.reader, theme: 'light', followSystemTheme: true }
              : { ...s.reader, theme: 'code-editor', followSystemTheme: false },
          })),
      },
      {
        id: 'act-update',
        group: 'Actions',
        label: 'Update Library Now',
        subtitle: 'Check all eligible library novels for new chapters',
        run: () => void updateLibraryNovels('all'),
      },
      {
        id: 'act-shortcuts',
        group: 'Actions',
        label: 'Show Keyboard Shortcuts',
        subtitle: 'View and reference keybindings',
        run: () => useAppStore.getState().setShortcutsModalOpen(true),
      },
      {
        id: 'nav-library',
        group: 'Navigation',
        label: 'Library',
        subtitle: 'View saved novels and categories',
        run: () => navigate('/'),
      },
      {
        id: 'nav-updates',
        group: 'Navigation',
        label: 'Updates',
        subtitle: 'Recently found chapters',
        run: () => navigate('/updates'),
      },
      {
        id: 'nav-history',
        group: 'Navigation',
        label: 'History',
        subtitle: 'Reading history by day',
        run: () => navigate('/history'),
      },
      {
        id: 'nav-browse',
        group: 'Navigation',
        label: 'Browse & Sources',
        subtitle: 'Catalogs, global search, and plugins',
        run: () => navigate('/browse'),
      },
      {
        id: 'nav-downloads',
        group: 'Navigation',
        label: 'Downloads',
        subtitle: 'Queue and offline storage',
        run: () => navigate('/downloads'),
      },
      {
        id: 'nav-stats',
        group: 'Navigation',
        label: 'Statistics',
        subtitle: 'Reading time and charts',
        run: () => navigate('/stats'),
      },
      {
        id: 'nav-settings',
        group: 'Navigation',
        label: 'Settings',
        subtitle: 'Appearance, reader defaults, backup, advanced',
        run: () => navigate('/settings'),
      },
      ...novels.map((n) => ({
        id: `novel-${n.id}`,
        group: 'Novels' as const,
        label: n.customTitle || n.name,
        subtitle: `${n.author || 'Unknown author'} · ${n.status}`,
        run: () => navigate(`/novel/${n.id}`),
      })),
      ...plugins.map((p) => ({
        id: `plugin-${p.id}`,
        group: 'Sources' as const,
        label: p.meta.name,
        subtitle: `${p.meta.lang} · v${p.meta.version}`,
        run: () => navigate(`/browse/${encodeURIComponent(p.id)}`),
      })),
    ];

    if (!q) return list.slice(0, 18);
    return list
      .filter(
        (item) =>
          item.label.toLowerCase().includes(q) ||
          (item.subtitle || '').toLowerCase().includes(q) ||
          item.group.toLowerCase().includes(q)
      )
      .slice(0, 24);
  }, [query, novels, plugins, lastReadNovel, settings.appearance.theme, settings.reader.theme, settings.reader.followSystemTheme, navigate, updateSettings]);

  useEffect(() => {
    setActiveIdx(0);
  }, [query]);

  if (!open) return null;

  const execute = (item: CommandItem) => {
    setOpen(false);
    item.run();
  };

  const iconForGroup = (group: CommandItem['group'], id: string) => {
    if (group === 'Continue') return <Play className="h-4 w-4 fill-current text-[var(--lumen-accent)]" />;
    if (group === 'Novels') return <BookOpen className="h-4 w-4 text-slate-400" />;
    if (group === 'Sources') return <Compass className="h-4 w-4 text-slate-400" />;
    if (id === 'act-toggle-stealth') return <Code2 className="h-4 w-4 text-slate-400" />;
    if (id === 'act-toggle-theme') {
      return settings.appearance.theme === 'dark' ? (
        <Sun className="h-4 w-4 text-slate-400" />
      ) : (
        <Moon className="h-4 w-4 text-slate-400" />
      );
    }
    if (id === 'nav-updates') return <Bell className="h-4 w-4 text-slate-400" />;
    if (id === 'nav-history') return <History className="h-4 w-4 text-slate-400" />;
    if (id === 'nav-downloads') return <Download className="h-4 w-4 text-slate-400" />;
    if (id === 'nav-stats') return <BarChart3 className="h-4 w-4 text-slate-400" />;
    if (id === 'nav-settings') return <Settings className="h-4 w-4 text-slate-400" />;
    return <RefreshCw className="h-4 w-4 text-slate-400" />;
  };

  return (
    <div
      className="fixed inset-0 z-50 flex items-start justify-center bg-black/55 px-4 pt-[12vh] backdrop-blur-[2px]"
      onMouseDown={(e) => {
        if (e.target === e.currentTarget) setOpen(false);
      }}
    >
      <div
        role="dialog"
        aria-modal="true"
        aria-label="Command palette"
        className="w-full max-w-xl overflow-hidden rounded-xl border border-slate-200 bg-white shadow-2xl dark:border-slate-800 dark:bg-[#161b22]"
      >
        <div className="flex items-center gap-3 border-b border-slate-200 px-4 py-3 dark:border-slate-800">
          <Search className="h-4 w-4 shrink-0 text-slate-400" aria-hidden="true" />
          <input
            ref={inputRef}
            type="text"
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            onKeyDown={(e) => {
              if (e.key === 'Escape') {
                e.preventDefault();
                setOpen(false);
              } else if (e.key === 'ArrowDown') {
                e.preventDefault();
                setActiveIdx((i) => Math.min(items.length - 1, i + 1));
              } else if (e.key === 'ArrowUp') {
                e.preventDefault();
                setActiveIdx((i) => Math.max(0, i - 1));
              } else if (e.key === 'Enter' && items[activeIdx]) {
                e.preventDefault();
                execute(items[activeIdx]);
              }
            }}
            placeholder="Jump to novel, source, screen, or action..."
            aria-label="Command palette search"
            className="w-full bg-transparent text-sm text-slate-900 placeholder:text-slate-400 focus:outline-none dark:text-slate-100"
          />
          <kbd className="rounded border border-slate-200 px-1.5 py-0.5 font-mono text-[11px] text-slate-500 dark:border-slate-700 dark:text-slate-400">
            Esc
          </kbd>
        </div>

        <div className="max-h-80 overflow-y-auto py-1.5" role="listbox" aria-label="Command results">
          {items.length === 0 ? (
            <p className="px-4 py-8 text-center text-sm text-slate-500 dark:text-slate-400">
              No matching novels, sources, or commands.
            </p>
          ) : (
            items.map((item, idx) => (
              <button
                key={item.id}
                type="button"
                role="option"
                aria-selected={idx === activeIdx}
                onMouseEnter={() => setActiveIdx(idx)}
                onClick={() => execute(item)}
                className={`flex w-full items-center justify-between gap-3 px-4 py-2.5 text-left text-sm transition-colors ${
                  idx === activeIdx
                    ? 'bg-[var(--lumen-accent-soft)] text-slate-950 dark:text-white'
                    : 'text-slate-700 hover:bg-slate-50 dark:text-slate-300 dark:hover:bg-slate-800/50'
                }`}
              >
                <div className="flex min-w-0 items-center gap-3">
                  {iconForGroup(item.group, item.id)}
                  <div className="min-w-0">
                    <div className="truncate font-medium">{item.label}</div>
                    {item.subtitle && (
                      <div className="truncate text-xs text-slate-500 dark:text-slate-400">
                        {item.subtitle}
                      </div>
                    )}
                  </div>
                </div>
                <span className="shrink-0 text-xs text-slate-400">{item.group}</span>
              </button>
            ))
          )}
        </div>

        <div className="flex items-center justify-between border-t border-slate-200 bg-slate-50/80 px-4 py-2 text-[11px] text-slate-500 dark:border-slate-800 dark:bg-slate-900/60 dark:text-slate-400">
          <div className="flex items-center gap-3">
            <span><kbd className="font-mono">↑↓</kbd> navigate</span>
            <span><kbd className="font-mono">↵</kbd> open</span>
          </div>
          <span><kbd className="font-mono">Esc</kbd> close</span>
        </div>
      </div>
    </div>
  );
}
