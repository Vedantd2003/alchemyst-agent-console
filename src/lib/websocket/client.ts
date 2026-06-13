import { parseJson } from '@/types/escape-hatch';
import {
  isServerMessage,
  type ClientMessage,
  type SeqedServerMessage,
} from '@/types/protocol';
import { buildPong } from './heartbeat';
import { SeqBuffer } from './seq-buffer';
import { INITIAL_WS_STATE, wsReducer, type WSAction, type WSState } from './state-machine';

/** Exponential backoff schedule (ms): 500, 1s, 2s, 4s, 8s, capped at 10s. */
export function backoffDelay(attempt: number): number {
  const delay = 500 * 2 ** Math.max(0, attempt - 1);
  return Math.min(delay, 10_000);
}

export interface WSClientCallbacks {
  /** Called whenever the connection FSM transitions. */
  onStateChange?: (state: WSState) => void;
  /** Called for each server message, in seq order, once it's ready to render. */
  onServerMessage?: (msg: SeqedServerMessage) => void;
}

/**
 * Owns the raw WebSocket, the connection FSM, and the seq reorder buffer.
 * Handles heartbeats and tool-call acks inline (before seq ordering) so
 * timing deadlines are met even if the stream is buffered behind a gap.
 */
export class WSClient {
  private readonly url: string;
  private readonly callbacks: WSClientCallbacks;
  private readonly seqBuffer = new SeqBuffer(1);

  private socket: WebSocket | null = null;
  private state: WSState = INITIAL_WS_STATE;
  private reconnectTimer: ReturnType<typeof setTimeout> | null = null;
  private intentionalDisconnect = false;

  constructor(url: string, callbacks: WSClientCallbacks = {}) {
    this.url = url;
    this.callbacks = callbacks;
  }

  getState(): WSState {
    return this.state;
  }

  getLastProcessed(): number {
    return this.seqBuffer.getLastProcessed();
  }

  connect(): void {
    this.intentionalDisconnect = false;
    if (this.state.status !== 'DISCONNECTED') return;
    this.dispatch({ type: 'CONNECT' });
    this.openSocket();
  }

  disconnect(): void {
    this.intentionalDisconnect = true;
    this.clearReconnectTimer();
    this.socket?.close();
    this.socket = null;
    this.dispatch({ type: 'DISCONNECT' });
  }

  send(msg: ClientMessage): void {
    if (this.socket && this.socket.readyState === WebSocket.OPEN) {
      this.socket.send(JSON.stringify(msg));
    }
  }

  /** Force-close the socket to simulate an unexpected connection drop. */
  simulateDrop(): void {
    this.socket?.close();
  }

  // -------------------------------------------------------------------

  private dispatch(action: WSAction): void {
    const next = wsReducer(this.state, action);
    if (next !== this.state) {
      this.state = next;
      this.callbacks.onStateChange?.(next);
    }
  }

  private openSocket(): void {
    const wasReconnecting = this.state.status === 'RECONNECTING';
    const socket = new WebSocket(this.url);
    this.socket = socket;

    socket.onopen = () => {
      if (wasReconnecting) {
        // RESUMING: send RESUME as the very first message, before anything else.
        this.dispatch({ type: 'RECONNECT_SUCCESS' });
        this.send({ type: 'RESUME', last_seq: this.seqBuffer.getLastProcessed() });
        this.dispatch({ type: 'RESUMED' });
      } else {
        this.dispatch({ type: 'CONNECTED' });
      }
    };

    socket.onmessage = (event: MessageEvent) => {
      this.handleRawMessage(typeof event.data === 'string' ? event.data : '');
    };

    socket.onerror = () => {
      this.handleDrop();
    };

    socket.onclose = () => {
      this.handleDrop();
    };
  }

  private handleDrop(): void {
    if (this.intentionalDisconnect) return;
    if (this.state.status === 'DISCONNECTED') return;

    this.socket = null;
    this.dispatch({ type: 'DROP' });
    this.scheduleReconnect();
  }

  private scheduleReconnect(): void {
    if (this.state.status !== 'RECONNECTING') return;
    this.clearReconnectTimer();
    const delay = backoffDelay(this.state.attempt);
    this.reconnectTimer = setTimeout(() => {
      this.reconnectTimer = null;
      if (this.intentionalDisconnect) return;
      this.openSocket();
    }, delay);
  }

  private clearReconnectTimer(): void {
    if (this.reconnectTimer !== null) {
      clearTimeout(this.reconnectTimer);
      this.reconnectTimer = null;
    }
  }

  private handleRawMessage(raw: string): void {
    let data: unknown;
    try {
      data = parseJson(raw);
    } catch {
      return; // unparsable frame - drop silently (chaos mode resilience)
    }

    if (!isServerMessage(data)) return;
    const msg = data as SeqedServerMessage;

    // Time-sensitive replies are sent immediately, ahead of seq ordering,
    // so out-of-order/buffered delivery never blows the 2s/3s deadlines.
    if (msg.type === 'PING') {
      this.send(buildPong(msg));
    } else if (msg.type === 'TOOL_CALL') {
      this.send({ type: 'TOOL_ACK', call_id: msg.call_id });
    }

    if (typeof msg.seq !== 'number') return;

    this.seqBuffer.push(msg);
    for (const drained of this.seqBuffer.drain()) {
      this.dispatchForMessage(drained);
      this.callbacks.onServerMessage?.(drained);
      this.seqBuffer.ack(drained.seq);
    }
  }

  private dispatchForMessage(msg: SeqedServerMessage): void {
    switch (msg.type) {
      case 'TOKEN':
        this.dispatch({ type: 'TOKEN', seq: msg.seq, streamId: msg.stream_id });
        break;
      case 'TOOL_CALL':
        this.dispatch({
          type: 'TOOL_CALL',
          seq: msg.seq,
          callId: msg.call_id,
          streamId: msg.stream_id,
        });
        break;
      case 'TOOL_RESULT':
        this.dispatch({ type: 'TOOL_RESULT', seq: msg.seq });
        break;
      case 'STREAM_END':
        this.dispatch({ type: 'STREAM_END', seq: msg.seq });
        break;
      case 'CONTEXT_SNAPSHOT':
      case 'ERROR':
      case 'PING':
        // No connection-state transition; consumed by stores via onServerMessage.
        break;
    }
  }
}
