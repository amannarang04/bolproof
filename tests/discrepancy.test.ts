import { describe, it, expect } from 'vitest';
import {
  createCommitment,
  getCommitment,
  updateCommitmentStatus,
  getDiscrepancyComparison,
} from '../lib/db';

describe('Item 1: Discrepancy flow', () => {
  it('sets status to "Corrected - awaiting worker" when employer corrects values', async () => {
    const commitmentId = await createCommitment({
      counterparty: 'Verma Ji',
      days_worked: 12,
      daily_wage: 800,
      amount_received: 4000,
      earned: 9600,
      outstanding: 5600,
      raw_text: 'Verma ji ke sath 12 din kaam kiya 800 roz 4000 mila',
    });

    const updated = await updateCommitmentStatus({
      id: commitmentId,
      action: 'correct',
      reason: '10 din hi kaam hua tha, 2 din barish thi',
      correction: {
        daysWorked: 10,
        dailyWage: 800,
        amountReceived: 4000,
      },
    });

    expect(updated.status).toBe('Corrected - awaiting worker');

    const discrepancy = await getDiscrepancyComparison(commitmentId);
    expect(discrepancy).not.toBeNull();
    expect(discrepancy?.hasDiscrepancy).toBe(true);
    expect(discrepancy?.note).toBe('BolProof does not decide who is right');

    // Worker claim
    expect(discrepancy?.workerClaim.daysWorked).toBe(12);
    expect(discrepancy?.workerClaim.outstanding).toBe(5600);

    // Employer version
    expect(discrepancy?.employerVersion.daysWorked).toBe(10);
    expect(discrepancy?.employerVersion.earned).toBe(8000);
    expect(discrepancy?.employerVersion.outstanding).toBe(4000);

    // Backend-computed differences
    expect(discrepancy?.difference.daysDiff).toBe(2);
    expect(discrepancy?.difference.outstandingDiff).toBe(1600);
  });

  it('worker can accept employer correction and set status to Acknowledged', async () => {
    const commitmentId = await createCommitment({
      counterparty: 'Verma Ji',
      days_worked: 12,
      daily_wage: 800,
      amount_received: 4000,
      earned: 9600,
      outstanding: 5600,
      raw_text: 'Verma ji ke sath 12 din kaam',
    });

    await updateCommitmentStatus({
      id: commitmentId,
      action: 'correct',
      reason: '10 din ka hisab tha',
      correction: {
        daysWorked: 10,
        dailyWage: 800,
        amountReceived: 4000,
      },
    });

    const accepted = await updateCommitmentStatus({
      id: commitmentId,
      action: 'worker_accept_correction',
    });

    expect(accepted.status).toBe('Acknowledged');
    expect(accepted.days_worked).toBe(10);
    expect(accepted.outstanding).toBe(4000);
  });

  it('worker can keep disputing employer correction', async () => {
    const commitmentId = await createCommitment({
      counterparty: 'Verma Ji',
      days_worked: 12,
      daily_wage: 800,
      amount_received: 4000,
      earned: 9600,
      outstanding: 5600,
      raw_text: 'Verma ji ke sath 12 din kaam',
    });

    await updateCommitmentStatus({
      id: commitmentId,
      action: 'correct',
      correction: { daysWorked: 10 },
    });

    const disputed = await updateCommitmentStatus({
      id: commitmentId,
      action: 'worker_dispute_correction',
      reason: 'Nahi, poore 12 din kaam kiya tha',
    });

    expect(disputed.status).toBe('Disputed');
  });
});
