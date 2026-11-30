/**
 * Browser speechSynthesis helper
 */

export type SupportedLang = 'hi-IN' | 'en-IN' | 'mr-IN' | 'ta-IN' | 'bn-IN';

export function speak(
  text: string,
  lang: string = 'hi-IN',
  onEnd?: () => void
): void {
  if (typeof window === 'undefined') {
    onEnd?.();
    return;
  }
  if (!window.speechSynthesis) {
    onEnd?.();
    return;
  }

  // Cancel any ongoing speech
  window.speechSynthesis.cancel();

  const utter = new SpeechSynthesisUtterance(text);
  utter.lang = lang;
  utter.rate = 0.95;
  utter.pitch = 1.0;
  utter.volume = 1.0;

  if (onEnd) {
    utter.onend = () => {
      onEnd();
    };
    utter.onerror = () => {
      onEnd();
    };
  }

  // Try to pick a matched voice if available
  const voices = window.speechSynthesis.getVoices();
  const matchedVoice = voices.find(
    (v) => v.lang === lang || v.lang.startsWith(lang.slice(0, 2))
  );
  if (matchedVoice) utter.voice = matchedVoice;

  window.speechSynthesis.speak(utter);
}

export function stopSpeaking(): void {
  if (typeof window === 'undefined') return;
  window.speechSynthesis?.cancel();
}
