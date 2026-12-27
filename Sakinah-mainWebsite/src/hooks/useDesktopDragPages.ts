"use client";

import { useRef, type MouseEvent, type PointerEvent, type RefObject } from "react";

const MOVE_PX = 4;
/** A short flick should advance even when the drag never crossed half a page. */
const FLICK_PX_PER_MS = 0.11;

/**
 * Desktop mouse drag for a paged horizontal track.
 * Touch stays on native scrolling. Page bars remain the non-drag control.
 */
export function useDesktopDragPages(
  scrollerRef: RefObject<HTMLDivElement | null>,
  pageCount: number,
  scrollToPage: (next: number) => void,
) {
  const dragRef = useRef<{
    pointerId: number;
    startX: number;
    startScroll: number;
    startTime: number;
    moved: boolean;
  } | null>(null);
  const suppressClickRef = useRef(false);

  const onPointerDown = (e: PointerEvent<HTMLDivElement>) => {
    if (e.pointerType === "touch" || e.button !== 0) return;
    const el = scrollerRef.current;
    if (!el) return;
    dragRef.current = {
      pointerId: e.pointerId,
      startX: e.clientX,
      startScroll: el.scrollLeft,
      startTime: performance.now(),
      moved: false,
    };
    // Snap fights a 1:1 drag, so hold it until release.
    el.style.scrollSnapType = "none";
    el.setPointerCapture(e.pointerId);
  };

  const onPointerMove = (e: PointerEvent<HTMLDivElement>) => {
    const drag = dragRef.current;
    const el = scrollerRef.current;
    if (!drag || drag.pointerId !== e.pointerId || !el) return;
    const dx = e.clientX - drag.startX;
    if (Math.abs(dx) > MOVE_PX) drag.moved = true;
    if (!drag.moved) return;
    // RTL scrollers use the opposite scrollLeft sign in modern browsers.
    const rtl = getComputedStyle(el).direction === "rtl";
    el.scrollLeft = drag.startScroll + (rtl ? dx : -dx);
  };

  const endDrag = (e: PointerEvent<HTMLDivElement>) => {
    const drag = dragRef.current;
    const el = scrollerRef.current;
    if (!drag || drag.pointerId !== e.pointerId || !el) return;
    el.style.scrollSnapType = "";
    if (drag.moved) {
      suppressClickRef.current = true;
      const pageWidth = el.clientWidth || 1;
      const elapsed = Math.max(1, performance.now() - drag.startTime);
      const distance = e.clientX - drag.startX;
      const speed = Math.abs(distance) / elapsed;
      const startPage = Math.round(Math.abs(drag.startScroll) / pageWidth);
      let next = Math.round(Math.abs(el.scrollLeft) / pageWidth);
      if (speed > FLICK_PX_PER_MS && next === startPage) {
        const rtl = getComputedStyle(el).direction === "rtl";
        const forward = rtl ? distance > 0 : distance < 0;
        next = startPage + (forward ? 1 : -1);
      }
      scrollToPage(Math.max(0, Math.min(pageCount - 1, next)));
      window.setTimeout(() => {
        suppressClickRef.current = false;
      }, 0);
    }
    dragRef.current = null;
    try {
      el.releasePointerCapture(e.pointerId);
    } catch {
      /* already released */
    }
  };

  const onClickCapture = (e: MouseEvent<HTMLDivElement>) => {
    if (!suppressClickRef.current) return;
    e.preventDefault();
    e.stopPropagation();
  };

  return {
    onPointerDown,
    onPointerMove,
    onPointerUp: endDrag,
    onPointerCancel: endDrag,
    onClickCapture,
  };
}
