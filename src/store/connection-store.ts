import { create } from 'zustand';
import { WSClient, type WSClientCallbacks } from '@/lib/websocket/client';
import { INITIAL_WS_STATE, type WSState } from '@/lib/websocket/state-machine';

export type WSStatus = WSState['status'];

interface ConnectionStore {
  status: WSStatus;
  lastSeq: number;
  reconnectAttempt: number;
  client: WSClient | null;
  /** Wire up the underlying WebSocket client. Idempotent. */
  init: (url: string, callbacks?: Pick<WSClientCallbacks, 'onServerMessage'>) => WSClient;
  connect: () => void;
  disconnect: () => void;
  /** Force-close the socket to simulate a connection drop (chaos testing). */
  onDrop: () => void;
}

function deriveFields(state: WSState): Pick<ConnectionStore, 'status' | 'lastSeq' | 'reconnectAttempt'> {
  switch (state.status) {
    case 'DISCONNECTED':
    case 'CONNECTING':
      return { status: state.status, lastSeq: 0, reconnectAttempt: 0 };
    case 'RECONNECTING':
      return { status: state.status, lastSeq: state.lastSeq, reconnectAttempt: state.attempt };
    default:
      return { status: state.status, lastSeq: state.lastSeq, reconnectAttempt: 0 };
  }
}

export const useConnectionStore = create<ConnectionStore>((set, get) => ({
  status: INITIAL_WS_STATE.status,
  lastSeq: 0,
  reconnectAttempt: 0,
  client: null,

  init: (url, callbacks) => {
    const existing = get().client;
    if (existing) return existing;

    const client = new WSClient(url, {
      onStateChange: (state) => set(deriveFields(state)),
      onServerMessage: callbacks?.onServerMessage,
    });
    set({ client });
    return client;
  },

  connect: () => get().client?.connect(),
  disconnect: () => get().client?.disconnect(),
  onDrop: () => get().client?.simulateDrop(),
}));
