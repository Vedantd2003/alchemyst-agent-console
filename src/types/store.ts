import type { DiffNode } from '@/lib/diff/json-diff';
import type { ServerMessageType } from '@/types/protocol';

export interface ToolCall {
  callId: string;
  toolName: string;
  args: Record<string, unknown>;
  result?: Record<string, unknown>;
  status: 'pending' | 'ack_sent' | 'complete';
  seqCallId: number;
  seqResultId?: number;
}

export interface StreamMessage {
  id: string;
  streamId: string;
  tokens: string[];
  toolCalls: ToolCall[];
  status: 'streaming' | 'tool_pending' | 'complete';
  /** Index into `tokens` where rendering froze for a tool call. */
  frozenAt?: number;
}

export interface TraceEvent {
  id: string;
  seq: number;
  type: ServerMessageType;
  timestamp: number;
  streamId?: string;
  callId?: string;
  payload: unknown;
  tokenBatch?: { count: number; duration: number; text: string };
}

export interface ContextSnapshot {
  contextId: string;
  seq: number;
  timestamp: number;
  data: Record<string, unknown>;
  diff?: DiffNode[];
}
