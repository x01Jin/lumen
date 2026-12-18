/**
 * Bionic reading text transform.
 * Bold-weights the leading fixation prefix of each word while preserving HTML tags.
 * Also provides plain-text normalization so in-chapter search works accurately with bionic enabled.
 */

export function bionicWord(word: string, strength = 0.45): string {
  if (word.length <= 1) return `<b class="lumen-bionic">${word}</b>`;
  const clamped = Math.min(Math.max(strength, 0.25), 0.75);
  const splitIdx = Math.max(1, Math.min(word.length - 1, Math.ceil(word.length * clamped)));
  return `<b class="lumen-bionic">${word.slice(0, splitIdx)}</b>${word.slice(splitIdx)}`;
}

/**
 * Applies bionic reading markup to text segments outside HTML tags.
 */
export function applyBionicHtml(html: string, strength = 0.45): string {
  // Split into HTML tags vs text nodes so attributes and tag names are untouched
  const tokens = html.split(/(<[^>]+>)/g);
  let insideSkipTag = 0;

  return tokens
    .map((token) => {
      if (token.startsWith('<')) {
        if (/^<(?:code|pre|script|style)\b/i.test(token)) {
          insideSkipTag++;
        } else if (/^<\/(?:code|pre|script|style)\b/i.test(token)) {
          insideSkipTag = Math.max(0, insideSkipTag - 1);
        }
        return token;
      }
      if (insideSkipTag > 0 || !token.trim()) return token;
      // Preserve HTML entities like &amp; or &nbsp; while transforming word runs
      return token.replace(/(&[a-zA-Z0-9#]+;)|([A-Za-zÀ-ÖØ-öø-ÿ]{2,})/g, (match, entity: string | undefined, word: string | undefined) => {
        if (entity) return entity;
        if (!word) return match;
        return bionicWord(word, strength);
      });
    })
    .join('');
}

/**
 * Highlights search query occurrences inside an HTML container (ShadowRoot or Element)
 * even when bionic reading splits words across <b> and text nodes.
 */
export function highlightSearchMatchesInRoot(root: ParentNode, query: string): HTMLElement[] {
  // First unwrap previous search highlights
  const existing = root.querySelectorAll('mark.lumen-find');
  existing.forEach((mark) => {
    const parent = mark.parentNode;
    if (!parent) return;
    while (mark.firstChild) {
      parent.insertBefore(mark.firstChild, mark);
    }
    mark.remove();
    parent.normalize();
  });

  const q = query.trim();
  if (!q) return [];
  const lowerQ = q.toLowerCase();

  const matches: HTMLElement[] = [];
  const blocks = root.querySelectorAll('p, li, blockquote, h1, h2, h3, h4, h5, h6, td, div.lumen-prose-block');

  blocks.forEach((block) => {
    const walker = document.createTreeWalker(block, NodeFilter.SHOW_TEXT);
    const textNodes: Text[] = [];
    let node: Node | null;
    while ((node = walker.nextNode())) {
      if (node.nodeValue && node.nodeValue.length > 0) {
        textNodes.push(node as Text);
      }
    }
    if (textNodes.length === 0) return;

    // Build flat text and map each char index back to its Text node + offset
    const fullText = textNodes.map((n) => n.nodeValue ?? '').join('');
    const lowerFull = fullText.toLowerCase();
    const ranges: Array<{ start: number; end: number }> = [];
    let pos = 0;
    while (pos <= lowerFull.length - lowerQ.length) {
      const idx = lowerFull.indexOf(lowerQ, pos);
      if (idx === -1) break;
      ranges.push({ start: idx, end: idx + lowerQ.length });
      pos = idx + lowerQ.length;
    }
    if (ranges.length === 0) return;

    // Build prefix sums for text nodes
    const offsets: number[] = [];
    let acc = 0;
    for (const tn of textNodes) {
      offsets.push(acc);
      acc += tn.nodeValue?.length ?? 0;
    }

    // Wrap ranges from end to start so earlier offsets remain valid
    for (let r = ranges.length - 1; r >= 0; r--) {
      const { start, end } = ranges[r];
      let firstMarkForRange: HTMLElement | null = null;

      for (let i = textNodes.length - 1; i >= 0; i--) {
        const tn = textNodes[i];
        const tnStart = offsets[i];
        const tnEnd = tnStart + (tn.nodeValue?.length ?? 0);
        const overlapStart = Math.max(start, tnStart);
        const overlapEnd = Math.min(end, tnEnd);
        if (overlapStart >= overlapEnd) continue;

        const localStart = overlapStart - tnStart;
        const localEnd = overlapEnd - tnStart;
        const val = tn.nodeValue ?? '';
        const before = val.slice(0, localStart);
        const mid = val.slice(localStart, localEnd);
        const after = val.slice(localEnd);

        const frag = document.createDocumentFragment();
        if (before) frag.appendChild(document.createTextNode(before));
        const mark = document.createElement('mark');
        mark.className = 'lumen-find';
        mark.dataset.matchGroup = String(matches.length);
        mark.textContent = mid;
        frag.appendChild(mark);
        if (after) frag.appendChild(document.createTextNode(after));

        tn.parentNode?.replaceChild(frag, tn);
        firstMarkForRange = mark;
      }

      if (firstMarkForRange) {
        matches.unshift(firstMarkForRange);
      }
    }
  });

  return matches;
}
