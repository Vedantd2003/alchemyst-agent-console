// WebSocket protocol message types shared between client and agent-server.

// ---------------------------------------------------------------------------
// Client -> Server
// ---------------------------------------------------------------------------

export interface UserMessageMsg {
  type: 'USER_MESSAGE';
  content: string;
}

export interface PongMsg {
  type: 'PONG';
  echo: string;
}

export interface ResumeMsg {
  type: 'RESUME';
  last_seq: number;
}

export interface ToolAckMsg {
  type: 'TOOL_ACK';
  call_id: string;
}

export type ClientMessage = UserMessageMsg | PongMsg | ResumeMsg | ToolAckMsg;

// ---------------------------------------------------------------------------
// Server -> Client
// ---------------------------------------------------------------------------

export interface TokenMsg {
  type: 'TOKEN';
  seq: number;
  text: string;
  stream_id: string;
}

export interface ToolCallMsg {
  type: 'TOOL_CALL';
  seq: number;
  call_id: string;
  tool_name: string;
  args: Record<string, unknown>;
  stream_id: string;
}

export interface ToolResultMsg {
  type: 'TOOL_RESULT';
  seq: number;
  call_id: string;
  result: Record<string, unknown>;
  stream_id: string;
}

export interface ContextSnapshotMsg {
  type: 'CONTEXT_SNAPSHOT';
  seq: number;
  context_id: string;
  data: Record<string, unknown>;
}

export interface PingMsg {
  type: 'PING';
  seq: number;
  challenge: string;
}

export interface StreamEndMsg {
  type: 'STREAM_END';
  seq: number;
  stream_id: string;
}

export interface ErrorMsg {
  type: 'ERROR';
  seq: number;
  code: string;
  message: string;
}

export type ServerMessage =
  | TokenMsg
  | ToolCallMsg
  | ToolResultMsg
  | ContextSnapshotMsg
  | PingMsg
  | StreamEndMsg
  | ErrorMsg;

export type ServerMessageType = ServerMessage['type'];

/** Server messages that participate in the global seq ordering / dedup buffer. */
export type SeqedServerMessage = ServerMessage & { seq: number };

// ---------------------------------------------------------------------------
// Type guards
// ---------------------------------------------------------------------------

const SERVER_MESSAGE_TYPES: ReadonlySet<string> = new Set([
  'TOKEN',
  'TOOL_CALL',
  'TOOL_RESULT',
  'CONTEXT_SNAPSHOT',
  'PING',
  'STREAM_END',
  'ERROR',
]);

export function isServerMessage(value: unknown): value is ServerMessage {
  if (typeof value !== 'object' || value === null) return false;
  const candidate = value as { type?: unknown };
  return typeof candidate.type === 'string' && SERVER_MESSAGE_TYPES.has(candidate.type);
}
