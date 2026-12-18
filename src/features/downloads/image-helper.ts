import { plainTextToHtml } from '../../lib/chapter-utils';
import { resolveRelativeUrl } from '../../lib/sanitize';

export function plainTextToHtmlFallback(raw: string): string {
  return plainTextToHtml(raw);
}

export function extractImageUrls(
  html: string,
  baseUrl?: string
): Array<{ raw: string; resolved: string }> {
  const results: Array<{ raw: string; resolved: string }> = [];
  const seen = new Set<string>();
  const regex = /<img[^>]+src=["']([^"']+)["']/gi;
  let m: RegExpExecArray | null;
  while ((m = regex.exec(html)) !== null) {
    const raw = m[1];
    if (!raw || raw.startsWith('lumen-img://') || raw.startsWith('blob:') || seen.has(raw)) {
      continue;
    }
    const resolved = resolveRelativeUrl(raw, baseUrl);
    if (resolved && (resolved.startsWith('data:image/') || /^https?:\/\//i.test(resolved))) {
      seen.add(raw);
      results.push({ raw, resolved });
    }
  }
  return results;
}
