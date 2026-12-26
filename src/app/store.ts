import { create } from 'zustand';
import { DEFAULT_SETTINGS, ACCENT_PRESETS } from '../db/defaults';
import { loadSettings, saveSettings } from '../db';
import {
  clearPluginCatalogCache,
  loadPluginCatalogCache,
  savePluginCatalogCache,
  type PluginCatalogCache,
} from '../plugins/catalog-cache';
import type { AppSettings, DiagnosticLog, PluginManifestItem, PluginRepo } from '../types';

export interface ToastItem {
  id: string;
  message: string;
  variant: 'info' | 'success' | 'warning' | 'error';
  actionLabel?: string;
  onAction?: () => void;
}

export interface LibraryUpdateProgress {
  running: boolean;
  total: number;
  completed: number;
  currentNovel: string;
  newChapters: number;
  errors: number;
}

interface AppState {
  settings: AppSettings;
  settingsLoaded: boolean;
  sidebarCollapsed: boolean;
  commandPaletteOpen: boolean;
  shortcutsModalOpen: boolean;
  lastCollectionRoute: string;
  announcement: string;
  toasts: ToastItem[];
  diagnostics: DiagnosticLog[];
  downloadsPaused: boolean;
  updateProgress: LibraryUpdateProgress;
  pluginCatalog: PluginCatalogCache | null;

  initSettings: () => Promise<void>;
  updateSettings: (updater: (prev: AppSettings) => AppSettings) => Promise<void>;
  replaceSettings: (next: AppSettings) => Promise<void>;
  setSidebarCollapsed: (collapsed: boolean) => void;
  setCommandPaletteOpen: (open: boolean) => void;
  setShortcutsModalOpen: (open: boolean) => void;
  setLastCollectionRoute: (route: string) => void;
  announce: (text: string) => void;
  addToast: (toast: Omit<ToastItem, 'id'>) => void;
  dismissToast: (id: string) => void;
  logDiagnostic: (level: DiagnosticLog['level'], source: string, message: string, detail?: string) => void;
  clearDiagnostics: () => void;
  setDownloadsPaused: (paused: boolean) => void;
  setUpdateProgress: (progress: Partial<LibraryUpdateProgress>) => void;
  savePluginCatalog: (repos: PluginRepo[], items: PluginManifestItem[]) => Promise<void>;
  clearPluginCatalog: () => Promise<void>;
}

export function applyAppearanceToDocument(settings: AppSettings): void {
  if (typeof document === 'undefined') return;
  const root = document.documentElement;
  const { theme, accent, uiScale, density, reducedMotion, highContrast } = settings.appearance;

  const prefersDark =
    typeof window !== 'undefined' &&
    window.matchMedia &&
    window.matchMedia('(prefers-color-scheme: dark)').matches;
  const isDark = theme === 'dark' || (theme === 'system' && prefersDark);

  root.classList.toggle('dark', isDark);
  root.classList.toggle('reduced-motion', reducedMotion);
  root.dataset.density = density || 'normal';
  const prefersMoreContrast =
    typeof window !== 'undefined' &&
    window.matchMedia &&
    window.matchMedia('(prefers-contrast: more)').matches;
  root.classList.toggle('high-contrast', highContrast || prefersMoreContrast);

  const preset = ACCENT_PRESETS[accent] || ACCENT_PRESETS.indigo;
  root.style.setProperty('--lumen-accent', isDark ? preset.dark : preset.light);
  root.style.setProperty('--lumen-accent-hover', isDark ? preset.darkHover : preset.lightHover);
  root.style.setProperty('--lumen-accent-soft', isDark ? preset.darkSoft : preset.lightSoft);
  root.style.setProperty('--lumen-accent-fg', isDark ? '#0b0e14' : '#ffffff');
  root.style.setProperty('--lumen-ui-scale', String(uiScale));
}

export const useAppStore = create<AppState>((set, get) => ({
  settings: structuredClone(DEFAULT_SETTINGS),
  settingsLoaded: false,
  sidebarCollapsed: false,
  commandPaletteOpen: false,
  shortcutsModalOpen: false,
  lastCollectionRoute: '/',
  announcement: '',
  toasts: [],
  diagnostics: [],
  downloadsPaused: false,
  pluginCatalog: null,
  updateProgress: {
    running: false,
    total: 0,
    completed: 0,
    currentNovel: '',
    newChapters: 0,
    errors: 0,
  },

  initSettings: async () => {
    const [loaded, pluginCatalog] = await Promise.all([
      loadSettings(),
      loadPluginCatalogCache(),
    ]);
    applyAppearanceToDocument(loaded);
    set({ settings: loaded, settingsLoaded: true, pluginCatalog });
  },

  updateSettings: async (updater) => {
    const next = updater(get().settings);
    applyAppearanceToDocument(next);
    set({ settings: next });
    await saveSettings(next);
  },

  replaceSettings: async (next) => {
    applyAppearanceToDocument(next);
    set({ settings: next });
    await saveSettings(next);
  },

  setSidebarCollapsed: (collapsed) => set({ sidebarCollapsed: collapsed }),
  setCommandPaletteOpen: (open) => set({ commandPaletteOpen: open }),
  setShortcutsModalOpen: (open) => set({ shortcutsModalOpen: open }),
  setLastCollectionRoute: (route) => set({ lastCollectionRoute: route }),

  announce: (text) => {
    // Clear then set so identical consecutive announcements still trigger aria-live
    set({ announcement: '' });
    requestAnimationFrame(() => set({ announcement: text }));
  },

  addToast: (toast) => {
    const id = `${Date.now()}-${Math.random().toString(36).slice(2, 7)}`;
    set((s) => ({ toasts: [...s.toasts.slice(-3), { ...toast, id }] }));
    setTimeout(() => {
      get().dismissToast(id);
    }, toast.variant === 'error' ? 7000 : 4200);
  },

  dismissToast: (id) => set((s) => ({ toasts: s.toasts.filter((t) => t.id !== id) })),

  logDiagnostic: (level, source, message, detail) => {
    const entry: DiagnosticLog = {
      id: `${Date.now()}-${Math.random().toString(36).slice(2, 7)}`,
      timestamp: Date.now(),
      level,
      source,
      message,
      detail,
    };
    set((s) => ({ diagnostics: [entry, ...s.diagnostics].slice(0, 200) }));
  },

  clearDiagnostics: () => set({ diagnostics: [] }),

  setDownloadsPaused: (paused) => set({ downloadsPaused: paused }),

  setUpdateProgress: (progress) =>
    set((s) => ({ updateProgress: { ...s.updateProgress, ...progress } })),

  savePluginCatalog: async (repos, items) => {
    const pluginCatalog = await savePluginCatalogCache(repos, items);
    set({ pluginCatalog });
  },

  clearPluginCatalog: async () => {
    await clearPluginCatalogCache();
    set({ pluginCatalog: null });
  },
}));
