'use client';

import { memo, useMemo } from 'react';
import type { StreamMessage } from '@/types/store';
import { ToolCallCard } from './ToolCallCard';

interface StreamRendererProps {
  message: StreamMessage;
}

/**
 * Renders the accumulated tokens of a stream. When a tool call interrupts
 * the stream, the text up to that point is "frozen" into its own <span>
 * that is never re-rendered again - only the live trailing span grows as
 * new tokens arrive. This avoids any reflow/flicker of already-rendered text.
 */
export const StreamRenderer = memo(function StreamRenderer({ message }: StreamRendererProps) {
  const frozenText = useMemo(() => {
    if (message.frozenAt === undefined) return null;
    return message.tokens.slice(0, message.frozenAt).join('');
  }, [message.frozenAt, message.tokens]);

  const liveText = useMemo(() => {
    const start = message.frozenAt ?? 0;
    return message.tokens.slice(start).join('');
  }, [message.frozenAt, message.tokens]);

  return (
    <div className="whitespace-pre-wrap break-words text-sm leading-relaxed text-slate-100" style={{ contentVisibility: 'auto' }}>
      {frozenText !== null && <span data-frozen="true">{frozenText}</span>}

      {message.toolCalls.map((toolCall) => (
        <ToolCallCard key={toolCall.callId} toolCall={toolCall} />
      ))}

      <span data-live="true">{liveText}</span>

      {message.status === 'streaming' && (
        <span className="ml-1 inline-block h-4 w-2 animate-pulse bg-slate-400 align-middle" aria-hidden />
      )}
    </div>
  );
});
