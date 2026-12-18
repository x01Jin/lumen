import { isChallengeDocumentTitle } from './updater-state';

const CHALLENGE_STATUSES = new Set([403, 429, 503]);

export interface ChallengeInspectionInput {
  status: number;
  headers: Record<string, string>;
  body?: string;
  isBase64?: boolean;
}

/**
 * Read a response header without relying on the header casing returned by a
 * fetch implementation or by Electron IPC serialization.
 */
export function getResponseHeader(
  headers: Record<string, string> | undefined,
  name: string
): string | undefined {
  if (!headers) return undefined;
  const wanted = name.toLowerCase();
  for (const [key, value] of Object.entries(headers)) {
    if (key.toLowerCase() === wanted) return value;
  }
  return undefined;
}

function documentTitle(html: string): string {
  const match = html.match(/<title[^>]*>([^<]*)<\/title>/i);
  return match ? match[1].trim() : '';
}

/**
 * Decide whether an HTTP response is evidence of a Cloudflare-style challenge
 * that a person may clear in a browser. This intentionally is not a general
 * "blocked" check: origin 5xx errors (including 520-526) and plain rate limits
 * must remain ordinary upstream errors.
 */
export function isConfirmedChallengeResponse(input: ChallengeInspectionInput): boolean {
  const mitigated = getResponseHeader(input.headers, 'cf-mitigated') || '';
  if (/\bchallenge\b/i.test(mitigated)) return true;

  if (!CHALLENGE_STATUSES.has(input.status)) return false;

  const server = getResponseHeader(input.headers, 'server') || '';
  if (!/\bcloudflare\b/i.test(server)) return false;
  if (input.isBase64 || typeof input.body !== 'string') return false;

  const title = documentTitle(input.body);
  return title ? isChallengeDocumentTitle(title) : false;
}

/**
 * Evidence visible in a rendered document. Challenge DOM markers cover
 * interstitials whose title has not been updated yet; ordinary multi-factor
 * login prompts are not treated as Cloudflare challenges.
 */
export function isChallengeDocumentSnapshot(
  title: string,
  text: string,
  hasChallengeDom = false
): boolean {
  if (hasChallengeDom) return true;
  if (title && isChallengeDocumentTitle(title)) return true;
  const lower = `${title}\n${text}`.slice(0, 12000).toLowerCase();
  return (
    lower.includes('checking your browser before accessing') ||
    lower.includes('enable javascript and cookies to continue') ||
    lower.includes('verify you are human') ||
    lower.includes('just a moment...')
  );
}

/** String-only variant for tests and fetched HTML. */
export function isChallengeDocument(html: string): boolean {
  return isChallengeDocumentSnapshot(documentTitle(html), html, false);
}

/**
 * Detect an origin outage page rendered by Cloudflare. Such pages are not
 * challenges and must not keep an interactive verification window open.
 */
export function isCloudflareOriginErrorDocument(title: string, text: string): boolean {
  const sample = `${title}\n${text}`.slice(0, 8000);
  return (
    /\b(?:error code[: ]*)?(?:520|521|522|523|524|525|526)\b/i.test(sample) &&
    /(?:cloudflare|connection timed out|web server is down|origin is unreachable|a timeout occurred|unknown error)/i.test(sample)
  );
}
