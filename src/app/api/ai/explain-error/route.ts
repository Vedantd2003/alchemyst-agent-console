import { NextResponse } from 'next/server';
import { explainError, isAiEnabled } from '@/lib/ai/openrouter-client';

interface RequestBody {
  code: string;
  message: string;
  recentContext: string;
}

export async function POST(req: Request) {
  if (!isAiEnabled()) {
    return NextResponse.json({ enabled: false, explanation: null });
  }

  const body = (await req.json()) as RequestBody;

  try {
    const explanation = await explainError(body.code, body.message, body.recentContext);
    return NextResponse.json({ enabled: true, explanation });
  } catch {
    return NextResponse.json({ enabled: true, explanation: null, error: 'AI request failed' }, { status: 502 });
  }
}
