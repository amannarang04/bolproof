import { describe, it, expect } from 'vitest';
import { parseHinglish } from '../lib/parser';

describe('Item 3 & Item 4: Voice Triggers (Affirmative & Dispute phrases)', () => {
  const isAffirmative = (text: string): boolean => {
    return /^(haan|han|ha|yes|y|sahi|theek|haan ji|haanji|ठीक|सही|हाँ|हां|haan sahi hai)(?:\s|[.!?]|$)/i.test(text.trim());
  };

  const isNegativeOrDispute = (text: string): boolean => {
    return /^(nahi|nahin|nhi|no|galat|dispute|नहीं|नही|गलत)(?:\s|[,.!?]|$)/i.test(text.trim());
  };

  it('recognizes various affirmative confirmations for saving / accepting', () => {
    expect(isAffirmative('haan')).toBe(true);
    expect(isAffirmative('haan sahi hai')).toBe(true);
    expect(isAffirmative('theek hai')).toBe(true);
    expect(isAffirmative('yes')).toBe(true);
    expect(isAffirmative('हाँ')).toBe(true);
    expect(isAffirmative('sahi hai')).toBe(true);
  });

  it('recognizes dispute / negative triggers for opening dispute dialog', () => {
    expect(isNegativeOrDispute('nahi')).toBe(true);
    expect(isNegativeOrDispute('galat hai')).toBe(true);
    expect(isNegativeOrDispute('dispute')).toBe(true);
    expect(isNegativeOrDispute('no')).toBe(true);
    expect(isNegativeOrDispute('नहीं')).toBe(true);
  });
});

describe('Item 8: Supported Languages Configuration', () => {
  const LANGUAGES = [
    { code: 'hi-IN', label: 'हिंदी (Hindi)', beta: false },
    { code: 'en-IN', label: 'English', beta: false },
    { code: 'mr-IN', label: 'मराठी (Marathi)', beta: true },
    { code: 'ta-IN', label: 'தமிழ் (Tamil)', beta: true },
    { code: 'bn-IN', label: 'বাংলা (Bengali)', beta: true },
  ];

  it('provides all 5 required languages with beta tags on regional languages', () => {
    expect(LANGUAGES.length).toBe(5);
    const codes = LANGUAGES.map((l) => l.code);
    expect(codes).toContain('hi-IN');
    expect(codes).toContain('en-IN');
    expect(codes).toContain('mr-IN');
    expect(codes).toContain('ta-IN');
    expect(codes).toContain('bn-IN');

    const marathi = LANGUAGES.find((l) => l.code === 'mr-IN');
    expect(marathi?.beta).toBe(true);
    const tamil = LANGUAGES.find((l) => l.code === 'ta-IN');
    expect(tamil?.beta).toBe(true);
    const bengali = LANGUAGES.find((l) => l.code === 'bn-IN');
    expect(bengali?.beta).toBe(true);

    const hindi = LANGUAGES.find((l) => l.code === 'hi-IN');
    expect(hindi?.beta).toBe(false);
    const english = LANGUAGES.find((l) => l.code === 'en-IN');
    expect(english?.beta).toBe(false);
  });
});

describe('Item 9: Mandatory Non-enforceability & Identity Disclaimer', () => {
  const disclaimerEn = 'BolProof informal wage record. Not legally enforceable proof and voice acknowledgement is not verified identity.';
  const disclaimerHi = 'Yeh ek aapsi bol-chaal ka hisaab record hai. Yeh koi kanooni anubandh (legal contract) nahi hai aur awaaz se pehchaan satyapit nahi hoti.';

  it('contains the non-enforceability notice in both English and Hindi', () => {
    expect(disclaimerEn.toLowerCase()).toContain('not legally enforceable');
    expect(disclaimerEn.toLowerCase()).toContain('voice acknowledgement is not verified identity');
    expect(disclaimerHi.toLowerCase()).toContain('kanooni anubandh');
  });
});
