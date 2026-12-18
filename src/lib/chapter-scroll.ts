/**
 * Scroll restoration rules for the reader.
 *
 * Resuming saved progress is only valid for the chapter that was opened when
 * the reader mounted. Every subsequent in-reader chapter transition (next,
 * previous, chapter list, shortcuts, auto-advance, TTS) is a fresh start at
 * the top. Keeping this decision pure makes it explicit and testable.
 */

export interface ChapterScrollContext {
  /** Chapter whose content is actually rendered, or null while loading. */
  loadedChapterId: number | null;
  /** Chapter whose scroll position has already been applied. */
  restoredChapterId: number | null;
  /** True once a chapter in this reader mount has been positioned. */
  hasRestoredChapter: boolean;
  /** Progress persisted for the chapter in the database. */
  savedProgress: number;
  /** Progress currently held in the reader (may belong to the previous chapter). */
  currentProgress: number;
}

export function clampReadingProgress(value: number): number {
  if (!Number.isFinite(value)) return 0;
  return Math.min(1, Math.max(0, value));
}

/**
 * Returns the ratio to scroll to, or null when the effect should wait because
 * the requested chapter is not the content that is currently rendered.
 */
export function resolveChapterScrollRatio(
  chapterId: number,
  context: ChapterScrollContext
): number | null {
  if (!Number.isFinite(chapterId) || context.loadedChapterId !== chapterId) return null;

  // Layout changes (font size, mode, theme, viewport) keep the current spot in
  // the chapter that is already on screen.
  if (context.restoredChapterId === chapterId) {
    return clampReadingProgress(context.currentProgress);
  }

  // Only the chapter opened with this reader mount may resume saved progress.
  if (!context.hasRestoredChapter) {
    return clampReadingProgress(context.savedProgress);
  }

  // Chapter navigation always starts a new chapter at the very top / first page.
  return 0;
}
