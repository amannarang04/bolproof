import { describe, it, expect } from 'vitest';
import {
  createCommitment,
  getCommitment,
  getEventsForCommitment,
  verifyEventChain,
  getDueCommitments,
  getWeeklySummary,
} from '../lib/db';
import { parseDueDate, isDueDateQuery, isWeeklySummaryQuery } from '../lib/parser';

describe('Item 5: Tamper-evident history (SHA-256 hash chain)', () => {
  it('creates valid hash chain for new commitment events', async () => {
    const id = await createCommitment({
      counterparty: 'Anil Construction',
      days_worked: 5,
      daily_wage: 600,
      amount_received: 1000,
      earned: 3000,
      outstanding: 2000,
      raw_text: 'Anil ke sath 5 din kaam 600 roz',
    });

    const events = await getEventsForCommitment(id);
    expect(events.length).toBeGreaterThanOrEqual(1);

    const verification = verifyEventChain(events);
    expect(verification.valid).toBe(true);
    expect(events[0].hash).toBeDefined();
    expect(events[0].prev_hash).toBeNull();
  });

  it('detects tampering if an event hash is altered', async () => {
    const id = await createCommitment({
      counterparty: 'Anil Construction',
      days_worked: 5,
      daily_wage: 600,
      amount_received: 1000,
      earned: 3000,
      outstanding: 2000,
      raw_text: 'Anil ke sath 5 din kaam 600 roz',
    });

    const events = await getEventsForCommitment(id);
    // Tamper with details
    const tamperedEvents = events.map((e, idx) =>
      idx === 0 ? { ...e, details: '{"counterparty":"Tampered Hacker"}' } : e
    );

    const verification = verifyEventChain(tamperedEvents);
    expect(verification.valid).toBe(false);
  });
});

describe('Item 6: Due dates parsing and query', () => {
  it('parses "kal" into next day ISO date', () => {
    const base = new Date('2026-11-30T10:00:00Z');
    const parsed = parseDueDate('Kal baki paisa milne wala hai', base);
    expect(parsed).not.toBeNull();
    expect(parsed?.iso).toBe('2026-12-01');
    expect(parsed?.label).toContain('Kal');
  });

  it('parses "parso" into +2 days ISO date', () => {
    const base = new Date('2026-11-30T10:00:00Z');
    const parsed = parseDueDate('Parso 2000 denge', base);
    expect(parsed).not.toBeNull();
    expect(parsed?.iso).toBe('2026-12-02');
  });

  it('parses "agle hafte" into +7 days ISO date', () => {
    const base = new Date('2026-11-30T10:00:00Z');
    const parsed = parseDueDate('Agle hafte baaki hisaab hoga', base);
    expect(parsed).not.toBeNull();
    expect(parsed?.iso).toBe('2026-12-07');
  });

  it('detects due date voice query', () => {
    expect(isDueDateQuery('Kal kaun paisa dene wala hai?')).toBe(true);
    expect(isDueDateQuery('kal kisse paisa milna hai')).toBe(true);
    expect(isDueDateQuery('Mera kitna paisa baaki hai?')).toBe(false);
  });
});

describe('Item 7: Weekly summary voice query', () => {
  it('detects weekly summary query', () => {
    expect(isWeeklySummaryQuery('Is hafte ka hisaab sunao')).toBe(true);
    expect(isWeeklySummaryQuery('poore hafte ka hisaab')).toBe(true);
    expect(isWeeklySummaryQuery('weekly summary')).toBe(true);
    expect(isWeeklySummaryQuery('Maine 5 din kaam kiya')).toBe(false);
  });

  it('computes DB weekly summary correctly', async () => {
    const summary = await getWeeklySummary();
    expect(summary).toBeDefined();
    expect(typeof summary.totalDays).toBe('number');
    expect(typeof summary.totalReceived).toBe('number');
    expect(typeof summary.totalOutstanding).toBe('number');
    expect(typeof summary.byCounterparty).toBe('object');
  });
});
