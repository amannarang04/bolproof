import { NextResponse } from 'next/server';
import { z } from 'zod';
import { computeWages } from '@/lib/parser';

const WagesSchema = z.object({
  daysWorked: z.number().int().positive(),
  dailyWage: z.number().int().positive(),
  amountReceived: z.number().int().nonnegative(),
});

export async function POST(request: Request) {
  const body: unknown = await request.json().catch(() => null);
  const parsed = WagesSchema.safeParse(body);
  if (!parsed.success) {
    return NextResponse.json({ error: 'valid wage values required' }, { status: 400 });
  }

  return NextResponse.json(computeWages(
    parsed.data.daysWorked,
    parsed.data.dailyWage,
    parsed.data.amountReceived
  ));
}
