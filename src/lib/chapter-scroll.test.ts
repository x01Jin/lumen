import assert from 'node:assert/strict';
import test from 'node:test';
import { clampReadingProgress, resolveChapterScrollRatio } from './chapter-scroll';

const base = {
  loadedChapterId: 1,
  restoredChapterId: null,
  hasRestoredChapter: false,
  savedProgress: 0.4,
  currentProgress: 0,
};

test('the first chapter opened by the reader resumes its saved progress', () => {
  assert.equal(resolveChapterScrollRatio(1, base), 0.4);
});

test('a chapter transition starts at the top even at the previous chapter bottom', () => {
  const ratio = resolveChapterScrollRatio(2, {
    ...base,
    loadedChapterId: 2,
    restoredChapterId: 1,
    hasRestoredChapter: true,
    savedProgress: 1,
    currentProgress: 1,
  });
  assert.equal(ratio, 0);
});

test('a chapter transition also starts at the top when the next chapter was read before', () => {
  const ratio = resolveChapterScrollRatio(2, {
    ...base,
    loadedChapterId: 2,
    restoredChapterId: 1,
    hasRestoredChapter: true,
    savedProgress: 0.92,
    currentProgress: 1,
  });
  assert.equal(ratio, 0);
});

test('restoration waits until the requested chapter is the rendered content', () => {
  assert.equal(
    resolveChapterScrollRatio(2, {
      ...base,
      loadedChapterId: 1,
      currentProgress: 1,
    }),
    null
  );
  assert.equal(resolveChapterScrollRatio(2, { ...base, loadedChapterId: null }), null);
});

test('layout changes keep the current ratio inside the same chapter', () => {
  const ratio = resolveChapterScrollRatio(1, {
    ...base,
    loadedChapterId: 1,
    restoredChapterId: 1,
    hasRestoredChapter: true,
    savedProgress: 0.1,
    currentProgress: 0.63,
  });
  assert.equal(ratio, 0.63);
});

test('progress values are clamped to a valid ratio', () => {
  assert.equal(
    resolveChapterScrollRatio(1, { ...base, savedProgress: 4 }),
    1
  );
  assert.equal(
    resolveChapterScrollRatio(1, { ...base, loadedChapterId: 1, restoredChapterId: 1, currentProgress: -2 }),
    0
  );
  assert.equal(clampReadingProgress(Number.NaN), 0);
});
