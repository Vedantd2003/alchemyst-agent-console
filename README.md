# Alchemyst Agent Console

A Next.js 14+ (App Router) console for a streaming AI agent over WebSockets.
It renders token-by-token responses, freezes the transcript cleanly around
mid-stream tool calls, shows a live trace timeline of every protocol message,
and inspects agent context snapshots with a diff view - all while surviving
dropped connections, out-of-order/duplicate messages, and 500KB context
payloads.

## Architecture summary

The WebSocket connection is driven by an explicit finite state machine
(`src/lib/websocket/state-machine.ts`, a pure reducer) fed by a min-heap
`SeqBuffer` (`src/lib/websocket/seq-buffer.ts`) that reorders, deduplicates,
and gap-buffers incoming messages before they ever reach application state.
`WSClient` (`src/lib/websocket/client.ts`) owns the raw socket, answers
`PING`/`TOOL_CALL` immediately (ahead of seq ordering, to meet the 3s/2s
deadlines), and on reconnect sends `RESUME { last_seq }` as the very first
message using the highest **acked** (store-applied) seq, not just the highest
received. Four Zustand stores (connection, stream, trace, context) hold all
application state; React components subscribe to thin slices so 30+
tokens/sec don't cause full-tree re-renders.

## State machine

```
                         CONNECT
   DISCONNECTED ───────────────────────▶ CONNECTING
        ▲                                     │
        │ DISCONNECT (any state)              │ CONNECTED
        │                                      ▼
        │                               ┌─────────────┐
        │                  ┌───────────▶│  CONNECTED  │◀───────────────┐
        │                  │ STREAM_END │             │                │
        │                  │            └──────┬──────┘                │
        │                  │                   │ TOKEN                  │
        │                  │                   ▼                        │
        │                  │            ┌─────────────┐                 │
        │                  │            │  STREAMING  │                 │
        │                  │            └──────┬──────┘                 │
        │                  │     TOOL_CALL      │ TOKEN (self-loop)      │
        │                  │                    ▼                        │
        │                  │           ┌──────────────────┐              │
        │                  └───────────│ TOOL_CALL_PENDING │             │
        │                    TOOL_RESULT└──────────────────┘             │
        │                                                                │
        │   DROP (from CONNECTED / STREAMING / TOOL_CALL_PENDING /       │
        │         CONNECTING / RESUMING)                                 │
        │                  │                                             │
        │                  ▼                                             │
        │           ┌──────────────┐   RECONNECT_SUCCESS  ┌──────────┐   │
        │           │ RECONNECTING │─────────────────────▶│ RESUMING │───┘
        │           └──────┬───────┘                      └────┬─────┘
        │                  │ DROP (attempt+1, backoff)          │ RESUMED
        │                  └─────────────────┐                  │
        │                                     ▼                  │
        └─────────────────────────────────────────────────────────
```

Backoff schedule while `RECONNECTING`: `500ms, 1s, 2s, 4s, 8s`, capped at
`10s` (`backoffDelay()` in `client.ts`). On socket open while
`RECONNECTING`, the client sends `RESUME { last_seq: seqBuffer.getLastProcessed() }`
**before** anything else, then moves `RESUMING -> CONNECTED` (or directly to
`STREAMING`/`TOOL_CALL_PENDING` if replayed events arrive first).

## Running locally

Requires Node 18+.

### 1. Agent server (mock backend)

```bash
cd agent-server
npm install
npm start            # normal mode, ws://localhost:4747/ws
# or
npm run chaos        # chaos mode: drops, reordering, dup seq, corrupt PINGs, 500KB snapshots
```

`GET http://localhost:4747/log` returns a rolling log of heartbeat/tool-ack
timing for verifying the 3s/2s deadlines.

### 2. Next.js app

```bash
npm install
cp .env.example .env.local   # OPENROUTER_API_KEY optional
npm run dev                  # http://localhost:3000
```

### 3. Tests

```bash
npm test
```

## Build & run (production)

```bash
npm install
npm run build
npm run start
```

## Screenshots

> _Add screenshots here:_

- `docs/screenshot-stream-tool-call.png` - streamed response with a mid-
  stream tool call (frozen text + tool card + live tail)
- `docs/screenshot-trace-timeline.png` - trace timeline with batched token
  rows and a linked TOOL_CALL/TOOL_RESULT pair
- `docs/screenshot-context-diff.png` - context inspector showing a diff
  between two snapshots

## Project layout

See `alchemyst_claude_code_prompt.md` for the full spec this implements, and
`DECISIONS.md` for the architectural Q&A (seq buffer complexity, layout-shift
prevention, reconnect semantics, scaling to 50 streams / 50k tokens, and the
TOOL_ACK race condition).
