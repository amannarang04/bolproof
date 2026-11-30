/**
 * BolProof – Hinglish / Hindi / English rule-based parser.
 *
 * Extracts: counterparty, daysWorked, dailyWage, amountReceived
 * from informal spoken utterances like:
 *   "Maine 12 din kaam kiya, 800 rupaye roz ke hisaab se,
 *    par sirf 5 din ka paisa mila."
 *
 * Does NOT invent values. Returns missingFields[] for absent slots.
 */

export interface ExtractedData {
  counterparty: string | null;
  daysWorked: number | null;
  dailyWage: number | null;
  amountReceived: number | null;
  missingFields: string[];
  confidence: 'high' | 'medium' | 'low';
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

/**
 * Parse a token sequence to a number, e.g. "barah sau pachaas" → 1250
 */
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

/** Extract the first integer (digit or word-based) from a string */
function extractFirstNumber(text: string): number | null {
  if (!text) return null;
  // 1. Try numeric digits (possibly with commas)
  const digitMatch = text.match(/(\d[\d,]*)/);
  if (digitMatch) {
    const n = parseInt(digitMatch[1].replace(/,/g, ''), 10);
    if (!isNaN(n) && n > 0) return n;
  }
  // 2. Try word numbers
  const tokens = text.split(/[\s\-]+/);
  return wordsToNumber(tokens);
}

export function parseSpokenNumber(text: string): number | null {
  return extractFirstNumber(text);
}

/** Extract ALL numbers from a string as integers */
function extractAllNumbers(text: string): number[] {
  const matches = text.match(/\d[\d,]*/g) ?? [];
  return matches.map(m => parseInt(m.replace(/,/g, ''), 10)).filter(n => !isNaN(n) && n > 0);
}

// --------------------------------------------------------------------------
// Currency & unit keywords (regex fragments)
// --------------------------------------------------------------------------

const RUP = String.raw`(?:rupay[ae]?|rupee|rupees|rs\.?|₹|रुपये?|रू\.?)`;
const DAY_KW = String.raw`(?:din|day|दिन)`;
const DAILY_KW = String.raw`(?:roz|daily|per\s*day|प्रति\s*दिन|रोज)`;
const WORK_KW = String.raw`(?:kaam|work|kam|काम|काम\s*किया)`;

// --------------------------------------------------------------------------
// Extraction helpers (applied in order on NORMALIZED text)
// --------------------------------------------------------------------------

/**
 * Extract days worked using multiple strategies.
 * Returns null if not found.
 */
function extractDaysWorked(text: string): number | null {
  const patterns: RegExp[] = [
    // "12 din kaam kiya"
    new RegExp(String.raw`(\S+(?:\s+\S+){0,3})\s+${DAY_KW}\s+${WORK_KW}`, 'i'),
    // "worked 12 days"
    /worked\s+(\S+(?:\s+\S+){0,2})\s+days?/i,
    // "maine 12 din" / "maine barah din"
    /maine\s+(\S+(?:\s+\S+){0,3})\s+din/i,
    // "12 din" standalone
    new RegExp(String.raw`(\S+(?:\s+\S+){0,2})\s+${DAY_KW}\b`, 'i'),
  ];

  for (const p of patterns) {
    const m = text.match(p);
    if (m && m[1]) {
      const n = extractFirstNumber(m[1]);
      if (n !== null && n < 400) return n; // sanity: days < 400
    }
  }
  return null;
}

/**
 * Extract daily wage. We want the number that appears with roz/daily/per day
 * indicator, NOT the total amount received.
 */
function extractDailyWage(text: string): number | null {
  const patterns: RegExp[] = [
    // "800 rupaye roz ke hisaab se"
    new RegExp(String.raw`(\d[\d,]*)\s*${RUP}\s*${DAILY_KW}`, 'i'),
    // "roz ke hisaab se 800 rupaye"
    new RegExp(String.raw`${DAILY_KW}(?:\s+ke\s+hisaab\s+se)?\s+(\d[\d,]*)\s*${RUP}?`, 'i'),
    // "800 roz" (shorthand, no rupaye word)
    /(\d[\d,]*)\s+roz\b/i,
    // "per day 800" or "daily 800"
    /(?:per\s*day|daily)\s+(\d[\d,]*)/i,
    // ₹800 roz
    new RegExp(String.raw`₹\s*(\d[\d,]*)\s*${DAILY_KW}`, 'i'),
    // rs.800 roz
    /rs\.?\s*(\d[\d,]*)\s+roz/i,
    // "at 500 per day" / "at 500 rupaye"
    /at\s+(\d[\d,]*)\s*(?:rupay[ae]?|rupees?|rs\.?|₹)?\s*(?:per\s*day|daily|roz)/i,
  ];

  for (const p of patterns) {
    const m = text.match(p);
    if (m && m[1]) {
      const n = parseInt(m[1].replace(/,/g, ''), 10);
      if (!isNaN(n) && n > 0) return n;
    }
  }

  // Word-based: "pachees sau rupaye roz"
  const wordWageMatch = text.match(
    new RegExp(String.raw`(\S+(?:\s+\S+){1,3})\s+${RUP}\s+${DAILY_KW}`, 'i')
  );
  if (wordWageMatch) {
    const n = wordsToNumber(wordWageMatch[1].split(/\s+/));
    if (n !== null) return n;
  }

  return null;
}

/**
 * Extract amount received. Looks for "mila", "diya", "diye", "received",
 * "paaya", or "sirf N din ka paisa mila" (days × rate computed later).
 * Returns { amount: number } or { days: number } (sentinel for days-based).
 */
function extractAmountReceived(
  text: string,
  dailyWage: number | null
): number | null {
  // "paisa nahi mila"
  if (/paisa\s+(?:nahin|nahi|nhi|nhin)\s+mila/.test(text)) return 0;
  if (/(?:kuch\s+)?nahi\s+(?:mila|diya|diye)/.test(text)) return 0;

  // "sirf N din ka paisa mila" → N × rate
  const dinKaPaisa = text.match(
    /(?:sirf|only|bas)?\s*(\S+(?:\s+\S+){0,2})\s+din\s+ka\s+paisa\s+(?:mila|diya|diye)/i
  );
  if (dinKaPaisa) {
    const days = extractFirstNumber(dinKaPaisa[1]);
    if (days !== null) {
      if (dailyWage !== null) return days * dailyWage;
      return -(days); // sentinel
    }
  }

  // "N rupaye mila/diya/diye/received"
  const milaPats: RegExp[] = [
    // "N rupaye mila"
    new RegExp(String.raw`(\d[\d,]*)\s*${RUP}\s+(?:mila|diya|diye|mili|mile|मिला|मिले|मिली)`, 'i'),
    // "N mila" (no rupaye needed – most common shorthand), \b removed for Devanagari compat
    /(\d[\d,]*)\s+(?:mila|diya|diye|mili|mile|मिला|मिले|मिली)/i,
    new RegExp(String.raw`(?:mila|diya|diye|mili|mile|मिला|मिले|मिली)\s+(\d[\d,]*)`, 'i'),
    /received\s+(\d[\d,]*)/i,
    /paaya\s+(\d[\d,]*)/i,
    /got\s+(\d[\d,]*)/i,
    // "rs.1200 mila"
    /rs\.?\s*(\d[\d,]*)\s+(?:mila|diya|diye)/i,
    // "₹5000 mila"
    /₹\s*(\d[\d,]*)\s+(?:mila|diya|diye|मिला)/i,
    // "advance mila N" / "advance N mila"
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

  // Word-based "teen hazaar mila"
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
// Counterparty extraction
// --------------------------------------------------------------------------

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
    // "Raju Seth ke yahan kaam" – capture both words before 'ke', return first
    { re: /(\w+)\s+(?:seth|malik|thekedar|contractor|saab|sahab|boss)\s+ke\s+(?:paas|yahan|saath)/i, nameGroup: 1 },
    // "X ke paas kaam kiya" / "X ke yahan" (allowing words in between)
    { re: /(\w+)\s+ke\s+(?:paas|yahan|saath)(?:\s+\S+){0,3}\s+kaam/i, nameGroup: 1 },
    // "X ke liye kaam kiya"
    { re: /(\w+)\s+ke\s+liye\s+kaam/i, nameGroup: 1 },
    // "X ne kaam diya"
    { re: /(\w+)\s+ne\s+kaam/i, nameGroup: 1 },
    // "X Seth/malik" – standalone title usage, return the word before it
    { re: /(\w+)\s+(?:seth|malik|thekedar|contractor|saab|sahab|boss)/i, nameGroup: 1 },
    // payment: "X ne N diye" – X is counterparty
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

// --------------------------------------------------------------------------
// Main parser
// --------------------------------------------------------------------------

export function parseHinglish(text: string): ExtractedData {
  const result: ExtractedData = {
    counterparty: null,
    daysWorked: null,
    dailyWage: null,
    amountReceived: null,
    missingFields: [],
    confidence: 'low',
  };

  // Normalize (lowercase, collapse spaces, remove commas/full stops)
  const normalized = text
    .replace(/[,।]/g, ' ')
    .replace(/\./g, ' ')
    .replace(/\s+/g, ' ')
    .trim();

  const low = normalized.toLowerCase();

  // ---- Days worked --------------------------------------------------------
  result.daysWorked = extractDaysWorked(low);

  // ---- Daily wage ---------------------------------------------------------
  result.dailyWage = extractDailyWage(low);

  // ---- Amount received ----------------------------------------------------
  const rawReceived = extractAmountReceived(low, result.dailyWage);
  if (rawReceived !== null) {
    if (rawReceived < 0 && result.dailyWage !== null) {
      // sentinel: days × wage
      result.amountReceived = Math.abs(rawReceived) * result.dailyWage;
    } else if (rawReceived < 0) {
      result.amountReceived = rawReceived; // keep sentinel; will be resolved after UI correction
    } else {
      result.amountReceived = rawReceived;
    }
  }

  // ---- Counterparty -------------------------------------------------------
  result.counterparty = extractCounterparty(normalized); // use original case

  // ---- Missing fields ------------------------------------------------------
  if (result.daysWorked === null) result.missingFields.push('daysWorked');
  if (result.dailyWage === null) result.missingFields.push('dailyWage');
  if (result.amountReceived === null) result.missingFields.push('amountReceived');
  if (result.counterparty === null) result.missingFields.push('counterparty');

  // ---- Confidence ----------------------------------------------------------
  const filled = 4 - result.missingFields.length;
  result.confidence = filled === 4 ? 'high' : filled >= 2 ? 'medium' : 'low';

  return result;
}

// --------------------------------------------------------------------------
// Is this a balance query?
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

// --------------------------------------------------------------------------
// Is this a payment announcement?
// --------------------------------------------------------------------------
export interface PaymentAnnouncement {
  payer: string;
  amount: number;
}

const PAYMENT_PATTERNS = [
  // "X ne aaj 2000 rupaye diye"
  /(\w+)\s+ne\s+(?:aaj\s+)?(\d[\d,]*)\s*(?:rupay[ae]?|rs\.?|₹)?\s*(?:diye|diya|de\s+diye)/i,
  // "X paid N"
  /(\w+)\s+paid\s+(\d[\d,]*)/i,
];

export function parsePaymentAnnouncement(
  text: string
): PaymentAnnouncement | null {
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

// --------------------------------------------------------------------------
// Math (backend only)
// --------------------------------------------------------------------------
export function computeWages(
  daysWorked: number,
  dailyWage: number,
  amountReceived: number
): { earned: number; outstanding: number } {
  const earned = daysWorked * dailyWage;
  const outstanding = Math.max(0, earned - amountReceived);
  return { earned, outstanding };
}
