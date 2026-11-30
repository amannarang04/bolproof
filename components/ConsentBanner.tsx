'use client';

import { motion } from 'framer-motion';

interface ConsentBannerProps {
  onAccept: () => void;
}

export default function ConsentBanner({ onAccept }: ConsentBannerProps) {
  return (
    <main
      className="min-h-screen flex flex-col items-center justify-center px-6"
      style={{ background: 'var(--ivory)' }}
    >
      <motion.div
        initial={{ opacity: 0, y: 30 }}
        animate={{ opacity: 1, y: 0 }}
        className="max-w-sm w-full text-center"
      >
        {/* Logo */}
        <div
          className="w-20 h-20 rounded-3xl mx-auto mb-6 flex items-center justify-center text-5xl shadow-lg"
          style={{ background: 'var(--forest)' }}
        >
          🌿
        </div>

        <h1 className="text-3xl font-bold mb-1" style={{ color: 'var(--forest-dark)' }}>
          BolProof
        </h1>
        <p className="text-sm mb-8" style={{ color: 'var(--text-mid)' }}>
          Jo bola, woh darj hua · जो बोला, वो दर्ज हुआ
        </p>

        {/* Consent note */}
        <div
          className="rounded-2xl p-5 mb-6 text-left"
          style={{ background: 'var(--ivory-dark)', border: '2px solid var(--marigold)' }}
        >
          <p className="font-bold mb-2" style={{ color: 'var(--forest-dark)' }}>
            📋 Yeh jaanna zaroori hai:
          </p>
          <ul className="text-sm space-y-2" style={{ color: 'var(--text-mid)' }}>
            <li>✅ Aapki awaaz save nahi hoti; transcript aur record app ke local database mein save hote hain.</li>
            <li>ℹ️ Speech recognition aapke browser ya uske provider ke through process ho sakti hai.</li>
            <li>⚠️ Yeh aapka personal record hai; legal enforceability ki guarantee nahi hai.</li>
          </ul>
          <p className="text-xs mt-3" style={{ color: 'var(--text-light)' }}>
            Self-reported record only. BolProof does not guarantee legal enforceability.
          </p>
        </div>

        <button
          onClick={onAccept}
          className="w-full py-4 rounded-2xl text-white font-bold text-lg shadow-lg active:scale-95 transition-transform"
          style={{ background: 'var(--forest)' }}
        >
          Samjha, shuru karein →
        </button>
        <p className="text-xs mt-3" style={{ color: 'var(--text-light)' }}>
          Proceed / आगे बढ़ें
        </p>
      </motion.div>
    </main>
  );
}
