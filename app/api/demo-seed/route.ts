import { NextResponse } from 'next/server';
import { createCommitment, updateCommitmentStatus } from '@/lib/db';

export async function POST() {
  const tomorrow = new Date();
  tomorrow.setDate(tomorrow.getDate() + 1);
  const tomorrowIso = tomorrow.toISOString().split('T')[0];

  const nextWeek = new Date();
  nextWeek.setDate(nextWeek.getDate() + 7);
  const nextWeekIso = nextWeek.toISOString().split('T')[0];

  // 1. Standard commitment with promised due date
  const id1 = await createCommitment({
    counterparty: 'Ramesh Seth',
    days_worked: 12,
    daily_wage: 800,
    amount_received: 4000,
    earned: 9600,
    outstanding: 5600,
    raw_text: 'Ramesh seth ke yahan 12 din kaam kiya 800 roz, kal 4000 mila, baaki kal denge',
    due_date: tomorrowIso,
  });

  // 2. Disputed commitment (Employer raised dispute over days)
  const id2 = await createCommitment({
    counterparty: 'Sharma Contractor',
    days_worked: 15,
    daily_wage: 750,
    amount_received: 3000,
    earned: 11250,
    outstanding: 8250,
    raw_text: 'Sharma thekedar ke yahan 15 din kaam kiya, 750 roz, 3000 advance mila',
    due_date: nextWeekIso,
    negotiationOffers: [850, 700, 750],
  });

  await updateCommitmentStatus({
    id: id2,
    action: 'correct',
    reason: '12 din kaam hua tha, 3 din barish ki wajah se site band thi',
    correction: {
      daysWorked: 12,
      dailyWage: 750,
      amountReceived: 3000,
    },
  });

  // 3. Negotiated & Acknowledged agreement with rate ladder
  const id3 = await createCommitment({
    counterparty: 'Sunil Malik',
    days_worked: 8,
    daily_wage: 850,
    amount_received: 6800,
    earned: 6800,
    outstanding: 0,
    raw_text: 'Sunil seth se 900 maanga, 800 bola, phir 850 pe maane, poora hisaab chukta ho gaya',
    negotiationOffers: [900, 800, 850],
  });

  await updateCommitmentStatus({
    id: id3,
    action: 'accept',
  });

  return NextResponse.json({
    success: true,
    seeded: [id1, id2, id3],
    message: 'Demo commitments loaded successfully (1 due tomorrow, 1 disputed with discrepancy, 1 settled with negotiation ladder)',
  });
}
