import { NextResponse } from 'next/server';
import { z } from 'zod';
import {
  createCommitment,
  listCommitments,
  getTotalOutstanding,
} from '@/lib/db';
import { computeWages } from '@/lib/parser';

const CommitmentSchema = z.object({
  counterparty: z.string().trim().min(1).max(120),
  daysWorked: z.number().int().positive(),
  dailyWage: z.number().int().positive(),
  amountReceived: z.number().int().nonnegative(),
  rawText: z.string().max(5000),
  dueDate: z.string().nullable().optional(),
  negotiationOffers: z.array(z.number().int().positive()).optional(),
});

export async function GET() {
  const [commitments, totalOutstanding] = await Promise.all([
    listCommitments(),
    getTotalOutstanding(),
  ]);
  return NextResponse.json({ commitments, totalOutstanding });
}

export async function POST(request: Request) {
  const body: unknown = await request.json().catch(() => null);
  const parsed = CommitmentSchema.safeParse(body);
  if (!parsed.success) {
    return NextResponse.json({ error: 'valid commitment details required' }, { status: 400 });
  }

  const { earned, outstanding } = computeWages(
    parsed.data.daysWorked,
    parsed.data.dailyWage,
    parsed.data.amountReceived
  );

  const id = await createCommitment({
    counterparty: parsed.data.counterparty,
    days_worked: parsed.data.daysWorked,
    daily_wage: parsed.data.dailyWage,
    amount_received: parsed.data.amountReceived,
    earned,
    outstanding,
    raw_text: parsed.data.rawText,
    due_date: parsed.data.dueDate ?? null,
    negotiationOffers: parsed.data.negotiationOffers,
  });

  return NextResponse.json({ id, earned, outstanding }, { status: 201 });
}
