import { useEffect, useRef, useState, type PointerEvent as ReactPointerEvent } from 'react';
import { createPortal } from 'react-dom';
import {
  getThumbGeometry,
  scrollFromThumbTravel,
  type ScrollMetrics,
} from '../lib/overlay-scrollbar';

interface OverlayThumb {
  key: string;
  target: HTMLElement;
  documentScroll: boolean;
  axis: 'x' | 'y';
  cross: number;
  trackStart: number;
  trackLength: number;
  thumbLength: number;
  thumbOffset: number;
  metrics: ScrollMetrics;
  maxTravel: number;
}

const THICKNESS = 6;
const GAP = 2;
const overlayIds = new WeakMap<Element, number>();
let nextOverlayId = 1;

function collectThumbs(): OverlayThumb[] {
  const thumbs: OverlayThumb[] = [];
  const root = document.documentElement;
  const scrollTargets: Array<{ element: HTMLElement; documentScroll: boolean }> = [];

  if (document.scrollingElement) {
    scrollTargets.push({ element: document.scrollingElement as HTMLElement, documentScroll: true });
  }
  for (const element of document.querySelectorAll<HTMLElement>('body *')) {
    if (element.closest('#lumen-overlay-scrollbars')) continue;
    const style = getComputedStyle(element);
    if (!['auto', 'scroll', 'overlay'].includes(style.overflowY) && !['auto', 'scroll', 'overlay'].includes(style.overflowX)) {
      continue;
    }
    scrollTargets.push({ element, documentScroll: false });
  }

  for (const { element, documentScroll } of scrollTargets) {
    const rect = documentScroll ? null : element.getBoundingClientRect();
    if (rect && (rect.width <= 0 || rect.height <= 0 || rect.bottom <= 0 || rect.top >= innerHeight || rect.right <= 0 || rect.left >= innerWidth)) {
      continue;
    }
    if (!overlayIds.has(element)) overlayIds.set(element, nextOverlayId++);
    const id = overlayIds.get(element);
    const viewportWidth = documentScroll ? root.clientWidth : element.clientWidth;
    const viewportHeight = documentScroll ? window.innerHeight : element.clientHeight;
    const contentWidth = documentScroll ? root.scrollWidth : element.scrollWidth;
    const contentHeight = documentScroll ? root.scrollHeight : element.scrollHeight;
    const left = documentScroll ? 0 : rect!.left + element.clientLeft;
    const top = documentScroll ? 0 : rect!.top + element.clientTop;

    const vertical: ScrollMetrics = {
      viewport: viewportHeight,
      content: contentHeight,
      offset: documentScroll ? window.scrollY : element.scrollTop,
    };
    const verticalThumb = getThumbGeometry(vertical);
    if (verticalThumb) {
      const trackStart = top;
      const cross = left + viewportWidth - THICKNESS - GAP;
      const visibleStart = Math.max(trackStart, 0);
      const visibleEnd = Math.min(trackStart + viewportHeight, innerHeight);
      const thumbStart = trackStart + verticalThumb.offset;
      if (visibleEnd > visibleStart && thumbStart + verticalThumb.length > visibleStart && thumbStart < visibleEnd) {
        thumbs.push({
          key: `v-${id}`,
          target: element,
          documentScroll,
          axis: 'y',
          cross,
          trackStart,
          trackLength: viewportHeight,
          thumbLength: verticalThumb.length,
          thumbOffset: verticalThumb.offset,
          metrics: vertical,
          maxTravel: verticalThumb.maxTravel,
        });
      }
    }

    const style = documentScroll ? null : getComputedStyle(element);
    const horizontalAllowed = documentScroll || ['auto', 'scroll', 'overlay'].includes(style!.overflowX);
    const horizontal: ScrollMetrics = {
      viewport: viewportWidth,
      content: contentWidth,
      offset: documentScroll ? window.scrollX : element.scrollLeft,
    };
    const horizontalThumb = horizontalAllowed ? getThumbGeometry(horizontal, 32) : null;
    if (horizontalThumb) {
      const thumbStart = left + horizontalThumb.offset;
      if (thumbStart + horizontalThumb.length > 0 && thumbStart < innerWidth && top + viewportHeight > 0 && top < innerHeight) {
        thumbs.push({
          key: `h-${id}`,
          target: element,
          documentScroll,
          axis: 'x',
          cross: top + viewportHeight - THICKNESS - GAP,
          trackStart: left,
          trackLength: viewportWidth,
          thumbLength: horizontalThumb.length,
          thumbOffset: horizontalThumb.offset,
          metrics: horizontal,
          maxTravel: horizontalThumb.maxTravel,
        });
      }
    }
  }
  return thumbs;
}

/** Hides native scrollbar gutters and paints fixed, draggable thumbs over scrollable UI. */
export function OverlayScrollbars() {
  const [thumbs, setThumbs] = useState<OverlayThumb[]>([]);
  const signatureRef = useRef('');

  useEffect(() => {
    let frame: number | null = null;
    const refresh = () => {
      const next = collectThumbs();
      const signature = next
        .map((thumb) => [
          thumb.key,
          thumb.cross.toFixed(1),
          thumb.trackStart.toFixed(1),
          thumb.trackLength.toFixed(1),
          thumb.thumbLength.toFixed(1),
          thumb.thumbOffset.toFixed(1),
          thumb.metrics.offset.toFixed(1),
        ].join(':'))
        .join('|');
      if (signature !== signatureRef.current) {
        signatureRef.current = signature;
        setThumbs(next);
      }
    };
    const schedule = () => {
      if (frame !== null) return;
      frame = requestAnimationFrame(() => {
        frame = null;
        refresh();
      });
    };

    refresh();
    window.addEventListener('scroll', schedule, true);
    window.addEventListener('resize', schedule);
    const resizeObserver = new ResizeObserver(schedule);
    resizeObserver.observe(document.documentElement);
    resizeObserver.observe(document.body);
    const mutationObserver = new MutationObserver((mutations) => {
      if (mutations.some((mutation) => !(mutation.target instanceof Element && mutation.target.closest('#lumen-overlay-scrollbars')))) {
        schedule();
      }
    });
    mutationObserver.observe(document.body, {
      subtree: true,
      childList: true,
      attributes: true,
      attributeFilter: ['class', 'style', 'hidden', 'aria-selected'],
    });
    return () => {
      if (frame !== null) cancelAnimationFrame(frame);
      window.removeEventListener('scroll', schedule, true);
      window.removeEventListener('resize', schedule);
      resizeObserver.disconnect();
      mutationObserver.disconnect();
    };
  }, []);

  const startDrag = (event: ReactPointerEvent<HTMLDivElement>, thumb: OverlayThumb) => {
    if (event.button !== 0) return;
    event.preventDefault();
    event.stopPropagation();
    const startPointer = thumb.axis === 'y' ? event.clientY : event.clientX;
    const startTravel = thumb.thumbOffset;
    const move = (moveEvent: PointerEvent) => {
      const pointer = thumb.axis === 'y' ? moveEvent.clientY : moveEvent.clientX;
      const travel = startTravel + pointer - startPointer;
      const scroll = scrollFromThumbTravel({ ...thumb.metrics, maxTravel: thumb.maxTravel }, travel);
      if (thumb.documentScroll) {
        if (thumb.axis === 'y') window.scrollTo({ top: scroll, behavior: 'instant' });
        else window.scrollTo({ left: scroll, behavior: 'instant' });
      } else if (thumb.axis === 'y') {
        thumb.target.scrollTop = scroll;
      } else {
        thumb.target.scrollLeft = scroll;
      }
    };
    const stop = () => {
      window.removeEventListener('pointermove', move);
      window.removeEventListener('pointerup', stop);
      window.removeEventListener('pointercancel', stop);
    };
    window.addEventListener('pointermove', move);
    window.addEventListener('pointerup', stop);
    window.addEventListener('pointercancel', stop);
  };

  if (typeof document === 'undefined') return null;
  return createPortal(
    <div id="lumen-overlay-scrollbars" aria-hidden="true" style={{ position: 'fixed', inset: 0, zIndex: 70, pointerEvents: 'none' }}>
      {thumbs.map((thumb) => {
        const isVertical = thumb.axis === 'y';
        return (
          <div
            key={thumb.key}
            data-lumen-scroll-thumb={thumb.axis}
            onPointerDown={(event) => startDrag(event, thumb)}
            style={{
              position: 'fixed',
              left: isVertical ? thumb.cross : thumb.trackStart + thumb.thumbOffset,
              top: isVertical ? thumb.trackStart + thumb.thumbOffset : thumb.cross,
              width: isVertical ? THICKNESS : thumb.thumbLength,
              height: isVertical ? thumb.thumbLength : THICKNESS,
              pointerEvents: 'auto',
              touchAction: 'none',
              cursor: isVertical ? 'grab' : 'ew-resize',
            }}
            className="rounded-full bg-slate-500/35 shadow-sm transition-colors hover:bg-slate-600/60 active:cursor-grabbing active:bg-slate-600/70 dark:bg-slate-300/30 dark:hover:bg-slate-200/55 dark:active:bg-slate-200/65"
          />
        );
      })}
    </div>,
    document.body
  );
}
