'use client';

import { useState } from 'react';
import { ChatPanel } from '@/components/chat/ChatPanel';
import { ConnectionIndicator } from '@/components/connection/ConnectionIndicator';
import { ContextInspector } from '@/components/context/ContextInspector';
import { ResizeHandle } from '@/components/layout/ResizeHandle';
import { TraceTimeline } from '@/components/trace/TraceTimeline';

const MIN_PANEL_WIDTH = 220;

export default function Home() {
  const [traceWidth, setTraceWidth] = useState(360);
  const [contextWidth, setContextWidth] = useState(360);
  const [traceCollapsed, setTraceCollapsed] = useState(false);
  const [contextCollapsed, setContextCollapsed] = useState(false);

  return (
    <div className="flex h-screen flex-col bg-slate-950 text-slate-100">
      <header className="flex items-center justify-between border-b border-slate-800 px-4 py-2">
        <h1 className="text-sm font-semibold tracking-wide">Agent Console</h1>
        <div className="flex items-center gap-2">
          <button
            type="button"
            onClick={() => setTraceCollapsed((v) => !v)}
            className="rounded border border-slate-700 px-2 py-1 text-xs text-slate-300 hover:bg-slate-800"
          >
            {traceCollapsed ? 'Show Trace' : 'Hide Trace'}
          </button>
          <button
            type="button"
            onClick={() => setContextCollapsed((v) => !v)}
            className="rounded border border-slate-700 px-2 py-1 text-xs text-slate-300 hover:bg-slate-800"
          >
            {contextCollapsed ? 'Show Context' : 'Hide Context'}
          </button>
          <ConnectionIndicator />
        </div>
      </header>

      <main className="flex flex-1 overflow-hidden">
        <section className="min-w-0 flex-1">
          <ChatPanel />
        </section>

        {!traceCollapsed && (
          <>
            <ResizeHandle
              onResize={(delta) => setTraceWidth((w) => Math.max(MIN_PANEL_WIDTH, w + delta))}
            />
            <section
              className="shrink-0 overflow-hidden border-l border-slate-800 bg-slate-900"
              style={{ width: traceWidth }}
            >
              <TraceTimeline />
            </section>
          </>
        )}

        {!contextCollapsed && (
          <>
            <ResizeHandle
              onResize={(delta) => setContextWidth((w) => Math.max(MIN_PANEL_WIDTH, w + delta))}
            />
            <section
              className="shrink-0 overflow-hidden border-l border-slate-800 bg-slate-900"
              style={{ width: contextWidth }}
            >
              <ContextInspector />
            </section>
          </>
        )}
      </main>
    </div>
  );
}
