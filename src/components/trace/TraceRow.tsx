'use client';

import { memo, useState } from 'react';
import { useTraceStore } from '@/store/trace-store';
import type { ServerMessageType } from '@/types/protocol';
import type { TraceEvent } from '@/types/store';

const TYPE_COLOR: Record<ServerMessageType, string> = {
  TOKEN: 'text-slate-400 border-slate-700',
  TOOL_CALL: 'text-amber-400 border-amber-700/50',
  TOOL_RESULT: 'text-emerald-400 border-emerald-700/50',
  CONTEXT_SNAPSHOT: 'text-sky-400 border-sky-700/50',
  PING: 'text-slate-500 border-slate-700',
  STREAM_END: 'text-purple-400 border-purple-700/50',
  ERROR: 'text-red-400 border-red-700/50',
};

function preview(event: TraceEvent): string {
  if (event.type === 'TOKEN' && event.tokenBatch) {
    return `Streamed ${event.tokenBatch.count} token${event.tokenBatch.count === 1 ? '' : 's'} (${(event.tokenBatch.duration / 1000).toFixed(1)}s)`;
  }
  if (event.type === 'TOOL_CALL') {
    const payload = event.payload as { tool_name?: string };
    return `tool: ${payload.tool_name ?? event.callId ?? ''}`;
  }
  if (event.type === 'ERROR') {
    const payload = event.payload as { code?: string; message?: string };
    return `${payload.code ?? ''}: ${payload.message ?? ''}`;
  }
  if (event.type === 'CONTEXT_SNAPSHOT') {
    const payload = event.payload as { context_id?: string };
    return `context: ${payload.context_id ?? ''}`;
  }
  return event.streamId ?? event.callId ?? '';
}

interface TraceRowProps {
  event: TraceEvent;
  baseTimestamp: number;
}

export const TraceRow = memo(function TraceRow({ event, baseTimestamp }: TraceRowProps) {
  const [expanded, setExpanded] = useState(false);
  const [explanation, setExplanation] = useState<string | null>(null);
  const [explaining, setExplaining] = useState(false);
  const selectedId = useTraceStore((s) => s.selectedId);
  const setSelectedId = useTraceStore((s) => s.setSelectedId);

  const isSelected = selectedId === `${event.seq}` || selectedId === event.callId;
  const expandable = (event.type === 'TOKEN' && !!event.tokenBatch) || event.type === 'ERROR';
  const delta = ((event.timestamp - baseTimestamp) / 1000).toFixed(2);

  async function handleExplain() {
    if (explanation || explaining) return;
    setExplaining(true);
    const payload = event.payload as { code?: string; message?: string };
    try {
      const res = await fetch('/api/ai/explain-error', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          code: payload.code ?? '',
          message: payload.message ?? '',
          recentContext: `Error occurred at seq ${event.seq}`,
        }),
      });
      const data: { enabled: boolean; explanation: string | null } = await res.json();
      if (data.enabled && data.explanation) setExplanation(data.explanation);
      else if (!data.enabled) setExplanation('AI explanations are disabled (no OPENROUTER_API_KEY set).');
    } catch {
      setExplanation('Failed to fetch explanation.');
    } finally {
      setExplaining(false);
    }
  }

  return (
    <div
      className={`border-b border-slate-800/60 px-2 py-1 text-xs ${isSelected ? 'bg-sky-900/30' : ''}`}
    >
      <div
        role="button"
        tabIndex={0}
        onClick={() => {
          if (expandable) setExpanded((v) => !v);
          setSelectedId(`${event.seq}`);
        }}
        className="flex cursor-pointer items-center gap-2"
      >
        <span className="w-10 shrink-0 text-right font-mono text-slate-500">{event.seq}</span>
        <span className="w-14 shrink-0 text-right font-mono text-slate-600">{delta}s</span>
        <span className={`shrink-0 rounded border px-1.5 py-0.5 font-mono ${TYPE_COLOR[event.type]}`}>
          {event.type}
        </span>
        <span className="truncate text-slate-300">{preview(event)}</span>
        {expandable && <span className="ml-auto text-slate-500">{expanded ? '▾' : '▸'}</span>}
      </div>

      {expandable && expanded && event.type === 'TOKEN' && (
        <pre className="mt-1 ml-12 max-h-40 overflow-auto whitespace-pre-wrap rounded bg-black/30 p-2 text-slate-300">
          {event.tokenBatch?.text}
        </pre>
      )}

      {expandable && expanded && event.type === 'ERROR' && (
        <div className="mt-1 ml-12 rounded bg-black/30 p-2 text-slate-300">
          {!explanation && (
            <button
              type="button"
              onClick={handleExplain}
              disabled={explaining}
              className="text-sky-400 hover:underline disabled:opacity-50"
            >
              {explaining ? 'Explaining…' : '✨ Explain this error'}
            </button>
          )}
          {explanation && <p className="italic text-sky-300">{explanation}</p>}
        </div>
      )}
    </div>
  );
});
