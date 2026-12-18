import dayjs from 'dayjs';
import type { InstalledPlugin, NovelStatusValue } from '../types';

const STATUS_MAP: Record<string, NovelStatusValue> = {
  ongoing: 'Ongoing',
  publishing: 'Ongoing',
  active: 'Ongoing',
  updating: 'Ongoing',
  completed: 'Completed',
  complete: 'Completed',
  finished: 'Completed',
  ended: 'Completed',
  hiatus: 'Hiatus',
  'on hiatus': 'Hiatus',
  paused: 'Hiatus',
  cancelled: 'Cancelled',
  canceled: 'Cancelled',
  dropped: 'Cancelled',
  discontinued: 'Cancelled',
  licensed: 'Licensed',
  'publishing finished': 'Publishing Finished',
};

export function normalizeStatus(raw: string | undefined | null): NovelStatusValue {
  if (!raw || typeof raw !== 'string') return 'Unknown';
  const key = raw.trim().toLowerCase();
  return STATUS_MAP[key] ?? 'Unknown';
}

export function extractChapterNumber(name: string, explicitNumber?: number | null): number | null {
  if (typeof explicitNumber === 'number' && Number.isFinite(explicitNumber) && explicitNumber >= 0) {
    return explicitNumber;
  }
  if (!name) return null;

  // Common light novel patterns: "Chapter 12.5", "Ch. 42", "Ep 7", "#14", "14 - Title"
  const patterns = [
    /(?:chapter|chap|ch|episode|ep|part)\.?\s*#?\s*(\d+(?:\.\d+)?)/i,
    /#(\d+(?:\.\d+)?)\b/,
    /^(\d+(?:\.\d+)?)\s*[:\-–—.\s]/,
    /\b(\d+(?:\.\d+)?)\b/,
  ];

  for (const regex of patterns) {
    const match = name.match(regex);
    if (match && match[1]) {
      const n = Number(match[1]);
      if (Number.isFinite(n)) return n;
    }
  }
  return null;
}

export interface ChapterGap {
  afterIndex: number;
  missingStart: number;
  missingEnd: number;
  missingCount: number;
}

/**
 * Detects missing integer chapter numbers in an ordered list of chapters.
 * Works regardless of ascending or descending sort direction.
 */
export function findChapterGaps(
  chapters: Array<{ number: number | null }>
): Map<number, ChapterGap> {
  const gaps = new Map<number, ChapterGap>();
  if (chapters.length < 2) return gaps;

  for (let i = 0; i < chapters.length - 1; i++) {
    const curr = chapters[i].number;
    const next = chapters[i + 1].number;
    if (curr === null || next === null) continue;
    const lo = Math.floor(Math.min(curr, next));
    const hi = Math.floor(Math.max(curr, next));
    const diff = hi - lo;
    if (diff > 1) {
      gaps.set(i, {
        afterIndex: i,
        missingStart: lo + 1,
        missingEnd: hi - 1,
        missingCount: diff - 1,
      });
    }
  }
  return gaps;
}

export function plainTextToHtml(raw: string): string {
  if (!raw) return '<p></p>';
  // If HTML tags are already present, return as-is
  if (/<\/?(?:p|div|br|h[1-6]|section|article|blockquote|ul|ol|li|img|span|em|strong|i|b)\b/i.test(raw)) {
    return raw;
  }
  const paragraphs = raw
    .replace(/\r\n/g, '\n')
    .split(/\n{1,}/)
    .map((line) => line.trim())
    .filter((line) => line.length > 0);

  if (paragraphs.length === 0) return '<p></p>';
  return paragraphs
    .map((p) => {
      const escaped = p
        .replace(/&/g, '&amp;')
        .replace(/</g, '&lt;')
        .replace(/>/g, '&gt;');
      return `<p>${escaped}</p>`;
    })
    .join('\n');
}

export function compareVersions(a: string, b: string): number {
  const pa = a.replace(/^v/i, '').split('.').map((n) => parseInt(n, 10) || 0);
  const pb = b.replace(/^v/i, '').split('.').map((n) => parseInt(n, 10) || 0);
  const len = Math.max(pa.length, pb.length);
  for (let i = 0; i < len; i++) {
    const da = pa[i] ?? 0;
    const db = pb[i] ?? 0;
    if (da > db) return 1;
    if (da < db) return -1;
  }
  return 0;
}

export function matchPluginByUrl(
  rawUrl: string,
  plugins: InstalledPlugin[]
): { plugin: InstalledPlugin; path: string } | null {
  let target: URL;
  try {
    target = new URL(rawUrl.trim());
  } catch {
    return null;
  }

  for (const plugin of plugins) {
    if (!plugin.meta.site) continue;
    try {
      const siteUrl = new URL(plugin.meta.site);
      const siteHost = siteUrl.hostname.replace(/^www\./, '').toLowerCase();
      const targetHost = target.hostname.replace(/^www\./, '').toLowerCase();
      if (siteHost === targetHost) {
        const siteBase = plugin.meta.site.replace(/\/+$/, '');
        let path = rawUrl.trim();
        if (path.toLowerCase().startsWith(siteBase.toLowerCase())) {
          path = path.slice(siteBase.length);
        } else {
          path = `${target.pathname}${target.search}`;
        }
        path = path.replace(/^\/+/, '');
        return { plugin, path };
      }
    } catch {
      // Skip malformed site URLs
    }
  }
  return null;
}

export function formatBytes(bytes: number): string {
  if (!Number.isFinite(bytes) || bytes <= 0) return '0 B';
  const units = ['B', 'KB', 'MB', 'GB'];
  let val = bytes;
  let idx = 0;
  while (val >= 1024 && idx < units.length - 1) {
    val /= 1024;
    idx++;
  }
  return `${val < 10 && idx > 0 ? val.toFixed(1) : Math.round(val)} ${units[idx]}`;
}

export function formatDateValue(
  timestamp: number | undefined,
  format: 'YYYY-MM-DD' | 'MMM D, YYYY' | 'DD/MM/YYYY',
  relative: boolean
): string {
  if (!timestamp) return '—';
  const d = dayjs(timestamp);
  if (relative) {
    const diffSec = Math.floor((Date.now() - timestamp) / 1000);
    if (diffSec < 60) return 'Just now';
    if (diffSec < 3600) return `${Math.floor(diffSec / 60)}m ago`;
    if (diffSec < 86400) return `${Math.floor(diffSec / 3600)}h ago`;
    if (diffSec < 86400 * 7) return `${Math.floor(diffSec / 86400)}d ago`;
  }
  return d.format(format);
}


