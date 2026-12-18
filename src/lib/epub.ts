import JSZip from 'jszip';
import { parseDocument } from 'htmlparser2';

type DomNode = ReturnType<typeof parseDocument>['children'][number];

export interface EpubExportChapter {
  id: number;
  title: string;
  number: number | null;
  html: string;
}

export interface EpubExportInput {
  title: string;
  author: string;
  summary: string;
  language?: string;
  cover?: { data: Uint8Array; mimeType: string };
  chapters: EpubExportChapter[];
  images?: Map<string, { data: Uint8Array; mimeType: string }>;
  onProgress?: (current: number, total: number) => void;
  signal?: AbortSignal;
}

export interface ImportedEpub {
  title: string;
  author: string;
  summary: string;
  cover?: { data: Uint8Array; mimeType: string };
  chapters: Array<{ name: string; html: string }>;
  images: Array<{ path: string; data: Uint8Array; mimeType: string }>;
}

function escapeXml(str: string): string {
  return str
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&apos;');
}

function extFromMime(mime: string): string {
  const m = mime.toLowerCase();
  if (m.includes('png')) return 'png';
  if (m.includes('webp')) return 'webp';
  if (m.includes('gif')) return 'gif';
  if (m.includes('svg')) return 'svg';
  return 'jpg';
}

function mimeFromPath(path: string): string {
  const lower = path.toLowerCase();
  if (lower.endsWith('.png')) return 'image/png';
  if (lower.endsWith('.webp')) return 'image/webp';
  if (lower.endsWith('.gif')) return 'image/gif';
  if (lower.endsWith('.svg')) return 'image/svg+xml';
  return 'image/jpeg';
}

function htmlToXhtmlBody(html: string): string {
  // Ensure void elements are self-closing for valid EPUB 3 XHTML
  return html
    .replace(/<br\s*>/gi, '<br />')
    .replace(/<hr\s*>/gi, '<hr />')
    .replace(/<img([^>]*?)(?<!\/)>/gi, '<img$1 />')
    .replace(/&nbsp;/g, '&#160;');
}

export async function generateEpub3(input: EpubExportInput): Promise<Uint8Array> {
  const zip = new JSZip();
  const uid = `urn:uuid:${globalThis.crypto.randomUUID()}`;
  const modified = new Date().toISOString().replace(/\.\d+Z$/, 'Z');
  const lang = input.language || 'en';

  // EPUB spec requires uncompressed mimetype as first entry
  zip.file('mimetype', 'application/epub+zip', { compression: 'STORE' });

  zip.file(
    'META-INF/container.xml',
    `<?xml version="1.0" encoding="UTF-8"?>
<container version="1.0" xmlns="urn:oasis:names:tc:opendocument:xmlns:container">
  <rootfiles>
    <rootfile full-path="OEBPS/content.opf" media-type="application/oebps-package+xml"/>
  </rootfiles>
</container>`
  );

  zip.file(
    'OEBPS/styles.css',
    `body { font-family: Georgia, serif; line-height: 1.7; margin: 1.5em; }
h1, h2 { line-height: 1.3; margin-bottom: 1em; }
p { margin: 0 0 0.9em; }
img { max-width: 100%; height: auto; display: block; margin: 1em auto; }`
  );

  const manifestItems: string[] = [
    `<item id="nav" href="nav.xhtml" media-type="application/xhtml+xml" properties="nav"/>`,
    `<item id="ncx" href="toc.ncx" media-type="application/x-dtbncx+xml"/>`,
    `<item id="css" href="styles.css" media-type="text/css"/>`,
  ];
  const spineItems: string[] = [];

  if (input.cover) {
    const ext = extFromMime(input.cover.mimeType);
    const coverFile = `images/cover.${ext}`;
    zip.file(`OEBPS/${coverFile}`, input.cover.data);
    manifestItems.push(
      `<item id="cover-image" href="${coverFile}" media-type="${escapeXml(input.cover.mimeType)}" properties="cover-image"/>`
    );
  }

  // Embed referenced images
  const imageHrefMap = new Map<string, string>();
  if (input.images && input.images.size > 0) {
    let imgIdx = 0;
    for (const [key, img] of input.images.entries()) {
      imgIdx++;
      const ext = extFromMime(img.mimeType);
      const href = `images/img-${imgIdx}.${ext}`;
      zip.file(`OEBPS/${href}`, img.data);
      manifestItems.push(
        `<item id="img-${imgIdx}" href="${href}" media-type="${escapeXml(img.mimeType)}"/>`
      );
      imageHrefMap.set(key, href);
    }
  }

  const navLinks: string[] = [];
  const ncxPoints: string[] = [];
  const total = input.chapters.length;

  for (let i = 0; i < total; i++) {
    if (input.signal?.aborted) {
      throw new Error('EPUB export cancelled');
    }
    const ch = input.chapters[i];
    const displayTitle =
      ch.number !== null && !ch.title.toLowerCase().includes(String(ch.number))
        ? `Chapter ${ch.number}: ${ch.title}`
        : ch.title;

    let bodyHtml = ch.html;
    for (const [key, href] of imageHrefMap.entries()) {
      bodyHtml = bodyHtml.split(key).join(href);
    }

    const fileName = `chapter-${String(i + 1).padStart(4, '0')}.xhtml`;
    const xhtml = `<?xml version="1.0" encoding="UTF-8"?>
<!DOCTYPE html>
<html xmlns="http://www.w3.org/1999/xhtml" xml:lang="${escapeXml(lang)}" lang="${escapeXml(lang)}">
<head>
  <meta charset="UTF-8"/>
  <title>${escapeXml(displayTitle)}</title>
  <link rel="stylesheet" type="text/css" href="styles.css"/>
</head>
<body>
  <h1>${escapeXml(displayTitle)}</h1>
  ${htmlToXhtmlBody(bodyHtml)}
</body>
</html>`;

    zip.file(`OEBPS/${fileName}`, xhtml);
    manifestItems.push(
      `<item id="ch-${i + 1}" href="${fileName}" media-type="application/xhtml+xml"/>`
    );
    spineItems.push(`<itemref idref="ch-${i + 1}"/>`);
    navLinks.push(`<li><a href="${fileName}">${escapeXml(displayTitle)}</a></li>`);
    ncxPoints.push(
      `<navPoint id="np-${i + 1}" playOrder="${i + 1}"><navLabel><text>${escapeXml(displayTitle)}</text></navLabel><content src="${fileName}"/></navPoint>`
    );

    input.onProgress?.(i + 1, total);
  }

  zip.file(
    'OEBPS/nav.xhtml',
    `<?xml version="1.0" encoding="UTF-8"?>
<!DOCTYPE html>
<html xmlns="http://www.w3.org/1999/xhtml" xmlns:epub="http://www.idpf.org/2007/ops" xml:lang="${escapeXml(lang)}">
<head><meta charset="UTF-8"/><title>Table of Contents</title></head>
<body>
  <nav epub:type="toc" id="toc">
    <h1>Table of Contents</h1>
    <ol>
      ${navLinks.join('\n      ')}
    </ol>
  </nav>
</body>
</html>`
  );

  zip.file(
    'OEBPS/toc.ncx',
    `<?xml version="1.0" encoding="UTF-8"?>
<ncx xmlns="http://www.daisy.org/z3986/2005/ncx/" version="2005-1">
  <head><meta name="dtb:uid" content="${escapeXml(uid)}"/></head>
  <docTitle><text>${escapeXml(input.title)}</text></docTitle>
  <navMap>
    ${ncxPoints.join('\n    ')}
  </navMap>
</ncx>`
  );

  zip.file(
    'OEBPS/content.opf',
    `<?xml version="1.0" encoding="UTF-8"?>
<package xmlns="http://www.idpf.org/2007/opf" unique-identifier="bookid" version="3.0">
  <metadata xmlns:dc="http://purl.org/dc/elements/1.1/">
    <dc:identifier id="bookid">${escapeXml(uid)}</dc:identifier>
    <dc:title>${escapeXml(input.title)}</dc:title>
    <dc:creator>${escapeXml(input.author || 'Unknown')}</dc:creator>
    <dc:description>${escapeXml(input.summary || '')}</dc:description>
    <dc:language>${escapeXml(lang)}</dc:language>
    <meta property="dcterms:modified">${modified}</meta>
  </metadata>
  <manifest>
    ${manifestItems.join('\n    ')}
  </manifest>
  <spine toc="ncx">
    ${spineItems.join('\n    ')}
  </spine>
</package>`
  );

  return zip.generateAsync({ type: 'uint8array', compression: 'DEFLATE' });
}

function resolveZipPath(baseFile: string, relative: string): string {
  const cleanRel = relative.split('#')[0].split('?')[0];
  if (cleanRel.startsWith('/')) return cleanRel.slice(1);
  const baseDir = baseFile.includes('/') ? baseFile.slice(0, baseFile.lastIndexOf('/') + 1) : '';
  const combined = `${baseDir}${cleanRel}`;
  const parts = combined.split('/');
  const out: string[] = [];
  for (const p of parts) {
    if (!p || p === '.') continue;
    if (p === '..') out.pop();
    else out.push(p);
  }
  return out.join('/');
}

function collectNodeText(node: DomNode, chunks: string[]): void {
  if (node.type === 'text') {
    chunks.push(node.data);
    return;
  }
  if (node.type !== 'tag' && node.type !== 'root' && node.type !== 'cdata') return;
  if (node.type === 'tag' && (node.name === 'script' || node.name === 'style')) return;
  for (const child of node.children || []) collectNodeText(child, chunks);
}

/**
 * Read the first matching XML element's text nodes. The parser resolves XML
 * references once; metadata stays plain text and is XML-escaped on export or
 * escaped by React when displayed.
 */
function getTagText(xml: string, tagName: string): string {
  const document = parseDocument(xml, { xmlMode: true });
  const wanted = tagName.toLowerCase();
  let match: DomNode | undefined;

  const visit = (node: DomNode): void => {
    if (match || (node.type !== 'tag' && node.type !== 'root')) return;
    if (node.type === 'tag') {
      const localName = node.name.toLowerCase().split(':').pop();
      if (localName === wanted) {
        match = node;
        return;
      }
    }
    for (const child of node.children || []) visit(child);
  };

  visit(document);
  if (!match) return '';
  const chunks: string[] = [];
  collectNodeText(match, chunks);
  return chunks.join('').trim();
}

function plainTextFromMarkup(markup: string): string {
  const document = parseDocument(markup);
  const chunks: string[] = [];
  collectNodeText(document, chunks);
  return chunks.join('').trim();
}

export async function parseEpubArchive(data: ArrayBuffer | Uint8Array): Promise<ImportedEpub> {
  const zip = await JSZip.loadAsync(data);

  // 1. Read META-INF/container.xml to locate OPF
  const containerFile = zip.file('META-INF/container.xml');
  if (!containerFile) {
    throw new Error('Invalid EPUB: missing META-INF/container.xml');
  }
  const containerXml = await containerFile.async('string');
  const rootMatch = containerXml.match(/full-path=["']([^"']+)["']/i);
  if (!rootMatch) {
    throw new Error('Invalid EPUB: missing rootfile full-path');
  }
  const opfPath = rootMatch[1];
  const opfFile = zip.file(opfPath);
  if (!opfFile) {
    throw new Error(`Invalid EPUB: missing OPF file at ${opfPath}`);
  }
  const opfXml = await opfFile.async('string');

  const title = getTagText(opfXml, 'title') || 'Imported Novel';
  const author = getTagText(opfXml, 'creator') || 'Unknown Author';
  const summary = getTagText(opfXml, 'description') || '';

  // 2. Parse manifest items
  const manifest = new Map<string, { href: string; mediaType: string; properties: string }>();
  const itemRegex = /<item\b([^>]+)\/?>/gi;
  let im: RegExpExecArray | null;
  while ((im = itemRegex.exec(opfXml)) !== null) {
    const attrs = im[1];
    const id = attrs.match(/\bid=["']([^"']+)["']/i)?.[1];
    const href = attrs.match(/\bhref=["']([^"']+)["']/i)?.[1];
    const mediaType = attrs.match(/\bmedia-type=["']([^"']+)["']/i)?.[1] || '';
    const properties = attrs.match(/\bproperties=["']([^"']+)["']/i)?.[1] || '';
    if (id && href) {
      manifest.set(id, { href: decodeURIComponent(href), mediaType, properties });
    }
  }

  // 3. Locate cover image
  let coverItemId: string | undefined;
  const metaCover = opfXml.match(/<meta[^>]+name=["']cover["'][^>]+content=["']([^"']+)["']/i);
  if (metaCover) coverItemId = metaCover[1];
  if (!coverItemId) {
    for (const [id, item] of manifest.entries()) {
      if (item.properties.includes('cover-image')) {
        coverItemId = id;
        break;
      }
    }
  }

  let cover: { data: Uint8Array; mimeType: string } | undefined;
  if (coverItemId && manifest.has(coverItemId)) {
    const covEntry = manifest.get(coverItemId)!;
    const covZipPath = resolveZipPath(opfPath, covEntry.href);
    const covFile = zip.file(covZipPath);
    if (covFile) {
      cover = {
        data: await covFile.async('uint8array'),
        mimeType: covEntry.mediaType || mimeFromPath(covZipPath),
      };
    }
  }

  // 4. Parse nav.xhtml or toc.ncx for chapter titles
  const titleByPath = new Map<string, string>();
  for (const item of manifest.values()) {
    if (item.properties.includes('nav')) {
      const navZipPath = resolveZipPath(opfPath, item.href);
      const navFile = zip.file(navZipPath);
      if (navFile) {
        const navXml = await navFile.async('string');
        const linkRegex = /<a[^>]+href=["']([^"']+)["'][^>]*>([\s\S]*?)<\/a>/gi;
        let lm: RegExpExecArray | null;
        while ((lm = linkRegex.exec(navXml)) !== null) {
          const targetPath = resolveZipPath(navZipPath, decodeURIComponent(lm[1]));
          const label = plainTextFromMarkup(lm[2]);
          if (label && !titleByPath.has(targetPath)) {
            titleByPath.set(targetPath, label);
          }
        }
      }
    } else if (item.mediaType.includes('ncx') || item.href.endsWith('.ncx')) {
      const ncxZipPath = resolveZipPath(opfPath, item.href);
      const ncxFile = zip.file(ncxZipPath);
      if (ncxFile) {
        const ncxXml = await ncxFile.async('string');
        const npRegex = /<navPoint[\s\S]*?<text>([\s\S]*?)<\/text>[\s\S]*?<content[^>]+src=["']([^"']+)["']/gi;
        let nm: RegExpExecArray | null;
        while ((nm = npRegex.exec(ncxXml)) !== null) {
          const label = plainTextFromMarkup(nm[1]);
          const targetPath = resolveZipPath(ncxZipPath, decodeURIComponent(nm[2]));
          if (label && !titleByPath.has(targetPath)) {
            titleByPath.set(targetPath, label);
          }
        }
      }
    }
  }

  // 5. Extract all image assets from manifest
  const images: Array<{ path: string; data: Uint8Array; mimeType: string }> = [];
  const imageSet = new Set<string>();
  for (const item of manifest.values()) {
    if (item.mediaType.startsWith('image/')) {
      const imgPath = resolveZipPath(opfPath, item.href);
      if (imageSet.has(imgPath)) continue;
      const imgFile = zip.file(imgPath);
      if (imgFile) {
        imageSet.add(imgPath);
        images.push({
          path: imgPath,
          data: await imgFile.async('uint8array'),
          mimeType: item.mediaType || mimeFromPath(imgPath),
        });
      }
    }
  }

  // 6. Walk OPF spine in order
  const spineRegex = /<itemref\b[^>]+idref=["']([^"']+)["']/gi;
  const chapters: Array<{ name: string; html: string }> = [];
  let sm: RegExpExecArray | null;
  while ((sm = spineRegex.exec(opfXml)) !== null) {
    const idref = sm[1];
    const item = manifest.get(idref);
    if (!item || item.properties.includes('nav')) continue;
    const chPath = resolveZipPath(opfPath, item.href);
    const chFile = zip.file(chPath);
    if (!chFile) continue;

    const rawXhtml = await chFile.async('string');
    const bodyMatch = rawXhtml.match(/<body[^>]*>([\s\S]*?)<\/body>/i);
    let body = bodyMatch ? bodyMatch[1] : rawXhtml;

    // Rewrite relative image paths to lumen-img://<zipPath> so importer maps them to Dexie blobs
    body = body.replace(/(<img[^>]+src=["'])([^"']+)(["'])/gi, (_m, pre: string, src: string, post: string) => {
      if (src.startsWith('data:') || /^https?:\/\//i.test(src)) return `${pre}${src}${post}`;
      const resolved = resolveZipPath(chPath, decodeURIComponent(src));
      return `${pre}lumen-img://${resolved}${post}`;
    });

    const headingTitle = getTagText(body, 'h1') || getTagText(body, 'h2') || getTagText(rawXhtml, 'title');
    const name = titleByPath.get(chPath) || headingTitle || `Chapter ${chapters.length + 1}`;
    chapters.push({ name, html: body.trim() });
  }

  if (chapters.length === 0) {
    throw new Error('No readable chapters found in EPUB spine');
  }

  return { title, author, summary, cover, chapters, images };
}
