import type { SeqedServerMessage } from '@/types/protocol';

/**
 * Reorders, deduplicates, and gap-buffers incoming server messages by their
 * global `seq` number.
 *
 * - `push` accepts messages in any order, drops duplicates and messages that
 *   have already been drained.
 * - `drain` returns the longest contiguous run of messages starting at the
 *   next expected seq, in order. If the next expected seq hasn't arrived yet
 *   (a gap), it returns an empty array and holds everything else in the heap.
 * - `ack` records the highest seq that has actually been *consumed* (e.g.
 *   rendered to the DOM), which is distinct from `nextExpected` (the highest
 *   seq handed out by `drain`). `getLastProcessed()` returns this acked value
 *   and is what should be sent as `RESUME { last_seq }` on reconnect.
 */
export class SeqBuffer {
  private heap: SeqedServerMessage[] = [];
  private readonly inHeap = new Set<number>();
  private nextExpected: number;
  private lastAcked: number;

  constructor(startSeq = 1) {
    this.nextExpected = startSeq;
    this.lastAcked = startSeq - 1;
  }

  /** Add a message to the buffer. No-op for duplicates or already-drained seqs. */
  push(msg: SeqedServerMessage): void {
    if (msg.seq < this.nextExpected) return;
    if (this.inHeap.has(msg.seq)) return;

    this.inHeap.add(msg.seq);
    this.heap.push(msg);
    this.siftUp(this.heap.length - 1);
  }

  /**
   * Returns the longest contiguous run of messages starting at the next
   * expected seq, in ascending seq order. Empty if the next seq has a gap.
   */
  drain(): SeqedServerMessage[] {
    const result: SeqedServerMessage[] = [];

    while (this.heap.length > 0 && this.heap[0]!.seq === this.nextExpected) {
      const msg = this.popMin();
      this.inHeap.delete(msg.seq);
      result.push(msg);
      this.nextExpected++;
    }

    return result;
  }

  /** Mark `seq` as fully consumed (e.g. rendered to the DOM). */
  ack(seq: number): void {
    if (seq > this.lastAcked) this.lastAcked = seq;
  }

  /** Highest seq acked so far. Used as `RESUME { last_seq }` on reconnect. */
  getLastProcessed(): number {
    return this.lastAcked;
  }

  /** Next seq this buffer is waiting on to continue draining. */
  getNextExpected(): number {
    return this.nextExpected;
  }

  /** Clear all buffered state and restart from `startSeq`. */
  reset(startSeq: number): void {
    this.heap = [];
    this.inHeap.clear();
    this.nextExpected = startSeq;
    this.lastAcked = startSeq - 1;
  }

  // -- binary min-heap, ordered by msg.seq --------------------------------

  private popMin(): SeqedServerMessage {
    const min = this.heap[0]!;
    const last = this.heap.pop()!;
    if (this.heap.length > 0) {
      this.heap[0] = last;
      this.siftDown(0);
    }
    return min;
  }

  private siftUp(index: number): void {
    let i = index;
    while (i > 0) {
      const parent = (i - 1) >> 1;
      if (this.heap[parent]!.seq <= this.heap[i]!.seq) break;
      this.swap(i, parent);
      i = parent;
    }
  }

  private siftDown(index: number): void {
    let i = index;
    const n = this.heap.length;
    for (;;) {
      const left = 2 * i + 1;
      const right = 2 * i + 2;
      let smallest = i;
      if (left < n && this.heap[left]!.seq < this.heap[smallest]!.seq) smallest = left;
      if (right < n && this.heap[right]!.seq < this.heap[smallest]!.seq) smallest = right;
      if (smallest === i) break;
      this.swap(i, smallest);
      i = smallest;
    }
  }

  private swap(a: number, b: number): void {
    const tmp = this.heap[a]!;
    this.heap[a] = this.heap[b]!;
    this.heap[b] = tmp;
  }
}
