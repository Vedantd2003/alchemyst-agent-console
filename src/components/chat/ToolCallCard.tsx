'use client';

import { useEffect, useState } from 'react';
import { useTraceStore } from '@/store/trace-store';
import type { ToolCall } from '@/types/store';
import { JsonView } from './JsonView';

const STATUS_LABEL: Record<ToolCall['status'], string> = {
  pending: 'Calling tool…',
  ack_sent: 'Waiting for result…',
  complete: 'Done',
};

export function ToolCallCard({ toolCall }: { toolCall: ToolCall }) {
  const setSelectedId = useTraceStore((s) => s.setSelectedId);
  const [aiSummary, setAiSummary] = useState<string | null>(null);

  useEffect(() => {
    if (toolCall.status !== 'complete' || !toolCall.result) return;
    let cancelled = false;

    fetch('/api/ai/summarize-tool', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ toolName: toolCall.toolName, args: toolCall.args, result: toolCall.result }),
    })
      .then((res) => res.json())
      .then((data: { enabled: boolean; summary: string | null }) => {
        if (!cancelled && data.enabled && data.summary) setAiSummary(data.summary);
      })
      .catch(() => {});

    return () => {
      cancelled = true;
    };
  }, [toolCall.status, toolCall.result, toolCall.toolName, toolCall.args]);

  return (
    <div
      role="button"
      tabIndex={0}
      onClick={() => setSelectedId(`${toolCall.seqCallId}`)}
      className="my-2 cursor-pointer rounded-lg border border-amber-700/40 bg-amber-950/30 p-3 text-sm transition-colors hover:border-amber-500/60"
    >
      <div className="flex items-center gap-2">
        {toolCall.status !== 'complete' && (
          <span
            className="inline-block h-3 w-3 animate-spin rounded-full border-2 border-amber-400 border-t-transparent"
            aria-hidden
          />
        )}
        {toolCall.status === 'complete' && <span className="text-emerald-400">✓</span>}
        <span className="font-semibold text-amber-300">{toolCall.toolName}</span>
        <span className="text-xs text-amber-200/60">{STATUS_LABEL[toolCall.status]}</span>
      </div>

      <div className="mt-2 rounded bg-black/30 p-2">
        <div className="mb-1 text-[10px] uppercase tracking-wide text-slate-500">args</div>
        <JsonView data={toolCall.args} />
      </div>

      {/* Pre-reserve space for the result so it never causes a layout shift. */}
      <div className="mt-2 min-h-[2.5rem] rounded bg-black/30 p-2">
        <div className="mb-1 text-[10px] uppercase tracking-wide text-slate-500">result</div>
        {toolCall.result ? (
          <JsonView data={toolCall.result} />
        ) : (
          <div className="text-xs italic text-slate-500">pending…</div>
        )}
      </div>

      {aiSummary && <div className="mt-2 text-xs italic text-sky-300">✨ {aiSummary}</div>}
    </div>
  );
}
