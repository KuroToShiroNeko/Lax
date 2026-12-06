import React, { useCallback, useEffect, useRef, useState } from 'react';

interface WindowedListProps<T> {
  items: T[];
  renderItem: (item: T, index: number) => React.ReactNode;
  keyExtractor: (item: T, index: number) => string;
  initialCount?: number;
  batchSize?: number;
  estimatedItemHeight?: number;
  overscan?: number;
  className?: string;
}

function findScrollParent(el: HTMLElement | null): HTMLElement | null {
  let cur = el?.parentElement ?? null;
  while (cur) {
    const style = window.getComputedStyle(cur);
    if (/(auto|scroll|overlay)/.test(style.overflowY)) {
      return cur;
    }
    cur = cur.parentElement;
  }
  return null;
}

/**
 * Scroll-container-aware viewport virtualizer for 10,000+ item lists with
 * deterministic incremental fallback in non-layout environments (e.g. JSDOM).
 */
export function WindowedList<T>({
  items,
  renderItem,
  keyExtractor,
  initialCount = 40,
  batchSize = 40,
  estimatedItemHeight = 96,
  overscan = 6,
  className = '',
}: WindowedListProps<T>) {
  const containerRef = useRef<HTMLDivElement | null>(null);
  const sentinelRef = useRef<HTMLDivElement | null>(null);
  const [extraCount, setExtraCount] = useState(0);
  const [windowRange, setWindowRange] = useState<{
    virtualized: boolean;
    start: number;
    end: number;
    avgHeight: number;
  }>(() => ({
    virtualized: false,
    start: 0,
    end: initialCount,
    avgHeight: estimatedItemHeight,
  }));

  const fallbackLimit = Math.min(items.length, initialCount + extraCount);

  const recomputeWindow = useCallback(() => {
    const container = containerRef.current;
    if (!container || typeof window === 'undefined') return;
    const scrollParent = findScrollParent(container);
    const viewportHeight = scrollParent?.clientHeight ?? 0;
    if (!scrollParent || viewportHeight <= 0 || items.length <= initialCount) {
      setWindowRange((prev) =>
        prev.virtualized
          ? { ...prev, virtualized: false, start: 0, end: fallbackLimit }
          : prev,
      );
      return;
    }

    const parentRect = scrollParent.getBoundingClientRect();
    const containerRect = container.getBoundingClientRect();
    const offsetInsideViewport = containerRect.top - parentRect.top;
    const visibleStartPx = Math.max(0, -offsetInsideViewport);
    const visibleEndPx = Math.max(0, visibleStartPx + viewportHeight);

    const measuredChildren = container.querySelectorAll<HTMLElement>(
      '[data-windowed-row="true"]',
    );
    let avgHeight = windowRange.avgHeight;
    if (measuredChildren.length >= 4) {
      let sum = 0;
      let counted = 0;
      for (const child of measuredChildren) {
        if (child.offsetHeight > 0) {
          sum += child.offsetHeight;
          counted += 1;
        }
      }
      if (counted >= 4) {
        avgHeight = Math.max(36, Math.round(sum / counted));
      }
    }

    const start = Math.max(0, Math.floor(visibleStartPx / avgHeight) - overscan);
    const end = Math.min(
      items.length,
      Math.ceil(visibleEndPx / avgHeight) + overscan + 1,
    );

    setWindowRange((prev) => {
      if (
        prev.virtualized &&
        prev.start === start &&
        prev.end === end &&
        prev.avgHeight === avgHeight
      ) {
        return prev;
      }
      return { virtualized: true, start, end, avgHeight };
    });
  }, [items.length, initialCount, fallbackLimit, overscan, windowRange.avgHeight]);

  useEffect(() => {
    const container = containerRef.current;
    if (!container || typeof window === 'undefined') return;
    const scrollParent = findScrollParent(container);
    recomputeWindow();
    if (!scrollParent || scrollParent.clientHeight <= 0) return;

    let rafId = 0;
    const scheduleUpdate = () => {
      if (rafId) return;
      rafId = window.requestAnimationFrame(() => {
        rafId = 0;
        recomputeWindow();
      });
    };

    scrollParent.addEventListener('scroll', scheduleUpdate, { passive: true });
    let resizeObs: ResizeObserver | null = null;
    if (typeof ResizeObserver !== 'undefined') {
      resizeObs = new ResizeObserver(scheduleUpdate);
      resizeObs.observe(scrollParent);
    }

    return () => {
      if (rafId) window.cancelAnimationFrame(rafId);
      scrollParent.removeEventListener('scroll', scheduleUpdate);
      resizeObs?.disconnect();
    };
  }, [recomputeWindow]);

  useEffect(() => {
    if (windowRange.virtualized) return;
    const el = sentinelRef.current;
    if (!el || typeof IntersectionObserver === 'undefined') return;
    if (fallbackLimit >= items.length) return;

    const observer = new IntersectionObserver(
      (entries) => {
        if (entries.some((e) => e.isIntersecting)) {
          setExtraCount((c) =>
            Math.min(Math.max(0, items.length - initialCount), c + batchSize),
          );
        }
      },
      { rootMargin: '180px' },
    );
    observer.observe(el);
    return () => observer.disconnect();
  }, [
    windowRange.virtualized,
    fallbackLimit,
    items.length,
    initialCount,
    batchSize,
  ]);

  if (windowRange.virtualized) {
    const start = Math.min(windowRange.start, items.length);
    const end = Math.min(Math.max(start, windowRange.end), items.length);
    const paddingTop = start * windowRange.avgHeight;
    const paddingBottom = Math.max(
      0,
      (items.length - end) * windowRange.avgHeight,
    );
    const slice = items.slice(start, end);

    return (
      <div
        ref={containerRef}
        className={className}
        style={{ paddingTop, paddingBottom }}
      >
        {slice.map((item, localIdx) => {
          const globalIdx = start + localIdx;
          return (
            <div
              key={keyExtractor(item, globalIdx)}
              data-windowed-row="true"
            >
              {renderItem(item, globalIdx)}
            </div>
          );
        })}
      </div>
    );
  }

  const slice = items.slice(0, fallbackLimit);
  const remaining = items.length - slice.length;

  return (
    <div ref={containerRef} className={className}>
      {slice.map((item, idx) => (
        <div key={keyExtractor(item, idx)} data-windowed-row="true">
          {renderItem(item, idx)}
        </div>
      ))}
      {remaining > 0 && (
        <div ref={sentinelRef} className="py-3 text-center">
          <button
            type="button"
            onClick={() =>
              setExtraCount((c) =>
                Math.min(
                  Math.max(0, items.length - initialCount),
                  c + batchSize,
                ),
              )
            }
            className="px-4 py-1.5 glass-pill rounded-full text-[11px] text-zinc-400 hover:text-white"
          >
            Load more ({remaining} remaining)
          </button>
        </div>
      )}
    </div>
  );
}
