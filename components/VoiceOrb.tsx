'use client';

import { useState, useRef, useCallback, useEffect } from 'react';
import { motion, AnimatePresence } from 'framer-motion';
import type { FlowState } from '@/app/page';

interface VoiceOrbProps {
  state: FlowState;
  lang: string;
  onTranscript: (text: string) => void;
  onTextInput: (text: string) => void;
  isHandsFree?: boolean;
  onToggleHandsFree?: () => void;
  autoListenSignal?: number;
}

export default function VoiceOrb({
  state,
  lang,
  onTranscript,
  onTextInput,
  isHandsFree = false,
  onToggleHandsFree,
  autoListenSignal = 0,
}: VoiceOrbProps) {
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
    if (typeof window === 'undefined') return;
    const SpeechRecognitionCtor =
      window.SpeechRecognition || window.webkitSpeechRecognition;
    if (!SpeechRecognitionCtor) {
      setShowText(true);
      return;
    }

    try {
      recognitionRef.current?.stop();
    } catch {
      // ignore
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
      if (!isHandsFree) {
        setShowText(true);
      }
    };

    recognition.onend = () => {
      setIsListening(false);
    };

    recognitionRef.current = recognition;
    try {
      recognition.start();
    } catch {
      setIsListening(false);
      if (!isHandsFree) {
        setShowText(true);
      }
    }
  }, [lang, onTranscript, isHandsFree]);

  const stopListening = useCallback(() => {
    try {
      recognitionRef.current?.stop();
    } catch {
      // ignore
    }
    setIsListening(false);
  }, []);

  // Listen to autoListenSignal from hands-free conversation loop
  useEffect(() => {
    if (autoListenSignal > 0 && isHandsFree) {
      const timer = setTimeout(() => {
        startListening();
      }, 350);
      return () => clearTimeout(timer);
    }
  }, [autoListenSignal, isHandsFree, startListening]);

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
    : isHandsFree
    ? '#059669'
    : 'var(--forest)';

  return (
    <div className="flex flex-col items-center gap-4 w-full">
      {/* Hands-free Toggle Button (Item 3) */}
      <div className="flex items-center gap-2">
        <button
          type="button"
          onClick={onToggleHandsFree}
          className={`flex items-center gap-1.5 px-3 py-1 rounded-full text-xs font-semibold border transition active:scale-95 ${
            isHandsFree
              ? 'bg-emerald-100 text-emerald-800 border-emerald-400 shadow-xs'
              : 'bg-white text-gray-600 border-gray-300 hover:bg-gray-50'
          }`}
        >
          <span className={`w-2 h-2 rounded-full ${isHandsFree ? 'bg-emerald-500 animate-ping' : 'bg-gray-400'}`} />
          <span>{isHandsFree ? '⚡ Hands-free On (लगातार मोड)' : '🎙️ Hands-free Mode'}</span>
        </button>

        {isHandsFree && (
          <span className="text-[10px] text-emerald-700 font-medium">
            (One tap to loop conversation)
          </span>
        )}
      </div>

      {/* Visible State Indicator (Item 3) */}
      {isHandsFree && isListening && (
        <div className="px-3 py-1 bg-emerald-50 border border-emerald-300 rounded-full text-xs text-emerald-800 font-semibold animate-pulse flex items-center gap-1.5">
          <span className="text-sm">🎧</span>
          <span>Hands-free: Jawab sun raha hoon (Haan / Nahi / Sudhaar)...</span>
        </div>
      )}

      {/* Main Orb */}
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

        {/* Main button */}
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
            {isListening ? '🔴' : state === 'processing' ? '⏳' : isHandsFree ? '⚡' : '🎙️'}
          </span>
          <span className="text-white text-xs font-semibold text-center px-2 leading-tight">
            {isListening
              ? 'सुन रहा हूँ'
              : state === 'processing'
              ? '...'
              : state === 'confirming'
              ? 'Haan?'
              : state === 'followup'
              ? 'Jawab?'
              : isHandsFree
              ? 'Tap to start loop'
              : 'बोलिए / Speak'}
          </span>
        </motion.button>
      </div>

      {/* Interim text during recognition */}
      {interimText && (
        <p className="text-xs italic text-center text-[#2d6a4f] max-w-xs animate-pulse">
          &ldquo;{interimText}&rdquo;
        </p>
      )}

      {/* Manual text input fallback */}
      <div className="w-full flex flex-col items-center">
        {!showText ? (
          <button
            onClick={() => setShowText(true)}
            className="text-xs text-[#888] hover:text-[#1a1a1a] underline transition"
          >
            ⌨️ Likhein / Type instead
          </button>
        ) : (
          <form onSubmit={handleTextSubmit} className="w-full flex gap-2 max-w-sm mt-2">
            <input
              type="text"
              value={textInput}
              onChange={(e) => setTextInput(e.target.value)}
              placeholder="Jaise: 12 din kaam, 800 roz, 4000 mila Ramesh se"
              className="flex-1 rounded-xl px-3 py-2 text-xs border border-gray-300 focus:outline-none focus:ring-2 focus:ring-[#2d6a4f]"
            />
            <button
              type="submit"
              className="bg-[#2d6a4f] text-white px-4 py-2 rounded-xl text-xs font-bold active:scale-95"
            >
              Send
            </button>
            <button
              type="button"
              onClick={() => setShowText(false)}
              className="px-2 text-xs text-gray-500 hover:text-gray-800"
            >
              ✕
            </button>
          </form>
        )}
      </div>
    </div>
  );
}
