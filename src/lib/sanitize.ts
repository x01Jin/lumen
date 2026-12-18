import DOMPurify from 'dompurify';
import { DomUtils, parseDocument } from 'htmlparser2';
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

const ALLOWED_TAG_SET = new Set(ALLOWED_TAGS);
const ALLOWED_ATTR_SET = new Set(ALLOWED_ATTR);
type DomNode = ReturnType<typeof parseDocument>['children'][number];

function sanitizeFallbackAttributes(
  tagName: string,
  rawAttributes: Record<string, string>,
  options: SanitizeOptions
): Record<string, string> | null {
  const attributes: Record<string, string> = {};
  for (const [rawName, value] of Object.entries(rawAttributes)) {
    const name = rawName.toLowerCase();
    if (!ALLOWED_ATTR_SET.has(name)) continue;
    if ((name === 'href' || name === 'src') && !ALLOWED_URI_REGEXP.test(value.trim())) {
      continue;
    }
    attributes[name] = value;
  }

  if (tagName === 'a') {
    const resolved = resolveRelativeUrl(attributes.href || '', options.baseUrl);
    if (!resolved || !/^https?:\/\//i.test(resolved)) {
      delete attributes.href;
    } else {
      attributes.href = resolved;
      attributes.target = '_blank';
      attributes.rel = 'noopener noreferrer';
    }
  }

  if (tagName === 'img') {
    const originalSrc = (attributes.src || '').trim();
    if (!originalSrc) return null;

    if (options.offlineImageMap?.[originalSrc]) {
      attributes.src = options.offlineImageMap[originalSrc];
    } else {
      const resolved = resolveRelativeUrl(originalSrc, options.baseUrl);
      if (options.offlineImageMap?.[resolved]) {
        attributes.src = options.offlineImageMap[resolved];
      } else if (!resolved || resolved.startsWith('lumen-img://')) {
        return null;
      } else if (
        resolved.startsWith('data:image/') ||
        resolved.startsWith('blob:')
      ) {
        attributes.src = resolved;
      } else if (
        options.imageProxyBuilder &&
        /^https?:\/\//i.test(resolved)
      ) {
        attributes.src = options.imageProxyBuilder(resolved);
      } else if (/^(?:https?:\/\/|data:image\/|blob:)/i.test(resolved)) {
        attributes.src = resolved;
      } else {
        return null;
      }
    }
    attributes.referrerpolicy = 'no-referrer';
    attributes.loading = 'lazy';
  }

  return attributes;
}

function sanitizeFallbackNode(node: DomNode, options: SanitizeOptions): boolean {
  if (node.type === 'text') return true;
  if (node.type !== 'tag' && node.type !== 'script' && node.type !== 'style') return false;

  const tagName = node.name.toLowerCase();
  if (!ALLOWED_TAG_SET.has(tagName)) return false;

  const attributes = sanitizeFallbackAttributes(tagName, node.attribs || {}, options);
  if (!attributes) return false;
  node.attribs = attributes;
  const children: DomNode[] = [];
  for (const child of node.children || []) {
    if (sanitizeFallbackNode(child, options)) children.push(child);
  }
  node.children = children;
  return true;
}

/**
 * Parses into a real DOM tree, drops every element or attribute outside the
 * allowlist, and lets the HTML serializer escape the remaining text. This is
 * used only when no browser DOM is available; no regular expressions are used
 * to decide whether markup is safe.
 */
function sanitizeWithoutDom(html: string, options: SanitizeOptions): string {
  const document = parseDocument(html);
  const rootChildren: DomNode[] = [];
  for (const child of document.children) {
    if (sanitizeFallbackNode(child, options)) rootChildren.push(child);
  }
  document.children = rootChildren;
  return DomUtils.getOuterHTML(document);
}

/**
 * Pipeline: plain-text conversion -> DOMPurify -> relative URL resolution -> proxy/offline image src rewrite.
 */
export function sanitizeChapterHtml(rawHtml: string, options: SanitizeOptions = {}): string {
  const html = plainTextToHtml(rawHtml);

  // In Node unit-test environments DOMPurify may not have a window DOM; guard gracefully
  if (typeof window === 'undefined' || typeof DOMParser === 'undefined') {
    return sanitizeWithoutDom(html, options);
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
