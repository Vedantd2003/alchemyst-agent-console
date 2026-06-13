'use client';

import { useConnectionStore } from '@/store/connection-store';

const CONNECTED_STATUSES = new Set(['CONNECTED', 'STREAMING', 'TOOL_CALL_PENDING', 'RESUMING']);

export function ConnectionIndicator() {
  const status = useConnectionStore((s) => s.status);
  const reconnectAttempt = useConnectionStore((s) => s.reconnectAttempt);

  if (CONNECTED_STATUSES.has(status)) {
    return (
      <div className="flex items-center gap-2 rounded-full bg-slate-800 px-3 py-1 text-xs text-slate-300">
        <span className="h-2 w-2 rounded-full bg-emerald-500" aria-hidden />
        Connected
      </div>
    );
  }

  if (status === 'RECONNECTING') {
    return (
      <div className="flex items-center gap-2 rounded-full bg-slate-800 px-3 py-1 text-xs text-amber-300">
        <span className="h-2 w-2 animate-pulse rounded-full bg-amber-400" aria-hidden />
        Reconnecting (attempt {reconnectAttempt})...
      </div>
    );
  }

  if (status === 'CONNECTING') {
    return (
      <div className="flex items-center gap-2 rounded-full bg-slate-800 px-3 py-1 text-xs text-amber-300">
        <span className="h-2 w-2 animate-pulse rounded-full bg-amber-400" aria-hidden />
        Connecting...
      </div>
    );
  }

  return (
    <div className="flex items-center gap-2 rounded-full bg-slate-800 px-3 py-1 text-xs text-red-300">
      <span className="h-2 w-2 rounded-full bg-red-500" aria-hidden />
      Disconnected
    </div>
  );
}
