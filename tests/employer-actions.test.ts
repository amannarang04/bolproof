import { describe, it, expect, beforeEach } from 'vitest';
import {
  createCommitment,
  getCommitment,
  updateCommitmentStatus,
  getEventsForCommitment,
  addPayment,
} from '../lib/db';

describe('Employer action & event ledger', () => {
  let commitmentId: number;

  beforeEach(async () => {
    commitmentId = await createCommitment({
      counterparty: 'Sharma Contractor',
      days_worked: 10,
      daily_wage: 700,
      amount_received: 2000,
      earned: 7000,
      outstanding: 5000,
      raw_text: 'Sharma ji ke sath 10 din kaam kiya 700 roz 2000 mila',
    });
  });

  it('initial commitment has self-reported status and created event', async () => {
    const c = await getCommitment(commitmentId);
    expect(c).not.toBeNull();
    expect(c?.status).toBe('self-reported');
    expect(c?.outstanding).toBe(5000);

    const events = await getEventsForCommitment(commitmentId);
    expect(events.length).toBeGreaterThanOrEqual(1);
    expect(events[0].event_type).toBe('created');
    expect(events[0].actor).toBe('worker');
  });

  it('employer can accept and set status to Acknowledged', async () => {
    const updated = await updateCommitmentStatus({
      id: commitmentId,
      action: 'accept',
    });

    expect(updated.status).toBe('Acknowledged');

    const events = await getEventsForCommitment(commitmentId);
    const ackEvent = events.find((e) => e.event_type === 'acknowledged');
    expect(ackEvent).toBeDefined();
    expect(ackEvent?.actor).toBe('employer');
  });

  it('employer can dispute with reason and set status to Disputed', async () => {
    const updated = await updateCommitmentStatus({
      id: commitmentId,
      action: 'dispute',
      reason: '2 din barish ki wajah se kaam nahi hua tha',
    });

    expect(updated.status).toBe('Disputed');

    const events = await getEventsForCommitment(commitmentId);
    const disputeEvent = events.find((e) => e.event_type === 'disputed');
    expect(disputeEvent).toBeDefined();
    expect(disputeEvent?.actor).toBe('employer');
    expect(disputeEvent?.details).toContain('barish');
  });

  it('employer can correct terms and acknowledge', async () => {
    const updated = await updateCommitmentStatus({
      id: commitmentId,
      action: 'correct',
      reason: '8 din kaam hua tha, 700 roz, 2000 advance',
      correction: {
        daysWorked: 8,
        dailyWage: 700,
        amountReceived: 2000,
      },
    });

    expect(updated.status).toBe('Acknowledged');
    expect(updated.days_worked).toBe(8);
    expect(updated.daily_wage).toBe(700);
    expect(updated.earned).toBe(5600); // 8 * 700
    expect(updated.outstanding).toBe(3600); // 5600 - 2000

    const events = await getEventsForCommitment(commitmentId);
    const correctEvent = events.find((e) => e.event_type === 'corrected');
    expect(correctEvent).toBeDefined();
    expect(correctEvent?.actor).toBe('employer');
  });

  it('logs payment_added events in the event history', async () => {
    const paymentId = await addPayment({
      commitment_id: commitmentId,
      amount: 1000,
      note: 'UPI cash payment',
      idempotency_key: 'test-event-ledger-key-' + Date.now(),
    });

    expect(paymentId).toBeGreaterThan(0);
    const events = await getEventsForCommitment(commitmentId);
    const payEvent = events.find((e) => e.event_type === 'payment_added');
    expect(payEvent).toBeDefined();
    expect(payEvent?.actor).toBe('worker');
    expect(payEvent?.details).toContain('1000');
  });
});
