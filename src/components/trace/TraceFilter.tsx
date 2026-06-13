'use client';

import { useTraceStore } from '@/store/trace-store';
import type { ServerMessageType } from '@/types/protocol';

const TYPES: ServerMessageType[] = [
  'TOKEN',
  'TOOL_CALL',
  'TOOL_RESULT',
  'CONTEXT_SNAPSHOT',
  'PING',
  'STREAM_END',
  'ERROR',
];

export function TraceFilter() {
  const filter = useTraceStore((s) => s.filter);
  const search = useTraceStore((s) => s.search);
  const setFilter = useTraceStore((s) => s.setFilter);
  const setSearch = useTraceStore((s) => s.setSearch);

  return (
    <div className="flex gap-2 border-b border-slate-800 bg-slate-900 p-2">
      <select
        value={filter ?? ''}
        onChange={(e) => setFilter((e.target.value as ServerMessageType) || null)}
        className="rounded border border-slate-700 bg-slate-800 px-2 py-1 text-xs text-slate-200 focus:border-sky-500 focus:outline-none"
      >
        <option value="">All types</option>
        {TYPES.map((type) => (
          <option key={type} value={type}>
            {type}
          </option>
        ))}
      </select>
      <input
        type="text"
        value={search}
        onChange={(e) => setSearch(e.target.value)}
        placeholder="Search trace..."
        className="flex-1 rounded border border-slate-700 bg-slate-800 px-2 py-1 text-xs text-slate-200 placeholder:text-slate-500 focus:border-sky-500 focus:outline-none"
      />
    </div>
  );
}
