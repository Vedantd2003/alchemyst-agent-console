import { NextResponse } from 'next/server';
import { isAiEnabled, summarizeToolResult } from '@/lib/ai/openrouter-client';

interface RequestBody {
  toolName: string;
  args: Record<string, unknown>;
  result: Record<string, unknown>;
}

export async function POST(req: Request) {
  if (!isAiEnabled()) {
    return NextResponse.json({ enabled: false, summary: null });
  }

  const body = (await req.json()) as RequestBody;

  try {
    const summary = await summarizeToolResult(body.toolName, body.args, body.result);
    return NextResponse.json({ enabled: true, summary });
  } catch {
    return NextResponse.json({ enabled: true, summary: null, error: 'AI request failed' }, { status: 502 });
  }
}
