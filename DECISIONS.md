# Architecture Decisions

## 1. Seq ordering and deduplication

`SeqBuffer` (`src/lib/websocket/seq-buffer.ts`) is a binary min-heap keyed by
`seq`, plus a `Set<number>` of seqs currently sitting in the heap.

- **Why a min-heap?** Chaos mode delivers messages out of order and with
  duplicates. A heap lets us cheaply find "the smallest seq we're holding"
  without scanning, which is exactly the question `drain()` needs answered
  on every incoming message.
- **Time complexity:** `push` is `O(log n)` (heap insert + `Set` lookup for
  dedup), `drain` is amortized `O(k log n)` where `k` is the number of
  contiguous messages released (each pop is `O(log n)`). For the steady
  state where messages mostly arrive in order, `k = 1` per push, so
  processing is effectively `O(log n)` per message with `n` bounded by how
  far ahead of the gap the server gets (small in practice).
- **On a gap (missing seq):** `drain()` checks only `heap[0].seq ===
  nextExpected`. If the next expected seq hasn't arrived, the heap's root is
  some seq `> nextExpected`, the condition is false, and `drain()` returns
  `[]` immediately - everything stays buffered until the missing message
  arrives (or forever, which is a deliberate choice: we'd rather stall a
  stream than silently skip content. The connection FSM's reconnect path is
  the recovery mechanism for a seq that's permanently lost).

## 2. Tool call interruption - zero layout shift

`StreamRenderer.tsx` splits a stream's content into exactly three regions,
rendered in this fixed order:

1. `<span data-frozen="true">` - all tokens up to the point a `TOOL_CALL`
   arrived. Computed once via `useMemo` keyed on `frozenAt`/`tokens`, and
   **never re-rendered again** because `frozenAt` is set once
   (`m.frozenAt ?? m.tokens.length`) and never overwritten.
2. `<ToolCallCard>` per tool call, in arrival order.
3. `<span data-live="true">` - tokens appended after the freeze point. This
   is the only span that grows on subsequent `TOKEN` messages.

Because the frozen span's content is referentially stable between renders
(same string, same DOM node), React never touches it - no reflow of already
-rendered text. `ToolCallCard` itself pre-reserves space for its result with
a `min-h-[2.5rem]` container so the result arriving doesn't shift anything
below it. `content-visibility: auto` is applied to the outer message
container so off-screen messages skip layout/paint entirely.

## 3. State recovery after reconnect - "received" vs "consumed"

Two counters exist, deliberately not unified:

- `SeqBuffer.nextExpected` - the next seq the buffer is *willing to release*
  via `drain()`. Advances as soon as a contiguous run is found, i.e. as soon
  as the message is hand off to the app layer.
- `SeqBuffer.lastAcked` (returned by `getLastProcessed()`) - advances only
  when `ack(seq)` is called, which `WSClient` does **after** the
  `onServerMessage` callback returns. That callback is what writes into the
  Zustand stores (`stream-store`, `trace-store`, `context-store`), which is
  the data React renders from.

`RESUME { last_seq }` is built from `lastAcked`, not `nextExpected` or "last
seq seen on the socket". This matters because: a message can be *received*
and *drained* (socket-level done) but the tab could crash, or the store
update could throw, before it's actually reflected in application state. By
acking only after the store write succeeds, a reconnect replays from the
last point we know was durably applied - at worst we get a harmless
duplicate (which `SeqBuffer.push` already drops via `seq < nextExpected`),
never a gap.

## 4. 50 concurrent streams

Today `stream-store` holds a flat `messages: StreamMessage[]` and a single
`activeStreamId`. With 50 concurrent streams:

- **Sharding:** split into a `Record<streamId, StreamMessage>` map plus an
  ordered `streamOrder: string[]` for display order. This turns
  per-token updates from an `O(n)` array `.map()` over all messages into an
  `O(1)` keyed update, which matters once `n` is in the dozens and updates
  arrive 30+/sec per stream.
- **SSE vs WebSocket:** I would *not* move to SSE - SSE is one-directional,
  and the protocol needs client→server `PONG`/`TOOL_ACK`/`RESUME` on the
  same channel. Instead I'd keep one WebSocket but consider one `SeqBuffer`
  per stream_id (seq is documented as globally ordered, but tool-call
  acks/pings are per-connection anyway, so per-stream buffers would only
  need to merge back for the global heartbeat/connection-level messages).
- **Virtualization:** `MessageList` already virtualizes by message, not by
  token, so 50 messages is not itself a problem. The change would be in
  `TraceTimeline`: with 50 streams each batching tokens, the *batching
  window* (`TOKEN_BATCH_GAP_MS`) should be keyed per `streamId` (already is,
  via `last.streamId === event.streamId`), but the gap threshold may need to
  shrink so one stream's idle gap doesn't get merged with another's burst.

## 5. 100x longer responses (50k+ tokens)

`StreamMessage.tokens` is an array of strings; joining 50k entries on every
render would be `O(n)` per keystroke-equivalent. Mitigations, in order of
how I'd apply them:

1. **Don't re-join on every token** - already true: `frozenText`/`liveText`
   are `useMemo`'d and only the live span re-joins, and only the *tail*
   conceptually grows (still `O(n)` per join, but `n` is bounded by "tokens
   since last freeze", not total).
2. **Truncate the live join window** - cap `liveText` to the last ~2-4k
   characters and prepend an already-frozen "older content" span. In
   practice this means periodically (every ~1-2k tokens) calling the same
   freeze mechanism the tool-call interruption uses, even with no tool call,
   purely to checkpoint and stop re-joining the whole array.
3. **Paginate, don't summarize, older chunks** - summarizing would lose
   information the user might scroll back for. Instead, collapse fully-
   frozen chunks behind a "show earlier" disclosure, similar to the trace
   timeline's token-batch rows, so the DOM node count stays bounded even
   though the data is retained.
4. The trace timeline already batches consecutive `TOKEN` events into one
   row, so 50k tokens become a handful of "Streamed N tokens (Xs)" rows, not
   50k DOM nodes - this part scales as-is.

## 6. The TOOL_ACK race condition

**The bug:** the protocol expects `TOOL_ACK { call_id }` within 2 seconds of
`TOOL_CALL`. In chaos mode, message ordering on the wire is not guaranteed -
`TOOL_RESULT` can arrive (or be processed) before the client's `TOOL_ACK` is
sent/received, because:

- `TOOL_CALL` and `TOOL_RESULT` are both server→client; the server can simply
  emit `TOOL_RESULT` immediately without waiting for the ack at all (our mock
  server does this after a fixed delay, not gated on the ack).
- Even if the server *does* wait for the ack, chaos-mode reordering can
  deliver `TOOL_RESULT` to the client's seq buffer ahead of - or
  interleaved with - the client's own outgoing `TOOL_ACK`, and the server
  may have already timed out waiting and moved on by the time `TOOL_ACK`
  arrives.

In short: **`TOOL_ACK` is an unordered, unacknowledged side-channel signal
with a deadline, racing against the main seq-ordered stream.** There's no
way for the client to know, from the protocol alone, whether its ack
"counted."

**Mitigation implemented:** `WSClient.handleRawMessage` sends `TOOL_ACK`
*synchronously*, in the raw message handler, before the message even enters
the seq buffer - so the ack is sent as early as physically possible,
independent of ordering/gaps in the rest of the stream. This minimizes (but
cannot eliminate) the race.

**Proposed protocol fix:** add an explicit `TOOL_ACK_TIMEOUT` (or fold an
`ack_received: boolean` flag into `TOOL_RESULT`) so the *server* tells the
client what it observed, rather than the client inferring success from
silence. Concretely:

```
Server -> Client
TOOL_RESULT { seq, call_id, result, stream_id, ack_received: boolean }
```

If `ack_received: false`, the UI can show "result arrived before
acknowledgment was confirmed" instead of silently treating `ack_sent` as
`complete`. This makes the race observable and debuggable instead of a
silent inconsistency between client and server state.

---

# Other notable decisions

## Why Zustand

- No boilerplate (no providers, no context selectors) while still giving
  fine-grained subscriptions (`useStore((s) => s.field)`) - critical for
  avoiding full-tree re-renders when tokens stream at 30+/sec.
- Stores are plain modules (`create<T>(...)`), so non-React code (the
  `WSClient` callbacks in `useWebSocket`) can call `useXStore.getState()` and
  `.setState()`-style actions without needing to be inside a component.
- Four separate stores (connection / stream / trace / context) instead of
  one big store: each has a different update frequency (connection rarely,
  trace/stream very often, context occasionally with large payloads), and
  splitting them means a context-snapshot update never re-renders the chat
  panel and vice versa.
