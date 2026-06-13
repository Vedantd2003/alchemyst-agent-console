// Explicit finite state machine for the agent WebSocket connection.
// Pure reducer - no side effects, no I/O. The WebSocket client (client.ts)
// owns the socket and dispatches actions into this reducer; React/Zustand
// store subscribes to the resulting state.

export type WSState =
  | { status: 'DISCONNECTED' }
  | { status: 'CONNECTING' }
  | { status: 'CONNECTED'; lastSeq: number }
  | { status: 'STREAMING'; streamId: string; lastSeq: number }
  | { status: 'TOOL_CALL_PENDING'; callId: string; streamId: string; lastSeq: number }
  | { status: 'RECONNECTING'; attempt: number; lastSeq: number }
  | { status: 'RESUMING'; lastSeq: number };

export type WSAction =
  | { type: 'CONNECT' }
  | { type: 'CONNECTED' }
  | { type: 'TOKEN'; seq: number; streamId: string }
  | { type: 'TOOL_CALL'; seq: number; callId: string; streamId: string }
  | { type: 'TOOL_RESULT'; seq: number }
  | { type: 'STREAM_END'; seq: number }
  | { type: 'DROP' }
  | { type: 'RECONNECT_SUCCESS' }
  | { type: 'RESUMED' }
  // Not in the original spec's action union, but required to model an
  // explicit user-initiated disconnect (ConnectionStore.disconnect()).
  | { type: 'DISCONNECT' };

export const INITIAL_WS_STATE: WSState = { status: 'DISCONNECTED' };

/** Highest seq known to this state, regardless of which status it's in. */
function lastSeqOf(state: WSState): number {
  switch (state.status) {
    case 'DISCONNECTED':
    case 'CONNECTING':
      return 0;
    default:
      return state.lastSeq;
  }
}

export function wsReducer(state: WSState, action: WSAction): WSState {
  if (action.type === 'DISCONNECT') {
    return { status: 'DISCONNECTED' };
  }

  switch (state.status) {
    case 'DISCONNECTED':
      switch (action.type) {
        case 'CONNECT':
          return { status: 'CONNECTING' };
        default:
          return state;
      }

    case 'CONNECTING':
      switch (action.type) {
        case 'CONNECTED':
          return { status: 'CONNECTED', lastSeq: 0 };
        case 'DROP':
          return { status: 'RECONNECTING', attempt: 1, lastSeq: 0 };
        default:
          return state;
      }

    case 'CONNECTED':
      switch (action.type) {
        case 'TOKEN':
          return { status: 'STREAMING', streamId: action.streamId, lastSeq: action.seq };
        case 'TOOL_CALL':
          // A tool call can arrive without a preceding TOKEN in the stream.
          return {
            status: 'TOOL_CALL_PENDING',
            callId: action.callId,
            streamId: action.streamId,
            lastSeq: action.seq,
          };
        case 'DROP':
          return { status: 'RECONNECTING', attempt: 1, lastSeq: state.lastSeq };
        default:
          return state;
      }

    case 'STREAMING':
      switch (action.type) {
        case 'TOKEN':
          return { ...state, lastSeq: Math.max(state.lastSeq, action.seq) };
        case 'TOOL_CALL':
          return {
            status: 'TOOL_CALL_PENDING',
            callId: action.callId,
            streamId: action.streamId,
            lastSeq: Math.max(state.lastSeq, action.seq),
          };
        case 'STREAM_END':
          return { status: 'CONNECTED', lastSeq: Math.max(state.lastSeq, action.seq) };
        case 'DROP':
          return { status: 'RECONNECTING', attempt: 1, lastSeq: state.lastSeq };
        default:
          return state;
      }

    case 'TOOL_CALL_PENDING':
      switch (action.type) {
        case 'TOOL_RESULT':
          return {
            status: 'STREAMING',
            streamId: state.streamId,
            lastSeq: Math.max(state.lastSeq, action.seq),
          };
        case 'DROP':
          return { status: 'RECONNECTING', attempt: 1, lastSeq: state.lastSeq };
        default:
          return state;
      }

    case 'RECONNECTING':
      switch (action.type) {
        case 'RECONNECT_SUCCESS':
          return { status: 'RESUMING', lastSeq: state.lastSeq };
        case 'DROP':
          // Failed attempt while reconnecting (e.g. socket.error) - bump
          // the attempt counter for exponential backoff.
          return { status: 'RECONNECTING', attempt: state.attempt + 1, lastSeq: state.lastSeq };
        default:
          return state;
      }

    case 'RESUMING':
      switch (action.type) {
        case 'RESUMED':
          return { status: 'CONNECTED', lastSeq: state.lastSeq };
        case 'TOKEN':
          // Replayed stream events arriving before RESUMED is processed.
          return { status: 'STREAMING', streamId: action.streamId, lastSeq: action.seq };
        case 'TOOL_CALL':
          return {
            status: 'TOOL_CALL_PENDING',
            callId: action.callId,
            streamId: action.streamId,
            lastSeq: action.seq,
          };
        case 'DROP':
          return { status: 'RECONNECTING', attempt: 1, lastSeq: state.lastSeq };
        default:
          return state;
      }

    default: {
      // Exhaustiveness check - if a new status is added without a case above,
      // this line fails to compile.
      const _exhaustive: never = state;
      return _exhaustive;
    }
  }
}

export { lastSeqOf };
