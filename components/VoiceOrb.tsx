'use client';

import { useState, useRef, useCallback } from 'react';
import { motion, AnimatePresence } from 'framer-motion';
import type { FlowState } from '@/app/page';

interface VoiceOrbProps {
  state: FlowState;
  lang: 'hi-IN' | 'en-IN';
  onTranscript: (text: string) => void;
  onTextInput: (text: string) => void;
}

// Extend Window with SpeechRecognition (not in all TS lib versions)
interface SpeechRecognitionEvent extends Event {
  resultIndex: number;
  results: SpeechRecognitionResultList;
}

interface SpeechRecognitionInstance extends EventTarget {
  continuous: boolean;
  interimResults: boolean;
  lang: string;
  maxAlternatives: number;
  start(): void;
  stop(): void;
  onstart: ((this: SpeechRecognitionInstance, ev: Event) => void) | null;
  onend: ((this: SpeechRecognitionInstance, ev: Event) => void) | null;
  onerror: ((this: SpeechRecognitionInstance, ev: Event) => void) | null;
  onresult: ((this: SpeechRecognitionInstance, ev: SpeechRecognitionEvent) => void) | null;
}

declare global {
  interface Window {
    SpeechRecognition: { new(): SpeechRecognitionInstance };
    webkitSpeechRecognition: { new(): SpeechRecognitionInstance };
  }
}

export default function VoiceOrb({ state, lang, onTranscript, onTextInput }: VoiceOrbProps) {
  const [isListening, setIsListening] = useState(false);
  const [interimText, setInterimText] = useState('');
  const [textInput, setTextInput] = useState('');
  const [showText, setShowText] = useState(false);
  const recognitionRef = useRef<SpeechRecognitionInstance | null>(null);

  const isActive =
    state === 'idle' ||
    state === 'listening' ||
    state === 'followup' ||
    state === 'confirming';

  const startListening = useCallback(() => {
    const SpeechRecognitionCtor =
      window.SpeechRecognition || window.webkitSpeechRecognition;
    if (!SpeechRecognitionCtor) {
      setShowText(true);
      return;
    }

    const recognition = new SpeechRecognitionCtor();
    recognition.continuous = false;
    recognition.interimResults = true;
    recognition.lang = lang;
    recognition.maxAlternatives = 1;

    recognition.onstart = () => {
      setIsListening(true);
      setInterimText('');
    };

    recognition.onresult = (event: SpeechRecognitionEvent) => {
      let interim = '';
      let final = '';
      for (let i = event.resultIndex; i < event.results.length; i++) {
        const t = event.results[i][0].transcript;
        if (event.results[i].isFinal) final += t;
        else interim += t;
      }
      setInterimText(interim || final);
      if (final) {
        setIsListening(false);
        setInterimText('');
        onTranscript(final.trim());
      }
    };

    recognition.onerror = () => {
      setIsListening(false);
      setInterimText('');
      setShowText(true);
    };

    recognition.onend = () => {
      setIsListening(false);
    };

    recognitionRef.current = recognition;
    try {
      recognition.start();
    } catch {
      setIsListening(false);
      setShowText(true);
    }
  }, [lang, onTranscript]);

  const stopListening = useCallback(() => {
    recognitionRef.current?.stop();
    setIsListening(false);
  }, []);

  const handleOrbClick = () => {
    if (!isActive) return;
    if (isListening) {
      stopListening();
    } else {
      startListening();
    }
  };

  const handleTextSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    if (textInput.trim()) {
      onTextInput(textInput.trim());
      setTextInput('');
      setShowText(false);
    }
  };

  const orbColor = isListening
    ? 'var(--danger)'
    : state === 'processing'
    ? 'var(--marigold)'
    : state === 'confirming'
    ? 'var(--marigold)'
    : 'var(--forest)';

  const orbLabel = isListening
    ? 'सुन रहा हूँ... रुकने के लिए दबाएं'
    : state === 'processing'
    ? '...'
    : state === 'confirming'
    ? 'Haan bolkar confirm karein'
    : state === 'followup'
    ? 'Jawab boliye'
    : state === 'done'
    ? '✅'
    : 'बोलिए / Tap to speak';

  return (
    <div className="flex flex-col items-center gap-5">
      {/* Orb */}
      <div className="relative flex items-center justify-center" style={{ width: 160, height: 160 }}>
        {/* Ripple rings */}
        {isListening && (
          <>
            <motion.div
              className="absolute rounded-full ripple"
              style={{ width: 160, height: 160, border: '3px solid var(--danger)' }}
              animate={{ scale: [1, 1.8], opacity: [0.6, 0] }}
              transition={{ duration: 1.4, repeat: Infinity, ease: 'easeOut' }}
            />
            <motion.div
              className="absolute rounded-full ripple"
              style={{ width: 160, height: 160, border: '3px solid var(--danger)' }}
              animate={{ scale: [1, 1.5], opacity: [0.4, 0] }}
              transition={{ duration: 1.4, repeat: Infinity, ease: 'easeOut', delay: 0.4 }}
            />
          </>
        )}

        {/* Main orb */}
        <motion.button
          onClick={handleOrbClick}
          disabled={!isActive && !isListening}
          className="relative z-10 rounded-full flex flex-col items-center justify-center shadow-2xl cursor-pointer select-none"
          style={{
            width: 140,
            height: 140,
            background: `radial-gradient(circle at 35% 35%, ${orbColor}cc, ${orbColor})`,
            border: '4px solid rgba(255,255,255,0.3)',
          }}
          whileTap={{ scale: 0.93 }}
          animate={isListening ? { scale: [1, 1.04, 1] } : {}}
          transition={isListening ? { duration: 0.9, repeat: Infinity } : {}}
        >
          <span className="text-4xl mb-1" role="img" aria-label="mic">
            {isListening ? '🔴' : state === 'processing' ? '⏳' : '🎙️'}
          </span>
          <span className="text-white text-xs font-semibold text-center px-2 leading-tight">
            {isListening
              ? 'सुन रहा हूँ'
              : state === 'processing'
              ? '...'
              : state === 'confirming'
              ? 'Haan?'
              : 'बोलिए'}
          </span>
        </motion.button>
      </div>

      {/* Interim transcript */}
      <AnimatePresence>
        {interimText && (
          <motion.p
            initial={{ opacity: 0, y: 8 }}
            animate={{ opacity: 1, y: 0 }}
            exit={{ opacity: 0 }}
            className="text-sm italic text-center max-w-xs"
            style={{ color: 'var(--text-mid)' }}
          >
            {interimText}
          </motion.p>
        )}
      </AnimatePresence>

      {/* Orb label (not listening) */}
      {!isListening && !interimText && isActive && (
        <p className="text-sm text-center" style={{ color: 'var(--text-mid)' }}>
          {orbLabel}
        </p>
      )}

      {/* Text input toggle */}
      <button
        className="text-xs underline"
        style={{ color: 'var(--forest-light)' }}
        onClick={() => setShowText(v => !v)}
      >
        {showText ? '✕ Text band karein' : '⌨️ Type karein (fallback)'}
      </button>

      <AnimatePresence>
        {showText && (
          <motion.form
            initial={{ opacity: 0, height: 0 }}
            animate={{ opacity: 1, height: 'auto' }}
            exit={{ opacity: 0, height: 0 }}
            onSubmit={handleTextSubmit}
            className="w-full max-w-xs flex gap-2"
          >
            <input
              type="text"
              value={textInput}
              onChange={e => setTextInput(e.target.value)}
              placeholder="Yahan type karein..."
              className="flex-1 rounded-xl px-4 py-3 text-sm border-2 outline-none focus:border-forest"
              style={{
                borderColor: 'var(--forest-light)',
                background: 'white',
                fontSize: '16px', // prevent mobile zoom
              }}
            />
            <button
              type="submit"
              className="px-4 py-3 rounded-xl text-white font-bold"
              style={{ background: 'var(--forest)' }}
            >
              ➤
            </button>
          </motion.form>
        )}
      </AnimatePresence>
    </div>
  );
}
