import { NextResponse } from 'next/server';
import { z } from 'zod';
import { getCommitmentsByCounterparty, getTotalOutstanding } from '@/lib/db';
import { isBalanceQuery, parsePaymentAnnouncement } from '@/lib/parser';

export async function POST(request: Request) {
  const body: unknown = await request.json().catch(() => null);
  const parsed = z.object({ text: z.string().trim().min(1).max(5000) }).safeParse(body);
  if (!parsed.success) {
    return NextResponse.json({ error: 'valid text required' }, { status: 400 });
  }
  const { text } = parsed.data;

  const isBalance = isBalanceQuery(text);
  const payment = parsePaymentAnnouncement(text);

  if (isBalance) {
    // Extract optional name
    const nameMatch = text.match(/(\w+)\s+se\s+kitne/i);
    if (nameMatch && nameMatch[1]) {
      const name = nameMatch[1];
      const commitments = await getCommitmentsByCounterparty(name);
      const total = commitments.reduce((sum, c) => sum + c.outstanding, 0);
      return NextResponse.json({
        type: 'balance_by_name',
        name,
        commitments,
        total,
        spokenResponse: `${name} se ${total.toLocaleString('en-IN')} rupaye lene hain.`,
      });
    } else {
      const total = await getTotalOutstanding();
      return NextResponse.json({
        type: 'balance_total',
        total,
        spokenResponse: `Aapka total ${total.toLocaleString('en-IN')} rupaye baaki hai.`,
      });
    }
  }

  if (payment) {
    return NextResponse.json({
      type: 'payment_intent',
      payer: payment.payer,
      amount: payment.amount,
      spokenResponse: `${payment.payer} ne ${payment.amount.toLocaleString('en-IN')} rupaye diye. Confirm karein?`,
    });
  }

  return NextResponse.json({ type: 'unknown' });
}
