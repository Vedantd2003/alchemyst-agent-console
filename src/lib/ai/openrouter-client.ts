import { parseJson } from '@/types/escape-hatch';

const OPENROUTER_BASE = 'https://openrouter.ai/api/v1';
const MODEL = process.env.OPENROUTER_MODEL || 'nvidia/nemotron-nano-9b-v2:free';

export function isAiEnabled(): boolean {
  return !!process.env.OPENROUTER_API_KEY;
}

/**
 * Streams a chat completion from OpenRouter, parsing SSE chunks manually
 * (no SDK). Yields incremental text deltas as they arrive.
 */
export async function* streamCompletion(prompt: string): AsyncGenerator<string> {
  const apiKey = process.env.OPENROUTER_API_KEY;
  if (!apiKey) return;

  const res = await fetch(`${OPENROUTER_BASE}/chat/completions`, {
    method: 'POST',
    headers: {
      Authorization: `Bearer ${apiKey}`,
      'Content-Type': 'application/json',
      'HTTP-Referer': 'http://localhost:3000',
      'X-Title': 'Alchemyst Agent Console',
    },
    body: JSON.stringify({
      model: MODEL,
      stream: true,
      messages: [{ role: 'user', content: prompt }],
    }),
  });

  if (!res.ok || !res.body) {
    throw new Error(`OpenRouter request failed: ${res.status} ${res.statusText}`);
  }

  const reader = res.body.getReader();
  const decoder = new TextDecoder();
  let buffer = '';

  for (;;) {
    const { done, value } = await reader.read();
    if (done) break;

    buffer += decoder.decode(value, { stream: true });
    const lines = buffer.split('\n');
    buffer = lines.pop() ?? '';

    for (const line of lines) {
      const trimmed = line.trim();
      if (!trimmed.startsWith('data:')) continue;

      const data = trimmed.slice('data:'.length).trim();
      if (data === '[DONE]') return;

      try {
        const json = parseJson(data);
        const delta: unknown = json?.choices?.[0]?.delta?.content;
        if (typeof delta === 'string' && delta.length > 0) {
          yield delta;
        }
      } catch {
        // ignore malformed SSE chunk
      }
    }
  }
}

async function complete(prompt: string): Promise<string> {
  let result = '';
  for await (const chunk of streamCompletion(prompt)) {
    result += chunk;
  }
  return result.trim();
}

/**
 * Tool call result summarizer - generates a human-readable one-line summary
 * for a TOOL_RESULT payload.
 */
export async function summarizeToolResult(
  toolName: string,
  args: Record<string, unknown>,
  result: Record<string, unknown>
): Promise<string> {
  const prompt = [
    `A tool named "${toolName}" was called with arguments:`,
    JSON.stringify(args),
    'It returned this result:',
    JSON.stringify(result),
    'In one short sentence, summarize what happened in plain English.',
  ].join('\n');

  return complete(prompt);
}

/**
 * Error explainer - explains an ERROR event in plain English given recent
 * conversation context.
 */
export async function explainError(code: string, message: string, recentContext: string): Promise<string> {
  const prompt = [
    `An error occurred with code "${code}" and message "${message}".`,
    'Recent context leading up to the error:',
    recentContext,
    'In one or two short sentences, explain in plain English what likely went wrong and what the user could do.',
  ].join('\n');

  return complete(prompt);
}

/**
 * Context snapshot insight - one-line "agent is currently working on X" summary.
 */
export async function summarizeContext(contextData: Record<string, unknown>): Promise<string> {
  const prompt = [
    'Here is a snapshot of an AI agent\'s working context/state:',
    JSON.stringify(contextData),
    'In one short sentence starting with "Agent is currently...", summarize what the agent is working on.',
  ].join('\n');

  return complete(prompt);
}
