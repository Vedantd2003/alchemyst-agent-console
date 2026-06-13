import type { PingMsg, PongMsg } from '@/types/protocol';

/**
 * Build the PONG reply for a PING. Chaos mode can send a PING with an empty
 * (or missing) `challenge` - we must still reply, never throw.
 */
export function buildPong(ping: PingMsg): PongMsg {
  const echo = ping.challenge ?? '';
  return { type: 'PONG', echo };
}
