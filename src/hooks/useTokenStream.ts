'use client';

import { useStreamStore } from '@/store/stream-store';
import type { StreamMessage } from '@/types/store';

/** Subscribe to the live list of streamed messages. */
export function useTokenStream(): StreamMessage[] {
  return useStreamStore((s) => s.messages);
}

/** Subscribe to a single stream message by id. */
export function useStreamMessage(streamId: string): StreamMessage | undefined {
  return useStreamStore((s) => s.messages.find((m) => m.streamId === streamId));
}
