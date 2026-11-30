import { describe, it, expect } from 'vitest';
import {
  parseHinglish,
  computeWages,
  isBalanceQuery,
  parsePaymentAnnouncement,
  parseSpokenNumber,
} from '../lib/parser';

// ===========================================================================
// PARSER TESTS – 25+ Hinglish utterances
// ===========================================================================

describe('parseHinglish – wage extraction', () => {
  it('1. canonical example with all fields', () => {
    const r = parseHinglish(
      'Maine 12 din kaam kiya, 800 rupaye roz ke hisaab se, par sirf 5 din ka paisa mila.'
    );
    expect(r.daysWorked).toBe(12);
    expect(r.dailyWage).toBe(800);
    // 5 din * 800 = 4000
    expect(r.amountReceived).toBe(4000);
    expect(r.missingFields).not.toContain('daysWorked');
    expect(r.missingFields).not.toContain('dailyWage');
  });

  it('2. all numeric digits', () => {
    const r = parseHinglish(
      'Ramesh ke yahan 20 din kaam kiya, 600 rupaye roz, 3000 mila.'
    );
    expect(r.daysWorked).toBe(20);
    expect(r.dailyWage).toBe(600);
    expect(r.amountReceived).toBe(3000);
    expect(r.counterparty).toBe('Ramesh');
  });

  it('3. Hindi word numbers – barah / bees / paanch', () => {
    const r = parseHinglish('Maine barah din kaam kiya bees sau rupaye roz ke hisaab se.');
    expect(r.daysWorked).toBe(12);
    expect(r.dailyWage).toBe(2000);
    expect(r.missingFields).not.toContain('daysWorked');
  });

  it('parses word-number answers for a spoken follow-up', () => {
    expect(parseSpokenNumber('barah din')).toBe(12);
    expect(parseSpokenNumber('bees')).toBe(20);
    expect(parseSpokenNumber('paanch')).toBe(5);
    expect(parseSpokenNumber('3,500 rupaye')).toBe(3500);
  });

  it('extracts word-number wage and received amounts', () => {
    const r = parseHinglish(
      'Maine bees din kaam kiya, do hazaar rupaye roz, teen hazaar mila.'
    );
    expect(r.daysWorked).toBe(20);
    expect(r.dailyWage).toBe(2000);
    expect(r.amountReceived).toBe(3000);
  });

  it('4. counterparty name extraction with "ke paas"', () => {
    const r = parseHinglish('Suresh ke paas kaam kiya 15 din 500 rupaye roz.');
    expect(r.counterparty).toBe('Suresh');
    expect(r.daysWorked).toBe(15);
    expect(r.dailyWage).toBe(500);
  });

  it('5. counterparty with "ke liye"', () => {
    const r = parseHinglish('Maine Ahmed ke liye kaam kiya 10 din 700 rupaye roz per day.');
    expect(r.counterparty).toBe('Ahmed');
  });

  it('6. "paisa nahi mila" → amountReceived = 0', () => {
    const r = parseHinglish('Maine 8 din kaam kiya 400 rupaye roz par paisa nahi mila.');
    expect(r.daysWorked).toBe(8);
    expect(r.amountReceived).toBe(0);
  });

  it('7. rupaye with ₹ symbol', () => {
    const r = parseHinglish('30 din kaam kiya ₹700 roz ke hisaab se ₹5000 mila.');
    expect(r.daysWorked).toBe(30);
    expect(r.dailyWage).toBe(700);
    expect(r.amountReceived).toBe(5000);
  });

  it('8. English mixed – "worked 10 days at 500 per day, got 2000"', () => {
    const r = parseHinglish('I worked 10 days at 500 rupaye per day, got 2000 mila.');
    expect(r.daysWorked).toBe(10);
    expect(r.amountReceived).toBe(2000);
  });

  it('9. partial – missing amountReceived', () => {
    const r = parseHinglish('25 din kaam kiya 800 rupaye roz ke hisaab se.');
    expect(r.daysWorked).toBe(25);
    expect(r.dailyWage).toBe(800);
    expect(r.missingFields).toContain('amountReceived');
  });

  it('10. partial – missing dailyWage', () => {
    const r = parseHinglish('Maine 15 din kaam kiya, sirf 2000 mila.');
    expect(r.daysWorked).toBe(15);
    expect(r.missingFields).toContain('dailyWage');
  });

  it('11. partial – missing daysWorked', () => {
    const r = parseHinglish('500 rupaye roz ke hisaab se kaam kiya, 1500 mila.');
    expect(r.dailyWage).toBe(500);
    expect(r.missingFields).toContain('daysWorked');
  });

  it('12. all missing → 4 missingFields', () => {
    const r = parseHinglish('Mujhe paisa chahiye.');
    expect(r.missingFields.length).toBe(4);
    expect(r.confidence).toBe('low');
  });

  it('13. tees din (30)', () => {
    const r = parseHinglish('Tees din kaam kiya pachees sau rupaye roz.');
    expect(r.daysWorked).toBe(30);
  });

  it('14. das din (10)', () => {
    const r = parseHinglish('Das din kaam kiya 300 rupaye roz, kuch nahi mila paisa nahi mila.');
    expect(r.daysWorked).toBe(10);
    expect(r.amountReceived).toBe(0);
  });

  it('15. "rs." abbreviation for rupees', () => {
    const r = parseHinglish('7 din kaam kiya rs.600 roz, rs.1200 mila.');
    expect(r.daysWorked).toBe(7);
    expect(r.dailyWage).toBe(600);
    expect(r.amountReceived).toBe(1200);
  });

  it('16. Seth counterparty', () => {
    const r = parseHinglish('Raju Seth ke yahan 12 din kaam kiya 450 rupaye roz.');
    expect(r.counterparty).toBe('Raju');
  });

  it('17. large amounts – 1 lakh', () => {
    const r = parseHinglish('50 din kaam kiya ek lakh rupaye mila.');
    expect(r.daysWorked).toBe(50);
    expect(r.amountReceived).toBe(100000);
  });

  it('18. 5 hazaar rupaye wage', () => {
    const r = parseHinglish('Maine 20 din kaam kiya 5000 rupaye roz ke hisaab se 30000 mila.');
    expect(r.daysWorked).toBe(20);
    expect(r.dailyWage).toBe(5000);
    expect(r.amountReceived).toBe(30000);
  });

  it('19. counterparty "malik"', () => {
    const r = parseHinglish('Mahesh Malik ke yahan 18 din kaam kiya 350 rupaye roz.');
    expect(r.counterparty).toBe('Mahesh');
  });

  it('20. "advance mila" pattern', () => {
    const r = parseHinglish('14 din kaam kiya 600 roz advance mila 2000.');
    expect(r.daysWorked).toBe(14);
    expect(r.dailyWage).toBe(600);
  });

  it('21. "sirf 3 din ka paisa mila" with known wage', () => {
    const r = parseHinglish('Maine 10 din kaam kiya 400 rupaye roz sirf 3 din ka paisa mila.');
    expect(r.daysWorked).toBe(10);
    expect(r.dailyWage).toBe(400);
    // 3 days * 400 = 1200
    expect(r.amountReceived).toBe(1200);
  });

  it('22. confidence high when all 4 fields present', () => {
    const r = parseHinglish(
      'Ramesh ke paas 10 din kaam kiya 500 rupaye roz 3000 mila.'
    );
    expect(r.missingFields.length).toBe(0);
    expect(r.confidence).toBe('high');
  });

  it('23. Hindi text with Devanagari numerals (mixed)', () => {
    const r = parseHinglish('मैंने 15 दिन काम किया 700 रुपये रोज 5000 मिला।');
    // Even if Devanagari text, digit extraction should work
    expect(r.daysWorked).toBe(15);
    expect(r.dailyWage).toBe(700);
    expect(r.amountReceived).toBe(5000);
  });

  it('24. "daily" English keyword', () => {
    const r = parseHinglish('I worked 12 days, 800 rupees daily, received 4000.');
    expect(r.daysWorked).toBe(12);
    expect(r.amountReceived).toBe(4000);
  });

  it('25. does NOT invent values', () => {
    const r = parseHinglish('Kuch nahi hua aaj.');
    expect(r.daysWorked).toBeNull();
    expect(r.dailyWage).toBeNull();
    expect(r.amountReceived).toBeNull();
    expect(r.counterparty).toBeNull();
  });

  it('26. "bees" (20) day word', () => {
    const r = parseHinglish('Bees din kaam kiya 1000 rupaye roz 10000 mila.');
    expect(r.daysWorked).toBe(20);
  });

  it('27. "panch" (5) day word', () => {
    const r = parseHinglish('Paanch din kaam kiya 300 rupaye roz.');
    expect(r.daysWorked).toBe(5);
  });

  it('28. counterparty via "ne kaam diya"', () => {
    const r = parseHinglish('Vinod ne kaam diya 25 din 650 rupaye roz, 5000 mila.');
    // "Vinod ne" pattern
    expect(r.counterparty).toBe('Vinod');
  });
});

// ===========================================================================
// MATH TESTS
// ===========================================================================

describe('computeWages', () => {
  it('basic: 12 days × 800 = 9600 earned, 5600 outstanding', () => {
    const { earned, outstanding } = computeWages(12, 800, 4000);
    expect(earned).toBe(9600);
    expect(outstanding).toBe(5600);
  });

  it('fully paid → outstanding = 0', () => {
    const { earned, outstanding } = computeWages(5, 500, 2500);
    expect(earned).toBe(2500);
    expect(outstanding).toBe(0);
  });

  it('overpaid → outstanding = 0 (clamped, not negative)', () => {
    const { earned, outstanding } = computeWages(5, 500, 3000);
    expect(earned).toBe(2500);
    expect(outstanding).toBe(0);
  });

  it('zero received → outstanding = earned', () => {
    const { earned, outstanding } = computeWages(10, 300, 0);
    expect(earned).toBe(3000);
    expect(outstanding).toBe(3000);
  });

  it('fractional-ish: 7 days × 450 = 3150', () => {
    const { earned } = computeWages(7, 450, 0);
    expect(earned).toBe(3150);
  });

  it('large: 30 days × 1500 = 45000', () => {
    const { earned, outstanding } = computeWages(30, 1500, 20000);
    expect(earned).toBe(45000);
    expect(outstanding).toBe(25000);
  });
});

// ===========================================================================
// BALANCE QUERY TESTS
// ===========================================================================

describe('isBalanceQuery', () => {
  it('detects "mera kitna paisa baaki hai"', () => {
    expect(isBalanceQuery('Mera kitna paisa baaki hai?')).toBe(true);
  });

  it('detects "Ramesh se kitne lene hain"', () => {
    expect(isBalanceQuery('Ramesh se kitne lene hain?')).toBe(true);
  });

  it('detects "balance check"', () => {
    expect(isBalanceQuery('balance check karo')).toBe(true);
  });

  it('does not flag normal wage entry', () => {
    expect(isBalanceQuery('Maine 10 din kaam kiya.')).toBe(false);
  });
});

// ===========================================================================
// PAYMENT ANNOUNCEMENT TESTS
// ===========================================================================

describe('parsePaymentAnnouncement', () => {
  it('parses "Ramesh ne aaj 2000 diye"', () => {
    const p = parsePaymentAnnouncement('Ramesh ne aaj 2000 diye.');
    expect(p).not.toBeNull();
    expect(p!.payer).toBe('Ramesh');
    expect(p!.amount).toBe(2000);
  });

  it('parses "Suresh ne 1500 rupaye de diye"', () => {
    const p = parsePaymentAnnouncement('Suresh ne 1500 rupaye de diye.');
    expect(p).not.toBeNull();
    expect(p!.amount).toBe(1500);
  });

  it('returns null for wage entry', () => {
    const p = parsePaymentAnnouncement('Maine 10 din kaam kiya 500 roz.');
    expect(p).toBeNull();
  });
});
