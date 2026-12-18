export type UpdateChannel = 'stable' | 'beta';

export type UpdaterStage =
  | 'unsupported'
  | 'idle'
  | 'checking'
  | 'available'
  | 'not-available'
  | 'downloading'
  | 'downloaded'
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

export function normalizeReleaseNotes(notes: unknown): string | undefined {
  if (typeof notes === 'string') return notes.trim() || undefined;
  if (Array.isArray(notes)) {
    const joined = notes
      .map((entry) => {
        if (typeof entry === 'string') return entry;
        if (entry && typeof entry === 'object' && 'note' in entry) {
          return String((entry as { note?: unknown }).note ?? '');
        }
        return '';
      })
      .filter(Boolean)
      .join('\n\n');
    return joined || undefined;
  }
  return undefined;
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
