import { create } from 'zustand';
import { computeDiff } from '@/lib/diff/json-diff';
import type { ContextSnapshot } from '@/types/store';

interface ContextStore {
  snapshots: Record<string, ContextSnapshot[]>;
  currentIndex: Record<string, number>;
  addSnapshot: (snapshot: Omit<ContextSnapshot, 'diff'>) => void;
  stepTo: (contextId: string, index: number) => void;
  reset: () => void;
}

export const useContextStore = create<ContextStore>((set) => ({
  snapshots: {},
  currentIndex: {},

  addSnapshot: (snapshot) =>
    set((state) => {
      const existing = state.snapshots[snapshot.contextId] ?? [];
      const prev = existing[existing.length - 1];
      const diff = prev ? computeDiff(prev.data, snapshot.data) : undefined;
      const next = [...existing, { ...snapshot, diff }];

      return {
        snapshots: { ...state.snapshots, [snapshot.contextId]: next },
        currentIndex: { ...state.currentIndex, [snapshot.contextId]: next.length - 1 },
      };
    }),

  stepTo: (contextId, index) =>
    set((state) => {
      const list = state.snapshots[contextId];
      if (!list) return state;
      const clamped = Math.max(0, Math.min(index, list.length - 1));
      return { currentIndex: { ...state.currentIndex, [contextId]: clamped } };
    }),

  reset: () => set({ snapshots: {}, currentIndex: {} }),
}));
