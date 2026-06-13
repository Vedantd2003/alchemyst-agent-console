'use client';

import { useMemo } from 'react';
import { useTraceStore } from '@/store/trace-store';
import type { TraceEvent } from '@/types/store';

/** Subscribe to trace events with the current filter + search applied. */
export function useTraceFilter(): TraceEvent[] {
  const events = useTraceStore((s) => s.events);
  const filter = useTraceStore((s) => s.filter);
  const search = useTraceStore((s) => s.search);

  return useMemo(() => {
    const query = search.trim().toLowerCase();
    return events.filter((event) => {
      if (filter && event.type !== filter) return false;
      if (!query) return true;

      const haystack = [
        event.type,
        event.streamId ?? '',
        event.callId ?? '',
        event.tokenBatch?.text ?? '',
        JSON.stringify(event.payload),
      ]
        .join(' ')
        .toLowerCase();

      return haystack.includes(query);
    });
  }, [events, filter, search]);
}
