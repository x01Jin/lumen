import DOMPurify from 'dompurify';
import { plainTextToHtml } from './chapter-utils';

export interface SanitizeOptions {
  baseUrl?: string;
  imageProxyBuilder?: (absoluteUrl: string) => string;
  offlineImageMap?: Record<string, string>; // original/resolved src -> objectURL
}

const ALLOWED_TAGS = [
  'p',
  'br',
  'div',
  'span',
  'h1',
  'h2',
  'h3',
  'h4',
  'h5',
  'h6',
  'blockquote',
  'pre',
  'code',
  'em',
  'i',
  'strong',
  'b',
  'u',
  's',
  'del',
  'sub',
  'sup',
  'hr',
  'ul',
  'ol',
  'li',
  'dl',
  'dt',
  'dd',
  'table',
  'thead',
  'tbody',
  'tr',
  'th',
  'td',
  'figure',
  'figcaption',
  'img',
  'a',
  'ruby',
  'rt',
  'rp',
  'small',
  'mark',
  'section',
  'article',
];

const ALLOWED_ATTR = [
  'href',
  'src',
  'alt',
  'title',
  'colspan',
  'rowspan',
  'class',
  'dir',
  'lang',
  'data-lumen-img',
  'data-original-src',
];

export function resolveRelativeUrl(raw: string, baseUrl?: string): string {
  const trimmed = raw.trim();
  if (!trimmed) return '';
  if (
    trimmed.startsWith('data:') ||
    trimmed.startsWith('blob:') ||
    trimmed.startsWith('lumen-img://')
  ) {
    return trimmed;
  }
  if (/^https?:\/\//i.test(trimmed)) return trimmed;
  if (trimmed.startsWith('//')) return `https:${trimmed}`;
  if (!baseUrl) return trimmed;
  try {
    const resolved = new URL(trimmed, baseUrl);
    if (resolved.protocol === 'http:' || resolved.protocol === 'https:') {
      return resolved.toString();
    }
  } catch {
    // Return empty for malformed or unsafe protocols
  }
  return '';
}

export const ALLOWED_URI_REGEXP =
  /^(?:(?:https?|blob|lumen-img):|data:image\/(?:png|jpeg|jpg|gif|webp|avif|svg\+xml);)/i;

/**
 * Pipeline: plain-text conversion -> DOMPurify -> relative URL resolution -> proxy/offline image src rewrite.
 */
export function sanitizeChapterHtml(rawHtml: string, options: SanitizeOptions = {}): string {
  const html = plainTextToHtml(rawHtml);

  // In Node unit-test environments DOMPurify may not have a window DOM; guard gracefully
  if (typeof window === 'undefined' || typeof DOMParser === 'undefined') {
    // Strip scripts/event handlers conservatively for headless tests
    let stripped = html
      .replace(/<script[\s\S]*?<\/script>/gi, '')
      .replace(/<iframe[\s\S]*?<\/iframe>/gi, '')
      .replace(/\son[a-z]+\s*=\s*(?:"[^"]*"|'[^']*'|[^\s>]+)/gi, '')
      .replace(/javascript:/gi, '');
    if (options.offlineImageMap) {
      for (const [token, objectUrl] of Object.entries(options.offlineImageMap)) {
        stripped = stripped.split(token).join(objectUrl);
      }
    }
    return stripped;
  }

  const clean = DOMPurify.sanitize(html, {
    ALLOWED_TAGS,
    ALLOWED_ATTR,
    ALLOWED_URI_REGEXP,
    FORBID_TAGS: ['script', 'style', 'iframe', 'object', 'embed', 'form', 'input', 'button', 'svg', 'math'],
    FORBID_ATTR: ['style', 'onerror', 'onload', 'onclick', 'onmouseover'],
    ALLOW_DATA_ATTR: false,
  });

  const parser = new DOMParser();
  const doc = parser.parseFromString(`<div>${clean}</div>`, 'text/html');
  const root = doc.body.firstElementChild;
  if (!root) return clean;

  // Rewrite links safely
  const links = root.querySelectorAll('a[href]');
  links.forEach((a) => {
    const href = a.getAttribute('href') || '';
    const resolved = resolveRelativeUrl(href, options.baseUrl);
    if (!resolved || !/^https?:\/\//i.test(resolved)) {
      a.removeAttribute('href');
    } else {
      a.setAttribute('href', resolved);
      a.setAttribute('target', '_blank');
      a.setAttribute('rel', 'noopener noreferrer');
    }
  });

  // Rewrite images to offline blob URLs or proxy URLs
  const imgs = root.querySelectorAll('img');
  imgs.forEach((img) => {
    const rawSrc = img.getAttribute('src') || img.getAttribute('data-src') || '';
    if (!rawSrc) {
      img.remove();
      return;
    }

    if (options.offlineImageMap && options.offlineImageMap[rawSrc]) {
      img.setAttribute('src', options.offlineImageMap[rawSrc]);
      img.setAttribute('loading', 'lazy');
      return;
    }

    const resolved = resolveRelativeUrl(rawSrc, options.baseUrl);
    if (options.offlineImageMap && options.offlineImageMap[resolved]) {
      img.setAttribute('src', options.offlineImageMap[resolved]);
      img.setAttribute('loading', 'lazy');
      return;
    }

    if (!resolved || resolved.startsWith('lumen-img://')) {
      img.remove();
      return;
    }

    if (resolved.startsWith('data:image/') || resolved.startsWith('blob:')) {
      img.setAttribute('src', resolved);
    } else if (options.imageProxyBuilder && /^https?:\/\//i.test(resolved)) {
      img.setAttribute('src', options.imageProxyBuilder(resolved));
    } else {
      img.setAttribute('src', resolved);
    }
    img.setAttribute('referrerpolicy', 'no-referrer');
    img.setAttribute('loading', 'lazy');
  });

  return root.innerHTML;
}

export function extractImageUrls(html: string, baseUrl?: string): string[] {
  const urls: string[] = [];
  const regex = /<img[^>]+src=["']([^"']+)["']/gi;
  let match: RegExpExecArray | null;
  while ((match = regex.exec(html)) !== null) {
    const raw = match[1];
    if (!raw || raw.startsWith('data:') || raw.startsWith('blob:') || raw.startsWith('lumen-img://')) {
      continue;
    }
    const resolved = resolveRelativeUrl(raw, baseUrl);
    if (resolved && /^https?:\/\//i.test(resolved) && !urls.includes(resolved)) {
      urls.push(resolved);
    }
  }
  return urls;
}
