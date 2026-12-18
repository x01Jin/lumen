export interface ScrollMetrics {
  viewport: number;
  content: number;
  offset: number;
}

export interface ThumbGeometry {
  length: number;
  offset: number;
  maxTravel: number;
}

/** Floating scrollbar thumb geometry. Thumbs stay inside the viewport and never reserve layout width. */
export function getThumbGeometry(
  { viewport, content, offset }: ScrollMetrics,
  minimumLength = 28
): ThumbGeometry | null {
  if (!Number.isFinite(viewport) || viewport <= 0 || content <= viewport + 1) return null;
  const length = Math.min(viewport, Math.max(minimumLength, (viewport * viewport) / content));
  const maxTravel = Math.max(0, viewport - length);
  const maxScroll = Math.max(1, content - viewport);
  const clampedOffset = Math.min(maxScroll, Math.max(0, offset));
  return {
    length,
    offset: (clampedOffset / maxScroll) * maxTravel,
    maxTravel,
  };
}

export function scrollFromThumbTravel(
  { content, viewport, maxTravel }: Pick<ScrollMetrics, 'content' | 'viewport'> & { maxTravel: number },
  thumbOffset: number
): number {
  if (maxTravel <= 0) return 0;
  const clampedTravel = Math.min(maxTravel, Math.max(0, thumbOffset));
  return (clampedTravel / maxTravel) * Math.max(0, content - viewport);
}
