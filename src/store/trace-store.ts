import { create } from 'zustand';
import type { ServerMessageType } from '@/types/protocol';
import type { TraceEvent } from '@/types/store';

const TOKEN_BATCH_GAP_MS = 250;

interface TraceStore {
  events: TraceEvent[];
  filter: ServerMessageType | null;
  search: string;
  selectedId: string | null;
  addEvent: (event: TraceEvent) => void;
  setFilter: (type: ServerMessageType | null) => void;
  setSearch: (q: string) => void;
  setSelectedId: (id: string | null) => void;
  reset: () => void;
}

export const useTraceStore = create<TraceStore>((set) => ({
  events: [],
  filter: null,
  search: '',
  selectedId: null,

  addEvent: (event) =>
    set((state) => {
      // Batch consecutive TOKEN events for the same stream into a single
      // expandable row instead of growing the list by one per token.
      if (event.type === 'TOKEN' && event.streamId) {
        const last = state.events[state.events.length - 1];
        if (
          last &&
          last.type === 'TOKEN' &&
          last.streamId === event.streamId &&
          last.tokenBatch &&
          event.timestamp - last.timestamp <= TOKEN_BATCH_GAP_MS
        ) {
          const updated: TraceEvent = {
            ...last,
            timestamp: event.timestamp,
            tokenBatch: {
              count: last.tokenBatch.count + 1,
              duration: event.timestamp - (last.timestamp - last.tokenBatch.duration),
              text: last.tokenBatch.text + (typeof event.tokenBatch?.text === 'string' ? event.tokenBatch.text : ''),
            },
          };
          const events = state.events.slice(0, -1);
          events.push(updated);
          return { events };
        }
      }

      return { events: [...state.events, event] };
    }),

  setFilter: (type) => set({ filter: type }),
  setSearch: (q) => set({ search: q }),
  setSelectedId: (id) => set({ selectedId: id }),
  reset: () => set({ events: [], selectedId: null }),
}));
