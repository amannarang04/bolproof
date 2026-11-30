'use client';

import { useState, useEffect, useCallback, use, Suspense } from 'react';
import Link from 'next/link';
import { motion, AnimatePresence } from 'framer-motion';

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
  created_at: string;
}

interface CommitmentEvent {
  id: number;
  commitment_id: number;
  event_type: string;
  actor: string;
  details: string | null;
  created_at: string;
}

interface Payment {
  id: number;
  amount: number;
  note: string | null;
  created_at: string;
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

  const handleActionSubmit = async () => {
    if (!actionType || !commitment) return;
    setSubmitting(true);
    setError(null);
    setSuccessMessage(null);

    let payload: Record<string, unknown> = { action: actionType };

    if (actionType === 'dispute') {
      if (!disputeReason.trim()) {
        setError('Kripya asahmati ka kaaran likhein / Please enter dispute reason.');
        setSubmitting(false);
        return;
      }
      payload.reason = disputeReason.trim();
    } else if (actionType === 'correct') {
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
      setActionType(null);
      setSuccessMessage(
        actionType === 'accept'
          ? 'Agreement acknowledged successfully! / समझौता स्वीकार कर लिया गया।'
          : actionType === 'dispute'
          ? 'Dispute recorded. / आपत्ति दर्ज कर ली गई।'
          : 'Terms corrected and acknowledged! / संशोधन दर्ज और स्वीकार हुआ।'
      );
    } catch (err: unknown) {
      setError(err instanceof Error ? err.message : 'Error submitting response');
    } finally {
      setSubmitting(false);
    }
  };

  const statusBadgeColor = (status: string) => {
    switch (status.toLowerCase()) {
      case 'acknowledged':
        return 'bg-emerald-100 text-emerald-800 border-emerald-300';
      case 'disputed':
        return 'bg-rose-100 text-rose-800 border-rose-300';
      default:
        return 'bg-amber-100 text-amber-800 border-amber-300';
    }
  };

  return (
    <main className="min-h-screen bg-[#fdf8f0] text-[#1a1a1a] px-4 py-8 flex flex-col items-center">
      <div className="w-full max-w-md">
        {/* Top bar / Logo */}
        <div className="flex items-center justify-between mb-6">
          <Link href="/" className="flex items-center gap-2 group">
            <span className="text-2xl">🌿</span>
            <div>
              <span className="font-bold text-lg text-[#1b4332] group-hover:underline">BolProof</span>
              <span className="block text-[11px] text-[#4a4a4a] leading-none">बोलप्रूफ सत्यापन / Verification</span>
            </div>
          </Link>
          <span className="text-xs px-2.5 py-1 rounded-full bg-[#f5edda] text-[#4a4a4a] border border-[#d8f3dc]">
            Employer Portal
          </span>
        </div>

        {/* Legal Disclaimer Box */}
        <div className="bg-[#fff9ea] border border-[#f4a228] rounded-xl p-3 mb-5 text-xs text-[#4a4a4a]">
          <p className="font-semibold text-[#1b4332] mb-1">⚠️ Soochna / Notice:</p>
          <p>
            Yeh ek aapsi hisaab record hai. Yeh koi kanooni anubandh (legal contract) nahi hai.
            <span className="block text-[11px] opacity-80 mt-0.5">
              Self-reported informal wage record. Not legally binding evidence.
            </span>
          </p>
        </div>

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
          <div className="bg-red-50 border border-red-200 rounded-xl p-4 mb-4 text-sm text-red-700">
            <p className="font-semibold">Truti / Error:</p>
            <p>{error}</p>
          </div>
        )}

        {/* Success Message */}
        {successMessage && (
          <div className="bg-emerald-50 border border-emerald-300 rounded-xl p-4 mb-4 text-sm text-emerald-800">
            {successMessage}
          </div>
        )}

        {/* Main Commitment Card */}
        {!loading && commitment && (
          <div className="bg-white rounded-2xl p-5 shadow-sm border border-[#f5edda] mb-5">
            <div className="flex items-start justify-between border-b border-gray-100 pb-4 mb-4">
              <div>
                <p className="text-xs text-[#888]">Worker recorded with / मालिक / ठेकेदार:</p>
                <h1 className="text-xl font-bold text-[#1b4332] mt-0.5">{commitment.counterparty}</h1>
                <p className="text-[11px] text-[#888] mt-1">
                  Recorded: {new Date(commitment.created_at).toLocaleDateString('en-IN', {
                    day: 'numeric',
                    month: 'short',
                    year: 'numeric',
                    hour: '2-digit',
                    minute: '2-digit',
                  })}
                </p>
              </div>
              <span
                className={`text-xs px-2.5 py-1 rounded-full font-semibold border ${statusBadgeColor(
                  commitment.status
                )}`}
              >
                {commitment.status === 'Acknowledged'
                  ? '✓ Acknowledged (स्वीकृत)'
                  : commitment.status === 'Disputed'
                  ? '⚠️ Disputed (आपत्ति)'
                  : '📝 Self-reported (मजदूर द्वारा दर्ज)'}
              </span>
            </div>

            {/* Key wage metrics grid */}
            <div className="grid grid-cols-3 gap-2 text-center mb-4">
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
                <span className="text-xs text-white/80 block">Kul baaki rakam / Outstanding balance:</span>
                <span className="text-2xl font-black text-[#fbbf24]">
                  ₹{commitment.outstanding.toLocaleString('en-IN')}
                </span>
                <span className="text-[11px] text-white/70 block mt-0.5">
                  Kul banta hai: ₹{commitment.earned.toLocaleString('en-IN')}
                </span>
              </div>
              <div className="text-3xl">🤝</div>
            </div>

            {/* Original Spoken Audio transcript */}
            {commitment.raw_text && (
              <div className="bg-[#fdf8f0] rounded-xl p-3 border border-[#f5edda] text-xs text-[#4a4a4a] mb-5">
                <span className="font-semibold block text-[#1b4332] mb-1">🎙️ Bol ke darj kiya gaya transcript:</span>
                <p className="italic">&ldquo;{commitment.raw_text}&rdquo;</p>
              </div>
            )}

            {/* Actions Section for Employer */}
            <div className="border-t border-gray-100 pt-4">
              <h2 className="text-sm font-bold text-[#1b4332] mb-3">
                Aapki pratikriya / Your Confirmation:
              </h2>

              <div className="grid grid-cols-3 gap-2">
                <button
                  onClick={() => setActionType('accept')}
                  className="bg-[#2d6a4f] hover:bg-[#1b4332] text-white text-xs font-semibold py-2.5 px-2 rounded-xl transition shadow-sm active:scale-95"
                >
                  ✓ Accept<br />
                  <span className="text-[10px] opacity-80 font-normal">स्वीकार है</span>
                </button>

                <button
                  onClick={() => setActionType('correct')}
                  className="bg-[#f4a228] hover:bg-[#d97706] text-white text-xs font-semibold py-2.5 px-2 rounded-xl transition shadow-sm active:scale-95"
                >
                  ✏️ Correct<br />
                  <span className="text-[10px] opacity-80 font-normal">बदलें / सही करें</span>
                </button>

                <button
                  onClick={() => setActionType('dispute')}
                  className="bg-white hover:bg-rose-50 text-rose-600 border border-rose-300 text-xs font-semibold py-2.5 px-2 rounded-xl transition active:scale-95"
                >
                  ✕ Dispute<br />
                  <span className="text-[10px] opacity-80 font-normal">आपत्ति है</span>
                </button>
              </div>
            </div>
          </div>
        )}

        {/* Modal / Action Form Dialog */}
        <AnimatePresence>
          {actionType && commitment && (
            <motion.div
              initial={{ opacity: 0 }}
              animate={{ opacity: 1 }}
              exit={{ opacity: 0 }}
              className="fixed inset-0 bg-black/50 z-50 flex items-center justify-center p-4"
            >
              <motion.div
                initial={{ scale: 0.95, y: 10 }}
                animate={{ scale: 1, y: 0 }}
                exit={{ scale: 0.95, y: 10 }}
                className="bg-white rounded-2xl p-5 max-w-sm w-full shadow-xl border border-gray-100 max-h-[90vh] overflow-y-auto"
              >
                {actionType === 'accept' && (
                  <div>
                    <h3 className="font-bold text-lg text-[#1b4332] mb-1">Confirm Agreement?</h3>
                    <p className="text-xs text-[#4a4a4a] mb-4">
                      Aap swikaar kar rahe hain ki ₹{commitment.outstanding.toLocaleString('en-IN')} baaki hai aur sharten sahi hain.
                    </p>
                    <div className="bg-[#f0fdf4] p-3 rounded-xl border border-[#dcfce7] text-xs text-[#166534] mb-4">
                      Status will update to <strong>&ldquo;Acknowledged&rdquo;</strong> in the worker&apos;s records.
                    </div>
                  </div>
                )}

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
                      Apne anusaar sahi sankhyaen bharein (terms will be acknowledged with these values):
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
                    onClick={handleActionSubmit}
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

        {/* Append-only Event History Section */}
        {events.length > 0 && (
          <div className="bg-white rounded-2xl p-5 shadow-sm border border-[#f5edda] mb-5">
            <h2 className="text-xs font-bold text-[#1b4332] uppercase tracking-wider mb-3">
              📜 Agreement History / घटनाक्रम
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
                        {ev.event_type.replace('_', ' ')} by {ev.actor}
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
                  </div>
                );
              })}
            </div>
          </div>
        )}

        {/* Payment History if any */}
        {payments.length > 0 && (
          <div className="bg-white rounded-2xl p-4 shadow-sm border border-[#f5edda] mb-5 text-xs">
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
        <div className="text-center py-4">
          <Link href="/" className="text-xs font-semibold text-[#2d6a4f] hover:underline">
            ← BolProof Mukhya Prishth / Home
          </Link>
        </div>
      </div>
    </main>
  );
}
