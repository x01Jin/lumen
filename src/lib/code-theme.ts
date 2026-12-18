/**
 * Reader-only "Code Editor" theme helpers.
 *
 * Prose is mapped onto editor syntax categories: control words, built-ins /
 * pronouns, quoted dialogue, numbers, proper nouns and speech verbs. The
 * transform only adds span wrappers around existing text, so the chapter's
 * text content, search, TTS, bionic reading and replace rules keep working.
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
  'yet', 'so', 'since', 'before', 'after', 'as', 'than',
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
  'remarked', 'responded', 'suggested', 'warned',
]);

interface ScanState {
  quote: string | null;
  skipDepth: number;
}

const WORD_START = /[A-Za-zÀ-ÖØ-öø-ÿ]/;
const WORD_CHAR = /[A-Za-zÀ-ÖØ-öø-ÿ0-9]/;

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
// The theme turns a chapter into an editor document: every wrapped visual line
// gets its own numbered row, prose sits inside decorative array/object blocks,
// and fold arrows / indentation guides are drawn in the gutter. The generated
// pseudo-code is visual only: prose keeps its text nodes for search and TTS,
// while line numbers and fold arrows are CSS generated and never enter
// textContent.
// ---------------------------------------------------------------------------

const IDE_INDENT_UNIT = 22;
const IDE_LEFT_BASE = 76;
const IDE_RIGHT = 20;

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

interface MeasuredFlow {
  nodes: Text[];
  starts: number[];
  lines: Array<{ start: number; end: number }>;
}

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

function createCodeRow(depth: number, foldable = false): HTMLDivElement {
  const row = document.createElement('div');
  row.className = 'ide-row';
  row.style.setProperty('--ide-depth', String(depth));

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

function makeScaffoldRow(depth: number, parts: CodePart[], foldable = false): HTMLDivElement {
  const row = createCodeRow(depth, foldable);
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
  // Bracket-pair colourisation, cycling gold and orchid like an editor theme.
  return depth % 2 === 1 ? 'ide-bracket-1' : 'ide-bracket-0';
}

function transformTitle(titleEl: HTMLElement): void {
  const title = titleEl.textContent ?? '';
  titleEl.className = 'lumen-chapter-title ide-title-block';
  const row = createCodeRow(0);
  row.classList.add('ide-title-row');
  const code = row.querySelector<HTMLElement>('.ide-code')!;
  const span = document.createElement('span');
  span.className = 'lumen-chapter-title-text ide-title-text';
  span.textContent = title;
  code.appendChild(span);
  titleEl.replaceChildren(row);
}

function locateNode(nodes: Text[], starts: number[], offset: number, forEnd: boolean): [Text, number] {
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
  const lineHeight = parseFloat(computed.lineHeight) || parseFloat(computed.fontSize) * 1.5 || 28;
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

function splitTextBlock(el: HTMLElement, depth: number): void {
  if (el.tagName === 'PRE') {
    splitPreformatted(el, depth);
    return;
  }

  el.classList.add('ide-block');
  if (/^H[1-6]$/.test(el.tagName)) el.classList.add('ide-heading');

  const flow = document.createElement('div');
  flow.className = 'ide-flow';
  flow.style.marginLeft = `${IDE_LEFT_BASE + depth * IDE_INDENT_UNIT}px`;
  flow.style.marginRight = `${IDE_RIGHT}px`;
  while (el.firstChild) flow.appendChild(el.firstChild);
  el.appendChild(flow);

  const measured = measureFlowLines(flow);

  if (measured.lines.length === 0) {
    const row = createCodeRow(depth);
    el.replaceChildren(row);
    return;
  }

  const rows: HTMLDivElement[] = measured.lines.map((line, lineIndex) => {
    const row = createCodeRow(depth);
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

function transformFigure(figure: HTMLElement, depth: number): void {
  const img = figure.querySelector<HTMLImageElement>('img');
  const caption = figure.querySelector<HTMLElement>('figcaption');
  if (!img) {
    if ((figure.textContent ?? '').trim()) splitTextBlock(figure, depth);
    else figure.remove();
    return;
  }

  figure.classList.add('ide-block', 'ide-figure-block');
  const rawAlt = (img.getAttribute('alt') || 'Illustration').replace(/\s+/g, ' ').trim();
  const alt = rawAlt.length > 70 ? `${rawAlt.slice(0, 69)}…` : rawAlt;

  const metaRow = createCodeRow(depth);
  metaRow.classList.add('ide-asset-meta');
  metaRow.setAttribute('aria-hidden', 'true');
  appendCodeParts(metaRow.querySelector<HTMLElement>('.ide-code')!, [
    ['<', 'ide-punct'],
    ['Image', 'lumen-tok-type'],
    [' ', ''],
    ['alt', 'lumen-tok-variable'],
    ['=', 'ide-punct'],
    ['"', 'lumen-tok-string'],
    [alt, 'lumen-tok-string'],
    ['"', 'lumen-tok-string'],
    [' ', ''],
    ['/>', 'ide-punct'],
  ]);

  const imageRow = createCodeRow(depth);
  imageRow.classList.add('ide-asset-preview');
  img.classList.add('ide-image');
  imageRow.querySelector<HTMLElement>('.ide-code')!.appendChild(img);

  const rows: HTMLElement[] = [metaRow, imageRow];
  if (caption && (caption.textContent ?? '').trim()) {
    caption.classList.add('ide-caption');
    splitTextBlock(caption, depth);
    rows.push(caption);
  } else if (caption) {
    caption.remove();
  }

  figure.replaceChildren(...rows);
}

function processUnit(unit: HTMLElement, depth: number): void {
  const tag = unit.tagName;

  if (tag === 'HR') {
    const row = makeScaffoldRow(depth, [['// ----------', 'ide-comment']]);
    row.classList.add('ide-divider-row');
    unit.replaceWith(row);
    return;
  }

  if (tag === 'BLOCKQUOTE') {
    if (!(unit.textContent ?? '').trim() && !unit.querySelector('img')) {
      unit.remove();
      return;
    }
    const open = makeScaffoldRow(depth, [['{', bracketClass(depth)]], true);
    const close = makeScaffoldRow(depth, [['},', bracketClass(depth)]]);
    close.classList.add('ide-close-row');
    unit.before(open);
    unit.classList.add('ide-quote');
    const innerBlocks = Array.from(unit.children).filter((child) =>
      ['P', 'PRE', 'H2', 'H3', 'H4', 'H5', 'H6'].includes(child.tagName)
    );
    if (innerBlocks.length > 0) {
      for (const child of innerBlocks) {
        splitTextBlock(child as HTMLElement, depth + 1);
      }
    } else {
      splitTextBlock(unit, depth + 1);
    }
    unit.after(close);
    return;
  }

  if (tag === 'UL' || tag === 'OL') {
    if (!(unit.textContent ?? '').trim() && !unit.querySelector('img')) {
      unit.remove();
      return;
    }
    const open = makeScaffoldRow(depth, [['{', bracketClass(depth)]], true);
    const close = makeScaffoldRow(depth, [['},', bracketClass(depth)]]);
    close.classList.add('ide-close-row');
    unit.before(open);
    unit.classList.add('ide-list');
    const items = Array.from(unit.children).filter((child) => child.tagName === 'LI');
    for (const item of items) {
      if ((item.textContent ?? '').trim()) splitTextBlock(item as HTMLElement, depth + 1);
      else item.remove();
    }
    unit.after(close);
    return;
  }

  if (tag === 'FIGURE') {
    if (!(unit.textContent ?? '').trim() && !unit.querySelector('img')) {
      unit.remove();
      return;
    }
    const open = makeScaffoldRow(depth, [['{', bracketClass(depth)]], true);
    const close = makeScaffoldRow(depth, [['},', bracketClass(depth)]]);
    close.classList.add('ide-close-row');
    unit.before(open);
    transformFigure(unit, depth + 1);
    unit.after(close);
    return;
  }

  if (tag === 'TABLE') {
    if (!(unit.textContent ?? '').trim()) {
      unit.remove();
      return;
    }
    const open = makeScaffoldRow(depth, [['{', bracketClass(depth)]], true);
    const close = makeScaffoldRow(depth, [['},', bracketClass(depth)]]);
    close.classList.add('ide-close-row');
    unit.before(open);
    unit.classList.add('ide-block', 'ide-table-block');
    unit.after(close);
    return;
  }

  if (tag === 'PRE') {
    if (!(unit.textContent ?? '').trim()) {
      unit.remove();
      return;
    }
    const open = makeScaffoldRow(depth, [['{', bracketClass(depth)]], true);
    const close = makeScaffoldRow(depth, [['},', bracketClass(depth)]]);
    close.classList.add('ide-close-row');
    unit.before(open);
    splitPreformatted(unit, depth + 1);
    unit.after(close);
    return;
  }

  if (TEXT_BLOCK_TAGS.has(tag)) {
    if (!(unit.textContent ?? '').trim() && !unit.querySelector('img')) {
      unit.remove();
      return;
    }
    const open = makeScaffoldRow(depth, [['{', bracketClass(depth)]], true);
    const close = makeScaffoldRow(depth, [['},', bracketClass(depth)]]);
    close.classList.add('ide-close-row');
    unit.before(open);
    splitTextBlock(unit, depth + 1);
    unit.after(close);
    return;
  }

  if (CONTAINER_TAGS.has(tag)) {
    const childBlocks = Array.from(unit.children).filter(
      (child): child is HTMLElement =>
        child instanceof HTMLElement && BLOCK_LEVEL_TAGS.has(child.tagName)
    );
    if (childBlocks.length > 0) {
      for (const child of childBlocks) processUnit(child, depth);
      return;
    }
    // A div/span wrapper around inline content is one prose block, not a
    // series of nested code blocks.
    if ((unit.textContent ?? '').trim()) {
      const open = makeScaffoldRow(depth, [['{', bracketClass(depth)]], true);
      const close = makeScaffoldRow(depth, [['},', bracketClass(depth)]]);
      close.classList.add('ide-close-row');
      unit.before(open);
      splitTextBlock(unit, depth + 1);
      unit.after(close);
      return;
    }
    unit.remove();
    return;
  }

  // Unknown element: either recurse into its block children or treat its text
  // as one more code block.
  const nested = Array.from(unit.children).filter(
    (child): child is HTMLElement =>
      child instanceof HTMLElement && BLOCK_LEVEL_TAGS.has(child.tagName)
  );
  if (nested.length > 0) {
    for (const child of nested) processUnit(child, depth);
    return;
  }
  if ((unit.textContent ?? '').trim()) {
    const open = makeScaffoldRow(depth, [['{', bracketClass(depth)]], true);
    const close = makeScaffoldRow(depth, [['},', bracketClass(depth)]]);
    close.classList.add('ide-close-row');
    unit.before(open);
    splitTextBlock(unit, depth + 1);
    unit.after(close);
  } else {
    unit.remove();
  }
}

/**
 * Rebuilds the chapter's shadow DOM into an IDE editor document. Call after
 * innerHTML has been set and the code-theme styles are active.
 */
export function renderCodeThemeDocument(container: HTMLElement): void {
  container.classList.add('ide-document');
  const titleEl = container.querySelector<HTMLElement>(':scope > h1.lumen-chapter-title');

  // Stray root-level text nodes cannot participate in block layout; wrap them.
  for (const node of Array.from(container.childNodes)) {
    if (node.nodeType === Node.TEXT_NODE && node.nodeValue && node.nodeValue.trim()) {
      const p = document.createElement('p');
      node.parentNode?.insertBefore(p, node);
      p.appendChild(node);
    }
  }

  if (titleEl) transformTitle(titleEl);

  const units = Array.from(container.children).filter(
    (el): el is HTMLElement =>
      el instanceof HTMLElement && el !== titleEl && !el.classList.contains('ide-row')
  );

  const arrayOpen = makeScaffoldRow(
    0,
    [
      ['const', 'lumen-tok-storage'],
      [' ', ''],
      ['chapter', 'lumen-tok-variable'],
      [' ', ''],
      ['=', 'ide-punct'],
      [' ', ''],
      ['[', 'ide-bracket-0'],
    ],
    true
  );
  if (titleEl) titleEl.after(arrayOpen);
  else container.prepend(arrayOpen);

  for (const unit of units) processUnit(unit, 1);

  const arrayClose = makeScaffoldRow(0, [[']', 'ide-bracket-0'], [';', 'ide-punct']]);
  container.appendChild(arrayClose);

  // Blank numbered lines between adjacent blocks, as in a real editor.
  const closeRows = Array.from(container.querySelectorAll<HTMLElement>('.ide-close-row'));
  closeRows.forEach((row, index) => {
    if (index >= closeRows.length - 1) return;
    const depth = Number(row.style.getPropertyValue('--ide-depth') || '1');
    row.after(makeBlankRow(depth));
  });

  // One continuous line-number column for title, structure and prose alike.
  let lineNumber = 1;
  container.querySelectorAll<HTMLElement>('.ide-row').forEach((row) => {
    row.dataset.line = String(lineNumber++);
  });
}
