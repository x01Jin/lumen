/**
 * Reader-only "Code Editor" theme helpers.
 *
 * Prose is mapped onto editor syntax categories: control words, keywords,
 * built-ins / pronouns, quoted dialogue, numbers, proper nouns and speech/action
 * verbs. The transform only adds span wrappers around existing text, so the
 * chapter's text content, search, TTS, bionic reading and replace rules keep
 * working untouched.
 */

const SKIP_TAGS = new Set(['pre', 'code', 'script', 'style']);

const BLOCK_TAGS = new Set([
  'p',
  'div',
  'br',
  'hr',
  'li',
  'ul',
  'ol',
  'blockquote',
  'h1',
  'h2',
  'h3',
  'h4',
  'h5',
  'h6',
  'figure',
  'figcaption',
  'section',
  'article',
  'table',
  'thead',
  'tbody',
  'tr',
  'td',
  'th',
  'dl',
  'dt',
  'dd',
]);

const CONTROL_WORDS = new Set([
  'if', 'then', 'else', 'while', 'when', 'whenever', 'where', 'wherever',
  'for', 'until', 'unless', 'because', 'although', 'though', 'whether',
  'however', 'therefore', 'but', 'or', 'and', 'not', 'no', 'never', 'nor',
  'yet', 'so', 'since', 'before', 'after', 'as', 'than', 'return', 'break',
  'continue', 'try', 'catch', 'await',
]);

const STORAGE_WORDS = new Set([
  'new', 'true', 'false', 'null', 'void', 'nothing', 'empty', 'from',
  'into', 'within', 'without', 'through', 'let', 'const', 'class', 'type',
  'default', 'static', 'private', 'public', 'readonly',
]);

const BUILTIN_WORDS = new Set([
  'is', 'am', 'are', 'was', 'were', 'be', 'been', 'being', 'has', 'have',
  'had', 'having', 'do', 'does', 'did', 'doing', 'will', 'would', 'could',
  'should', 'shall', 'can', 'may', 'might', 'must', 'this', 'that', 'these',
  'those', 'it', 'its', 'he', 'him', 'his', 'she', 'her', 'hers', 'they',
  'them', 'their', 'we', 'us', 'our', 'you', 'your', 'i', 'me', 'my', 'who',
  'whom', 'whose', 'which', 'what', 'here', 'there', 'all', 'any', 'both',
  'each', 'every', 'few', 'most', 'other', 'some', 'such', 'own', 'same',
  'too', 'very', 'just', 'only',
  // Contractions (compared with apostrophes normalised to a straight quote).
  "it's", "he's", "she's", "they're", "we're", "you're", "i'm", "i've",
  "don't", "doesn't", "didn't", "isn't", "aren't", "wasn't", "weren't",
  "won't", "wouldn't", "couldn't", "shouldn't", "can't", "cannot", "haven't",
  "hasn't", "hadn't", "we've", "they've", "you've", "i'll", "he'll", "she'll",
  "we'll", "they'll", "you'll", "that's", "there's", "what's", "who's",
  "let's",
]);

const SPEECH_VERBS = new Set([
  'said', 'asked', 'replied', 'answered', 'called', 'whispered', 'murmured',
  'shouted', 'cried', 'explained', 'added', 'continued', 'muttered', 'sighed',
  'laughed', 'snapped', 'exclaimed', 'breathed', 'noted', 'observed',
  'remarked', 'responded', 'suggested', 'warned', 'paused', 'nodded',
  'smiled', 'glanced', 'turned', 'stepped', 'opened', 'closed', 'reached',
  'watched', 'listened', 'waited', 'hesitated', 'insisted', 'promised',
]);

interface ScanState {
  quote: string | null;
  skipDepth: number;
}

const WORD_START = /[A-Za-zÀ-ÖØ-öø-ÿ]/;
const WORD_CHAR = /[A-Za-zÀ-ÖØ-öø-ÿ0-9]/;

export function slugifyCodeSegment(input: string, fallback = 'workspace'): string {
  const slug = input
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '')
    .slice(0, 32);
  return slug || fallback;
}

export function formatChapterCodeFileName(chapter?: {
  name: string;
  number?: number | null;
  position?: number;
}): string {
  if (!chapter) return 'chapter.ts';
  if (chapter.number !== null && chapter.number !== undefined) {
    const numStr = Number.isInteger(chapter.number)
      ? String(chapter.number).padStart(2, '0')
      : String(chapter.number).replace('.', '_');
    return `chapter-${numStr}.ts`;
  }
  const slug = slugifyCodeSegment(chapter.name, 'chapter').slice(0, 28);
  return `${slug}.ts`;
}

export function estimateReadingTime(html: string): { words: number; minutes: number } {
  if (!html) return { words: 0, minutes: 0 };
  const plain = html
    .replace(/<[^>]+>/g, ' ')
    .replace(/&[a-zA-Z0-9#]+;/g, ' ')
    .trim();
  if (!plain) return { words: 0, minutes: 0 };
  const words = plain.split(/\s+/).filter(Boolean).length;
  const minutes = Math.max(1, Math.round(words / 235));
  return { words, minutes };
}

export function isSceneBreakText(text: string): boolean {
  const trimmed = text.trim();
  if (!trimmed) return false;
  return /^(?:[-_*~•·—–]\s*){3,}$/.test(trimmed);
}

function quoteCloserAt(text: string, i: number): string | null {
  const ch = text[i];
  if (ch === '"') return '"';
  if (ch === '“') return '”';
  if (ch === '‘') return '’';
  if (ch === "'") {
    const prev = i > 0 ? text[i - 1] : '';
    const next = text[i + 1] ?? '';
    // Apostrophes in contractions and possessives are not dialogue delimiters.
    if (WORD_CHAR.test(prev)) return null;
    if (!next || /\s/.test(next)) return null;
    // A straight single quote needs a closing partner in the same text run.
    if (text.indexOf("'", i + 1) === -1) return null;
    return "'";
  }
  return null;
}

function classifyWord(word: string): string | null {
  const lower = word.toLowerCase().replace(/’/g, "'");
  if (CONTROL_WORDS.has(lower)) return 'lumen-tok-control';
  if (BUILTIN_WORDS.has(lower)) return 'lumen-tok-builtin';
  if (SPEECH_VERBS.has(lower)) return 'lumen-tok-function';
  if (STORAGE_WORDS.has(lower)) return 'lumen-tok-storage';
  // Capitalised names and places read like types, excluding ALL-CAPS acronyms.
  if (word.length > 1 && /^[A-ZÀ-ÖØ-Þ]/.test(word) && !/^[A-ZÀ-ÖØ-Þ]+$/.test(word)) {
    return 'lumen-tok-type';
  }
  return null;
}

function highlightTextChunk(text: string, state: ScanState): string {
  let out = '';
  let i = 0;
  let stringOpen = false;

  const openString = () => {
    if (!stringOpen) {
      out += '<span class="lumen-tok lumen-tok-string">';
      stringOpen = true;
    }
  };
  const closeString = () => {
    if (stringOpen) {
      out += '</span>';
      stringOpen = false;
    }
  };

  if (state.quote) openString();

  while (i < text.length) {
    if (state.quote) {
      const closeIdx = text.indexOf(state.quote, i);
      if (closeIdx === -1) {
        out += text.slice(i);
        i = text.length;
        break;
      }
      out += text.slice(i, closeIdx + 1);
      closeString();
      state.quote = null;
      i = closeIdx + 1;
      continue;
    }

    const ch = text[i];

    if (ch === '&') {
      const entity = /^&(?:[a-zA-Z][a-zA-Z0-9]+|#\d+|#x[0-9a-fA-F]+);/.exec(text.slice(i));
      if (entity) {
        out += entity[0];
        i += entity[0].length;
        continue;
      }
    }

    const closer = quoteCloserAt(text, i);
    if (closer !== null) {
      state.quote = closer;
      openString();
      out += ch;
      i++;
      continue;
    }

    if (ch >= '0' && ch <= '9') {
      const number = /^\d[\d_]*(?:[.,:]\d+)*/.exec(text.slice(i));
      if (number) {
        out += `<span class="lumen-tok lumen-tok-number">${number[0]}</span>`;
        i += number[0].length;
        continue;
      }
    }

    if (WORD_START.test(ch)) {
      const match = /^[A-Za-zÀ-ÖØ-öø-ÿ]+(?:['’][A-Za-zÀ-ÖØ-öø-ÿ]+)*/.exec(text.slice(i));
      if (match) {
        const word = match[0];
        const cls = classifyWord(word);
        out += cls ? `<span class="lumen-tok ${cls}">${word}</span>` : word;
        i += word.length;
        continue;
      }
    }

    out += ch;
    i++;
  }

  closeString();
  return out;
}

/**
 * Adds syntax-coloured spans to prose text outside HTML tags. Attributes,
 * existing markup, preformatted blocks and entities are preserved verbatim.
 */
export function highlightCodeThemeProse(html: string): string {
  if (!html) return html;

  const state: ScanState = { quote: null, skipDepth: 0 };
  const parts = html.split(/(<[^>]*>)/g);
  let out = '';

  for (const part of parts) {
    if (!part) continue;
    if (part.startsWith('<') && part.endsWith('>')) {
      const match = /^<\s*(\/?)\s*([a-zA-Z][a-zA-Z0-9-]*)/.exec(part);
      if (match) {
        const closing = match[1] === '/';
        const tag = match[2].toLowerCase();
        const selfClosing = /\/\s*>$/.test(part);

        if (SKIP_TAGS.has(tag)) {
          if (closing) state.skipDepth = Math.max(0, state.skipDepth - 1);
          else if (!selfClosing) state.skipDepth++;
          state.quote = null;
        } else if (BLOCK_TAGS.has(tag)) {
          // Dialogue quoting never spills across block boundaries.
          state.quote = null;
        }
      }
      out += part;
      continue;
    }

    if (state.skipDepth > 0) {
      out += part;
      continue;
    }
    out += highlightTextChunk(part, state);
  }

  return out;
}

// ---------------------------------------------------------------------------
// Code Editor document layout
//
// Turns a chapter into an authentic TypeScript source file in VS Code Dark
// Modern: imports, JSDoc chapter header, exported async function, natural
// grouped blocks, collapsible image tags, line numbers, fold chevrons, git
// gutter bars, and indentation guides.
//
// All structural scaffolding is aria-hidden="true" and line numbers/semicolons
// are CSS-generated, so prose text nodes remain untouched for search, TTS,
// selection, replace rules and bionic reading.
// ---------------------------------------------------------------------------

const IDE_INDENT_UNIT = 20;
const IDE_LEFT_BASE = 84;
const IDE_RIGHT = 24;

const FOLD_SVG =
  '<svg viewBox="0 0 16 16" width="11" height="11"><path d="M4 6l4 4 4-4" fill="none" stroke="currentColor" stroke-width="1.5" stroke-linecap="round" stroke-linejoin="round"/></svg>';

const TEXT_BLOCK_TAGS = new Set([
  'P', 'H1', 'H2', 'H3', 'H4', 'H5', 'H6', 'DT', 'DD',
]);

const CONTAINER_TAGS = new Set([
  'DIV', 'SECTION', 'ARTICLE', 'MAIN', 'HEADER', 'FOOTER', 'ASIDE',
]);

const BLOCK_LEVEL_TAGS = new Set([
  ...TEXT_BLOCK_TAGS,
  ...CONTAINER_TAGS,
  'BLOCKQUOTE', 'UL', 'OL', 'FIGURE', 'PRE', 'TABLE', 'HR',
]);

type CodePart = [text: string, className?: string];

export interface MinimapLine {
  depth: number;
  widthRatio: number;
  kind: 'scaffold' | 'comment' | 'dialogue' | 'prose' | 'blank' | 'media';
}

export interface CodeDocumentOptions {
  novelTitle?: string;
  chapterNumber?: number | null;
  prevFile?: string;
  nextFile?: string;
  maxWidthCh?: number;
  autoShowImages?: boolean;
}

export interface CodeDocumentMetrics {
  totalLines: number;
  minimapLines: MinimapLine[];
}

interface MeasuredFlow {
  nodes: Text[];
  starts: number[];
  lines: Array<{ start: number; end: number }>;
}

interface SectionTemplate {
  open: (idx: number) => CodePart[];
  close: CodePart[];
}

const SECTION_TEMPLATES: SectionTemplate[] = [
  {
    open: (idx) => [
      ['const', 'lumen-tok-storage'],
      [' ', ''],
      [`scene_${String(idx + 1).padStart(2, '0')}`, 'lumen-tok-variable'],
      [' ', ''],
      ['=', 'ide-punct'],
      [' ', ''],
      ['ctx', 'lumen-tok-variable'],
      ['.', 'ide-punct'],
      ['segment', 'lumen-tok-function'],
      ['(', 'ide-bracket-1'],
      [`'beat_${idx + 1}'`, 'lumen-tok-string'],
      [', ', 'ide-punct'],
      ['()', 'ide-bracket-2'],
      [' ', ''],
      ['=>', 'lumen-tok-storage'],
      [' ', ''],
      ['{', 'ide-bracket-1'],
    ],
    close: [
      ['}', 'ide-bracket-1'],
      [')', 'ide-bracket-1'],
      [';', 'ide-punct'],
    ],
  },
  {
    open: () => [
      ['if', 'lumen-tok-control'],
      [' ', ''],
      ['(', 'ide-bracket-1'],
      ['ctx', 'lumen-tok-variable'],
      ['.', 'ide-punct'],
      ['active', 'lumen-tok-variable'],
      [' ', ''],
      ['&&', 'ide-punct'],
      [' ', ''],
      ['state', 'lumen-tok-variable'],
      ['.', 'ide-punct'],
      ['ready', 'lumen-tok-variable'],
      [')', 'ide-bracket-1'],
      [' ', ''],
      ['{', 'ide-bracket-1'],
    ],
    close: [['}', 'ide-bracket-1']],
  },
  {
    open: (idx) => [
      ['await', 'lumen-tok-control'],
      [' ', ''],
      ['ctx', 'lumen-tok-variable'],
      ['.', 'ide-punct'],
      ['resolve', 'lumen-tok-function'],
      ['(', 'ide-bracket-1'],
      [`'frame_${idx + 1}'`, 'lumen-tok-string'],
      [', ', 'ide-punct'],
      ['async', 'lumen-tok-storage'],
      [' ', ''],
      ['()', 'ide-bracket-2'],
      [' ', ''],
      ['=>', 'lumen-tok-storage'],
      [' ', ''],
      ['{', 'ide-bracket-1'],
    ],
    close: [
      ['}', 'ide-bracket-1'],
      [')', 'ide-bracket-1'],
      [';', 'ide-punct'],
    ],
  },
  {
    open: () => [
      ['for', 'lumen-tok-control'],
      [' ', ''],
      ['(', 'ide-bracket-1'],
      ['const', 'lumen-tok-storage'],
      [' ', ''],
      ['entry', 'lumen-tok-variable'],
      [' ', ''],
      ['of', 'lumen-tok-storage'],
      [' ', ''],
      ['ctx', 'lumen-tok-variable'],
      ['.', 'ide-punct'],
      ['sequence', 'lumen-tok-variable'],
      [')', 'ide-bracket-1'],
      [' ', ''],
      ['{', 'ide-bracket-1'],
    ],
    close: [['}', 'ide-bracket-1']],
  },
];

function appendCodeParts(code: HTMLElement, parts: CodePart[]): void {
  for (const [text, className] of parts) {
    if (!text) continue;
    if (className) {
      const span = document.createElement('span');
      span.className = className;
      span.textContent = text;
      code.appendChild(span);
    } else {
      code.appendChild(document.createTextNode(text));
    }
  }
}

function createCodeRow(
  depth: number,
  foldable = false,
  gitMark?: 'added' | 'modified'
): HTMLDivElement {
  const row = document.createElement('div');
  row.className = 'ide-row';
  row.style.setProperty('--ide-depth', String(depth));
  if (gitMark) row.dataset.git = gitMark;

  const fold = document.createElement('span');
  fold.className = 'ide-fold';
  fold.setAttribute('aria-hidden', 'true');
  if (foldable) fold.innerHTML = FOLD_SVG;

  const guide = document.createElement('span');
  guide.className = 'ide-guide';
  guide.setAttribute('aria-hidden', 'true');

  const code = document.createElement('span');
  code.className = 'ide-code';

  row.append(fold, guide, code);
  return row;
}

function makeScaffoldRow(
  depth: number,
  parts: CodePart[],
  foldable = false,
  gitMark?: 'added' | 'modified'
): HTMLDivElement {
  const row = createCodeRow(depth, foldable, gitMark);
  row.classList.add('ide-scaffold');
  row.setAttribute('aria-hidden', 'true');
  appendCodeParts(row.querySelector<HTMLElement>('.ide-code')!, parts);
  return row;
}

function makeBlankRow(depth: number): HTMLDivElement {
  const row = createCodeRow(depth);
  row.classList.add('ide-blank');
  row.setAttribute('aria-hidden', 'true');
  return row;
}

function bracketClass(depth: number): string {
  const mod = depth % 3;
  if (mod === 0) return 'ide-bracket-0';
  if (mod === 1) return 'ide-bracket-1';
  return 'ide-bracket-2';
}

function transformTitle(titleEl: HTMLElement, moduleSlug: string): void {
  const title = titleEl.textContent ?? '';
  titleEl.className = 'lumen-chapter-title ide-title-block';

  const openDoc = makeScaffoldRow(0, [['/**', 'ide-comment']], true);
  const titleRow = createCodeRow(0);
  titleRow.classList.add('ide-title-row');
  const code = titleRow.querySelector<HTMLElement>('.ide-code')!;
  const span = document.createElement('span');
  span.className = 'lumen-chapter-title-text ide-title-text';
  span.textContent = title;
  code.appendChild(span);

  const metaDoc = makeScaffoldRow(0, [
    [' * ', 'ide-comment'],
    ['@module', 'lumen-tok-storage'],
    [` ${moduleSlug}`, 'ide-comment'],
  ]);
  const closeDoc = makeScaffoldRow(0, [[' */', 'ide-comment']]);

  titleEl.replaceChildren(openDoc, titleRow, metaDoc, closeDoc);
}

function locateNode(
  nodes: Text[],
  starts: number[],
  offset: number,
  forEnd: boolean
): [Text, number] {
  let acc = 0;
  for (let i = 0; i < nodes.length; i++) {
    const len = nodes[i].nodeValue?.length ?? 0;
    const end = acc + len;
    const fits = forEnd ? offset <= end : offset < end;
    if (fits) return [nodes[i], Math.max(0, Math.min(len, offset - acc))];
    acc = end;
  }
  const last = nodes[nodes.length - 1];
  return [last, last.nodeValue?.length ?? 0];
}

function createRangeForLine(
  nodes: Text[],
  starts: number[],
  start: number,
  end: number
): Range {
  const [startNode, startOffset] = locateNode(nodes, starts, start, false);
  const [endNode, endOffset] = locateNode(nodes, starts, end, true);
  const range = document.createRange();
  range.setStart(startNode, startOffset);
  range.setEnd(endNode, endOffset);
  return range;
}

function measureFlowLines(flow: HTMLElement): MeasuredFlow {
  const walker = document.createTreeWalker(flow, NodeFilter.SHOW_TEXT);
  const nodes: Text[] = [];
  let node: Node | null;
  while ((node = walker.nextNode())) {
    if (node.nodeValue && node.nodeValue.length > 0) nodes.push(node as Text);
  }
  if (nodes.length === 0) return { nodes, starts: [], lines: [] };

  const starts: number[] = [];
  let total = 0;
  for (const textNode of nodes) {
    starts.push(total);
    total += textNode.nodeValue?.length ?? 0;
  }

  const flowRect = flow.getBoundingClientRect();
  const computed = getComputedStyle(flow);
  const lineHeight = parseFloat(computed.lineHeight) || parseFloat(computed.fontSize) * 1.6 || 26;
  const groups = new Map<number, { start: number; end: number }>();
  const range = document.createRange();

  nodes.forEach((textNode, nodeIndex) => {
    const value = textNode.nodeValue ?? '';
    const base = starts[nodeIndex];
    const wordPattern = /\S+/g;
    let match: RegExpExecArray | null;
    while ((match = wordPattern.exec(value)) !== null) {
      const wordStart = match.index;
      const wordEnd = wordStart + match[0].length;
      range.setStart(textNode, wordStart);
      range.setEnd(textNode, wordEnd);
      const rects = range.getClientRects();
      const rect = rects[0] ?? range.getBoundingClientRect();
      const centerY = (rect.top + rect.bottom) / 2;
      const lineIndex = Math.max(
        0,
        Math.round((centerY - flowRect.top - lineHeight / 2) / lineHeight)
      );
      const flatStart = base + wordStart;
      const flatEnd = base + wordEnd;
      const existing = groups.get(lineIndex);
      if (existing) {
        existing.start = Math.min(existing.start, flatStart);
        existing.end = Math.max(existing.end, flatEnd);
      } else {
        groups.set(lineIndex, { start: flatStart, end: flatEnd });
      }
    }
  });

  const lines = Array.from(groups.entries())
    .sort((a, b) => a[0] - b[0])
    .map(([, line]) => line);

  return { nodes, starts, lines };
}

function splitPreformatted(el: HTMLElement, depth: number): void {
  el.classList.add('ide-block', 'ide-pre-block');
  const lines = (el.textContent ?? '').replace(/\r\n?/g, '\n').split('\n');
  while (lines.length > 1 && lines[lines.length - 1] === '') lines.pop();
  const rows = lines.map((line) => {
    const row = createCodeRow(depth);
    row.querySelector<HTMLElement>('.ide-code')!.textContent = line || ' ';
    return row;
  });
  el.replaceChildren(...rows);
}

function splitTextBlock(
  el: HTMLElement,
  depth: number,
  maxWidthCh: number,
  gitMark?: 'added' | 'modified'
): void {
  if (el.tagName === 'PRE') {
    splitPreformatted(el, depth);
    return;
  }

  const trimmed = (el.textContent ?? '').trim();
  const isDialogue = /^["“‘]/.test(trimmed);

  el.classList.add('ide-block');
  if (isDialogue) el.classList.add('ide-dialogue-block');
  if (/^H[1-6]$/.test(el.tagName)) el.classList.add('ide-heading');

  const flow = document.createElement('div');
  flow.className = 'ide-flow';
  flow.style.marginLeft = `${IDE_LEFT_BASE + depth * IDE_INDENT_UNIT}px`;
  flow.style.marginRight = `${IDE_RIGHT}px`;
  flow.style.maxWidth = `${maxWidthCh}ch`;
  while (el.firstChild) flow.appendChild(el.firstChild);
  el.appendChild(flow);

  const measured = measureFlowLines(flow);

  if (measured.lines.length === 0) {
    const row = createCodeRow(depth, false, gitMark);
    el.replaceChildren(row);
    return;
  }

  const rows: HTMLDivElement[] = measured.lines.map((line, lineIndex) => {
    const row = createCodeRow(depth, false, gitMark);
    row.classList.add(isDialogue ? 'ide-dialogue-row' : 'ide-prose-row');
    if (lineIndex === measured.lines.length - 1) {
      row.classList.add('ide-para-end');
    }
    const code = row.querySelector<HTMLElement>('.ide-code')!;
    const range = createRangeForLine(measured.nodes, measured.starts, line.start, line.end);
    code.appendChild(range.cloneContents());
    // Keep a space between visual lines so textContent/search still see the
    // original word separation after wrapped lines become rows.
    if (lineIndex < measured.lines.length - 1) {
      const content = code.textContent ?? '';
      if (content && !/\s$/.test(content)) code.appendChild(document.createTextNode(' '));
    }
    return row;
  });

  el.replaceChildren(...rows);
}

function transformImageHost(
  host: HTMLElement,
  depth: number,
  maxWidthCh: number,
  autoShowImages: boolean
): void {
  const img = host.querySelector<HTMLImageElement>('img');
  const caption = host.querySelector<HTMLElement>('figcaption');
  if (!img) {
    if ((host.textContent ?? '').trim()) splitTextBlock(host, depth, maxWidthCh);
    else host.remove();
    return;
  }

  host.classList.add('ide-block', 'ide-figure-block');
  const rawAlt = (img.getAttribute('alt') || 'Illustration').replace(/\s+/g, ' ').trim();
  const alt = rawAlt.length > 56 ? `${rawAlt.slice(0, 55)}…` : rawAlt;

  const metaRow = createCodeRow(depth);
  metaRow.classList.add('ide-asset-meta', 'ide-scaffold');
  metaRow.setAttribute('aria-hidden', 'true');
  const metaCode = metaRow.querySelector<HTMLElement>('.ide-code')!;
  appendCodeParts(metaCode, [
    ['<', 'ide-punct'],
    ['Asset', 'lumen-tok-type'],
    [' ', ''],
    ['alt', 'lumen-tok-variable'],
    ['=', 'ide-punct'],
    ['"', 'lumen-tok-string'],
    [alt, 'lumen-tok-string'],
    ['"', 'lumen-tok-string'],
    [' ', ''],
    ['/>', 'ide-punct'],
    ['  ', ''],
  ]);

  const toggleBtn = document.createElement('button');
  toggleBtn.type = 'button';
  toggleBtn.className = 'ide-asset-toggle';
  toggleBtn.textContent = autoShowImages ? '// [hide preview]' : '// [show preview]';
  toggleBtn.setAttribute('aria-expanded', autoShowImages ? 'true' : 'false');
  metaCode.appendChild(toggleBtn);

  // Collapsed by default in stealth Code Editor mode unless the user opts in
  // to auto-showing illustrations in settings.
  const imageRow = createCodeRow(depth);
  imageRow.classList.add('ide-asset-preview');
  if (!autoShowImages) {
    imageRow.classList.add('ide-asset-collapsed');
  }
  img.classList.add('ide-image');
  imageRow.querySelector<HTMLElement>('.ide-code')!.appendChild(img);

  toggleBtn.addEventListener('click', (e) => {
    e.stopPropagation();
    const collapsed = imageRow.classList.toggle('ide-asset-collapsed');
    toggleBtn.textContent = collapsed ? '// [show preview]' : '// [hide preview]';
    toggleBtn.setAttribute('aria-expanded', collapsed ? 'false' : 'true');
  });

  const rows: HTMLElement[] = [metaRow, imageRow];
  if (caption && (caption.textContent ?? '').trim()) {
    caption.classList.add('ide-caption');
    splitTextBlock(caption, depth, maxWidthCh);
    rows.push(caption);
  } else if (caption) {
    caption.remove();
  }

  host.replaceChildren(...rows);
}

function flattenUnits(elements: HTMLElement[]): HTMLElement[] {
  const flat: HTMLElement[] = [];
  for (const el of elements) {
    if (CONTAINER_TAGS.has(el.tagName)) {
      const childBlocks = Array.from(el.children).filter(
        (child): child is HTMLElement =>
          child instanceof HTMLElement && BLOCK_LEVEL_TAGS.has(child.tagName)
      );
      if (childBlocks.length > 0) {
        flat.push(...flattenUnits(childBlocks));
        continue;
      }
    }
    flat.push(el);
  }
  return flat;
}

function isDividerUnit(unit: HTMLElement): boolean {
  if (unit.tagName === 'HR') return true;
  if (unit.tagName === 'P' && !unit.querySelector('img')) {
    return isSceneBreakText(unit.textContent ?? '');
  }
  return false;
}

function isImageOnlyParagraph(unit: HTMLElement): boolean {
  if (unit.tagName !== 'P') return false;
  const img = unit.querySelector('img');
  if (!img) return false;
  const text = (unit.textContent ?? '').trim();
  return text.length === 0;
}

function processUnit(
  unit: HTMLElement,
  depth: number,
  maxWidthCh: number,
  paraIndex: number,
  autoShowImages: boolean
): void {
  const tag = unit.tagName;

  if (tag === 'BLOCKQUOTE') {
    if (!(unit.textContent ?? '').trim() && !unit.querySelector('img')) {
      unit.remove();
      return;
    }
    const open = makeScaffoldRow(
      depth,
      [
        ['const', 'lumen-tok-storage'],
        [' ', ''],
        ['excerpt', 'lumen-tok-variable'],
        [' ', ''],
        ['=', 'ide-punct'],
        [' ', ''],
        ['{', bracketClass(depth)],
      ],
      true,
      'modified'
    );
    const close = makeScaffoldRow(depth, [['}', bracketClass(depth)], [';', 'ide-punct']]);
    unit.before(open);
    unit.classList.add('ide-quote');
    const innerBlocks = Array.from(unit.children).filter((child) =>
      ['P', 'PRE', 'H2', 'H3', 'H4', 'H5', 'H6'].includes(child.tagName)
    );
    if (innerBlocks.length > 0) {
      for (const child of innerBlocks) {
        splitTextBlock(child as HTMLElement, depth + 1, maxWidthCh, 'modified');
      }
    } else {
      splitTextBlock(unit, depth + 1, maxWidthCh, 'modified');
    }
    unit.after(close);
    return;
  }

  if (tag === 'UL' || tag === 'OL') {
    if (!(unit.textContent ?? '').trim() && !unit.querySelector('img')) {
      unit.remove();
      return;
    }
    const open = makeScaffoldRow(
      depth,
      [
        ['const', 'lumen-tok-storage'],
        [' ', ''],
        ['items', 'lumen-tok-variable'],
        [' ', ''],
        ['=', 'ide-punct'],
        [' ', ''],
        ['[', bracketClass(depth)],
      ],
      true
    );
    const close = makeScaffoldRow(depth, [[']', bracketClass(depth)], [';', 'ide-punct']]);
    unit.before(open);
    unit.classList.add('ide-list');
    const items = Array.from(unit.children).filter((child) => child.tagName === 'LI');
    for (const item of items) {
      if ((item.textContent ?? '').trim()) splitTextBlock(item as HTMLElement, depth + 1, maxWidthCh);
      else item.remove();
    }
    unit.after(close);
    return;
  }

  if (tag === 'FIGURE' || isImageOnlyParagraph(unit)) {
    transformImageHost(unit, depth, maxWidthCh, autoShowImages);
    return;
  }

  if (tag === 'TABLE') {
    if (!(unit.textContent ?? '').trim()) {
      unit.remove();
      return;
    }
    const open = makeScaffoldRow(depth, [['/* table */', 'ide-comment']]);
    unit.before(open);
    unit.classList.add('ide-block', 'ide-table-block');
    return;
  }

  if (tag === 'PRE') {
    if (!(unit.textContent ?? '').trim()) {
      unit.remove();
      return;
    }
    splitPreformatted(unit, depth);
    return;
  }

  if (TEXT_BLOCK_TAGS.has(tag) || CONTAINER_TAGS.has(tag) || (unit.textContent ?? '').trim()) {
    if (!(unit.textContent ?? '').trim() && !unit.querySelector('img')) {
      unit.remove();
      return;
    }
    const gitMark = paraIndex % 7 === 2 ? 'added' : paraIndex % 9 === 5 ? 'modified' : undefined;
    splitTextBlock(unit, depth, maxWidthCh, gitMark);
    return;
  }

  unit.remove();
}

/**
 * Rebuilds the chapter's shadow DOM into an authentic TypeScript IDE document.
 * Call after innerHTML has been set and the code-theme styles are active.
 */
export function renderCodeThemeDocument(
  container: HTMLElement,
  options: CodeDocumentOptions = {}
): CodeDocumentMetrics {
  container.classList.add('ide-document');
  const titleEl = container.querySelector<HTMLElement>(':scope > h1.lumen-chapter-title');
  const moduleSlug = slugifyCodeSegment(options.novelTitle || 'lumen-novel', 'lumen-novel');
  const fnName =
    options.chapterNumber !== null && options.chapterNumber !== undefined
      ? `renderChapter${String(options.chapterNumber).replace(/[^0-9]/g, '') || 'Scene'}`
      : 'renderChapterScene';
  const maxWidthCh = Math.max(58, Math.min(98, options.maxWidthCh ?? 82));
  const autoShowImages = Boolean(options.autoShowImages);

  // Stray root-level text nodes or bare images cannot participate directly in
  // block layout; wrap them so they follow the same stealth rules.
  for (const node of Array.from(container.childNodes)) {
    if (node.nodeType === Node.TEXT_NODE && node.nodeValue && node.nodeValue.trim()) {
      const p = document.createElement('p');
      node.parentNode?.insertBefore(p, node);
      p.appendChild(node);
    } else if (node instanceof HTMLElement && node.tagName === 'IMG') {
      const fig = document.createElement('figure');
      node.parentNode?.insertBefore(fig, node);
      fig.appendChild(node);
    }
  }

  const rawUnits = Array.from(container.children).filter(
    (el): el is HTMLElement =>
      el instanceof HTMLElement && el !== titleEl && !el.classList.contains('ide-row')
  );
  const units = flattenUnits(rawUnits);

  // Authentic TypeScript file imports
  const importRows: HTMLDivElement[] = [
    makeScaffoldRow(0, [
      ['import', 'lumen-tok-control'],
      [' ', ''],
      ['type', 'lumen-tok-storage'],
      [' ', ''],
      ['{', 'ide-bracket-0'],
      [' ', ''],
      ['SceneContext', 'lumen-tok-type'],
      [', ', 'ide-punct'],
      ['NarrativeResult', 'lumen-tok-type'],
      [' ', ''],
      ['}', 'ide-bracket-0'],
      [' ', ''],
      ['from', 'lumen-tok-control'],
      [' ', ''],
      ["'@lumen/runtime'", 'lumen-tok-string'],
      [';', 'ide-punct'],
    ]),
  ];

  if (options.prevFile) {
    const prevBase = options.prevFile.replace(/\.ts$/, '');
    importRows.push(
      makeScaffoldRow(0, [
        ['import', 'lumen-tok-control'],
        [' ', ''],
        ['{', 'ide-bracket-0'],
        [' ', ''],
        ['state', 'lumen-tok-variable'],
        [' ', ''],
        ['}', 'ide-bracket-0'],
        [' ', ''],
        ['from', 'lumen-tok-control'],
        [' ', ''],
        [`'./${prevBase}'`, 'lumen-tok-string'],
        [';', 'ide-punct'],
      ])
    );
  }
  importRows.push(makeBlankRow(0));

  if (titleEl) {
    transformTitle(titleEl, moduleSlug);
    for (const r of importRows) titleEl.before(r);
  } else {
    container.prepend(...importRows);
  }

  const fnOpen = makeScaffoldRow(
    0,
    [
      ['export', 'lumen-tok-control'],
      [' ', ''],
      ['async', 'lumen-tok-storage'],
      [' ', ''],
      ['function', 'lumen-tok-storage'],
      [' ', ''],
      [fnName, 'lumen-tok-function'],
      ['(', 'ide-bracket-0'],
      ['ctx', 'lumen-tok-variable'],
      [': ', 'ide-punct'],
      ['SceneContext', 'lumen-tok-type'],
      [')', 'ide-bracket-0'],
      [': ', 'ide-punct'],
      ['Promise', 'lumen-tok-type'],
      ['<', 'ide-punct'],
      ['NarrativeResult', 'lumen-tok-type'],
      ['>', 'ide-punct'],
      [' ', ''],
      ['{', 'ide-bracket-0'],
    ],
    true
  );

  if (titleEl) titleEl.after(fnOpen);
  else importRows[importRows.length - 1].after(fnOpen);

  // Group paragraphs into realistic TypeScript code sections (2–3 units per
  // section, splitting cleanly on scene breaks).
  let sectionIdx = 0;
  let unitsInSection = 0;
  let activeTemplate: SectionTemplate | null = null;
  let lastPlacedNode: ChildNode = fnOpen;

  const openSection = (beforeNode: ChildNode) => {
    const tpl = SECTION_TEMPLATES[sectionIdx % SECTION_TEMPLATES.length];
    const openRow = makeScaffoldRow(1, tpl.open(sectionIdx), true);
    beforeNode.after(openRow);
    activeTemplate = tpl;
    unitsInSection = 0;
    lastPlacedNode = openRow;
  };

  const closeSection = () => {
    if (!activeTemplate) return;
    const closeRow = makeScaffoldRow(1, activeTemplate.close);
    lastPlacedNode.after(closeRow);
    const blank = makeBlankRow(1);
    closeRow.after(blank);
    lastPlacedNode = blank;
    activeTemplate = null;
    sectionIdx++;
    unitsInSection = 0;
  };

  const sectionTargetSize = (idx: number) => (idx % 3 === 1 ? 2 : 3);

  for (let i = 0; i < units.length; i++) {
    const unit = units[i];
    if (!unit.isConnected) continue;

    if (isDividerUnit(unit)) {
      closeSection();
      const divider = makeScaffoldRow(1, [
        ['// ── scene transition ─────────────────────────────────', 'ide-comment'],
      ]);
      divider.classList.add('ide-divider-row');
      unit.replaceWith(divider);
      const blank = makeBlankRow(1);
      divider.after(blank);
      lastPlacedNode = blank;
      continue;
    }

    const empty = !(unit.textContent ?? '').trim() && !unit.querySelector('img');
    if (empty) {
      unit.remove();
      continue;
    }

    if (!activeTemplate) {
      openSection(lastPlacedNode);
    } else if (unitsInSection > 0) {
      const spacer = makeBlankRow(2);
      lastPlacedNode.after(spacer);
      lastPlacedNode = spacer;
    }

    // Move unit right after lastPlacedNode so DOM order matches visual grouping
    if (unit.previousSibling !== lastPlacedNode) {
      lastPlacedNode.after(unit);
    }

    processUnit(unit, 2, maxWidthCh, i, autoShowImages);
    // Find the last node created for/around this unit (blockquote/list append a close row)
    let cursor: ChildNode = unit;
    while (
      cursor.nextSibling instanceof HTMLElement &&
      cursor.nextSibling.classList.contains('ide-scaffold') &&
      !units.includes(cursor.nextSibling)
    ) {
      cursor = cursor.nextSibling;
    }
    lastPlacedNode = cursor;
    unitsInSection++;

    if (unitsInSection >= sectionTargetSize(sectionIdx)) {
      closeSection();
    }
  }

  closeSection();

  const returnRow = makeScaffoldRow(1, [
    ['return', 'lumen-tok-control'],
    [' ', ''],
    ['ctx', 'lumen-tok-variable'],
    ['.', 'ide-punct'],
    ['commit', 'lumen-tok-function'],
    ['()', 'ide-bracket-1'],
    [';', 'ide-punct'],
  ]);
  const fnClose = makeScaffoldRow(0, [['}', 'ide-bracket-0']]);
  lastPlacedNode.after(returnRow);
  returnRow.after(fnClose);

  let tail: ChildNode = fnClose;
  if (options.nextFile) {
    const nextBase = options.nextFile.replace(/\.ts$/, '');
    const spacer = makeBlankRow(0);
    const exportNext = makeScaffoldRow(0, [
      ['export', 'lumen-tok-control'],
      [' ', ''],
      ['{', 'ide-bracket-0'],
      [' ', ''],
      ['nextChapter', 'lumen-tok-variable'],
      [' ', ''],
      ['}', 'ide-bracket-0'],
      [' ', ''],
      ['from', 'lumen-tok-control'],
      [' ', ''],
      [`'./${nextBase}'`, 'lumen-tok-string'],
      [';', 'ide-punct'],
    ]);
    tail.after(spacer);
    spacer.after(exportNext);
    tail = exportNext;
  }

  // Assign continuous 1..N line numbers and build minimap metadata
  const minimapLines: MinimapLine[] = [];
  let lineNumber = 1;
  container.querySelectorAll<HTMLElement>('.ide-row').forEach((row) => {
    if (row.classList.contains('ide-asset-preview')) {
      row.dataset.line = '';
      return;
    }
    row.dataset.line = String(lineNumber++);
    const depth = Number(row.style.getPropertyValue('--ide-depth') || '0');
    const textLen = (row.querySelector('.ide-code')?.textContent ?? '').trim().length;
    const widthRatio = Math.min(1, textLen / Math.max(40, maxWidthCh));
    let kind: MinimapLine['kind'] = 'prose';
    if (row.classList.contains('ide-blank')) kind = 'blank';
    else if (row.classList.contains('ide-title-row') || row.classList.contains('ide-divider-row'))
      kind = 'comment';
    else if (row.classList.contains('ide-asset-meta')) kind = 'media';
    else if (row.classList.contains('ide-scaffold')) kind = 'scaffold';
    else if (row.classList.contains('ide-dialogue-row')) kind = 'dialogue';
    minimapLines.push({ depth, widthRatio, kind });
  });

  const totalLines = Math.max(1, lineNumber - 1);
  container.dataset.ideLines = String(totalLines);
  return { totalLines, minimapLines };
}
