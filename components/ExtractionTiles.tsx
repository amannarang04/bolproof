'use client';

import { useState } from 'react';
import { motion, AnimatePresence } from 'framer-motion';
import type { ExtractResult } from '@/app/page';

interface ExtractionTilesProps {
  data: ExtractResult;
  onConfirm: () => void;
  onCorrect: (text: string) => void;
  lang: string;
  isSaving: boolean;
}

interface TileProps {
  label: string;
  labelHi: string;
  value: string | null;
  color: string;
  delay: number;
  direction: 'left' | 'right' | 'up';
}

function Tile({ label, labelHi, value, color, delay, direction }: TileProps) {
  const variants = {
    left: { x: -60, rotate: -6 },
    right: { x: 60, rotate: 6 },
    up: { y: 40, rotate: 0 },
  };

  return (
    <motion.div
      initial={{ ...variants[direction], opacity: 0 }}
      animate={{ x: 0, y: 0, rotate: 0, opacity: 1 }}
      transition={{ delay, type: 'spring', stiffness: 200, damping: 20 }}
      className="rounded-2xl p-4 flex flex-col gap-1 shadow-md flex-1"
      style={{ background: color, minWidth: 90 }}
    >
      <span className="text-xs font-semibold opacity-70">{labelHi}</span>
      <span className="text-[11px] opacity-60">{label}</span>
      <span className="text-xl md:text-2xl font-bold mt-1">
        {value ?? <span className="opacity-40 text-sm">—</span>}
      </span>
    </motion.div>
  );
}

export default function ExtractionTiles({
  data,
  onConfirm,
  onCorrect,
  lang,
  isSaving,
}: ExtractionTilesProps) {
  const [correctionText, setCorrectionText] = useState('');
  const [showCorrection, setShowCorrection] = useState(false);

  const tiles: TileProps[] = [
    {
      label: 'Days Worked',
      labelHi: 'दिन / Days',
      value: data.daysWorked !== null ? `${data.daysWorked} दिन` : null,
      color: '#d8f3dc',
      delay: 0,
      direction: 'left',
    },
    {
      label: 'Daily Rate',
      labelHi: 'रोज / Rate',
      value: data.dailyWage !== null ? `₹${data.dailyWage.toLocaleString('en-IN')}` : null,
      color: '#fef9c3',
      delay: 0.12,
      direction: 'up',
    },
    {
      label: 'Received',
      labelHi: 'मिला / Received',
      value: data.amountReceived !== null ? `₹${data.amountReceived.toLocaleString('en-IN')}` : null,
      color: '#fee2e2',
      delay: 0.24,
      direction: 'right',
    },
  ];

  const hasLadder = data.negotiationOffers && data.negotiationOffers.length > 1;

  return (
    <motion.div
      initial={{ opacity: 0 }}
      animate={{ opacity: 1 }}
      className="w-full max-w-md mb-4"
    >
      {/* Negotiation Offer Ladder (Item 2) */}
      {hasLadder && (
        <motion.div
          initial={{ opacity: 0, y: -10 }}
          animate={{ opacity: 1, y: 0 }}
          className="mb-3 p-3 rounded-2xl bg-[#fffbeb] border border-[#fef08a] shadow-xs"
        >
          <div className="flex items-center justify-between mb-1.5">
            <span className="text-xs font-bold text-[#b45309] flex items-center gap-1">
              <span>🤝</span> Bhav-taal / Rate Negotiation Ladder:
            </span>
            <span className="text-[10px] text-[#92400e] bg-[#fef9c3] px-2 py-0.5 rounded-full font-medium">
              Agreed: ₹{data.dailyWage}
            </span>
          </div>
          <div className="flex items-center gap-2 flex-wrap">
            {data.negotiationOffers!.map((offer, idx) => {
              const isFinal = idx === data.negotiationOffers!.length - 1;
              return (
                <motion.div
                  key={idx}
                  initial={{ scale: 0.8, opacity: 0 }}
                  animate={{ scale: 1, opacity: 1 }}
                  transition={{ delay: 0.1 * idx }}
                  className="flex items-center gap-2"
                >
                  <span
                    className={`px-2.5 py-1 rounded-xl text-xs font-mono font-bold transition-all ${
                      isFinal
                        ? 'bg-[#1b4332] text-white shadow-sm ring-2 ring-[#fbbf24]'
                        : 'bg-white text-gray-400 line-through border border-amber-200'
                    }`}
                  >
                    ₹{offer}
                  </span>
                  {!isFinal && (
                    <span className="text-amber-500 font-bold text-sm">→</span>
                  )}
                </motion.div>
              );
            })}
          </div>
        </motion.div>
      )}

      {/* Due Date Indicator (Item 6) */}
      {(data.dueDate || data.dueDateLabel) && (
        <motion.div
          initial={{ opacity: 0, y: -5 }}
          animate={{ opacity: 1, y: 0 }}
          className="mb-3 px-3 py-2 rounded-xl bg-[#eff6ff] border border-[#bfdbfe] text-xs text-[#1e40af] flex items-center justify-between"
        >
          <span className="font-semibold flex items-center gap-1.5">
            <span>📅</span> Vada / Due Date:
          </span>
          <span className="font-bold bg-white px-2 py-0.5 rounded-lg border border-blue-200">
            {data.dueDateLabel || data.dueDate}
          </span>
        </motion.div>
      )}

      {/* Tiles row */}
      <div className="flex gap-2.5 mb-4">
        {tiles.map((t, i) => (
          <Tile key={i} {...t} />
        ))}
      </div>

      {/* Outstanding card assembles last */}
      {data.outstanding !== null && (
        <motion.div
          initial={{ y: 30, opacity: 0 }}
          animate={{ y: 0, opacity: 1 }}
          transition={{ delay: 0.42, type: 'spring', stiffness: 180, damping: 18 }}
          className="rounded-2xl p-5 mb-4 flex items-center justify-between shadow-lg"
          style={{ background: 'var(--forest)', color: 'white' }}
        >
          <div>
            <p className="text-xs opacity-80">बाकी / Outstanding</p>
            <p className="text-3xl md:text-4xl font-bold">
              ₹{data.outstanding.toLocaleString('en-IN')}
            </p>
          </div>
          <span className="text-5xl">🏦</span>
        </motion.div>
      )}

      {/* Counterparty */}
      {data.counterparty && (
        <motion.div
          initial={{ opacity: 0 }}
          animate={{ opacity: 1 }}
          transition={{ delay: 0.5 }}
          className="text-xs mb-4 px-1 flex items-center justify-between"
          style={{ color: 'var(--text-mid)' }}
        >
          <span>👤 {data.counterparty}</span>
          <span
            className="text-[10px] px-2 py-0.5 rounded-full"
            style={{ background: 'var(--ivory-dark)', color: 'var(--text-mid)' }}
          >
            Self-reported
          </span>
        </motion.div>
      )}

      {/* Confirm / Correct buttons */}
      <motion.div
        initial={{ opacity: 0, y: 10 }}
        animate={{ opacity: 1, y: 0 }}
        transition={{ delay: 0.6 }}
        className="flex flex-col gap-3"
      >
        <button
          className="w-full py-3.5 rounded-2xl text-white font-bold text-base shadow-lg active:scale-95 transition-transform"
          style={{ background: 'var(--forest)' }}
          disabled={isSaving}
          onClick={onConfirm}
        >
          {isSaving ? 'Bachaya ja raha hai...' : '✅ Haan, darj karo / Yes, save'}
        </button>

        <button
          className="w-full py-2.5 rounded-2xl font-semibold border-2 active:scale-95 transition-transform text-xs"
          style={{ borderColor: 'var(--forest)', color: 'var(--forest)', background: 'white' }}
          disabled={isSaving}
          onClick={() => setShowCorrection(v => !v)}
        >
          ✏️ Nahi, theek karo / Correct
        </button>

        <AnimatePresence>
          {showCorrection && (
            <motion.form
              initial={{ opacity: 0, height: 0 }}
              animate={{ opacity: 1, height: 'auto' }}
              exit={{ opacity: 0, height: 0 }}
              onSubmit={(e) => {
                e.preventDefault();
                if (correctionText.trim()) {
                  onCorrect(correctionText.trim());
                  setCorrectionText('');
                  setShowCorrection(false);
                }
              }}
              className="flex gap-2"
            >
              <input
                type="text"
                value={correctionText}
                onChange={e => setCorrectionText(e.target.value)}
                placeholder="Sahi kya hai? e.g. nahi, 10 din"
                className="flex-1 rounded-xl px-4 py-2.5 text-xs border-2 outline-none"
                style={{ borderColor: 'var(--forest-light)', fontSize: '15px' }}
              />
              <button
                type="submit"
                disabled={isSaving}
                className="px-4 rounded-xl text-white font-bold text-sm"
                style={{ background: 'var(--marigold)' }}
              >
                ➤
              </button>
            </motion.form>
          )}
        </AnimatePresence>
      </motion.div>
    </motion.div>
  );
}
