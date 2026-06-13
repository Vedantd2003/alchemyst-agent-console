import { create } from 'zustand';
import type { StreamMessage, ToolCall } from '@/types/store';

interface StreamStore {
  messages: StreamMessage[];
  activeStreamId: string | null;
  appendToken: (streamId: string, text: string, seq: number) => void;
  addToolCall: (toolCall: ToolCall, streamId: string) => void;
  ackToolCall: (callId: string) => void;
  resolveToolCall: (callId: string, result: Record<string, unknown>, seq: number) => void;
  endStream: (streamId: string) => void;
  reset: () => void;
}

function findOrCreateMessage(messages: StreamMessage[], streamId: string): StreamMessage[] {
  if (messages.some((m) => m.streamId === streamId)) return messages;
  return [
    ...messages,
    {
      id: streamId,
      streamId,
      tokens: [],
      toolCalls: [],
      status: 'streaming',
    },
  ];
}

export const useStreamStore = create<StreamStore>((set) => ({
  messages: [],
  activeStreamId: null,

  appendToken: (streamId, text) =>
    set((state) => {
      const messages = findOrCreateMessage(state.messages, streamId).map((m) =>
        m.streamId === streamId ? { ...m, tokens: [...m.tokens, text] } : m
      );
      return { messages, activeStreamId: streamId };
    }),

  addToolCall: (toolCall, streamId) =>
    set((state) => {
      const messages = findOrCreateMessage(state.messages, streamId).map((m) =>
        m.streamId === streamId
          ? {
              ...m,
              status: 'tool_pending' as const,
              frozenAt: m.frozenAt ?? m.tokens.length,
              toolCalls: [...m.toolCalls, toolCall],
            }
          : m
      );
      return { messages, activeStreamId: streamId };
    }),

  ackToolCall: (callId) =>
    set((state) => ({
      messages: state.messages.map((m) => ({
        ...m,
        toolCalls: m.toolCalls.map((tc) =>
          tc.callId === callId && tc.status === 'pending' ? { ...tc, status: 'ack_sent' as const } : tc
        ),
      })),
    })),

  resolveToolCall: (callId, result, seq) =>
    set((state) => ({
      messages: state.messages.map((m) => ({
        ...m,
        status: m.toolCalls.some((tc) => tc.callId === callId) ? ('streaming' as const) : m.status,
        toolCalls: m.toolCalls.map((tc) =>
          tc.callId === callId ? { ...tc, result, status: 'complete' as const, seqResultId: seq } : tc
        ),
      })),
    })),

  endStream: (streamId) =>
    set((state) => ({
      messages: state.messages.map((m) =>
        m.streamId === streamId ? { ...m, status: 'complete' as const } : m
      ),
      activeStreamId: state.activeStreamId === streamId ? null : state.activeStreamId,
    })),

  reset: () => set({ messages: [], activeStreamId: null }),
}));
