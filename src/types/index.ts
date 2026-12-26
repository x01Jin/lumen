export type NovelStatusValue =
  | 'Ongoing'
  | 'Completed'
  | 'Hiatus'
  | 'Cancelled'
  | 'Licensed'
  | 'Publishing Finished'
  | 'Unknown';

export interface PluginRepo {
  id: string;
  name: string;
  url: string;
  addedAt: number;
  lastFetchedAt?: number;
}

export interface PluginManifestItem {
  id: string;
  name: string;
  site: string;
  lang: string;
  version: string;
  url: string;
  iconUrl?: string;
  customJS?: string;
  customCSS?: string;
  repoId?: string;
}

export interface InstalledPlugin {
  id: string;
  meta: PluginManifestItem;
  code: string;
  enabled: boolean;
  pinned?: boolean;
  customJsEnabled?: boolean;
  customCookie?: string;
  customUserAgent?: string;
  settings: Record<string, unknown>;
  installedAt: number;
  updatedAt: number;
}

export interface PluginStoreEntry {
  key: string; // `${pluginId}:${itemKey}`
  pluginId: string;
  itemKey: string;
  value: string;
}

export interface NovelItem {
  name: string;
  path: string;
  cover?: string;
}

export interface SourceChapterItem {
  name: string;
  path: string;
  releaseTime?: string | null;
  chapterNumber?: number;
  page?: string;
}

export interface SourceNovel extends NovelItem {
  author?: string;
  artist?: string;
  genres?: string | string[];
  summary?: string;
  status?: string;
  rating?: number;
  chapters?: SourceChapterItem[];
  totalPages?: number;
}

export type FilterValue =
  | string
  | boolean
  | string[]
  | { include?: string[]; exclude?: string[] };

export interface PluginFilterOption {
  label: string;
  value: string;
}

export interface PluginFilterDef {
  label: string;
  type: string;
  value: FilterValue;
  options?: PluginFilterOption[];
}

export type PluginFilters = Record<string, PluginFilterDef>;

export interface PluginSettingDef {
  value: unknown;
  label: string;
  type: 'Text' | 'Switch' | 'Picker' | string;
  options?: { label: string; value: string }[];
}

export interface Novel {
  id?: number;
  pluginId: string;
  path: string;
  name: string;
  cover?: string;
  author?: string;
  artist?: string;
  genres: string[];
  summary?: string;
  status: NovelStatusValue;
  rating?: number;
  inLibrary: boolean;
  isLocal: boolean;
  addedAt: number;
  lastUpdatedAt: number;
  lastReadAt?: number;
  lastReadChapterId?: number;
  customTitle?: string;
  customCover?: string;
  customSummary?: string;
  totalPages?: number;
}

export interface Chapter {
  id?: number;
  novelId: number;
  path: string;
  name: string;
  number: number | null;
  position: number;
  releaseTime?: string;
  foundAt: number;
  read: boolean;
  readAt?: number;
  progress: number; // 0 to 1
  bookmarked: boolean;
  downloaded: boolean;
}

export interface ChapterContent {
  chapterId: number;
  html: string;
  downloadedAt: number;
  byteSize: number;
}

export interface CachedImage {
  key: string;
  novelId?: number;
  chapterId?: number;
  blob: Blob;
  mimeType: string;
  byteSize: number;
  createdAt: number;
}

export interface Category {
  id?: number;
  name: string;
  sortOrder: number;
}

export interface NovelCategory {
  id?: number;
  novelId: number;
  categoryId: number;
}

export interface HistoryEntry {
  id?: number;
  chapterId: number;
  novelId: number;
  readAt: number;
}

export type DownloadTaskState = 'queued' | 'downloading' | 'paused' | 'completed' | 'failed';

export interface DownloadTask {
  id?: number;
  chapterId: number;
  novelId: number;
  state: DownloadTaskState;
  attempts: number;
  error?: string;
  addedAt: number;
}

export interface DailyStat {
  day: string; // YYYY-MM-DD
  seconds: number;
  chapters: number;
}

export interface DiagnosticLog {
  id: string;
  timestamp: number;
  level: 'error' | 'warn' | 'info';
  source: string;
  message: string;
  detail?: string;
}

export interface ReplaceRule {
  id: string;
  pattern: string;
  replacement: string;
  isRegex: boolean;
  caseSensitive: boolean;
  enabled: boolean;
  novelId?: number; // undefined = global
}

export type LibraryDisplayMode = 'comfortable' | 'compact' | 'cover-only' | 'list';
export type LibrarySortField = 'title' | 'lastRead' | 'lastUpdated' | 'dateAdded' | 'unread' | 'chapterCount';
export type ReaderMode = 'scroll' | 'paged';
export type ReaderThemeId =
  | 'light'
  | 'dark'
  | 'sepia'
  | 'amoled'
  | 'high-contrast-light'
  | 'high-contrast-dark'
  | 'code-editor'
  | 'custom';

export type AccentPreset = 'indigo' | 'emerald' | 'amber' | 'rose' | 'teal' | 'slate';

export interface ShortcutMap {
  commandPalette: string;
  help: string;
  readerSettings: string;
  fullscreen: string;
  prevChapter: string;
  nextChapter: string;
  autoScroll: string;
  bookmark: string;
  tts: string;
}

export interface ReaderSettings {
  mode: ReaderMode;
  fontFamily: string;
  localFontName?: string;
  fontSize: number; // px
  fontWeight: number;
  lineHeight: number;
  paragraphSpacing: number; // em
  letterSpacing: number; // em
  wordSpacing: number; // em
  textAlign: 'left' | 'justify';
  hyphenation: boolean;
  firstLineIndent: number; // em
  maxWidthCh: number;
  sideMarginPx: number;
  verticalPaddingPx: number;
  theme: ReaderThemeId;
  followSystemTheme: boolean;
  customBg: string;
  customFg: string;
  customAccent: string;
  dimOverlay: number; // 0 to 0.65
  autoScrollSpeed: number; // px per sec
  keepAwake: boolean;
  hideChromeWhileReading: boolean;
  showProgressBar: boolean;
  showTitleHeader: boolean;
  showClock: boolean;
  showPercent: boolean;
  pagedClickZones: boolean;
  wheelScrollStep: number;
  keyScrollStep: number;
  autoMarkReadPercent: number; // 0 to 100
  prefetchNextChapter: boolean;
  autoAdvanceChapter: boolean;
  bionicEnabled: boolean;
  bionicStrength: number; // 0.3 to 0.7
  readingRulerEnabled: boolean;
  readingRulerHeight: number; // px
  readingRulerOpacity: number; // 0.05 to 0.4
  codeModeAutoShowImages: boolean;
  customCss: string;
  customJs: string;
  customJsEnabled: boolean;
}

export interface TtsSettings {
  voiceURI: string;
  rate: number;
  pitch: number;
  volume: number;
  autoAdvance: boolean;
  sleepMinutes: number; // 0 = off
  stopAfterChapters: number; // 0 = off
}

export interface AppSettings {
  general: {
    dateFormat: 'YYYY-MM-DD' | 'MMM D, YYYY' | 'DD/MM/YYYY';
    relativeTimestamps: boolean;
    confirmDelete: boolean;
    inactivityTimeoutSec: number;
  };
  appearance: {
    theme: 'light' | 'dark' | 'system';
    accent: AccentPreset;
    uiScale: number; // 0.8 to 1.5
    density: 'compact' | 'normal' | 'comfortable';
    reducedMotion: boolean;
    highContrast: boolean;
  };
  library: {
    displayMode: LibraryDisplayMode;
    coverSize: number; // 120 to 240
    showUnreadBadge: boolean;
    showDownloadedBadge: boolean;
    showSourceBadge: boolean;
    showContinueButton: boolean;
    sortField: LibrarySortField;
    sortDir: 'asc' | 'desc';
    defaultCategoryId: number | 'ask' | null;
    lastCategoryId: number | 'all';
    updateSkipCompleted: boolean;
    updateSkipNotStarted: boolean;
    updateSkipHasUnread: boolean;
    updateConcurrency: number;
    autoUpdateIntervalHours: number; // 0 = off
  };
  browse: {
    defaultView: 'grid' | 'list';
    languageFilter: string;
    globalSearchConcurrency: number;
  };
  downloads: {
    concurrency: number;
    cooldownMs: number;
    autoDownloadNewChapters: boolean;
    keepLastN: number; // 0 = unlimited
    deleteAfterReading: boolean;
  };
  reader: ReaderSettings;
  tts: TtsSettings;
  shortcutsEnabled: boolean;
  shortcuts: ShortcutMap;
  replaceRules: ReplaceRule[];
  advanced: {
    proxyBaseUrl: string;
    requestTimeoutMs: number;
    defaultUserAgent: string;
  };
}
