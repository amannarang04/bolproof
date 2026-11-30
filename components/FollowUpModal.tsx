'use client';

import { useState } from 'react';
import { motion } from 'framer-motion';
import type { ExtractResult } from '@/app/page';
import { parseSpokenNumber } from '@/lib/parser';

interface FollowUpModalProps {
  missingField: string;
  partialData: ExtractResult;
  lang: 'hi-IN' | 'en-IN';
  onAnswer: (field: string, value: number | string) => void;
}

const FIELD_PROMPTS: Record<string, { hi: string; en: string; type: 'number' | 'text' }> = {
  daysWorked: { hi: 'कितने दिन काम किया?', en: 'How many days did you work?', type: 'number' },
  dailyWage: { hi: 'रोज के कितने रुपये तय हुए थे?', en: 'What was the daily rate (₹)?', type: 'number' },
  amountReceived: { hi: 'अब तक कितना पैसा मिला?', en: 'How much have you received so far?', type: 'number' },
  counterparty: { hi: 'किसके साथ काम किया? नाम बताइए।', en: 'Who did you work for? Name please.', type: 'text' },
};

export default function FollowUpModal({
  missingField,
  partialData,
  lang,
  onAnswer,
}: FollowUpModalProps) {
  const [inputValue, setInputValue] = useState('');
  const prompt = FIELD_PROMPTS[missingField];

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    const raw = inputValue.trim();
    if (!raw) return;
    if (prompt.type === 'number') {
      const n = parseSpokenNumber(raw);
      if (n !== null && n >= 0) {
        onAnswer(missingField, n);
        setInputValue('');
      }
    } else {
      onAnswer(missingField, raw);
      setInputValue('');
    }
  };

  if (!prompt) return null;

  return (
    <motion.div
      initial={{ opacity: 0, y: 20 }}
      animate={{ opacity: 1, y: 0 }}
      className="w-full max-w-md rounded-2xl p-5 mb-4 shadow-lg"
      style={{ background: 'white', border: '2px solid var(--marigold)' }}
    >
      {/* Partial data summary */}
      <div className="flex gap-2 mb-4 flex-wrap">
        {partialData.daysWorked !== null && (
          <span
            className="text-sm px-3 py-1 rounded-full font-semibold"
            style={{ background: '#d8f3dc', color: 'var(--forest-dark)' }}
          >
            {partialData.daysWorked} दिन
          </span>
        )}
        {partialData.dailyWage !== null && (
          <span
            className="text-sm px-3 py-1 rounded-full font-semibold"
            style={{ background: '#fef9c3', color: '#92400e' }}
          >
            ₹{partialData.dailyWage}/दिन
          </span>
        )}
        {partialData.amountReceived !== null && (
          <span
            className="text-sm px-3 py-1 rounded-full font-semibold"
            style={{ background: '#fee2e2', color: '#991b1b' }}
          >
            मिला: ₹{partialData.amountReceived}
          </span>
        )}
      </div>

      <p className="text-lg font-bold mb-1" style={{ color: 'var(--forest-dark)' }}>
        🤔 {lang === 'hi-IN' ? prompt.hi : prompt.en}
      </p>
      <p className="text-sm mb-4" style={{ color: 'var(--text-light)' }}>
        {lang === 'hi-IN' ? prompt.en : prompt.hi}
      </p>

      <form onSubmit={handleSubmit} className="flex gap-2">
        <input
          autoFocus
          type={prompt.type === 'number' ? 'tel' : 'text'}
          inputMode={prompt.type === 'number' ? 'numeric' : 'text'}
          value={inputValue}
          onChange={e => setInputValue(e.target.value)}
          placeholder={prompt.type === 'number' ? '0' : 'Naam...'}
          className="flex-1 rounded-xl px-4 py-3 border-2 outline-none text-lg font-bold"
          style={{ borderColor: 'var(--marigold)', fontSize: '18px' }}
        />
        <button
          type="submit"
          className="px-5 py-3 rounded-xl text-white font-bold text-lg"
          style={{ background: 'var(--marigold)' }}
        >
          ✓
        </button>
      </form>
    </motion.div>
  );
}
