import { describe, it, expect } from 'vitest';
import { listCommitments, getDiscrepancyComparison, getEventsForCommitment } from '../lib/db';
import { POST } from '../app/api/demo-seed/route';

describe('Item 10: Demo Data Seeding', () => {
  it('seeds 3 realistic commitments (disputed with discrepancy, promised due date, and negotiation ladder)', async () => {
    const res = await POST();
    expect(res.status).toBe(200);
    const body = await res.json();
    expect(body.success).toBe(true);
    expect(body.seeded.length).toBe(3);

    const commitments = await listCommitments();
    expect(commitments.length).toBeGreaterThanOrEqual(3);

    // 1. Verify disputed commitment with discrepancy
    const disputed = commitments.find((c) => c.status === 'Corrected - awaiting worker');
    expect(disputed).toBeDefined();
    if (disputed) {
      const discrepancy = await getDiscrepancyComparison(disputed.id);
      expect(discrepancy?.hasDiscrepancy).toBe(true);
      expect(discrepancy?.workerClaim.daysWorked).not.toEqual(discrepancy?.employerVersion.daysWorked);
      expect(Math.abs(discrepancy?.difference.outstandingDiff || 0)).toBeGreaterThan(0);
      expect(discrepancy?.note).toBe('BolProof does not decide who is right');
    }

    // 2. Verify promised due date commitment
    const withDueDate = commitments.find((c) => c.due_date !== null && c.due_date !== undefined);
    expect(withDueDate).toBeDefined();

    // 3. Verify negotiation ladder commitment
    const negotiation = commitments.find((c) => c.raw_text.includes('maanga'));
    expect(negotiation).toBeDefined();
    if (negotiation) {
      const events = await getEventsForCommitment(negotiation.id);
      const negEvent = events.find((e) => e.event_type === 'negotiation_offer');
      expect(negEvent).toBeDefined();
    }
  });
});
