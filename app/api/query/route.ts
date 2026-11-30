import { NextResponse } from 'next/server';
import { z } from 'zod';
import {
  getCommitmentsByCounterparty,
  getTotalOutstanding,
  getDueCommitments,
  getWeeklySummary,
} from '@/lib/db';
import {
  isBalanceQuery,
  isDueDateQuery,
  isWeeklySummaryQuery,
  parsePaymentAnnouncement,
} from '@/lib/parser';

export async function POST(request: Request) {
  const body: unknown = await request.json().catch(() => null);
  const parsed = z.object({ text: z.string().trim().min(1).max(5000) }).safeParse(body);
  if (!parsed.success) {
    return NextResponse.json({ error: 'valid text required' }, { status: 400 });
  }
  const { text } = parsed.data;

  // 1. Due date query: "Kal kaun paisa dene wala hai?"
  if (isDueDateQuery(text)) {
    const tomorrow = new Date();
    tomorrow.setDate(tomorrow.getDate() + 1);
    const tomorrowIso = tomorrow.toISOString().split('T')[0];

    const dueCommitments = await getDueCommitments(tomorrowIso);
    if (dueCommitments.length === 0) {
      return NextResponse.json({
        type: 'due_date_query',
        commitments: [],
        spokenResponse: 'Kal kisi ka paisa aana schedule nahi hai.',
      });
    }

    const summaryParts = dueCommitments.map(
      (c) => `${c.counterparty} se ${c.outstanding.toLocaleString('en-IN')} rupaye`
    );
    const totalDue = dueCommitments.reduce((sum, c) => sum + c.outstanding, 0);

    return NextResponse.json({
      type: 'due_date_query',
      commitments: dueCommitments,
      totalDue,
      spokenResponse: `Kal ${summaryParts.join(', ')} milne wale hain. Kul mila kar ${totalDue.toLocaleString('en-IN')} rupaye.`,
    });
  }

  // 2. Weekly summary query: "Is hafte ka hisaab sunao"
  if (isWeeklySummaryQuery(text)) {
    const summary = await getWeeklySummary();
    const cpNames = Object.keys(summary.byCounterparty);

    if (cpNames.length === 0) {
      return NextResponse.json({
        type: 'weekly_summary',
        summary,
        spokenResponse: 'Abhi is hafte koi hisaab darj nahi hai.',
      });
    }

    const details = cpNames
      .map((name) => {
        const item = summary.byCounterparty[name];
        return `${name} ke sath ${item.days} din kaam, ${item.received.toLocaleString('en-IN')} mila, aur ${item.outstanding.toLocaleString('en-IN')} rupaye baaki`;
      })
      .join('. ');

    const spokenResponse = `Is hafte ka hisaab: kul ${summary.totalDays} din kaam hua. ${summary.totalReceived.toLocaleString('en-IN')} rupaye mile, aur ${summary.totalOutstanding.toLocaleString('en-IN')} rupaye baaki hain. ${details}.`;

    return NextResponse.json({
      type: 'weekly_summary',
      summary,
      spokenResponse,
    });
  }

  // 3. Balance queries
  const isBalance = isBalanceQuery(text);
  const payment = parsePaymentAnnouncement(text);

  if (isBalance) {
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

  // 4. Payment announcements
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
