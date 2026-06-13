'use client';

import { useVirtualizer } from '@tanstack/react-virtual';
import { useEffect, useRef, useState } from 'react';
import { useTokenStream } from '@/hooks/useTokenStream';
import { StreamRenderer } from './StreamRenderer';

const BOTTOM_THRESHOLD_PX = 64;

export function MessageList() {
  const messages = useTokenStream();
  const parentRef = useRef<HTMLDivElement>(null);
  const [pinnedToBottom, setPinnedToBottom] = useState(true);

  const virtualizer = useVirtualizer({
    count: messages.length,
    getScrollElement: () => parentRef.current,
    estimateSize: () => 120,
    overscan: 5,
  });

  // Auto-scroll to bottom on new content, unless the user has scrolled up.
  useEffect(() => {
    if (!pinnedToBottom || messages.length === 0) return;
    virtualizer.scrollToIndex(messages.length - 1, { align: 'end' });
  }, [messages, pinnedToBottom, virtualizer]);

  function handleScroll() {
    const el = parentRef.current;
    if (!el) return;
    const distanceFromBottom = el.scrollHeight - el.scrollTop - el.clientHeight;
    setPinnedToBottom(distanceFromBottom < BOTTOM_THRESHOLD_PX);
  }

  if (messages.length === 0) {
    return (
      <div className="flex h-full items-center justify-center text-sm text-slate-500">
        Send a message to start the conversation.
      </div>
    );
  }

  return (
    <div ref={parentRef} onScroll={handleScroll} className="h-full overflow-y-auto px-4 py-2">
      <div style={{ height: virtualizer.getTotalSize(), position: 'relative', width: '100%' }}>
        {virtualizer.getVirtualItems().map((item) => {
          const message = messages[item.index]!;
          return (
            <div
              key={message.id}
              data-index={item.index}
              ref={virtualizer.measureElement}
              style={{
                position: 'absolute',
                top: 0,
                left: 0,
                width: '100%',
                transform: `translateY(${item.start}px)`,
              }}
              className="pb-3"
            >
              <StreamRenderer message={message} />
            </div>
          );
        })}
      </div>
    </div>
  );
}
