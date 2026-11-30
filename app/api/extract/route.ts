import { NextResponse } from 'next/server';
import { z } from 'zod';
import { parseHinglish, computeWages } from '@/lib/parser';

const ExtractSchema = z.object({
  counterparty: z.string().nullable(),
  daysWorked: z.number().int().nonnegative().nullable(),
  dailyWage: z.number().int().nonnegative().nullable(),
  amountReceived: z.number().int().nonnegative().nullable(),
  missingFields: z.array(z.string()),
  confidence: z.enum(['high', 'medium', 'low']),
});

async function tryGemini(text: string) {
  const apiKey = process.env.GEMINI_API_KEY;
  if (!apiKey) return null;
  try {
    const { GoogleGenerativeAI } = await import('@google/generative-ai');
    const genai = new GoogleGenerativeAI(apiKey);
    const model = genai.getGenerativeModel({ model: 'gemini-1.5-flash' });

    const prompt = `You are a wage-agreement parser for Indian informal workers. 
Extract from this Hinglish/Hindi/English text the following fields.
Return ONLY valid JSON. Never invent values. Use null for absent fields.

Text: "${text}"

JSON schema:
{
  "counterparty": string | null,     // employer/contractor name
  "daysWorked": number | null,       // days worked
  "dailyWage": number | null,        // daily rate in rupees
  "amountReceived": number | null,   // amount already received
  "missingFields": string[],         // list of null field names
  "confidence": "high" | "medium" | "low"
}`;

    const response = await model.generateContent(prompt);
    const rawText = response.response.text();
    const jsonMatch = rawText.match(/\{[\s\S]*\}/);
    if (!jsonMatch) return null;
    const parsed = JSON.parse(jsonMatch[0]);
    const extracted = ExtractSchema.parse(parsed);
    const counterparty = extracted.counterparty?.trim() || null;
    const missingFields = (
      ['counterparty', 'daysWorked', 'dailyWage', 'amountReceived'] as const
    ).filter((field) => (
      field === 'counterparty' ? counterparty === null : extracted[field] === null
    ));
    const foundFields = 4 - missingFields.length;

    return {
      ...extracted,
      counterparty,
      missingFields,
      confidence: foundFields === 4 ? 'high' as const : foundFields >= 2 ? 'medium' as const : 'low' as const,
    };
  } catch {
    // A missing, malformed, or unavailable Gemini response uses the local parser.
    return null;
  }
}

export async function POST(request: Request) {
  const body: unknown = await request.json().catch(() => null);
  const requestSchema = z.object({ text: z.string().trim().min(1).max(5000) });
  const requestData = requestSchema.safeParse(body);
  if (!requestData.success) {
    return NextResponse.json({ error: 'valid text required' }, { status: 400 });
  }

  // Try Gemini first; fall back to rule-based parser
  const geminiResult = await tryGemini(requestData.data.text);
  const result = geminiResult ?? parseHinglish(requestData.data.text);
  const parserUsed = geminiResult ? 'gemini' : 'offline_rule_based';

  // Compute math server-side
  const daysWorked = result.daysWorked;
  const dailyWage = result.dailyWage;
  const amountReceived = result.amountReceived;

  let earned: number | null = null;
  let outstanding: number | null = null;
  if (daysWorked !== null && dailyWage !== null && amountReceived !== null) {
    const math = computeWages(daysWorked, dailyWage, amountReceived);
    earned = math.earned;
    outstanding = math.outstanding;
  }

  return NextResponse.json({ ...result, earned, outstanding, parserUsed });
}
