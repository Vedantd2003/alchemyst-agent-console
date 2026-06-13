import { describe, it, expect } from 'vitest';
import { SeqBuffer } from '../seq-buffer';
import type { TokenMsg } from '@/types/protocol';

function token(seq: number, text = `t${seq}`): TokenMsg {
  return { type: 'TOKEN', seq, text, stream_id: 'stream-1' };
}

describe('SeqBuffer', () => {
  it('drains nothing from an empty buffer', () => {
    const buf = new SeqBuffer();
    expect(buf.drain()).toEqual([]);
  });

  it('drains a single element', () => {
    const buf = new SeqBuffer();
    buf.push(token(1));
    expect(buf.drain().map((m) => m.seq)).toEqual([1]);
  });

  it('drains a fully reversed sequence in order', () => {
    const buf = new SeqBuffer();
    [5, 4, 3, 2, 1].forEach((seq) => buf.push(token(seq)));
    expect(buf.drain().map((m) => m.seq)).toEqual([1, 2, 3, 4, 5]);
  });

  it('ignores duplicates of the same seq', () => {
    const buf = new SeqBuffer();
    buf.push(token(1));
    buf.push(token(1));
    buf.push(token(2));
    expect(buf.drain().map((m) => m.seq)).toEqual([1, 2]);
  });

  it('ignores duplicates of an already-drained seq', () => {
    const buf = new SeqBuffer();
    buf.push(token(1));
    expect(buf.drain().map((m) => m.seq)).toEqual([1]);

    buf.push(token(1)); // late duplicate
    buf.push(token(2));
    expect(buf.drain().map((m) => m.seq)).toEqual([2]);
  });

  it('holds messages after a gap until the missing seq arrives', () => {
    const buf = new SeqBuffer();
    buf.push(token(1));
    buf.push(token(2));
    buf.push(token(4));

    expect(buf.drain().map((m) => m.seq)).toEqual([1, 2]);

    // seq 3 still missing -> nothing new to drain
    expect(buf.drain()).toEqual([]);

    buf.push(token(3));
    expect(buf.drain().map((m) => m.seq)).toEqual([3, 4]);
  });

  it('handles a mix of duplicates, out-of-order arrivals, and gaps', () => {
    const buf = new SeqBuffer();
    buf.push(token(2));
    buf.push(token(1));
    buf.push(token(1)); // dup
    buf.push(token(5));
    buf.push(token(3));
    buf.push(token(3)); // dup

    // 4 still missing
    expect(buf.drain().map((m) => m.seq)).toEqual([1, 2, 3]);
    expect(buf.drain()).toEqual([]);

    buf.push(token(4));
    buf.push(token(5)); // dup of buffered 5
    expect(buf.drain().map((m) => m.seq)).toEqual([4, 5]);
  });

  it('tracks lastProcessed via ack independently of drain progress', () => {
    const buf = new SeqBuffer();
    buf.push(token(1));
    buf.push(token(2));

    expect(buf.getLastProcessed()).toBe(0);

    const drained = buf.drain();
    expect(drained.map((m) => m.seq)).toEqual([1, 2]);

    // drain doesn't itself ack
    expect(buf.getLastProcessed()).toBe(0);

    buf.ack(1);
    expect(buf.getLastProcessed()).toBe(1);
    buf.ack(2);
    expect(buf.getLastProcessed()).toBe(2);

    // acking an older seq doesn't move it backwards
    buf.ack(1);
    expect(buf.getLastProcessed()).toBe(2);
  });

  it('reset restarts draining and acking from the given seq', () => {
    const buf = new SeqBuffer();
    buf.push(token(1));
    buf.drain();
    buf.ack(1);

    buf.reset(10);
    expect(buf.getLastProcessed()).toBe(9);
    expect(buf.getNextExpected()).toBe(10);

    buf.push(token(10));
    expect(buf.drain().map((m) => m.seq)).toEqual([10]);
  });
});
