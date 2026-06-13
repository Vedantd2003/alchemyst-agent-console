'use client';

import { useEffect, useState } from 'react';
import { useContextStore } from '@/store/context-store';
import { ContextScrubber } from './ContextScrubber';
import { JsonDiffTree } from './JsonDiffTree';

export function ContextInspector() {
  const snapshots = useContextStore((s) => s.snapshots);
  const currentIndex = useContextStore((s) => s.currentIndex);
  const [collapsed, setCollapsed] = useState(false);
  const [selectedContext, setSelectedContext] = useState<string | null>(null);

  const contextIds = Object.keys(snapshots);
  const activeId = selectedContext && snapshots[selectedContext] ? selectedContext : contextIds[contextIds.length - 1];
  const list = activeId ? snapshots[activeId] : undefined;
  const index = activeId ? currentIndex[activeId] ?? (list ? list.length - 1 : 0) : 0;
  const snapshot = list?.[index];
  const snapshotKey = activeId && snapshot ? `${activeId}:${snapshot.seq}` : null;
  const [aiSummary, setAiSummary] = useState<{ key: string; text: string } | null>(null);

  useEffect(() => {
    if (!snapshot || !snapshotKey) return;
    let cancelled = false;

    fetch('/api/ai/summarize-context', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ data: snapshot.data }),
    })
      .then((res) => res.json())
      .then((data: { enabled: boolean; summary: string | null }) => {
        if (!cancelled && data.enabled && data.summary) setAiSummary({ key: snapshotKey, text: data.summary });
      })
      .catch(() => {});

    return () => {
      cancelled = true;
    };
  }, [snapshot, snapshotKey]);

  const displaySummary = aiSummary?.key === snapshotKey ? aiSummary.text : null;

  return (
    <div className="flex h-full flex-col">
      <div className="flex items-center justify-between px-2 py-1 text-xs font-semibold text-slate-400">
        <button type="button" onClick={() => setCollapsed((v) => !v)} className="flex items-center gap-1">
          <span>{collapsed ? '▸' : '▾'}</span>
          <span>Context Inspector</span>
        </button>
        {contextIds.length > 1 && (
          <select
            value={activeId ?? ''}
            onChange={(e) => setSelectedContext(e.target.value)}
            className="rounded border border-slate-700 bg-slate-800 px-1 py-0.5 text-[10px] text-slate-200"
          >
            {contextIds.map((id) => (
              <option key={id} value={id}>
                {id}
              </option>
            ))}
          </select>
        )}
      </div>

      {!collapsed && (
        <div className="flex-1 overflow-y-auto px-2 pb-2">
          {!snapshot ? (
            <div className="flex h-full items-center justify-center text-sm text-slate-500">
              No context snapshots yet.
            </div>
          ) : (
            <>
              {displaySummary && <div className="mb-2 text-xs italic text-sky-300">✨ {displaySummary}</div>}
              <JsonDiffTree data={snapshot.data} diff={snapshot.diff} />
            </>
          )}
        </div>
      )}

      {!collapsed && activeId && <ContextScrubber contextId={activeId} />}
    </div>
  );
}
