// This is the ONLY file in the project permitted to use `any`.
//
// JSON.parse() and structurally-unknown third-party payloads (raw WebSocket
// frames, arbitrary tool args/results, context snapshot data) are not
// expressible as a concrete type without lying about their shape. Rather than
// scatter `any` (or `@ts-ignore`) across the codebase, every such value is
// funneled through `JsonValue`/`Json` here and immediately narrowed by the
// caller (see src/types/protocol.ts type guards).

// eslint-disable-next-line @typescript-eslint/no-explicit-any
export type Json = any;

export function parseJson(text: string): Json {
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  return JSON.parse(text) as any;
}
