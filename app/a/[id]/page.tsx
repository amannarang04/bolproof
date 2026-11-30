'use client';

import { useState, useEffect, useCallback, use, useRef } from 'react';
import Link from 'next/link';
import { motion, AnimatePresence } from 'framer-motion';
import QRCode from 'qrcode';

interface Commitment {
  id: number;
  counterparty: string;
  days_worked: number;
  daily_wage: number;
  amount_received: number;
  earned: number;
  outstanding: number;
  raw_text: string;
  status: string;
  due_date?: string | null;
  created_at: string;
}

interface CommitmentEvent {
  id: number;
  commitment_id: number;
  event_type: string;
  actor: string;
  details: string | null;
  prev_hash: string | null;
  hash: string | null;
  created_at: string;
}

interface Payment {
  id: number;
  amount: number;
  note: string | null;
  created_at: string;
}

interface DiscrepancyComparison {
  hasDiscrepancy: boolean;
  workerClaim: {
    daysWorked: number;
    dailyWage: number;
    amountReceived: number;
    earned: number;
    outstanding: number;
  };
  employerVersion: {
    daysWorked: number;
    dailyWage: number;
    amountReceived: number;
    earned: number;
    outstanding: number;
  };
  diff?: {
    daysWorked: number;
    dailyWage: number;
    amountReceived: number;
    outstandingRupees: number;
  };
  difference?: {
    daysDiff: number;
    wageDiff: number;
    receivedDiff: number;
    outstandingDiff: number;
  };
}

interface ChainVerification {
  valid: boolean;
  checkedEventsCount: number;
  brokenEventId?: number;
}

export default function EmployerAgreementPage({
  params,
}: {
  params: Promise<{ id: string }>;
}) {
  const resolvedParams = use(params);
  const commitmentId = resolvedParams.id;

  const [commitment, setCommitment] = useState<Commitment | null>(null);
  const [events, setEvents] = useState<CommitmentEvent[]>([]);
  const [payments, setPayments] = useState<Payment[]>([]);
  const [discrepancy, setDiscrepancy] = useState<DiscrepancyComparison | null>(null);
  const [chainVerification, setChainVerification] = useState<ChainVerification | null>(null);
  const [qrCodeDataUrl, setQrCodeDataUrl] = useState<string | null>(null);

  const [loading, setLoading] = useState(true);
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [successMessage, setSuccessMessage] = useState<string | null>(null);

  // Modal / Action states
  const [actionType, setActionType] = useState<'accept' | 'dispute' | 'correct' | null>(null);
  const [disputeReason, setDisputeReason] = useState('');
  const [correctedDays, setCorrectedDays] = useState('');
  const [correctedWage, setCorrectedWage] = useState('');
  const [correctedReceived, setCorrectedReceived] = useState('');
  const [correctReason, setCorrectReason] = useState('');

  // Voice acknowledgement state (Item 4)
  const [isVoiceListening, setIsVoiceListening] = useState(false);
  const [voiceHeardText, setVoiceHeardText] = useState('');
  const recognitionRef = useRef<SpeechRecognitionInstance | null>(null);

  const loadData = useCallback(async () => {
    try {
      setLoading(true);
      setError(null);
      const res = await fetch(`/api/commitments/${commitmentId}/action`);
      if (!res.ok) {
        if (res.status === 404) throw new Error('Commitment record not found / समझौता नहीं मिला');
        throw new Error('Failed to load agreement / लोड करने में विफल');
      }
      const data = await res.json();
      setCommitment(data.commitment);
      setEvents(data.events || []);
      setPayments(data.payments || []);
      setDiscrepancy(data.discrepancy || null);
      setChainVerification(data.chainVerification || null);

      if (data.commitment) {
        setCorrectedDays(String(data.commitment.days_worked));
        setCorrectedWage(String(data.commitment.daily_wage));
        setCorrectedReceived(String(data.commitment.amount_received));
      }
    } catch (err: unknown) {
      setError(err instanceof Error ? err.message : 'Unknown error');
    } finally {
      setLoading(false);
    }
  }, [commitmentId]);

  useEffect(() => {
    loadData();
  }, [loadData]);

  // Generate QR code (Item 5)
  useEffect(() => {
    if (typeof window !== 'undefined') {
      QRCode.toDataURL(window.location.href, {
        width: 140,
        margin: 1,
        color: { dark: '#1b4332', light: '#ffffff' },
      })
        .then((url) => setQrCodeDataUrl(url))
        .catch(() => {});
    }
  }, []);

  const handleActionSubmit = async (overrideAction?: 'accept' | 'dispute') => {
    const act = overrideAction || actionType;
    if (!act || !commitment) return;
    setSubmitting(true);
    setError(null);
    setSuccessMessage(null);

    let payload: Record<string, unknown> = { action: act };

    if (act === 'dispute') {
      if (!overrideAction && !disputeReason.trim()) {
        setError('Kripya asahmati ka kaaran likhein / Please enter dispute reason.');
        setSubmitting(false);
        return;
      }
      payload.reason = disputeReason.trim() || 'Employer initiated voice dispute';
    } else if (act === 'correct') {
      const days = parseInt(correctedDays, 10);
      const wage = parseInt(correctedWage, 10);
      const received = parseInt(correctedReceived, 10);

      if (isNaN(days) || days <= 0 || isNaN(wage) || wage <= 0 || isNaN(received) || received < 0) {
        setError('Kripya sahi ank darj karein / Please enter valid numbers.');
        setSubmitting(false);
        return;
      }

      payload = {
        action: 'correct',
        reason: correctReason.trim() || undefined,
        correction: {
          daysWorked: days,
          dailyWage: wage,
          amountReceived: received,
        },
      };
    }

    try {
      const res = await fetch(`/api/commitments/${commitment.id}/action`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(payload),
      });

      if (!res.ok) {
        const errData = await res.json().catch(() => ({}));
        throw new Error(errData.error || 'Failed to submit action.');
      }

      const resData = await res.json();
      setCommitment(resData.commitment);
      setEvents(resData.events || []);
      setDiscrepancy(resData.discrepancy || null);
      setChainVerification(resData.chainVerification || null);
      setActionType(null);
      setSuccessMessage(
        act === 'accept'
          ? '✓ Agreement acknowledged successfully! / समझौता स्वीकार कर लिया गया।'
          : act === 'dispute'
          ? '⚠️ Dispute recorded. / आपत्ति दर्ज कर ली गई।'
          : '✏️ Terms corrected! Status is now "Corrected - awaiting worker".'
      );
    } catch (err: unknown) {
      setError(err instanceof Error ? err.message : 'Error submitting response');
    } finally {
      setSubmitting(false);
    }
  };

  // Item 4: Employer voice acknowledgement
  const startVoiceAck = () => {
    if (typeof window === 'undefined') return;
    const SpeechCtor = window.SpeechRecognition || window.webkitSpeechRecognition;
    if (!SpeechCtor) {
      setError('Aapke browser mein voice recognition uplabdh nahi hai. Kripya neeche button se karein.');
      return;
    }

    try {
      recognitionRef.current?.stop();
    } catch {
      // ignore
    }

    const rec = new SpeechCtor();
    rec.continuous = false;
    rec.interimResults = true;
    rec.lang = 'hi-IN';

    rec.onstart = () => {
      setIsVoiceListening(true);
      setVoiceHeardText('');
    };

    rec.onresult = (e: SpeechRecognitionEvent) => {
      let final = '';
      for (let i = e.resultIndex; i < e.results.length; i++) {
        if (e.results[i].isFinal) final += e.results[i][0].transcript;
      }
      if (final) {
        setIsVoiceListening(false);
        const low = final.trim().toLowerCase();
        setVoiceHeardText(final);

        // "haan sahi hai" -> triggers Accept
        if (/haan|han|sahi|theek|accept|yes|हाँ|सही|ठीक/i.test(low)) {
          handleActionSubmit('accept');
        }
        // "nahi" -> opens Dispute
        else if (/nahi|nahin|galat|dispute|no|गलत|नहीं/i.test(low)) {
          setActionType('dispute');
          setDisputeReason('Voice dispute: ' + final);
        } else {
          setError(`Bolkar samajh nahi aaya ("${final}"). Kripya "haan sahi hai" ya "nahi" boliye.`);
        }
      }
    };

    rec.onerror = () => {
      setIsVoiceListening(false);
    };

    rec.onend = () => {
      setIsVoiceListening(false);
    };

    recognitionRef.current = rec;
    rec.start();
  };

  const statusBadgeColor = (status: string) => {
    switch (status) {
      case 'Acknowledged':
        return 'bg-emerald-100 text-emerald-800 border-emerald-300';
      case 'Disputed':
        return 'bg-rose-100 text-rose-800 border-rose-300';
      case 'Corrected - awaiting worker':
        return 'bg-amber-100 text-amber-800 border-amber-300';
      default:
        return 'bg-yellow-50 text-yellow-800 border-yellow-200';
    }
  };

  return (
    <main className="min-h-screen bg-[#fdf8f0] text-[#1a1a1a] px-4 py-8 flex flex-col items-center">
      <div className="w-full max-w-md">
        {/* Top bar / Logo */}
        <div className="flex items-center justify-between mb-4 no-print">
          <Link href="/" className="flex items-center gap-2 group">
            <span className="text-2xl">🌿</span>
            <div>
              <span className="font-bold text-lg text-[#1b4332] group-hover:underline">BolProof</span>
              <span className="block text-[11px] text-[#4a4a4a] leading-none">सत्यापन / Employer Verification</span>
            </div>
          </Link>

          {/* Item 9: Print button */}
          <button
            onClick={() => window.print()}
            className="flex items-center gap-1 text-xs px-3 py-1.5 rounded-full bg-white text-[#1b4332] border border-[#d8f3dc] font-semibold hover:bg-[#f5edda] transition active:scale-95 shadow-xs"
          >
            <span>🖨️</span>
            <span>Print / प्रिंट</span>
          </button>
        </div>

        {/* Legal Disclaimer Box */}
        <div className="bg-[#fff9ea] border border-[#f4a228] rounded-xl p-3 mb-4 text-xs text-[#4a4a4a] print-card">
          <p className="font-semibold text-[#1b4332] mb-0.5">⚠️ Soochna / Disclaimer:</p>
          <p className="text-[11px] leading-relaxed">
            Yeh ek aapsi bol-chaal ka hisaab record hai. Yeh koi kanooni anubandh (legal contract) nahi hai aur awaaz se pehchaan satyapit nahi hoti.
            <span className="block font-medium text-[#78350f] mt-0.5">
              BolProof informal wage record. Not legally enforceable proof and voice acknowledgement is not verified identity.
            </span>
          </p>
        </div>

        {/* Item 5: Tamper-Evident History Chain Status Banner */}
        {chainVerification && (
          <div
            className={`w-full mb-4 p-3 rounded-xl border text-xs flex items-center justify-between ${
              chainVerification.valid
                ? 'bg-emerald-50 border-emerald-300 text-emerald-900'
                : 'bg-rose-50 border-rose-300 text-rose-900'
            }`}
          >
            <div className="flex items-center gap-2">
              <span className="text-base">{chainVerification.valid ? '🛡️' : '🚨'}</span>
              <div>
                <span className="font-bold block">
                  {chainVerification.valid
                    ? '✓ History verified (इतिहास सत्यापित)'
                    : '⚠️ History altered (इतिहास में बदलाव detected!)'}
                </span>
                <span className="text-[10px] opacity-80">
                  {chainVerification.valid
                    ? `SHA-256 chain verified (${chainVerification.checkedEventsCount} events intact)`
                    : `Tamper detected at event #${chainVerification.brokenEventId}`}
                </span>
              </div>
            </div>
            <span className="text-[10px] font-mono px-2 py-0.5 bg-white/70 rounded-md font-semibold">
              {chainVerification.valid ? 'VALID CHAIN' : 'ALTERED'}
            </span>
          </div>
        )}

        {/* Loading State */}
        {loading && (
          <div className="bg-white rounded-2xl p-8 border border-gray-100 shadow-sm text-center">
            <div className="w-10 h-10 border-4 border-[#2d6a4f] border-t-transparent rounded-full animate-spin mx-auto mb-3" />
            <p className="text-sm font-medium text-[#2d6a4f]">Samjhauta load ho raha hai...</p>
            <p className="text-xs text-[#888]">Loading verbal commitment details...</p>
          </div>
        )}

        {/* Error State */}
        {error && (
          <div className="bg-red-50 border border-red-200 rounded-xl p-4 mb-4 text-xs text-red-700">
            <p className="font-semibold">Truti / Error:</p>
            <p>{error}</p>
          </div>
        )}

        {/* Success Message */}
        {successMessage && (
          <div className="bg-emerald-50 border border-emerald-300 rounded-xl p-4 mb-4 text-xs text-emerald-800 font-semibold">
            {successMessage}
          </div>
        )}

        {/* Main Commitment Card */}
        {!loading && commitment && (
          <div className="bg-white rounded-2xl p-5 shadow-sm border border-[#f5edda] mb-5 print-card">
            <div className="flex items-start justify-between border-b border-gray-100 pb-3 mb-3">
              <div>
                <p className="text-[11px] text-[#888]">Worker recorded with / मालिक / ठेकेदार:</p>
                <h1 className="text-xl font-bold text-[#1b4332] mt-0.5">{commitment.counterparty}</h1>
                <p className="text-[11px] text-[#888] mt-0.5">
                  Recorded: {new Date(commitment.created_at).toLocaleDateString('en-IN', {
                    day: 'numeric',
                    month: 'short',
                    year: 'numeric',
                    hour: '2-digit',
                    minute: '2-digit',
                  })}
                </p>
                {commitment.due_date && (
                  <p className="text-[11px] font-semibold text-blue-700 mt-0.5">
                    📅 Promised Due: {new Date(commitment.due_date).toLocaleDateString('en-IN', { day: 'numeric', month: 'short', year: 'numeric' })}
                  </p>
                )}
              </div>
              <span
                className={`text-[10px] px-2.5 py-1 rounded-full font-bold border ${statusBadgeColor(
                  commitment.status
                )}`}
              >
                {commitment.status === 'Acknowledged'
                  ? '✓ Acknowledged (स्वीकृत)'
                  : commitment.status === 'Disputed'
                  ? '⚠️ Disputed (आपत्ति)'
                  : commitment.status === 'Corrected - awaiting worker'
                  ? '⚖️ Corrected - awaiting worker'
                  : '📝 Self-reported (मजदूर दर्ज)'}
              </span>
            </div>

            {/* Key wage metrics grid */}
            <div className="grid grid-cols-3 gap-2 text-center mb-3">
              <div className="bg-[#f0fdf4] border border-[#dcfce7] rounded-xl p-2.5">
                <span className="text-[11px] text-[#4a4a4a] block">Kaam din / Days</span>
                <span className="text-lg font-bold text-[#1b4332]">{commitment.days_worked}</span>
              </div>
              <div className="bg-[#fefce8] border border-[#fef9c3] rounded-xl p-2.5">
                <span className="text-[11px] text-[#4a4a4a] block">Rozana / Rate</span>
                <span className="text-lg font-bold text-[#92400e]">₹{commitment.daily_wage.toLocaleString('en-IN')}</span>
              </div>
              <div className="bg-[#fef2f2] border border-[#fee2e2] rounded-xl p-2.5">
                <span className="text-[11px] text-[#4a4a4a] block">Mila / Received</span>
                <span className="text-lg font-bold text-[#991b1b]">₹{commitment.amount_received.toLocaleString('en-IN')}</span>
              </div>
            </div>

            {/* Outstanding highlight */}
            <div className="bg-[#1b4332] text-white rounded-xl p-4 flex items-center justify-between mb-4">
              <div>
                <span className="text-xs text-white/80 block">Kul baaki / Outstanding balance:</span>
                <span className="text-2xl font-black text-[#fbbf24]">
                  ₹{commitment.outstanding.toLocaleString('en-IN')}
                </span>
                <span className="text-[11px] text-white/70 block mt-0.5">
                  Kul banta hai: ₹{commitment.earned.toLocaleString('en-IN')}
                </span>
              </div>
              <div className="text-3xl">🤝</div>
            </div>

            {/* Item 1: Discrepancy comparison side-by-side */}
            {discrepancy && discrepancy.hasDiscrepancy && (
              <div className="mb-4 p-3 bg-amber-50 border border-amber-300 rounded-xl text-xs">
                <span className="font-bold text-[#92400e] block mb-1">
                  ⚖️ Discrepancy Comparison (दावा vs मालिक संस्करण):
                </span>
                <div className="bg-white rounded-lg p-2 border border-amber-200 mb-2 overflow-x-auto">
                  <table className="w-full text-[11px] text-left">
                    <thead>
                      <tr className="border-b border-gray-100 text-[#888]">
                        <th className="py-1">Vivran</th>
                        <th className="py-1">Worker Claim</th>
                        <th className="py-1">Employer Version</th>
                        <th className="py-1 text-right">Difference</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-gray-50">
                      <tr>
                        <td className="py-1 font-medium">Days</td>
                        <td className="py-1">{discrepancy.workerClaim.daysWorked}</td>
                        <td className="py-1 font-semibold text-amber-800">{discrepancy.employerVersion.daysWorked}</td>
                        <td className="py-1 text-right font-mono">{discrepancy.difference?.daysDiff ?? discrepancy.diff?.daysWorked ?? 0} din</td>
                      </tr>
                      <tr>
                        <td className="py-1 font-medium">Daily Rate</td>
                        <td className="py-1">₹{discrepancy.workerClaim.dailyWage}</td>
                        <td className="py-1 font-semibold text-amber-800">₹{discrepancy.employerVersion.dailyWage}</td>
                        <td className="py-1 text-right font-mono">₹{discrepancy.difference?.wageDiff ?? discrepancy.diff?.dailyWage ?? 0}</td>
                      </tr>
                      <tr>
                        <td className="py-1 font-medium">Received</td>
                        <td className="py-1">₹{discrepancy.workerClaim.amountReceived}</td>
                        <td className="py-1 font-semibold text-amber-800">₹{discrepancy.employerVersion.amountReceived}</td>
                        <td className="py-1 text-right font-mono">₹{discrepancy.difference?.receivedDiff ?? discrepancy.diff?.amountReceived ?? 0}</td>
                      </tr>
                      <tr className="bg-amber-100/50 font-bold">
                        <td className="py-1">Outstanding</td>
                        <td className="py-1">₹{discrepancy.workerClaim.outstanding.toLocaleString('en-IN')}</td>
                        <td className="py-1 text-amber-900">₹{discrepancy.employerVersion.outstanding.toLocaleString('en-IN')}</td>
                        <td className="py-1 text-right text-rose-700">₹{Math.abs(discrepancy.difference?.outstandingDiff ?? discrepancy.diff?.outstandingRupees ?? 0).toLocaleString('en-IN')}</td>
                      </tr>
                    </tbody>
                  </table>
                </div>

                {/* Mandated Note (Item 1) */}
                <p className="font-semibold text-[#b45309] text-[11px] text-center p-1 bg-amber-100/80 rounded-md">
                  BolProof does not decide who is right.
                </p>
              </div>
            )}

            {/* Original Spoken Audio transcript */}
            {commitment.raw_text && (
              <div className="bg-[#fdf8f0] rounded-xl p-3 border border-[#f5edda] text-xs text-[#4a4a4a] mb-4">
                <span className="font-semibold block text-[#1b4332] mb-0.5">🎙️ Bol ke darj transcript:</span>
                <p className="italic">&ldquo;{commitment.raw_text}&rdquo;</p>
              </div>
            )}

            {/* Item 4: Employer Voice Ack & Manual Action Buttons */}
            <div className="border-t border-gray-100 pt-3 no-print">
              <h2 className="text-xs font-bold text-[#1b4332] uppercase tracking-wider mb-2">
                Aapki pratikriya / Your Confirmation:
              </h2>

              {/* Item 4: Employer Voice Mic Button */}
              <div className="mb-3 p-3 bg-[#fdf8f0] border border-[#f5edda] rounded-xl text-center">
                <button
                  type="button"
                  onClick={startVoiceAck}
                  disabled={isVoiceListening || submitting}
                  className={`w-full py-2.5 px-4 rounded-xl text-xs font-bold transition flex items-center justify-center gap-2 active:scale-95 shadow-xs ${
                    isVoiceListening
                      ? 'bg-rose-600 text-white animate-pulse'
                      : 'bg-[#1b4332] text-white hover:bg-[#2d6a4f]'
                  }`}
                >
                  <span className="text-base">{isVoiceListening ? '🔴' : '🎙️'}</span>
                  <span>
                    {isVoiceListening
                      ? 'Awaaz sun raha hoon... Bolkar swikaar ya virodh karein'
                      : 'Bolkar javab dein ("Haan sahi hai" / "Nahi")'}
                  </span>
                </button>
                {voiceHeardText && (
                  <p className="text-[11px] text-[#4a4a4a] italic mt-1.5">
                    Heard: &ldquo;{voiceHeardText}&rdquo;
                  </p>
                )}
                <p className="text-[10px] text-[#888] mt-1">
                  Boliye: &ldquo;Haan sahi hai&rdquo; (Accept) ya &ldquo;Nahi&rdquo; (Dispute)
                </p>
              </div>

              {/* Manual fallback buttons */}
              <div className="grid grid-cols-3 gap-2">
                <button
                  onClick={() => handleActionSubmit('accept')}
                  disabled={submitting}
                  className="bg-[#2d6a4f] hover:bg-[#1b4332] text-white text-xs font-semibold py-2 px-1.5 rounded-xl transition shadow-xs active:scale-95 disabled:opacity-50"
                >
                  ✓ Accept<br />
                  <span className="text-[10px] opacity-80 font-normal">स्वीकार है</span>
                </button>

                <button
                  onClick={() => setActionType('correct')}
                  disabled={submitting}
                  className="bg-[#f4a228] hover:bg-[#d97706] text-white text-xs font-semibold py-2 px-1.5 rounded-xl transition shadow-xs active:scale-95 disabled:opacity-50"
                >
                  ✏️ Correct<br />
                  <span className="text-[10px] opacity-80 font-normal">बदलें / सुधारें</span>
                </button>

                <button
                  onClick={() => setActionType('dispute')}
                  disabled={submitting}
                  className="bg-white hover:bg-rose-50 text-rose-600 border border-rose-300 text-xs font-semibold py-2 px-1.5 rounded-xl transition active:scale-95 disabled:opacity-50"
                >
                  ✕ Dispute<br />
                  <span className="text-[10px] opacity-80 font-normal">आपत्ति है</span>
                </button>
              </div>
            </div>

            {/* QR Code section for verification (Item 5 & Item 9) */}
            {qrCodeDataUrl && (
              <div className="mt-4 pt-3 border-t border-gray-100 flex items-center justify-between">
                <div>
                  <span className="text-xs font-bold text-[#1b4332] block">🔗 Digital Record Link</span>
                  <p className="text-[10px] text-[#888] max-w-[200px]">
                    Scan QR code with any phone camera to verify this live record.
                  </p>
                </div>
                <img
                  src={qrCodeDataUrl}
                  alt="QR Code to verify record"
                  className="w-16 h-16 rounded-lg border border-gray-200"
                />
              </div>
            )}
          </div>
        )}

        {/* Modal / Action Form Dialog */}
        <AnimatePresence>
          {actionType && commitment && (
            <motion.div
              initial={{ opacity: 0 }}
              animate={{ opacity: 1 }}
              exit={{ opacity: 0 }}
              className="fixed inset-0 bg-black/50 z-50 flex items-center justify-center p-4 no-print"
            >
              <motion.div
                initial={{ scale: 0.95, y: 10 }}
                animate={{ scale: 1, y: 0 }}
                exit={{ scale: 0.95, y: 10 }}
                className="bg-white rounded-2xl p-5 max-w-sm w-full shadow-xl border border-gray-100 max-h-[90vh] overflow-y-auto"
              >
                {actionType === 'dispute' && (
                  <div>
                    <h3 className="font-bold text-lg text-rose-700 mb-1">Dispute Record / आपत्ति दर्ज करें</h3>
                    <p className="text-xs text-[#4a4a4a] mb-3">
                      Asahmati ka kaaran batayein (e.g. din galat hain, advance pehle diya tha):
                    </p>
                    <textarea
                      value={disputeReason}
                      onChange={(e) => setDisputeReason(e.target.value)}
                      placeholder="Kaaran yahan likhein / Enter reason for dispute..."
                      className="w-full text-xs p-3 border border-gray-300 rounded-xl mb-4 focus:ring-2 focus:ring-rose-400 focus:outline-none min-h-[80px]"
                    />
                  </div>
                )}

                {actionType === 'correct' && (
                  <div>
                    <h3 className="font-bold text-lg text-[#b45309] mb-1">Correct Details / आंकड़े सही करें</h3>
                    <p className="text-xs text-[#4a4a4a] mb-3">
                      Apne anusaar sahi sankhyaen bharein (status will become &ldquo;Corrected - awaiting worker&rdquo;):
                    </p>

                    <div className="space-y-2.5 text-xs mb-4">
                      <div>
                        <label className="block text-[#4a4a4a] mb-1">Din Kaam Kiya / Days Worked:</label>
                        <input
                          type="number"
                          value={correctedDays}
                          onChange={(e) => setCorrectedDays(e.target.value)}
                          className="w-full p-2.5 border border-gray-300 rounded-xl"
                        />
                      </div>
                      <div>
                        <label className="block text-[#4a4a4a] mb-1">Rozana Mazdoori / Daily Wage (₹):</label>
                        <input
                          type="number"
                          value={correctedWage}
                          onChange={(e) => setCorrectedWage(e.target.value)}
                          className="w-full p-2.5 border border-gray-300 rounded-xl"
                        />
                      </div>
                      <div>
                        <label className="block text-[#4a4a4a] mb-1">Pehle Diya Gaya / Amount Paid (₹):</label>
                        <input
                          type="number"
                          value={correctedReceived}
                          onChange={(e) => setCorrectedReceived(e.target.value)}
                          className="w-full p-2.5 border border-gray-300 rounded-xl"
                        />
                      </div>
                      <div>
                        <label className="block text-[#4a4a4a] mb-1">Tippani / Reason (optional):</label>
                        <input
                          type="text"
                          value={correctReason}
                          onChange={(e) => setCorrectReason(e.target.value)}
                          placeholder="e.g. 2 din chhutti thi"
                          className="w-full p-2.5 border border-gray-300 rounded-xl"
                        />
                      </div>
                    </div>
                  </div>
                )}

                <div className="flex gap-2">
                  <button
                    disabled={submitting}
                    onClick={() => handleActionSubmit()}
                    className={`flex-1 py-2.5 rounded-xl font-bold text-xs text-white transition ${
                      actionType === 'dispute'
                        ? 'bg-rose-600 hover:bg-rose-700'
                        : 'bg-[#2d6a4f] hover:bg-[#1b4332]'
                    } disabled:opacity-50`}
                  >
                    {submitting ? 'Darj ho raha hai...' : 'Submit / दर्ज करें'}
                  </button>
                  <button
                    disabled={submitting}
                    onClick={() => setActionType(null)}
                    className="py-2.5 px-4 rounded-xl border border-gray-300 text-xs font-semibold text-[#4a4a4a] hover:bg-gray-50"
                  >
                    Cancel
                  </button>
                </div>
              </motion.div>
            </motion.div>
          )}
        </AnimatePresence>

        {/* Append-only Event History Section (Item 5: SHA-256 Hashes) */}
        {events.length > 0 && (
          <div className="bg-white rounded-2xl p-5 shadow-sm border border-[#f5edda] mb-5 print-card">
            <h2 className="text-xs font-bold text-[#1b4332] uppercase tracking-wider mb-3">
              📜 Append-Only Hash Chain / घटनाक्रम
            </h2>

            <div className="space-y-3">
              {events.map((ev) => {
                let parsedDetails: Record<string, unknown> | null = null;
                try {
                  if (ev.details) parsedDetails = JSON.parse(ev.details);
                } catch {
                  // ignore
                }

                return (
                  <div key={ev.id} className="text-xs border-l-2 border-[#2d6a4f] pl-3 py-1">
                    <div className="flex items-center justify-between text-[#888]">
                      <span className="capitalize font-semibold text-[#1a1a1a]">
                        {ev.event_type.replace(/_/g, ' ')} by {ev.actor}
                      </span>
                      <span className="text-[10px]">
                        {new Date(ev.created_at).toLocaleDateString('en-IN', {
                          day: 'numeric',
                          month: 'short',
                          hour: '2-digit',
                          minute: '2-digit',
                        })}
                      </span>
                    </div>

                    {parsedDetails && (
                      <p className="text-[#4a4a4a] text-[11px] mt-0.5">
                        {parsedDetails.reason
                          ? `Reason: ${parsedDetails.reason}`
                          : parsedDetails.note
                          ? `Note: ${parsedDetails.note}`
                          : parsedDetails.amount
                          ? `Amount: ₹${Number(parsedDetails.amount).toLocaleString('en-IN')}`
                          : null}
                      </p>
                    )}

                    {/* SHA-256 Hash Display (Item 5) */}
                    {ev.hash && (
                      <div className="mt-1 font-mono text-[9px] text-[#888] flex items-center gap-1">
                        <span>#hash:</span>
                        <span className="truncate max-w-[220px]" title={ev.hash}>
                          {ev.hash.slice(0, 16)}...{ev.hash.slice(-8)}
                        </span>
                      </div>
                    )}
                  </div>
                );
              })}
            </div>
          </div>
        )}

        {/* Payment History if any */}
        {payments.length > 0 && (
          <div className="bg-white rounded-2xl p-4 shadow-sm border border-[#f5edda] mb-5 text-xs print-card">
            <h3 className="font-bold text-[#1b4332] mb-2">💸 Payment Entries Recorded:</h3>
            <div className="space-y-1.5">
              {payments.map((p) => (
                <div key={p.id} className="flex justify-between items-center bg-[#fdf8f0] p-2 rounded-lg">
                  <span className="font-semibold text-emerald-800">₹{p.amount.toLocaleString('en-IN')}</span>
                  <span className="text-[11px] text-[#888]">
                    {new Date(p.created_at).toLocaleDateString('en-IN', { day: 'numeric', month: 'short' })}
                  </span>
                </div>
              ))}
            </div>
          </div>
        )}

        {/* Back Link */}
        <div className="text-center py-4 no-print">
          <Link href="/" className="text-xs font-semibold text-[#2d6a4f] hover:underline">
            ← BolProof Mukhya Prishth / Home
          </Link>
        </div>
      </div>
    </main>
  );
}
