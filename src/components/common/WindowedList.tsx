import React, { useEffect, useRef, useState } from 'react';

interface WindowedListProps<T> {
  items: T[];
  renderItem: (item: T, index: number) => React.ReactNode;
  keyExtractor: (item: T, index: number) => string;
  initialCount?: number;
  batchSize?: number;
  className?: string;
}

export function WindowedList<T>({
  items,
  renderItem,
  keyExtractor,
  initialCount = 40,
  batchSize = 40,
  className = '',
}: WindowedListProps<T>) {
  const [visibleCount, setVisibleCount] = useState(initialCount);
  const sentinelRef = useRef<HTMLDivElement | null>(null);

  useEffect(() => {
    setVisibleCount(initialCount);
  }, [items.length, initialCount]);

  useEffect(() => {
    const el = sentinelRef.current;
    if (!el || typeof IntersectionObserver === 'undefined') return;
    if (visibleCount >= items.length) return;

    const observer = new IntersectionObserver(
      (entries) => {
        if (entries.some((e) => e.isIntersecting)) {
          setVisibleCount((c) => Math.min(items.length, c + batchSize));
        }
      },
      { rootMargin: '180px' },
    );
    observer.observe(el);
    return () => observer.disconnect();
  }, [visibleCount, items.length, batchSize]);

  const slice = items.slice(0, visibleCount);
  const remaining = items.length - slice.length;

  return (
    <div className={className}>
      {slice.map((item, idx) => (
        <React.Fragment key={keyExtractor(item, idx)}>
          {renderItem(item, idx)}
        </React.Fragment>
      ))}
      {remaining > 0 && (
        <div ref={sentinelRef} className="py-3 text-center">
          <button
            type="button"
            onClick={() =>
              setVisibleCount((c) => Math.min(items.length, c + batchSize))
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
