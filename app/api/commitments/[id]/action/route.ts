import { NextResponse } from 'next/server';
import { z } from 'zod';
import { getCommitment, updateCommitmentStatus, getEventsForCommitment, getPaymentsForCommitment } from '@/lib/db';

const ActionSchema = z.object({
  action: z.enum(['accept', 'dispute', 'correct']),
  reason: z.string().max(1000).optional(),
  correction: z
    .object({
      daysWorked: z.number().int().positive().optional(),
      dailyWage: z.number().int().positive().optional(),
      amountReceived: z.number().int().nonnegative().optional(),
    })
    .optional(),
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

  const [events, payments] = await Promise.all([
    getEventsForCommitment(commitmentId),
    getPaymentsForCommitment(commitmentId),
  ]);

  return NextResponse.json({ commitment, events, payments });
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

  const commitment = await getCommitment(commitmentId);
  if (!commitment) {
    return NextResponse.json({ error: 'commitment not found' }, { status: 404 });
  }

  const body: unknown = await request.json().catch(() => null);
  const parsed = ActionSchema.safeParse(body);
  if (!parsed.success) {
    return NextResponse.json({ error: 'valid action details required' }, { status: 400 });
  }

  try {
    const updatedCommitment = await updateCommitmentStatus({
      id: commitmentId,
      action: parsed.data.action,
      reason: parsed.data.reason,
      correction: parsed.data.correction,
    });
    const events = await getEventsForCommitment(commitmentId);

    return NextResponse.json({ commitment: updatedCommitment, events });
  } catch (error) {
    return NextResponse.json(
      { error: error instanceof Error ? error.message : 'failed to update commitment' },
      { status: 500 }
    );
  }
}
