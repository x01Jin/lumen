import { compareVersions } from './chapter-utils';

export type UpdateChannel = 'stable' | 'beta';

export type UpdaterStage =
  | 'unsupported'
  | 'idle'
  | 'checking'
  | 'available'
  | 'not-available'
  | 'downloading'
  | 'downloaded'
  | 'installing'
  | 'error';

export interface AppUpdateState {
  stage: UpdaterStage;
  currentVersion: string;
  availableVersion?: string;
  releaseNotes?: string;
  progressPercent?: number;
  bytesPerSecond?: number;
  channel: UpdateChannel;
  checkedAt?: number;
  error?: string;
}

export function createInitialUpdateState(
  currentVersion: string,
  supported: boolean,
  channel: UpdateChannel = 'stable'
): AppUpdateState {
  return {
    stage: supported ? 'idle' : 'unsupported',
    currentVersion,
    channel,
  };
}

export function formatUpdateError(error: unknown, fallback: string): string {
  const message = error instanceof Error ? error.message : String(error || fallback);
  if (/ENOENT.*app-update\.yml|app-update\.yml.*ENOENT/i.test(message)) {
    return 'This installation is missing its update metadata. Install the latest Lumen release once to enable updates here.';
  }
  return message;
}

function decodeHtmlEntities(text: string): string {
  return text
    .replace(/&nbsp;/gi, ' ')
    .replace(/&amp;/gi, '&')
    .replace(/&lt;/gi, '<')
    .replace(/&gt;/gi, '>')
    .replace(/&quot;/gi, '"')
    .replace(/&#0*39;|&apos;/gi, "'")
    .replace(/&#x([0-9a-f]+);/gi, (_m, hex: string) => {
      const code = Number.parseInt(hex, 16);
      return Number.isFinite(code) ? String.fromCodePoint(code) : '';
    })
    .replace(/&#(\d+);/g, (_m, dec: string) => {
      const code = Number.parseInt(dec, 10);
      return Number.isFinite(code) ? String.fromCodePoint(code) : '';
    });
}

function htmlToReadableText(input: string): string {
  // If GitHub release notes include both web download instructions and a
  // "What's Changed" changelog, keep the changelog for the in-app updater.
  const whatsChangedMatch = input.match(/<h[1-6][^>]*>\s*What['’&#0-9;]*s\s+Changed\s*<\/h[1-6]>/i);
  let source = whatsChangedMatch && whatsChangedMatch.index !== undefined
    ? input.slice(whatsChangedMatch.index)
    : input;

  // Strip trailing web-only download/verification footer sections if present
  // after the changelog.
  const footerMatch = source.match(
    /(?:<hr\s*\/?>\s*)?<h[1-6][^>]*>\s*(?:Choose\s+your\s+download|Verify(?:ing)?\s+your\s+download|Downloads?)\s*<\/h[1-6]>/i
  );
  if (footerMatch && footerMatch.index !== undefined && footerMatch.index > 0) {
    source = source.slice(0, footerMatch.index);
  }

  let text = source
    .replace(/<script[\s\S]*?<\/script>/gi, '')
    .replace(/<style[\s\S]*?<\/style>/gi, '')
    .replace(/<br\s*\/?>/gi, '\n')
    .replace(/<\/h[1-6]>/gi, '\n')
    .replace(/<h[1-6][^>]*>/gi, '\n')
    .replace(/<li[^>]*>/gi, '\n- ')
    .replace(/<\/li>/gi, '')
    .replace(/<\/(?:p|div|tr|ul|ol|table|blockquote)>/gi, '\n')
    .replace(/<\/t[dh]>/gi, ' · ')
    .replace(/<[^>]+>/g, '');

  text = decodeHtmlEntities(text);

  // Also trim plain-Markdown web download footers when notes arrive as Markdown
  const mdWhatsChanged = text.match(/(?:^|\n)#{1,6}\s*What['’]s\s+Changed\b/i);
  if (mdWhatsChanged && mdWhatsChanged.index !== undefined) {
    text = text.slice(mdWhatsChanged.index);
  }
  const mdFooter = text.match(
    /\n(?:---\s*\n)?#{1,6}\s*(?:Choose\s+your\s+download|Verify(?:ing)?\s+your\s+download|Downloads?)\b/i
  );
  if (mdFooter && mdFooter.index !== undefined && mdFooter.index > 0) {
    text = text.slice(0, mdFooter.index);
  }

  const lines = text
    .split(/\r?\n/)
    .map((line) =>
      line
        .replace(/^#{1,6}\s+/, '')
        .replace(/[ \t]+/g, ' ')
        .replace(/\s*·\s*$/, '')
        .trim()
    )
    .filter((line, index, arr) => line.length > 0 || (index > 0 && arr[index - 1].length > 0));

  return lines.join('\n').trim();
}

export function normalizeReleaseNotes(notes: unknown): string | undefined {
  let raw = '';
  if (typeof notes === 'string') {
    raw = notes.trim();
  } else if (Array.isArray(notes)) {
    raw = notes
      .map((entry) => {
        if (typeof entry === 'string') return entry;
        if (entry && typeof entry === 'object' && 'note' in entry) {
          return String((entry as { note?: unknown }).note ?? '');
        }
        return '';
      })
      .filter(Boolean)
      .join('\n\n')
      .trim();
  }
  if (!raw) return undefined;
  const cleaned = htmlToReadableText(raw);
  return cleaned || undefined;
}

/**
 * Returns true when a cached installer left in electron-updater's pending
 * directory is for the already-running (or an older) version and can be
 * safely deleted on startup.
 */
export function shouldCleanupPendingUpdate(
  pendingVersion: string | undefined,
  currentVersion: string
): boolean {
  if (!pendingVersion || !currentVersion) return false;
  const cleanPending = pendingVersion.trim().replace(/^v/i, '');
  const cleanCurrent = currentVersion.trim().replace(/^v/i, '');
  if (!/^\d+\.\d+\.\d+/.test(cleanPending) || !/^\d+\.\d+\.\d+/.test(cleanCurrent)) {
    return false;
  }
  return compareVersions(cleanPending, cleanCurrent) <= 0;
}

/**
 * Pure check used by Electron's WebView solver to decide whether a loaded
 * document still displays a Cloudflare / bot challenge interstitial.
 */
export function isChallengeDocumentTitle(title: string): boolean {
  const lower = title.trim().toLowerCase();
  if (!lower) return false;
  return (
    lower === 'just a moment...' ||
    lower === 'attention required! | cloudflare' ||
    lower === 'one moment...' ||
    lower === 'un instant...' ||
    lower === 'bot verification' ||
    lower === 'ddos-guard' ||
    lower === 'checking your browser...' ||
    lower.includes('cloudflare')
  );
}
