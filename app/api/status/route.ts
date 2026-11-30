import { NextResponse } from 'next/server';

export async function GET() {
  const hasKey = Boolean(process.env.GEMINI_API_KEY && process.env.GEMINI_API_KEY.trim().length > 0);
  return NextResponse.json({
    geminiConfigured: hasKey,
    parserMode: hasKey ? 'gemini_with_offline_fallback' : 'offline_rule_based',
    message: hasKey
      ? 'Gemini API active'
      : 'key not set, using offline parser',
  });
}
