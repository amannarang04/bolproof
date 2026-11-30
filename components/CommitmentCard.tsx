'use client';

import { useState, useRef, useEffect, useCallback } from 'react';
import { motion, AnimatePresence } from 'framer-motion';
import type { Commitment, Payment, DiscrepancyComparison } from '@/lib/db';
import { parseNegotiationOffers } from '@/lib/parser';

interface CommitmentCardProps {
  commitment: Commitment;
  onRefresh: () => void | Promise<void>;
  lang: string;
}

export default function CommitmentCard({ commitment, onRefresh, lang }: CommitmentCardProps) {
  const [expanded, setExpanded] = useState(false);
  const [payAmount, setPayAmount] = useState('');
  const [paying, setPaying] = useState(false);
  const [paySuccess, setPaySuccess] = useState(false);
  const [paymentError, setPaymentError] = useState<string | null>(null);
  const [reviewAmount, setReviewAmount] = useState<number | null>(null);
  const [payments, setPayments] = useState<Payment[]>([]);
  const [paymentsLoaded, setPaymentsLoaded] = useState(false);
  const [copied, setCopied] = useState(false);
  const paymentRequestKeyRef = useRef<string | null>(null);

  // Discrepancy state (Item 1)
  const [discrepancy, setDiscrepancy] = useState<DiscrepancyComparison | null>(null);
  const [resolvingWorkerAction, setResolvingWorkerAction] = useState(false);
  const [workerActionMsg, setWorkerActionMsg] = useState<string | null>(null);

  const c = commitment;
  const pct = c.earned > 0 ? Math.min(100, (c.amount_received / c.earned) * 100) : 0;
  const isSettled = c.outstanding <= 0;
  const isAwaitingWorker = c.status === 'Corrected - awaiting worker';

  // Parse negotiation offers from raw_text or events (Item 2)
  const negotiationOffers = parseNegotiationOffers(c.raw_text).offers;

  const loadDiscrepancyAndPayments = useCallback(async () => {
    try {
      const response = await fetch(`/api/commitments/${c.id}/action`);
      if (response.ok) {
        const data = await response.json();
        if (data.discrepancy?.hasDiscrepancy) {
          setDiscrepancy(data.discrepancy);
        }
        if (data.payments) {
          setPayments(data.payments);
          setPaymentsLoaded(true);
        }
      }
    } catch {
      // ignore
    }
  }, [c.id]);

  useEffect(() => {
    if (isAwaitingWorker) {
      loadDiscrepancyAndPayments();
    }
  }, [isAwaitingWorker, loadDiscrepancyAndPayments]);

  const toggleExpanded = async () => {
    const shouldLoad = !expanded && (!paymentsLoaded || isAwaitingWorker);
    setExpanded((value) => !value);
    if (!shouldLoad) return;
    setPaymentError(null);
    try {
      await loadDiscrepancyAndPayments();
      if (!paymentsLoaded) {
        const response = await fetch(`/api/commitments/${c.id}/payments`);
        if (response.ok) {
          const data: { payments: Payment[] } = await response.json();
          setPayments(data.payments);
          setPaymentsLoaded(true);
        }
      }
    } catch {
      setPaymentError(
        lang === 'hi-IN'
          ? 'Itihas load nahi ho paya.'
          : 'History could not be loaded.'
      );
    }
  };

  const reviewPayment = (e: React.FormEvent) => {
    e.preventDefault();
    const amount = parseInt(payAmount, 10);
    if (!Number.isSafeInteger(amount) || amount <= 0) {
      setPaymentError(lang === 'hi-IN' ? 'Sahi rakam darj karein.' : 'Enter a valid amount.');
      return;
    }
    paymentRequestKeyRef.current = crypto.randomUUID();
    setPaymentError(null);
    setReviewAmount(amount);
  };

  const confirmPayment = async () => {
    if (!reviewAmount || !paymentRequestKeyRef.current) return;
    setPaying(true);
    setPaymentError(null);
    try {
      const response = await fetch(`/api/commitments/${c.id}/payments`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          amount: reviewAmount,
          idempotencyKey: paymentRequestKeyRef.current,
        }),
      });
      if (!response.ok) throw new Error('Payment could not be saved.');
      const data: { payments: Payment[] } = await response.json();
      setPayments(data.payments);
      setPaymentsLoaded(true);
      setPayAmount('');
      setReviewAmount(null);
      paymentRequestKeyRef.current = null;
      setPaySuccess(true);
      setTimeout(() => setPaySuccess(false), 2000);
      try {
        await onRefresh();
      } catch {
        setPaymentError(
          lang === 'hi-IN'
            ? 'Payment darj hua, par balance refresh nahi hua.'
            : 'Payment was saved, but the balance could not be refreshed.'
        );
      }
    } catch {
      setPaymentError(
        lang === 'hi-IN'
          ? 'Payment darj nahi hua. Dobara koshish karein.'
          : 'Payment was not saved. Please try again.'
      );
    } finally {
      setPaying(false);
    }
  };

  // Item 1: Worker accept or dispute employer correction
  const handleWorkerResolution = async (action: 'worker_accept_correction' | 'worker_dispute_correction') => {
    setResolvingWorkerAction(true);
    setWorkerActionMsg(null);
    try {
      const res = await fetch(`/api/commitments/${c.id}/action`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ action }),
      });
      if (!res.ok) throw new Error('Action failed');
      setWorkerActionMsg(
        action === 'worker_accept_correction'
          ? '✓ Malik ka sudhaar swikaar kar liya gaya (Accepted).'
          : '⚠️ Asahmati jaari rakhi gayi hai (Disputed).'
      );
      await onRefresh();
      await loadDiscrepancyAndPayments();
    } catch {
      setWorkerActionMsg('Action could not be saved. Try again.');
    } finally {
      setResolvingWorkerAction(false);
    }
  };

  const getShareLink = () => {
    if (typeof window === 'undefined') return `/a/${c.id}`;
    return `${window.location.origin}/a/${c.id}`;
  };

  const handleCopyLink = async (e: React.MouseEvent) => {
    e.stopPropagation();
    const link = getShareLink();
    try {
      await navigator.clipboard.writeText(link);
      setCopied(true);
      setTimeout(() => setCopied(false), 2500);
    } catch {
      prompt(lang === 'hi-IN' ? 'Link copy karein:' : 'Copy share link:', link);
    }
  };

  const handleWhatsAppShare = (e: React.MouseEvent) => {
    e.stopPropagation();
    const link = getShareLink();
    const text =
      lang === 'hi-IN'
        ? `Namaste ${c.counterparty} ji, hamare BolProof hisaab ke anusaar: ${c.days_worked} din kaam, ₹${c.daily_wage}/din, kul baaki ₹${c.outstanding.toLocaleString('en-IN')}. Kripya is link par jaakar dekhein aur swikaar karein: ${link}`
        : `Hello ${c.counterparty}, as per our BolProof wage agreement record: ${c.days_worked} days, ₹${c.daily_wage}/day, outstanding ₹${c.outstanding.toLocaleString('en-IN')}. Please view and acknowledge here: ${link}`;

    const url = `https://wa.me/?text=${encodeURIComponent(text)}`;
    window.open(url, '_blank', 'noopener,noreferrer');
  };

  const statusBadgeStyle = (status: string) => {
    switch (status) {
      case 'Acknowledged':
        return {
          background: '#d1fae5',
          color: '#065f46',
          label: '✓ Acknowledged (स्वीकृत)',
        };
      case 'Disputed':
        return {
          background: '#fee2e2',
          color: '#991b1b',
          label: '⚠️ Disputed (आपत्ति)',
        };
      case 'Corrected - awaiting worker':
        return {
          background: '#fef3c7',
          color: '#92400e',
          label: '⚖️ Corrected - awaiting worker (मालिक ने बदला)',
        };
      default:
        return {
          background: '#fef9c3',
          color: '#92400e',
          label: '📝 Self-reported (मजदूर दर्ज)',
        };
    }
  };

  const badge = statusBadgeStyle(c.status);

  return (
    <motion.div
      layout
      initial={{ opacity: 0, y: 20 }}
      animate={{ opacity: 1, y: 0 }}
      className="rounded-2xl overflow-hidden shadow-xs hover:shadow-md transition-shadow border border-[#f5edda]"
      style={{
        background: 'white',
        borderColor: isAwaitingWorker ? '#f59e0b' : isSettled ? 'var(--success)' : undefined,
      }}
    >
      {/* Header */}
      <div className="p-4 cursor-pointer" onClick={toggleExpanded}>
        <div className="flex items-start justify-between mb-2">
          <div>
            <div className="flex items-center gap-1.5 mb-1 flex-wrap">
              <span className="font-bold text-base md:text-lg" style={{ color: 'var(--forest-dark)' }}>
                {c.counterparty}
              </span>
              <span
                className="text-[10px] px-2 py-0.5 rounded-full font-bold"
                style={{
                  background: badge.background,
                  color: badge.color,
                }}
              >
                {badge.label}
              </span>
            </div>
            <div className="flex items-center gap-2 text-[11px] text-[#888]">
              <span>
                {new Date(c.created_at).toLocaleDateString('en-IN', {
                  day: 'numeric',
                  month: 'short',
                  year: 'numeric',
                })}
              </span>
              {/* Due Date Badge (Item 6) */}
              {c.due_date && (
                <span className="bg-blue-50 text-blue-700 px-2 py-0.5 rounded-md font-medium text-[10px] border border-blue-200">
                  📅 Due: {new Date(c.due_date).toLocaleDateString('en-IN', { day: 'numeric', month: 'short' })}
                </span>
              )}
            </div>
          </div>
          <div className="text-right">
            <p className="text-[11px]" style={{ color: 'var(--text-light)' }}>
              {lang === 'hi-IN' ? 'बाकी / Due' : 'Outstanding'}
            </p>
            <p
              className="text-xl md:text-2xl font-black"
              style={{ color: isSettled ? 'var(--success)' : 'var(--danger)' }}
            >
              {isSettled ? '✅ Settled' : `₹${c.outstanding.toLocaleString('en-IN')}`}
            </p>
          </div>
        </div>

        {/* Negotiation ladder on card (Item 2) */}
        {negotiationOffers.length > 1 && (
          <div className="my-2 p-2 rounded-xl bg-[#fffbeb] border border-[#fef08a] text-[11px] flex items-center justify-between">
            <span className="text-[#92400e] font-semibold">🤝 Negotiation:</span>
            <div className="flex items-center gap-1.5 font-mono">
              {negotiationOffers.map((o, idx) => (
                <span key={idx} className="flex items-center gap-1">
                  <span className={idx === negotiationOffers.length - 1 ? 'font-bold text-[#1b4332]' : 'line-through text-gray-400'}>
                    ₹{o}
                  </span>
                  {idx < negotiationOffers.length - 1 && <span className="text-amber-500 font-bold">→</span>}
                </span>
              ))}
            </div>
          </div>
        )}

        {/* Summary row */}
        <div className="flex gap-2.5 text-xs mt-1 flex-wrap" style={{ color: 'var(--text-mid)' }}>
          <span>📅 {c.days_worked} दिन</span>
          <span>•</span>
          <span>💵 ₹{c.daily_wage}/दिन</span>
          <span>•</span>
          <span>🏦 ₹{c.earned.toLocaleString('en-IN')} banta hai</span>
        </div>

        {/* Progress bar */}
        <div
          className="mt-3 rounded-full overflow-hidden"
          style={{ height: 6, background: 'var(--ivory-dark)' }}
        >
          <div
            className="h-full rounded-full transition-all duration-700"
            style={{
              width: `${pct}%`,
              background: isSettled ? 'var(--success)' : 'var(--marigold)',
            }}
          />
        </div>
        <p className="text-[11px] mt-1" style={{ color: 'var(--text-light)' }}>
          ₹{c.amount_received.toLocaleString('en-IN')} of ₹{c.earned.toLocaleString('en-IN')} mila ({pct.toFixed(0)}%)
        </p>

        {/* Quick Share Bar on card */}
        <div className="mt-3 pt-2.5 border-t border-gray-100 flex items-center justify-between text-xs">
          <div className="flex items-center gap-2">
            <button
              onClick={handleCopyLink}
              title="Copy public employer confirmation link"
              className="flex items-center gap-1 px-2.5 py-1 rounded-lg bg-[#fdf8f0] border border-[#f5edda] text-[#1b4332] font-medium hover:bg-[#f5edda] transition active:scale-95 text-[11px]"
            >
              <span>🔗</span>
              <span>{copied ? 'Copied! ✓' : 'Share link'}</span>
            </button>

            <button
              onClick={handleWhatsAppShare}
              title="Share via WhatsApp to Employer"
              className="flex items-center gap-1 px-2.5 py-1 rounded-lg bg-[#25D366]/10 text-[#075E54] border border-[#25D366]/30 font-medium hover:bg-[#25D366]/20 transition active:scale-95 text-[11px]"
            >
              <span>💬</span>
              <span>WhatsApp</span>
            </button>
          </div>

          <span className="text-[11px] text-[#2d6a4f] font-semibold hover:underline">
            {expanded ? (lang === 'hi-IN' ? 'Chhupayein ▲' : 'Less ▲') : (lang === 'hi-IN' ? 'Vivran dekhein ▼' : 'Details ▼')}
          </span>
        </div>
      </div>

      {/* Discrepancy Box if employer corrected (Item 1) */}
      {(isAwaitingWorker || (discrepancy && discrepancy.hasDiscrepancy)) && (
        <div className="mx-4 mb-3 p-3.5 rounded-xl bg-[#fffbeb] border border-[#f59e0b] text-xs">
          <div className="flex items-center justify-between mb-2">
            <span className="font-bold text-[#b45309] flex items-center gap-1">
              <span>⚖️</span> Malik Ne Sudhaar Kiya / Discrepancy
            </span>
            <span className="text-[10px] bg-amber-200 text-amber-900 px-2 py-0.5 rounded-full font-bold">
              Action Required
            </span>
          </div>

          {/* Comparison Table */}
          {discrepancy && (
            <div className="bg-white rounded-lg p-2 border border-amber-200 mb-2 overflow-x-auto">
              <table className="w-full text-[11px] text-left">
                <thead>
                  <tr className="border-b border-gray-100 text-[#888]">
                    <th className="py-1">Vivran</th>
                    <th className="py-1">Aapka Daawa</th>
                    <th className="py-1">Malik Ka</th>
                    <th className="py-1 text-right">Antar (Diff)</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-gray-50">
                  <tr>
                    <td className="py-1 font-medium">Kaam Din</td>
                    <td className="py-1">{discrepancy.workerClaim.daysWorked} din</td>
                    <td className="py-1 font-semibold text-amber-800">{discrepancy.employerVersion.daysWorked} din</td>
                    <td className="py-1 text-right font-mono">{discrepancy.difference?.daysDiff ?? discrepancy.diff?.daysWorked ?? 0} din</td>
                  </tr>
                  <tr>
                    <td className="py-1 font-medium">Rozana Rate</td>
                    <td className="py-1">₹{discrepancy.workerClaim.dailyWage}</td>
                    <td className="py-1 font-semibold text-amber-800">₹{discrepancy.employerVersion.dailyWage}</td>
                    <td className="py-1 text-right font-mono">₹{discrepancy.difference?.wageDiff ?? discrepancy.diff?.dailyWage ?? 0}</td>
                  </tr>
                  <tr>
                    <td className="py-1 font-medium">Pehle Mila</td>
                    <td className="py-1">₹{discrepancy.workerClaim.amountReceived}</td>
                    <td className="py-1 font-semibold text-amber-800">₹{discrepancy.employerVersion.amountReceived}</td>
                    <td className="py-1 text-right font-mono">₹{discrepancy.difference?.receivedDiff ?? discrepancy.diff?.amountReceived ?? 0}</td>
                  </tr>
                  <tr className="bg-amber-50/60 font-bold">
                    <td className="py-1">Kul Baaki</td>
                    <td className="py-1">₹{discrepancy.workerClaim.outstanding.toLocaleString('en-IN')}</td>
                    <td className="py-1 text-amber-900">₹{discrepancy.employerVersion.outstanding.toLocaleString('en-IN')}</td>
                    <td className="py-1 text-right text-rose-700">₹{Math.abs(discrepancy.difference?.outstandingDiff ?? discrepancy.diff?.outstandingRupees ?? 0).toLocaleString('en-IN')}</td>
                  </tr>
                </tbody>
              </table>
            </div>
          )}

          {/* Mandated Discrepancy Note */}
          <div className="p-2 bg-amber-100/60 rounded-lg text-[11px] text-[#92400e] font-semibold mb-3">
            ⚖️ BolProof does not decide who is right. (बोलप्रूफ यह तय नहीं करता कि कौन सही है।)
          </div>

          {/* Worker Decision Buttons */}
          {isAwaitingWorker && (
            <div className="flex gap-2">
              <button
                disabled={resolvingWorkerAction}
                onClick={() => handleWorkerResolution('worker_accept_correction')}
                className="flex-1 py-2 px-3 rounded-lg bg-[#2d6a4f] hover:bg-[#1b4332] text-white font-bold text-[11px] transition active:scale-95 disabled:opacity-50"
              >
                ✓ Swikaar karein (Accept)
              </button>
              <button
                disabled={resolvingWorkerAction}
                onClick={() => handleWorkerResolution('worker_dispute_correction')}
                className="flex-1 py-2 px-3 rounded-lg bg-rose-600 hover:bg-rose-700 text-white font-bold text-[11px] transition active:scale-95 disabled:opacity-50"
              >
                ⚠️ Asahmati rakhein (Keep Disputing)
              </button>
            </div>
          )}

          {workerActionMsg && (
            <p className="mt-2 text-[11px] font-bold text-center text-[#1b4332]">
              {workerActionMsg}
            </p>
          )}
        </div>
      )}

      {/* Expanded detail */}
      {expanded && (
        <motion.div
          initial={{ opacity: 0, height: 0 }}
          animate={{ opacity: 1, height: 'auto' }}
          className="px-4 pb-4 border-t"
          style={{ borderColor: 'var(--ivory-dark)' }}
        >
          {/* Raw text */}
          <p className="text-xs italic mt-3 mb-3 text-[#4a4a4a]">
            &ldquo;{c.raw_text}&rdquo;
          </p>

          {/* Add payment */}
          {!isSettled && reviewAmount === null && (
            <form onSubmit={reviewPayment} className="flex gap-2 items-center">
              <label className="text-xs font-semibold" style={{ color: 'var(--forest)' }}>
                💸 Payment:
              </label>
              <input
                type="tel"
                inputMode="numeric"
                value={payAmount}
                onChange={(e) => setPayAmount(e.target.value)}
                placeholder="₹"
                className="flex-1 rounded-xl px-3 py-1.5 border-2 text-xs outline-none"
                style={{ borderColor: 'var(--forest-light)', fontSize: '15px' }}
              />
              <button
                type="submit"
                disabled={paying}
                className="px-3 py-1.5 rounded-xl text-white text-xs font-bold disabled:opacity-60"
                style={{ background: 'var(--forest)' }}
              >
                {paying ? '...' : 'Add'}
              </button>
            </form>
          )}

          {reviewAmount !== null && (
            <div className="mt-3 rounded-xl p-3" style={{ background: 'var(--ivory-dark)' }}>
              <p className="text-xs mb-3 font-semibold">
                {lang === 'hi-IN' ? 'Payment confirm karein:' : 'Confirm this payment:'}
                {' '}₹{reviewAmount.toLocaleString('en-IN')}
              </p>
              <div className="flex gap-2">
                <button
                  type="button"
                  disabled={paying}
                  onClick={confirmPayment}
                  className="flex-1 rounded-xl px-3 py-2 text-xs font-bold text-white disabled:opacity-60"
                  style={{ background: 'var(--forest)' }}
                >
                  {lang === 'hi-IN' ? 'Haan, darj karo' : 'Yes, record it'}
                </button>
                <button
                  type="button"
                  disabled={paying}
                  onClick={() => {
                    setReviewAmount(null);
                    paymentRequestKeyRef.current = null;
                  }}
                  className="rounded-xl border-2 px-3 py-2 text-xs font-bold disabled:opacity-60"
                  style={{ borderColor: 'var(--forest)', color: 'var(--forest)' }}
                >
                  {lang === 'hi-IN' ? 'Nahi' : 'Cancel'}
                </button>
              </div>
            </div>
          )}

          {paymentError && (
            <p className="mt-2 text-xs" style={{ color: 'var(--danger)' }}>
              {paymentError}
            </p>
          )}

          {payments.length > 0 && (
            <div className="mt-4">
              <h3 className="text-xs font-bold mb-2" style={{ color: 'var(--forest-dark)' }}>
                Payments / भुगतान इतिहास
              </h3>
              <ul className="space-y-1.5">
                {payments.map((payment) => (
                  <li key={payment.id} className="flex justify-between gap-3 text-xs bg-[#fdf8f0] p-1.5 rounded-lg">
                    <span className="font-semibold text-emerald-800">₹{payment.amount.toLocaleString('en-IN')}</span>
                    <time className="text-[10px]" style={{ color: 'var(--text-light)' }}>
                      {new Date(payment.created_at).toLocaleString('en-IN')}
                    </time>
                  </li>
                ))}
              </ul>
            </div>
          )}

          {paySuccess && (
            <p className="text-xs mt-2" style={{ color: 'var(--success)' }}>
              ✅ Payment darj ho gaya!
            </p>
          )}
        </motion.div>
      )}
    </motion.div>
  );
}
