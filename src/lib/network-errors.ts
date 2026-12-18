/**
 * Shared, serializable network error model used by the Electron main process,
 * the preload bridge, the renderer and the plugin worker.
 *
 * Electron IPC only preserves an Error's message. Transport failures therefore
 * cross IPC as plain data so the UI can distinguish a timeout, an upstream HTTP
 * response, a challenge and a blocked address without parsing error strings.
 */

export type NetworkErrorKind =
  | 'timeout'
  | 'upstream-http'
  | 'network'
  | 'blocked';

export interface NetworkErrorDetails {
  kind: NetworkErrorKind;
  message: string;
  url?: string;
  status?: number;
  elapsedMs?: number;
  timeoutMs?: number;
  retryAfterMs?: number;
}

export type NetworkRequestErrorOptions = Omit<NetworkErrorDetails, 'message'> & {
  message?: string;
};

const NETWORK_ERROR_KINDS: readonly NetworkErrorKind[] = [
  'timeout',
  'upstream-http',
  'network',
  'blocked',
];

export function formatUpstreamErrorMessage(status: number): string {
  if (status === 429) {
    return 'The source is rate limiting requests (HTTP 429). Try again later.';
  }
  if (status === 521) {
    return 'The source is unavailable right now (HTTP 521: its web server is down). Try again later.';
  }
  if (status === 522) {
    return 'The source is unavailable right now (HTTP 522: the connection to its server timed out). Try again later.';
  }
  if (status === 523) {
    return 'The source is unavailable right now (HTTP 523: its server is unreachable). Try again later.';
  }
  if (status === 524) {
    return 'The source took too long to respond (HTTP 524). Try again later.';
  }
  if (status === 525 || status === 526) {
    return 'The source is unavailable because its secure connection could not be established. Try again later.';
  }
  if (status >= 500) {
    return `The source is unavailable right now (HTTP ${status}). Try again later.`;
  }
  return `The source rejected the request (HTTP ${status}).`;
}

function defaultMessage(options: NetworkRequestErrorOptions): string {
  switch (options.kind) {
    case 'timeout': {
      const seconds = options.timeoutMs
        ? Math.max(1, Math.round(options.timeoutMs / 1000))
        : undefined;
      return seconds
        ? `The source took too long to respond (limit ${seconds} seconds). Try again.`
        : 'The source took too long to respond. Try again.';
    }
    case 'upstream-http':
      return typeof options.status === 'number'
        ? formatUpstreamErrorMessage(options.status)
        : 'The source returned an error response. Try again later.';
    case 'blocked':
      return 'Lumen blocked that address because it is not a public source.';
    case 'network':
      return 'Could not reach the source. Check your connection and try again.';
  }
}

export class NetworkRequestError extends Error {
  readonly kind: NetworkErrorKind;
  readonly url?: string;
  readonly status?: number;
  readonly elapsedMs?: number;
  readonly timeoutMs?: number;
  readonly retryAfterMs?: number;

  constructor(options: NetworkRequestErrorOptions) {
    super(options.message || defaultMessage(options));
    this.name = 'NetworkRequestError';
    this.kind = options.kind;
    if (options.url) this.url = options.url;
    if (typeof options.status === 'number') this.status = options.status;
    if (typeof options.elapsedMs === 'number') this.elapsedMs = options.elapsedMs;
    if (typeof options.timeoutMs === 'number') this.timeoutMs = options.timeoutMs;
    if (typeof options.retryAfterMs === 'number') this.retryAfterMs = options.retryAfterMs;
  }

  toDetails(): NetworkErrorDetails {
    return {
      kind: this.kind,
      message: this.message,
      ...(this.url ? { url: this.url } : {}),
      ...(typeof this.status === 'number' ? { status: this.status } : {}),
      ...(typeof this.elapsedMs === 'number' ? { elapsedMs: this.elapsedMs } : {}),
      ...(typeof this.timeoutMs === 'number' ? { timeoutMs: this.timeoutMs } : {}),
      ...(typeof this.retryAfterMs === 'number' ? { retryAfterMs: this.retryAfterMs } : {}),
    };
  }
}

export function isNetworkErrorDetails(value: unknown): value is NetworkErrorDetails {
  if (!value || typeof value !== 'object') return false;
  const data = value as Record<string, unknown>;
  return (
    typeof data.kind === 'string' &&
    (NETWORK_ERROR_KINDS as readonly string[]).includes(data.kind) &&
    typeof data.message === 'string'
  );
}

export function networkErrorFromDetails(details: NetworkErrorDetails): NetworkRequestError {
  return new NetworkRequestError(details);
}

/**
 * Convert arbitrary caught errors into data safe to send over an IPC boundary.
 * NetworkRequestError fields survive intact; everything else becomes a generic
 * transport error with an explicit message.
 */
export function serializeNetworkFailure(
  error: unknown,
  options: { url?: string; elapsedMs?: number } = {}
): NetworkErrorDetails {
  if (error instanceof NetworkRequestError) return error.toDetails();
  if (isNetworkErrorDetails(error)) return error;

  const message = error instanceof Error ? error.message : String(error || '');
  return {
    kind: 'network',
    message: message || 'Network request failed.',
    ...(options.url ? { url: options.url } : {}),
    ...(typeof options.elapsedMs === 'number' ? { elapsedMs: options.elapsedMs } : {}),
  };
}

export function createUpstreamResponseError(
  status: number,
  options: { url?: string; fallbackMessage?: string } = {}
): NetworkRequestError {
  const message =
    status >= 500 || status === 429
      ? formatUpstreamErrorMessage(status)
      : options.fallbackMessage || formatUpstreamErrorMessage(status);
  return new NetworkRequestError({
    kind: 'upstream-http',
    status,
    url: options.url,
    message,
  });
}
