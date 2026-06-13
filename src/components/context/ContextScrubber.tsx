'use client';

import { useContextStore } from '@/store/context-store';

export function ContextScrubber({ contextId }: { contextId: string }) {
  const total = useContextStore((s) => s.snapshots[contextId]?.length ?? 0);
  const index = useContextStore((s) => s.currentIndex[contextId] ?? 0);
  const stepTo = useContextStore((s) => s.stepTo);

  if (total <= 1) return null;

  return (
    <div className="flex items-center justify-center gap-3 border-t border-slate-800 py-1 text-xs text-slate-400">
      <button
        type="button"
        onClick={() => stepTo(contextId, index - 1)}
        disabled={index <= 0}
        className="rounded px-2 py-0.5 hover:bg-white/10 disabled:opacity-30"
      >
        ◂
      </button>
      <span>
        step {index + 1} of {total}
      </span>
      <button
        type="button"
        onClick={() => stepTo(contextId, index + 1)}
        disabled={index >= total - 1}
        className="rounded px-2 py-0.5 hover:bg-white/10 disabled:opacity-30"
      >
        ▸
      </button>
    </div>
  );
}
