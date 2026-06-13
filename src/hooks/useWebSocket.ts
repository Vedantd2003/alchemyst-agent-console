'use client';

import { useCallback, useEffect, useRef } from 'react';
import { useConnectionStore } from '@/store/connection-store';
import { useContextStore } from '@/store/context-store';
import { useStreamStore } from '@/store/stream-store';
import { useTraceStore } from '@/store/trace-store';
import type { SeqedServerMessage } from '@/types/protocol';

const DEFAULT_WS_URL = 'ws://localhost:4747/ws';

/**
 * Wires the WebSocket client into the Zustand stores. Mount once near the
 * root of the app (e.g. in the main page component).
 */
export function useWebSocket(): { sendMessage: (content: string) => void } {
  const init = useConnectionStore((s) => s.init);
  const connect = useConnectionStore((s) => s.connect);
  const initialized = useRef(false);

  const handleServerMessage = useCallback((msg: SeqedServerMessage) => {
    const trace = useTraceStore.getState();
    const stream = useStreamStore.getState();
    const context = useContextStore.getState();
    const timestamp = Date.now();

    switch (msg.type) {
      case 'TOKEN':
        stream.appendToken(msg.stream_id, msg.text, msg.seq);
        trace.addEvent({
          id: `${msg.seq}`,
          seq: msg.seq,
          type: msg.type,
          timestamp,
          streamId: msg.stream_id,
          payload: msg,
          tokenBatch: { count: 1, duration: 0, text: msg.text },
        });
        break;

      case 'TOOL_CALL':
        stream.addToolCall(
          {
            callId: msg.call_id,
            toolName: msg.tool_name,
            args: msg.args,
            status: 'ack_sent',
            seqCallId: msg.seq,
          },
          msg.stream_id
        );
        trace.addEvent({
          id: `${msg.seq}`,
          seq: msg.seq,
          type: msg.type,
          timestamp,
          streamId: msg.stream_id,
          callId: msg.call_id,
          payload: msg,
        });
        break;

      case 'TOOL_RESULT':
        stream.resolveToolCall(msg.call_id, msg.result, msg.seq);
        trace.addEvent({
          id: `${msg.seq}`,
          seq: msg.seq,
          type: msg.type,
          timestamp,
          streamId: msg.stream_id,
          callId: msg.call_id,
          payload: msg,
        });
        break;

      case 'STREAM_END':
        stream.endStream(msg.stream_id);
        trace.addEvent({
          id: `${msg.seq}`,
          seq: msg.seq,
          type: msg.type,
          timestamp,
          streamId: msg.stream_id,
          payload: msg,
        });
        break;

      case 'CONTEXT_SNAPSHOT':
        context.addSnapshot({
          contextId: msg.context_id,
          seq: msg.seq,
          timestamp,
          data: msg.data,
        });
        trace.addEvent({
          id: `${msg.seq}`,
          seq: msg.seq,
          type: msg.type,
          timestamp,
          payload: msg,
        });
        break;

      case 'PING':
      case 'ERROR':
        trace.addEvent({
          id: `${msg.seq}`,
          seq: msg.seq,
          type: msg.type,
          timestamp,
          payload: msg,
        });
        break;
    }
  }, []);

  useEffect(() => {
    if (initialized.current) return;
    initialized.current = true;

    const url = process.env.NEXT_PUBLIC_WS_URL ?? DEFAULT_WS_URL;
    init(url, { onServerMessage: handleServerMessage });
    connect();
  }, [init, connect, handleServerMessage]);

  const sendMessage = useCallback((content: string) => {
    useConnectionStore.getState().client?.send({ type: 'USER_MESSAGE', content });
  }, []);

  return { sendMessage };
}
