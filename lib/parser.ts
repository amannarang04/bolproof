/**
 * BolProof – Hinglish / Hindi / English rule-based parser.
 *
 * Extracts: counterparty, daysWorked, dailyWage, amountReceived, due_date, negotiationOffers
 * from informal spoken utterances.
 *
 * All rate, calculation, and date math are executed in deterministic code.
 */

export interface ExtractedData {
  counterparty: string | null;
  daysWorked: number | null;
  dailyWage: number | null;
  amountReceived: number | null;
  dueDate: string | null; // ISO YYYY-MM-DD
  dueDateLabel: string | null; // e.g. "Kal (2026-12-01)"
  negotiationOffers: number[]; // e.g. [900, 800, 850]
  missingFields: string[];
  confidence: 'high' | 'medium' | 'low';
  needsNegotiationClarification?: boolean;
}

// --------------------------------------------------------------------------
// Hindi / Hinglish number words → integers
// --------------------------------------------------------------------------

const UNIT_WORDS: Record<string, number> = {
  ek: 1, एक: 1,
  do: 2, दो: 2,
  teen: 3, tin: 3, तीन: 3,
  char: 4, chaar: 4, चार: 4,
  paanch: 5, panch: 5, 'पाँच': 5, पांच: 5,
  chhah: 6, chhe: 6, chai: 6, छह: 6,
  saat: 7, sat: 7, सात: 7,
  aath: 8, आठ: 8,
  nau: 9, नौ: 9,
  das: 10, दस: 10,
  gyarah: 11, 'ग्यारह': 11,
  barah: 12, बारह: 12,
  terah: 13, तेरह: 13,
  chaudah: 14, चौदह: 14,
  pandrah: 15, pandraha: 15, 'पंद्रह': 15,
  solah: 16, सोलह: 16,
  satrah: 17, 'सत्रह': 17,
  atharah: 18, अठारह: 18,
  unnis: 19, unniis: 19, 'उन्नीस': 19,
  bees: 20, bīs: 20, बीस: 20,
  ikees: 21, 'इक्कीस': 21,
  bais: 22, बाईस: 22,
  teis: 23, 'तेईस': 23,
  chaubis: 24, चौबीस: 24,
  pachees: 25, 'पच्चीस': 25,
  chabbis: 26, 'छब्बीस': 26,
  sattaees: 27, 'सत्ताईस': 27,
  atthaees: 28, 'अट्ठाईस': 28,
  untees: 29, उनतीस: 29,
  tees: 30, तीस: 30,
  chalees: 40, chalis: 40, चालीस: 40,
  pachaas: 50, pachas: 50, पचास: 50,
  saath: 60, साठ: 60,
  sattar: 70, sattara: 70, 'सत्तर': 70,
  assee: 80, assi: 80, 'अस्सी': 80,
  nabbe: 90, नब्बे: 90,
  sau: 100, so: 100, सौ: 100,
  hazaar: 1000, hazar: 1000, 'हज़ार': 1000, हजार: 1000,
  lakh: 100000, लाख: 100000,
};

const MULTIPLIER_WORDS: Record<string, number> = {
  sau: 100, so: 100, सौ: 100,
  hazaar: 1000, hazar: 1000, 'हज़ार': 1000, हजार: 1000,
  lakh: 100000, लाख: 100000,
};

function wordsToNumber(tokens: string[]): number | null {
  let total = 0;
  let current = 0;

  for (const tok of tokens) {
    const t = tok.toLowerCase().trim();
    if (!t) continue;
    if (MULTIPLIER_WORDS[t]) {
      const mult = MULTIPLIER_WORDS[t];
      if (current === 0) current = 1;
      if (mult === 100) {
        current = current * 100;
      } else if (mult === 1000) {
        total += current * 1000;
        current = 0;
      } else if (mult === 100000) {
        total += current * 100000;
        current = 0;
      }
    } else if (UNIT_WORDS[t] !== undefined) {
      current += UNIT_WORDS[t];
    }
  }
  total += current;
  return total > 0 ? total : null;
}

function extractFirstNumber(text: string): number | null {
  if (!text) return null;
  const digitMatch = text.match(/(\d[\d,]*)/);
  if (digitMatch) {
    const n = parseInt(digitMatch[1].replace(/,/g, ''), 10);
    if (!isNaN(n) && n > 0) return n;
  }
  const tokens = text.split(/[\s\-]+/);
  return wordsToNumber(tokens);
}

export function parseSpokenNumber(text: string): number | null {
  return extractFirstNumber(text);
}

const RUP = String.raw`(?:rupay[ae]?|rupee|rupees|rs\.?|₹|रुपये?|रू\.?)`;
const DAY_KW = String.raw`(?:din|day|दिन)`;
const DAILY_KW = String.raw`(?:roz|daily|per\s*day|प्रति\s*दिन|रोज)`;
const WORK_KW = String.raw`(?:kaam|work|kam|काम|काम\s*किया)`;

function extractDaysWorked(text: string): number | null {
  const patterns: RegExp[] = [
    new RegExp(String.raw`(\S+(?:\s+\S+){0,3})\s+${DAY_KW}\s+${WORK_KW}`, 'i'),
    /worked\s+(\S+(?:\s+\S+){0,2})\s+days?/i,
    /maine\s+(\S+(?:\s+\S+){0,3})\s+din/i,
    new RegExp(String.raw`(\S+(?:\s+\S+){0,2})\s+${DAY_KW}\b`, 'i'),
  ];

  for (const p of patterns) {
    const m = text.match(p);
    if (m && m[1]) {
      const n = extractFirstNumber(m[1]);
      if (n !== null && n < 400) return n;
    }
  }
  return null;
}

// --------------------------------------------------------------------------
// Item 2: Negotiation Offer Ladder Parser
// e.g. "900 maanga, 800 bola, phir 850 pe maane"
// --------------------------------------------------------------------------

export interface NegotiationResult {
  offers: number[];
  agreedRate: number | null;
  needsClarification: boolean;
}

export function parseNegotiationOffers(text: string): NegotiationResult {
  const low = text.toLowerCase();
  const negotiationIndicators = [
    'maanga', 'manga', 'maange', 'mange',
    'bola', 'bole', 'bolaa',
    'maane', 'maana', 'tay hua', 'taye hua', 'final hua', 'pe maane',
    'offered', 'settled at', 'agreed at', 'counter',
  ];

  const hasNegotiationWord = negotiationIndicators.some((word) => low.includes(word));
  if (!hasNegotiationWord) {
    return { offers: [], agreedRate: null, needsClarification: false };
  }

  // Extract step sequences like:
  // "900 maanga, 800 bola, phir 850 pe maane"
  const offers: number[] = [];
  const regex = /(\d[\d,]*)\s*(?:rupay[ae]?|rs\.?|₹)?\s*(maanga|manga|bola|bole|maane|maana|pe maane|par maane|final|tay|taye)/gi;
  let match;
  while ((match = regex.exec(low)) !== null) {
    const val = parseInt(match[1].replace(/,/g, ''), 10);
    if (!isNaN(val) && val > 0 && !offers.includes(val)) {
      offers.push(val);
    }
  }

  if (offers.length === 0) {
    // Try matching numbers separated by punctuation or connectors
    const numRegex = /(\d{2,5})\s*(?:maanga|manga|bola|bole|maane|taye|tay)/gi;
    let m2;
    while ((m2 = numRegex.exec(low)) !== null) {
      const val = parseInt(m2[1], 10);
      if (!offers.includes(val)) offers.push(val);
    }
  }

  if (offers.length >= 2) {
    // Check if there is an explicit final agreed rate
    // e.g., "850 pe maane", "850 par maane", "final 850", "850 tay hua"
    const finalMatch = low.match(/(\d[\d,]*)\s*(?:pe\s+maane|par\s+maane|me\s+maane|mein\s+maane|tay\s+hua|taye\s+hua|final\s+hua|final)/i)
      || low.match(/(?:pe\s+maane|final\s+hua|tay\s+hua)\s+(\d[\d,]*)/i);

    if (finalMatch && finalMatch[1]) {
      const agreed = parseInt(finalMatch[1].replace(/,/g, ''), 10);
      return { offers, agreedRate: agreed, needsClarification: false };
    }

    // Default agreed rate is the last offer in sequence if clearly stated
    const agreed = offers[offers.length - 1];
    return { offers, agreedRate: agreed, needsClarification: false };
  }

  // If offers were mentioned ambiguously without an agreed final rate
  if (offers.length === 1 && (low.includes('maanga') || low.includes('bola')) && !low.includes('maane')) {
    return { offers, agreedRate: null, needsClarification: true };
  }

  return { offers, agreedRate: null, needsClarification: false };
}

function extractDailyWage(text: string): { rate: number | null; offers: number[]; needsClarification: boolean } {
  const negotiation = parseNegotiationOffers(text);
  if (negotiation.offers.length > 1 && negotiation.agreedRate !== null) {
    return {
      rate: negotiation.agreedRate,
      offers: negotiation.offers,
      needsClarification: false,
    };
  }

  if (negotiation.needsClarification) {
    return {
      rate: null,
      offers: negotiation.offers,
      needsClarification: true,
    };
  }

  const patterns: RegExp[] = [
    new RegExp(String.raw`(\d[\d,]*)\s*${RUP}\s*${DAILY_KW}`, 'i'),
    new RegExp(String.raw`${DAILY_KW}(?:\s+ke\s+hisaab\s+se)?\s+(\d[\d,]*)\s*${RUP}?`, 'i'),
    /(\d[\d,]*)\s+roz\b/i,
    /(?:per\s*day|daily)\s+(\d[\d,]*)/i,
    new RegExp(String.raw`₹\s*(\d[\d,]*)\s*${DAILY_KW}`, 'i'),
    /rs\.?\s*(\d[\d,]*)\s+roz/i,
    /at\s+(\d[\d,]*)\s*(?:rupay[ae]?|rupees?|rs\.?|₹)?\s*(?:per\s*day|daily|roz)/i,
  ];

  for (const p of patterns) {
    const m = text.match(p);
    if (m && m[1]) {
      const n = parseInt(m[1].replace(/,/g, ''), 10);
      if (!isNaN(n) && n > 0) return { rate: n, offers: [], needsClarification: false };
    }
  }

  const wordWageMatch = text.match(
    new RegExp(String.raw`(\S+(?:\s+\S+){1,3})\s+${RUP}\s+${DAILY_KW}`, 'i')
  );
  if (wordWageMatch) {
    const n = wordsToNumber(wordWageMatch[1].split(/\s+/));
    if (n !== null) return { rate: n, offers: [], needsClarification: false };
  }

  return { rate: null, offers: [], needsClarification: false };
}

function extractAmountReceived(text: string, dailyWage: number | null): number | null {
  if (/paisa\s+(?:nahin|nahi|nhi|nhin)\s+mila/.test(text)) return 0;
  if (/(?:kuch\s+)?nahi\s+(?:mila|diya|diye)/.test(text)) return 0;

  const dinKaPaisa = text.match(
    /(?:sirf|only|bas)?\s*(\S+(?:\s+\S+){0,2})\s+din\s+ka\s+paisa\s+(?:mila|diya|diye)/i
  );
  if (dinKaPaisa) {
    const days = extractFirstNumber(dinKaPaisa[1]);
    if (days !== null) {
      if (dailyWage !== null) return days * dailyWage;
      return -days;
    }
  }

  const milaPats: RegExp[] = [
    new RegExp(String.raw`(\d[\d,]*)\s*${RUP}\s+(?:mila|diya|diye|mili|mile|मिला|मिले|मिली)`, 'i'),
    /(\d[\d,]*)\s+(?:mila|diya|diye|mili|mile|मिला|मिले|मिली)/i,
    new RegExp(String.raw`(?:mila|diya|diye|mili|mile|मिला|मिले|मिली)\s+(\d[\d,]*)`, 'i'),
    /received\s+(\d[\d,]*)/i,
    /paaya\s+(\d[\d,]*)/i,
    /got\s+(\d[\d,]*)/i,
    /rs\.?\s*(\d[\d,]*)\s+(?:mila|diya|diye)/i,
    /₹\s*(\d[\d,]*)\s+(?:mila|diya|diye|मिला)/i,
    /advance\s+(?:mila\s+)?(\d[\d,]*)/i,
    /(\d[\d,]*)\s+advance\s+(?:mila|diya)?/i,
  ];

  for (const p of milaPats) {
    const m = text.match(p);
    if (m && m[1]) {
      const n = parseInt(m[1].replace(/,/g, ''), 10);
      if (!isNaN(n) && n >= 0) return n;
    }
  }

  const wordMila = text.match(
    new RegExp(
      String.raw`(\S+(?:\s+\S+){1,3})\s+(?:${RUP}\s+)?(?:mila|diya|diye|mili|mile)`,
      'i'
    )
  );
  if (wordMila) {
    const n = wordsToNumber(wordMila[1].split(/\s+/));
    if (n !== null) return n;
  }

  return null;
}

// --------------------------------------------------------------------------
// Item 6: Due Date Parser (Deterministic Date Math)
// Parses "kal", "parso", weekday names, "agle hafte", etc.
// --------------------------------------------------------------------------

export function parseDueDate(text: string, baseDate: Date = new Date()): { iso: string; label: string } | null {
  const low = text.toLowerCase();

  // Helper to format ISO YYYY-MM-DD
  const formatIso = (d: Date) => d.toISOString().split('T')[0];

  // 1. Kal (tomorrow)
  if (/\b(?:kal|tomorrow|कल)\b/i.test(low) && !/kal\s+kaam/i.test(low)) {
    const target = new Date(baseDate);
    target.setDate(target.getDate() + 1);
    const iso = formatIso(target);
    return { iso, label: `Kal (${iso})` };
  }

  // 2. Parso (day after tomorrow)
  if (/\b(?:parso|parson|day after tomorrow|परसों)\b/i.test(low)) {
    const target = new Date(baseDate);
    target.setDate(target.getDate() + 2);
    const iso = formatIso(target);
    return { iso, label: `Parso (${iso})` };
  }

  // 3. Agle hafte (next week -> +7 days)
  if (/\b(?:agle\s+hafte|next\s+week|अगले\s+हफ्ते)\b/i.test(low)) {
    const target = new Date(baseDate);
    target.setDate(target.getDate() + 7);
    const iso = formatIso(target);
    return { iso, label: `Agle hafte (${iso})` };
  }

  // 4. Weekdays: somwar, mangalwar, budhwar, guruwar/brihaspatiwar, shukrawar, shaniwar, raviwar / itwar
  const daysMap: Record<string, number> = {
    somwar: 1, monday: 1, सोमवार: 1,
    mangalwar: 2, mangal: 2, tuesday: 2, मंगलवार: 2,
    budhwar: 3, budh: 3, wednesday: 3, बुधवार: 3,
    guruwar: 4, brihaspatiwar: 4, thursday: 4, गुरुवार: 4, बृहस्पतिवार: 4,
    shukrawar: 5, shukra: 5, friday: 5, शुक्रवार: 5,
    shaniwar: 6, shani: 6, saturday: 6, शनिवार: 6,
    raviwar: 0, itwar: 0, sunday: 0, रविवार: 0, इतवार: 0,
  };

  for (const [dayName, dayIndex] of Object.entries(daysMap)) {
    const regex = new RegExp(String.raw`\b(?:ko|aane\s+wale|agle)?\s*${dayName}\b`, 'i');
    if (regex.test(low)) {
      const currentDay = baseDate.getDay();
      let diff = dayIndex - currentDay;
      if (diff <= 0) diff += 7; // Next occurrence
      const target = new Date(baseDate);
      target.setDate(target.getDate() + diff);
      const iso = formatIso(target);
      return { iso, label: `${dayName} (${iso})` };
    }
  }

  return null;
}

const STOP_NAMES = new Set([
  'maine', 'mera', 'meri', 'mere', 'hamara', 'hamari', 'hamare',
  'aaj', 'kal', 'parso', 'din', 'roz', 'sirf', 'bas', 'daily',
  'par', 'aur', 'lekin', 'magar', 'se', 'ko', 'ka', 'ki', 'ke',
  'ne', 'kiya', 'kaam', 'paisa', 'paise', 'rupaye', 'rupee', 'rupees',
  'hisaab', 'baaki', 'mila', 'diye', 'diya', 'nahi', 'nahin',
  'i', 'worked', 'for', 'days', 'got', 'paid', 'only', 'but',
  'at', 'per', 'day', 'and', 'the', 'received', 'my',
]);

function isLikelyName(word: string): boolean {
  if (!word || word.length < 2) return false;
  if (STOP_NAMES.has(word.toLowerCase())) return false;
  if (/^\d+$/.test(word)) return false;
  return true;
}

function extractCounterparty(text: string): string | null {
  const patterns: Array<{ re: RegExp; nameGroup: number }> = [
    { re: /(\w+)\s+(?:seth|malik|thekedar|contractor|saab|sahab|boss)\s+ke\s+(?:paas|yahan|saath)/i, nameGroup: 1 },
    { re: /(\w+)\s+ke\s+(?:paas|yahan|saath)(?:\s+\S+){0,3}\s+kaam/i, nameGroup: 1 },
    { re: /(\w+)\s+ke\s+liye\s+kaam/i, nameGroup: 1 },
    { re: /(\w+)\s+ne\s+kaam/i, nameGroup: 1 },
    { re: /(\w+)\s+(?:seth|malik|thekedar|contractor|saab|sahab|boss)/i, nameGroup: 1 },
    { re: /(\w+)\s+ne\s+(?:aaj\s+)?\d[\d,]*\s+(?:rupay[ae]?|diye|diya)/i, nameGroup: 1 },
  ];

  for (const { re, nameGroup } of patterns) {
    const m = text.match(re);
    if (m && m[nameGroup] && isLikelyName(m[nameGroup])) {
      return m[nameGroup];
    }
  }
  return null;
}

export function parseHinglish(text: string): ExtractedData {
  const result: ExtractedData = {
    counterparty: null,
    daysWorked: null,
    dailyWage: null,
    amountReceived: null,
    dueDate: null,
    dueDateLabel: null,
    negotiationOffers: [],
    missingFields: [],
    confidence: 'low',
    needsNegotiationClarification: false,
  };

  const normalized = text
    .replace(/[,।]/g, ' ')
    .replace(/\./g, ' ')
    .replace(/\s+/g, ' ')
    .trim();

  const low = normalized.toLowerCase();

  // Days worked
  result.daysWorked = extractDaysWorked(low);

  // Daily wage & negotiation offers
  const wageData = extractDailyWage(low);
  result.dailyWage = wageData.rate;
  result.negotiationOffers = wageData.offers;
  result.needsNegotiationClarification = wageData.needsClarification;

  // Amount received
  const rawReceived = extractAmountReceived(low, result.dailyWage);
  if (rawReceived !== null) {
    if (rawReceived < 0 && result.dailyWage !== null) {
      result.amountReceived = Math.abs(rawReceived) * result.dailyWage;
    } else if (rawReceived < 0) {
      result.amountReceived = rawReceived;
    } else {
      result.amountReceived = rawReceived;
    }
  }

  // Counterparty
  result.counterparty = extractCounterparty(normalized);

  // Due date
  const due = parseDueDate(text);
  if (due) {
    result.dueDate = due.iso;
    result.dueDateLabel = due.label;
  }

  // Missing fields
  if (result.daysWorked === null) result.missingFields.push('daysWorked');
  if (result.dailyWage === null) result.missingFields.push('dailyWage');
  if (result.amountReceived === null) result.missingFields.push('amountReceived');
  if (result.counterparty === null) result.missingFields.push('counterparty');

  const filled = 4 - result.missingFields.length;
  result.confidence = filled === 4 ? 'high' : filled >= 2 ? 'medium' : 'low';

  return result;
}

// --------------------------------------------------------------------------
// Balance Queries & Voice Queries
// --------------------------------------------------------------------------

const BALANCE_QUERY_PATTERNS = [
  /(?:kitna|kitne|how\s+much)\s+(?:paisa|paise|money)\s+(?:baaki|baki|outstanding|bachi|due)/i,
  /(?:baaki|baki)\s+(?:kitna|kitne)/i,
  /mera\s+kitna\s+paisa/i,
  /(\w+)\s+se\s+kitne\s+(?:lene|milne|paane)\s+hain?/i,
  /balance\s+(?:batao|check|kya|hai)/i,
  /kitna\s+(?:baaki|baki)/i,
];

export function isBalanceQuery(text: string): boolean {
  const low = text.toLowerCase();
  return BALANCE_QUERY_PATTERNS.some((p) => p.test(low));
}

// Item 6: Due date query ("Kal kaun paisa dene wala hai?")
export function isDueDateQuery(text: string): boolean {
  const low = text.toLowerCase();
  return (
    /kal\s+(?:kaun|kon|kisko)\s+paisa\s+(?:dene|dega)/i.test(low) ||
    /kal\s+(?:kisse|kis-se)\s+paisa\s+(?:milna|lena)/i.test(low) ||
    /who\s+(?:is\s+paying|owes)\s+tomorrow/i.test(low) ||
    /kal\s+kaun\s+paisa\s+dene\s+wala\s+hai/i.test(low)
  );
}

// Item 7: Spoken summary query ("Is hafte ka hisaab sunao")
export function isWeeklySummaryQuery(text: string): boolean {
  const low = text.toLowerCase();
  return (
    /(?:is|iss)\s+hafte\s+ka\s+hisaab\s+(?:sunao|batao|dikhao)/i.test(low) ||
    /hafte\s+ka\s+hisaab/i.test(low) ||
    /weekly\s+summary/i.test(low) ||
    /poore\s+hafte\s+ka\s+hisaab/i.test(low) ||
    /hisaab\s+sunao/i.test(low)
  );
}

export interface PaymentAnnouncement {
  payer: string;
  amount: number;
}

const PAYMENT_PATTERNS = [
  /(\w+)\s+ne\s+(?:aaj\s+)?(\d[\d,]*)\s*(?:rupay[ae]?|rs\.?|₹)?\s*(?:diye|diya|de\s+diye)/i,
  /(\w+)\s+paid\s+(\d[\d,]*)/i,
];

export function parsePaymentAnnouncement(text: string): PaymentAnnouncement | null {
  for (const pattern of PAYMENT_PATTERNS) {
    const m = text.match(pattern);
    if (m && m[1] && m[2]) {
      const amount = parseInt(m[2].replace(/,/g, ''), 10);
      if (!isNaN(amount) && amount > 0 && isLikelyName(m[1])) {
        return { payer: m[1], amount };
      }
    }
  }
  return null;
}

export function computeWages(
  daysWorked: number,
  dailyWage: number,
  amountReceived: number
): { earned: number; outstanding: number } {
  const earned = daysWorked * dailyWage;
  const outstanding = Math.max(0, earned - amountReceived);
  return { earned, outstanding };
}
