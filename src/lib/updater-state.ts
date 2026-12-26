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

const NAMED_HTML_ENTITIES: Record<string, string> = {
  nbsp: ' ',
  amp: '&',
  lt: '<',
  gt: '>',
  quot: '"',
  apos: "'",
};

function decodeHtmlEntities(text: string): string {
  // Single-pass decoding guarantees entities like "&amp;lt;" become "&lt;"
  // rather than being double-unescaped into "<".
  return text.replace(/&([a-z]+|#x[0-9a-f]+|#\d+);/gi, (full, body: string) => {
    const lower = body.toLowerCase();
    if (Object.prototype.hasOwnProperty.call(NAMED_HTML_ENTITIES, lower)) {
      return NAMED_HTML_ENTITIES[lower];
    }
    if (lower.startsWith('#x')) {
      const code = Number.parseInt(lower.slice(2), 16);
      return Number.isFinite(code) && code > 0 && code <= 0x10ffff
        ? String.fromCodePoint(code)
        : full;
    }
    if (lower.startsWith('#')) {
      const code = Number.parseInt(lower.slice(1), 10);
      return Number.isFinite(code) && code > 0 && code <= 0x10ffff
        ? String.fromCodePoint(code)
        : full;
    }
    return full;
  });
}

const SKIP_CONTENT_TAGS = new Set(['script', 'style']);
const BLOCK_END_TAGS = new Set([
  'h1', 'h2', 'h3', 'h4', 'h5', 'h6', 'p', 'div', 'tr', 'ul', 'ol', 'table', 'blockquote',
]);

function extractPlainTextFromHtml(input: string): string {
  const parts: string[] = [];
  let skipTag: string | null = null;
  let i = 0;
  const len = input.length;

  while (i < len) {
    const lt = input.indexOf('<', i);
    if (lt === -1) {
      if (!skipTag) parts.push(input.slice(i));
      break;
    }

    if (lt > i && !skipTag) {
      parts.push(input.slice(i, lt));
    }

    // Find the closing '>' while respecting quoted attribute values
    let quote: string | null = null;
    let gt = lt + 1;
    while (gt < len) {
      const ch = input[gt];
      if (quote) {
        if (ch === quote) quote = null;
      } else if (ch === '"' || ch === "'") {
        quote = ch;
      } else if (ch === '>') {
        break;
      }
      gt++;
    }

    if (gt >= len) {
      // Unterminated tag fragment: drop it safely without echoing raw markup
      break;
    }

    const rawTag = input.slice(lt + 1, gt).trim();
    i = gt + 1;

    if (!rawTag || rawTag.startsWith('!') || rawTag.startsWith('?')) {
      continue;
    }

    const isClosing = rawTag.startsWith('/');
    const nameBody = isClosing ? rawTag.slice(1).trimStart() : rawTag;
    let nameEnd = 0;
    while (nameEnd < nameBody.length && /[a-z0-9]/i.test(nameBody[nameEnd])) {
      nameEnd++;
    }
    const tagName = nameBody.slice(0, nameEnd).toLowerCase();
    if (!tagName) continue;

    if (skipTag) {
      if (isClosing && tagName === skipTag) {
        skipTag = null;
      }
      continue;
    }

    if (!isClosing && SKIP_CONTENT_TAGS.has(tagName)) {
      const selfClosing = rawTag.endsWith('/');
      if (!selfClosing) skipTag = tagName;
      continue;
    }

    if (tagName === 'br') {
      parts.push('\n');
    } else if (!isClosing && tagName === 'li') {
      parts.push('\n- ');
    } else if (!isClosing && /^h[1-6]$/.test(tagName)) {
      parts.push('\n\n');
    } else if (isClosing && (tagName === 'td' || tagName === 'th')) {
      parts.push(' · ');
    } else if (isClosing && BLOCK_END_TAGS.has(tagName)) {
      parts.push('\n');
    }
  }

  return decodeHtmlEntities(parts.join(''));
}

function htmlToReadableText(input: string): string {
  const plain = extractPlainTextFromHtml(input);
  const rawLines = plain
    .split(/\r?\n/)
    .map((line) =>
      line
        .replace(/^#{1,6}\s+/, '')
        .replace(/[ \t]+/g, ' ')
        .replace(/\s*·\s*$/, '')
        .trim()
    );

  // If release notes contain both web download instructions and a
  // "What's Changed" section, show only the changelog inside the desktop app.
  const whatsChangedIdx = rawLines.findIndex((line) => /^What['’]s Changed$/i.test(line));
  let selected = whatsChangedIdx >= 0 ? rawLines.slice(whatsChangedIdx) : rawLines;

  const footerIdx = selected.findIndex(
    (line, idx) =>
      idx > 0 &&
      (/^(?:Choose your download|Verify(?:ing)? your download|Downloads?)$/i.test(line) ||
        /^-{3,}$/.test(line))
  );
  if (footerIdx > 0) {
    selected = selected.slice(0, footerIdx);
  }

  const normalized: string[] = [];
  for (const line of selected) {
    if (line.length === 0) {
      if (normalized.length > 0 && normalized[normalized.length - 1] !== '') {
        normalized.push('');
      }
    } else {
      normalized.push(line);
    }
  }

  return normalized.join('\n').trim();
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
