import { NextResponse } from 'next/server';
import { z } from 'zod';
import { addPayment, getPaymentsForCommitment, getCommitment } from '@/lib/db';

const PaymentSchema = z.object({
  amount: z.number().int().positive(),
  note: z.string().max(500).optional(),
  idempotencyKey: z.string().uuid(),
});

function parseCommitmentId(id: string): number | null {
  const parsed = Number(id);
  return Number.isSafeInteger(parsed) && parsed > 0 ? parsed : null;
}

export async function GET(
  _request: Request,
  { params }: { params: Promise<{ id: string }> }
) {
  const { id } = await params;
  const commitmentId = parseCommitmentId(id);
  if (commitmentId === null) {
    return NextResponse.json({ error: 'invalid commitment id' }, { status: 400 });
  }
  const commitment = await getCommitment(commitmentId);
  if (!commitment) {
    return NextResponse.json({ error: 'commitment not found' }, { status: 404 });
  }
  const payments = await getPaymentsForCommitment(commitmentId);
  return NextResponse.json({ commitment, payments });
}

export async function POST(
  request: Request,
  { params }: { params: Promise<{ id: string }> }
) {
  const { id } = await params;
  const commitmentId = parseCommitmentId(id);
  if (commitmentId === null) {
    return NextResponse.json({ error: 'invalid commitment id' }, { status: 400 });
  }
  if (!(await getCommitment(commitmentId))) {
    return NextResponse.json({ error: 'commitment not found' }, { status: 404 });
  }
  const body: unknown = await request.json().catch(() => null);
  const parsed = PaymentSchema.safeParse(body);
  if (!parsed.success) {
    return NextResponse.json({ error: 'valid payment details required' }, { status: 400 });
  }

  const paymentId = await addPayment({
    commitment_id: commitmentId,
    amount: parsed.data.amount,
    note: parsed.data.note,
    idempotency_key: parsed.data.idempotencyKey,
  });
  const commitment = await getCommitment(commitmentId);
  const payments = await getPaymentsForCommitment(commitmentId);
  return NextResponse.json({ paymentId, commitment, payments }, { status: 201 });
}
