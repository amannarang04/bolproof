import { describe, it, expect } from 'vitest';
import { parseHinglish, parseNegotiationOffers } from '../lib/parser';

describe('Item 2: Negotiation offer ladder', () => {
  it('detects multiple rate offers and extracts only the final agreed value', () => {
    const text = 'Maine 5 din kaam kiya, 900 maanga, 800 bola, phir 850 pe maane, aur 2000 mila';
    const result = parseHinglish(text);

    expect(result.negotiationOffers).toEqual([900, 800, 850]);
    expect(result.dailyWage).toBe(850);
    expect(result.daysWorked).toBe(5);
    expect(result.amountReceived).toBe(2000);
    expect(result.needsNegotiationClarification).toBe(false);
  });

  it('detects 2 offers and picks the final agreed value', () => {
    const negotiation = parseNegotiationOffers('Pehle 1000 bola, par 900 tay hua');
    expect(negotiation.offers).toEqual([1000, 900]);
    expect(negotiation.agreedRate).toBe(900);
    expect(negotiation.needsClarification).toBe(false);
  });

  it('flags needsClarification if an offer is mentioned without agreement', () => {
    const negotiation = parseNegotiationOffers('Maine unse 900 maanga tha');
    expect(negotiation.needsClarification).toBe(true);
    expect(negotiation.agreedRate).toBeNull();
  });

  it('computes wages correctly with negotiated final rate', () => {
    const text = 'Ramesh ke sath 10 din kaam kiya, 800 maanga 700 bola 750 pe maane, 2000 mila';
    const result = parseHinglish(text);
    expect(result.dailyWage).toBe(750);
    expect(result.daysWorked).toBe(10);
    expect(result.amountReceived).toBe(2000);
  });
});
