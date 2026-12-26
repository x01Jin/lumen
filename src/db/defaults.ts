import type { AccentPreset, AppSettings, ReaderThemeId } from '../types';

export interface ReaderThemePalette {
  id: ReaderThemeId;
  label: string;
  bg: string;
  fg: string;
  muted: string;
  surface: string;
  border: string;
  accent: string;
  isDark: boolean;
}

// Every built-in theme guarantees >= 4.5:1 (most >= 7:1) WCAG 2.2 AA contrast between fg and bg.
export const READER_THEMES: Record<Exclude<ReaderThemeId, 'custom'>, ReaderThemePalette> = {
  light: {
    id: 'light',
    label: 'Paper Light',
    bg: '#ffffff',
    fg: '#1a1f29',
    muted: '#525f72',
    surface: '#f4f6f9',
    border: '#e2e8f0',
    accent: '#4338ca',
    isDark: false,
  },
  sepia: {
    id: 'sepia',
    label: 'Warm Sepia',
    bg: '#f5efe2',
    fg: '#2c2219',
    muted: '#614f3d',
    surface: '#ebe2cf',
    border: '#d6c8ae',
    accent: '#9a3412',
    isDark: false,
  },
  dark: {
    id: 'dark',
    label: 'Slate Dark',
    bg: '#11161f',
    fg: '#dde5f0',
    muted: '#94a3b8',
    surface: '#19202c',
    border: '#273142',
    accent: '#818cf8',
    isDark: true,
  },
  amoled: {
    id: 'amoled',
    label: 'AMOLED Black',
    bg: '#000000',
    fg: '#d8dee9',
    muted: '#8f9bb0',
    surface: '#0d1017',
    border: '#1f2633',
    accent: '#93c5fd',
    isDark: true,
  },
  'high-contrast-light': {
    id: 'high-contrast-light',
    label: 'High Contrast Light',
    bg: '#ffffff',
    fg: '#000000',
    muted: '#27272a',
    surface: '#f4f4f5',
    border: '#000000',
    accent: '#1d4ed8',
    isDark: false,
  },
  'high-contrast-dark': {
    id: 'high-contrast-dark',
    label: 'High Contrast Dark',
    bg: '#000000',
    fg: '#ffffff',
    muted: '#d4d4d8',
    surface: '#121212',
    border: '#ffffff',
    accent: '#fde047',
    isDark: true,
  },
  // VS Code Dark Modern palette. The reader renders the chapter as a full-width
  // IDE document (line-numbered rows, fold markers, syntax-colored prose).
  'code-editor': {
    id: 'code-editor',
    label: 'Code Editor',
    bg: '#1f1f1f',
    fg: '#cccccc',
    muted: '#9d9d9d',
    surface: '#181818',
    border: '#2b2b2b',
    accent: '#4daafc',
    isDark: true,
  },
};

export const ACCENT_PRESETS: Record<
  AccentPreset,
  { label: string; light: string; lightHover: string; lightSoft: string; dark: string; darkHover: string; darkSoft: string }
> = {
  indigo: {
    label: 'Indigo',
    light: '#4f46e5',
    lightHover: '#4338ca',
    lightSoft: '#eef2ff',
    dark: '#818cf8',
    darkHover: '#6366f1',
    darkSoft: 'rgba(129, 140, 248, 0.16)',
  },
  emerald: {
    label: 'Emerald',
    light: '#047857',
    lightHover: '#065f46',
    lightSoft: '#ecfdf5',
    dark: '#34d399',
    darkHover: '#10b981',
    darkSoft: 'rgba(52, 211, 153, 0.16)',
  },
  amber: {
    label: 'Amber',
    light: '#b45309',
    lightHover: '#92400e',
    lightSoft: '#fffbeb',
    dark: '#fbbf24',
    darkHover: '#f59e0b',
    darkSoft: 'rgba(251, 191, 36, 0.16)',
  },
  rose: {
    label: 'Rose',
    light: '#be123c',
    lightHover: '#9f1239',
    lightSoft: '#fff1f2',
    dark: '#fb7185',
    darkHover: '#f43f5e',
    darkSoft: 'rgba(251, 113, 133, 0.16)',
  },
  teal: {
    label: 'Teal',
    light: '#0f766e',
    lightHover: '#115e59',
    lightSoft: '#f0fdfa',
    dark: '#2dd4bf',
    darkHover: '#14b8a6',
    darkSoft: 'rgba(45, 212, 191, 0.16)',
  },
  slate: {
    label: 'Slate',
    light: '#334155',
    lightHover: '#1e293b',
    lightSoft: '#f1f5f9',
    dark: '#cbd5e1',
    darkHover: '#94a3b8',
    darkSoft: 'rgba(203, 213, 225, 0.16)',
  },
};

export const READER_FONTS = [
  { id: 'Literata', label: 'Literata (Book Serif)', stack: '"Literata", Georgia, serif' },
  { id: 'Merriweather', label: 'Merriweather (Editorial Serif)', stack: '"Merriweather", Georgia, serif' },
  { id: 'Source Serif 4', label: 'Source Serif 4 (Classic Serif)', stack: '"Source Serif 4", Georgia, serif' },
  { id: 'Inter', label: 'Inter (Clean Sans)', stack: '"Inter", system-ui, sans-serif' },
  { id: 'Atkinson Hyperlegible', label: 'Atkinson Hyperlegible (Low-Vision / Dyslexia)', stack: '"Atkinson Hyperlegible", system-ui, sans-serif' },
  { id: 'Lexend', label: 'Lexend (Reading Fluency / Dyslexia)', stack: '"Lexend", system-ui, sans-serif' },
  { id: 'system-serif', label: 'System Serif', stack: 'Georgia, "Times New Roman", serif' },
  { id: 'system-sans', label: 'System Sans', stack: 'system-ui, -apple-system, BlinkMacSystemFont, sans-serif' },
] as const;

export const DEFAULT_USER_AGENT =
  'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Safari/537.36';

export const DEFAULT_SETTINGS: AppSettings = {
  general: {
    dateFormat: 'MMM D, YYYY',
    relativeTimestamps: true,
    confirmDelete: true,
    inactivityTimeoutSec: 120,
  },
  appearance: {
    theme: 'system',
    accent: 'indigo',
    uiScale: 1,
    density: 'normal',
    reducedMotion: false,
    highContrast: false,
  },
  library: {
    displayMode: 'comfortable',
    coverSize: 168,
    showUnreadBadge: true,
    showDownloadedBadge: true,
    showSourceBadge: true,
    showContinueButton: true,
    sortField: 'lastRead',
    sortDir: 'desc',
    defaultCategoryId: null,
    lastCategoryId: 'all',
    updateSkipCompleted: true,
    updateSkipNotStarted: false,
    updateSkipHasUnread: false,
    updateConcurrency: 3,
    autoUpdateIntervalHours: 0,
  },
  browse: {
    defaultView: 'grid',
    languageFilter: 'All',
    globalSearchConcurrency: 4,
  },
  downloads: {
    concurrency: 2,
    cooldownMs: 1000,
    autoDownloadNewChapters: false,
    keepLastN: 0,
    deleteAfterReading: false,
  },
  reader: {
    mode: 'scroll',
    fontFamily: 'Literata',
    fontSize: 19,
    fontWeight: 400,
    lineHeight: 1.75,
    paragraphSpacing: 1.0,
    letterSpacing: 0,
    wordSpacing: 0,
    textAlign: 'left',
    hyphenation: false,
    firstLineIndent: 0,
    maxWidthCh: 68,
    sideMarginPx: 32,
    verticalPaddingPx: 48,
    theme: 'light',
    followSystemTheme: true,
    customBg: '#faf8f5',
    customFg: '#1f2328',
    customAccent: '#4f46e5',
    dimOverlay: 0,
    autoScrollSpeed: 42,
    keepAwake: true,
    hideChromeWhileReading: true,
    showProgressBar: true,
    showTitleHeader: true,
    showClock: true,
    showPercent: true,
    pagedClickZones: true,
    wheelScrollStep: 120,
    keyScrollStep: 160,
    autoMarkReadPercent: 90,
    prefetchNextChapter: true,
    autoAdvanceChapter: false,
    bionicEnabled: false,
    bionicStrength: 0.45,
    readingRulerEnabled: false,
    readingRulerHeight: 52,
    readingRulerOpacity: 0.14,
    codeModeAutoShowImages: false,
    customCss: '',
    customJs: '',
    customJsEnabled: false,
  },
  tts: {
    voiceURI: '',
    rate: 1.0,
    pitch: 1.0,
    volume: 1.0,
    autoAdvance: true,
    sleepMinutes: 0,
    stopAfterChapters: 0,
  },
  shortcutsEnabled: true,
  shortcuts: {
    commandPalette: 'Ctrl+K',
    help: '?',
    readerSettings: 's',
    fullscreen: 'f',
    prevChapter: '[',
    nextChapter: ']',
    autoScroll: 'Space',
    bookmark: 'b',
    tts: 't',
  },
  replaceRules: [],
  advanced: {
    proxyBaseUrl: '',
    requestTimeoutMs: 30000,
    defaultUserAgent: DEFAULT_USER_AGENT,
  },
};

export const LEGACY_DEFAULT_REQUEST_TIMEOUT_MS = 15_000;

export function mergeWithDefaultSettings(partial: Partial<AppSettings> | undefined): AppSettings {
  if (!partial) return structuredClone(DEFAULT_SETTINGS);
  // Earlier builds persisted 15 seconds as their default. Move that value to
  // the new default once; explicit non-default choices are preserved.
  const migratedTimeout =
    partial.advanced?.requestTimeoutMs === LEGACY_DEFAULT_REQUEST_TIMEOUT_MS
      ? DEFAULT_SETTINGS.advanced.requestTimeoutMs
      : partial.advanced?.requestTimeoutMs;
  return {
    general: { ...DEFAULT_SETTINGS.general, ...partial.general },
    appearance: { ...DEFAULT_SETTINGS.appearance, ...partial.appearance },
    library: { ...DEFAULT_SETTINGS.library, ...partial.library },
    browse: { ...DEFAULT_SETTINGS.browse, ...partial.browse },
    downloads: { ...DEFAULT_SETTINGS.downloads, ...partial.downloads },
    reader: {
      ...DEFAULT_SETTINGS.reader,
      ...partial.reader,
      codeModeAutoShowImages:
        partial.reader?.codeModeAutoShowImages ?? DEFAULT_SETTINGS.reader.codeModeAutoShowImages,
    },
    tts: { ...DEFAULT_SETTINGS.tts, ...partial.tts },
    shortcutsEnabled: partial.shortcutsEnabled ?? DEFAULT_SETTINGS.shortcutsEnabled,
    shortcuts: { ...DEFAULT_SETTINGS.shortcuts, ...partial.shortcuts },
    replaceRules: Array.isArray(partial.replaceRules) ? partial.replaceRules : [],
    advanced: {
      ...DEFAULT_SETTINGS.advanced,
      ...partial.advanced,
      ...(typeof migratedTimeout === 'number' ? { requestTimeoutMs: migratedTimeout } : {}),
    },
  };
}
