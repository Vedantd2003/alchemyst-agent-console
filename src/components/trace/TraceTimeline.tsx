'use client';

import { useVirtualizer } from '@tanstack/react-virtual';
import { useEffect, useRef, useState } from 'react';
import { useTraceFilter } from '@/hooks/useTraceFilter';
import { TraceFilter } from './TraceFilter';
import { TraceRow } from './TraceRow';

const ROW_HEIGHT = 28;
const BOTTOM_THRESHOLD_PX = 64;

export function TraceTimeline() {
  const events = useTraceFilter();
  const parentRef = useRef<HTMLDivElement>(null);
  const [pinnedToBottom, setPinnedToBottom] = useState(true);

  const virtualizer = useVirtualizer({
    count: events.length,
    getScrollElement: () => parentRef.current,
    estimateSize: () => ROW_HEIGHT,
    overscan: 10,
  });

  useEffect(() => {
    if (!pinnedToBottom || events.length === 0) return;
    virtualizer.scrollToIndex(events.length - 1, { align: 'end' });
  }, [events.length, pinnedToBottom, virtualizer]);

  function handleScroll() {
    const el = parentRef.current;
    if (!el) return;
    const distanceFromBottom = el.scrollHeight - el.scrollTop - el.clientHeight;
    setPinnedToBottom(distanceFromBottom < BOTTOM_THRESHOLD_PX);
  }

  const baseTimestamp = events[0]?.timestamp ?? Date.now();

  return (
    <div className="flex h-full flex-col">
      <div className="flex items-center justify-between px-2 py-1 text-xs font-semibold text-slate-400">
        <span>Trace Timeline</span>
        <span className="text-slate-500">{events.length} events</span>
      </div>
      <TraceFilter />
      <div ref={parentRef} onScroll={handleScroll} className="flex-1 overflow-y-auto">
        <div style={{ height: virtualizer.getTotalSize(), position: 'relative', width: '100%' }}>
          {virtualizer.getVirtualItems().map((item) => {
            const event = events[item.index]!;
            return (
              <div
                key={event.id}
                style={{
                  position: 'absolute',
                  top: 0,
                  left: 0,
                  width: '100%',
                  height: ROW_HEIGHT,
                  transform: `translateY(${item.start}px)`,
                }}
              >
                <TraceRow event={event} baseTimestamp={baseTimestamp} />
              </div>
            );
          })}
        </div>
      </div>
    </div>
  );
}
