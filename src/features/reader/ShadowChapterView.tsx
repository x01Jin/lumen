import { useEffect, useLayoutEffect, useImperativeHandle, useRef, forwardRef } from 'react';
import { READER_FONTS, type ReaderThemePalette } from '../../db/defaults';
import { highlightSearchMatchesInRoot } from '../../lib/bionic';
import {
  renderCodeThemeDocument,
  type CodeDocumentMetrics,
} from '../../lib/code-theme';
import type { ReaderSettings } from '../../types';

export interface ShadowChapterHandle {
  getShadowRoot: () => ShadowRoot | null;
  getPageCount: () => number;
  scrollToPage: (pageIndex: number) => void;
  getCurrentPage: () => number;
  highlightSearch: (query: string) => HTMLElement[];
}

interface ShadowChapterViewProps {
  html: string;
  chapterTitle: string;
  novelTitle?: string;
  chapterNumber?: number | null;
  prevFile?: string;
  nextFile?: string;
  readerSettings: ReaderSettings;
  palette: ReaderThemePalette;
  pluginCustomCss?: string;
  pagedWidth: number;
  pagedHeight: number;
  onPagedMetricsChange?: (pageCount: number) => void;
  onCodeMetricsChange?: (metrics: CodeDocumentMetrics) => void;
}

export const ShadowChapterView = forwardRef<ShadowChapterHandle, ShadowChapterViewProps>(
  function ShadowChapterView(
    {
      html,
      chapterTitle,
      novelTitle,
      chapterNumber,
      prevFile,
      nextFile,
      readerSettings,
      palette,
      pluginCustomCss,
      pagedWidth,
      pagedHeight,
      onPagedMetricsChange,
      onCodeMetricsChange,
    },
    ref
  ) {
    const hostRef = useRef<HTMLDivElement>(null);
    const shadowRef = useRef<ShadowRoot | null>(null);
    const contentRef = useRef<HTMLDivElement | null>(null);
    const styleRef = useRef<HTMLStyleElement | null>(null);

    const isCodeTheme = palette.id === 'code-editor';
    const fontStack =
      readerSettings.fontFamily === 'local-custom' && readerSettings.localFontName
        ? `"${readerSettings.localFontName}", Georgia, serif`
        : READER_FONTS.find((f) => f.id === readerSettings.fontFamily)?.stack ??
          '"Literata", Georgia, serif';

    const codeFontSize = Math.max(12, Math.min(24, readerSettings.fontSize - 2));
    const codeLineHeight = Math.max(1.45, Math.min(2.1, Number(readerSettings.lineHeight.toFixed(2))));
    const codeMaxWidthCh = Math.max(58, Math.min(98, readerSettings.maxWidthCh + 10));
    const codeLayoutKey = isCodeTheme
      ? `${codeFontSize}:${codeLineHeight}:${codeMaxWidthCh}:${pagedWidth}`
      : 0;
    const isPagedCode = readerSettings.mode === 'paged';

    // Code Editor theme: VS Code Dark Modern surface, IDE typography, a gutter
    // number for every visual line, git diff gutter markers, Prettier column
    // ruler, collapsible media tags, and authentic TypeScript scaffolding.
    const codeThemeCss = isCodeTheme
      ? `
        .lumen-chapter-root {
          font-family: "JetBrains Mono", "Cascadia Code", "Cascadia Mono", Consolas, ui-monospace, monospace;
          font-size: ${codeFontSize}px;
          font-weight: 400;
          line-height: ${codeLineHeight};
          letter-spacing: 0;
          word-spacing: 0;
          text-align: left;
          hyphens: manual;
          font-variant-ligatures: none;
          font-feature-settings: "liga" 0, "calt" 0;
          color: #d4d4d4;
          overflow-wrap: normal;
          position: relative;
          ${
            isPagedCode
              ? `
                height: ${Math.max(360, pagedHeight - 24)}px;
                column-width: ${Math.max(320, pagedWidth)}px;
                column-gap: 0px;
                column-fill: auto;
                padding: 8px 0 16px 0;
                max-width: none;
              `
              : `
                width: 100%;
                max-width: none;
                margin: 0;
                padding: 10px 0 56px 0;
                background-image: linear-gradient(
                  to right,
                  transparent calc(84px + 40px + ${codeMaxWidthCh}ch),
                  rgba(255, 255, 255, 0.055) calc(84px + 40px + ${codeMaxWidthCh}ch),
                  rgba(255, 255, 255, 0.055) calc(84px + 41px + ${codeMaxWidthCh}ch),
                  transparent calc(84px + 41px + ${codeMaxWidthCh}ch)
                );
              `
          }
        }
        .lumen-chapter-root ::selection {
          background: rgba(38, 79, 120, 0.85);
          color: #ffffff;
        }
        .lumen-chapter-root * {
          box-sizing: border-box;
        }
        .lumen-chapter-title.ide-title-block {
          margin: 0 !important;
          padding: 0 !important;
          font-size: inherit !important;
          font-weight: 400 !important;
          line-height: ${codeLineHeight} !important;
          color: #6a9955 !important;
          letter-spacing: 0 !important;
          text-wrap: wrap !important;
        }
        .ide-title-block .ide-code {
          color: #6a9955;
          font-style: italic;
        }
        .ide-title-text::before {
          content: ' * ' / '';
        }
        .ide-row {
          display: grid;
          grid-template-columns: 36px 16px calc(var(--ide-depth, 0) * 20px) minmax(0, 1fr);
          column-gap: 6px;
          align-items: start;
          padding: 0 24px 0 14px;
          margin: 0;
          min-height: ${codeLineHeight}em;
          position: relative;
          color: #d4d4d4;
          font-size: 1em;
          line-height: ${codeLineHeight};
          break-inside: avoid;
        }
        .ide-row.ide-scaffold {
          opacity: 0.72;
        }
        .ide-row.ide-scaffold:hover {
          opacity: 0.96;
        }
        .ide-row::before {
          content: attr(data-line) / '';
          grid-column: 1;
          text-align: right;
          color: #6e7681;
          font-size: 0.78em;
          line-height: ${(codeLineHeight / 0.78).toFixed(2)};
          font-weight: 400;
          font-variant-numeric: tabular-nums;
          letter-spacing: 0;
          user-select: none;
          pointer-events: none;
          white-space: nowrap;
        }
        .ide-row[data-git="added"]::after,
        .ide-row[data-git="modified"]::after {
          content: '' / '';
          position: absolute;
          left: 55px;
          top: 0;
          bottom: 0;
          width: 2px;
          pointer-events: none;
        }
        .ide-row[data-git="added"]::after {
          background: rgba(88, 124, 12, 0.85);
        }
        .ide-row[data-git="modified"]::after {
          background: rgba(12, 125, 157, 0.85);
        }
        .ide-row:hover {
          background: rgba(255, 255, 255, 0.032);
        }
        .ide-row:hover::before {
          color: #cccccc;
        }
        .ide-fold {
          grid-column: 2;
          display: flex;
          align-items: center;
          justify-content: center;
          height: ${codeLineHeight}em;
          color: #8f8f8f;
          pointer-events: none;
        }
        .ide-row:hover .ide-fold {
          color: #cccccc;
        }
        .ide-fold svg {
          display: block;
        }
        .ide-guide {
          grid-column: 3;
          align-self: stretch;
          min-height: ${codeLineHeight}em;
          background-image: repeating-linear-gradient(
            to right,
            rgba(64, 64, 64, 0.78) 0 1px,
            transparent 1px 20px
          );
          background-position: left top;
          pointer-events: none;
        }
        .ide-code {
          grid-column: 4;
          min-width: 0;
          max-width: ${codeMaxWidthCh}ch;
          white-space: normal;
          overflow-wrap: anywhere;
        }
        .ide-row.ide-para-end .ide-code::after {
          content: ';' / '';
          color: rgba(212, 212, 212, 0.26);
          user-select: none;
          pointer-events: none;
        }
        .lumen-tok-control {
          color: #c586c0;
        }
        .lumen-tok-builtin {
          color: #9cdcfe;
        }
        .lumen-tok-function {
          color: #dcdcaa;
        }
        .lumen-tok-type {
          color: #4ec9b0;
        }
        .lumen-tok-string {
          color: #ce9178;
        }
        .lumen-tok-number {
          color: #b5cea8;
        }
        .lumen-tok-storage {
          color: #569cd6;
        }
        .lumen-tok-variable {
          color: #9cdcfe;
        }
        .ide-bracket-0 {
          color: #ffd700;
        }
        .ide-bracket-1 {
          color: #da70d6;
        }
        .ide-bracket-2 {
          color: #179fff;
        }
        .ide-punct {
          color: #cccccc;
        }
        .ide-comment {
          color: #6a9955;
          font-style: italic;
        }
        .ide-block {
          display: block;
          margin: 0 !important;
          padding: 0 !important;
          border: 0 !important;
          border-radius: 0 !important;
          background: none !important;
          max-width: none !important;
          text-align: left !important;
          text-indent: 0 !important;
          font-style: normal;
          font-weight: inherit;
          break-inside: auto;
        }
        .ide-heading {
          font-weight: 600;
        }
        .ide-block.ide-heading .ide-code {
          color: #dcdcaa;
        }
        .ide-quote {
          margin: 0 !important;
          padding: 0 !important;
          border: 0 !important;
          background: none !important;
          font-style: normal;
        }
        .ide-quote .ide-row {
          background: rgba(86, 156, 214, 0.06);
        }
        .ide-list {
          margin: 0 !important;
          padding: 0 !important;
          list-style: none !important;
        }
        .ide-list li {
          list-style: none !important;
        }
        .ide-pre-block {
          overflow-x: auto;
        }
        .ide-pre-block .ide-code {
          white-space: pre;
          max-width: none;
        }
        .ide-figure-block {
          margin: 0 !important;
          padding: 0 !important;
          text-align: left !important;
          break-inside: avoid;
        }
        .ide-asset-toggle {
          all: unset;
          cursor: pointer;
          color: #6a9955;
          font-style: italic;
          font-size: 0.92em;
        }
        .ide-asset-toggle:hover {
          color: #89d185;
          text-decoration: underline;
        }
        .ide-asset-collapsed {
          display: none !important;
        }
        .ide-figure-block .ide-image {
          display: block;
          max-width: min(560px, 100%);
          max-height: 260px;
          width: auto;
          height: auto;
          margin: 4px 0 8px;
          border: 1px solid #2b2b2b;
          border-radius: 4px;
          background: #181818;
          object-fit: contain;
        }
        .ide-code img {
          display: inline-block;
          max-width: 100%;
          max-height: 260px;
          width: auto;
          height: auto;
          margin: 0 4px;
          vertical-align: middle;
        }
        .ide-caption {
          color: #6a9955;
        }
        .ide-caption .ide-code {
          color: #6a9955;
          font-style: italic;
        }
        .ide-table-block {
          color: #d4d4d4;
          overflow-x: auto;
        }
        .ide-table-block table {
          border-collapse: collapse;
          margin: 4px 0 6px;
        }
        .ide-table-block td,
        .ide-table-block th {
          border: 1px solid #2b2b2b;
          padding: 2px 8px;
        }
        a {
          color: #4daafc;
          text-underline-offset: 3px;
        }
        a .lumen-tok {
          color: inherit;
        }
        em {
          color: #dcdcaa;
        }
        strong, b:not(.lumen-bionic) {
          color: #dcdcaa;
          font-weight: 600;
        }
        b.lumen-bionic {
          color: inherit;
          font-weight: 700;
        }
        mark.lumen-find {
          background: rgba(234, 92, 0, 0.38);
          color: #ffffff;
          outline: 1px solid rgba(234, 92, 0, 0.7);
          border-radius: 2px;
        }
        mark.lumen-find * {
          color: inherit;
        }
        mark.lumen-find.lumen-find-current {
          background: rgba(234, 92, 0, 0.78);
          color: #ffffff;
          outline: 1px solid #f48771;
        }
        mark.lumen-find.lumen-find-current * {
          color: inherit;
        }
        .lumen-tts-active {
          background: rgba(0, 120, 212, 0.2);
          border-radius: 2px;
        }
      `
      : '';

    // Attach Shadow DOM once
    useLayoutEffect(() => {
      const host = hostRef.current;
      if (!host) return;
      if (!shadowRef.current) {
        shadowRef.current = host.shadowRoot ?? host.attachShadow({ mode: 'open' });
        const styleEl = document.createElement('style');
        const container = document.createElement('div');
        container.className = 'lumen-chapter-root';
        shadowRef.current.appendChild(styleEl);
        shadowRef.current.appendChild(container);
        styleRef.current = styleEl;
        contentRef.current = container;
      }
    }, []);

    // Update isolated styles inside Shadow DOM
    useLayoutEffect(() => {
      const styleEl = styleRef.current;
      if (!styleEl) return;

      const isPaged = readerSettings.mode === 'paged';
      const columnWidth = Math.max(320, pagedWidth - readerSettings.sideMarginPx * 2);

      styleEl.textContent = `
        :host {
          display: block;
          color: ${palette.fg};
        }
        * {
          box-sizing: border-box;
        }
        .lumen-chapter-root {
          font-family: ${fontStack};
          font-size: ${readerSettings.fontSize}px;
          font-weight: ${readerSettings.fontWeight};
          line-height: ${readerSettings.lineHeight};
          letter-spacing: ${readerSettings.letterSpacing}em;
          word-spacing: ${readerSettings.wordSpacing}em;
          text-align: ${readerSettings.textAlign};
          hyphens: ${readerSettings.hyphenation ? 'auto' : 'none'};
          color: ${palette.fg};
          overflow-wrap: break-word;
          ${
            isPaged
              ? `
                height: ${Math.max(360, pagedHeight - readerSettings.verticalPaddingPx * 2)}px;
                column-width: ${columnWidth}px;
                column-gap: ${readerSettings.sideMarginPx * 2}px;
                column-fill: auto;
                padding: 0 ${readerSettings.sideMarginPx}px;
              `
              : `
                max-width: min(${readerSettings.maxWidthCh}ch, 100%);
                margin: 0 auto;
                padding: ${readerSettings.verticalPaddingPx}px ${readerSettings.sideMarginPx}px;
              `
          }
        }
        .lumen-chapter-title {
          font-size: 1.55em;
          font-weight: 700;
          line-height: 1.28;
          margin: 0 0 1.4em;
          text-wrap: balance;
          break-after: avoid;
        }
        p {
          margin: 0 0 ${readerSettings.paragraphSpacing}em;
          text-indent: ${readerSettings.firstLineIndent}em;
        }
        h1, h2, h3, h4 {
          line-height: 1.3;
          margin: 1.4em 0 0.7em;
          font-weight: 700;
        }
        blockquote {
          margin: 1.2em 0;
          padding: 0.75em 1.1em;
          border: 1px solid ${palette.border};
          border-radius: 8px;
          background: ${palette.surface};
          font-style: italic;
        }
        hr {
          border: none;
          border-top: 1px solid ${palette.border};
          margin: 2em auto;
          width: 45%;
        }
        img {
          max-width: 100%;
          max-height: ${isPaged ? `${Math.max(220, pagedHeight - 160)}px` : '75vh'};
          height: auto;
          display: block;
          margin: 1.4em auto;
          border-radius: 6px;
          break-inside: avoid;
        }
        figure {
          margin: 1.4em 0;
          text-align: center;
          break-inside: avoid;
        }
        figcaption {
          margin-top: 0.5em;
          font-size: 0.82em;
          color: ${palette.muted};
        }
        a {
          color: ${palette.accent};
          text-underline-offset: 3px;
        }
        b.lumen-bionic {
          font-weight: ${Math.min(800, readerSettings.fontWeight + 300)};
        }
        mark.lumen-find {
          background: #fde047;
          color: #111827;
          padding: 0 1px;
          border-radius: 2px;
        }
        mark.lumen-find.lumen-find-current {
          background: #f97316;
          color: #ffffff;
        }
        .lumen-tts-active {
          background: ${palette.isDark ? 'rgba(129, 140, 248, 0.22)' : 'rgba(79, 70, 229, 0.14)'};
          border-radius: 6px;
          padding: 2px 4px;
          margin-left: -4px;
          margin-right: -4px;
        }
        ${codeThemeCss}
        ${pluginCustomCss || ''}
        ${readerSettings.customCss || ''}
      `;
    }, [readerSettings, palette, fontStack, isCodeTheme, codeThemeCss, pluginCustomCss, pagedWidth, pagedHeight]);

    // Update chapter DOM inside Shadow DOM
    useLayoutEffect(() => {
      const container = contentRef.current;
      if (!container) return;
      const escapedTitle = chapterTitle
        .replace(/&/g, '&amp;')
        .replace(/</g, '&lt;')
        .replace(/>/g, '&gt;');
      container.classList.remove('ide-document');
      delete container.dataset.ideLines;
      container.innerHTML = `<h1 class="lumen-chapter-title"><span class="lumen-chapter-title-text">${escapedTitle}</span></h1>${html}`;

      if (isCodeTheme) {
        const metrics = renderCodeThemeDocument(container, {
          novelTitle,
          chapterNumber,
          prevFile,
          nextFile,
          maxWidthCh: codeMaxWidthCh,
          autoShowImages: readerSettings.codeModeAutoShowImages,
        });
        onCodeMetricsChange?.(metrics);
      }

      if (readerSettings.mode === 'paged') {
        requestAnimationFrame(() => {
          const totalWidth = container.scrollWidth;
          const count = Math.max(1, Math.ceil(totalWidth / Math.max(1, pagedWidth)));
          onPagedMetricsChange?.(count);
        });
      }
    }, [
      html,
      chapterTitle,
      novelTitle,
      chapterNumber,
      prevFile,
      nextFile,
      readerSettings.mode,
      pagedWidth,
      onPagedMetricsChange,
      onCodeMetricsChange,
      isCodeTheme,
      codeLayoutKey,
      codeMaxWidthCh,
      readerSettings.codeModeAutoShowImages,
    ]);

    // Recompute page count when typography/layout changes in paged mode
    useEffect(() => {
      if (readerSettings.mode !== 'paged' || !contentRef.current) return;
      const frame = requestAnimationFrame(() => {
        if (!contentRef.current) return;
        const count = Math.max(1, Math.ceil(contentRef.current.scrollWidth / Math.max(1, pagedWidth)));
        onPagedMetricsChange?.(count);
      });
      return () => cancelAnimationFrame(frame);
    }, [readerSettings, pagedWidth, pagedHeight, onPagedMetricsChange]);

    useImperativeHandle(ref, () => ({
      getShadowRoot: () => shadowRef.current,
      getPageCount: () => {
        if (!contentRef.current || pagedWidth <= 0) return 1;
        return Math.max(1, Math.ceil(contentRef.current.scrollWidth / pagedWidth));
      },
      scrollToPage: (pageIndex: number) => {
        const host = hostRef.current?.parentElement;
        if (!host) return;
        host.scrollTo({ left: pageIndex * pagedWidth, behavior: 'auto' });
      },
      getCurrentPage: () => {
        const host = hostRef.current?.parentElement;
        if (!host || pagedWidth <= 0) return 0;
        return Math.round(host.scrollLeft / pagedWidth);
      },
      highlightSearch: (query: string) => {
        if (!shadowRef.current) return [];
        return highlightSearchMatchesInRoot(shadowRef.current, query);
      },
    }));

    return <div ref={hostRef} data-testid="reader-shadow-host" />;
  }
);
