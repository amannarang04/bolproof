'use client';

import { useState, useEffect, useCallback, useRef } from 'react';
import VoiceOrb from '@/components/VoiceOrb';
import CommitmentCard from '@/components/CommitmentCard';
import ExtractionTiles from '@/components/ExtractionTiles';
import FollowUpModal from '@/components/FollowUpModal';
import ConsentBanner from '@/components/ConsentBanner';
import { speak } from '@/lib/speech';
import { parseHinglish, parseSpokenNumber } from '@/lib/parser';
import type { Commitment } from '@/lib/db';

export type FlowState =
  | 'idle'
  | 'listening'
  | 'processing'
  | 'followup'
  | 'confirming'
  | 'saving'
  | 'done'
  | 'query_result';

export interface ExtractResult {
  counterparty: string | null;
  daysWorked: number | null;
  dailyWage: number | null;
  amountReceived: number | null;
  earned: number | null;
  outstanding: number | null;
  missingFields: string[];
  confidence: string;
}

export default function HomePage() {
  const [state, setState] = useState<FlowState>('idle');
  const [lang, setLang] = useState<'hi-IN' | 'en-IN'>('hi-IN');
  const [consentGiven, setConsentGiven] = useState(false);
  const [transcript, setTranscript] = useState('');
  const [extractResult, setExtractResult] = useState<ExtractResult | null>(null);
  const [commitments, setCommitments] = useState<Commitment[]>([]);
  const [totalOutstanding, setTotalOutstanding] = useState(0);
  const [queryResponse, setQueryResponse] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [sourceText, setSourceText] = useState('');
  const [parserStatus, setParserStatus] = useState<string>('checking...');
  const [initialLoading, setInitialLoading] = useState(true);
  const paymentRequestKeyRef = useRef<string | null>(null);
  const [paymentTarget, setPaymentTarget] = useState<{
    payer: string;
    amount: number;
  } | null>(null);

  // Load commitments
  const loadCommitments = useCallback(async () => {
    try {
      const res = await fetch('/api/commitments');
      if (!res.ok) throw new Error('Commitments could not be loaded.');
      const data = await res.json();
      setCommitments(data.commitments);
      setTotalOutstanding(data.totalOutstanding);
    } finally {
      setInitialLoading(false);
    }
  }, []);

  // Check parser status / GEMINI key availability
  useEffect(() => {
    fetch('/api/status')
      .then((res) => res.json())
      .then((data) => {
        if (data.geminiConfigured) {
          setParserStatus('Gemini API active (AI parser)');
        } else {
          setParserStatus('key not set, using offline parser');
        }
      })
      .catch(() => {
        setParserStatus('key not set, using offline parser');
      });
  }, []);

  useEffect(() => {
    loadCommitments().catch(() => {
      setError(
        lang === 'hi-IN'
          ? 'Samjhauta suchi load nahi ho saki. Dobara refresh karein.'
          : 'Commitments could not be loaded. Refresh to try again.'
      );
      setInitialLoading(false);
    });
  }, [loadCommitments, lang]);

  const handleConfirm = useCallback(async () => {
    if (
      !extractResult ||
      !extractResult.counterparty ||
      extractResult.daysWorked === null ||
      extractResult.dailyWage === null ||
      extractResult.amountReceived === null
    ) return;

    setState('saving');
    setError(null);
    try {
      const response = await fetch('/api/commitments', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          counterparty: extractResult.counterparty,
          daysWorked: extractResult.daysWorked,
          dailyWage: extractResult.dailyWage,
          amountReceived: extractResult.amountReceived,
          rawText: sourceText || transcript,
        }),
      });
      if (!response.ok) throw new Error('Commitment could not be saved.');
      speak('Darj ho gaya. Seedha aur pakka.', lang);
      setState('done');
      loadCommitments().catch(() => {
        setError(
          lang === 'hi-IN'
            ? 'Record darj hua par list refresh nahi ho saki.'
            : 'Record saved, but the list could not be refreshed.'
        );
      });
      setTimeout(() => {
        setState('idle');
        setExtractResult(null);
        setTranscript('');
        setSourceText('');
      }, 2000);
    } catch {
      setError(
        lang === 'hi-IN'
          ? 'Save nahi hua. Phir se koshish karein.'
          : 'Could not save record. Please try again.'
      );
      setState('confirming');
    }
  }, [extractResult, transcript, sourceText, lang, loadCommitments]);

  const handlePaymentConfirm = useCallback(async () => {
    if (!paymentTarget || !paymentRequestKeyRef.current) return;
    const matches = commitments.filter((c) =>
      c.counterparty.toLowerCase().includes(paymentTarget.payer.toLowerCase())
    );
    if (!matches.length) {
      speak('Is naam ka koi commitment nahi mila.', lang);
      setError(
        lang === 'hi-IN'
          ? `${paymentTarget.payer} ke naam ka koi commitment nahi mila.`
          : `No matching commitment found for ${paymentTarget.payer}.`
      );
      setState('idle');
      setPaymentTarget(null);
      paymentRequestKeyRef.current = null;
      return;
    }
    setState('saving');
    try {
      const response = await fetch(`/api/commitments/${matches[0].id}/payments`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          amount: paymentTarget.amount,
          idempotencyKey: paymentRequestKeyRef.current,
        }),
      });
      if (!response.ok) throw new Error('Payment could not be saved.');
      speak(`${paymentTarget.amount.toLocaleString('en-IN')} rupaye darj ho gaye.`, lang);
      setState('done');
      loadCommitments().catch(() => {
        setError(
          lang === 'hi-IN'
            ? 'Payment darj hua par balance refresh nahi hua.'
            : 'Payment recorded, but the balance could not be refreshed.'
        );
      });
      setTimeout(() => {
        setState('idle');
        setPaymentTarget(null);
        paymentRequestKeyRef.current = null;
      }, 2000);
    } catch {
      setError(
        lang === 'hi-IN'
          ? 'Payment save nahi hua. Phir se koshish karein.'
          : 'Payment could not be saved. Please try again.'
      );
      setState('confirming');
    }
  }, [paymentTarget, commitments, lang, loadCommitments]);

  const handleFollowUpAnswer = useCallback(
    async (field: string, rawValue: number | string) => {
      if (!extractResult) return;
      setError(null);
      const updated: ExtractResult = {
        ...extractResult,
        [field]: typeof rawValue === 'string' ? rawValue.trim() : rawValue,
      };
      updated.missingFields = getMissingFields(updated);
      setState('processing');

      if (updated.missingFields.length > 0) {
        setExtractResult(updated);
        speak(getFollowUpText(updated.missingFields[0], lang), lang);
        setState('followup');
        return;
      }

      try {
        const completed = await computeWagesForExtraction(updated);
        setExtractResult(completed);
        speak(buildReadback(completed), lang);
        setState('confirming');
      } catch {
        setError(
          lang === 'hi-IN'
            ? 'Hisab pura nahi ho saka. Kripya dobara batayein.'
            : 'Could not calculate wages. Please provide the details again.'
        );
        setState('confirming');
      }
    },
    [extractResult, lang]
  );

  const handleCorrection = useCallback(async (correctionText: string) => {
    if (!extractResult) return;
    setError(null);
    setSourceText((current) => `${current}; ${correctionText}`);
    const parsed = parseHinglish(correctionText);
    const updated: ExtractResult = {
      ...extractResult,
      counterparty: parsed.counterparty ?? extractResult.counterparty,
      daysWorked: parsed.daysWorked ?? extractResult.daysWorked,
      dailyWage: parsed.dailyWage ?? extractResult.dailyWage,
      amountReceived: parsed.amountReceived ?? extractResult.amountReceived,
      earned: null,
      outstanding: null,
      missingFields: [],
      confidence: 'medium',
    };

    const hasNewInfo =
      parsed.counterparty !== null ||
      parsed.daysWorked !== null ||
      parsed.dailyWage !== null ||
      parsed.amountReceived !== null;

    if (!hasNewInfo) {
      setError(
        lang === 'hi-IN'
          ? 'Sudhaar samajh nahi aaya. Jaise: "nahi, 10 din" ya "roz 600 rupaye".'
          : 'Correction not understood. E.g. "no, 10 days" or "600 daily".'
      );
      speak('Kaunsi baat theek karni hai? Naya sahi jawab boliye.', lang);
      setState('confirming');
      return;
    }

    updated.missingFields = getMissingFields(updated);
    setState('processing');
    if (updated.missingFields.length > 0) {
      setExtractResult(updated);
      speak(getFollowUpText(updated.missingFields[0], lang), lang);
      setState('followup');
      return;
    }

    try {
      const completed = await computeWagesForExtraction(updated);
      setExtractResult(completed);
      speak(buildReadback(completed), lang);
      setState('confirming');
    } catch {
      setError(
        lang === 'hi-IN'
          ? 'Hisab nahi ho saka. Dobara sudhaar batayein.'
          : 'Could not calculate wages. Please retry.'
      );
      setState('confirming');
    }
  }, [extractResult, lang]);

  const handleInput = useCallback(async (text: string) => {
    const input = text.trim();
    if (!input) return;
    setTranscript(input);
    setError(null);

    if (state === 'confirming' && isAffirmative(input)) {
      if (paymentTarget) await handlePaymentConfirm();
      else if (extractResult) await handleConfirm();
      return;
    }
    if (state === 'confirming' && paymentTarget && isNegative(input)) {
      setPaymentTarget(null);
      paymentRequestKeyRef.current = null;
      setState('idle');
      return;
    }
    if (state === 'confirming' && extractResult) {
      await handleCorrection(input);
      return;
    }
    if (state === 'followup' && extractResult) {
      const field = extractResult.missingFields[0];
      setSourceText((current) => `${current}; ${input}`);
      if (field === 'counterparty') {
        await handleFollowUpAnswer(field, input);
        return;
      }
      const value = parseSpokenNumber(input);
      if (value === null || (field !== 'amountReceived' && value <= 0)) {
        setError(
          lang === 'hi-IN'
            ? 'Yeh jawab samajh nahi aaya. Dobara boliye ya type karein.'
            : 'Could not understand the number. Please speak or type again.'
        );
        speak(getFollowUpText(field, lang), lang);
        return;
      }
      await handleFollowUpAnswer(field, value);
      return;
    }

    setState('processing');
    try {
      const queryResponse = await fetch('/api/query', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ text: input }),
      });
      if (!queryResponse.ok) throw new Error('Query failed.');
      const query = await queryResponse.json();
      if (query.type === 'balance_total' || query.type === 'balance_by_name') {
        speak(query.spokenResponse, lang);
        setQueryResponse(query.spokenResponse);
        setState('query_result');
        return;
      }
      if (query.type === 'payment_intent') {
        paymentRequestKeyRef.current = crypto.randomUUID();
        setPaymentTarget({ payer: query.payer, amount: query.amount });
        speak(query.spokenResponse, lang);
        setState('confirming');
        return;
      }

      setSourceText(input);
      const extractionResponse = await fetch('/api/extract', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ text: input }),
      });
      if (!extractionResponse.ok) throw new Error('Extraction failed.');
      const extracted: ExtractResult = await extractionResponse.json();
      setExtractResult(extracted);
      if (extracted.missingFields.length > 0) {
        speak(getFollowUpText(extracted.missingFields[0], lang), lang);
        setState('followup');
      } else {
        speak(buildReadback(extracted), lang);
        setState('confirming');
      }
    } catch {
      setError(
        lang === 'hi-IN'
          ? 'Kuch gadbad ho gayi. Phir se koshish karein.'
          : 'Something went wrong. Please try again.'
      );
      setState('idle');
    }
  }, [
    state,
    paymentTarget,
    extractResult,
    lang,
    handleConfirm,
    handleCorrection,
    handleFollowUpAnswer,
    handlePaymentConfirm,
  ]);

  if (!consentGiven) {
    return <ConsentBanner onAccept={() => setConsentGiven(true)} />;
  }

  return (
    <main className="min-h-screen flex flex-col items-center px-4 pb-20 w-full" style={{ background: 'var(--ivory)' }}>
      {/* Mobile container centered max 390px - 440px */}
      <div className="w-full max-w-[420px] flex flex-col items-center">
        {/* Header */}
        <header className="w-full py-4 flex items-center justify-between">
          <div>
            <h1 className="text-xl md:text-2xl font-black tracking-tight" style={{ color: 'var(--forest-dark)' }}>
              🌿 BolProof
            </h1>
            <p className="text-[11px] font-medium leading-none mt-0.5" style={{ color: 'var(--text-mid)' }}>
              Jo bola, woh darj hua · जो बोला, वो दर्ज हुआ
            </p>
          </div>
          {/* Language Toggle */}
          <button
            onClick={() => setLang((l) => (l === 'hi-IN' ? 'en-IN' : 'hi-IN'))}
            className="text-xs font-bold px-3 py-1.5 rounded-full border-2 transition-transform active:scale-95 shadow-sm"
            style={{
              borderColor: 'var(--forest)',
              color: 'var(--forest)',
              background: 'white',
            }}
          >
            {lang === 'hi-IN' ? 'हिंदी (hi)' : 'English (en)'}
          </button>
        </header>

        {/* Offline Parser Status Badge */}
        <div className="w-full mb-3 flex items-center justify-between px-3 py-1.5 rounded-xl bg-white border border-[#f5edda] text-[11px] shadow-xs">
          <div className="flex items-center gap-1.5">
            <span
              className={`w-2 h-2 rounded-full ${
                parserStatus.includes('key not set') ? 'bg-amber-500' : 'bg-emerald-500'
              }`}
            />
            <span className="font-semibold text-[#1b4332]">
              {parserStatus.includes('key not set') ? '⚡ Offline Rule-based Parser' : '✨ Gemini AI Parser'}
            </span>
          </div>
          <span className="text-[10px] text-[#888] font-mono">
            {parserStatus}
          </span>
        </div>

        {/* Outstanding Banner */}
        {totalOutstanding > 0 && (
          <div
            className="w-full rounded-2xl p-4 mb-4 flex items-center justify-between shadow-sm"
            style={{ background: 'var(--forest)', color: 'white' }}
          >
            <div>
              <p className="text-xs opacity-85">कुल बाकी / Total Outstanding</p>
              <p className="text-3xl font-black">
                ₹{totalOutstanding.toLocaleString('en-IN')}
              </p>
            </div>
            <span className="text-4xl">💰</span>
          </div>
        )}

        {/* Voice Orb */}
        <div className="my-4 w-full flex flex-col items-center gap-3">
          <VoiceOrb
            state={state}
            lang={lang}
            onTranscript={handleInput}
            onTextInput={handleInput}
          />
          {error && (
            <div className="w-full bg-red-50 border border-red-200 rounded-xl p-3 text-xs text-red-700 text-center">
              {error}
            </div>
          )}
          {state === 'processing' && (
            <p className="text-xs font-semibold animate-pulse" style={{ color: 'var(--forest)' }}>
              Samajh raha hoon... / Processing audio... 🤔
            </p>
          )}
          {state === 'done' && (
            <p className="text-base font-bold" style={{ color: 'var(--success)' }}>
              ✅ Darj ho gaya! / Recorded successfully!
            </p>
          )}
          {state === 'query_result' && queryResponse && (
            <div
              className="w-full rounded-2xl p-4 text-center shadow-xs"
              style={{ background: 'var(--ivory-dark)', border: '2px solid var(--forest-light)' }}
            >
              <p className="text-base font-bold" style={{ color: 'var(--forest-dark)' }}>
                {queryResponse}
              </p>
              <button
                className="mt-3 text-xs font-semibold text-[#888] hover:text-[#1a1a1a]"
                onClick={() => {
                  setState('idle');
                  setQueryResponse(null);
                }}
              >
                ✕ Bandh karein / Close
              </button>
            </div>
          )}
        </div>

        {/* Transcript display */}
        {transcript && state !== 'idle' && state !== 'done' && (
          <div
            className="w-full rounded-xl p-3 mb-3 text-xs italic border border-[#f5edda]"
            style={{ background: 'white', color: 'var(--text-mid)' }}
          >
            &ldquo;{transcript}&rdquo;
          </div>
        )}

        {/* Extraction Tiles (fly-in animation) */}
        {extractResult && (state === 'confirming' || state === 'saving') && !paymentTarget && (
          <ExtractionTiles
            data={extractResult}
            onConfirm={handleConfirm}
            onCorrect={handleCorrection}
            lang={lang}
            isSaving={state === 'saving'}
          />
        )}

        {/* Payment confirmation */}
        {paymentTarget && (state === 'confirming' || state === 'saving') && (
          <div
            className="w-full rounded-2xl p-5 mb-4 shadow-sm"
            style={{ background: 'white', border: '2px solid var(--marigold)' }}
          >
            <p className="text-xs mb-1" style={{ color: 'var(--text-mid)' }}>Payment darz karein</p>
            <p className="text-xl font-bold mb-4" style={{ color: 'var(--forest-dark)' }}>
              {paymentTarget.payer} → ₹{paymentTarget.amount.toLocaleString('en-IN')}
            </p>
            <div className="flex gap-3">
              <button
                className="flex-1 py-3 rounded-xl font-bold text-xs text-white transition-opacity active:scale-95"
                style={{ background: 'var(--forest)' }}
                onClick={handlePaymentConfirm}
                disabled={state === 'saving'}
              >
                ✅ Haan, darj karo
              </button>
              <button
                className="flex-1 py-3 rounded-xl font-bold text-xs border-2 transition-opacity active:scale-95"
                style={{ borderColor: 'var(--forest)', color: 'var(--forest)' }}
                disabled={state === 'saving'}
                onClick={() => {
                  setState('idle');
                  setPaymentTarget(null);
                  paymentRequestKeyRef.current = null;
                }}
              >
                ✕ Nahi
              </button>
            </div>
          </div>
        )}

        {/* Follow-up modal */}
        {state === 'followup' && extractResult && (
          <FollowUpModal
            missingField={extractResult.missingFields[0]}
            partialData={extractResult}
            lang={lang}
            onAnswer={handleFollowUpAnswer}
          />
        )}

        {/* Commitments list */}
        <section className="w-full mt-4">
          <div className="flex items-center justify-between mb-3">
            <h2 className="text-base font-bold" style={{ color: 'var(--forest-dark)' }}>
              📋 Commitments / समझौते
            </h2>
            <span className="text-[11px] font-semibold text-[#888]">
              {commitments.length} {commitments.length === 1 ? 'record' : 'records'}
            </span>
          </div>

          {initialLoading ? (
            <div className="bg-white rounded-2xl p-8 text-center border border-gray-100 shadow-sm">
              <div className="w-8 h-8 border-3 border-[#2d6a4f] border-t-transparent rounded-full animate-spin mx-auto mb-2" />
              <p className="text-xs text-[#888]">Loading commitments / लोड हो रहा है...</p>
            </div>
          ) : commitments.length === 0 ? (
            <div className="bg-white rounded-2xl p-6 text-center border border-[#f5edda] shadow-xs">
              <div className="w-12 h-12 rounded-2xl bg-[#fdf8f0] flex items-center justify-center text-2xl mx-auto mb-3">
                🎙️
              </div>
              <h3 className="font-bold text-sm text-[#1b4332] mb-1">
                {lang === 'hi-IN' ? 'Abhi koi hisaab darj nahi hai' : 'No agreements recorded yet'}
              </h3>
              <p className="text-xs text-[#888] max-w-xs mx-auto mb-4">
                {lang === 'hi-IN'
                  ? 'Upar mic daba kar boliye, jaise: "Maine 12 din kaam kiya, 800 roz ke hisaab se"'
                  : 'Tap the mic above and speak: "I worked 12 days at 800 per day, got 4000"'}
              </p>
              <div className="inline-flex items-center gap-1.5 text-[11px] text-[#2d6a4f] bg-[#f0fdf4] px-3 py-1.5 rounded-xl border border-[#dcfce7] font-medium">
                <span>💡 Tip:</span>
                <span>Supports Hindi, Hinglish, & English</span>
              </div>
            </div>
          ) : (
            <div className="flex flex-col gap-3">
              {commitments.map((c) => (
                <CommitmentCard key={c.id} commitment={c} onRefresh={loadCommitments} lang={lang} />
              ))}
            </div>
          )}
        </section>
      </div>
    </main>
  );
}

function getFollowUpText(field: string, lang: 'hi-IN' | 'en-IN'): string {
  const map: Record<string, { hi: string; en: string }> = {
    daysWorked: { hi: 'Kitne din kaam kiya?', en: 'How many days did you work?' },
    dailyWage: { hi: 'Roz ke kitne rupaye taye hue the?', en: 'What was the daily wage?' },
    amountReceived: { hi: 'Kitna paisa mila abhi tak?', en: 'How much have you received so far?' },
    counterparty: { hi: 'Kiske saath kaam kiya? Naam bataiye.', en: 'Who did you work for? Please say their name.' },
  };
  const prompt = map[field];
  return prompt ? prompt[lang === 'hi-IN' ? 'hi' : 'en'] : 'Kuch aur bataiye?';
}

function getMissingFields(data: ExtractResult): string[] {
  return (
    ['counterparty', 'daysWorked', 'dailyWage', 'amountReceived'] as const
  ).filter((field) => data[field] === null);
}

function isAffirmative(text: string): boolean {
  return /^(haan|han|ha|yes|y|sahi|theek|haan ji|haanji|ठीक|सही|हाँ|हां)(?:\s|[.!?]|$)/i.test(text.trim());
}

function isNegative(text: string): boolean {
  return /^(nahi|nahin|nhi|no|नहीं|नही)(?:\s|[,.!?]|$)/i.test(text.trim());
}

async function computeWagesForExtraction(data: ExtractResult): Promise<ExtractResult> {
  if (
    data.daysWorked === null ||
    data.dailyWage === null ||
    data.amountReceived === null
  ) {
    throw new Error('All wage values are required before computing wages.');
  }
  const response = await fetch('/api/wages', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({
      daysWorked: data.daysWorked,
      dailyWage: data.dailyWage,
      amountReceived: data.amountReceived,
    }),
  });
  if (!response.ok) throw new Error('Wage calculation failed.');
  const wages: { earned: number; outstanding: number } = await response.json();
  return { ...data, ...wages };
}

function buildReadback(data: ExtractResult): string {
  const parts: string[] = [];
  if (data.counterparty) parts.push(`${data.counterparty} ke saath`);
  if (data.daysWorked) parts.push(`${data.daysWorked} din kaam`);
  if (data.dailyWage !== null) parts.push(`roz ${data.dailyWage.toLocaleString('en-IN')} rupaye`);
  if (data.amountReceived !== null) parts.push(`${data.amountReceived.toLocaleString('en-IN')} rupaye mile`);
  if (data.outstanding !== null) parts.push(`${data.outstanding.toLocaleString('en-IN')} rupaye baaki`);
  return parts.join(', ') + '. Sahi hai?';
}
